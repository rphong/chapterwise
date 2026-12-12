# The Debrief (proof of concept, round 3, pass 3: the edit in the sentence)

**Loop.** A wiki entry that shows when and why you came to believe it. Every line is a function of the
viewing chapter; the change that matters is staged where it already lives and stays readable at rest.
**Entry (`#/e/<id>`), top to bottom, all from the view.** Two reserved baselines for identity: line 1 the
title (fitted to one line), line 2 what it was called before ("<earlier phrase>, until chapter N") or, with
no earlier name, the kind and first meeting. Then the change card, reserved at five lines so nothing below
moves: the chapter that disclosed the latest change and one complete supporting sentence; for a correction,
the earlier wording with only the superseded clause struck through its middle and the replacement directly
below (toggle). Then "Now" (only slots that exist, each with an earlier-wording toggle), then the story,
one heading per chapter. No empty sections.
**Motion (one meaning per mark).** Rename, chapter 11 to 12: the intact old phrase travels from line 1 to
line 2 and shrinks, while one advancing edge of blue reveals the new title on line 1; it settles to ink.
Scrubbing back plays the same animation reversed, exactly. The card cross-reveals with the same edge.
Blue strike = superseded words. Blue text = new words. Ink underline = link. Nothing else is marked.
**Book (`#/`).** Title with search beside it; at the bookmark, "Since chapter X: N changes" (one count:
names learned + corrections + first meetings, never weights), up to four ranked lines (rename, then status
correction, then other corrections, then arrivals, by `weight`), each with chapter and what changed; a tap
replays that line in place, no scroll. Then the cast paragraph. Nothing written in the stretch: says so and
stays still.
**Bar.** "Viewing 12" and "Finished 279 Edit" side by side at full contrast. The track scrubs chapter 1 to the
bookmark; editing the bookmark is only the Finished button. Fast drags finish each step at once (complete
states); only the last step plays out. Lowering the bookmark drops later views and starts a fresh data reader.
**Budget.** DOM text, Web Animations, every track spans the same duration so a change reverses exactly.
Per change: 3 to 6 animations. No filter, no canvas, no WebGL. Not run on a phone.
**Frames** (reader 279): 1 the book's ranked list since chapter 260; 2 the rename half-staged (11 to 12);
3 a status correction at rest; 4 the renamed entry at rest at 12. **Plays:** `advance` (10 to 12 in the
renamed entry), `jump` (60 to 90 as four ranked lines, the first replayed), `rename`, `correction`, `since`.
**Faked or missing.** Ranking is a heuristic. Earlier wording is the previous fact in the same slot, not an
editorial judgement. No chapter pages or indexes. Reduced motion tested by stubbing `matchMedia` only.
**Borrowed.** Light neutral page with one blue: proofreader's marks want a page you read.
