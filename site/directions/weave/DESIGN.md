# The Weave (concept sketch)

**Idea.** The whole story so far is one drawing: every character, place and group is a line along the
chapter axis, and the drawing stops, loose, at the reader's chapter.

**Signature moment.** 279 chapters of structure in one view; then one line chosen, the rest set back, and
that one life read left to right with its story so far beside it.

**Grammar.** A line begins where the book first names it. Bold = on the page (named in the chapter's
summary); it leaves its lane to run beside whatever shares the page. A short dash in its lane = mentioned in
passing. Hairline = not mentioned. The bold line is the one the book is hardly ever without; where it goes
is where the story is. Dotted across "chapters 91-249: not written yet". Nothing right of the yellow rule.

**Frames.** 1 the whole weave to the reader's chapter. 2 a ten-chapter stretch close up: each line is set
in its own synopsis text for the stretch, and a yellow diamond marks where a description becomes a name.
3 one line chosen (the heaviest renamed line), the rest dimmed, its synopsis pieces beside it. 4 the loose
ends at the reader's chapter, each labelled with where the book left it; bare sheet beyond.

**Technique.** Canvas 2D. `layout.js`: lane order by minimising how far lines must travel to meet on the
page (reciprocal averaging, then single-line moves; cost 21,636 in intro order, 11,308 as drawn); the page
sits at the weighted median lane of its lines; lanes compact to the lines introduced so far. `scene.js`:
one shared sample grid, ribbons with thickness = presence, halos for over/under, type set along curves.

**Rough or faked.** Lane order uses everything read so far, so it would re-flow as the reader advances.
Text along a line is the stretch's synopsis from its start, not fitted to chapters. Status marks are not
drawn. Phone frames 1 and 3 turn the drawing to run downward, with few labels. No interaction.

**A full build adds.** One camera from the whole weave down to a sentence; pick any line; an order that
stays put as you read on; the drawing growing at its loose end the night you read a chapter.
