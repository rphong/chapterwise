# If We Meet Again (sketch, home)

**Idea.** Underline a detail once with your thumb; the library hands it back, in your own stroke, the next
time the wiki mentions that person, and your handwriting wedges the home page open.
**Signature.** A huge pink underline at the speed it was drawn: wobble, a slip where the thumb skidded back
and doubled over itself (darker where ink overlaps), heavier where it pressed, a lifted flick at the end.
**Frames** (reader at lotm 279, mini 2; one staged mark):
1. Home: titles with finished-chapter fields; one title split wide apart by the returned stroke, the
   subject's name on it as the tap target, "your underline · ch 271" / "back · ch 277".
2. The marked fact, huge, stroke frozen just after the slip, following the words round line breaks; below
   it the recording itself (position along the words, which dips at the slip, and pressure).
3. The return: marked passage (about him) beside the first linked mention in the return chapter
   (mentions him), where the same gesture lands again under his name; latest two facts; Story.
4. His story so far (synopsisFor), the coverage gap from the view, an empty "Underline to keep" surface.
**Technique.** Timed pen samples [t, u, y, pressure] (u = fraction of the span, y in ems) from a seeded
motor model; variable-width filled SVG outline, split at reversals and multiplied; felt-tip streak
filter; Range rects map the same samples onto any line wrap. Marks live only in this page's localStorage
(series, fact id, chapter marked, offsets, samples; no quote, no name), rejoined to the gated view on each
load; a mark made after the reader's chapter is hidden.
**Staged / faked.** The mark is STAGED and the samples are synthetic. Pick rule, from the view at 279:
characters whose own facts stop inside the current written stretch and whose next appearance is named in
that chapter's summary; longest wait wins. It yields the concept's own example (Mike Joseph, 271 -> 277).
**Full build.** Real capture (Keep beside selection, pointer pressure), replay once on request, Dismiss,
several marks, reduced-motion static line, "next written mention" across a gap.
