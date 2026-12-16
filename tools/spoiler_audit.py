#!/usr/bin/env python3
"""Audit files for story content the reader has not reached, by asking the book itself.

The request gate (tools/capture.mjs) proves a page never DOWNLOADS a later chapter. It cannot see a name
that whoever wrote the page typed in by hand, and the people and models who write pages and facts know
the whole novel. This audit reads every word of the given files and asks the private book text where
that word first appears.

    python tools/spoiler_audit.py --sources <sources> --series data/lotm --through 279 site design
    python tools/spoiler_audit.py --sources <sources> --series data/lotm --per-chapter data/lotm
    python tools/spoiler_audit.py --sources <sources> --through 279 --control

Three rules, each checked against the book's own text:

  name              a word the book never sets in lower case, first used after the file's limit
  capitalised word  an ordinary word standing Capitalised inside running text in the file, which the
                    book first sets as a name would be (a title, a codename) after the limit
  phrase            a run of capitalised words that first appears, exactly, after the limit

A run that opens a sentence with an ordinary word ("When", "The") is read without that word, since its
capital comes from its place. The exception is a run that the book itself sets, first word capitalised,
right after a lower-case word or a comma in the same paragraph (Book.set_as_title): there the word is a
title that belongs to the name ("Deacon" before a name), so the whole run is checked, and it is news until
the book has shown the same words together, the first word in either case. A capital at the start of a
sentence, a paragraph or a heading in the book does not count, and a joining word (CONNECT: "The", "A",
"Of") is never read as a title.

--through N gives every file the limit N and reads it as written: code and docs show link markup as typed.
--per-chapter reads a series' data as the site shows it, and needs --series. Each file named cNNNN.json
(chapters, synopses, recap) gets the limit NNNN; each lore article (lore/<id>.json) is read block by block,
each block at its own from, a section's title at the first block it holds, and the rest of the file at the
article's first block. What a lore page never shows (a block's id, section, basis and replaces, a section's
key) is not read. Other files are passed over. Before the rules run, link markup is replaced the way
renderRefs() in site/core/gate.js shows it at that chapter: [[id|label]] shows the label, a bare [[id]] the
entity's name at that chapter (Names: the name it was introduced with, changed by each fact with slot "name"
and an alias, as buildView() does). A link's target id is not shown, so it is not read. A bare link to an
entity the reader has not met shows its id (hyphens as spaces), so that link is left as written and read
like unrendered text. JSON keys and the id fields of chapter files (id, about, same_as, corrects) are read
as written. Each line keeps its number, so a flag points at the file's line.
--series also exempts the book's own title, author and id, which are on every page.

The output never prints a word or phrase that first appears after the reader's ceiling
(<sources>/reader.json): it prints the file and the line instead. Rows that were checked by hand are
listed in <sources>/audit-allow.json (private, so it may hold any word) or the file given to --allow.

`python -m chapterwise check --sources` runs the --per-chapter reading over a series' chapters, synopses,
recap and lore, and publish, publish-recap and merge-entity run it on the files they are about to write
and write none of them when one is flagged (chapterwise/spoilers.py). Every flag that no reviewed row
covers is an error there, and no option skips the audit.

What it does not see: an ordinary word capitalised as a label or at the start of a sentence, or one the
book had already capitalised three times; a name typed in lower case in running text; a name hidden
inside a longer made-up word; and anything drawn, not written.

Exit code: 0 clean (or, with --control, every expectation held), 1 flagged, 2 unusable input.
"""
from __future__ import annotations

import argparse
import bisect
import fnmatch
import json
import re
import sys
import tempfile
from collections import Counter
from pathlib import Path
from typing import Iterable, Iterator, NamedTuple

CONNECT = {"of", "the", "in", "to", "for", "a", "an"}
ABBREV = {"Mr", "Mrs", "Ms", "Dr", "St"}
LETTERS = re.compile(r"[^\W\d_]+")
CAMEL = re.compile(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+")
CAPWORD = re.compile(r"[A-Z][a-z]+\Z")
WORDISH = re.compile(r"[^\W\d_]+(?:['-][^\W\d_]+)*")
CHAPTER_FILE = re.compile(r"c(\d{4})\.json\Z")
REF = re.compile(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]")  # REF in site/core/gate.js
LORE_DIR = "lore"  # data/<series>/lore/<id>.json, read block by block
SKIP_DIRS = {"shots", "history", "node_modules", "vendor", "data", "dist", ".git", "__pycache__", "build"}
TEXT_EXT = {".html", ".js", ".mjs", ".css", ".md", ".json", ".jsonc", ".txt", ".svg", ".glsl", ".frag",
            ".vert", ".py", ".yml", ".yaml"}
MIN_LEN = 3
MAX_PHRASE = 6
RARE = 3  # a word the book uses fewer times than this, typed in lower case, is read as plain English
SEEN = 3  # a word the reader has met capitalised this often is no longer news when capitalised
ID_EDGE = set("-_[]|/#\"'`=:")  # what stands next to a word inside an id, a link or a path
KINDS = ("name", "capitalised word", "phrase")
WITHHELD = "[withheld: past the reader's ceiling]"


class AuditError(Exception):
    pass


class Unit(NamedTuple):
    """A piece of text read at one limit: a line of a file, or the part of a line one lore block holds."""
    path: str
    line: int
    text: str
    limit: int
    scope: str  # whose limit it is, for the printed row: "file", "block", "section" or "article"


QUOTES = (("’", "'"), ("‘", "'"), ("“", '"'), ("”", '"'))


def norm(s: str) -> str:
    for a, b in QUOTES:
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s)


def norm_paragraphs(s: str) -> str:
    """norm(), except that a run of white space holding a line break becomes one line break. The result is as long
    as norm(s), character for character, and turning its line breaks into spaces gives norm(s)."""
    for a, b in QUOTES:
        s = s.replace(a, b)
    return re.sub(r"[^\S\n]+", " ", re.sub(r"\s*\n\s*", "\n", s))


def sentence_initial(text: str, i: int) -> bool:
    """Is the word starting at i capitalised only because of where it stands?"""
    j = i - 1
    while j >= 0 and text[j] == " ":
        j -= 1
    if j < 0:
        return True
    ch = text[j]
    if ch in ".!?(>":
        return True
    if ch in "\"'`":
        k = j - 1
        while k >= 0 and text[k] == " ":
            k -= 1
        return k < 0 or not text[k].isalnum()
    return False


def variants(word: str) -> list[str]:
    """The plural of a singular and the singular of a plural: Moretti/Morettis, Charity/Charities."""
    out = []
    if word.endswith("ies"):
        out.append(word[:-3] + "y")
    if word.endswith("es"):
        out.append(word[:-2])
    if word.endswith("s"):
        out.append(word[:-1])
    else:
        out.append(word + "s")
        if word.endswith("y"):
            out.append(word[:-1] + "ies")
    return out


def id_like(text: str, a: int, b: int) -> bool:
    """Is the word at [a, b) part of an id, a link or a path, not of a sentence?"""
    return (a > 0 and text[a - 1] in ID_EDGE) or (b < len(text) and text[b] in ID_EDGE)


def inside_prose(text: str, i: int) -> bool:
    """Does the word starting at i follow a word, a number or a comma, as a name in running text does?
    Stricter than "not sentence_initial": headings, code and labels are left out."""
    j = i - 1
    while j >= 0 and text[j] == " ":
        j -= 1
    return j >= 0 and (text[j].isalnum() or text[j] in ",;")


class Book:
    """Where each word, capitalised word and phrase first appears in the book."""

    def __init__(self, sources: Path):
        text_dir = sources / "text"
        if not text_dir.is_dir():
            raise AuditError(f"no book text folder at {text_dir}")
        found = {}
        for p in text_dir.iterdir():
            m = re.fullmatch(r"c(\d{4})\.txt", p.name)
            if m:
                found[int(m.group(1))] = p
        if not found:
            raise AuditError(f"no chapter text in {text_dir}")
        self.chapters = sorted(found)
        want = list(range(1, self.chapters[-1] + 1))
        if self.chapters != want:
            missing = sorted(set(want) - set(self.chapters))
            raise AuditError(f"book text has gaps: {len(missing)} chapter(s) missing, the first is {missing[0]}")
        reader_file = sources / "reader.json"
        if not reader_file.is_file():
            raise AuditError(f"no reader.json in {sources}")
        try:
            ceiling = json.loads(reader_file.read_text(encoding="utf-8")).get("ceiling")
        except (ValueError, AttributeError):
            raise AuditError(f"{reader_file} is not a JSON object") from None
        if isinstance(ceiling, bool) or not isinstance(ceiling, int) or not 1 <= ceiling <= self.chapters[-1]:
            raise AuditError("reader.json holds no usable 'ceiling'")
        self.ceiling = ceiling

        self.first: dict[str, int] = {}      # lower-cased word -> first chapter
        self.lower: set[str] = set()         # words the book sets in lower case somewhere
        self.cap_first: dict[str, int] = {}  # lower-cased word -> first chapter it stands Capitalised as a name would
        self.count: Counter = Counter()
        self.caps: dict[str, list[int]] = {}  # lower-cased word -> the chapter of each capitalised use, in order
        self.pair: dict[str, int] = {}       # "Cap Cap" -> first chapter (used to choose a control)
        self.pair_count: Counter = Counter()
        self._phrase: dict[str, int | None] = {}
        self._inside: dict[str, bool] = {}
        # Where the book sets a capitalised word inside a sentence as a title is set: after a lower-case word or a
        # comma, within one paragraph. Keyed by the lower-cased word and the letters of the word after it; positions
        # in self.big.
        self.titled: dict[tuple[str, str], list[int]] = {}
        self.breaks: set[int] = set()  # positions in self.big of the space that stands for a line break
        self.cap_at: dict[str, list[int]] = {}  # each word starting with a capital, as written -> its positions in self.big
        self.starts: list[int] = []
        parts = []
        pos = 0
        for n in self.chapters:
            paragraphs = norm_paragraphs(found[n].read_text(encoding="utf-8"))
            t = paragraphs.replace("\n", " ")  # norm() of the chapter, character for character
            if not t.strip():
                raise AuditError(f"chapter {n} has no text")
            self.starts.append(pos)
            parts.append(t)
            breaks = {pos + m.start() for m in re.finditer("\n", paragraphs)}
            self.breaks |= breaks
            toks = list(LETTERS.finditer(t))
            for k, m in enumerate(toks):
                w = m.group()
                wl = w.lower()
                self.count[wl] += 1
                self.first.setdefault(wl, n)
                if w.islower():
                    self.lower.add(wl)
                    continue
                if w[0].isupper():
                    self.cap_at.setdefault(w, []).append(pos + m.start())
                if (w[1:].islower() or len(w) == 1) and k + 1 < len(toks):
                    i = m.start()
                    if i >= 2 and t[i - 1] == " " and pos + i - 1 not in breaks and (
                            t[i - 2] in ",;" or (k and toks[k - 1].end() == i - 1 and toks[k - 1].group().islower())):
                        self.titled.setdefault((wl, toks[k + 1].group()), []).append(pos + i)
                if CAPWORD.match(w):
                    self.caps.setdefault(wl, []).append(n)
                    nxt = toks[k + 1] if k + 1 < len(toks) else None
                    next_cap = (nxt is not None and nxt.start() - m.end() == 1 and t[m.end()] == " "
                                and CAPWORD.match(nxt.group()) is not None)
                    if next_cap:
                        key = w + " " + nxt.group()
                        self.pair.setdefault(key, n)
                        self.pair_count[key] += 1
                    # Generous on purpose: any capital that is not plainly a sentence opening counts, and so does
                    # one followed by another capitalised word. A later "first" would flag honest text.
                    if wl not in self.cap_first and (next_cap or not sentence_initial(t, m.start())):
                        self.cap_first[wl] = n
            pos += len(t) + 1
        self.big = "\n".join(parts)
        self.titled = {key: at for key, at in self.titled.items() if key[0] in self.lower}

    def capitalised_by(self, word: str, limit: int) -> int:
        """How many times the book has capitalised the word, anywhere, by the limit."""
        return bisect.bisect_right(self.caps.get(word, []), limit)

    def name_like_by(self, word: str, limit: int) -> bool:
        """Has the reader met the word standing as a name would, or capitalised often enough, by the limit?"""
        return self.cap_first.get(word, limit + 1) <= limit or self.capitalised_by(word, limit) >= SEEN

    def chapter_at(self, i: int) -> int:
        return self.chapters[bisect.bisect_right(self.starts, i) - 1]

    def _uses(self, phrase: str) -> Iterator[int]:
        """Where the exact phrase stands in the book as whole words, in order. Each use holds every word of the phrase
        as a whole word, so the uses are found among the places of its rarest capitalised word."""
        big, n = self.big, len(phrase)

        def whole(i: int) -> bool:
            return (not i or not big[i - 1].isalpha()) and (i + n == len(big) or not big[i + n].isalpha())

        rarest = min(((m.start(), self.cap_at.get(m.group(), ())) for m in LETTERS.finditer(phrase)
                      if m.group()[0].isupper()), key=lambda x: len(x[1]), default=None)
        if rarest is not None:
            offset, at = rarest
            for p in at:
                if p >= offset and big.startswith(phrase, p - offset) and whole(p - offset):
                    yield p - offset
            return
        i = big.find(phrase)
        while i != -1:
            if whole(i):
                yield i
            i = big.find(phrase, i + 1)

    def phrase_first(self, phrase: str) -> int | None:
        """First chapter holding the exact phrase as whole words, or None."""
        if phrase not in self._phrase:
            i = next(self._uses(phrase), None)
            self._phrase[phrase] = None if i is None else self.chapter_at(i)
        return self._phrase[phrase]

    def set_as_title(self, phrase: str) -> bool:
        """Does the book set the exact phrase, first word capitalised, after a lower-case word or a comma within one
        paragraph, as a title before a name is set ("bowed to Deacon Olkin")? A capital at the start of a sentence,
        a paragraph or a chapter, or in a heading, does not count."""
        if phrase not in self._inside:
            big, n = self.big, len(phrase)
            words = phrase.split(" ")
            second = LETTERS.match(words[1]) if len(words) > 1 else None
            at = self.titled.get((words[0].lower(), second.group()), ()) if second else ()
            self._inside[phrase] = any(
                big.startswith(phrase, i) and (i + n == len(big) or not big[i + n].isalpha())
                and not any(j in self.breaks for j in range(i, i + n))
                for i in at)
        return self._inside[phrase]

    def opener_first(self, phrase: str) -> int | None:
        """First chapter showing the phrase's words together, its first word capitalised or not."""
        found = [c for c in (self.phrase_first(phrase), self.phrase_first(phrase[:1].lower() + phrase[1:]))
                 if c is not None]
        return min(found) if found else None


class Series:
    """The book's own title, author and id: on every page, and not story content."""

    def __init__(self, folder: Path | None):
        self.id = None
        self.blank: list[str] = []
        if folder is None:
            return
        f = folder / "series.json"
        if not f.is_file():
            raise AuditError(f"no series.json in {folder}")
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            raise AuditError(f"{f} is not valid JSON") from None
        if (not isinstance(d, dict) or not isinstance(d.get("id"), str) or not d["id"]
                or not isinstance(d.get("title"), str) or not d["title"]):
            raise AuditError(f"{f}: needs an id and a title")
        self.id = d["id"].lower()
        self.blank = sorted({norm(x) for x in (d["title"], d.get("author")) if isinstance(x, str) and x.strip()},
                            key=len, reverse=True)

    def strip(self, line: str) -> str:
        for b in self.blank:
            if b in line:
                line = line.replace(b, "0" * len(b))
        return line


# ---------- link markup, read as the site shows it ----------

def akey(s) -> str:
    """The key buildView() compares names by: lower case, each run of anything but a-z and 0-9 one space."""
    return re.sub(r"[^a-z0-9]+", " ", str(s).lower()).strip()


class Names:
    """The name a reader at each chapter sees for each entity, set as buildView() in site/core/gate.js sets it.

    An entity shows the name it is introduced with. A fact about it with slot "name" and an alias renames it from
    that fact's chapter on, unless the alias differs from the current name only in case and punctuation (akey).
    Introducing the same id again starts it over. Placeholder chapters ("missing") add nothing."""

    def __init__(self, docs: Iterable[dict]):
        self._at: dict[str, list[int]] = {}      # id -> chapters where the shown name changed, in order
        self._name: dict[str, list] = {}         # id -> the name shown from each of those chapters on
        current: dict[str, object] = {}
        chapters = [d for d in docs if isinstance(d, dict) and type(d.get("chapter")) is int and not d.get("missing")]
        for d in sorted(chapters, key=lambda d: d["chapter"]):
            changed = []
            for e in d.get("entities") or []:
                if isinstance(e, dict) and isinstance(e.get("id"), str):
                    current[e["id"]] = e.get("name")
                    changed.append(e["id"])
            for f in d.get("facts") or []:
                about = f.get("about") if isinstance(f, dict) else None
                if not isinstance(about, str) or about not in current:
                    continue
                alias = f.get("alias")
                if f.get("slot") == "name" and alias and akey(alias) != akey(current[about]):
                    current[about] = alias
                    changed.append(about)
            for eid in dict.fromkeys(changed):
                self._at.setdefault(eid, []).append(d["chapter"])
                self._name.setdefault(eid, []).append(current[eid])

    def shown(self, eid: str, at: int) -> str | None:
        """The name a bare [[eid]] shows a reader at chapter `at`, or None when the entity is not in their view."""
        k = bisect.bisect_right(self._at.get(eid, []), at)
        name = self._name[eid][k - 1] if k else None
        return None if name is None else str(name)


def render(text: str, at: int, names: Names) -> str:
    """Text with its link markup as renderRefs() shows it to a reader at chapter `at`: [[id|label]] shows the label,
    a bare [[id]] the entity's name then. When the entity is not in the reader's view the site shows the id itself
    (hyphens as spaces), so that link is left as written and the rules read it as an id, as they read unrendered text.
    The text is a line of a JSON file, so a name goes in as JSON would hold it, like a typed label."""
    def shown(m: re.Match) -> str:
        if m.group(2) is not None:
            return m.group(2)
        name = names.shown(m.group(1), at)
        return m.group(0) if name is None else json.dumps(name, ensure_ascii=False)[1:-1]
    return REF.sub(shown, text)


def load_chapters(series_dir: Path) -> list[dict]:
    """The series' chapter files (chapters/cNNNN.json), which give the entity names Names reads."""
    out = []
    for p in sorted((Path(series_dir) / "chapters").glob("c[0-9][0-9][0-9][0-9].json")):
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except ValueError:
            raise AuditError(f"{p} is not valid JSON") from None
        if isinstance(d, dict):
            out.append(d)
    return out


# ---------- the text of each file, at its limit ----------

_WS = re.compile(r"[ \t\n\r]*")
_DECODE = json.JSONDecoder().raw_decode
# What a lore page never shows: a block's id, its section key, its basis fact ids and the block it replaces, and a
# section's key. The page shows a block's text and a section's title.
UNSHOWN = {"blocks": {"id", "section", "basis", "replaces"}, "sections": {"key"}}
NOT_A_BREAK = re.compile("[^\n\r\v\f\x1c\x1d\x1e\x85  ]")  # what str.splitlines() does not split on


def _skip(raw: str, i: int) -> int:
    return _WS.match(raw, i).end()


def _members(raw: str, i: int) -> Iterator[tuple[str, int, int]]:
    """The members of the JSON object starting at raw[i] ("{"), as (key, start of value, i after it); the generator's
    return value is where the object ends. Raises ValueError."""
    i = _skip(raw, i + 1)
    if raw[i:i + 1] == "}":
        return i + 1
    while True:
        key, i = _DECODE(raw, i)
        if not isinstance(key, str):
            raise ValueError("expected a key")
        i = _skip(raw, i)
        if raw[i:i + 1] != ":":
            raise ValueError("expected ':'")
        start = _skip(raw, i + 1)
        end = yield key, start
        i = _skip(raw, end)
        if raw[i:i + 1] == ",":
            i = _skip(raw, i + 1)
        elif raw[i:i + 1] == "}":
            return i + 1
        else:
            raise ValueError("expected ',' or '}'")


def _object(raw: str, i: int, hide: set[str]) -> tuple[dict, int, list[tuple[int, int]]]:
    """Parse the JSON object at raw[i]: (the object, where it ends, the spans of the values of the keys in hide)."""
    obj: dict = {}
    hidden: list[tuple[int, int]] = []
    walk = _members(raw, i)
    try:
        key, start = next(walk)
        while True:
            value, end = _DECODE(raw, start)
            obj[key] = value
            if key in hide:
                hidden.append((start, end))
            key, start = walk.send(end)
    except StopIteration as stop:
        return obj, stop.value, hidden


def article_spans(raw: str) -> tuple[dict, list[tuple[int, int, str, int]], list[tuple[int, int]]]:
    """Parse a lore article and find where each element of its blocks and sections lists sits in the text, and the
    values a page never shows (UNSHOWN). Returns (article, [(start, end, "blocks" or "sections", index in that
    list)], [(start, end) of each unshown value]). Raises ValueError."""
    i = _skip(raw, 0)
    if raw[i:i + 1] != "{":
        raise ValueError("not a JSON object")
    article: dict = {}
    spans: list[tuple[int, int, str, int]] = []
    hidden: list[tuple[int, int]] = []
    walk = _members(raw, i)
    try:
        key, i = next(walk)
        while True:
            if key in UNSHOWN:  # a repeated key: the last one counts, as in json.loads
                spans = [s for s in spans if s[2] != key]
            if key in UNSHOWN and raw[i:i + 1] == "[":
                value: list = []
                i = _skip(raw, i + 1)
                if raw[i:i + 1] == "]":
                    i += 1
                else:
                    while True:
                        start = i
                        if raw[i:i + 1] == "{":
                            item, i, unshown = _object(raw, i, UNSHOWN[key])
                            hidden += unshown
                        else:
                            item, i = _DECODE(raw, i)
                        spans.append((start, i, key, len(value)))
                        value.append(item)
                        i = _skip(raw, i)
                        if raw[i:i + 1] == ",":
                            i = _skip(raw, i + 1)
                        elif raw[i:i + 1] == "]":
                            i += 1
                            break
                        else:
                            raise ValueError("expected ',' or ']'")
            else:
                value, i = _DECODE(raw, i)
            article[key] = value
            key, i = walk.send(i)
    except StopIteration as stop:
        i = stop.value
    if raw[_skip(raw, i):]:
        raise ValueError("extra text after the article")
    return article, spans, hidden


def _chapter(v) -> bool:
    return type(v) is int and v >= 1


def lore_units(path: str, text: str, names: Names | None) -> Iterator[Unit]:
    """A lore article read as readers get it (lore.publish()): each block at its own from, a section's title at the
    first block it holds, and every other part of the file (about, braces) at the article's first block. A line
    that holds text of two of these is read in parts, each at its own limit. Values a page never shows (UNSHOWN:
    block ids, section keys, basis) are blanked first; line breaks stay, so every line keeps its number."""
    raw = text[1:] if text.startswith("﻿") else text
    try:
        article, spans, hidden = article_spans(raw)
    except ValueError as e:
        raise AuditError(f"{path}: cannot be read as a lore article ({e})") from None
    if hidden:
        parts, at = [], 0
        for a, b in sorted(hidden):
            parts += [raw[at:a], NOT_A_BREAK.sub(" ", raw[a:b])]
            at = b
        raw = "".join(parts) + raw[at:]
    blocks = [b for b in article.get("blocks", []) if isinstance(b, dict)] \
        if isinstance(article.get("blocks"), list) else []
    dated = [b for b in blocks if _chapter(b.get("from"))]
    base = min((b["from"] for b in dated), default=1)
    starts: dict[str, int] = {}
    for b in dated:
        if isinstance(b.get("section"), str):
            starts[b["section"]] = min(starts.get(b["section"], b["from"]), b["from"])
    owners = []  # (start, end, limit, scope), in file order
    for start, end, key, i in sorted(spans):
        item = article[key][i]
        if key == "blocks":
            limit = item["from"] if isinstance(item, dict) and _chapter(item.get("from")) else base
            owners.append((start, end, limit, "block"))
        else:
            k = item.get("key") if isinstance(item, dict) else None
            owners.append((start, end, starts.get(k, base) if isinstance(k, str) else base, "section"))

    def unit(lineno: int, a: int, b: int, limit: int, scope: str) -> Unit:
        piece = raw[a:b]
        return Unit(path, lineno, render(piece, limit, names) if names is not None else piece, limit, scope)

    pos = first = 0
    for lineno, (line, whole) in enumerate(zip(raw.splitlines(), raw.splitlines(keepends=True)), 1):
        ls, le = pos, pos + len(line)
        pos += len(whole)
        while first < len(owners) and owners[first][1] <= ls:
            first += 1
        pieces = []  # (owner index or -1 outside every block and section, start, end)
        cur, k = ls, first
        while k < len(owners) and owners[k][0] < le:
            a, b = max(ls, owners[k][0]), min(le, owners[k][1])
            if cur < a:
                pieces.append((-1, cur, a))
            pieces.append((k, a, b))
            cur = max(cur, b)
            k += 1
        if cur < le:
            pieces.append((-1, cur, le))
        lettered = [p for p in pieces if LETTERS.search(raw, p[1], p[2])]
        if len({p[0] for p in lettered}) <= 1:
            k = lettered[0][0] if lettered else -1
            limit, scope = (owners[k][2], owners[k][3]) if k >= 0 else (base, "article")
            yield unit(lineno, ls, le, limit, scope)
        else:
            for k, a, b in lettered:
                limit, scope = (owners[k][2], owners[k][3]) if k >= 0 else (base, "article")
                yield unit(lineno, a, b, limit, scope)


def limit_of(path: Path) -> int | None:
    """The limit a series data file takes from its place: NNNN for cNNNN.json, None for a lore article (read block
    by block). Raises AuditError for anything else."""
    m = CHAPTER_FILE.match(path.name)
    if m:
        return int(m.group(1))
    if path.suffix.lower() == ".json" and path.parent.name == LORE_DIR:
        return None
    raise AuditError(f"{path}: neither a chapter file (cNNNN.json) nor a lore article ({LORE_DIR}/<id>.json)")


def file_units(path: str, text: str, limit: int | None, names: Names | None) -> Iterator[Unit]:
    """The units of one file: each line at the limit, or a lore article block by block when the limit is None.
    With names, link markup is read as the site shows it at the limit; without, as written."""
    if limit is None:
        yield from lore_units(path, text, names)
        return
    for lineno, raw in enumerate(text.splitlines(), 1):
        yield Unit(path, lineno, render(raw, limit, names) if names is not None else raw, limit, "file")


def phrases_in(line: str) -> list[tuple[str, list[str], int]]:
    """Capitalised runs in a line: 2 to MAX_PHRASE words, starting and ending on a capitalised word,
    joined by single spaces, with at most two small joining words between capitalised ones.
    Returns (phrase, its capitalised words, where it starts)."""
    out: list[tuple[str, list[str], int]] = []
    run: list[tuple[str, bool, int]] = []  # (word, is_capitalised, start)

    def flush():
        while run and not run[-1][1]:
            run.pop()
        caps = [k for k, (_, c, _) in enumerate(run) if c]
        for a in caps:
            for b in caps:
                if a < b <= a + MAX_PHRASE - 1:
                    part = run[a:b + 1]
                    out.append((" ".join(w for w, _, _ in part), [w for w, c, _ in part if c], part[0][2]))
        run.clear()

    prev_end = None
    for m in WORDISH.finditer(line):
        w = m.group()
        if prev_end is not None and line[prev_end:m.start()] != " ":
            flush()
        end = m.end()
        closes = False
        if w.endswith("'s"):
            w = w[:-2]
            closes = True
        if w in ABBREV and line[end:end + 2] == ". ":
            w += "."
            end += 1
        if w[:1].isupper():
            run.append((w, True, m.start()))
        elif w in CONNECT and run and sum(1 for _, c, _ in run[-2:] if not c) < 2:
            run.append((w, False, m.start()))
        else:
            flush()
        if closes:
            flush()
        prev_end = end
    flush()
    return out


def collect(paths: list[Path], per_chapter: bool, through: int | None) -> tuple[list[tuple[Path, int | None]], int]:
    """Files to read with each one's limit (None: a lore article, read block by block), and how many files were
    passed over."""
    files: list[Path] = []
    for p in paths:
        if p.is_file():
            files.append(p)
        elif p.is_dir():
            stack = [p]
            while stack:
                d = stack.pop()
                for c in sorted(d.iterdir()):
                    if c.is_dir():
                        if c.name not in SKIP_DIRS:
                            stack.append(c)
                    elif c.suffix.lower() in TEXT_EXT:
                        files.append(c)
        else:
            raise AuditError(f"no such file or folder: {p}")
    out, skipped = [], 0
    for f in sorted(set(files)):
        if per_chapter:
            try:
                out.append((f, limit_of(f)))
            except AuditError:
                skipped += 1
        else:
            out.append((f, through))
    if not out:
        raise AuditError("nothing to read: no matching files under the given paths")
    return out, skipped


def scan_units(book: Book, units: Iterable[Unit], series: Series | None = None) -> tuple[dict, dict]:
    """Apply the three rules to every unit. Returns (flags, stats); flags maps (path, kind, key) -> row, and a
    row keeps its first line, its count and every line it fired on."""
    series = series or Series(None)
    flags: dict[tuple[str, str, str], dict] = {}
    words: set[str] = set()
    in_book: set[str] = set()
    late_common: set[str] = set()
    plain: set[str] = set()
    phrases_seen: set[str] = set()
    phrases_found: set[str] = set()
    paths: set[str] = set()
    lines = 0

    def flag(u: Unit, kind, key, chapter):
        row = flags.get((u.path, kind, key))
        if row is None:
            flags[(u.path, kind, key)] = {"path": u.path, "kind": kind, "key": key, "chapter": chapter,
                                          "line": u.line, "limit": u.limit, "scope": u.scope, "n": 1,
                                          "lines": [u.line]}
        else:
            row["n"] += 1
            row["lines"].append(u.line)

    def known_by(word: str, limit: int) -> bool:
        f = book.first.get(word)
        return f is not None and f <= limit

    for u in units:
        limit = u.limit
        line = series.strip(norm(u.text))
        lines += 1
        paths.add(u.path)
        named: set[str] = set()
        for m in LETTERS.finditer(line):
            w = m.group()
            wl = w.lower()
            whole = wl in book.first
            for part in ([w] if whole else CAMEL.findall(w)):
                c = part.lower()
                if len(c) < MIN_LEN or c == series.id:
                    continue
                words.add(c)
                fc = book.first.get(c)
                if fc is None:
                    continue
                in_book.add(c)
                if fc <= limit:
                    continue
                if c in book.lower:
                    late_common.add(c)
                    continue
                # The plural or singular of a name the reader has: "the Morettis".
                if any(known_by(v, limit) and (v not in book.lower or book.name_like_by(v, limit))
                       for v in variants(c)):
                    plain.add(c)
                    continue
                # Typed in lower case: the writer's own English, unless it sits in an id, a link or
                # a path and the book uses it often enough to be somebody's name.
                if part.islower() and (book.count[c] < RARE
                                       or (whole and not id_like(line, m.start(), m.end()))):
                    plain.add(c)
                    continue
                named.add(c)
                flag(u, "name", c, fc)
            if CAPWORD.match(w) and len(w) >= MIN_LEN and wl in book.lower and inside_prose(line, m.start()):
                fm = book.cap_first.get(wl)
                if fm is not None and fm > limit:
                    # Met with a capital often enough already, or "the Pounds" after "Baronet Pound".
                    if book.capitalised_by(wl, limit) >= SEEN or any(book.name_like_by(v, limit) for v in variants(wl)):
                        plain.add(wl)
                    else:
                        flag(u, "capitalised word", w, fm)
        for phrase, caps, start in phrases_in(line):
            parts = [x.lower() for c in caps for x in LETTERS.findall(c)]
            if any(p not in book.first for p in parts):
                continue
            # An ordinary word opening a sentence is capitalised by its place ("When", "The"), not as part of a
            # name, so the run is read without it; unless the book sets this exact run after a lower-case word or
            # a comma, where the word is a title that belongs to the name ("Deacon" before a name). A joining word
            # (The, A, In) is never taken for a title.
            opener = sentence_initial(line, start) and caps[0].lower() in book.lower
            if opener and (caps[0].lower() in CONNECT or not book.set_as_title(phrase)):
                continue
            phrases_seen.add(phrase)
            fc = book.phrase_first(phrase)
            if opener and (fc is None or fc > limit):
                # A title opening a sentence: the reader has also met it when the book set it in lower case.
                fc = book.opener_first(phrase)
            if fc is None:
                continue
            phrases_found.add(phrase)
            if fc > limit and not any(p in named for p in parts):
                flag(u, "phrase", phrase, fc)

    stats = {"files": len(paths), "lines": lines, "words": len(words), "in_book": len(in_book),
             "late_common": len(late_common), "plain": len(plain), "phrases": len(phrases_seen),
             "phrases_found": len(phrases_found)}
    return flags, stats


def scan(book: Book, files: list[tuple[Path, int | None]], series: Series | None = None,
         names: Names | None = None) -> tuple[dict, dict]:
    """Read every file (limit None: a lore article, block by block). With names, link markup is read as the site
    shows it at each limit; without, as written. Returns (flags, stats); flags maps (path, kind, key) -> row."""
    def units() -> Iterator[Unit]:
        for f, limit in files:
            yield from file_units(f.as_posix(), f.read_text(encoding="utf-8", errors="replace"), limit, names)

    flags, stats = scan_units(book, units(), series)
    stats["files"] = len(files)
    stats["lore"] = sum(1 for _, limit in files if limit is None)
    return flags, stats


def load_allow(path: Path | None) -> list[dict]:
    if path is None:
        return []
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except ValueError:
        raise AuditError(f"{path} is not valid JSON") from None
    if not isinstance(rows, list):
        raise AuditError(f"{path}: expected a list of reviewed rows")
    for r in rows:
        if not isinstance(r, dict) or r.get("kind") not in KINDS or not r.get("key") or not r.get("reason"):
            raise AuditError(f"{path}: every reviewed row needs a kind, a key and a reason")
        if "files" in r and (not isinstance(r["files"], list) or not r["files"]):
            raise AuditError(f"{path}: 'files' must be a list of patterns")
    return rows


def allowed(row: dict, allow: list[dict]) -> bool:
    for a in allow:
        if a["kind"] == row["kind"] and a["key"] == row["key"]:
            pats = a.get("files")
            if pats is None or any(fnmatch.fnmatch(row["path"], p) for p in pats):
                return True
    return False


def row_order(r: dict) -> tuple:
    return r["path"], r["line"], r["kind"], r["key"]


def describe(book: Book, r: dict) -> str:
    """A flag as printed: file, line and rule, then the key and where the book first uses it, unless that is after
    the reader's ceiling, when the key is withheld."""
    times = f" x{r['n']}" if r["n"] > 1 else ""
    if r["chapter"] > book.ceiling:
        return f"{r['path']}:{r['line']}  {r['kind']}  {WITHHELD}{times}"
    return (f"{r['path']}:{r['line']}  {r['kind']}  \"{r['key']}\"  first in the book at chapter {r['chapter']}, "
            f"{r.get('scope', 'file')}'s limit {r['limit']}{times}")


def report(book: Book, flags: dict, stats: dict, skipped: int, limit_label: str,
           allow: list[dict]) -> tuple[list[str], int]:
    """The printed lines and how many rows fail the run. A key past the ceiling is never printed."""
    out = []
    failing = 0
    reviewed = 0
    withheld = 0
    by_kind: Counter = Counter()
    for r in sorted(flags.values(), key=row_order):
        if allowed(r, allow):
            reviewed += 1
            continue
        failing += 1
        by_kind[r["kind"]] += 1
        withheld += r["chapter"] > book.ceiling
        out.append("FLAG  " + describe(book, r))
    lore = f", {stats['lore']} of them lore article(s) read block by block" if stats.get("lore") else ""
    out.append(f"spoiler audit: {stats['files']} file(s){lore}, {stats['lines']} line(s); {stats['words']} distinct "
               f"word(s), {stats['in_book']} of them in the book; {stats['phrases']} capitalised phrase(s) made of "
               f"the book's words, {stats['phrases_found']} of them in the book")
    out.append(f"limit: {limit_label}; reader's ceiling: chapter {book.ceiling}; book text: chapters "
               f"{book.chapters[0]} to {book.chapters[-1]}"
               + (f"; {skipped} file(s) passed over (not chapter files or lore articles)" if skipped else ""))
    out.append(f"not flagged: {stats['late_common']} ordinary word(s) the book first uses after a file's limit "
               f"(it also sets them in lower case); {stats['plain']} plural(s) of known words or rare lower-case words")
    kinds = ", ".join(f"{by_kind[k]} {k}" for k in KINDS)
    out.append(f"flagged: {failing} ({kinds}); withheld from this output: {withheld}; reviewed and allowed: {reviewed}")
    return out, failing


def control(book: Book, through: int) -> tuple[list[str], bool]:
    """Plant one of each kind in a scratch file and prove the audit treats each as it should."""
    names = [w for w in book.first if w not in book.lower and len(w) >= 5 and w.isascii()
             and book.count[w] >= RARE and not w.endswith("s")]

    def best(pred):
        c = [w for w in names if pred(book.first[w])]
        return max(c, key=lambda w: (book.count[w], w)) if c else None

    def settled(word: str) -> bool:
        """Known by the limit, and already set as a name would be: only the phrase rule can catch the pair."""
        wl = word.lower()
        if wl not in book.first or book.first[wl] > through:
            return False
        return wl not in book.lower or book.name_like_by(wl, through)

    pairs = [k for k, f in book.pair.items() if f > book.ceiling and k.isascii() and all(settled(w) for w in k.split(" "))]
    pair = max(pairs, key=lambda k: (book.pair_count[k], k)) if pairs else None
    caps = [w for w, f in book.cap_first.items() if f > book.ceiling and w in book.lower and w.isascii()
            and len(w) >= 5 and book.first[w] <= through and not book.name_like_by(w, through)
            and not any(book.name_like_by(v, through) for v in variants(w))]
    capw = max(caps, key=lambda w: (book.count[w], w)) if caps else None

    known = best(lambda f: f <= through)
    between = best(lambda f: through < f <= book.ceiling)
    beyond = best(lambda f: f > book.ceiling)
    plan = [  # (label, planted line, key as the audit names it, kind, expect flagged, expect withheld)
        ("a name the reader has met", known and f"see {known.capitalize()} here", known, "name", False, False),
        ("a name first used after the limit, inside what the reader has read",
         between and f"see {between.capitalize()} here", between, "name", True, False),
        ("a name first used past the ceiling", beyond and f"see {beyond.capitalize()} here", beyond, "name", True, True),
        ("a phrase of settled words that first appears past the ceiling", pair and f"see {pair} here", pair,
         "phrase", True, True),
        ("an ordinary word first set as a name past the ceiling", capw and f"see the {capw.capitalize()} here",
         capw and capw.capitalize(), "capitalised word", True, True),
    ]
    out = [f"control: limit chapter {through}, reader's ceiling chapter {book.ceiling}"]
    held_all = True
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "planted.txt"
        live = [p for p in plan if p[1]]
        f.write_text("\n".join(p[1] for p in live) + "\n", encoding="utf-8")
        flags, stats = scan(book, [(f, through)])
        printed, _ = report(book, flags, stats, 0, f"chapter {through}", [])
        text = "\n".join(printed)
        for label, planted, key, kind, want_flag, want_withheld in plan:
            if not planted:
                if label.startswith("a name first used after the limit") and through >= book.ceiling:
                    out.append(f"  n/a   {label}: the limit is the ceiling, so there is no such name")
                    continue
                out.append(f"  FAIL  {label}: the book offers nothing to plant")
                held_all = False
                continue
            lineno = [p[1] for p in live].index(planted) + 1
            on_line = {r["kind"] for r in flags.values() if r["line"] == lineno}
            flagged = kind in on_line
            only = on_line <= {kind}
            shown = f'"{key}"' in text
            held = flagged == want_flag and only and (not want_flag or shown == (not want_withheld))
            held_all = held_all and held
            what = "not flagged" if not flagged else ("flagged, and kept out of the output" if not shown
                                                      else "flagged, and shown")
            if not only:
                what += f"; other rules fired too ({', '.join(sorted(on_line - {kind}))})"
            out.append(f"  {'held' if held else 'FAIL'}  {label}: {what}")
    n = sum(1 for line in out if line.startswith("  held"))
    total = sum(1 for line in out if line.startswith(("  held", "  FAIL")))
    out.append(f"control: {n} of {total} expectation(s) held")
    return out, held_all and total > 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("paths", nargs="*", type=Path)
    ap.add_argument("--sources", required=True, type=Path, help="private folder holding text/ and reader.json")
    ap.add_argument("--series", type=Path, help="public series folder: its title, author and id are exempt, and "
                                                "with --per-chapter its chapters name each link")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--through", type=int, help="the chapter every given file may know up to")
    g.add_argument("--per-chapter", action="store_true",
                   help="read series data as the site shows it: cNNNN.json at NNNN, lore/<id>.json block by block")
    ap.add_argument("--control", action="store_true", help="plant one of each kind and prove it is caught")
    ap.add_argument("--allow", type=Path, help="reviewed rows (default: <sources>/audit-allow.json if present)")
    a = ap.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    try:
        book = Book(a.sources)
        if a.through is not None and not book.chapters[0] <= a.through <= book.chapters[-1]:
            raise AuditError(f"--through {a.through} is outside the book")
        if a.control:
            if a.through is None:
                raise AuditError("--control needs --through")
            lines, held = control(book, a.through)
            print("\n".join(lines))
            return 0 if held else 1
        if not a.paths:
            raise AuditError("give at least one file or folder")
        allow_file = a.allow
        if allow_file is None and (a.sources / "audit-allow.json").is_file():
            allow_file = a.sources / "audit-allow.json"
        if allow_file is not None and not allow_file.is_file():
            raise AuditError(f"no such allow file: {allow_file}")
        if a.per_chapter and a.series is None:
            raise AuditError("--per-chapter reads link markup as the site shows it, which needs --series")
        files, skipped = collect(a.paths, a.per_chapter, a.through)
        names = None
        if a.per_chapter:
            root = a.series.resolve()
            stray = next((f for f, _ in files if root not in f.resolve().parents), None)
            if stray is not None:
                raise AuditError(f"{stray} is outside --series {a.series}, whose chapters name its links")
            names = Names(load_chapters(a.series))
        flags, stats = scan(book, files, Series(a.series), names)
        label = ("each file's own chapter, each lore block's from; links as the site shows them" if a.per_chapter
                 else f"chapter {a.through}; text as written")
        lines, failing = report(book, flags, stats, skipped, label, load_allow(allow_file))
        print("\n".join(lines))
        return 1 if failing else 0
    except AuditError as e:
        print(f"spoiler audit: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
