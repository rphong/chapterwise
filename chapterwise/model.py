"""The fact store: one JSON file per chapter, and the rules that keep it spoiler-safe.

A fact's reveal point is the chapter file it lives in. Nothing else carries a chapter number,
so a fact cannot claim to be revealed earlier than the chapter that holds it.
"""
from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

ENTITY_TYPES = {"character", "group", "place", "item", "concept", "event"}
ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
FACT_ID_RE = re.compile(r"^c(\d{4})-(\d{2,3})$")
REF_RE = re.compile(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]")
CHAPTER_KEYS = {"chapter", "title", "summary", "entities", "facts"}
ENTITY_KEYS = {"id", "type", "name"}
FACT_REQUIRED = {"id", "about", "text"}
FACT_OPTIONAL = {"slot", "corrects", "alias", "same_as"}
PUBLIC_FACT_KEYS = FACT_REQUIRED | FACT_OPTIONAL
EXTRACT_FACT_KEYS = PUBLIC_FACT_KEYS | {"evidence"}
MAX_FACT_CHARS = 400
MAX_SUMMARY_CHARS = 1200


def chapter_file(ch: int) -> str:
    return f"c{ch:04d}.json"


def norm_name(s: str) -> str:
    # Apostrophes join a word rather than split it: "Azik’s" and "Azik's" must normalise alike.
    s = re.sub(r"[\u2019\u2018'`]", "", s)
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def refs(text: str) -> list[str]:
    return [m.group(1) for m in REF_RE.finditer(text)]


def visible(text: str) -> str:
    """Text as a reader sees it: [[id|label]] -> label, [[id]] -> id words. Length limits apply to this."""
    return REF_RE.sub(lambda m: m.group(2) or m.group(1).replace("-", " "), text)


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def json_text(obj) -> str:
    """The repository's JSON format, exactly as write_json writes it."""
    return json.dumps(obj, ensure_ascii=False, indent=2) + "\n"


def write_text(path: Path, text: str) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def write_json(path: Path, obj) -> None:
    write_text(path, json_text(obj))


def load_docs(folder: Path, chapters: set[int] | None = None) -> list[dict]:
    """Load chapter docs from cNNNN.json files, sorted by chapter. Filename and content must agree."""
    docs = []
    for p in sorted(Path(folder).glob("c[0-9][0-9][0-9][0-9].json")):
        ch = int(p.stem[1:])
        if chapters is not None and ch not in chapters:
            continue
        doc = read_json(p)
        if doc.get("chapter") != ch:
            raise SystemExit(f"{p}: file is for chapter {ch} but says chapter {doc.get('chapter')!r}")
        docs.append(doc)
    return docs


def load_series(series_dir: str | Path) -> tuple[dict, list[dict]]:
    d = Path(series_dir)
    meta = read_json(d / "series.json")
    for key in ("id", "title", "first_chapter", "last_chapter"):
        if key not in meta:
            raise SystemExit(f"{d / 'series.json'}: missing {key!r}")
    return meta, load_docs(d / "chapters")


def known_before(docs: list[dict], before: int) -> tuple[dict, dict]:
    """Entities and facts introduced in docs with chapter < before."""
    entities, facts = {}, {}
    for doc in docs:
        if doc["chapter"] >= before:
            continue
        for e in doc.get("entities", []):
            entities[e["id"]] = {"intro": doc["chapter"], "name": e.get("name", ""), "type": e.get("type")}
        for f in doc.get("facts", []):
            facts[f["id"]] = {"chapter": doc["chapter"], "about": f.get("about")}
            if f.get("alias") and f.get("about") in entities:
                entities[f["about"]].setdefault("aliases", []).append(f["alias"])
    return entities, facts


def error_chapter(message: str) -> int | None:
    """The chapter a validate() message is about ("ch 250: ..." or "ch 250 fact 3: ..."), or None."""
    m = re.match(r"ch (\d+)[ :]", message)
    return int(m.group(1)) if m else None


def ranges(numbers) -> list[list[int]]:
    """Collapse chapter numbers into [first, last] runs: [250, 251, 253] -> [[250, 251], [253, 253]]."""
    out: list[list[int]] = []
    for n in sorted(set(numbers)):
        if out and n == out[-1][1] + 1:
            out[-1][1] = n
        else:
            out.append([n, n])
    return out


def fmt_ranges(rs) -> str:
    return ", ".join(f"{a}" if a == b else f"{a}-{b}" for a, b in rs) or "none"


def validate(docs: list[dict], *, extract: bool = False, known_entities: dict | None = None,
             known_facts: dict | None = None) -> tuple[list[str], list[str]]:
    """Check chapter docs in order. Returns (errors, warnings).

    known_entities / known_facts describe what earlier chapters (outside `docs`) already introduced.
    Coverage may have gaps: the wiki fills in gradually, and a gap only means facts not yet extracted.
    """
    errors: list[str] = []
    warnings: list[str] = []
    entities = dict(known_entities or {})
    facts = dict(known_facts or {})
    names: dict[str, str] = {}
    for eid, e in entities.items():
        for n in [e.get("name", "")] + e.get("aliases", []):
            if n:
                names.setdefault(norm_name(n), eid)
    fact_keys = EXTRACT_FACT_KEYS if extract else PUBLIC_FACT_KEYS

    chapters = [d.get("chapter") for d in docs]
    if any(not isinstance(c, int) for c in chapters):
        return [f"non-integer chapter field in {chapters!r}"], warnings
    if chapters != sorted(chapters) or len(set(chapters)) != len(chapters):
        errors.append("chapter docs are not in strictly increasing order")

    later_intro: dict[str, int] = {}
    for d in docs:
        for e in d.get("entities", []) if isinstance(d.get("entities"), list) else []:
            if isinstance(e, dict) and isinstance(e.get("id"), str):
                later_intro.setdefault(e["id"], d["chapter"])

    def resolve(eid: str, ch: int, where: str) -> None:
        if eid not in entities and eid in later_intro:
            errors.append(f"ch {ch} {where}: entity {eid!r} is introduced later, in ch {later_intro[eid]}")
        elif eid not in entities:
            errors.append(f"ch {ch} {where}: unknown entity {eid!r} (not introduced in this or any earlier chapter)")
        elif entities[eid]["intro"] > ch:
            errors.append(f"ch {ch} {where}: entity {eid!r} is introduced later, in ch {entities[eid]['intro']}")

    for doc in docs:
        ch = doc["chapter"]
        tag = f"ch {ch}"
        extra = set(doc) - CHAPTER_KEYS
        missing = CHAPTER_KEYS - set(doc)
        if extra:
            errors.append(f"{tag}: unknown keys {sorted(extra)}")
        if missing:
            errors.append(f"{tag}: missing keys {sorted(missing)}")
            continue
        if not isinstance(doc["title"], str) or not doc["title"].strip():
            errors.append(f"{tag}: title must be a non-empty string")
        if not isinstance(doc["summary"], str) or not doc["summary"].strip():
            errors.append(f"{tag}: summary must be a non-empty string")
        elif len(visible(doc["summary"])) > MAX_SUMMARY_CHARS:
            errors.append(f"{tag}: summary is {len(visible(doc['summary']))} visible chars (max {MAX_SUMMARY_CHARS})")
        if not isinstance(doc["entities"], list) or not isinstance(doc["facts"], list):
            errors.append(f"{tag}: entities and facts must be lists")
            continue

        introduced_here = []
        for e in doc["entities"]:
            if not isinstance(e, dict) or set(e) != ENTITY_KEYS:
                errors.append(f"{tag}: entity must have exactly keys {sorted(ENTITY_KEYS)}: {e!r}")
                continue
            eid = e["id"]
            if not isinstance(eid, str) or not ID_RE.match(eid):
                errors.append(f"{tag}: bad entity id {eid!r} (lowercase letters, digits, hyphens)")
                continue
            if e["type"] not in ENTITY_TYPES:
                errors.append(f"{tag}: entity {eid!r} has type {e['type']!r}, not one of {sorted(ENTITY_TYPES)}")
            if not isinstance(e["name"], str) or not e["name"].strip():
                errors.append(f"{tag}: entity {eid!r} needs a name")
                continue
            if eid in entities:
                errors.append(f"{tag}: entity {eid!r} re-introduced (first introduced in ch {entities[eid]['intro']})")
                continue
            key = norm_name(e["name"])
            if key in names:
                warnings.append(f"{tag}: entity {eid!r} ({e['name']!r}) shares a name with {names[key]!r}: "
                                f"possible duplicate")
            names.setdefault(key, eid)
            entities[eid] = {"intro": ch, "name": e["name"], "type": e["type"]}
            introduced_here.append(eid)

        used_here: set[str] = set()
        for r in refs(doc["summary"]) if isinstance(doc["summary"], str) else []:
            resolve(r, ch, "summary")
            used_here.add(r)

        for i, f in enumerate(doc["facts"]):
            where = f"fact #{i + 1}"
            if not isinstance(f, dict):
                errors.append(f"{tag} {where}: not an object")
                continue
            fid = f.get("id")
            where = f"fact {fid!r}"
            extra = set(f) - fact_keys
            if extra:
                errors.append(f"{tag} {where}: unknown keys {sorted(extra)}")
            for k in sorted(FACT_REQUIRED - set(f)):
                errors.append(f"{tag} {where}: missing {k!r}")
            if extract:
                ev = f.get("evidence")
                if not isinstance(ev, str) or len(ev.split()) < 3:
                    errors.append(f"{tag} {where}: evidence must be a verbatim quote of at least 3 words, got {ev!r}")
            m = FACT_ID_RE.match(fid) if isinstance(fid, str) else None
            if not m:
                errors.append(f"{tag} {where}: id must look like c{ch:04d}-01")
            elif int(m.group(1)) != ch:
                errors.append(f"{tag} {where}: id is for chapter {int(m.group(1))}")
            elif fid in facts:
                errors.append(f"{tag} {where}: duplicate fact id")
            about = f.get("about")
            if isinstance(about, str):
                resolve(about, ch, where)
                used_here.add(about)
            else:
                errors.append(f"{tag} {where}: about must be an entity id")
            text = f.get("text")
            if not isinstance(text, str) or not text.strip():
                errors.append(f"{tag} {where}: text must be a non-empty string")
            else:
                if len(visible(text)) > MAX_FACT_CHARS:
                    errors.append(f"{tag} {where}: text is {len(visible(text))} visible chars (max {MAX_FACT_CHARS})")
                for r in refs(text):
                    resolve(r, ch, where)
                    used_here.add(r)
            for k in FACT_OPTIONAL:
                if k in f and f[k] is None:
                    continue
                v = f.get(k)
                if k not in f:
                    continue
                if k == "slot" and not (isinstance(v, str) and ID_RE.match(v)):
                    errors.append(f"{tag} {where}: slot must be a lowercase word like 'status', got {v!r}")
                if k == "slot" and v == "name" and not (isinstance(f.get("alias"), str) and f["alias"].strip()):
                    errors.append(f"{tag} {where}: slot 'name' needs the new name in `alias`")
                if k == "alias" and not (isinstance(v, str) and v.strip()):
                    errors.append(f"{tag} {where}: alias must be a non-empty string")
                if k == "alias" and isinstance(v, str) and v.strip() and about in entities:
                    names.setdefault(norm_name(v), about)
                    entities[about].setdefault("aliases", []).append(v)
                if k == "same_as":
                    if not isinstance(v, str):
                        errors.append(f"{tag} {where}: same_as must be an entity id")
                    else:
                        resolve(v, ch, where)
                        used_here.add(v)
                        if v == about:
                            errors.append(f"{tag} {where}: same_as points at its own entity")
                if k == "corrects":
                    if not isinstance(v, str) or v not in facts:
                        errors.append(f"{tag} {where}: corrects {v!r}, which is not a fact from an earlier chapter")
                    elif facts[v]["chapter"] >= ch:
                        errors.append(f"{tag} {where}: corrects {v!r} from ch {facts[v]['chapter']}, not earlier")
            if isinstance(fid, str) and m:
                facts[fid] = {"chapter": ch, "about": about}

        for eid in introduced_here:
            if eid not in used_here:
                warnings.append(f"{tag}: entity {eid!r} is introduced but no fact or summary uses it")
        n = len(doc["facts"])
        if n < 3 or n > 25:
            warnings.append(f"{tag}: {n} facts (expected 3-25)")
    return errors, warnings


def public_projection(doc: dict) -> dict:
    """The publishable form of an extract doc: evidence removed, empty optional keys dropped."""
    out = {k: doc[k] for k in ("chapter", "title", "summary")}
    out["entities"] = [{k: e[k] for k in ("id", "type", "name")} for e in doc["entities"]]
    out["facts"] = []
    for f in doc["facts"]:
        g = {k: f[k] for k in ("id", "about", "text")}
        for k in ("slot", "corrects", "alias", "same_as"):
            if f.get(k) not in (None, ""):
                g[k] = f[k]
        out["facts"].append(g)
    return out
