# Runbook: filling the wiki across sessions

The wiki is built bottom-up, a few batches per session, by sessions that remember nothing of each other.
Everything a session needs is in files. Start every session with step 1.

## Where things live

| What | Where | Public? |
| --- | --- | --- |
| Published facts, one file per chapter | `data/<series>/chapters/cNNNN.json` | yes |
| Ledger: every publish and merge, with measured counts | `data/<series>/ledger.jsonl` | yes |
| Book text, one file per chapter | `<sources>/text/cNNNN.txt` | **no** |
| Extracts: facts plus evidence quotes (the master copy) | `<sources>/extract/cNNNN.json` | **no** |
| Reader ceiling: last chapter the reader has finished | `<sources>/reader.json` | **no** |

For *Lord of the Mysteries* on Richard's machine, `<sources>` is `C:\Code\chapterwise-sources\lotm`.

## The reader ceiling

`reader.json` holds `{"ceiling": N}`. `next` never plans past it, and an operator **never shows the reader
anything from a chapter after N**: not in messages, not in command output they can see, not chapter titles.
When the reader moves on, raise the ceiling in that file. Nothing else changes.

## One session

1. **See where things stand.**
   `python -m chapterwise status --series data/lotm --sources <sources>`
   This shows coverage, gaps up to the ceiling, extracts not yet published, duplicate candidates, the ledger
   tail and the next batches. If "extracted, not yet published" is not empty, a previous session stopped
   mid-batch: check those extracts (step 3) before starting new ones.
2. **Extract.** `python -m chapterwise next --series data/lotm --sources <sources> --batches 3`
   prints one ready brief per batch (from `pipeline/WORKER_BRIEF.md`). Give each brief to one worker (a
   subagent), or do it yourself. Batches go lowest chapter first, so later batches can reuse earlier ids.
   One 10-chapter batch took one Opus worker about 14 minutes and 220k tokens on 2026-12-09.
3. **Check each batch.** `python -m chapterwise check-extract --series data/lotm --sources <sources> --chapters A-B`
   Every batch must end with 0 errors and "evidence found verbatim n/n" with equal numbers.
4. **Reconcile.** Parallel workers introduce the same entity separately.
   - `python -m chapterwise dedupe --sources <sources> --series data/lotm --by-name` drops repeated ids and
     merges identical names. Both are always safe.
   - `python -m chapterwise dupes --series data/lotm --sources <sources>` lists the rest. Decide each pair:
     - **Same thing, named twice** (Xio / Xio Derecha, Intis / Intis Republic): merge.
       `python -m chapterwise merge-entity --sources <sources> --series data/lotm A B --note "why"`.
       The earlier id and name win, because ids appear in links and a later name must not reach an earlier
       chapter. A fuller later name becomes an alias at its own chapter, with its own evidence.
     - **One identity revealed to be another** (a codename and a real name, a disguise): do **not** merge.
       Add `"same_as": "<other id>"` to the fact in the chapter that states it (ch 264 links the Tarot codenames).
     - **Different things** (The Sun the codename, the Eternal Blazing Sun the god): add the pair, with a
       reason, to `data/lotm/distinct.json` so later sessions are not asked again.
     - **A described character later named** (the gray-eyed inspector, then Dunn Smith): merge, then make the
       merge's alias fact `"slot": "name"` so the page takes the new name from that chapter on.
5. **Publish everything.** `python -m chapterwise publish --series data/lotm --sources <sources> --note "who, how"`
   With no `--chapters`, it publishes every extract, so merges that rewrote older chapters go out too. It
   refuses if the series would be invalid afterwards, and it writes the ledger entry itself.
6. **Write synopsis pieces** for each newly published 10-chapter window, per
   [SYNOPSIS.md](SYNOPSIS.md): `python -m chapterwise synopsis-todo --series data/lotm --window A-B` lists
   what to write. Pieces come from published facts only, so this step can run without the book.
7. **Verify.**
   ```
   python -m chapterwise check --series data/lotm --sources <sources>
   python -m unittest discover -s tests
   python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data
   node --test tests/gate.test.mjs tests/leak.test.mjs
   python tools/spoiler_audit.py --sources <sources> --series data/lotm --per-chapter data/lotm
   python tools/spoiler_audit.py --sources <sources> --series data/lotm --through <highest published chapter> site design tools pipeline chapterwise tests README.md
   ```
   The last two ask the book where each word first appears. The first reads every chapter file and
   story-so-far file as a reader at that chapter: a name the book has not used by then is a leak, even one
   chapter early (chapter 54 once named a man the book names in chapter 55). The second reads everything else
   in the repo. A row is either fixed or, once checked against the book and found to be a coincidence,
   added to `<sources>/audit-allow.json`. That file is private because it may hold words from later in the
   book; rows past the reader's ceiling are printed as a file and line only. Never paste such a word
   anywhere. `--through N --control` plants one of each kind and must report every expectation held.
8. **Commit and push.** Stage only `data/`, code and docs. CI rejects book text and evidence quotes.
   If this machine's pre-commit hook refuses the commit, follow its message: it queues the staged tree and a
   scheduled job commits and pushes it later.

## Layers (bottom-up)

Each layer is built only from the layer below and is gated the same way: something written "as of
chapter N" lives in chapter N's file and uses only what chapters <= N say.

1. **Facts** (now): per chapter, with evidence. Everything else rests on this.
2. **Reconciliation** (now): one id per entity, identity reveals as `same_as`, misdirection as `corrects`.
3. **Review** (next): sample published chapters against their text for faithfulness and outside-knowledge
   leaks. Record each with `python -m chapterwise log --series data/lotm --kind review --chapters A-B --note ...`.
4. **Synopses** (now): per entity, "the story so far", built from pieces written once per 10-chapter window
   and filed at the window's last chapter, with rollups over finished stretches. See SYNOPSIS.md.
5. **Arcs** (later): per arc or volume, a recap written from chapter summaries in that range.

Depth before breadth: finish and reconcile a range before starting far ahead of it.
