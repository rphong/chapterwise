"""Flag common signs of machine-written prose (see WRITING.md) in the project's text. prose-lint: skip-file

Usage:
  python -I tools/prose_lint.py <file or folder> [...]   # exit 1 if anything is flagged
  python -I tools/prose_lint.py --self-test              # planted examples must all be flagged, clean text must not

A flag is a sign, not proof. The fix is a specific sentence, not a synonym.
"""
import re
import sys
from pathlib import Path

WORDS = [
    "delve", "delves", "delving", "tapestry", "testament", "pivotal", "crucial", "underscore", "underscores",
    "showcase", "showcases", "showcasing", "vibrant", "enduring", "intricate", "garner", "garners", "foster",
    "fosters", "fostering", "meticulous", "meticulously", "interplay", "robust", "leverage", "leverages",
    "leveraging", "multifaceted", "seamless", "seamlessly", "elevate", "elevates", "nuanced", "realm", "embark",
    "unlock", "unlocks",
]
RULES = [
    ("word", re.compile(r"\b(" + "|".join(WORDS) + r")\b", re.I)),
    ("copula", re.compile(r"\b(serves|stands) as (a|an|the)\b", re.I)),
    ("not-x-but-y", re.compile(r"\bnot (just|only|merely) [^.;:!?]{1,60}?,? but\b", re.I)),
    ("its-not-x", re.compile(r"\b(it's|it is|this is|that's) not [^.;:!?]{1,40}?[,;] (it's|it is|this is|but)\b", re.I)),
    ("filler", re.compile(r"\b(it's|it is) (worth noting|important to note|crucial to note)\b", re.I)),
    ("filler", re.compile(r"\bin order to\b", re.I)),
    ("stock", re.compile(r"\b(in conclusion|in today's [a-z-]+ world|let's (take a look|dive in|explore)|i hope this helps)\b", re.I)),
    ("puffery", re.compile(r"\b(a testament to|marks? a (pivotal|turning) (point|moment)|evolving landscape|indelible mark|deeply rooted)\b", re.I)),
    ("opener", re.compile(r"^\s*(additionally|moreover|furthermore),", re.I)),
    ("trailing-ing", re.compile(r",\s+(highlighting|underscoring|showcasing|emphasizing|emphasising|reflecting|demonstrating) (its|the|their|his|her)\b", re.I)),
    ("em-dash", re.compile("—")),
    ("emoji", re.compile("[\U0001F300-\U0001FAFF✅❌⚠✨\U0001F680]")),
]
TEXT = {".md", ".html", ".js", ".mjs", ".css", ".py", ".json", ".yml", ".txt"}
SKIP_DIRS = {"node_modules", ".git", "dist", "shots", "strips", "history", "stability", "frames", "data", "fixtures"}

PLANTED = [
    "Let's delve into the rich tapestry of the fog.",
    "The chart serves as a map of memory.",
    "It is not just a wiki, but a companion.",
    "It's worth noting that names glow.",
    "In conclusion, the fog works.",
    "Additionally, the rings mark depth.",
    "The rings are drawn in ink, highlighting their importance.",
    "Depth — the time since a mention.",
    "A seamless, robust experience.",
    "Done ✅",
]
CLEAN = [
    "Each light is someone you have met; the deeper it sits, the longer since the book mentioned them.",
    "Search finds 2,069 of 2,069 names.",
    "The rings are drawn every 50 chapters.",
]


ALLOW = "prose-lint: allow"  # put on a line that needs a flagged character or word literally (a code table, a place type)
SKIP_FILE = "prose-lint: skip-file"  # in the first five lines of a file that lists the signs as examples


def flags(text):
    out = []
    for n, line in enumerate(text.splitlines(), 1):
        if ALLOW in line:
            continue
        for rule, rx in RULES:
            for m in rx.finditer(line):
                out.append((n, rule, m.group(0)))
    return out


def files(paths):
    for p in map(Path, paths):
        if p.is_dir():
            for f in sorted(p.rglob("*")):
                if f.is_file() and f.suffix.lower() in TEXT and not (set(f.parts) & SKIP_DIRS):
                    yield f
        elif p.is_file():
            yield p


def self_test():
    missed = [s for s in PLANTED if not flags(s)]
    false = [s for s in CLEAN if flags(s)]
    if flags(PLANTED[0] + "  # " + ALLOW):
        false.append("the allow marker did not silence its line")
    for s in missed:
        print("MISSED:", s)
    for s in false:
        print("FALSE FLAG:", s, flags(s))
    print(f"self-test: {len(PLANTED) - len(missed)} of {len(PLANTED)} planted flagged; "
          f"{len(CLEAN) - len(false)} of {len(CLEAN)} clean lines left alone")
    return 1 if missed or false else 0


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    if argv == ["--self-test"]:
        return self_test()
    if not argv:
        print(__doc__)
        return 2
    total = nfiles = 0
    for f in files(argv):
        try:
            text = f.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        if SKIP_FILE in "\n".join(text.splitlines()[:5]):
            continue  # a file that lists the signs themselves (WRITING.md, this file)
        hits = flags(text)
        nfiles += 1
        for n, rule, s in hits:
            print(f"{f.as_posix()}:{n}: {rule}: {s}")
        total += len(hits)
    print(f"prose_lint: {total} flag(s) in {nfiles} file(s)")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
