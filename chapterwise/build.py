"""Build the static site's data as aligned chapter blocks.

The reader's browser fetches only blocks that end at or before their chapter, so facts from later
chapters never reach the browser at all. The block plan must match planFetch() in site/gate.js;
tests/leak.test.mjs checks the built files with that function, for every chapter.

The wiki fills in gradually, so coverage may have gaps. A chapter with no published facts yet is written
as a placeholder ({"chapter": n, "missing": true, ...}) so every block still holds every chapter it spans.

Lore articles ride in the same files: each article block sits in the entry of the chapter it starts at, and
facts an article has absorbed carry "lore": true (see chapterwise/lore.py).
"""
from __future__ import annotations

import shutil
from pathlib import Path

from . import lore, recap, synopsis
from .model import load_series, ranges, validate, write_json

LEVELS = (100, 10, 1)


def block_path(level: int, start: int) -> str:
    return f"b{level}/{start:04d}.json"


def placeholder(ch: int) -> dict:
    return {"chapter": ch, "missing": True, "title": "", "summary": "", "entities": [], "facts": []}


def validate_recap(docs: list[dict], groups: dict[int, list[dict]]) -> list[str]:
    """Guard hand-edited public files too, before replacing any site data."""
    chapters = {d["chapter"] for d in docs}
    facts = {f["id"]: d["chapter"] for d in docs for f in d["facts"]}
    widths = {"note": 1, "block": 10, "rollup": 50}
    errors = []
    for end, pieces in groups.items():
        if end not in chapters or not pieces:
            errors.append(f"recap ch {end}: missing chapter or pieces")
            continue
        seen = set()
        for i, p in enumerate(pieces, 1):
            tag = f"recap ch {end} piece {i}"
            lo, hi, kind = p["from"], p["to"], p["kind"]
            if (type(lo) is not int or lo not in chapters
                    or not isinstance(kind, str) or widths.get(kind) != hi - lo + 1 or kind in seen):
                errors.append(f"{tag}: invalid or duplicate span")
                continue
            seen.add(kind)
            if not isinstance(p["text"], str) or not p["text"].strip():
                errors.append(f"{tag}: missing text")
            basis = p["basis"]
            if not isinstance(basis, list) or not basis or any(
                not isinstance(fid, str) or fid not in facts or not lo <= facts[fid] <= hi for fid in basis
            ):
                errors.append(f"{tag}: missing or out-of-range basis")
    return errors


def build_series(series_dir: Path, out_root: Path) -> dict:
    meta, docs = load_series(series_dir)
    syn = synopsis.load(series_dir)
    recaps = recap.load(series_dir)
    articles = lore.load(series_dir)
    errors, _ = validate(docs)
    errors += synopsis.validate(docs, syn)[0]
    errors += validate_recap(docs, recaps)
    errors += lore.validate(docs, articles)[0]
    if errors:
        raise SystemExit(f"{series_dir}: {len(errors)} validation error(s); run check first. First: {errors[0]}")
    if not docs:
        raise SystemExit(f"{series_dir}: no chapter files")
    sid = meta["id"]
    first, through = meta["first_chapter"], docs[-1]["chapter"]
    if docs[0]["chapter"] < first:
        raise SystemExit(f"{series_dir}: chapter {docs[0]['chapter']} is before first_chapter {first}")
    # Synopsis pieces ride in the chapter file of their last chapter, and lore blocks in the chapter file they
    # start at, so each is gated with its chapter.
    shelf, absorbed = lore.publish(articles, docs)

    def entry(d: dict) -> dict:
        ch = d["chapter"]
        if not (syn.get(ch) or shelf.get(ch) or any(f["id"] in absorbed for f in d["facts"])):
            return d
        e = {**d, "facts": [{**f, "lore": True} if f["id"] in absorbed else f for f in d["facts"]]}
        if syn.get(ch):
            e["synopses"] = syn[ch]
        if shelf.get(ch):
            e["lore"] = shelf[ch]
        return e

    by_ch = {d["chapter"]: entry(d) for d in docs}
    out = Path(out_root) / sid
    if out.exists():
        shutil.rmtree(out)
    files = 0
    for level in LEVELS:
        start = -(-first // level) * level  # first multiple of level at or after `first`
        while start + level - 1 <= through:
            chapters = [by_ch.get(c) or placeholder(c) for c in range(start, start + level)]
            write_json(out / block_path(level, start), {"series": sid, "level": level, "start": start,
                                                        "chapters": chapters})
            files += 1
            start += level
    # Recaps are requested separately, only when the reader asks to catch up.
    for ch, pieces in recaps.items():
        recap.write(out / "recap", ch, pieces)
    covered = ranges(by_ch)
    manifest = {
        "id": sid,
        "title": meta["title"],
        "author": meta.get("author", ""),
        "first_chapter": first,
        "last_chapter": meta["last_chapter"],
        "extracted_through": through,
        "covered": covered,
        "levels": list(LEVELS),
        "recap": sorted(recaps),
        "note": meta.get("note", ""),
    }
    write_json(out / "manifest.json", manifest)
    return {"id": sid, "title": meta["title"], "files": files, "first": first, "through": through,
            "covered": covered}


def build(series_dirs: list[Path], out_root: Path) -> list[dict]:
    built = [build_series(Path(s), Path(out_root)) for s in series_dirs]
    write_json(Path(out_root) / "index.json", {"series": [{"id": b["id"], "title": b["title"]} for b in built]})
    return built
