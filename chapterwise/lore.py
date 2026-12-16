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
reader's browser receives exactly the blocks with from <= R (see publish()). A published block carries the id
public_ids() gives it, its section key and a number, in place of the writer's id, and its replaces list in the
same ids: the page never shows an id, but the browser receives it, and a writer's id can hold a word from a later
chapter. A section's title travels with the first of its blocks. Facts about the entity from the article's first
chapter through W are marked "lore": true; the page lists the entity's other facts since the article began as
not yet in it. W itself is never published. A fact a block draws on only from a later chapter still counts as in
the article from its own chapter, so give each block the earliest from its information allows.

`python -m chapterwise check` fails on: a missing or unknown key; an id used twice; `about` that is not a
published entity or not the file's name; a section key off the menu for the entity's type (MENUS); a basis fact
that does not exist or is newer than from; from past the last published chapter, on a chapter with no facts, or
before the entity appears; written_through past the last chapter or before a block's from; replaces naming
anything but an earlier block of the same file; an undeclared section or two ledes from one chapter; a link to
an entity that appears after from; a name or alias used before the published facts give it or a fact's or
chapter summary's text shows it, or a part of a character's name used alone before the facts show it
(tools/check_recap.py, part_index); a chapter number after from; wording in FORWARD below. With --sources it
also fails a block that shares COPY_RUN words in a row with any chapter up to its from, and a line the spoiler
audit flags, each block read at its own from as the page shows it (chapterwise/spoilers.py). It warns on the
wording in HINT, except in a published name and in the uses harmless() lets through; on a declared section with
no blocks; on a fact about the entity first cited by a block dated after the fact's chapter (readers in between
find it nowhere on the page); on a lede whose first sentence runs over LEDE_SENTENCE characters; and on a
capitalised word or a number in a block that none of its basis facts gives and no other block on the reader's
page shows with a fact of its own (a detail from memory; see unsupported() in validate()). `check --lore
<id>,...` checks only the named files, so writers working side by side do not trip on each other's unfinished
files.
"""
from __future__ import annotations

import bisect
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
# Wording that often does the same but has honest uses: a warning, printed with the block's id. A use inside a
# published name ("First Manor") does not warn, nor do the uses harmless() lets through.
HINT = _words("later", "will", "at first", "initially", "originally", "former", "until", "first")
# "first-class", "first-rate", "first-hand", "first-aid": a grade or a manner, not a place in time.
_FIRST_GRADE = re.compile(r"-(?:class|rate|hand|aid)(?!\w)", re.I)
# "will" as a noun: after an article, a possessive or an adjective that takes the noun ("his will", "Ince's
# will", "free will"), and in "at will". The future modal follows its subject ("he will", "the debt will"), and
# an adjective that can stand for people ("the strong will") is taken as the noun only after "a" or a possessive.
_WILL_NOUN = re.compile(r"(?:(?<!\w)(?:the|a|an|his|her|its|their|my|your|our|whose|own|at|last|final|free|ill|"
                        r"iron|sheer)|(?:(?<!\w)(?:a|an|his|her|its|their|my|your|our|whose)|\w['’]s)\s+"
                        r"(?:strong|good|old|new)|\w['’]s)\s+$", re.I)
# "chapter 310", "ch. 12", "chapters 40 and 52": a number past the block's own chapter is an error.
CHAPTER_REF = re.compile(r"\b(?:chapters?|ch\.?)\s+(\d+(?:\s*(?:,|-|–|to|and|or)\s*\d+)*)", re.I)
# Previews show only a lede's first sentence (pipeline/LORE.md, Lede): a longer one warns.
LEDE_SENTENCE = 140
# Length tiers by the number of facts the sources tool prints for an entity, with the top of each
# (pipeline/LORE.md, Length; the guide's "over 50" is split at 300).
TIERS = (("tiny", 5), ("small", 15), ("mid", 50), ("major", 300), ("mega", None))
# Words a reader may see at each tier (pipeline/LORE.md, Length). Over 50 facts the guide asks for about AIM
# words and never more than the limit.
WORDS = {"tiny": 100, "small": 350, "mid": 700, "major": 1000, "mega": 1000}
AIM = 900
# The section keys an article may declare, by the type of its entity (pipeline/LORE.md, Sections), in the
# guide's order. "lede" is reserved for the opening and is never declared.
MENUS = {
    "character": ("story", "nature", "powers", "open"),
    "place": ("place", "past", "events", "open"),
    "group": ("what", "past", "events", "members", "open"),
    "item": ("what", "past", "events", "open"),
    "event": ("before", "events", "after", "open"),
    "concept": ("what", "claims", "open"),
}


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


def load_named(series_dir: Path, ids: list[str]) -> tuple[dict[str, dict], list[str]]:
    """Only the named articles, for a writer who checks their own files while others edit theirs; no other file
    in the folder is opened. Returns (articles, errors): a name that is not an id, a missing file and a file that
    is not JSON are errors."""
    out: dict[str, dict] = {}
    errors = [] if ids else ["--lore names no article"]
    for i in dict.fromkeys(ids):
        p = folder(series_dir) / f"{i}.json"
        if not ID_RE.match(i):
            errors.append(f"--lore: {i!r} is not an entity id")
        elif not p.is_file():
            errors.append(f"lore {i}: there is no file {p}")
        else:
            try:
                out[i] = json.loads(p.read_text(encoding="utf-8-sig"))
            except ValueError as e:
                errors.append(f"lore {i}: {p} is not valid JSON ({e})")
    return out, errors


def tier(size: int) -> str | None:
    """The length tier for an entity with `size` facts (TIERS), or None when it has none."""
    if size < 1:
        return None
    return next(name for name, top in TIERS if top is None or size <= top)


def parts(docs: list[dict]) -> dict[str, dict[str, int]]:
    """Each entity's parts in docs, with the chapter each counts from: {entity: {part: chapter}}.

    The data has no part-of field. A part is an entity whose id is the entity's id, a hyphen and more, and that a
    published fact links to the entity: a fact about the part whose text links the entity, or a fact about the
    entity whose text links the part. It counts from the first such fact, so docs that stop before that fact give
    no part. The id alone is not enough: east-balam-dock and the dock union share east-balam's prefix, and no fact
    connects either of them to East Balam."""
    out: dict[str, dict[str, int]] = {}
    for d in docs:
        for f in d["facts"]:
            about = f["about"]
            for t in {m.group(1) for m in REF_RE.finditer(f["text"])}:
                if t.startswith(about + "-"):
                    out.setdefault(about, {}).setdefault(t, d["chapter"])
                elif about.startswith(t + "-"):
                    out.setdefault(t, {}).setdefault(about, d["chapter"])
    return out


def _kind(f: dict, entity: str, mine: dict[str, int]) -> str | None:
    """How a fact belongs to an entity's sources, given the entity's parts: about it, about a part, linking to it,
    or None."""
    if f["about"] == entity:
        return "self"
    if f["about"] in mine:
        return "part"
    if any(m.group(1) == entity for m in REF_RE.finditer(f["text"])):
        return "link"
    return None


def fact_count(docs: list[dict], entity: str):
    """f(chapter) -> the facts `lore-sources --through <chapter>` counts for the entity: about it, about its parts
    and linking to it, each once. A part's earlier facts count from the chapter that makes it a part (parts())."""
    mine = parts(docs).get(entity, {})
    starts = []
    for d in docs:
        for f in d["facts"]:
            kind = _kind(f, entity, mine)
            if kind:
                starts.append(max(d["chapter"], mine[f["about"]]) if kind == "part" else d["chapter"])
    starts.sort()
    return lambda ch: bisect.bisect_right(starts, ch)


def sizes(docs: list[dict]) -> dict[str, int]:
    """For each entity, the number of facts `lore-sources` prints for it through the last published chapter:
    facts about it, about its parts (parts()) and facts that link to it, each counted once."""
    ids = {e["id"] for d in docs for e in d["entities"]}
    n = dict.fromkeys(ids, 0)
    whole: dict[str, set[str]] = {}  # part -> the entities it is a part of
    for entity, mine in parts(docs).items():
        for p in mine:
            whole.setdefault(p, set()).add(entity)
    for d in docs:
        for f in d["facts"]:
            about = f["about"]
            hit = {about} | whole.get(about, set()) | {m.group(1) for m in REF_RE.finditer(f["text"])}
            for e in hit & ids:
                n[e] += 1
    return n


def last_seen(docs: list[dict]) -> dict[str, int]:
    """The last chapter each entity appears in, counted as the page's "Last in chapter" is (buildView in
    site/core/gate.js): its introduction, chapter summaries that link it, facts about it and facts that link it."""
    last: dict[str, int] = {}
    for d in docs:
        ch = d["chapter"]
        for e in d["entities"]:
            last[e["id"]] = ch
        hit = {m.group(1) for m in REF_RE.finditer(d["summary"])}
        for f in d["facts"]:
            hit.add(f["about"])
            hit |= {m.group(1) for m in REF_RE.finditer(f["text"])}
        for i in hit & last.keys():
            last[i] = ch
    return last


def todo(series_dir: Path, docs: list[dict]) -> tuple[list[dict], int, list[str]]:
    """Every entity with no article, or with one written through an earlier chapter than the last published one.

    Returns (rows, last chapter, notes). Each row is {id, type, size, tier, last, written_through}: size counts
    the facts the sources tool prints for it (sizes()), last is the last chapter it appears in (last_seen()) and
    written_through is None without a readable article. Rows are sorted by size, then last chapter, then id,
    smallest first. A lore file that cannot be read is noted and its entity listed as if it had no article."""
    written: dict[str, int | None] = {}
    notes: list[str] = []
    for p in sorted(folder(series_dir).glob("*.json")):
        try:
            w = json.loads(p.read_text(encoding="utf-8-sig")).get("written_through")
        except (ValueError, AttributeError) as e:
            notes.append(f"{p} cannot be read as an article ({type(e).__name__}); {p.stem} is listed as if it had none")
            continue
        if not _int(w):
            notes.append(f"{p}: written_through is {w!r}, not a chapter; {p.stem} is listed as if it had none")
            w = None
        written[p.stem] = w
    last = max((d["chapter"] for d in docs), default=0)
    size, seen = sizes(docs), last_seen(docs)
    rows = []
    for d in docs:
        for e in d["entities"]:
            w = written.get(e["id"])
            if w is not None and w >= last:
                continue
            rows.append({"id": e["id"], "type": e["type"], "size": size[e["id"]], "tier": tier(size[e["id"]]),
                         "last": seen[e["id"]], "written_through": w})
    rows.sort(key=lambda r: (r["size"], r["last"], r["id"]))
    return rows, last, notes


def shown(text: str) -> str:
    """The words of a block that the writer chose: a link's label, and nothing for a bare [[id]], which shows
    the entity's name at the reader's own chapter."""
    return REF_RE.sub(lambda m: m.group(2) or " ", text)


def _int(v) -> bool:
    return type(v) is int


def _recap():
    """tools/check_recap.py, whose name index the lore check and the sources tool share with the recap check."""
    try:
        from tools import check_recap
    except ImportError:  # run from outside the repo: tools/ sits next to the package
        sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
        from tools import check_recap
    return check_recap


def _name_index(docs: list[dict]):
    """check_recap.name_index(docs): (display names, first chapter by casefolded name, one pattern for them all)."""
    rc = _recap()
    try:
        return rc.name_index(docs)
    except rc.Invalid as e:
        raise SystemExit(f"lore: cannot index published names: {e}")


def _site_texts(docs: list[dict]) -> dict[int, list[str]]:
    """Each chapter's summary and fact texts as a reader at that chapter reads them: a link shows its label, and a
    bare link the entity's name then, renamed by any fact with slot "name" up to that chapter."""
    name: dict[str, str] = {}
    out: dict[int, list[str]] = {}
    for d in docs:
        for e in d["entities"]:
            name[e["id"]] = e["name"]
        for f in d["facts"]:
            if f.get("slot") == "name" and f.get("alias"):
                name[f["about"]] = f["alias"]

        def label(m: re.Match) -> str:
            return m.group(2) or name.get(m.group(1), m.group(1).replace("-", " "))
        out[d["chapter"]] = [REF_RE.sub(label, t) for t in [d["summary"]] + [f["text"] for f in d["facts"]]]
    return out


def _shown(docs: list[dict], seen: dict[str, int]) -> dict[str, int]:
    """seen (casefolded name or alias -> the chapter the data gives it, from check_recap.name_index), with each
    name moved to the first earlier chapter whose summary or fact texts show it as the site renders them
    (_site_texts()). A name the facts also write as an ordinary lowercase word counts only where it is
    capitalised, as name_index reads it: "Captain" is not shown by "the captain"."""
    rc = _recap()
    forms: dict[str, set[str]] = {}  # casefolded name -> the names and aliases as written
    lowercase: set[str] = set()
    for d in docs:
        for e in d["entities"]:
            n = rc.normalize(e["name"])
            forms.setdefault(n.casefold(), set()).add(n)
        for f in d["facts"]:
            if "alias" in f:
                n = rc.normalize(f["alias"])
                forms.setdefault(n.casefold(), set()).add(n)
            lowercase.update(re.findall(r"\b[a-z]+\b", re.sub(r"\[\[.*?\]\]", "", f["text"])))
    blob = {ch: "\n".join(rc.normalize(t) for t in texts) for ch, texts in _site_texts(docs).items()}
    words_in = {ch: set(re.findall(r"\w+", text.casefold())) for ch, text in blob.items()}
    holds: dict[str, list[int]] = {}  # casefolded word -> the chapters whose texts hold it, in order
    for ch in sorted(blob):
        for w in words_in[ch]:
            holds.setdefault(w, []).append(ch)
    out = dict(seen)
    for key, given in seen.items():
        words = re.findall(r"\w+", key)
        if not words or key not in forms:
            continue
        written = [re.escape(n) if n.removeprefix("The ").lower() in lowercase else f"(?i:{re.escape(n)})"
                   for n in sorted(forms[key], key=len, reverse=True)]
        rx = re.compile(r"(?<!\w)(?:" + "|".join(written) + r")(?!\w)")
        rare = min(words, key=lambda w: len(holds.get(w, ())))
        for ch in holds.get(rare, ()):
            if ch >= given:
                break
            if words_in[ch].issuperset(words) and rx.search(blob[ch]):
                out[key] = ch
                break
    return out


def _late_names(docs: list[dict]):
    """(late, names): late(text, chapter) -> [(name, first chapter, whole name)] for names used before the data
    gives them or its texts show them, and for parts of character names used alone before the data shows them
    (whole name is None for a whole name or alias); names is the pattern that finds every published name. The
    index and the matching are the recap checker's (tools/check_recap.py); the lore check also accepts a name or
    alias from the first chapter whose fact texts or summary show it (_shown())."""
    rc = _recap()
    _, seen, pattern = _name_index(docs)
    parts_, part_pattern = rc.part_index(docs, seen)
    seen = _shown(docs, seen)

    def late(text: str, limit: int) -> list[tuple[str, int, str | None]]:
        out = [(name, ch, None) for name, ch in rc.late_names(text, seen, pattern, limit)]
        return out + [(word, ch, whole)
                      for word, whole, ch in rc.late_parts(text, parts_, part_pattern, pattern, limit)]
    return late, pattern


def harmless(words: str, m: re.Match) -> bool:
    """Whether a HINT match is a use that points at nothing ahead: "first" in a grade or manner ("first-class",
    _FIRST_GRADE) and "will" as a noun ("his will", "at will", _WILL_NOUN). "First" as an order in time, "will"
    as the future and "a former X" still warn."""
    word = m.group(0).lower()
    if word == "first":
        return bool(_FIRST_GRADE.match(words, m.end()))
    if word == "will":
        return bool(_WILL_NOUN.search(words, 0, m.start()))
    return False


_SHORT = {"mr", "mrs", "ms", "dr", "st", "mt", "jr", "sr", "no", "vs", "prof", "rev", "fr", "sgt", "capt", "col",
          "gen", "lt"}
_END = re.compile(r"[.!?](?=\s+[A-Z\"'“‘(]|$)")


_SMALL = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen "
                                     "fourteen fifteen sixteen seventeen eighteen nineteen".split())}
_SMALL.update({w: 10 * i for i, w in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split(), 2)})
_SCALES = {"hundred": 100, "thousand": 1000, "million": 10 ** 6, "billion": 10 ** 9}
_ORDINAL = {w: i for i, w in enumerate("first second third fourth fifth sixth seventh eighth ninth tenth eleventh "
                                        "twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth "
                                        "nineteenth".split(), 1)}
_ORDINAL.update({w: 10 * i for i, w in enumerate("twentieth thirtieth fortieth fiftieth sixtieth seventieth "
                                                 "eightieth ninetieth".split(), 2)})
_ORDINAL.update(hundredth=100, thousandth=1000)
_UNIT = {"dozen": 12, "decade": 10, "century": 100, "millennium": 1000}
_ADDRESS = {"mr", "mrs", "ms", "miss", "mister"}  # forms of address, which tell nothing a fact must give
_TOKEN = re.compile(r"\d+(?:,\d{3})*(?:\.\d+)?[a-z]*|[^\W\d_]+(?:['’-][^\W\d_]+)*")
_WORD = re.compile(r"[^\W\d_]+(?:['’][^\W\d_]+)*")


def numbers(text: str) -> list[tuple[str, float]]:
    """(as written, value) for each number in text: digits ("2,582", "5th") and runs of number words ("forty-two",
    "two hundred and fifty")."""
    out: list[tuple[str, float]] = []
    run: list[re.Match] = []

    def words(m: re.Match) -> list[str]:
        return m.group(0).lower().split("-")

    def close() -> None:
        if run:
            total = current = 0
            for m in run:
                for p in words(m):
                    if p in _SMALL:
                        current += _SMALL[p]
                    elif p == "hundred":
                        current = (current or 1) * 100
                    else:
                        total, current = total + (current or 1) * _SCALES[p], 0
            out.append((text[run[0].start():run[-1].end()], float(total + current)))
            run.clear()

    for m in _TOKEN.finditer(text):
        t = m.group(0)
        if t[0].isdigit():
            close()
            out.append((t, float(re.match(r"[\d,]+(?:\.\d+)?", t).group(0).replace(",", ""))))
        elif all(p in _SMALL or p in _SCALES for p in words(m)):
            gap = text[run[-1].end():m.start()].strip().lower() if run else None
            if gap not in ("", "and") or (gap == "and" and words(run[-1])[-1] not in _SCALES):
                close()
            run.append(m)
        elif not (t.lower() == "and" and run and words(run[-1])[-1] in _SCALES):
            close()
    close()
    return out


def capitalised(text: str) -> list[str]:
    """Capitalised words of text outside its links, except a word that opens a sentence or a quotation."""
    t = " ".join(_masked(text).split())
    out = []
    for m in _WORD.finditer(t):
        w = m.group(0)
        if len(w) < 2 or not w[0].isupper():
            continue
        before = t[:m.start()].rstrip()
        if not before or before[-1] in "\"'“‘([":
            continue
        stop = before.rstrip("\"'”’)]")
        if stop[-1:] in ("!", "?"):
            continue
        if stop[-1:] == ".":
            prev = re.search(r"\S+$", stop[:-1])
            prev = prev.group(0) if prev else ""
            if not (prev.lower() in _SHORT or re.fullmatch(r"[A-Z]", prev)):
                continue
        out.append(w)
    return out


def _forms(word: str) -> set[str]:
    """A word in lowercase with its possessive dropped, and the singulars it may be a plural of."""
    w = word.lower().replace("’", "'")
    w = w[:-2] if w.endswith("'s") else w
    out = {w}
    if w.endswith("s"):
        out.add(w[:-1])
    if w.endswith("es"):
        out.add(w[:-2])
    if w.endswith("ies"):
        out.add(w[:-3] + "y")
    return out


def _values(text: str) -> set[float]:
    """The number values text gives: its numbers, its ordinal words ("twelfth" gives 12) and dozen, decade,
    century and millennium. Ordinals and those four words back a number; the check does not ask for their own
    backing."""
    out = {v for _, v in numbers(text)}
    for m in _TOKEN.finditer(text):
        parts = m.group(0).lower().split("-")
        if parts[-1] in _ORDINAL and all(p in _SMALL for p in parts[:-1]):
            out.add(float(sum(_SMALL[p] for p in parts[:-1]) + _ORDINAL[parts[-1]]))
        elif len(parts) == 1 and parts[0] in _UNIT:
            out.add(float(_UNIT[parts[0]]))
    return out


def _terms(texts) -> set:
    """The word forms (strings) and number values (floats) of texts, in one set."""
    out: set = set()
    for t in texts:
        out.update(f for w in _WORD.findall(t) for f in _forms(w))
        out.update(_values(t))
    return out


def _masked(text: str) -> str:
    """Text with each link blotted out, keeping its length."""
    return REF_RE.sub(lambda m: "x" * len(m.group(0)), text)


def first_sentence(text: str) -> str:
    """The first sentence of text as the Atlas preview finds it (firstSentence in site/atlas/memory.js), before
    the preview cuts it at 170 characters: up to the first . ! or ? that ends the text or that a space and a
    capital, quote or bracket follow. A full stop after a title or an initial does not end the sentence."""
    t = " ".join(text.split())
    for m in _END.finditer(t):
        word = re.search(r"\S+$", t[:m.start()])
        word = word.group(0) if word else ""
        if t[m.start()] == "." and (word.lower() in _SHORT or re.fullmatch(r"[A-Z]", word)):
            continue
        return t[:m.start() + 1]
    return t


def validate(docs: list[dict], articles: dict[str, dict]) -> tuple[list[str], list[str]]:
    """Check every article against the published chapters. Returns (errors, warnings)."""
    errors: list[str] = []
    warnings: list[str] = []
    if not articles:
        return errors, warnings
    intro: dict[str, int] = {}
    kinds: dict[str, str] = {}  # entity -> its type, which picks its menu of sections
    facts: dict[str, int] = {}
    own: dict[str, list[tuple[int, str]]] = {}  # entity -> (chapter, fact id) of the facts about it
    names: dict[str, list[tuple[int, str]]] = {}  # entity -> (chapter, name the page uses from then)
    called: dict[str, list[tuple[int, str]]] = {}  # entity -> (chapter, every name and alias the data gives)
    fact_rec: dict[str, tuple[str, str]] = {}  # fact id -> (about, text)
    for d in docs:
        for e in d["entities"]:
            intro.setdefault(e["id"], d["chapter"])
            kinds.setdefault(e["id"], e["type"])
            names.setdefault(e["id"], []).append((d["chapter"], e["name"]))
            called.setdefault(e["id"], []).append((d["chapter"], e["name"]))
        for f in d["facts"]:
            facts[f["id"]] = d["chapter"]
            fact_rec[f["id"]] = (f["about"], f["text"])
            own.setdefault(f["about"], []).append((d["chapter"], f["id"]))
            if f.get("alias"):
                called.setdefault(f["about"], []).append((d["chapter"], f["alias"]))
            if f.get("slot") == "name" and f.get("alias"):
                names.setdefault(f["about"], []).append((d["chapter"], f["alias"]))
    published = {d["chapter"] for d in docs}
    last = max(published, default=0)
    late, every_name = _late_names(docs)
    quotes = _recap().QUOTES

    def preview(text: str, at: int) -> str:
        """The text as a reader at chapter `at` reads it: a link shows its label, else the entity's name then."""
        def name(m: re.Match) -> str:
            if m.group(2):
                return m.group(2)
            given = [n for ch, n in names.get(m.group(1), []) if ch <= at]
            return given[-1] if given else m.group(1).replace("-", " ")
        return REF_RE.sub(name, text)

    def called_by(ids, at: int) -> list[str]:
        return [n for i in ids for ch, n in called.get(i, []) if ch <= at]

    def links(text: str) -> list[str]:
        return [m.group(1) for m in REF_RE.finditer(text)]

    def stands_on(b: dict, about: str) -> set:
        """What a block's own facts give: the words and numbers of its basis facts as a reader at its from reads
        them, and the names and aliases of the article's entity, of the entities the block links, and of those
        its basis facts are about or link."""
        at = b["from"]
        texts = called_by([about] + links(b["text"]), at)
        for fid in b["basis"]:
            if fid in fact_rec:
                subject, text = fact_rec[fid]
                texts += [preview(text, at)] + called_by([subject] + links(text), at)
        return _terms(texts)

    def unsupported(blocks: list[dict], about: str) -> dict[str, list[tuple[dict, bool]]]:
        """Capitalised words and numbers that a block's own facts do not give and that no other block on the
        page at its from shows with backing of its own. Returns {word or number: [(block, is a number)]}."""
        own = {b["id"]: stands_on(b, about) for b in blocks}
        says = {b["id"]: _terms([preview(b["text"], b["from"])] + called_by(links(b["text"]), b["from"]))
                for b in blocks}
        pages: dict[int, list[dict]] = {}  # chapter -> the blocks a reader there sees
        for c in sorted({b["from"] for b in blocks}):
            reached = [x for x in blocks if x["from"] <= c]
            gone = {r for x in reached for r in x.get("replaces", [])}
            page = [x for x in reached if x["id"] not in gone]
            top = max((x["from"] for x in page if x["section"] == LEDE), default=None)
            pages[c] = [x for x in page if x["section"] != LEDE or x["from"] == top]
        # A block lends the page what it says with backing, its own or lent by an earlier page; repeat until
        # nothing new is lent, so two blocks without a fact for a word never vouch for each other.
        backed = dict(own)
        while True:
            lent = {c: set().union(*(says[x["id"]] & backed[x["id"]] for x in page)) for c, page in pages.items()}
            grown = {b["id"]: own[b["id"]] | lent[b["from"]] for b in blocks}
            if grown == backed:
                break
            backed = grown
        out: dict[str, list[tuple[dict, bool]]] = {}
        for b in blocks:
            have = backed[b["id"]]
            items = [(w, False) for w in capitalised(b["text"]) if w.lower() not in _ADDRESS and not _forms(w) & have]
            text = CHAPTER_REF.sub(lambda m: "x" * len(m.group(0)), _masked(b["text"]))  # "ch 2" is no detail
            items += [(s, True) for s, v in numbers(text) if s.lower() != "one" and v not in have]
            for item, number in items:
                if all(x is not b for x, _ in out.get(item, [])):
                    out.setdefault(item, []).append((b, number))
        return out

    def words_check(where: str, text: str, limit: int) -> None:
        words = shown(text)
        for name, ch, whole in late(words, limit):
            if whole is None:
                errors.append(f"{where}: names {name!r}, which the published facts first give in ch {ch}")
            else:
                errors.append(f"{where}: names {name!r}, part of the name {whole!r}, which the published facts "
                              f"first show in ch {ch}")
        taken = []
        for m in FORWARD.finditer(words):
            taken.append(m.span())
            errors.append(f"{where}: {m.group(0)!r} points past the reader's chapter")
        # A published name is no wording of the writer's ("First Manor", "Will Auceptin"): blank it out, unless
        # the whole name is a word HINT looks for. Curly quotes become straight ones, as the names are indexed,
        # one character for one, so the spans still fit.
        plain_words = words
        for m in every_name.finditer(words.translate(quotes)):
            if not HINT.fullmatch(m.group(0)):
                plain_words = plain_words[:m.start()] + "x" * (m.end() - m.start()) + plain_words[m.end():]
        for m in HINT.finditer(plain_words):
            if not any(a < m.end() and m.start() < b for a, b in taken) and not harmless(plain_words, m):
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
            menu = MENUS.get(kinds.get(about)) if start is not None and about == stem else None
            if menu and k not in menu:
                errors.append(f"{tag} section {i}: key {k!r} is not on the {kinds[about]} menu; a {kinds[about]} "
                              f"article's section keys are {', '.join(map(repr, menu[:-1]))} and {menu[-1]!r} "
                              f"(pipeline/LORE.md, Sections)")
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
            if start is not None and ch < start:
                errors.append(f"{where}: {about!r} is introduced later, in ch {start}")
            if b["section"] == LEDE:
                if ch in ledes:
                    errors.append(f"{where}: a second lede from ch {ch} (the first is {ledes[ch]!r})")
                ledes.setdefault(ch, bid)
                n = len(first_sentence(preview(b["text"], ch)))
                if n > LEDE_SENTENCE:
                    warnings.append(f"{where}: the lede's first sentence runs to {n} characters; previews show "
                                    f"only that sentence, so keep it to {LEDE_SENTENCE} or fewer")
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
            # The build marks every fact about the entity up to W as in the article (publish()). One that a block
            # first cites after its own chapter is, for readers in between, neither shown nor listed as missing.
            cited: dict[str, tuple[int, str]] = {}
            for b in good:
                if b["id"] in froms:
                    for fid in b["basis"]:
                        if fid in facts and (fid not in cited or b["from"] < cited[fid][0]):
                            cited[fid] = (b["from"], b["id"])
            begin = min(froms.values(), default=None)
            for ch, fid in own.get(about, []) if start is not None and begin is not None else []:
                if ch > wt or fid not in cited:
                    continue
                at, bid = cited[fid]
                lo = max(ch, begin)
                if at > lo:
                    gap = f"ch {lo}" if at - 1 == lo else f"ch {lo} to {at - 1}"
                    warnings.append(f"{tag} block {bid!r} (from {at}): first cites {fid}, a fact about {about!r} from "
                                    f"ch {ch}; readers at {gap} find it neither in the article nor in its list of "
                                    f"facts not yet included, so cite it in a block from ch {lo}")

        # Details a writer may bring from memory: a capitalised word or a number that no fact under the block
        # gives, and that no other block on the page shows with a fact under it.
        shown_blocks = [b for b in good if b["id"] in froms]
        for item, where in unsupported(shown_blocks, about if isinstance(about, str) else "").items():
            many = len(where) > 1
            listed = [f"{b['id']!r} (from {b['from']})" for b, _ in where]
            listed = ", ".join(listed[:-1]) + " and " + listed[-1] if many else listed[0]
            fix = ("cite a fact that gives it, or cut it" if where[0][1]
                   else "cite a fact that says it, link the entity it names, or cut it")
            warnings.append(f"{tag}: {item!r} in block{'s' if many else ''} {listed} is in none of "
                            f"{'their' if many else 'its'} basis facts and in no other block shown with "
                            f"{'them' if many else 'it'}; {fix}")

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


def public_ids(blocks: list[dict]) -> dict[str, str]:
    """{writer's id: published id} for an article's blocks. A published id is the block's section key and its
    number among that section's blocks, counted by from and then by place in the file: "lede-2", "story-3".

    The browser receives every block id with the block, and a writer's id can hold a word the book uses only
    after the block's from. A published id holds a section key, which ships with the block anyway, and a count of
    blocks the reader has already received: a number depends only on blocks with the same or an earlier from, so
    a later block never renumbers an earlier one."""
    order = sorted(range(len(blocks)), key=lambda i: (blocks[i]["from"], i))
    seen: dict[str, int] = {}
    out: dict[str, str] = {}
    for i in order:
        b = blocks[i]
        seen[b["section"]] = seen.get(b["section"], 0) + 1
        out[b["id"]] = f"{b['section']}-{seen[b['section']]}"
    return out


def publish(articles: dict[str, dict], docs: list[dict]) -> tuple[dict[int, list[dict]], set[str]]:
    """What the build files with each chapter, and the facts the articles have absorbed.

    Returns ({chapter: [{about, sections?, blocks}]}, fact ids to mark "lore": true). A block goes to the chapter
    of its from under its public id (public_ids()), with replaces in the same ids; a section goes with the first
    of its blocks. A fact about the entity is marked when its chapter is from the article's first block through
    written_through. Facts before the first block are not marked: a mark there would tell a reader that an
    article starts later. The page counts them as absorbed once the article shows, since W covers them."""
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
        public = public_ids(blocks)
        records: dict[int, dict] = {}
        for b in blocks:
            records.setdefault(b["from"], {"about": a["about"], "sections": [], "blocks": []})
            rec = {k: b[k] for k in ("id", "section", "from", "order", "text", "basis", "replaces") if k in b}
            rec["id"] = public[b["id"]]
            if "replaces" in rec:
                rec["replaces"] = [public[r] for r in b["replaces"]]
            records[b["from"]]["blocks"].append(rec)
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


def shown_words(article: dict, at: int) -> int:
    """The words of the article a reader at chapter `at` is shown: the newest lede and the section blocks, as
    loreFor() in site/core/gate.js shows them, each counted as render() counts them."""
    lede, sections, _ = view(article, at)
    rows = ([lede] if lede else []) + [b for _, blocks in sections for b in blocks]
    return sum(len(plain(b["text"]).split()) for b in rows)


def length_rows(article: dict, docs: list[dict], at: int | None = None) -> list[dict]:
    """One row for each distinct from up to `at` (default the last published chapter): {start, end, words, facts,
    limit}. A row covers the chapters from its from to the chapter before the next one, where the article does
    not change. facts is what `lore-sources --through <start>` counts for the entity (fact_count()) and limit the
    words the length table allows for that count (WORDS). The count only grows, so a row's first chapter has its
    lowest limit."""
    end = at if at is not None else max((d["chapter"] for d in docs), default=0)
    starts = sorted({b["from"] for b in article["blocks"] if b["from"] <= end})
    count = fact_count(docs, article["about"])
    rows = []
    for i, start in enumerate(starts):
        n = count(start)
        rows.append({"start": start, "end": starts[i + 1] - 1 if i + 1 < len(starts) else end,
                     "words": shown_words(article, start), "facts": n,
                     "limit": WORDS[tier(max(n, 1))]})  # the table starts at 1 fact; lengths() notes a 0
    return rows


def lengths(path: str | Path, series: str | Path, at: int | None = None) -> None:
    """Print the length table of an article (length_rows()): at each chapter where it changes, the words shown,
    the facts the sources tool counts, the limit for that count and the two as a fraction. Then the largest
    article and the tightest fraction, with the chapters each holds for."""
    with open(path, encoding="utf-8-sig") as handle:
        article = json.load(handle)
    rows = length_rows(article, _chapters(series), at)
    if not rows:
        print(f"# {article['about']}: no block starts by chapter {at}")
        return
    print(f"# {article['about']}: words shown at each chapter where the article changes\n")
    print(f"{'chapters':>9}  {'words':>5}  {'facts':>5}  {'limit':>5}  {'words/limit':>11}")

    def span(r: dict) -> str:
        return f"{r['start']}" if r["start"] == r["end"] else f"{r['start']}-{r['end']}"
    for r in rows:
        note = ("  over the limit" if r["words"] > r["limit"]
                else f"  over about {AIM}" if r["limit"] == WORDS["major"] and r["words"] > AIM else "")
        if not r["facts"]:
            note += "  no fact counted yet, limit of the 1-5 row"
        print(f"{span(r):>9}  {r['words']:>5}  {r['facts']:>5}  {r['limit']:>5}  "
              f"{str(r['words']) + '/' + str(r['limit']):>11}{note}")
    big = max(rows, key=lambda r: r["words"])
    tight = max(rows, key=lambda r: r["words"] / r["limit"])
    over = [r for r in rows if r["words"] > r["limit"]]
    print(f"\nLargest: {big['words']} words at {span(big)} (limit {big['limit']}). Tightest: {tight['words']}/"
          f"{tight['limit']} at {span(tight)}. Over the limit: {len(over)} of {len(rows)} row(s).")


def _joined(text: str, m: re.Match) -> bool:
    """Whether a match is joined to a hyphen or to a capitalised word next to it: one word of a longer name the
    data does not hold ("Flaring Sun Charms", "Sun-domain"). "The", "A" or "An" before it, and a word that opens
    the sentence, do not count."""
    before, after = text[:m.start()], text[m.end():]
    if before.endswith("-") or after.startswith("-") or re.match(r"\s+[A-Z]", after):
        return True
    word = re.search(r"(?<![\w'])([A-Z][\w']*)\s+$", before)
    if not word or word.group(1) in ("The", "A", "An"):
        return False
    return not re.search(r"(?:^|[.!?:;\"(]\s*)$", before[:word.start()])


def unlinked(docs: list[dict], entity: str, mine=()) -> dict[str, str]:
    """{fact id: the name as written} for each fact in docs whose text names the entity without linking it, other
    than facts about the entity or about one of its parts (`mine`, from parts()).

    A fact names the entity when, in its text as the site shows it at the fact's chapter, the longest published
    name at some spot is the entity's name, or an alias that a fact about the entity gives by that chapter. The
    names are those check_recap.name_index finds, so "East Balam Dock" is no mention of East Balam. A link's whole
    text names the entity it links ("[[eternal-blazing-sun|Sun]]"), but a name inside a longer label counts ("the
    Babur Valley gathering"). A name the facts also use as an ordinary word ("Sun") counts only capitalised, as
    the index reads it, and only standing alone (_joined()). The entity's own name counts in every chapter, even
    before the entity is introduced: a place is often named in passing long before it gets an entry."""
    rc = _recap()
    _, _, pattern = _name_index(docs)
    known: dict[str, int] = {}  # casefolded name or alias -> the first chapter it finds the entity in
    lowercase: set[str] = set()  # words the facts write in lowercase, as name_index collects them
    for d in docs:
        for e in d["entities"]:
            if e["id"] == entity:
                known.setdefault(rc.normalize(e["name"]).casefold(), 0)
        for f in d["facts"]:
            if f["about"] == entity and f.get("alias"):
                known.setdefault(rc.normalize(f["alias"]).casefold(), d["chapter"])
            lowercase.update(re.findall(r"\b[a-z]+\b", re.sub(r"\[\[.*?\]\]", "", f["text"])))
    shown_as: dict[str, str] = {}  # entity -> the name a bare link shows at the chapter reached
    out: dict[str, str] = {}
    for d in docs:
        ch = d["chapter"]
        for e in d["entities"]:
            shown_as[e["id"]] = e["name"]
        for f in d["facts"]:
            if f.get("slot") == "name" and f.get("alias"):
                shown_as[f["about"]] = f["alias"]
        for f in d["facts"]:
            if _kind(f, entity, mine):
                continue
            # The text as the site shows it, with the span of each link's text. Quotes are straightened one for
            # one, as the names are indexed, so the spans still fit.
            text, links, at = "", set(), 0
            for m in REF_RE.finditer(f["text"]):
                label = m.group(2) or shown_as.get(m.group(1), m.group(1).replace("-", " "))
                text += f["text"][at:m.start()]
                links.add((len(text), len(text) + len(label)))
                text += label
                at = m.end()
            text = (text + f["text"][at:]).translate(rc.QUOTES)
            for m in pattern.finditer(text):
                name = m.group(0)
                if known.get(name.casefold(), ch + 1) > ch or m.span() in links:
                    continue
                if name.removeprefix("The ").lower() in lowercase and _joined(text, m):
                    continue
                out[f["id"]] = name
                break
    return out


def _owners(docs: list[dict]) -> dict[str, set[str]]:
    """{casefolded name: entity ids} for every name the facts in docs use for an entity: its names, the aliases
    facts give it and the whole text of each link to it as the site shows it. A fact that names one entity
    without a link (unlinked()) may mean another that the facts call the same: "Hermes" is the text of links to
    the Hermes language."""
    rc = _recap()
    shown_as: dict[str, str] = {}
    out: dict[str, set[str]] = {}

    def add(name: str, owner: str) -> None:
        out.setdefault(rc.normalize(name).casefold(), set()).add(owner)
    for d in docs:
        for e in d["entities"]:
            shown_as[e["id"]] = e["name"]
            add(e["name"], e["id"])
        for f in d["facts"]:
            if f.get("alias"):
                add(f["alias"], f["about"])
                if f.get("slot") == "name":
                    shown_as[f["about"]] = f["alias"]
        for f in d["facts"]:
            for m in REF_RE.finditer(f["text"]):
                add(m.group(2) or shown_as.get(m.group(1), m.group(1).replace("-", " ")), m.group(1))
    return out


def sources(series, entity, through, after=None, chapters=False) -> None:
    """Print, chapter by chapter up to `through`, every published fact about the entity, about its parts and
    linking to it; then, apart and not counted, the facts that name it without a link; then each entity those
    facts mention, with the chapter it first appears and every name the facts give it by `through`.

    A part is an entity whose id is the entity's id, a hyphen and more, and that a published fact up to `through`
    links to the entity, either way (parts()). The data has no part-of field, and an id prefix alone is not
    enough. A fact names the entity without a link when its text shows the entity's name, or an alias from the
    chapter the facts give it (unlinked()). Those facts are not in the Facts line, which counts what the length
    tiers count (sizes()). When the facts by `through` also use that name for another entity, the row says which
    (_owners()): the fact may mean that one.

    With `after` A, print only the facts from chapters A+1 to `through`, the story pieces that end in those
    chapters, and the entities those facts mention: a writer working on one stretch sees no fact from a later
    chapter. With `chapters`, print only the chapters that have such facts and how many of each kind, with no
    fact text, for planning beats."""
    every = [c for c in _chapters(series) if c["chapter"] <= through]
    first, record = {}, {}
    for c in every:
        for e in c["entities"]:
            first.setdefault(e["id"], c["chapter"])
            record.setdefault(e["id"], e)
    if entity not in record:
        sys.exit(f"{entity}: no such entity through chapter {through}")
    e = record[entity]
    window = after is not None
    stretch = "" if not window else f"chapter {through}" if after + 1 == through else f"chapters {after + 1} to {through}"
    span = f" in {stretch}" if window else ""
    if window:
        print(f"# {e['name']} ({entity}, {e['type']}), first seen in chapter {first[entity]}")
        print(f"{stretch.capitalize()} only: earlier facts and story pieces are left out.\n")
    else:
        print(f"# {e['name']} ({entity}, {e['type']}), first seen in chapter {first[entity]}\n")
    mine = parts(every).get(entity, {})
    named = unlinked(every, entity, mine)
    owners = _owners(every) if named else {}
    linked = set()
    count = {"self": 0, "part": 0, "link": 0}
    per: list[tuple[int, dict[str, int]]] = []  # (chapter, facts of each kind) for --chapters
    loose: list[str] = []  # the facts that name it without a link
    loose_at: list[int] = []
    for c in every if not window else [c for c in every if c["chapter"] > after]:
        rows = []
        here = {"self": 0, "part": 0, "link": 0}
        for f in c["facts"]:
            targets = [m.group(1) for m in LINK.finditer(f["text"])]
            kind = _kind(f, entity, mine)
            if kind is None:
                if f["id"] in named:
                    name = named[f["id"]]
                    also = sorted(owners.get(_recap().normalize(name).casefold(), set()) - {entity})
                    note = f" (also used for {', '.join(also)})" if also else ""
                    loose.append(f"- [{f['id']}] ch {c['chapter']} about={f['about']}, names {name!r}{note}: "
                                 f"{f['text']}")
                    loose_at.append(c["chapter"])
                    linked.update(targets + [f["about"]])
                continue
            count[kind] += 1
            here[kind] += 1
            extra = "".join(f" {k}={f[k]!r}" for k in ("slot", "alias", "corrects", "same_as") if k in f)
            rows.append(f"- [{f['id']}] {kind} about={f['about']}{extra}: {f['text']}")
            linked.update(targets + [f["about"]])
        if rows and chapters:
            per.append((c["chapter"], here))
        elif rows:
            print(f"## Chapter {c['chapter']}: {c['title']}")
            print("\n".join(rows) + "\n")
    # A part that joins inside the window may have facts from before it, which an earlier window did not print.
    joined = []
    for p, ch in sorted(mine.items(), key=lambda x: (x[1], x[0])) if window else []:
        n = sum(f["about"] == p for c in every if c["chapter"] <= after for f in c["facts"])
        if ch > after and n:
            joined.append(f"{p} is a part from ch {ch} on, and {n} fact(s) about it come before chapter {after + 1}: "
                          f"print them with --entity {p} --through {after}")
    if chapters:
        print(f"{'chapter':>7}  {'about':>5}  {'parts':>5}  {'links':>5}  {'facts':>5}")
        for ch, n in per:
            print(f"{ch:>7}  {n['self']:>5}  {n['part']:>5}  {n['link']:>5}  {sum(n.values()):>5}")
        print(f"\nFacts{span}: {count['self']} about it, {count['part']} about its parts, {count['link']} linking "
              f"to it, in {len(per)} chapter(s).")
        at = sorted(set(loose_at))
        print(f"Facts{span} that name it without a link, not counted above: {len(loose)}"
              + (f", in chapter{'s' if len(at) > 1 else ''} {', '.join(map(str, at))}." if at else "."))
        print("".join(f"{line}.\n" for line in joined), end="")
        return
    print(f"Facts{span}: {count['self']} about it, {count['part']} about its parts, {count['link']} linking to it.\n")
    if joined:
        print("\n".join(f"{line}." for line in joined) + "\n")
    print(f"## Facts{span} that name it without a link, not counted above")
    print("\n".join(loose or ["- none"]) + "\n")
    pieces = []
    for path in sorted(glob.glob(os.path.join(series, "synopses", "c*.json"))):
        with open(path, encoding="utf-8") as handle:
            for p in json.load(handle)["pieces"]:
                if p["about"] == entity and p["to"] <= through and (not window or p["to"] > after):
                    pieces.append(p)
    if pieces:
        print("## Existing story pieces (chronological summaries already published)")
        for p in sorted(pieces, key=lambda p: (p["from"], -p["to"])):
            print(f"- {p['from']}-{p['to']}: {p['text']}")
        print()
    # Every name and alias the facts give each entity up to `through`, whichever facts give them, so an entity
    # first seen by a first name shows its full name too; each name once, from the first chapter that gives it.
    rc = _recap()
    names: dict[str, dict[str, tuple[int, str]]] = {}
    for c in every:
        for f in c["facts"]:
            if f.get("alias"):
                names.setdefault(f["about"], {}).setdefault(rc.normalize(f["alias"]).casefold(),
                                                            (c["chapter"], f["alias"]))
    print(f"## Entities these facts mention: first chapter, then every name the facts give by chapter {through} "
          f"and when")
    for other in sorted(linked, key=lambda i: (first.get(i, 10**6), i)):
        if other not in record:
            continue
        own = rc.normalize(record[other]["name"]).casefold()
        given = ", ".join(f"{n!r} ch {ch}" for key, (ch, n) in names.get(other, {}).items() if key != own)
        print(f"- {other} [{record[other]['type']}] ch {first[other]} {record[other]['name']!r}"
              + (f"; also {given}" if given else ""))
