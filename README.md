# Chapterwise

A spoiler-free wiki that only knows what you've read. Tell it the last chapter you finished, and it shows
the characters, places and facts you've met by then, plus a "previously on" refresher. Characters you
haven't met don't exist yet, and nothing after your chapter is even downloaded.

First series: *Lord of the Mysteries* by Cuttlefish That Loves Diving.

## How it stays spoiler-free

1. **Facts live in the chapter that reveals them.** `data/<series>/chapters/c0250.json` holds what chapter
   250 puts on the page: new entities, facts about them, a short summary. A fact has no chapter field of its
   own, so it can't claim an earlier reveal than the file it sits in.
2. **Everything that can leak is gated, not just article text.** An entity exists from the chapter that
   introduces it. Aliases, identity reveals (`same_as`), corrections of earlier misdirection (`corrects`) and
   changing state (`slot`: status, location, sequence, role, affiliation) each take effect at their own
   chapter. Links, search and "last seen" only see what's visible at your chapter.
3. **Your browser never receives later chapters.** The build writes aligned blocks of 100, 10 and 1
   chapters. `planFetch()` in `site/gate.js` picks blocks that all end at or before your chapter (at most 34
   files for 1,183 chapters), so later facts aren't in the network tab or the page source.
4. **Facts come with evidence.** Each extracted fact carries a verbatim quote from its own chapter. The
   checker finds every quote in that chapter's text or fails. This proves the fact's basis is on the page by
   then, which is what keeps an extractor's outside knowledge of the story out. It does not prove the
   paraphrase is faithful. Quotes stay in the private extract files and never enter this repository.

## Checks

```
python -m unittest discover -s tests                 # validator, evidence and copy checks, builder, epub reader
python -m chapterwise check --series data/lotm       # schema, references, reveal order, coverage
python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data
node --test tests/gate.test.mjs tests/leak.test.mjs  # client gate + leak test on the built files
```

`tests/leak.test.mjs` loads the built data with the browser's own planner at **every** chapter and fails on
any later chapter or any missing one. Two sabotaged runs (a planner that reads one chapter ahead, and a later
chapter planted in a fetched file) must be caught, so a passing run means the check can fail.

With the private sources available, `check --sources <dir>` also verifies every evidence quote, rejects any
fact or summary that copies 10 or more consecutive words from the book, and confirms each published file
equals its extract minus evidence.

Text in the repository and on the site follows [WRITING.md](WRITING.md); `python -I tools/prose_lint.py <paths>`
flags the common signs of machine-written prose, and CI runs it on the project's own text.

## Run it locally

```
python -m chapterwise build --series data/lotm --out site/data
python -m http.server -d site 8000
```

Then open http://localhost:8000. Your chapter is kept in the browser's local storage. That serves the
plain home page (the library) and the plain book wiki, which need no tooling.

## Design directions

The plain pages are the baseline. The designs live in `site/directions/`: alternative home pages, and
themes for one book each, built with Vite and three.js on the same gated data core. `npm install`, then
`npm run dev` to browse them and `npm run capture` to screenshot every one at every review state while
recording its network requests: a page that asks for data past the reader's chapter fails the run.
The design process notes (briefs, verdicts and concept slates) are kept out of this repository.

## Adding chapters

The wiki fills in gradually, a few batches at a time, over many sessions. Chapters without facts yet are
marked as such on the site, so coverage can have gaps. [pipeline/RUNBOOK.md](pipeline/RUNBOOK.md) is the full
procedure; in short:

1. `python -m chapterwise ingest --epub <book.epub> --out <sources>/text` splits an epub into chapter texts.
   The book's text never enters this repository: keep it in a private folder such as
   `C:\Code\chapterwise-sources\lotm`, with `text/` and `extract/` inside. An optional `reader.json` there
   (`{"ceiling": N}`) stops extraction past the chapter the reader has finished.
2. `python -m chapterwise status --series data/lotm --sources <sources>` shows coverage, gaps, work in progress
   and the ledger. `python -m chapterwise next ...` prints the next batches, lowest chapters first, each with a
   ready worker brief ([pipeline/WORKER_BRIEF.md](pipeline/WORKER_BRIEF.md), which points at
   [pipeline/EXTRACTION.md](pipeline/EXTRACTION.md)).
3. `python -m chapterwise check-extract ...` until clean.
4. Reconcile: `dedupe --by-name` merges identical names; `dupes` lists the rest to decide by hand, and
   `merge-entity A B` folds one into the other, keeping whichever was introduced first.
5. `python -m chapterwise publish ...` writes the public chapter files (evidence removed) and records the batch
   in `data/<series>/ledger.jsonl`.

## Content

The code is MIT licensed. The files under `data/` are fan-written summaries and facts, in our own words,
about copyrighted novels. No rights in those works are claimed, and no text from them is stored here.
