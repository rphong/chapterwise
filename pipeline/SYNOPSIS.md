# Writing synopsis pieces

Each entity page has **The story so far**: what has happened to that character, place or event up to the
reader's chapter. It is assembled from *pieces*, each written once and never rewritten:

- A piece covers one entity over a span of chapters `[from, to]` and is filed under chapter `to`. A reader
  sees it only after finishing chapter `to`.
- The page stitches the pieces in order, then lists the entity's facts that no piece covers yet (usually the
  last few chapters). So the synopsis grows by a paragraph per stretch of chapters, with facts filling in
  until the next piece.
- A longer piece (a *rollup*) replaces the shorter pieces inside it on the page, keeping long histories
  readable. Pieces of one entity must be nested or disjoint, never partly overlapping.

## The one rule

**Write only from the facts you are given.** Not from the book, not from memory of the story, not from
anything you know about later chapters. A piece filed at chapter `to` must not hint at anything after `to`:
no "for now", "little did he know", "would later". If a fact says someone *believes* or *claims* something,
keep it attributed.

## 10-chapter pieces (after each published batch)

1. `python -m chapterwise synopsis-todo --series data/lotm --window A-B` (B = A + 9, a published window).
   It lists each entity with at least 2 facts in the window that no piece covers yet, with:
   - its earlier pieces (for continuity: do not repeat them),
   - its own facts in the window, with ids, and related facts that link it.
2. For each listed entity, write one piece:
   - `about`: the entity id. `from`: A. `to`: B.
   - `text`: 2-5 sentences, at most 700 characters, past tense, in your own words. What happened to or
     around the entity in these chapters, and what changed, as a continuation of the earlier pieces.
     Lead with what matters most. Link other entities with `[[id]]` or `[[id|label]]`, using only ids that
     appear in the facts you were given.
   - `basis`: the ids of the facts you used, all from chapters A..B, at least one about the entity itself.
3. Write all pieces for the window to `data/lotm/synopses/c{B:04d}.json`:
   `{"chapter": B, "pieces": [ ... ]}`. If the file exists, add to its `pieces`. Write it with
   `chapterwise.synopsis.write_pieces(Path("data/lotm"), B, pieces)`, which keeps the repo's JSON format.
4. Run `python -m chapterwise check --series data/lotm --sources <sources>` until it reports 0 errors.
   It checks the links, the basis, the chapter range and overlaps, and that no piece copies 10 or more
   words from the book.

## Rollups (when a stretch is finished)

When chapters A..B (say 50) are all published and have 10-chapter pieces, run
`python -m chapterwise synopsis-todo --series data/lotm --window A-B --rollup 3`. For each entity listed,
write one piece `[A, B]` that retells its pieces in the window as one paragraph (at most 1,200 characters),
with `basis` taken from those pieces' basis facts. File it at `c{B:04d}.json`. The shorter pieces stay in
their files: a reader part-way through the stretch still sees them.

## What good looks like

A reader who last opened the book weeks ago reads the page and remembers who this is and where things
stand. Specific beats vague ("[[gray-eyed-inspector|Dunn]] recruited Klein into the [[nighthawks]] as a civilian
staff member" beats "Klein's situation changed"). Prefer consequences over scene detail.
