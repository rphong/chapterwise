"""Build the static site's data as aligned chapter blocks.

The reader's browser fetches only blocks that end at or before their chapter, so facts from later
chapters never reach the browser at all. The block plan must match planFetch() in site/gate.js;
tests/leak.test.mjs checks the built files with that function, for every chapter.

The wiki fills in gradually, so coverage may have gaps. A chapter with no published facts yet is written
as a placeholder ({"chapter": n, "missing": true, ...}) so every block still holds every chapter it spans.
"""
from __future__ import annotations

import shutil
from pathlib import Path

from . import synopsis
from .model import load_series, ranges, validate, write_json

LEVELS = (100, 10, 1)


def block_path(level: int, start: int) -> str:
    return f"b{level}/{start:04d}.json"


def placeholder(ch: int) -> dict:
    return {"chapter": ch, "missing": True, "title": "", "summary": "", "entities": [], "facts": []}


def build_series(series_dir: Path, out_root: Path) -> dict:
    meta, docs = load_series(series_dir)
    syn = synopsis.load(series_dir)
    errors, _ = validate(docs)
    errors += synopsis.validate(docs, syn)[0]
    if errors:
        raise SystemExit(f"{series_dir}: {len(errors)} validation error(s); run check first. First: {errors[0]}")
    if not docs:
        raise SystemExit(f"{series_dir}: no chapter files")
    sid = meta["id"]
    first, through = meta["first_chapter"], docs[-1]["chapter"]
    if docs[0]["chapter"] < first:
        raise SystemExit(f"{series_dir}: chapter {docs[0]['chapter']} is before first_chapter {first}")
    # Synopsis pieces ride in the chapter file of their last chapter, so they are gated with it.
    by_ch = {d["chapter"]: ({**d, "synopses": syn[d["chapter"]]} if syn.get(d["chapter"]) else d) for d in docs}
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
        "note": meta.get("note", ""),
    }
    write_json(out / "manifest.json", manifest)
    return {"id": sid, "title": meta["title"], "files": files, "first": first, "through": through,
            "covered": covered}


def build(series_dirs: list[Path], out_root: Path) -> list[dict]:
    built = [build_series(Path(s), Path(out_root)) for s in series_dirs]
    write_json(Path(out_root) / "index.json", {"series": [{"id": b["id"], "title": b["title"]} for b in built]})
    return built
