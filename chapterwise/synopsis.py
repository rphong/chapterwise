"""Synopsis pieces: a running "story so far" for each entity, written once and never rewritten.

A piece summarises what happened to one entity across a span of chapters, [from, to], and is filed under
chapter `to`. It ships in the same block as chapter `to`, so a reader sees it only once they have finished
every chapter it draws on. A reader at chapter N sees:

  1. the largest pieces with to <= N, stitched in order (a long piece replaces the shorter ones inside it),
  2. then the facts that no shown piece covers yet, usually the last few chapters.

So nothing is regenerated per chapter. 10-chapter pieces are written after each batch; longer pieces
(say 50 chapters) later replace runs of short ones once a stretch is finished. Pieces must be nested or
disjoint, never partly overlapping, so the cover is unambiguous.

Pieces are written from published facts only, never from the book, and cite those facts in `basis`.

Files: data/<series>/synopses/cNNNN.json = {"chapter": N, "pieces": [{about, from, to, text, basis}, ...]}
"""
from __future__ import annotations

import re
from pathlib import Path

from . import sources
from .model import REF_RE, chapter_file, read_json, visible, write_json

PIECE_KEYS = {"about", "from", "to", "text", "basis"}
MAX_PIECE_CHARS = 1200


def folder(series_dir: Path) -> Path:
    return Path(series_dir) / "synopses"


def load(series_dir: Path) -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = {}
    d = folder(series_dir)
    if not d.exists():
        return out
    for p in sorted(d.glob("c[0-9][0-9][0-9][0-9].json")):
        doc = read_json(p)
        ch = int(p.stem[1:])
        if doc.get("chapter") != ch:
            raise SystemExit(f"{p}: 'chapter' is {doc.get('chapter')!r}, file name says {ch}")
        out[ch] = doc.get("pieces", [])
    return out


def _index(docs: list[dict]):
    intro, facts = {}, {}
    for d in docs:
        for e in d["entities"]:
            intro.setdefault(e["id"], d["chapter"])
        for f in d["facts"]:
            facts[f["id"]] = (d["chapter"], f)
    return intro, facts


def _relates(f: dict, eid: str) -> bool:
    return f["about"] == eid or f.get("same_as") == eid or eid in ref_ids(f["text"])


def ref_ids(text: str) -> set[str]:
    return {m.group(1) for m in REF_RE.finditer(text)}


def validate(docs: list[dict], syn: dict[int, list[dict]]) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    intro, facts = _index(docs)
    published = {d["chapter"] for d in docs}
    spans: dict[str, list[tuple[int, int, int]]] = {}
    for ch in sorted(syn):
        tag = f"synopsis ch {ch}"
        if ch not in published:
            errors.append(f"{tag}: chapter {ch} has no published facts, so its pieces would never be shown")
        for i, p in enumerate(syn[ch]):
            where = f"{tag} piece {i + 1}"
            if not isinstance(p, dict) or set(p) != PIECE_KEYS:
                errors.append(f"{where}: must have exactly keys {sorted(PIECE_KEYS)}")
                continue
            a, lo, hi, text, basis = p["about"], p["from"], p["to"], p["text"], p["basis"]
            if not (isinstance(lo, int) and isinstance(hi, int)) or hi != ch or lo > hi or lo < 1:
                errors.append(f"{where}: needs integer from <= to, with to = {ch} (the file's chapter); "
                              f"got from={lo!r} to={hi!r}")
                continue
            where = f"{where} ({a}, {lo}-{hi})"
            if a not in intro:
                errors.append(f"{where}: unknown entity {a!r}")
            elif intro[a] > hi:
                errors.append(f"{where}: entity {a!r} is introduced later, in ch {intro[a]}")
            if not isinstance(text, str) or not text.strip():
                errors.append(f"{where}: text must be a non-empty string")
                continue
            if len(visible(text)) > MAX_PIECE_CHARS:
                errors.append(f"{where}: {len(visible(text))} visible chars (max {MAX_PIECE_CHARS})")
            for rid in ref_ids(text):
                if rid not in intro:
                    errors.append(f"{where}: links unknown entity {rid!r}")
                elif intro[rid] > hi:
                    errors.append(f"{where}: links {rid!r}, introduced later, in ch {intro[rid]}")
            if not isinstance(basis, list) or not basis:
                errors.append(f"{where}: basis must list the fact ids it summarises")
                continue
            related = 0
            for fid in basis:
                if fid not in facts:
                    errors.append(f"{where}: basis fact {fid!r} does not exist")
                    continue
                fch, f = facts[fid]
                if not lo <= fch <= hi:
                    errors.append(f"{where}: basis fact {fid!r} is from ch {fch}, outside {lo}-{hi}")
                related += _relates(f, a)
            if related == 0:
                errors.append(f"{where}: no basis fact is about {a!r}, links it, or reveals it")
            spans.setdefault(a, []).append((lo, hi, ch))
    for a, ss in spans.items():
        ss.sort()
        for i, (lo, hi, _) in enumerate(ss):
            for lo2, hi2, _ in ss[i + 1:]:
                if (lo, hi) == (lo2, hi2):
                    errors.append(f"synopsis: {a!r} has two pieces for {lo}-{hi}")
                elif lo2 <= hi and not (lo <= lo2 and hi2 <= hi) and not (lo2 <= lo and hi <= hi2):
                    errors.append(f"synopsis: {a!r} pieces {lo}-{hi} and {lo2}-{hi2} partly overlap; "
                                  f"pieces must be nested or disjoint")
    return errors, warnings


def copy_check(syn: dict[int, list[dict]], text_dir: Path) -> tuple[list[str], int]:
    """No piece may share a run of COPY_RUN words with any chapter it covers."""
    errors, n = [], 0
    grams_cache: dict[int, set] = {}

    def grams(c: int) -> set:
        if c not in grams_cache:
            w = sources.words(sources.chapter_text(text_dir, c))
            grams_cache[c] = {tuple(w[i:i + sources.COPY_RUN]) for i in range(len(w) - sources.COPY_RUN + 1)}
        return grams_cache[c]

    for ch, pieces in sorted(syn.items()):
        for p in pieces:
            n += 1
            sw = sources.words(sources.strip_markup(p.get("text", "")))
            runs = [tuple(sw[i:i + sources.COPY_RUN]) for i in range(len(sw) - sources.COPY_RUN + 1)]
            for c in range(p["from"], p["to"] + 1):
                if not (Path(text_dir) / f"c{c:04d}.txt").exists():
                    continue
                hit = next((r for r in runs if r in grams(c)), None)
                if hit:
                    errors.append(f"synopsis ch {ch} ({p['about']}): copies {sources.COPY_RUN}+ words from "
                                  f"ch {c}: '{' '.join(hit)}'")
                    break
    return errors, n


def cover(pieces: list[dict]) -> list[dict]:
    """The pieces a reader sees: drop any piece inside a larger one, then order by chapter.
    Mirrors synopsisFor() in site/gate.js."""
    keep = [p for p in pieces if not any(q is not p and q["from"] <= p["from"] and p["to"] <= q["to"]
                                         and (q["from"], q["to"]) != (p["from"], p["to"]) for q in pieces)]
    return sorted(keep, key=lambda p: p["from"])


def todo(docs: list[dict], syn: dict[int, list[dict]], lo: int, hi: int, min_facts: int) -> list[dict]:
    """Entities with at least min_facts facts about them in [lo, hi] that no existing piece covers yet."""
    spans: dict[str, list[tuple[int, int]]] = {}
    for ps in syn.values():
        for p in ps:
            spans.setdefault(p["about"], []).append((p["from"], p["to"]))
    names, intro = {}, {}
    window = [(d["chapter"], f) for d in docs if lo <= d["chapter"] <= hi for f in d["facts"]]
    for d in docs:
        if d["chapter"] > hi:
            break
        for e in d["entities"]:
            names.setdefault(e["id"], e)
            intro.setdefault(e["id"], d["chapter"])
    out = []
    for eid, e in names.items():
        own = [(c, f) for c, f in window if f["about"] == eid
               and not any(a <= c <= b for a, b in spans.get(eid, []))]
        if len(own) < min_facts:
            continue
        related = [(c, f) for c, f in window if f["about"] != eid and _relates(f, eid)]
        prior = sorted((p for ps in syn.values() for p in ps if p["about"] == eid and p["to"] < lo),
                       key=lambda p: p["from"])
        out.append({"id": eid, "name": e["name"], "type": e["type"], "intro": intro[eid],
                    "own": own, "related": related, "prior": cover(prior)})
    out.sort(key=lambda x: -len(x["own"]))
    return out


def rollup_todo(syn: dict[int, list[dict]], lo: int, hi: int, min_pieces: int) -> list[dict]:
    """Entities with at least min_pieces pieces inside [lo, hi] and no piece covering all of it: candidates
    for one longer piece that replaces them in the reader's cover."""
    inside: dict[str, list[dict]] = {}
    whole: set[str] = set()
    for ps in syn.values():
        for p in ps:
            if p["from"] <= lo and hi <= p["to"]:
                whole.add(p["about"])
            elif lo <= p["from"] and p["to"] <= hi:
                inside.setdefault(p["about"], []).append(p)
    out = [{"id": a, "pieces": cover(ps)} for a, ps in inside.items() if a not in whole and len(cover(ps)) >= min_pieces]
    out.sort(key=lambda x: -len(x["pieces"]))
    return out


def rewrite_ids(series_dir: Path, fold: str, keep: str) -> int:
    """After a merge, point synopsis pieces at the kept id. Returns files changed."""
    changed = 0
    pat = re.compile(r"\[\[" + re.escape(fold) + r"(\|[^\]]+)?\]\]")
    for p in sorted(folder(series_dir).glob("c[0-9][0-9][0-9][0-9].json")) if folder(series_dir).exists() else []:
        doc = read_json(p)
        before = repr(doc)
        for piece in doc.get("pieces", []):
            if piece.get("about") == fold:
                piece["about"] = keep
            piece["text"] = pat.sub(lambda m: f"[[{keep}{m.group(1) or ''}]]", piece.get("text", ""))
        if repr(doc) != before:
            write_json(p, doc)
            changed += 1
    return changed


def write_pieces(series_dir: Path, ch: int, pieces: list[dict]) -> Path:
    p = folder(series_dir) / chapter_file(ch)
    write_json(p, {"chapter": ch, "pieces": pieces})
    return p
