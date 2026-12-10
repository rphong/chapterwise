"""Command line: python -m chapterwise <command> ..."""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from . import build as build_mod
from . import epub, model, pipeline, sources


def parse_range(s: str | None) -> set[int] | None:
    if not s:
        return None
    m = re.fullmatch(r"(\d+)(?:-(\d+))?", s.strip())
    if not m:
        raise SystemExit(f"bad chapter range {s!r}; use 250 or 250-259")
    lo, hi = int(m.group(1)), int(m.group(2) or m.group(1))
    return set(range(lo, hi + 1))


def report(errors: list[str], warnings: list[str], strict: bool) -> int:
    for w in warnings:
        print(f"warning: {w}")
    for e in errors:
        print(f"ERROR: {e}")
    failed = bool(errors) or (strict and bool(warnings))
    print(f"{len(errors)} error(s), {len(warnings)} warning(s){' (strict)' if strict else ''}: "
          f"{'FAIL' if failed else 'OK'}")
    return 1 if failed else 0


def cmd_ingest(a) -> int:
    s = epub.ingest(a.epub, a.out)
    print(f"wrote {s['chapters']} chapters ({s['first']}-{s['last']}) to {a.out}")
    print(f"missing in range: {len(s['missing_in_range'])} {s['missing_in_range'][:20]}")
    print(f"empty chapters: {len(s['empty_chapters'])} {s['empty_chapters'][:20]}")
    print(f"skipped spine items (no chapter number): {s['skipped_spine_items']}")
    return 0


def cmd_registry(a) -> int:
    """Print what a reader knows through chapter N: entities, aliases and (optionally) facts."""
    meta, docs = model.load_series(a.series)
    docs = [d for d in docs if d["chapter"] <= a.through]
    ents: dict[str, dict] = {}
    for d in docs:
        for e in d["entities"]:
            ents[e["id"]] = {**e, "intro": d["chapter"], "aliases": [], "facts": []}
        for f in d["facts"]:
            e = ents.get(f["about"])
            if e is None:
                continue
            if f.get("alias"):
                e["aliases"].append(f["alias"])
            e["facts"].append((d["chapter"], f))
    print(f"# {meta['title']}: {len(ents)} entities known through ch {a.through}")
    for eid, e in sorted(ents.items(), key=lambda kv: (kv[1]["type"], kv[0])):
        aka = f" (aka {', '.join(e['aliases'])})" if e["aliases"] else ""
        print(f"{eid}\t{e['type']}\t{e['name']}{aka}\tintro ch {e['intro']}\t{len(e['facts'])} facts")
        if a.facts:
            for ch, f in e["facts"][-a.facts:]:
                extra = "".join(f" [{k}={f[k]}]" for k in ("slot", "alias", "same_as", "corrects") if f.get(k))
                print(f"    {f['id']}{extra}: {f['text']}")
    return 0


def cmd_check_extract(a) -> int:
    """Validate extract files for a chapter range against what is already published before it."""
    chapters = parse_range(a.chapters)
    docs = sources.load_extracts(Path(a.sources) / "extract", chapters)
    if chapters is not None:
        found = {d["chapter"] for d in docs}
        missing = sorted(chapters - found)
        if missing:
            print(f"ERROR: no extract file for chapter(s) {missing}")
            return 1
    if not docs:
        print("ERROR: no extract files found")
        return 1
    _, published = model.load_series(a.series)
    ents, facts = model.known_before(published, docs[0]["chapter"])
    errors, warnings = model.validate(docs, extract=True, known_entities=ents, known_facts=facts)
    serr, stats = sources.check_extracts(docs, Path(a.sources) / "text")
    print(f"chapters {docs[0]['chapter']}-{docs[-1]['chapter']}: {len(docs)} files, {stats['facts']} facts, "
          f"evidence found verbatim {stats['evidence_found']}/{stats['facts']}, "
          f"copy check over {stats['texts_checked']} texts")
    return report(errors + serr, warnings, a.strict)


def cmd_publish(a) -> int:
    chapters = parse_range(a.chapters)
    docs = sources.load_extracts(Path(a.sources) / "extract", chapters)
    if not docs:
        print("ERROR: no extract files found")
        return 1
    meta, published = model.load_series(a.series)
    ents, facts = model.known_before(published, docs[0]["chapter"])
    errors, warnings = model.validate(docs, extract=True, known_entities=ents, known_facts=facts)
    serr, stats = sources.check_extracts(docs, Path(a.sources) / "text")
    # The series as it would stand afterwards must also be valid: filling an early gap can re-introduce
    # entities that later published chapters introduced. Reconcile (dedupe/merge) and publish all then.
    batch = {d["chapter"] for d in docs}
    after = sorted([p for p in published if p["chapter"] not in batch] + [model.public_projection(d) for d in docs],
                   key=lambda d: d["chapter"])
    whole, _ = model.validate(after)
    whole = [f"series after publish: {e}" for e in whole if model.error_chapter(e) not in batch]
    if whole:
        whole.append("series after publish is invalid: run `dedupe --by-name`, review `dupes`, then publish "
                     "all extracts (omit --chapters)")
    if report(errors + serr + whole, warnings, a.strict):
        print("nothing published")
        return 1
    for d in docs:
        model.write_json(Path(a.series) / "chapters" / model.chapter_file(d["chapter"]), model.public_projection(d))
    new_entities = sum(len(d["entities"]) for d in docs)
    pipeline.log(Path(a.series), "publish", chapters=model.fmt_ranges(model.ranges(batch)), files=len(docs),
                 facts=stats["facts"], evidence_found=f"{stats['evidence_found']}/{stats['facts']}",
                 new_entities=new_entities, note=a.note or "")
    print(f"published {len(docs)} chapter(s) {model.fmt_ranges(model.ranges(batch))}, {stats['facts']} facts, "
          f"{new_entities} new entities; ledger updated")
    return 0


def cmd_check(a) -> int:
    meta, docs = model.load_series(a.series)
    errors, warnings = model.validate(docs)
    facts = sum(len(d["facts"]) for d in docs)
    ents = sum(len(d["entities"]) for d in docs)
    have = [d["chapter"] for d in docs]
    gaps = model.ranges(set(range(meta["first_chapter"], max(have) + 1)) - set(have)) if have else []
    print(f"{meta['title']}: {len(docs)} chapters published ({model.fmt_ranges(model.ranges(have))}), "
          f"{ents} entities, {facts} facts; not yet extracted below the latest: {model.fmt_ranges(gaps)}")
    if a.sources:
        ex = sources.load_extracts(Path(a.sources) / "extract", {d["chapter"] for d in docs})
        if len(ex) != len(docs):
            have = {d["chapter"] for d in ex}
            errors.append(f"{len(docs) - len(ex)} published chapter(s) have no extract: "
                          f"{sorted({d['chapter'] for d in docs} - have)[:20]}")
        errors += sources.check_projection(Path(a.series), ex)
        serr, stats = sources.check_extracts(ex, Path(a.sources) / "text")
        errors += serr
        print(f"sources: evidence found verbatim {stats['evidence_found']}/{stats['facts']} facts; "
              f"copy check over {stats['texts_checked']} texts")
        if stats["facts"] != facts:
            errors.append(f"extracts hold {stats['facts']} facts but published files hold {facts}")
    else:
        print("sources: not given; evidence, copy and projection checks skipped")
    return report(errors, warnings, a.strict)


def cmd_build(a) -> int:
    for b in build_mod.build([Path(s) for s in a.series], Path(a.out)):
        print(f"built {b['id']}: chapters {b['first']}-{b['through']} (facts for {model.fmt_ranges(b['covered'])}), "
              f"{b['files']} block files -> {a.out}")
    return 0


def _name_evidence(text: str, name: str, span: int = 6) -> str | None:
    """A verbatim window of words around the first occurrence of name in a chapter's text."""
    for para in text.split("\n\n")[1:]:
        i = para.find(name)
        if i < 0:
            continue
        toks = list(re.finditer(r"\S+", para))
        k0 = next(k for k, t in enumerate(toks) if t.end() > i)
        k1 = next(k for k, t in enumerate(toks) if t.end() >= i + len(name))
        return para[toks[max(0, k0 - span)].start():toks[min(len(toks) - 1, k1 + span)].end()]
    return None


def merge_entities(sources_dir: Path, a_id: str, b_id: str) -> str:
    """Fold one of two entity ids into the other across extract files. The earlier-introduced id and its name
    win: ids show up in links, so a later name must never move back to an earlier chapter. If the folded
    entity had a different name, it becomes an alias fact at its own chapter, with evidence from that chapter."""
    folder = Path(sources_dir) / "extract"
    docs = sources.load_extracts(folder)
    defs = {e["id"]: (d["chapter"], e) for d in docs for e in d["entities"]}
    for eid in (a_id, b_id):
        if eid not in defs:
            raise SystemExit(f"entity {eid!r} is not introduced in any extract file")
    keep, fold = sorted((a_id, b_id), key=lambda i: (defs[i][0], i))
    keep_ch, keep_def = defs[keep]
    fold_ch, fold_def = defs[fold]
    pat = re.compile(r"\[\[" + re.escape(fold) + r"(\|[^\]]+)?\]\]")
    changed = 0
    note = ""
    for d in docs:
        before = json.dumps(d, sort_keys=True)
        d["entities"] = [e for e in d["entities"] if e["id"] != fold]
        d["summary"] = pat.sub(lambda m: f"[[{keep}{m.group(1) or ''}]]", d["summary"])
        for f in d["facts"]:
            for k in ("about", "same_as"):
                if f.get(k) == fold:
                    f[k] = keep
            f["text"] = pat.sub(lambda m: f"[[{keep}{m.group(1) or ''}]]", f["text"])
        for f in d["facts"]:
            if f.get("same_as") is not None and f.get("same_as") == f.get("about"):
                del f["same_as"]  # the two were one entity all along
        # Record the folded name as an alias only if it adds words ("Viscount Glaint" for "Glaint", not "Audrey"
        # for "Audrey Hall").
        adds_words = set(model.norm_name(fold_def["name"]).split()) - set(model.norm_name(keep_def["name"]).split())
        if d["chapter"] == fold_ch and adds_words:
            text = sources.chapter_text(Path(sources_dir) / "text", fold_ch)
            ev = _name_evidence(text, fold_def["name"])
            known = {model.norm_name(f["alias"]) for x in docs for f in x["facts"]
                     if f.get("about") == keep and f.get("alias") and x["chapter"] <= fold_ch}
            if ev and model.norm_name(fold_def["name"]) not in known:
                n = max([int(f["id"].split("-")[1]) for f in d["facts"]] + [0]) + 1
                d["facts"].append({"id": f"c{fold_ch:04d}-{n:02d}", "about": keep,
                                   "text": f"Also called {fold_def['name']}.", "alias": fold_def["name"],
                                   "evidence": ev})
                note = f"; added alias {fold_def['name']!r} in ch {fold_ch}"
            elif not ev:
                note = f"; WARNING: {fold_def['name']!r} not found verbatim in ch {fold_ch}, no alias added"
        if json.dumps(d, sort_keys=True) != before:
            model.write_json(folder / model.chapter_file(d["chapter"]), d)
            changed += 1
    return f"merged {fold} (ch {fold_ch}) into {keep} (ch {keep_ch}); rewrote {changed} file(s){note}"


def cmd_merge_entity(a) -> int:
    """Merge two entity ids that name the same thing (duplicates made by parallel extraction)."""
    msg = merge_entities(Path(a.sources), a.ids[0], a.ids[1])
    print(msg)
    if a.series:
        pipeline.log(Path(a.series), "merge", detail=msg, note=a.note or "")
    return 0


def cmd_dedupe(a) -> int:
    """Keep only the earliest definition of each entity id that several extract files introduce."""
    folder = Path(a.sources) / "extract"
    docs = sources.load_extracts(folder)
    first_def: dict[str, int] = {}
    changed = 0
    for d in docs:
        keep = []
        for e in d["entities"]:
            if e["id"] in first_def:
                print(f"ch {d['chapter']}: dropped repeat of {e['id']!r} (first defined in ch {first_def[e['id']]})")
            else:
                first_def[e["id"]] = d["chapter"]
                keep.append(e)
        if len(keep) != len(d["entities"]):
            d["entities"] = keep
            model.write_json(folder / model.chapter_file(d["chapter"]), d)
            changed += 1
    print(f"rewrote {changed} extract file(s)")
    if a.by_name:
        # Different ids, same type and identical normalised name: the same entity named twice.
        groups: dict[tuple, list[tuple[int, str]]] = {}
        for d in sources.load_extracts(folder):
            for e in d["entities"]:
                groups.setdefault((e["type"], model.norm_name(e["name"])), []).append((d["chapter"], e["id"]))
        for (etype, name), defs in sorted(groups.items()):
            if len({i for _, i in defs}) < 2:
                continue
            defs.sort()
            dst = defs[0][1]
            for _, src in defs[1:]:
                if src != dst:
                    msg = merge_entities(Path(a.sources), src, dst)
                    print(msg)
                    if a.series:
                        pipeline.log(Path(a.series), "merge", detail=msg, note="dedupe --by-name: identical name")
    return 0


def _published_and_extracts(a):
    meta, docs = model.load_series(a.series)
    src = Path(a.sources) if getattr(a, "sources", None) else None
    return meta, docs, src


def cmd_status(a) -> int:
    """Where the series stands: coverage, gaps up to the reader's ceiling, work in progress, ledger tail."""
    meta, docs, src = _published_and_extracts(a)
    ceiling, why = pipeline.reader_ceiling(src, meta)
    have = {d["chapter"] for d in docs}
    extracted = pipeline.extract_chapters(src)
    pending = extracted - have
    todo = [c for c in range(meta["first_chapter"], min(ceiling, meta["last_chapter"]) + 1) if c not in have]
    facts = sum(len(d["facts"]) for d in docs)
    ents = sum(len(d["entities"]) for d in docs)
    print(f"{meta['title']} ({meta['id']}): chapters {meta['first_chapter']}-{meta['last_chapter']}")
    print(f"reader ceiling: {ceiling} ({why})")
    print(f"published: {len(have)} chapters ({model.fmt_ranges(model.ranges(have))}), {ents} entities, {facts} facts")
    span = max(1, min(ceiling, meta['last_chapter']) - meta['first_chapter'] + 1)
    print(f"to do up to the ceiling: {len(todo)} of {span} chapters ({model.fmt_ranges(model.ranges(todo))})")
    print(f"extracted, not yet published: {model.fmt_ranges(model.ranges(pending))}")
    cands = pipeline.duplicate_candidates(sources.load_extracts(src / "extract") if src else docs)
    print(f"duplicate-entity candidates to review: {len(cands)} (python -m chapterwise dupes ...)")
    led = pipeline.read_ledger(Path(a.series))
    print(f"ledger: {len(led)} entries; last {min(5, len(led))}:")
    for r in led[-5:]:
        rest = {k: v for k, v in r.items() if k not in ("at", "kind")}
        print(f"  {r['at']}  {r['kind']:8s} {json.dumps(rest, ensure_ascii=False)[:150]}")
    nxt = pipeline.plan_batches(meta, have, extracted, ceiling, 3, 10)
    print(f"next batches (python -m chapterwise next ...): {', '.join(f'{x}-{y}' for x, y in nxt) or 'none'}")
    return 0


def cmd_next(a) -> int:
    """Print the next batches to extract, each with a ready-to-use worker brief."""
    meta, docs, src = _published_and_extracts(a)
    ceiling, why = pipeline.reader_ceiling(src, meta)
    plan = pipeline.plan_batches(meta, {d["chapter"] for d in docs}, pipeline.extract_chapters(src), ceiling,
                                 a.batches, a.size)
    if not plan:
        print(f"nothing to extract up to the reader ceiling {ceiling} ({why})")
        return 0
    template = (Path(__file__).resolve().parent.parent / "pipeline" / "WORKER_BRIEF.md").read_text(encoding="utf-8")
    repo = Path(__file__).resolve().parent.parent
    for lo, hi in plan:
        brief = pipeline.render_brief(
            template, series_title=meta["title"], lo=lo, hi=hi, lo4=f"{lo:04d}", hi4=f"{hi:04d}",
            context_lo=max(meta["first_chapter"], lo - a.context), registry_through=lo - 1, repo=str(repo),
            series_dir=str(Path(a.series)), sources=str(src), text_dir=str(src / "text"),
            extract_dir=str(src / "extract"))
        print(f"===== batch {lo}-{hi} (reader ceiling {ceiling}) =====")
        print(brief if not a.ranges_only else "", end="" if a.ranges_only else "\n")
    return 0


def cmd_dupes(a) -> int:
    meta, docs, src = _published_and_extracts(a)
    rows = pipeline.duplicate_candidates(sources.load_extracts(src / "extract") if src else docs)
    for t, x, cx, nx, y, cy, ny in rows:
        print(f"{t:9s} {x} (ch {cx}, {nx!r})  ~  {y} (ch {cy}, {ny!r})")
    print(f"{len(rows)} candidate pair(s). Merge only the same thing named twice; link a revealed identity "
          f"with a same_as fact instead (see pipeline/RUNBOOK.md).")
    return 0


def cmd_log(a) -> int:
    rec = pipeline.log(Path(a.series), a.kind, chapters=a.chapters or "", note=a.note)
    print(json.dumps(rec, ensure_ascii=False))
    return 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="chapterwise", description=__doc__)
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("ingest", help="split an epub into private per-chapter text files")
    s.add_argument("--epub", required=True, help=".epub file or unpacked epub folder")
    s.add_argument("--out", required=True, help="private folder for chapter text (outside this repo)")
    s.set_defaults(fn=cmd_ingest)

    s = sub.add_parser("registry", help="entities (and facts) a reader knows through a chapter")
    s.add_argument("--series", required=True)
    s.add_argument("--through", type=int, required=True)
    s.add_argument("--facts", type=int, default=0, help="also print each entity's last N facts")
    s.set_defaults(fn=cmd_registry)

    for name, fn, hlp in (("check-extract", cmd_check_extract, "validate extract files for a chapter range"),
                          ("publish", cmd_publish, "validate extracts and write public chapter files")):
        s = sub.add_parser(name, help=hlp)
        s.add_argument("--series", required=True)
        s.add_argument("--sources", required=True, help="private series folder holding text/ and extract/")
        s.add_argument("--chapters", help="range like 250-259 (default: all extract files)")
        s.add_argument("--strict", action="store_true", help="treat warnings as errors")
        s.add_argument("--note", help="ledger note for publish (who extracted, how)")
        s.set_defaults(fn=fn)

    s = sub.add_parser("status", help="coverage, gaps up to the reader's ceiling, work in progress, ledger")
    s.add_argument("--series", required=True)
    s.add_argument("--sources", help="private series folder (adds the reader ceiling and work in progress)")
    s.set_defaults(fn=cmd_status)

    s = sub.add_parser("next", help="the next batches to extract, with worker briefs")
    s.add_argument("--series", required=True)
    s.add_argument("--sources", required=True)
    s.add_argument("--batches", type=int, default=3)
    s.add_argument("--size", type=int, default=10)
    s.add_argument("--context", type=int, default=10, help="earlier chapters a worker may read for context")
    s.add_argument("--ranges-only", action="store_true")
    s.set_defaults(fn=cmd_next)

    s = sub.add_parser("dupes", help="entity pairs that may be duplicates or unlinked identities")
    s.add_argument("--series", required=True)
    s.add_argument("--sources", help="read extract files (the master copy) instead of published files")
    s.set_defaults(fn=cmd_dupes)

    s = sub.add_parser("log", help="add a ledger entry (reviews, notes); publish and merges log themselves")
    s.add_argument("--series", required=True)
    s.add_argument("--kind", required=True, choices=["review", "extract", "note"])
    s.add_argument("--chapters")
    s.add_argument("--note", required=True)
    s.set_defaults(fn=cmd_log)

    s = sub.add_parser("check", help="validate the published series (and sources, if given)")
    s.add_argument("--series", required=True)
    s.add_argument("--sources", help="private series folder; enables evidence, copy and projection checks")
    s.add_argument("--strict", action="store_true")
    s.set_defaults(fn=cmd_check)

    s = sub.add_parser("build", help="write the site's block files")
    s.add_argument("--series", nargs="+", required=True)
    s.add_argument("--out", default="site/data")
    s.set_defaults(fn=cmd_build)

    s = sub.add_parser("dedupe", help="drop later re-definitions of the same entity id in extract files")
    s.add_argument("--sources", required=True)
    s.add_argument("--series", help="series folder; when given, merges are written to its ledger")
    s.add_argument("--by-name", action="store_true",
                   help="also merge different ids with the same type and identical name into the earliest")
    s.set_defaults(fn=cmd_dedupe)

    s = sub.add_parser("merge-entity", help="merge a duplicate entity in extract files")
    s.add_argument("--sources", required=True)
    s.add_argument("ids", nargs=2, metavar="ID", help="two entity ids; the earlier-introduced one is kept")
    s.add_argument("--series", help="series folder; when given, the merge is written to its ledger")
    s.add_argument("--note", help="why these are the same entity")
    s.set_defaults(fn=cmd_merge_entity)

    a = p.parse_args(argv)
    return a.fn(a)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
