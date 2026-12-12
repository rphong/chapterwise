# Strata (concept sketch, round 3)

**The idea.** The page is a wall of rock as tall as what you have read: every chapter is a bed, every thing
you have met is a vein, and one law presses it all: *thickness is attention*.

**Signature moment.** The pressed type. A bed is one line of its chapter's title, pressed to the bed's
thickness: the newest stands at full height with its summary; each older one is squashed flatter until
titles become the laminae of the deep rock. Touch a vein and the same wall is pressed again around that one
thing: only its beds open, and its story so far is set in them.

**Frames.**
1. Rest, reader at 279. Surface at the top (nothing above it but words). Left: titles pressed bed by bed.
   Right: every vein, running from the bed of its last mention down to the bed of its first appearance,
   thick where it appears, a thread where it does not. The unwritten stretch is one flat labelled band.
2. One vein followed (chosen by rule from the view, see below). It is lit from its top to its root; the wall
   is pressed around its beds; its story so far is set in them, newest on top, pressed with distance.
3. The root. The pick has dug to the bed of first appearance: that bed is open, under the name the reader
   knew then (asked from the view at that chapter); everything above is pressed and still in the frame.
4. The same wall for a reader at chapter 60: fewer beds, fewer veins, a shorter column with its base showing.

**Technique.** One WebGL2 fragment shader draws the rock from a per-row data texture (darkness by age,
position in bed, bed thickness, unwritten flag). Veins and marks on a 2D canvas over it. All words are DOM
text; pressing is `transform: scaleY`. Fonts: Fraunces (titles, names), Newsreader (running text).

**Rules kept.** Material comes from counts and ids only (age gives tone, facts in a chapter give a bed its
shade, type gives a vein its mineral colour, `weight` its width). A vein keeps its x for ever: x is its
order of first appearance, so reading on only adds veins to the right.

**Followed vein, by rule, not by name.** The heaviest character, other than the heaviest of all, that the
book mentioned in the last ten chapters, first appeared 100 or more chapters ago, and was known by another
name at its first appearance; without the last condition if none qualifies.

**Rough or faked (as built).** Stills; no scrolling, no motion. Without `?frame` a click on a vein re-presses
the wall around it (frame 2 only; no way back but reload). Pressing is `h = hmin + (h0 - hmin) r^k`, with r
bisected so this reader's wall fills one screen; frame 4 reuses the 279 constants, hence its short column.
Beds under 50 px drop their summary; a bed pressed below 0.28 of its natural height drops it too. "Find a
vein" is a placeholder. 26 vertical labels, greedy, desktop only. On the phone the veins run under the text
at 1.12 px spacing (desktop 2.3 px, from x 650): crowded. Rule data: no character met 100+ chapters ago and
seen in 270–279 had another name at first appearance, so the fallback picked Audrey Hall and frame 3's
root shows the same name ("First appearance"), not an older one. Root label overlaps the bed above it.

**A full build would add.** Digging (the open zone follows the scroll, at display rate in the shader),
the re-pressing as a motion, deposition of a new bed when the bookmark moves, search that lights a vein.
