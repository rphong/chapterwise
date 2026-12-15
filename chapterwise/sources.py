"""Checks that need the book's text, which lives outside the repository.

- Evidence: every extracted fact carries a verbatim quote, and the quote must occur in its own chapter.
  This proves the fact's basis is on the page by that chapter. It does not prove the paraphrase is faithful.
- Copying: no fact or summary may share a run of COPY_RUN words with the chapter text.
- Projection: each published chapter file must equal its extract with the evidence removed.
"""
from __future__ import annotations

import re
import unicodedata
from pathlib import Path

from .model import load_docs, public_projection, read_json, chapter_file

COPY_RUN = 10
_TRANS = str.maketrans({
    "‘": "'", "’": "'", "‚": "'", "‛": "'",
    "“": '"', "”": '"', "„": '"', "‟": '"',
    "–": "-", "—": "-", "−": "-", " ": " ",  # prose-lint: allow
})


def norm_text(s: str) -> str:
    s = unicodedata.normalize("NFKC", s).translate(_TRANS).replace("…", "...")
    return re.sub(r"\s+", " ", s).strip().lower()


def words(s: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", norm_text(s))


def chapter_text(text_dir: Path, ch: int) -> str:
    p = Path(text_dir) / f"c{ch:04d}.txt"
    if not p.exists():
        raise SystemExit(f"missing chapter text {p}; run `python -m chapterwise ingest` first")
    return p.read_text(encoding="utf-8")


def strip_markup(s: str) -> str:
    """Replace [[id|label]] with label (or id) so copy checks see the words a reader sees."""
    return re.sub(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]", lambda m: m.group(2) or m.group(1).replace("-", " "), s)


def runs(s: str) -> list[tuple[str, ...]]:
    """Every run of COPY_RUN consecutive words in a written text, links read as the words a reader sees."""
    w = words(strip_markup(s))
    return [tuple(w[i:i + COPY_RUN]) for i in range(len(w) - COPY_RUN + 1)]


class ChapterRuns:
    """The COPY_RUN-word runs of each chapter's text, read once and only for the chapters asked about.
    One instance serves the synopsis and lore copy checks of a run."""

    def __init__(self, text_dir: Path):
        self.text_dir = Path(text_dir)
        self._runs: dict[int, set] = {}

    def exists(self, ch: int) -> bool:
        return (self.text_dir / f"c{ch:04d}.txt").exists()

    def __call__(self, ch: int) -> set:
        if ch not in self._runs:
            w = words(chapter_text(self.text_dir, ch))
            self._runs[ch] = {tuple(w[i:i + COPY_RUN]) for i in range(len(w) - COPY_RUN + 1)}
        return self._runs[ch]


def check_extracts(extract_docs: list[dict], text_dir: Path) -> tuple[list[str], dict]:
    """Evidence and copy checks over extract docs. Returns (errors, stats)."""
    errors: list[str] = []
    n_facts = n_found = n_texts = 0
    for doc in extract_docs:
        ch = doc["chapter"]
        raw = chapter_text(text_dir, ch)
        body = norm_text(raw)
        w = words(raw)
        grams = {tuple(w[i:i + COPY_RUN]) for i in range(len(w) - COPY_RUN + 1)}

        def copied(s: str):
            sw = words(strip_markup(s))
            for i in range(len(sw) - COPY_RUN + 1):
                if tuple(sw[i:i + COPY_RUN]) in grams:
                    return " ".join(sw[i:i + COPY_RUN])
            return None

        for label, s in [("summary", doc.get("summary", ""))] + [
                (f"fact {f.get('id')!r}", f.get("text", "")) for f in doc.get("facts", [])]:
            n_texts += 1
            hit = copied(s) if isinstance(s, str) else None
            if hit:
                errors.append(f"ch {ch} {label}: copies {COPY_RUN}+ words from the chapter: '{hit}'")
        for f in doc.get("facts", []):
            n_facts += 1
            ev = f.get("evidence")
            if not isinstance(ev, str) or not ev.strip():
                errors.append(f"ch {ch} fact {f.get('id')!r}: no evidence quote")
                continue
            q = norm_text(ev).strip(" .,;:!?\"'")
            if q and q in body:
                n_found += 1
            else:
                errors.append(f"ch {ch} fact {f.get('id')!r}: evidence not found verbatim in ch {ch}: {ev[:80]!r}")
    return errors, {"facts": n_facts, "evidence_found": n_found, "texts_checked": n_texts}


def check_projection(series_dir: Path, extract_docs: list[dict]) -> list[str]:
    errors = []
    for doc in extract_docs:
        p = Path(series_dir) / "chapters" / chapter_file(doc["chapter"])
        if not p.exists():
            errors.append(f"ch {doc['chapter']}: extracted but not published ({p.name} missing)")
        elif read_json(p) != public_projection(doc):
            errors.append(f"ch {doc['chapter']}: published file differs from its extract; re-run publish")
    return errors


def load_extracts(extract_dir: Path, chapters: set[int] | None = None) -> list[dict]:
    return load_docs(Path(extract_dir), chapters)
