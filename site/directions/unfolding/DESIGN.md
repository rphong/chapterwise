# The Unfolding (sketch, round 3)

Status: sketch captured 2026-12-11 (8 of 8 frames pass, audit flagged 0).

**Idea.** The whole wiki is one sentence: where the story stands for this reader. Every name in it is a
seam. Touch one and the sentence parts; what the reader knows of that name unfolds between the words,
itself full of seams. No pages, lists, menus or back button.

**Signature moment (frame 2).** The big sentence has thinned to a hairline weight and parted at one name,
which has gone black. A red thread leaves the sentence at that name, runs round the text that came out,
and returns to the spot where the sentence resumes: lower down, at the same place in its line.

**Frames.** 1 the sentence alone, fitted to the screen, reader at chapter 279; the ticks after a name
count the stretches folded behind it. 2 the first seam pulled once: who it is and where it stands now.
3 three levels deep (pull, pull again for the latest stretch of story, then the weightiest name inside,
and again): the parted line of each level stays pinned at the top as the trail back. 4 the same page for
a reader at chapter 10: another sentence, fewer ticks, names that are still descriptions.

**Technique.** Type only: one variable family, real selectable text, no canvas. Every word is its own
box, so a parted sentence never reflows: words keep their lines and only the weight axis moves (thin for
what was passed through, black for the names pulled, regular for what is being read). The dropped line
(a sentence resuming at the column where it broke) is how verse drama sets a line shared by two speakers.

**Data.** The sentence is the last sentence of the latest chapter summary in the view. An unfolding is
the entry's latest slot fact and latest fact, then its story-so-far pieces, newest first. Seams are the
`[[id|label]]` links. Connective words are plain interface copy.

**Rough or faked.** No motion: each frame is a still re-layout (the live page re-draws on a touch, no
animation). The first unfolding already carries the newest stretch of story (so the phone reaches a
character's story in one touch); older stretches are red ticks with "not written yet" for the gap, not
pullable yet. Frame 3 pulls by weight, so its level 3 is a place, not a person. The pinned trail is drawn
by hand, not CSS sticky; the pinned lines show only up to the pulled name. Bare first names in the root
are matched to links in the same summary. Words keep their boxes, so the thinned sentence shows widened gaps.

**A full build would add.** Animated parting (words slide on the weight axis, the thread draws itself),
real scroll with sticky trail, pull any tick to open that stretch, fold-back gestures, a better root
(composed from the weightiest names, not only the last sentence).
