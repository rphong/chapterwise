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

--through N gives every file the limit N. --per-chapter takes the limit from each file's own name
(c0012.json may only hold what the book has said by chapter 12) and passes over other files.
--series exempts the book's own title, author and id, which are on every page.

The output never prints a word or phrase that first appears after the reader's ceiling
(<sources>/reader.json): it prints the file and the line instead. Rows that were checked by hand are
listed in <sources>/audit-allow.json (private, so it may hold any word) or the file given to --allow.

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

CONNECT = {"of", "the", "in", "to", "for", "a", "an"}
ABBREV = {"Mr", "Mrs", "Ms", "Dr", "St"}
LETTERS = re.compile(r"[^\W\d_]+")
CAMEL = re.compile(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+")
CAPWORD = re.compile(r"[A-Z][a-z]+\Z")
WORDISH = re.compile(r"[^\W\d_]+(?:['-][^\W\d_]+)*")
CHAPTER_FILE = re.compile(r"c(\d{4})\.json\Z")
SKIP_DIRS = {"shots", "history", "node_modules", "vendor", "data", "dist", ".git", "__pycache__", "build"}
TEXT_EXT = {".html", ".js", ".mjs", ".css", ".md", ".json", ".jsonc", ".txt", ".svg", ".glsl", ".frag",
            ".vert", ".py", ".yml", ".yaml"}
MIN_LEN = 3
MAX_PHRASE = 6
RARE = 3  # a word the book uses fewer times than this, typed in lower case, is read as plain English
SEEN = 3  # a word the reader has met capitalised this often is no longer news when capitalised
ID_EDGE = set("-_[]|/#\"'`=:")  # what stands next to a word inside an id, a link or a path
KINDS = ("name", "capitalised word", "phrase")


class AuditError(Exception):
    pass


def norm(s: str) -> str:
    for a, b in (("’", "'"), ("‘", "'"), ("“", '"'), ("”", '"')):
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s)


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
        ceiling = json.loads(reader_file.read_text(encoding="utf-8")).get("ceiling")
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
        self.starts: list[int] = []
        parts = []
        pos = 0
        for n in self.chapters:
            t = norm(found[n].read_text(encoding="utf-8"))
            if not t.strip():
                raise AuditError(f"chapter {n} has no text")
            self.starts.append(pos)
            parts.append(t)
            pos += len(t) + 1
            toks = list(LETTERS.finditer(t))
            for k, m in enumerate(toks):
                w = m.group()
                wl = w.lower()
                self.count[wl] += 1
                self.first.setdefault(wl, n)
                if w.islower():
                    self.lower.add(wl)
                elif CAPWORD.match(w):
                    self.caps.setdefault(wl, []).append(n)
                    nxt = toks[k + 1] if k + 1 < len(toks) else None
                    next_cap = (nxt is not None and nxt.start() - m.end() == 1 and t[m.end()] == " "
                                and CAPWORD.match(nxt.group()) is not None)
                    if next_cap:
                        key = w + " " + nxt.group()
                        self.pair.setdefault(key, n)
                        self.pair_count[key] += 1
                    # Generous on purpose: any capital that is not plainly a sentence opening counts, and so
                    # does one followed by another capitalised word. A later "first" would flag honest text.
                    if wl not in self.cap_first and (next_cap or not sentence_initial(t, m.start())):
                        self.cap_first[wl] = n
        self.big = "\n".join(parts)

    def capitalised_by(self, word: str, limit: int) -> int:
        """How many times the book has capitalised the word, anywhere, by the limit."""
        return bisect.bisect_right(self.caps.get(word, []), limit)

    def name_like_by(self, word: str, limit: int) -> bool:
        """Has the reader met the word standing as a name would, or capitalised often enough, by the limit?"""
        return self.cap_first.get(word, limit + 1) <= limit or self.capitalised_by(word, limit) >= SEEN

    def chapter_at(self, i: int) -> int:
        return self.chapters[bisect.bisect_right(self.starts, i) - 1]

    def phrase_first(self, phrase: str) -> int | None:
        """First chapter holding the exact phrase as whole words, or None."""
        if phrase in self._phrase:
            return self._phrase[phrase]
        big, n = self.big, len(phrase)
        i = big.find(phrase)
        hit = None
        while i != -1:
            before = big[i - 1] if i else " "
            after = big[i + n] if i + n < len(big) else " "
            if not before.isalpha() and not after.isalpha():
                hit = self.chapter_at(i)
                break
            i = big.find(phrase, i + 1)
        self._phrase[phrase] = hit
        return hit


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
        d = json.loads(f.read_text(encoding="utf-8"))
        if not isinstance(d.get("id"), str) or not d["id"] or not isinstance(d.get("title"), str) or not d["title"]:
            raise AuditError(f"{f}: needs an id and a title")
        self.id = d["id"].lower()
        self.blank = sorted({norm(x) for x in (d["title"], d.get("author")) if isinstance(x, str) and x.strip()},
                            key=len, reverse=True)

    def strip(self, line: str) -> str:
        for b in self.blank:
            if b in line:
                line = line.replace(b, "0" * len(b))
        return line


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


def collect(paths: list[Path], per_chapter: bool, through: int | None) -> tuple[list[tuple[Path, int]], int]:
    """Files to read with each one's limit, and how many files were passed over."""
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
            m = CHAPTER_FILE.match(f.name)
            if not m:
                skipped += 1
                continue
            out.append((f, int(m.group(1))))
        else:
            out.append((f, through))
    if not out:
        raise AuditError("nothing to read: no matching files under the given paths")
    return out, skipped


def scan(book: Book, files: list[tuple[Path, int]], series: Series | None = None) -> tuple[dict, dict]:
    """Read every file. Returns (flags, stats); flags maps (path, kind, key) -> row."""
    series = series or Series(None)
    flags: dict[tuple[str, str, str], dict] = {}
    words: set[str] = set()
    in_book: set[str] = set()
    late_common: set[str] = set()
    plain: set[str] = set()
    phrases_seen: set[str] = set()
    phrases_found: set[str] = set()
    lines = 0

    def flag(path, kind, key, chapter, lineno, limit):
        row = flags.get((path, kind, key))
        if row is None:
            flags[(path, kind, key)] = {"path": path, "kind": kind, "key": key, "chapter": chapter,
                                        "line": lineno, "limit": limit, "n": 1}
        else:
            row["n"] += 1

    def known_by(word: str, limit: int) -> bool:
        f = book.first.get(word)
        return f is not None and f <= limit

    for f, limit in files:
        path = f.as_posix()
        text = f.read_text(encoding="utf-8", errors="replace")
        for lineno, raw in enumerate(text.splitlines(), 1):
            line = series.strip(norm(raw))
            lines += 1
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
                    flag(path, "name", c, fc, lineno, limit)
                if CAPWORD.match(w) and len(w) >= MIN_LEN and wl in book.lower and inside_prose(line, m.start()):
                    fm = book.cap_first.get(wl)
                    if fm is not None and fm > limit:
                        # Met with a capital often enough already, or "the Pounds" after "Baronet Pound".
                        if book.capitalised_by(wl, limit) >= SEEN or any(book.name_like_by(v, limit) for v in variants(wl)):
                            plain.add(wl)
                        else:
                            flag(path, "capitalised word", w, fm, lineno, limit)
            for phrase, caps, start in phrases_in(line):
                parts = [x.lower() for c in caps for x in LETTERS.findall(c)]
                if any(p not in book.first for p in parts):
                    continue
                # An ordinary word opening a sentence is capitalised by position, not as part of a name.
                if sentence_initial(line, start) and caps[0].lower() in book.lower:
                    continue
                phrases_seen.add(phrase)
                fc = book.phrase_first(phrase)
                if fc is None:
                    continue
                phrases_found.add(phrase)
                if fc > limit and not any(p in named for p in parts):
                    flag(path, "phrase", phrase, fc, lineno, limit)

    stats = {"files": len(files), "lines": lines, "words": len(words), "in_book": len(in_book),
             "late_common": len(late_common), "plain": len(plain), "phrases": len(phrases_seen),
             "phrases_found": len(phrases_found)}
    return flags, stats


def load_allow(path: Path | None) -> list[dict]:
    if path is None:
        return []
    rows = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        raise AuditError(f"{path}: expected a list of reviewed rows")
    for r in rows:
        if r.get("kind") not in KINDS or not r.get("key") or not r.get("reason"):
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


def report(book: Book, flags: dict, stats: dict, skipped: int, limit_label: str,
           allow: list[dict]) -> tuple[list[str], int]:
    """The printed lines and how many rows fail the run. A key past the ceiling is never printed."""
    out = []
    failing = 0
    reviewed = 0
    withheld = 0
    by_kind: Counter = Counter()
    for r in sorted(flags.values(), key=lambda r: (r["path"], r["line"], r["kind"], r["key"])):
        if allowed(r, allow):
            reviewed += 1
            continue
        failing += 1
        by_kind[r["kind"]] += 1
        times = f" x{r['n']}" if r["n"] > 1 else ""
        if r["chapter"] > book.ceiling:
            withheld += 1
            out.append(f"FLAG  {r['path']}:{r['line']}  {r['kind']}  [withheld: past the reader's ceiling]{times}")
        else:
            out.append(f"FLAG  {r['path']}:{r['line']}  {r['kind']}  \"{r['key']}\"  first in the book at chapter "
                       f"{r['chapter']}, file's limit {r['limit']}{times}")
    out.append(f"spoiler audit: {stats['files']} file(s), {stats['lines']} line(s); {stats['words']} distinct "
               f"word(s), {stats['in_book']} of them in the book; {stats['phrases']} capitalised phrase(s) made of "
               f"the book's words, {stats['phrases_found']} of them in the book")
    out.append(f"limit: {limit_label}; reader's ceiling: chapter {book.ceiling}; book text: chapters "
               f"{book.chapters[0]} to {book.chapters[-1]}"
               + (f"; {skipped} file(s) passed over (not chapter files)" if skipped else ""))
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
    ap.add_argument("--series", type=Path, help="public series folder; its title, author and id are exempt")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--through", type=int, help="the chapter every given file may know up to")
    g.add_argument("--per-chapter", action="store_true", help="take each limit from the file name cNNNN.json")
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
        files, skipped = collect(a.paths, a.per_chapter, a.through)
        flags, stats = scan(book, files, Series(a.series))
        label = "each file's own chapter" if a.per_chapter else f"chapter {a.through}"
        lines, failing = report(book, flags, stats, skipped, label, load_allow(allow_file))
        print("\n".join(lines))
        return 1 if failing else 0
    except AuditError as e:
        print(f"spoiler audit: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
