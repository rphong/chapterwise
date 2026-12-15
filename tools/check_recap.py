#!/usr/bin/env python3
"""Check one recap span against its private sources and published facts.

A span holds a note per chapter, the ten-chapter recaps inside it, and each
fifty-chapter rollup that starts inside it and ends by the reader's ceiling.
Chapters past the ceiling are never opened, whatever the input JSON says.
The name check covers published names and aliases through the ceiling.
It cannot decide whether a paraphrase or an implied identity is accurate.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

CEILING = 492  # the reader's ceiling
LAYERS = {
    "notes": (1, 40, 90),
    "blocks": (10, 120, 200),
    "rollups": (50, 250, 400),
}
QUOTES = str.maketrans("‘’“”", "''\"\"")


class Invalid(Exception):
    """A diagnostic safe to print without disclosing the input."""


def require(ok, message):
    if not ok:
        raise Invalid(message)


def nonempty(value):
    return isinstance(value, str) and bool(value.strip())


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def normalize(text):
    # Verbatim evidence retains case, punctuation and spelling.
    return " ".join(text.translate(QUOTES).split())


def word_count(text):
    return sum(bool(re.search(r"\w", token)) for token in text.split())


def sentence_count(text):
    prose = re.sub(r"\b(?:Mr|Mrs|Ms|Dr|St|Prof)\.(?=\s+\S)", "", normalize(text))
    return len(re.findall(r"""[.!?]+["')]*(?=\s|$)""", prose))


def runs(text):
    words = re.findall(r"[^\W_]+(?:'[^\W_]+)*", normalize(text).casefold())
    return {tuple(words[i:i + 10]) for i in range(len(words) - 9)}


def windows(first, last):
    """Notes and ten-chapter recaps fit inside the span; a rollup may run past it, up to the ceiling."""
    out = {}
    for layer, (width, _, _) in LAYERS.items():
        end = CEILING if layer == "rollups" else last
        out[layer] = [(lo, lo + width - 1) for lo in range(first, last + 1, width) if lo + width - 1 <= end]
    return out


def layout(doc):
    require(isinstance(doc, dict) and doc.keys() == {"series", "from", "to", *LAYERS},
            "invalid top-level fields")
    require(doc["series"] == "lotm" and type(doc["from"]) is type(doc["to"]) is int
            and 1 <= doc["from"] <= doc["to"] <= CEILING, "invalid series or chapter span")
    return windows(doc["from"], doc["to"])


def pieces(doc):
    """Require every complete window, in order, with no holes or extras."""
    for layer, spans in layout(doc).items():
        rows = doc[layer]
        require(isinstance(rows, list) and len(rows) == len(spans), f"expected {len(spans)} {layer}")
        for (lo, hi), row in zip(spans, rows):
            label = f"{layer} {lo}-{hi}"
            span = {"chapter": lo} if layer == "notes" else {"from": lo, "to": hi}
            keys = {"text", "basis", *span}
            if layer == "notes":
                keys.add("evidence")
            require(isinstance(row, dict) and row.keys() == keys, f"{label} invalid fields")
            require(all(type(row[k]) is int and row[k] == n for k, n in span.items()), f"{label} wrong span")
            require(nonempty(row["text"]), f"{label} missing text")
            ids = row["basis"]
            require(isinstance(ids, list) and ids and all(map(nonempty, ids)), f"{label} invalid basis")
            if layer == "notes":
                quotes = row["evidence"]
                require(isinstance(quotes, list) and 1 <= len(quotes) <= 3, f"{label} expected 1-3 quotes")
                for q in quotes:
                    require(isinstance(q, dict) and q.keys() == {"quote"} and nonempty(q["quote"]),
                            f"{label} invalid quote")
            yield layer, lo, hi, row


@dataclass
class Index:
    facts: dict[str, int]
    entities: dict[str, int]
    names: dict[str, int]
    pattern: re.Pattern
    text: dict[int, str]
    grams: dict[int, set]


def load_index(sources, series, first, last):
    """Facts and names through the ceiling; book text only for chapters first..last."""
    require(read(series / "series.json")["id"] == "lotm", "unexpected series")
    require(1 <= first <= last <= CEILING, "text span outside the ceiling")
    facts, text, docs = {}, {}, []
    for ch in range(1, CEILING + 1):
        doc = read(series / "chapters" / f"c{ch:04d}.json")
        require(type(doc["chapter"]) is int and doc["chapter"] == ch, f"wrong source chapter {ch}")
        docs.append(doc)
        for fact in doc["facts"]:
            fid = fact["id"]
            require(nonempty(fid) and fid not in facts, f"missing or duplicate fact ID in {ch}")
            facts[fid] = ch
        if first <= ch <= last:
            body = normalize((sources / "text" / f"c{ch:04d}.txt").read_text(encoding="utf-8"))
            require(body and doc["facts"], f"empty source in {ch}")
            text[ch] = body
    names, seen, pattern = name_index(docs)
    return Index(facts, names, seen, pattern, text, {ch: runs(s) for ch, s in text.items()})


def name_index(docs):
    """Every published name and alias with the chapter it first becomes visible, and one pattern that finds
    them in text. Shared with the lore check (chapterwise/lore.py). Returns (entity names, first chapter by
    casefolded name, pattern)."""
    names, aliases = {}, {}
    lowercase = set()
    for doc in docs:
        ch = doc["chapter"]
        for entity in doc["entities"]:
            require(nonempty(entity["name"]), f"missing entity name in {ch}")
            names.setdefault(normalize(entity["name"]), ch)
        for fact in doc["facts"]:
            if "alias" in fact:
                require(nonempty(fact["alias"]), f"missing alias in {ch}")
                aliases.setdefault(normalize(fact["alias"]), ch)
            plain = re.sub(r"\[\[.*?\]\]", "", fact["text"])
            lowercase.update(re.findall(r"\b[a-z]+\b", plain))

    # A later alias can already be visible in an earlier display name.
    visible = names.copy()
    for alias, ch in aliases.items():
        pattern = re.compile(r"(?<!\w)" + re.escape(alias) + r"(?!\w)", re.I)
        visible[alias] = min([ch] + [n for name, n in names.items() if n < ch and pattern.search(name)])

    # Match the longest visible name at each position. A known item's full
    # name can contain a shorter title introduced as its own entity later.
    first = {}
    options = []
    for name, ch in visible.items():
        key = name.casefold()
        if key not in first or ch < first[key]:
            first[key] = ch
    for name in sorted(visible, key=len, reverse=True):
        # Common nouns only count as names when capitalised.
        escaped = re.escape(name)
        if name.removeprefix("The ").lower() in lowercase:
            options.append(escaped)
        else:
            options.append(f"(?i:{escaped})")
    pattern = re.compile(r"(?<!\w)(?:" + "|".join(options) + r")(?!\w)")
    return names, first, pattern


def late_names(text, seen, pattern, limit):
    """(name as written, chapter) for each name in text that the data first shows after chapter limit."""
    out = []
    for match in pattern.finditer(normalize(text)):
        first = seen[match[0].casefold()]
        if first > limit:
            out.append((match[0], first))
    return out


# Titles and ranks that open many names ("Mr. Azik", "Rear Admiral Ailment") and are no one's own name.
TITLES = {"mr", "mrs", "ms", "dr", "st", "mt", "jr", "sr", "prof", "rev", "fr", "sgt", "capt", "col", "gen", "lt",
          "sir", "madam", "madame", "miss", "mister", "lady", "lord", "dame", "saint", "count", "countess", "duke",
          "duchess", "earl", "baron", "baroness", "viscount", "viscountess", "marquis", "prince", "princess",
          "king", "queen", "emperor", "empress", "pope", "bishop", "archbishop", "cardinal", "father", "mother",
          "sister", "brother", "master", "doctor", "professor", "captain", "colonel", "general", "major",
          "lieutenant", "sergeant", "admiral", "rear", "vice"}
LETTERS = re.compile(r"[^\W\d_]+")
ROMAN = re.compile(r"[IVXLCDM]+")


def part_index(docs, seen):
    """The distinctive parts of character names, for a check that a first name or surname used alone ("Dunn"
    for "Dunn Smith") is not used before the data shows it. Used by the lore check (chapterwise/lore.py).

    A part is a word of a character's display name or alias that is capitalised, has three or more letters, is
    not a title or rank (TITLES) or a Roman numeral, is not itself a whole name or alias (late_names covers
    those), and never appears in lowercase in the published facts or chapter summaries (the test for an
    ordinary English word). It is gated from the first chapter whose names, aliases, fact texts or summaries
    show the word capitalised, so a part that another entity's name, or the facts, show earlier is allowed from
    that earlier chapter. An ordinary word that the facts only ever capitalise ("Apostle") counts as a part.
    Returns ({part: (chapter, whole name)}, pattern)."""
    def labels(text):
        # A link shows its label; a bare [[id]] shows the entity's name, which the names below already hold.
        return re.sub(r"\[\[[^\]|]*(?:\|([^\]]*))?\]\]", lambda m: m.group(1) or " ", text)

    lowercase, shows, wholes = set(), {}, []  # wholes: (chapter, entity id, name or alias)
    for doc in docs:
        ch = doc["chapter"]
        here = [(ch, e["id"], normalize(e["name"])) for e in doc["entities"]]
        here += [(ch, f["about"], normalize(f["alias"])) for f in doc["facts"] if "alias" in f]
        wholes += here
        prose = [normalize(labels(doc["summary"]))] + [normalize(labels(f["text"])) for f in doc["facts"]]
        for text in prose:
            lowercase.update(re.findall(r"(?<![^\W\d_])[a-z]+(?![^\W\d_])", text))
        for text in prose + [w[2] for w in here]:
            for word in LETTERS.findall(text):
                if word[0].isupper():
                    shows.setdefault(word, ch)
    characters = {e["id"] for doc in docs for e in doc["entities"] if e["type"] == "character"}
    parts = {}
    for ch, about, whole in sorted(wholes, key=lambda w: w[0]):
        if about not in characters:
            continue
        for word in LETTERS.findall(whole):
            if (word[0].isupper() and len(word) >= 3 and word.lower() not in TITLES and not ROMAN.fullmatch(word)
                    and word.lower() not in lowercase and word.casefold() not in seen):
                parts.setdefault(word, (shows[word], whole))
    pattern = re.compile(r"(?<!\w)(?:" + "|".join(map(re.escape, sorted(parts, key=len, reverse=True)))
                         + r")(?!\w)") if parts else None
    return parts, pattern


def late_parts(text, parts, part_pattern, name_pattern, limit):
    """(part as written, whole name, chapter) for each part of a character's name that text uses outside a whole
    name and that the data first shows after chapter limit."""
    if part_pattern is None:
        return []
    text = normalize(text)
    whole = [m.span() for m in name_pattern.finditer(text)]
    out = []
    for match in part_pattern.finditer(text):
        if any(a < match.end() and match.start() < b for a, b in whole):
            continue
        first, name = parts[match[0]]
        if first > limit:
            out.append((match[0], name, first))
    return out


def check(doc, index):
    issues = []
    for layer, lo, hi, row in pieces(doc):
        def flag(kind, reason):
            issues.append((layer, lo, kind, reason))

        text = row["text"]
        _, low, high = LAYERS[layer]
        words = word_count(text)
        if not low <= words <= high:
            flag("length", f"{words} words outside {low}-{high}")
        if layer == "blocks" and re.search(r"\n\s*\n", text):
            flag("paragraph", "multiple paragraphs")
        if layer == "notes":
            sentences = sentence_count(text)
            if not 2 <= sentences <= 4:
                flag("sentences", f"{sentences} sentences outside 2-4")
            for i, item in enumerate(row["evidence"], 1):
                quote = normalize(item["quote"])
                if not 1 <= word_count(quote) <= 25:
                    flag("quote", f"quote {i} outside 1-25 words")
                elif quote not in index.text[lo]:
                    flag("quote", f"quote {i} absent from chapter")
        for i, fid in enumerate(row["basis"], 1):
            if fid not in index.facts:
                flag("basis", f"unknown basis ID {i}")
            elif not lo <= index.facts[fid] <= hi:
                flag("basis", f"basis ID {i} from chapter {index.facts[fid]} outside {lo}-{hi}")
        grams = runs(text)
        for ch in range(lo, hi + 1):
            if not grams.isdisjoint(index.grams[ch]):
                flag("copy", f"10 or more consecutive words from chapter {ch}")
                break
        for _, first in late_names(text, index.names, index.pattern, hi):
            flag("name", f"name introduced in chapter {first}")
    return issues


def plant(doc, index):
    """Corrupt separate notes in memory so each failed check can be identified."""
    a, b, c = doc["notes"][:3]
    quote = "A deliberately absent verification sample."
    require(quote not in index.text[a["chapter"]], "quote control collision")
    a["evidence"][0]["quote"] = quote
    b["basis"].append(next(fid for fid, ch in index.facts.items() if ch > b["chapter"]))
    entity = next(name for name, ch in index.entities.items() if ch > c["chapter"] and name.isalpha())
    # Preserve punctuation and abbreviations so the sentence count stays put.
    c["text"] = re.sub(r"\b\w+\b(?!\.)", entity, c["text"], count=1)
    return {("notes", a["chapter"], "quote"), ("notes", b["chapter"], "basis"),
            ("notes", c["chapter"], "name")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recap", type=Path)
    parser.add_argument("--sources", type=Path, required=True)
    parser.add_argument("--series", type=Path, required=True)
    parser.add_argument("--broken", action="store_true", help="plant three errors in memory")
    args = parser.parse_args()
    try:
        doc = read(args.recap)
        last = max(hi for spans in layout(doc).values() for _, hi in spans)
        index = load_index(args.sources, args.series, doc["from"], last)
        issues = check(doc, index)
        extra = ""
        if args.broken:
            require(not issues, "controls need a clean recap")
            expected = plant(doc, index)
            issues = check(doc, index)
            caught = {(layer, lo, kind) for layer, lo, kind, _ in issues}
            extra = f", {len(caught & expected)}/{len(expected)} controls caught"
        for layer, lo, kind, reason in issues:
            print(f"{layer} {lo} {kind}: {reason}")
        counts = Counter(kind for _, _, kind, _ in issues)
        quotes = sum(len(row["evidence"]) for row in doc["notes"])
        basis = sum(len(row["basis"]) for layer in LAYERS for row in doc[layer])
        layers = []
        for key in LAYERS:
            n = len(doc[key])
            total = sum(word_count(p["text"]) for p in doc[key])
            layers.append(f"{n} {key if n != 1 else key[:-1]} ({total} words)")
        print(f"check_recap: {', '.join(layers)}, {quotes - counts['quote']}/{quotes} quotes, "
              f"{basis - counts['basis']}/{basis} basis IDs, {counts['copy']} copied pieces, "
              f"{counts['name']} late names, {len(issues)} errors{extra}")
        if args.broken and (caught != expected or len(issues) != len(expected)):
            return 2
        return int(bool(issues))
    except Invalid as exc:
        print(f"check_recap: {exc}", file=sys.stderr)
    except (OSError, ValueError, KeyError, TypeError, StopIteration) as exc:
        print(f"check_recap: invalid or missing input ({type(exc).__name__})", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
