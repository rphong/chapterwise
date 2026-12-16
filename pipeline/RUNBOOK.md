# Adding chapters across sessions

Start every session at step 1. The files below hold everything you need to resume. Work a few
batches at a time, lowest chapters first. Finish and reconcile each range before jumping ahead.

## Files

| Contents | Path | Public? |
| --- | --- | --- |
| Published facts per chapter | `data/<series>/chapters/cNNNN.json` | yes |
| Ledger of every publish and merge, with measured counts | `data/<series>/ledger.jsonl` | yes |
| Book text per chapter | `<sources>/text/cNNNN.txt` | no |
| Master extracts with facts and evidence quotes | `<sources>/extract/cNNNN.json` | no |
| Last chapter the reader finished | `<sources>/reader.json` | no |

For *Lord of the Mysteries* on this machine, `<sources>` is `C:\Code\chapterwise-sources\lotm`.

## Reader ceiling

`reader.json` sets the **reader ceiling** with `{"ceiling": N}`. `next` never plans past N.
The spoiler audit needs it as well, so `check --sources`, `publish`, `publish-recap` and
`merge-entity` stop without it.
Never show the reader anything from later chapters, even a title. This applies to messages and
visible command output. When the reader finishes more chapters, raise N in that file only.

## One session

1. Check for unfinished work with `python -m chapterwise status --series data/lotm --sources <sources>`.
   It lists coverage, gaps through the ceiling, unpublished extracts, possible duplicates, recent ledger
   entries and the next batches. If "extracted, not yet published" lists any chapters, check them
   in step 3 before starting new ones.
2. Plan batches with `python -m chapterwise next --series data/lotm --sources <sources> --batches 3`.
   It prints one brief per batch from `pipeline/WORKER_BRIEF.md`. Starting with the lowest chapters
   lets later batches reuse ids. Assign each brief to one worker (a subagent) or do it yourself.
   On 2026-12-09 one Opus worker used about 14 minutes and 220k tokens for one 10-chapter batch.
3. Check each batch with `python -m chapterwise check-extract --series data/lotm --sources <sources> --chapters A-B`.
   Require 0 errors. Both numbers in `evidence found verbatim n/n` must equal the fact count.
4. Reconcile duplicates from parallel workers.
   - `python -m chapterwise dedupe --sources <sources> --series data/lotm --by-name` safely drops
     repeated ids and merges identical normalised names within each type. A merge the spoiler audit
     refuses is listed and left undone, and the command then exits 1.
   - `python -m chapterwise dupes --series data/lotm --sources <sources>` lists the remaining pairs.
     Decide each by hand.
     - Merge duplicate entries (Xio / Xio Derecha, Intis / Intis Republic) with
       `python -m chapterwise merge-entity --sources <sources> --series data/lotm A B --note "why"`.
       Keep the earlier id and name. Links expose ids, so a later name must never appear early.
       A fuller name belongs in an alias fact with evidence from the chapter that gives it.
       The merge rewrites extracts and synopsis pieces together. It runs the spoiler audit (step 7) on every
       file it changes first, and writes none of them if one is flagged.
     - Never merge a disguise or codename with a real identity. Add `"same_as": "<other id>"` to
       the fact that reveals the connection. Chapter 264 links the Tarot codenames.
     - For distinct entities (The Sun the codename, the Eternal Blazing Sun the god), record the
       pair and reason in `data/lotm/distinct.json` to skip it in future reviews.
     - If a description gives way to a name (the gray-eyed inspector, then Dunn Smith), merge the
       entries. Set `"slot": "name"` on the resulting alias fact to rename the page from that chapter on.
5. Publish all extracts with `python -m chapterwise publish --series data/lotm --sources <sources> --note "who, how"`.
   Omit `--chapters` so the batch includes older chapters changed by merges.
   `publish` refuses an invalid series, and a batch with any chapter file the spoiler audit flags (step 7).
   It writes nothing when it refuses, and logs each successful batch in the ledger.
   `publish-recap` refuses the same way.
6. Write synopsis pieces for each new 10-chapter window as in [SYNOPSIS.md](SYNOPSIS.md).
   `python -m chapterwise synopsis-todo --series data/lotm --window A-B` lists the work.
   Use only published facts. You don't need the book.
7. Verify the result.
   ```
   python -m chapterwise check --series data/lotm --sources <sources>
   python -m unittest discover -s tests
   python -m chapterwise build --series data/lotm tests/fixtures/mini --out site/data
   node --test tests/gate.test.mjs tests/leak.test.mjs tests/requests.test.mjs tests/previously-range.test.mjs tests/previously-story.test.mjs tests/lore.test.mjs
   python tools/spoiler_audit.py --sources <sources> --series data/lotm --per-chapter data/lotm
   python tools/spoiler_audit.py --sources <sources> --series data/lotm --through <highest published chapter> site design tools pipeline chapterwise tests README.md
   ```

   The spoiler audit checks first appearances against the book. `check --sources` runs it, and so do
   `publish`, `publish-recap` and `merge-entity` on the files they are about to write.
   - It reads each chapter, synopsis and recap file at its own chapter, and each lore block at its
     `from`. Even one chapter early is a leak. Chapter 54 once named a man the book first names in
     chapter 55.
   - It reads what a reader sees. A link shows its label, or the entity's name at that chapter, so a
     rename by a `"slot": "name"` fact counts from its own chapter. A link's target id, a lore block's
     id, its section key and its basis are not read.
   - A capitalised title that opens a sentence ("Deacon" before a name) is read with the name when
     the book sets the same words after a lower-case word. "The", "When" or "After" before a name is not.
   - `--per-chapter` runs the same audit by hand. The `--through` audit checks the rest of the
     repository through the highest published chapter, as written.

   Fix each flag by rewording. Only add a row to `<sources>/audit-allow.json` if the book confirms a
   coincidence. There is no flag to skip the audit. Keep that file private because it may contain
   later words. Past the reader's ceiling, the audit gives only the file, line and rule for the word.
   Never paste such a word anywhere.
   `--through N --control` plants one example of each kind. Every expectation must hold.
8. Commit and push. Stage only `data/`, code and docs. CI rejects book text and evidence quotes.
   If this machine's pre-commit hook refuses the commit, follow its message. It queues the staged
   tree for a scheduled job to commit and push later.

## Layers

Build each layer only from the one below. Anything written as of chapter N belongs in chapter N's file.
Use only chapters <= N.

1. Facts (now) record each chapter's claims with evidence.
2. Reconciliation (now) keeps one id per entity. Use `same_as` for identity reveals and `corrects`
   for misdirection.
3. Review (next) compares a sample of published chapters with the book for accuracy and leaks from
   outside knowledge. Log each review with
   `python -m chapterwise log --series data/lotm --kind review --chapters A-B --note ...`.
4. Synopses (now) tell each entity's story so far. Write each 10-chapter piece once and file it
   under the last chapter in the window. Combine finished stretches into rollups (see SYNOPSIS.md).
5. Arcs (later) recap each arc or volume from its chapter summaries.
