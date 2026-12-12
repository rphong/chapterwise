"""Multi-session bookkeeping: the ledger, what to extract next, worker briefs, duplicate candidates.

The wiki is filled bottom-up over many sessions. Nothing here assumes a session remembers the last one:
the state lives in files.

- data/<series>/chapters/  what is published (the source of truth for coverage)
- <sources>/extract/       extracted but maybe not yet published (work in progress)
- data/<series>/ledger.jsonl  an append-only log the tools write themselves: publishes, merges, reviews
- <sources>/reader.json    private: {"ceiling": N}, the last chapter the reader has finished. Extraction
                           never goes past it, so nothing an operator sees can spoil the reader.
"""
from __future__ import annotations

import datetime as dt
import json
import re
from pathlib import Path

from . import model

LEDGER = "ledger.jsonl"
STOP = {"the", "of", "a", "an", "mr", "mrs", "miss", "ms", "sir", "lady", "family", "club", "street"}


def now() -> str:
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def log(series_dir: Path, kind: str, **fields) -> dict:
    """Append one record to the series ledger. Callers pass measured values, never typed-in ones."""
    if "evidence" in fields:  # CI rejects any "evidence" key under data/: that name is for private quotes
        raise ValueError("ledger field 'evidence' is reserved for private quotes; use another name")
    rec = {"at": now(), "kind": kind, **fields}
    p = Path(series_dir) / LEDGER
    with p.open("a", encoding="utf-8", newline="\n") as fh:
        fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return rec


def read_ledger(series_dir: Path) -> list[dict]:
    p = Path(series_dir) / LEDGER
    if not p.exists():
        return []
    return [json.loads(line) for line in p.read_text(encoding="utf-8").splitlines() if line.strip()]


def reader_ceiling(sources_dir: Path | None, meta: dict) -> tuple[int, str]:
    """(ceiling, where it came from). A missing reader.json means no reader limit beyond the book."""
    if sources_dir:
        p = Path(sources_dir) / "reader.json"
        if p.exists():
            r = model.read_json(p)
            c = r.get("ceiling")
            if not isinstance(c, int):
                raise SystemExit(f"{p}: 'ceiling' must be an integer chapter, got {c!r}")
            return c, str(p)
    return meta["last_chapter"], "book end (no reader.json)"


def extract_chapters(sources_dir: Path | None) -> set[int]:
    if not sources_dir:
        return set()
    return {int(p.stem[1:]) for p in (Path(sources_dir) / "extract").glob("c[0-9][0-9][0-9][0-9].json")}


def plan_batches(meta: dict, published: set[int], extracted: set[int], ceiling: int,
                 batches: int, size: int) -> list[tuple[int, int]]:
    """The lowest chapters with nothing published or extracted, up to the ceiling, as contiguous batches.

    Lowest first, so each batch can reuse the entity ids of everything before it (bottom-up)."""
    todo = [c for c in range(meta["first_chapter"], min(ceiling, meta["last_chapter"]) + 1)
            if c not in published and c not in extracted]
    out: list[tuple[int, int]] = []
    for lo, hi in model.ranges(todo):
        c = lo
        while c <= hi and len(out) < batches:
            out.append((c, min(hi, c + size - 1)))
            c += size
        if len(out) >= batches:
            break
    return out


def render_brief(template: str, **values) -> str:
    def sub(m):
        key = m.group(1)
        if key not in values:
            raise SystemExit(f"worker brief template uses {{{key}}}, which `next` does not provide")
        return str(values[key])
    return re.sub(r"\{([a-z_][a-z0-9_]*)\}", sub, template)


def _tokens(s: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", s.lower()) if w not in STOP}


def reviewed_distinct(series_dir: Path) -> set[frozenset]:
    """Pairs a reconcile step already judged to be different things: data/<series>/distinct.json."""
    p = Path(series_dir) / "distinct.json"
    if not p.exists():
        return set()
    return {frozenset(pair) for pair, _why in ((r["pair"], r["why"]) for r in model.read_json(p)["pairs"])}


def duplicate_candidates(docs: list[dict], distinct: set[frozenset] = frozenset()) -> list[tuple]:
    """Pairs of entities that may name the same thing: same type and one name's words inside the other's.

    Pairs already joined by same_as facts are left out, also when the join runs through a third entity (two
    pages each revealed to be the same person). Deciding is a judgement call (see RUNBOOK.md): a merge says
    they were always one entity; same_as says the story reveals they are one."""
    defs: dict[str, tuple[int, str, str]] = {}
    names: dict[str, set[str]] = {}
    root: dict[str, str] = {}

    def group(x: str) -> str:
        while root.get(x, x) != x:
            x = root[x]
        return x

    for d in docs:
        for e in d["entities"]:
            defs.setdefault(e["id"], (d["chapter"], e["type"], e["name"]))
            names.setdefault(e["id"], set()).add(e["name"])
        for f in d["facts"]:
            if f.get("alias"):
                names.setdefault(f["about"], set()).add(f["alias"])
            if f.get("same_as"):
                ga, gb = group(f["about"]), group(f["same_as"])
                if ga != gb:
                    root[ga] = gb
    ids = sorted(defs, key=lambda i: (defs[i][0], i))
    out = []
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            (ca, ta, na), (cb, tb, nb) = defs[a], defs[b]
            if ta != tb or group(a) == group(b) or frozenset((a, b)) in distinct:
                continue
            for x in names[a]:
                for y in names[b]:
                    A, B = _tokens(x), _tokens(y)
                    if A and B and (A <= B or B <= A):
                        out.append((ta, a, ca, na, b, cb, nb))
                        break
                else:
                    continue
                break
    return out
