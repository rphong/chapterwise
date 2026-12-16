"""Publish checked recap spans, filing each piece at the chapter that completes it."""
from __future__ import annotations

import json
import re
from pathlib import Path

from . import spoilers
from .model import chapter_file, load_docs, read_json, write_text


def text(chapter: int, pieces: list[dict]) -> str:
    """A recap file as written. Use the JSON Unicode escape for paragraph breaks in both public copies."""
    raw = json.dumps({"chapter": chapter, "pieces": pieces}, ensure_ascii=False, indent=2)
    # The raw-file audit can read the n in \n as part of the following name.
    # Match escaped backslashes first so literal backslash-n stays literal.
    raw = re.sub(r"\\\\|\\n", lambda m: r"\u000a" if m[0] == r"\n" else m[0], raw)
    return raw + "\n"


def write(folder: Path, chapter: int, pieces: list[dict]) -> None:
    write_text(folder / chapter_file(chapter), text(chapter, pieces))


def load(series_dir: Path) -> dict[int, list[dict]]:
    out = {}
    for path in sorted((series_dir / "recap").glob("c[0-9][0-9][0-9][0-9].json")):
        doc = read_json(path)
        ch = int(path.stem[1:])
        if (not isinstance(doc, dict) or doc.keys() != {"chapter", "pieces"}
                or type(doc["chapter"]) is not int or doc["chapter"] != ch
                or not isinstance(doc["pieces"], list)):
            raise SystemExit(f"{path}: expected chapter {ch} and a list of pieces")
        for p in doc["pieces"]:
            if (not isinstance(p, dict) or p.keys() != {"kind", "from", "to", "text", "basis"}
                    or type(p["to"]) is not int or p["to"] != ch):
                raise SystemExit(f"{path}: invalid or misplaced recap piece")
        out[ch] = doc["pieces"]
    return out


def publish(series_dir: Path, sources_dir: Path) -> int:
    from tools import check_recap as checker

    incoming = {}
    accepted = skipped = 0
    for path in sorted((sources_dir / "recap").glob("*.json")):
        try:
            # Read once. Another writer can replace the span while we check it.
            doc = checker.read(path)
            rows = list(checker.pieces(doc))
            # JSON accepts escaped, unpaired surrogates. Reject them before a
            # UTF-8 write can truncate a previously published chapter.
            for _, _, _, row in rows:
                row["text"].encode("utf-8")
            last = max(hi for _, _, hi, _ in rows)  # A rollup can extend beyond the notes.
            index = checker.load_index(sources_dir, series_dir, doc["from"], last)
            issues = checker.check(doc, index)
            if issues:
                layer, lo, kind, reason = issues[0]
                raise checker.Invalid(f"{len(issues)} error(s), first {layer} {lo} {kind}: {reason}")
        except (checker.Invalid, OSError, ValueError, TypeError, KeyError, RecursionError) as exc:
            # Only the checker's own diagnostics are safe to print verbatim.
            print(f"skipped {path.name}: {exc if isinstance(exc, checker.Invalid) else type(exc).__name__}")
            skipped += 1
            continue
        accepted += 1
        for layer, lo, hi, row in rows:
            piece = {"kind": layer.removesuffix("s"), "from": lo, "to": hi,
                     "text": row["text"], "basis": row["basis"]}
            incoming.setdefault(hi, {})[lo] = piece

    # Merge by window. A new note can end where an older span's rollup ends.
    existing = load(series_dir)
    outputs = []
    for ch, updates in sorted(incoming.items()):
        merged = {p["from"]: p for p in existing.get(ch, [])}
        merged.update(updates)
        pieces = [merged[lo] for lo in sorted(merged, reverse=True)]
        outputs.append((series_dir / "recap" / chapter_file(ch), text(ch, pieces)))
    # Every file is audited as the site shows it before any is written; one flag stops them all.
    refused = spoilers.refusals(sources_dir, series_dir, load_docs(series_dir / "chapters"), outputs)
    if refused:
        for e in refused:
            print(f"ERROR: {e}")
        print(f"nothing published: {len(refused)} spoiler audit error(s) in the {len(outputs)} recap file(s) "
              f"to write; reword, or add a reviewed row for a true non-issue")
        return 1
    for path, raw in outputs:
        write_text(path, raw)
    count = sum(len(rows) for rows in incoming.values())
    print(f"published {count} recap piece(s) in {len(incoming)} file(s) from {accepted} span(s), "
          f"skipped {skipped} span(s)")
    return 0 if accepted else 1
