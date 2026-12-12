# Lit So Far (round 5 sketch, kind home)

**Idea.** Each book's title is a row of windows cut through a white wall exactly as far as you have read; through the letters you see that book's own pages, and touching a name takes you through the letters into that person's story.

**Signature moment.** Frame 1: *Lord / of the / Mysteries* as letter-shaped holes in a wall with real thickness. Through the L, deep blue leaves of type from chapters 1–90; the o, the r and the first sliver of the d are cut but bare, bracketed "91–249 not written yet"; the d is open up to a bright knife edge marked 279; every later letter is an intact outline.

**Frames** (every capture has the reader at lotm 279 and mini 2; frames 3 and 4 stage other readers from the same data):
1. Returning: both titles cut to the reader's chapter. Klein Moretti's 279 status hangs at the cut (a projecting sign on desktop, a plumb line on phone) above three name targets; Mini Fixture is cut through its second i beside its chapter-2 fact.
2. Through the d, after one tap on Klein Moretti: the d's bowl, open up to the knife edge, fills the screen. Its curved edge wraps his two newest facts (the type follows the curve), then the 270–279 story: its opening on phone, the whole piece square to the reader on desktop. The bare sliver of the d keeps its bracket; Latest, Story and Find sit together; Mini Fixture stays on the wall below.
3. Early (the view at 12): only the tips of the L's serifs are open; a large Dunn Smith target and the whole name fact from 12. Desktop adds the cut enlarged from the side, with planes Dunn Smith · 12 and Gray-eyed inspector · 10. Mini Fixture shut.
4. First visit: both titles intact outlines. Phone asks between the title lines with a number wheel; desktop recesses a number field under each title's baseline. No interior.

**Technique.** The cut is exact: each of the 18 letters is an equal cell worth 1/18 of 1,432 chapters (spaces count for nothing), clipped at 90, 249 and 279 even inside a stroke; Mini Fixture's 11 letters put 2 of 6 two-thirds into the second i. A canvas draws the glyphs into masks: front hole intersect back hole for the view, front minus back for the wall's cut sides. The leaves are DOM text in CSS 3D perspective behind the masks. Frame 2 traces the d's ink row by row for its bowl, splits it at 249, and wraps the leaf text to the traced curve with CSS shape-outside. No WebGL.

**Staged or faked.** Depth and entry are staged and say so on screen ("Staged depth and entry"): two fixed planes per stretch; the push-through is one still at one magnification, and in it the d's counter opens with its stroke (on the wall only the stroke is open); the side view in frame 3 is a separate small 3D model. The words, names, chapter numbers and cut positions are the view's.

**A full build would add** a continuous push-through from a tap, tilt or head-tracked parallax, a draggable knife edge to change the chapter, working Latest/Story/Find keys, and an interior of its own for each book.

**Borrowed.** None of the named defaults is the idea. White wall, deep blue and the middle-dot "name · chapter" labels are the brief's; the warm edge is the theme sheet's gas-lamp warmth against cold.
