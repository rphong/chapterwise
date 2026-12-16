"""Command line: python -m chapterwise <command> ..."""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from . import build as build_mod
from . import epub, lore, model, pipeline, recap, sources, spoilers, synopsis


class Refused(Exception):
    """The spoiler audit flagged a file a writer was about to write; args[0] lists the errors."""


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
    # The chapter files exactly as they would be written, audited as the site shows them, with links named by the
    # series as it stands after this publish. One flag and nothing is written.
    outputs = [(Path(a.series) / "chapters" / model.chapter_file(d["chapter"]),
                model.json_text(model.public_projection(d))) for d in docs]
    refused = spoilers.refusals(Path(a.sources), Path(a.series), after, outputs)
    print(f"spoiler audit: {len(outputs)} chapter file(s) to write, links as the site shows them: "
          f"{len(refused)} error(s)")
    if report(errors + serr + whole + refused, warnings, a.strict):
        print("nothing published")
        return 1
    for path, text in outputs:
        model.write_text(path, text)
    new_entities = sum(len(d["entities"]) for d in docs)
    pipeline.log(Path(a.series), "publish", chapters=model.fmt_ranges(model.ranges(batch)), files=len(docs),
                 facts=stats["facts"], evidence_found=f"{stats['evidence_found']}/{stats['facts']}",
                 new_entities=new_entities, note=a.note or "")
    print(f"published {len(docs)} chapter(s) {model.fmt_ranges(model.ranges(batch))}, {stats['facts']} facts, "
          f"{new_entities} new entities; ledger updated")
    return 0


def cmd_publish_recap(a) -> int:
    return recap.publish(a.series, a.sources)


def cmd_check_lore(a) -> int:
    """check --lore: only the named articles (and, with --sources, their copy check and spoiler audit). Writers working
    side by side each check their own files; no other file in the lore folder is opened."""
    meta, docs = model.load_series(a.series)
    ids = [i.strip() for i in a.lore.split(",") if i.strip()]
    articles, errors = lore.load_named(Path(a.series), ids)
    lerr, warnings = lore.validate(docs, articles)
    errors += lerr
    blocks = sum(len(x["blocks"]) for x in articles.values() if isinstance(x, dict) and isinstance(x.get("blocks"), list))
    others = sum(1 for p in lore.folder(Path(a.series)).glob("*.json") if p.stem not in articles)
    print(f"lore: checked {', '.join(sorted(articles)) or 'no article'} ({len(articles)} article(s), {blocks} "
          f"block(s)); {others} other file(s) in {lore.folder(Path(a.series))} not opened")
    if a.sources:
        grams = sources.ChapterRuns(Path(a.sources) / "text")
        ceiling, _ = pipeline.reader_ceiling(Path(a.sources), meta)
        cerr, n = lore.copy_check(articles, docs, grams, ceiling)
        errors += cerr
        print(f"sources: copy check over {n} lore block(s)")
        aerr, line = spoilers.check(Path(a.series), Path(a.sources), docs, lore_ids=sorted(articles))
        errors += aerr
        print(line)
    else:
        print("sources: not given; copy check and spoiler audit skipped")
    print("facts, synopses and recap: not checked with --lore")
    return report(errors, warnings, a.strict)


def cmd_lore_sources(a) -> int:
    if a.after is not None and not 0 <= a.after < a.through:
        raise SystemExit("--after must be 0 or more and below --through")
    lore.sources(a.series, a.entity, a.through, a.after, a.chapters)
    return 0


def cmd_lore_todo(a) -> int:
    if a.limit is not None and a.limit < 0:
        raise SystemExit("--limit must be 0 or more")
    _, docs = model.load_series(a.series)
    rows, last, notes = lore.todo(Path(a.series), docs)
    for n in notes:
        print(f"note: {n}", file=sys.stderr)
    picked = [r for r in rows if a.tier is None or r["tier"] == a.tier][:a.limit]
    if a.json:
        print(json.dumps(picked, indent=1))
        return 0
    print(f"{'size':>5}  {'tier':<5}  {'last':>4}  {'written':>7}  {'type':<9}  id")
    for r in picked:
        w = "-" if r["written_through"] is None else r["written_through"]
        print(f"{r['size']:>5}  {r['tier'] or '-':<5}  {r['last']:>4}  {w!s:>7}  {r['type']:<9}  {r['id']}")
    count = {name: sum(r["tier"] == name for r in rows) for name, _ in lore.TIERS}
    empty = sum(r["tier"] is None for r in rows)
    print(f"{len(rows)} entities have no article or one written through an earlier chapter than {last}: "
          + ", ".join(f"{n} {t}" for t, n in count.items()) + (f", {empty} with no facts" if empty else ""))
    if len(picked) != len(rows):
        print(f"listed {len(picked)}" + (f" in tier {a.tier}" if a.tier else "")
              + (f", at most {a.limit}" if a.limit is not None else ""))
    return 0


def cmd_check(a) -> int:
    if a.lore is not None:
        return cmd_check_lore(a)
    meta, docs = model.load_series(a.series)
    errors, warnings = model.validate(docs)
    syn = synopsis.load(Path(a.series))
    serr, swarn = synopsis.validate(docs, syn)
    errors, warnings = errors + serr, warnings + swarn
    print(f"synopses: {sum(len(v) for v in syn.values())} piece(s) in {len(syn)} file(s)")
    recaps = recap.load(Path(a.series))
    errors += build_mod.validate_recap(docs, recaps)
    print(f"recap: {sum(len(v) for v in recaps.values())} piece(s) in {len(recaps)} file(s)")
    articles = lore.load(Path(a.series))
    lerr, lwarn = lore.validate(docs, articles)
    errors, warnings = errors + lerr, warnings + lwarn
    print(f"lore: {len(articles)} article(s), "
          f"{sum(len(x.get('blocks', [])) for x in articles.values() if isinstance(x, dict)
                 and isinstance(x.get('blocks'), list))} block(s)")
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
        grams = sources.ChapterRuns(Path(a.sources) / "text")
        cerr, n = synopsis.copy_check(syn, Path(a.sources) / "text", grams)
        errors += cerr
        print(f"sources: copy check over {n} synopsis piece(s)")
        ceiling, _ = pipeline.reader_ceiling(Path(a.sources), meta)
        cerr, n = lore.copy_check(articles, docs, grams, ceiling)
        errors += cerr
        print(f"sources: copy check over {n} lore block(s)")
        if stats["facts"] != facts:
            errors.append(f"extracts hold {stats['facts']} facts but published files hold {facts}")
        aerr, line = spoilers.check(Path(a.series), Path(a.sources), docs)
        errors += aerr
        print(line)
    else:
        print("sources: not given; evidence, copy, projection and spoiler checks skipped")
    return report(errors, warnings, a.strict)


def cmd_build(a) -> int:
    for b in build_mod.build([Path(s) for s in a.series], Path(a.out)):
        print(f"built {b['id']}: chapters {b['first']}-{b['through']} (facts for {model.fmt_ranges(b['covered'])}), "
              f"{b['files']} block files -> {a.out}")
    return 0


def _name_evidence(text: str, name: str, span: int = 6) -> str | None:
    """A verbatim window of words around the first occurrence of name in a chapter's text. Case, quote style
    and spacing are ignored when matching, as the evidence check ignores them; the window itself is verbatim."""
    alts = {"'": "['\u2018\u2019]", '"': '["\u201c\u201d]', "-": "[-\u2013\u2014]"}
    pat = re.compile(r"\s+".join("".join(alts.get(c, re.escape(c)) for c in w) for w in name.split()), re.I)
    for para in text.split("\n\n")[1:]:
        m = pat.search(para)
        if not m:
            continue
        i, name = m.start(), m.group(0)
        toks = list(re.finditer(r"\S+", para))
        k0 = next(k for k, t in enumerate(toks) if t.end() > i)
        k1 = next(k for k, t in enumerate(toks) if t.end() >= i + len(name))
        return para[toks[max(0, k0 - span)].start():toks[min(len(toks) - 1, k1 + span)].end()]
    return None


def merge_entities(sources_dir: Path, a_id: str, b_id: str, series_dir: Path) -> str:
    """Fold one of two entity ids into the other across extract files and the series' synopsis pieces. The
    earlier-introduced id and its name win: ids show up in links, so a later name must never move back to an
    earlier chapter. If the folded entity had a different name, it becomes an alias fact at its own chapter, with
    evidence from that chapter.

    All or nothing: every changed extract, read as the chapter file it publishes to, and every changed synopsis file
    is audited as the site shows it, with the series as the merge leaves it, before any file is written. A flag
    raises Refused and nothing is written."""
    folder = Path(sources_dir) / "extract"
    series_dir = Path(series_dir)
    docs = sources.load_extracts(folder)
    defs = {e["id"]: (d["chapter"], e) for d in docs for e in d["entities"]}
    for eid in (a_id, b_id):
        if eid not in defs:
            raise SystemExit(f"entity {eid!r} is not introduced in any extract file")
    keep, fold = sorted((a_id, b_id), key=lambda i: (defs[i][0], i))
    keep_ch, keep_def = defs[keep]
    fold_ch, fold_def = defs[fold]
    pat = re.compile(r"\[\[" + re.escape(fold) + r"(\|[^\]]+)?\]\]")
    changed = []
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
            changed.append(d)
    pieces = synopsis.ids_rewritten(series_dir, fold, keep)
    # Links are named by the series as the merge leaves it: the extracts, then published chapters with no extract.
    have = {d["chapter"] for d in docs}
    view = docs + [d for d in (model.load_docs(series_dir / "chapters") if (series_dir / "chapters").is_dir()
                               else []) if d["chapter"] not in have]
    outputs = [(series_dir / "chapters" / model.chapter_file(d["chapter"]), model.json_text(model.public_projection(d)))
               for d in changed] + [(p, model.json_text(doc)) for p, doc in pieces.items()]
    refused = spoilers.refusals(Path(sources_dir), series_dir, view, outputs)
    if refused:
        raise Refused(refused)
    for d in changed:
        model.write_json(folder / model.chapter_file(d["chapter"]), d)
    for p, doc in pieces.items():
        model.write_json(p, doc)
    syn = f"; rewrote {len(pieces)} synopsis file(s)" if pieces else ""
    return f"merged {fold} (ch {fold_ch}) into {keep} (ch {keep_ch}); rewrote {len(changed)} file(s){note}{syn}"


def _refused(r: Refused, what: str) -> None:
    for e in r.args[0]:
        print(f"ERROR: {e}")
    print(f"{what}: no file written; reword, or add a reviewed row to <sources>/audit-allow.json for a true "
          f"non-issue")


def cmd_merge_entity(a) -> int:
    """Merge two entity ids that name the same thing (duplicates made by parallel extraction)."""
    try:
        msg = merge_entities(Path(a.sources), a.ids[0], a.ids[1], Path(a.series))
    except Refused as r:
        _refused(r, "nothing merged")
        return 1
    print(msg)
    if "synopsis file(s)" in msg:
        print("  run `check` for duplicate synopsis pieces")
    pipeline.log(Path(a.series), "merge", detail=msg, note=a.note or "")
    return 0


def cmd_dedupe(a) -> int:
    """Keep only the earliest definition of each entity id that several extract files introduce."""
    if a.by_name and not a.series:
        raise SystemExit("dedupe --by-name merges entities, and each merge is audited against the series before "
                         "it writes: pass --series")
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
    refused = 0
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
                    try:
                        msg = merge_entities(Path(a.sources), src, dst, Path(a.series))
                    except Refused as r:
                        _refused(r, f"{src} not merged into {dst}")
                        refused += 1
                        continue
                    print(msg)
                    pipeline.log(Path(a.series), "merge", detail=msg, note="dedupe --by-name: identical name")
    return 1 if refused else 0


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
    cands = pipeline.duplicate_candidates(sources.load_extracts(src / "extract") if src else docs,
                                         pipeline.reviewed_distinct(Path(a.series)))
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
    rows = pipeline.duplicate_candidates(sources.load_extracts(src / "extract") if src else docs,
                                         pipeline.reviewed_distinct(Path(a.series)))
    for t, x, cx, nx, y, cy, ny in rows:
        print(f"{t:9s} {x} (ch {cx}, {nx!r})  ~  {y} (ch {cy}, {ny!r})")
    print(f"{len(rows)} candidate pair(s). Merge only the same thing named twice; link a revealed identity "
          f"with a same_as fact instead; record different things in {Path(a.series) / 'distinct.json'} "
          f"(see pipeline/RUNBOOK.md).")
    return 0


def cmd_synopsis_todo(a) -> int:
    """What to write next: entities active in a window with no piece for it, with their facts."""
    meta, docs = model.load_series(a.series)
    lo, hi = min(parse_range(a.window)), max(parse_range(a.window))
    have = {d["chapter"] for d in docs}
    missing = [c for c in range(lo, hi + 1) if c not in have]
    if missing:
        print(f"ERROR: chapters {model.fmt_ranges(model.ranges(missing))} in {lo}-{hi} are not published; "
              f"write pieces only for published windows")
        return 1
    syn = synopsis.load(Path(a.series))
    if a.rollup:
        rows = synopsis.rollup_todo(syn, lo, hi, a.rollup)
        print(f"rollup {lo}-{hi}: {len(rows)} entit{'y' if len(rows) == 1 else 'ies'} with >= {a.rollup} pieces inside "
              f"and none covering it all; write to {synopsis.folder(Path(a.series)) / model.chapter_file(hi)}")
        for r in rows:
            print(f"\n## {r['id']}")
            for p in r["pieces"]:
                print(f"  piece {p['from']}-{p['to']} (basis {', '.join(p['basis'])}): {p['text']}")
        return 0
    rows = synopsis.todo(docs, syn, lo, hi, a.min_facts)
    print(f"window {lo}-{hi}: {len(rows)} entit{'y' if len(rows) == 1 else 'ies'} with >= {a.min_facts} facts "
          f"and no piece; write them to {synopsis.folder(Path(a.series)) / model.chapter_file(hi)}")
    for r in rows:
        print(f"\n## {r['id']} ({r['type']}, \"{r['name']}\", introduced ch {r['intro']})")
        for p in r["prior"]:
            print(f"  earlier piece {p['from']}-{p['to']}: {p['text']}")
        for c, f in r["own"]:
            extra = "".join(f" [{k}={f[k]}]" for k in ("slot", "alias", "same_as", "corrects") if f.get(k))
            print(f"  {f['id']} (ch {c}){extra}: {f['text']}")
        for c, f in r["related"][: a.related]:
            print(f"  related {f['id']} (ch {c}, about {f['about']}): {f['text']}")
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

    s = sub.add_parser("publish-recap", help="check private spans and write public recap pieces")
    s.add_argument("--series", required=True, type=Path)
    s.add_argument("--sources", required=True, type=Path, help="private series folder holding text/ and recap/")
    s.set_defaults(fn=cmd_publish_recap)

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

    s = sub.add_parser("synopsis-todo", help="entities to write synopsis pieces for in a window, with their facts")
    s.add_argument("--series", required=True)
    s.add_argument("--window", required=True, help="chapter range like 250-259; the piece is filed at its end")
    s.add_argument("--min-facts", type=int, default=2)
    s.add_argument("--rollup", type=int, metavar="N",
                   help="instead list entities with >= N pieces inside the window, for one longer piece")
    s.add_argument("--related", type=int, default=8, help="facts about others that link the entity, at most")
    s.set_defaults(fn=cmd_synopsis_todo)

    s = sub.add_parser("log", help="add a ledger entry (reviews, notes); publish and merges log themselves")
    s.add_argument("--series", required=True)
    s.add_argument("--kind", required=True, choices=["review", "extract", "synopsis", "note"])
    s.add_argument("--chapters")
    s.add_argument("--note", required=True)
    s.set_defaults(fn=cmd_log)

    s = sub.add_parser("check", help="validate the published series (and sources, if given)")
    s.add_argument("--series", required=True)
    s.add_argument("--sources", help="private series folder; enables the evidence, copy and projection checks and "
                                     "the spoiler audit")
    s.add_argument("--strict", action="store_true")
    s.add_argument("--lore", metavar="ID[,ID...]",
                   help="check only these lore articles, with their copy check when --sources is given; "
                        "skips every other check and opens no other lore file")
    s.set_defaults(fn=cmd_check)

    s = sub.add_parser("build", help="write the site's block files")
    s.add_argument("--series", nargs="+", default=["data/lotm"])
    s.add_argument("--out", default="site/data")
    s.set_defaults(fn=cmd_build)

    s = sub.add_parser("lore-sources", help="what a lore writer may use for one entity, chapter by chapter")
    s.add_argument("--series", required=True)
    s.add_argument("--entity", required=True)
    s.add_argument("--through", type=int, required=True, help="last chapter to include")
    s.add_argument("--after", type=int, metavar="A",
                   help="print only chapters A+1 to --through, so no later fact is on screen")
    s.add_argument("--chapters", action="store_true",
                   help="print only the chapters with facts and how many, with no fact text")
    s.set_defaults(fn=cmd_lore_sources)

    s = sub.add_parser("lore-todo", help="entities with no lore article, or one written through an earlier "
                                         "chapter than the last, by size")
    s.add_argument("--series", required=True)
    s.add_argument("--tier", choices=[name for name, _ in lore.TIERS], help="list only this length tier")
    s.add_argument("--limit", type=int, help="list at most N entities")
    s.add_argument("--json", action="store_true", help="print the rows as JSON")
    s.set_defaults(fn=cmd_lore_todo)

    s = sub.add_parser("lore-render", help="a lore article as a reader at a chapter sees it")
    s.add_argument("path", help="the article's .json file")
    s.add_argument("--at", type=int, required=True, help="the chapter the reader has finished")
    s.set_defaults(fn=lambda a: lore.render(a.path, a.at) or 0)

    s = sub.add_parser("dedupe", help="drop later re-definitions of the same entity id in extract files")
    s.add_argument("--sources", required=True)
    s.add_argument("--series", help="series folder; needed with --by-name, whose merges follow into its synopsis "
                                    "pieces, are audited against it and are written to its ledger")
    s.add_argument("--by-name", action="store_true",
                   help="also merge different ids with the same type and identical name into the earliest")
    s.set_defaults(fn=cmd_dedupe)

    s = sub.add_parser("merge-entity", help="merge a duplicate entity in extract files and synopsis pieces")
    s.add_argument("--sources", required=True)
    s.add_argument("ids", nargs=2, metavar="ID", help="two entity ids; the earlier-introduced one is kept")
    s.add_argument("--series", required=True,
                   help="series folder: its synopsis pieces follow the merge, the spoiler audit reads every changed "
                        "file against it before anything is written, and its ledger records the merge")
    s.add_argument("--note", help="why these are the same entity")
    s.set_defaults(fn=cmd_merge_entity)

    a = p.parse_args(argv)
    return a.fn(a)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
