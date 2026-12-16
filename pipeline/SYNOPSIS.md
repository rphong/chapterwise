# Writing synopsis pieces

Each entity page tells "The story so far" for that character, place or event. A **piece** covers
one entity over chapters `[from, to]`. Write it once and file it under chapter `to`. Never rewrite it.
A reader sees it only after finishing chapter `to`. Once an entity's lore article has started at the
reader's chapter, the page shows the article in place of the pieces (see `chapterwise/lore.py`).

The page shows the pieces in order, followed by facts they don't cover, usually from the last few
chapters. A **rollup** replaces several shorter pieces on the page with one paragraph. For a given
entity, chapter ranges must nest or stay separate. Partial overlaps are invalid.

## Sources

Use only the published facts you receive. Never draw on the book, memory or later chapters.
Avoid any hint of events after `to`, including "for now", "little did he know" and "would later".
Keep beliefs and claims attributed.

A reader returning after weeks away needs to know who did what and what changed. Prefer consequences
to scene detail. Replace "Klein's situation changed" with
"[[gray-eyed-inspector|Dunn]] recruited Klein into the [[nighthawks]] as a civilian staff member".

## After each published batch

1. For a published 10-chapter window (B = A + 9), run
   `python -m chapterwise synopsis-todo --series data/lotm --window A-B`. It lists each entity with
   at least 2 uncovered facts of its own in the window. You'll see those facts with ids, related
   facts that link to the entity, and earlier pieces. Continue from those pieces without repeating them.
2. Write one piece per listed entity.
   - Set `about` to the entity id, `from` to A and `to` to B.
   - In `text`, describe what happened to or around the entity and what changed. Lead with the
     most important change. Use your own words and the past tense. Write 2-5 sentences, at most
     700 characters. Link other entities with `[[id]]` or `[[id|label]]`. Use only ids in the supplied facts.
   - In `basis`, list the ids of the facts you used. All must come from chapters A..B. At least one
     must be about the entity itself.
3. Save the window's pieces in `data/lotm/synopses/c{B:04d}.json` as `{"chapter": B, "pieces": [ ... ]}`.
   If the file exists, append to its `pieces` list before calling
   `chapterwise.synopsis.write_pieces(Path("data/lotm"), B, pieces)`. It writes the whole file in
   the repository's JSON format.
4. Run `python -m chapterwise check --series data/lotm --sources <sources>` until it reports 0 errors.
   It checks links, basis facts, chapter ranges and overlaps. It rejects pieces that copy 10 or more
   consecutive words from a chapter they cover. Its spoiler audit reads each file at chapter B, with
   every link shown as the site shows it then, and flags a word or name the book first uses after B.

## Rollups

Once all chapters A..B (say 50 chapters) are published and have 10-chapter pieces, run
`python -m chapterwise synopsis-todo --series data/lotm --window A-B --rollup 3`.
For each listed entity, retell its pieces in one paragraph of at most 1,200 characters.
Give the rollup the range `[A, B]` and draw `basis` from the shorter pieces' basis facts.
File it at `c{B:04d}.json`. Keep the shorter pieces in their files for readers still partway through.
