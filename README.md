# Chapterwise

Chapterwise is a spoiler-free wiki for long novels. Enter the last chapter you finished.
You get a recap and can look up facts about the characters and places you know so far. Your browser
never downloads later chapters.

The first series is *Lord of the Mysteries* by Cuttlefish That Loves Diving.

## Run locally

```
python -m chapterwise build --series data/lotm --out site/data
python -m http.server -d site 8000
```

Open http://localhost:8000 for Previously On, a chart of the book up to your chapter. `book.html` is
the plain text version of the wiki. Neither page needs other tools. Your browser saves your chapter in
local storage.

## How Chapterwise prevents spoilers

1. `data/<series>/chapters/c0250.json` holds chapter 250's new entities, facts and short summary.
   Facts take their chapter from the file. They have no chapter field of their own to put them earlier.
2. Characters and other entities stay hidden until their first appearance. The wiki adds aliases,
   links identities (`same_as`) and corrects earlier misdirection (`corrects`) as the book reveals each
   change. A `slot` tracks the latest status, location, sequence, role or affiliation at your chapter.
   Search, links and "last seen" stop at the same chapter.
3. The build groups chapters into aligned blocks of 100, 10 and 1. `planFetch()` in `site/core/gate.js`
   (formerly `site/gate.js`) picks only blocks that end by your chapter. Later facts never reach the
   network tab or page source. The test for 1,183 chapters starting at chapter 250 allows at most 34
   files per reader position.
4. To guard against outside knowledge, every extracted fact needs a verbatim quote from its chapter.
   The checker must find the quote there or fail. A match proves the words appeared by then.
   The paraphrase still needs review for accuracy. Quotes stay in private extracts and never enter
   this repository.
5. A lore article, `data/<series>/lore/<entity>.json`, tells an entity's story the way a fan wiki
   does. Each paragraph names the first chapter it may show (`from`) and is published in that
   chapter's block files. A later paragraph can replace earlier ones; an earlier paragraph never says
   when it will change. `chapterwise/lore.py` describes the format and its checks;
   [pipeline/LORE.md](pipeline/LORE.md) is the guide for writers.

## Checks

```
python -m unittest discover -s tests                 # validator, evidence and copy checks, builder, epub reader
python -m chapterwise check --series data/lotm       # schema, references, reveal order, coverage
python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data
node --test tests/gate.test.mjs tests/leak.test.mjs  # client gate + leak test on the built files
```

`tests/leak.test.mjs` runs the browser's planner at every chapter. It fails if the files fetched
include a later chapter or skip a required one. Two tests must catch deliberate leaks. One makes the planner
read a chapter ahead. The other plants a later chapter in a fetched file.

With private sources, `check --sources <dir>` verifies each quote and rejects facts or summaries that
copy 10 or more consecutive words from their chapter, and lore paragraphs that copy as much from any
chapter up to theirs. Each public chapter file must match its extract
with evidence and empty optional fields removed. It also runs the spoiler audit
(`tools/spoiler_audit.py`) over chapters, synopses, the recap and lore, reading each as the site shows it
at that file's chapter, with links filled in. `publish`, `publish-recap` and `merge-entity` run the same
audit on what they are about to write, and write nothing if it flags a word.

[WRITING.md](WRITING.md) covers the site and repository. CI runs `python -I tools/prose_lint.py <paths>`
on the project's own text to flag signs of machine-written prose.

## Pages

`site/index.html` is Previously On; its code is in `site/atlas/`. With no book in the address or in
local storage, it opens the only series in `site/data/index.json`, or lists them if there are several.
`site/book.html` is the plain wiki: the text version, and the baseline for the tests. Both pages fetch
data only through `site/core/`, which keeps later chapters hidden.

Run `npm install`, then `npm run dev` to work on them. `npm run capture` takes screenshots of each page
in every review state and records its requests. A request past the reader's chapter fails the run.
Screenshots and contact sheets go to `review/`, which is not tracked. `node site/atlas/review.mjs`
captures the chart's five key frames. Design briefs, verdicts and concept slates stay outside this
repository.

## Add chapters

Work a few batches per session. The site marks gaps in coverage. See [pipeline/RUNBOOK.md](pipeline/RUNBOOK.md)
for the full procedure.

1. `python -m chapterwise ingest --epub <book.epub> --out <sources>/text` splits an epub by chapter.
   Keep book text outside this repository. Use a private folder such as `C:\Code\chapterwise-sources\lotm`
   with `text/` and `extract/` inside. `reader.json` (`{"ceiling": N}`) holds the last chapter the
   reader finished. Planned batches stop there, and the spoiler audit needs it: `check --sources`,
   `publish`, `publish-recap` and `merge-entity` stop without it. Never extract beyond it.
2. `python -m chapterwise status --series data/lotm --sources <sources>` shows coverage, gaps, work in
   progress and the ledger. `python -m chapterwise next ...` prints batches in chapter order, lowest
   first. Each comes with a [worker brief](pipeline/WORKER_BRIEF.md) that points to the
   [extraction rules](pipeline/EXTRACTION.md).
3. Run `python -m chapterwise check-extract ...` until it passes.
4. `dedupe --by-name` merges entries of the same type with identical normalised names, and lists any
   merge the spoiler audit refuses. Review the remaining pairs from `dupes` by hand. For duplicates,
   `merge-entity A B` keeps the earlier entry. Both need `--series`.
5. `python -m chapterwise publish ...` writes public chapter files without evidence and logs the batch
   in `data/<series>/ledger.jsonl`.

## Content

The code is MIT licensed. The fan-written summaries and facts under `data/` describe copyrighted
novels in our own words. We claim no rights to the novels and store none of their text here.
