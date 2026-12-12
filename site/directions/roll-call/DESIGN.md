# Roll Call (round 5 sketch, home)

**Idea.** The library calls the people of the last chapter you finished, one name at a time, as large as the screen allows: flick away the ones you know, hold one and the name splits open on a dated clue and then its latest facts; what you held becomes tonight's private page of reminders.

**Signature.** The name is printed on a card cut straight across. Holding parts the two halves just enough for the clue (an older name the book gave the same person, with its chapter) to fit in the gap, lit from behind; the opened name is already the heading of the page that arrives.

**Frames.** 1, returning at 279: Miss / Bodyguard edge to edge in chocolate on apricot, a lit crack with a lip, Hold for a clue, a dog-eared corner, Flick if familiar, and Name 1 of 5 from 279; desktop sets the call on one line, cut through its letters, with the other four names of 279 waiting beside it. 2, one held: the crack opens on Sharron, 278, and the name becomes the heading Keep Miss Bodyguard over her two latest facts (279, 278), each with a Skip this fact edge, then the start of her 270-279 story; desktop holds the name open at left and the sheet at right. 3, early at 12: Dunn / Smith parted just enough for Gray-eyed inspector, 10; desktop also sets the whole name fact from 12 in the opening. 4, first visit: the call is the book's own title, cut open around Last chapter finished?, a number and Start here; Mini Fixture has its own cut.

**Technique.** DOM and SVG, no WebGL: the flat version is the version. Names are set in Fraunces at weight 900, measured on a canvas, fitted to the width and condensed by one common factor; each cut is two clip paths of the same text moved apart by the measured height of what goes inside. Facts and story are live HTML from the reader's view.

**Staged.** Hold and flick are stills: frames 2 and 3 say so on screen (Sample hold, no reading history saved); nothing is stored. The first call is computed: the person in the last chapter whose other name is newest, else the one the wiki says most about. The rest of the queue at 279 is set in the drawing brief's order. The sheet after several holds is not drawn.

**Live.** Without a frame the page runs from the stored chapter: press and hold opens the clue, holding on brings Latest, a tap skips the clue, a flick or the turned corner calls the next name, and Skip this fact folds a fact away with Restore, for this visit only. Timings only pace the reveal; nothing infers recognition from them.

**Spoilers.** A clue is only an alias or fact in the view, dated; at 12 the gap is measured from the old label, never from a later name. Skips change this visit's sheet only.

**Full build.** Flick and hold physics with a dry knock when the halves close; clues stepping from oldest label to whole fact while the thumb stays down; the kept sheet with Restore; call order learned on the device from what this reader held, never from how long they hesitated.

**Borrowed.** Apricot and chocolate are the drawing brief's palette. The pale band is light behind the cut, not paper. The middle-dot date on a clue is the brief's wording.
