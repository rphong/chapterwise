"""Lore articles: each entity's story told as a wiki article, shown to a reader one block at a time.

One file per entity, data/<series>/lore/<entity-id>.json:

  about            the entity id (also the file's name)
  written_through  W: the writer has absorbed every fact about the entity up to chapter W
  sections         [{key, title}] in the order the page shows them; "lede" is reserved for the opening
  blocks           [{id, section, from, text, basis, order?, replaces?}]

A reader who has finished chapter R sees the blocks with from <= R. A block with from <= R hides every block
it replaces. The lede is the newest lede block still shown. Each other section shows its blocks sorted by
(order, from), and a section with nothing to show is left out. Only a later block may replace an earlier
one, so no block points past its own chapter.

The build files each block with the chapter of its from, in the same block files as that chapter's facts, so a
reader's browser receives exactly the blocks with from <= R (see publish()). A section's title travels with the
first of its blocks. Facts about the entity from the article's first chapter through W are marked
"lore": true; the page lists the entity's other facts since the article began as not yet in it. W itself is
never published. A fact a block draws on only from a later chapter still counts as in the article from its
own chapter, so give each block the earliest from its information allows.

`python -m chapterwise check` fails on: a missing or unknown key; an id used twice; `about` that is not a
published entity or not the file's name; a basis fact that does not exist or is newer than from; from past the
last published chapter, on a chapter with no facts, or before the entity appears; written_through past the
last chapter or before a block's from; replaces naming anything but an earlier block of the same file; an
undeclared section or two ledes from one chapter; a link to an entity that appears after from; a name or alias
the facts give only after from; a chapter number after from; wording in FORWARD below. With --sources it also
fails a block that shares COPY_RUN words in a row with any chapter up to its from. It warns on the wording in
HINT, on an id that holds a number above its from, and on a declared section with no blocks.
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys
from pathlib import Path

from . import sources as src
from .model import ID_RE, REF_RE

KEYS = {"about", "written_through", "sections", "blocks"}
SECTION_KEYS = {"key", "title"}
BLOCK_REQUIRED = {"id", "section", "from", "text", "basis"}
BLOCK_OPTIONAL = {"order", "replaces"}
LEDE = "lede"


def _words(*phrases: str) -> re.Pattern:
    """Whole words, any case, longest phrase first so 'at first' wins over 'first'."""
    alts = sorted(phrases, key=len, reverse=True)
    return re.compile(r"(?<!\w)(?:" + "|".join(a.replace(" ", r"\s+") for a in alts) + r")(?!\w)", re.I)


# Wording that tells a reader something changes after the chapter they are at: an error.
# "foreshadow" also catches foreshadows, foreshadowed and foreshadowing.
FORWARD = _words("would later", "would go on to", "would one day", "eventually", "little did", "for now",
                 "for the time being", "at this point in the story", r"foreshadow(?:s|ed|ing)?", "not yet",
                 "yet to", "as yet", "the late")
# Wording that often does the same but has honest uses: a warning, printed with the block's id.
HINT = _words("later", "will", "at first", "initially", "originally", "former", "until", "first")
# "chapter 310", "ch. 12", "chapters 40 and 52": a number past the block's own chapter is an error.
CHAPTER_REF = re.compile(r"\b(?:chapters?|ch\.?)\s+(\d+(?:\s*(?:,|-|–|to|and|or)\s*\d+)*)", re.I)


def folder(series_dir: Path) -> Path:
    return Path(series_dir) / "lore"


def load(series_dir: Path) -> dict[str, dict]:
    """Every article in the series, keyed by its file name without .json."""
    out = {}
    d = folder(series_dir)
    if not d.exists():
        return out
    for p in sorted(d.glob("*.json")):
        try:
            out[p.stem] = json.loads(p.read_text(encoding="utf-8-sig"))
        except ValueError as e:
            raise SystemExit(f"{p}: not valid JSON ({e})")
    return out


def shown(text: str) -> str:
    """The words of a block that the writer chose: a link's label, and nothing for a bare [[id]], which shows
    the entity's name at the reader's own chapter."""
    return REF_RE.sub(lambda m: m.group(2) or " ", text)


def _int(v) -> bool:
    return type(v) is int


def _late_names(docs: list[dict]):
    """f(text, chapter) -> [(name, first chapter)] for names the data gives only after that chapter. The index
    and the matching are the recap checker's (tools/check_recap.py)."""
    try:
        from tools import check_recap
    except ImportError:  # run from outside the repo: tools/ sits next to the package
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
        from tools import check_recap
    try:
        _, seen, pattern = check_recap.name_index(docs)
    except check_recap.Invalid as e:
        raise SystemExit(f"lore: cannot index published names: {e}")
    return lambda text, limit: check_recap.late_names(text, seen, pattern, limit)


def validate(docs: list[dict], articles: dict[str, dict]) -> tuple[list[str], list[str]]:
    """Check every article against the published chapters. Returns (errors, warnings)."""
    errors: list[str] = []
    warnings: list[str] = []
    if not articles:
        return errors, warnings
    intro: dict[str, int] = {}
    facts: dict[str, int] = {}
    for d in docs:
        for e in d["entities"]:
            intro.setdefault(e["id"], d["chapter"])
        for f in d["facts"]:
            facts[f["id"]] = d["chapter"]
    published = {d["chapter"] for d in docs}
    last = max(published, default=0)
    late = _late_names(docs)

    def words_check(where: str, text: str, limit: int) -> None:
        words = shown(text)
        for name, ch in late(words, limit):
            errors.append(f"{where}: names {name!r}, which the published facts first give in ch {ch}")
        taken = []
        for m in FORWARD.finditer(words):
            taken.append(m.span())
            errors.append(f"{where}: {m.group(0)!r} points past the reader's chapter")
        for m in HINT.finditer(words):
            if not any(a < m.end() and m.start() < b for a, b in taken):
                warnings.append(f"{where}: {m.group(0)!r} can point past the reader's chapter; "
                                f"keep it only if the change it implies is already shown")
        for m in CHAPTER_REF.finditer(words):
            n = max(int(x) for x in re.findall(r"\d+", m.group(1)))
            if n > limit:
                errors.append(f"{where}: {m.group(0)!r} names chapter {n}, which is after chapter {limit}")

    for stem in sorted(articles):
        a = articles[stem]
        tag = f"lore {stem}"
        if not isinstance(a, dict) or set(a) != KEYS:
            errors.append(f"{tag}: must have exactly keys {sorted(KEYS)}")
            continue
        about, wt, sections, blocks = a["about"], a["written_through"], a["sections"], a["blocks"]
        if about != stem:
            errors.append(f"{tag}: about is {about!r}, but the file is named {stem}.json")
        start = None
        if not isinstance(about, str) or about not in intro:
            errors.append(f"{tag}: about names no published entity: {about!r}")
        else:
            start = intro[about]

        keys: set[str] = set()  # section keys declared, whatever their titles
        declared: dict[str, str] = {}  # those with a usable title
        if not isinstance(sections, list):
            errors.append(f"{tag}: sections must be a list of {{key, title}}")
            sections = []
        for i, s in enumerate(sections, 1):
            if not isinstance(s, dict) or set(s) != SECTION_KEYS:
                errors.append(f"{tag} section {i}: must have exactly keys {sorted(SECTION_KEYS)}")
                continue
            k, t = s["key"], s["title"]
            if not isinstance(k, str) or not ID_RE.match(k) or k == LEDE:
                errors.append(f"{tag} section {i}: key must be a lowercase id other than 'lede', got {k!r}")
                continue
            if k in keys:
                errors.append(f"{tag} section {i}: key {k!r} is declared twice")
                continue
            keys.add(k)
            if not isinstance(t, str) or not t.strip() or "[[" in t:
                errors.append(f"{tag} section {k!r}: title must be plain, non-empty text")
            else:
                declared[k] = t

        if not isinstance(blocks, list) or not blocks:
            errors.append(f"{tag}: blocks must be a non-empty list")
            continue
        byid: dict[str, dict] = {}  # every block with a usable id, so a block that replaces it is not blamed
        good: list[dict] = []
        for i, b in enumerate(blocks, 1):
            where = f"{tag} block {i}"
            if not isinstance(b, dict):
                errors.append(f"{where}: not an object")
                continue
            bid = b.get("id")
            named = isinstance(bid, str) and bool(ID_RE.match(bid))
            if named:
                where = f"{tag} block {bid!r}"
                if bid in byid:
                    errors.append(f"{where}: id is used twice")
                    continue
                byid[bid] = b
            missing, extra = BLOCK_REQUIRED - set(b), set(b) - BLOCK_REQUIRED - BLOCK_OPTIONAL
            if missing or extra:
                errors.append(f"{where}: missing keys {sorted(missing)}, unknown keys {sorted(extra)}")
                continue
            if not named:
                errors.append(f"{where}: id must be lowercase letters, digits and hyphens, got {bid!r}")
                continue
            problems = []
            if not _int(b["from"]) or b["from"] < 1:
                problems.append(f"from must be a chapter number, got {b['from']!r}")
            if not isinstance(b["section"], str):
                problems.append("section must be a section key or 'lede'")
            if not isinstance(b["text"], str) or not b["text"].strip():
                problems.append("text must be a non-empty string")
            if not (isinstance(b["basis"], list) and b["basis"] and all(isinstance(x, str) for x in b["basis"])):
                problems.append("basis must list the ids of the facts it draws on")
            if "order" in b and (isinstance(b["order"], bool) or not isinstance(b["order"], (int, float))):
                problems.append(f"order must be a number, got {b['order']!r}")
            if "replaces" in b and not (isinstance(b["replaces"], list) and b["replaces"]
                                        and all(isinstance(x, str) for x in b["replaces"])):
                problems.append("replaces must list block ids")
            errors.extend(f"{where}: {p}" for p in problems)
            if not problems:
                good.append(b)

        froms: dict[str, int] = {}  # blocks whose from a reader can reach
        ledes: dict[int, str] = {}
        for b in good:
            bid, ch = b["id"], b["from"]
            where = f"{tag} block {bid!r} (from {ch})"
            newest = 0
            for fid in b["basis"]:
                if fid not in facts:
                    errors.append(f"{where}: basis fact {fid!r} does not exist")
                else:
                    newest = max(newest, facts[fid])
            if ch > last:
                errors.append(f"{where}: from is after the last published chapter, {last}")
            elif ch not in published:
                errors.append(f"{where}: chapter {ch} has no published facts, so the block would never be shown")
            else:
                froms[bid] = ch
            if ch < newest:
                errors.append(f"{where}: from is before its newest basis fact, from ch {newest}")
            above = [int(x) for x in re.findall(r"\d+", bid) if int(x) > ch]
            if above:
                warnings.append(f"{where}: the id holds {max(above)}, a number above its from; ids reach the "
                                f"reader, so a later chapter number must not appear in one")
            if start is not None and ch < start:
                errors.append(f"{where}: {about!r} is introduced later, in ch {start}")
            if b["section"] == LEDE:
                if ch in ledes:
                    errors.append(f"{where}: a second lede from ch {ch} (the first is {ledes[ch]!r})")
                ledes.setdefault(ch, bid)
            elif b["section"] not in keys:
                errors.append(f"{where}: section {b['section']!r} is not declared in sections")
            for rid in sorted({m.group(1) for m in REF_RE.finditer(b["text"])}):
                if rid not in intro:
                    errors.append(f"{where}: links unknown entity {rid!r}")
                elif intro[rid] > ch:
                    errors.append(f"{where}: links {rid!r}, introduced later, in ch {intro[rid]}")
            words_check(where, b["text"], ch)
            for rid in b.get("replaces", []):
                t = byid.get(rid)
                if t is not None and rid != bid and not any(t is g for g in good):
                    continue  # the target has its own error above
                if t is None or rid == bid or t["from"] >= ch:
                    errors.append(f"{where}: replaces {rid!r}, which is not an earlier block in this file")

        if not _int(wt) or wt < 1:
            errors.append(f"{tag}: written_through must be a chapter number, got {wt!r}")
        else:
            if wt > last:
                errors.append(f"{tag}: written_through {wt} is after the last published chapter, {last}")
            for bid, ch in froms.items():
                if ch > wt:
                    errors.append(f"{tag}: written_through {wt} is before block {bid!r}, from ch {ch}")

        for k, title in declared.items():
            first = [b["from"] for b in good if b["section"] == k and b["id"] in froms]
            if not any(b["section"] == k for b in good):
                warnings.append(f"{tag}: section {k!r} has no blocks and is never shown")
            elif first:
                words_check(f"{tag} section {k!r} title (shown from ch {min(first)})", title, min(first))
    return errors, warnings


def copy_check(articles: dict[str, dict], docs: list[dict], grams: src.ChapterRuns,
               ceiling: int | None = None) -> tuple[list[str], int]:
    """No block may share a run of COPY_RUN words with any chapter up to its from. Opens chapter text only up
    to the last published chapter, and the reader's ceiling when given, whatever a block's from says."""
    stop = max((d["chapter"] for d in docs), default=0)
    if ceiling is not None:
        stop = min(stop, ceiling)
    errors, n = [], 0
    for stem in sorted(articles):
        a = articles[stem]
        for b in a.get("blocks", []) if isinstance(a, dict) and isinstance(a.get("blocks"), list) else []:
            if not (isinstance(b, dict) and _int(b.get("from")) and isinstance(b.get("text"), str)):
                continue
            n += 1
            mine = set(src.runs(b["text"]))
            for c in range(1, min(b["from"], stop) + 1):
                if not mine or not grams.exists(c) or mine.isdisjoint(grams(c)):
                    continue
                hit = min(mine & grams(c))
                errors.append(f"lore {stem} block {b.get('id')!r} (from {b['from']}): copies {src.COPY_RUN}+ "
                              f"words from ch {c}: '{' '.join(hit)}'")
                break
    return errors, n


def _ranks(keys: list[str], first: dict[str, int]) -> dict[str, float]:
    """A number for each section that sorts the sections a reader has into the file's order. Sections are placed
    in the order they start, each midway between its neighbours among those already placed, so a rank depends
    only on sections that start no later than its own: it says nothing about sections still to come."""
    index = {k: i for i, k in enumerate(keys)}
    placed: list[tuple[int, float]] = []
    out: dict[str, float] = {}
    for k in sorted(keys, key=lambda k: (first[k], index[k])):
        lo = max((r for i, r in placed if i < index[k]), default=None)
        hi = min((r for i, r in placed if i > index[k]), default=None)
        if lo is None and hi is None:
            r = 1.0
        elif hi is None:
            r = lo + 1
        elif lo is None:
            r = hi - 1
        else:
            r = (lo + hi) / 2
        placed.append((index[k], r))
        out[k] = int(r) if r == int(r) else r
    return out


def publish(articles: dict[str, dict], docs: list[dict]) -> tuple[dict[int, list[dict]], set[str]]:
    """What the build files with each chapter, and the facts the articles have absorbed.

    Returns ({chapter: [{about, sections?, blocks}]}, fact ids to mark "lore": true). A block goes to the chapter
    of its from; a section goes with the first of its blocks. A fact about the entity is marked when its chapter
    is from the article's first block through written_through. Facts before the first block are not marked: a
    mark there would tell a reader that an article starts later. The page counts them as absorbed once the
    article shows, since W covers them."""
    shelf: dict[int, list[dict]] = {}
    marks: set[str] = set()
    about_facts: dict[str, list[tuple[int, str]]] = {}
    for d in docs:
        for f in d["facts"]:
            about_facts.setdefault(f["about"], []).append((d["chapter"], f["id"]))
    for stem in sorted(articles):
        a = articles[stem]
        blocks = a["blocks"]
        first: dict[str, int] = {}
        for b in blocks:
            if b["section"] != LEDE:
                first[b["section"]] = min(first.get(b["section"], b["from"]), b["from"])
        keys = [s["key"] for s in a["sections"] if s["key"] in first]
        ranks = _ranks(keys, first)
        records: dict[int, dict] = {}
        for b in blocks:
            records.setdefault(b["from"], {"about": a["about"], "sections": [], "blocks": []})
            records[b["from"]]["blocks"].append({k: b[k] for k in ("id", "section", "from", "order", "text", "basis",
                                                                   "replaces") if k in b})
        for s in a["sections"]:
            if s["key"] in first:
                records[first[s["key"]]]["sections"].append({"key": s["key"], "title": s["title"],
                                                             "rank": ranks[s["key"]]})
        for ch in sorted(records):
            rec = records[ch]
            if not rec["sections"]:
                del rec["sections"]
            shelf.setdefault(ch, []).append(rec)
        begin = min(b["from"] for b in blocks)
        marks.update(fid for ch, fid in about_facts.get(a["about"], []) if begin <= ch <= a["written_through"])
    return shelf, marks


# ---------- the reader's view, and the writer's sources ----------

LINK = REF_RE


def plain(text: str) -> str:
    return LINK.sub(lambda m: m.group(2) or m.group(1), text)


def visible(article: dict, at: int) -> list[dict]:
    """The blocks a reader at chapter `at` sees, in file order. Mirrors loreFor() in site/core/gate.js."""
    reached = [b for b in article["blocks"] if b["from"] <= at]
    gone = {r for b in reached for r in b.get("replaces", [])}
    return [b for b in reached if b["id"] not in gone]


def view(article: dict, at: int) -> tuple[dict | None, list[tuple[dict, list[dict]]], list[dict]]:
    """(lede, [(section, blocks)], all visible blocks) for a reader at chapter `at`."""
    blocks = visible(article, at)
    ledes = [b for b in blocks if b["section"] == LEDE]
    lede = max(ledes, key=lambda b: b["from"]) if ledes else None
    sections = []
    for section in article["sections"]:
        rows = sorted((b for b in blocks if b["section"] == section["key"]),
                      key=lambda b: (b.get("order", 0), b["from"]))
        if rows:
            sections.append((section, rows))
    return lede, sections, blocks


def render(path: str | Path, at: int) -> None:
    """Print an article as a reader who has finished chapter `at` sees it."""
    with open(path, encoding="utf-8-sig") as handle:
        article = json.load(handle)
    lede, sections, blocks = view(article, at)
    print(f"# {article['about']} as seen after chapter {at}\n")
    if lede:
        print(plain(lede["text"]) + "\n")
    for section, rows in sections:
        print(f"## {section['title']}\n")
        for b in rows:
            print(plain(b["text"]) + "\n")
    words = sum(len(plain(b["text"]).split()) for b in blocks)
    print(f"({len(blocks)} blocks, {words} words visible)")


def _chapters(series):
    chapters = []
    for path in sorted(glob.glob(os.path.join(series, "chapters", "c*.json"))):
        with open(path, encoding="utf-8") as handle:
            chapters.append(json.load(handle))
    return chapters


def sources(series, entity, through) -> None:
    """Print, chapter by chapter up to `through`, every published fact about the entity, every fact that links
    to it, and facts about its parts (ids that start with the entity's id and a hyphen); then each entity those
    facts link to, with the chapter it first appears and the names the facts give it."""
    chapters = [c for c in _chapters(series) if c["chapter"] <= through]
    first, record = {}, {}
    for c in chapters:
        for e in c["entities"]:
            first.setdefault(e["id"], c["chapter"])
            record.setdefault(e["id"], e)
    if entity not in record:
        sys.exit(f"{entity}: no such entity through chapter {through}")
    e = record[entity]
    print(f"# {e['name']} ({entity}, {e['type']}), first seen in chapter {first[entity]}\n")
    part = entity + "-"
    names, linked = {}, set()
    count = {"self": 0, "part": 0, "link": 0}
    for c in chapters:
        rows = []
        for f in c["facts"]:
            targets = [m.group(1) for m in LINK.finditer(f["text"])]
            if f["about"] == entity:
                kind = "self"
            elif f["about"].startswith(part):
                kind = "part"
            elif entity in targets:
                kind = "link"
            else:
                continue
            count[kind] += 1
            extra = "".join(f" {k}={f[k]!r}" for k in ("slot", "alias", "corrects", "same_as") if k in f)
            rows.append(f"- [{f['id']}] {kind} about={f['about']}{extra}: {f['text']}")
            linked.update(targets + [f["about"]])
            if "alias" in f:
                names.setdefault(f["about"], []).append((c["chapter"], f["alias"]))
        if rows:
            print(f"## Chapter {c['chapter']}: {c['title']}")
            print("\n".join(rows) + "\n")
    print(f"Facts: {count['self']} about it, {count['part']} about its parts, {count['link']} linking to it.\n")
    pieces = []
    for path in sorted(glob.glob(os.path.join(series, "synopses", "c*.json"))):
        with open(path, encoding="utf-8") as handle:
            for p in json.load(handle)["pieces"]:
                if p["about"] == entity and p["to"] <= through:
                    pieces.append(p)
    if pieces:
        print("## Existing story pieces (chronological summaries already published)")
        for p in sorted(pieces, key=lambda p: (p["from"], -p["to"])):
            print(f"- {p['from']}-{p['to']}: {p['text']}")
        print()
    print("## Entities these facts mention: first chapter, then names the facts give and when")
    for other in sorted(linked, key=lambda i: (first.get(i, 10**6), i)):
        if other not in record:
            continue
        given = ", ".join(f"{n!r} ch {ch}" for ch, n in names.get(other, []))
        print(f"- {other} [{record[other]['type']}] ch {first[other]} {record[other]['name']!r}"
              + (f"; also {given}" if given else ""))
