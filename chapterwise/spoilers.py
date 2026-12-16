"""The spoiler audit (tools/spoiler_audit.py) on a series' public files, read as the site shows them.

`check --sources` runs it over every chapter file, synopsis file and recap file, each at its own chapter, and over
every lore block at its from (`check --lore` over the named articles only). publish, publish-recap and merge-entity
run it on the files they are about to write, with the series as the write would leave it, and write none of them
when one would be flagged or when the audit cannot run. Link markup is read the way the site renders it at that
chapter: a label, or the entity's name then. Each flag that no row of <sources>/audit-allow.json covers is an
error naming the file, the line and the rule; a key the book first uses after the reader's ceiling
(<sources>/reader.json) is never printed.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

KINDS = ("chapters", "synopses", "recap")


class Unusable(Exception):
    """The audit cannot run: no book text or reader.json, or a broken series.json or allow file."""


def tool():
    """tools/spoiler_audit.py as a module."""
    try:
        from tools import spoiler_audit
    except ImportError:  # run from outside the repo: tools/ sits next to the package
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
        from tools import spoiler_audit
    return spoiler_audit


class Audit:
    """The book, the series' exempt title and the reviewed rows, read once for a run."""

    def __init__(self, sources_dir: Path, series_dir: Path):
        sa = self.sa = tool()
        try:
            self.book = sa.Book(Path(sources_dir))
            self.series = sa.Series(Path(series_dir))
            allow = Path(sources_dir) / "audit-allow.json"
            self.allow = sa.load_allow(allow if allow.is_file() else None)
        except sa.AuditError as e:
            raise Unusable(str(e)) from None

    def run(self, files: list[tuple[Path, str]], docs: list[dict]) -> tuple[list[str], dict]:
        """Audit each (path, text): a chapter, synopsis or recap file named cNNNN.json, or a lore article
        lore/<id>.json, as it stands or as it is about to be written. docs are the series' chapters, which give each
        bare link its name. Returns (one error per flag no reviewed row covers, and per unreadable file; counts)."""
        sa = self.sa
        names = sa.Names(docs)
        errors: list[str] = []
        units = []
        for path, text in files:
            try:
                units.extend(sa.file_units(Path(path).as_posix(), text, sa.limit_of(Path(path)), names))
            except sa.AuditError as e:
                errors.append(f"spoiler audit: {e}")
        flags, stats = sa.scan_units(self.book, units, self.series)
        counts = {"files": len(files), "lines": stats["lines"], "flagged": 0, "withheld": 0, "allowed": 0,
                  "unreadable": len(errors)}
        for r in sorted(flags.values(), key=sa.row_order):
            if sa.allowed(r, self.allow):
                counts["allowed"] += 1
                continue
            counts["flagged"] += 1
            counts["withheld"] += r["chapter"] > self.book.ceiling
            errors.append(f"spoiler audit: {sa.describe(self.book, r)}")
        return errors, counts


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def _blocks(text: str) -> int:
    try:
        a = json.loads(text.lstrip("﻿"))
    except ValueError:
        return 0
    return len(a["blocks"]) if isinstance(a, dict) and isinstance(a.get("blocks"), list) else 0


def check(series_dir: Path, sources_dir: Path, docs: list[dict],
          lore_ids: list[str] | None = None) -> tuple[list[str], str]:
    """The audit for `check --sources`: every chapter, synopsis and recap file and every lore article of the series,
    or with lore_ids only those articles. Returns (errors, a line of counts to print)."""
    series_dir = Path(series_dir)
    try:
        audit = Audit(sources_dir, series_dir)
    except Unusable as e:
        return [f"spoiler audit: {e}"], "sources: spoiler audit could not run"
    files: list[tuple[Path, str]] = []
    count: dict[str, int] = {}
    for kind in KINDS if lore_ids is None else ():
        found = sorted((series_dir / kind).glob("c[0-9][0-9][0-9][0-9].json"))
        files += [(p, _read(p)) for p in found]
        count[kind] = len(found)
    lore = (sorted((series_dir / "lore").glob("*.json")) if lore_ids is None
            else [series_dir / "lore" / f"{i}.json" for i in lore_ids])
    articles = [(p, _read(p)) for p in lore if p.is_file()]
    files += articles
    blocks = sum(_blocks(text) for _, text in articles)
    errors, n = audit.run(files, docs)
    where = (f"{count['chapters']} chapter, {count['synopses']} synopsis and {count['recap']} recap file(s) and "
             if lore_ids is None else "")
    line = (f"sources: spoiler audit, links as the site shows them, over {where}{blocks} lore block(s) in "
            f"{len(articles)} article(s): {n['flagged']} flagged ({n['withheld']} with the key withheld, past the "
            f"reader's ceiling), {n['allowed']} reviewed and allowed")
    return errors, line


def refusals(sources_dir: Path, series_dir: Path, docs: list[dict], outputs: list[tuple[Path, str]]) -> list[str]:
    """Why a writer must not write outputs [(path, text about to be written)]: one error per flag, read with docs as
    the series' chapters after the write, or the reason the audit cannot run. Empty when every file is clean."""
    if not outputs:
        return []
    try:
        audit = Audit(sources_dir, series_dir)
    except Unusable as e:
        return [f"spoiler audit: {e}; nothing is written unaudited"]
    return audit.run(outputs, docs)[0]
