# The Score (proof of concept, pass 2)

**Loop.** The book so far is a full score that stops at the reader's chapter: a bar per chapter, a staff per
voice met (character, item, group, place, concept, event), a note per fact. At your chapter the bar fills the
sheet and one part is already lifted off it, with the whole fact under the note that produced it: the character
with the most full notes in the bar (ties: most notes in it, then most said before it), computed from the view.
Read this part (1 touch), its story so far (2); hear it alone, then with everyone; "Read together" under a fact
opens a duet; a name lifts another part. Past an unwritten stretch: the last written bar, a labelled band,
then the stop.

**Mapping.** Full note = a fact about the voice; cue note = the same fact naming it; a stem joins them. Earlier
bars: stacked sheet edges (phone) or tight systems (desktop); unwritten stretches are labelled cuts.

**Music, composed from the view a bar at a time.** A minor pentatonic, one pulse (0.25 s a beat). Each voice
gets a recurring interval pattern at its entrance, carries its last pitch forward, prefers small steps; the
sounding voices take separate registers, the lead in the middle and kept off its pitch classes; a lead's three
full notes go up a fourth, then down a step. Full notes ring; a cue is a breathy attack. Only articulation
depends on the reader's choice: under the part being heard, everyone else plays shorter. One code path
(`synth.js`) renders a buffer per part, in the page and in Node; pass 2 is their sum, one master gain for both
passes. `proof.mjs` measures the renders and writes `strips/twice-279.wav`.

**Motion.** Lift: the staff peels out of its groove (bowing, shadow growing), leaving white grooves and pits,
and settles above the fact; its name is written on it as it lands. Twice: pass 1, each attack flexes its note
and the fact under it is read; the strip drops back on a paper sound; pass 2, a pencil playhead crosses the bar,
the fact under it is read, the part's notes keep a blue ring ("the notes you just heard alone"); then it lifts
again. Advance: the stop lifts, the old bar (inked) rises into its stack or shrinks into the last earlier
system, the new bar is inked a beat at a time, a new voice's staff starts at its first note, the stop redraws.
Back: sound cut, sheet replaced, no travel. Reduced motion: end states.

**Use.** Phone, one thumb: three buttons under it (Read this part, Hear alone then together, Find); drag across
the bar and a playhead follows the thumb with the fact under it; parts list with the find field at the bottom.
Desktop: earlier music left, the bar right, the lifted staff across both with a pencil stroke from each full
note to a column of type. Routes `#/`, `#/ch/<n>`, `#/e/<id>`, `#/e/<id>/story`, `#/duet/<a>/<b>`, `#/index`.

**Budget.** SVG and HTML (a 2D context only measures names). A sheet is one SVG, about voices x 5 lines plus
two marks a beat. Audio: one bar is ~10 part buffers of ~3.5 s mono rendered in plain JS on touch, played as two
buffer sources on one clock. Not run on a phone yet. First visit: the blank score from pass 1, kept.

**Faked or missing.** Engraving drawn in code, no music font. Simple timbres. The sound is measured, not yet
listened to. Lifting a voice other than the lead passes the same strict test less often (low notes, drums).
