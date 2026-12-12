# The Score (proof of concept)

**The loop.** The story so far is one engraved full score that ends at the reader's chapter. Bar = chapter.
Every met character, place, group, item, concept and event is a voice; each fact is a note on the line of
what it is about, in the order the chapter gives it. Find a voice (its name on the score, or Parts), read
its part: the end of its line with its latest notes as numbered lyrics, and its story so far as verses.
Any note opens its fact. Play the last bars and hear the book: each line its own synthesised instrument.

**Mapping (the legend is one line on screen).** Clef = kind of thing (treble: characters and items; bass:
groups, places, concepts; one-line staff: events). Filled note = a fact about the voice; open note = a
standing fact (status, role, place); small note = a mention in another's fact. Pitch = the other voice in
the fact (a hash of its id on a pentatonic scale, so any chord is consonant). Dynamic pp-ff = how much the
book has said (gate.js `weight`). A bar's time signature is its number of facts (an 11-fact chapter is 11/4).
A fact naming several things is a chord: its notes, on several staves at one beat, are joined by a stroke.

**What earns a staff.** Per system the busiest voices of each kind; the rest of a kind share one line. No
staff exists before its voice enters: the name is engraved at the entrance. Unwritten chapters are a
labelled band, "not written yet". The last thing on the page is the final double bar, circled in the
reader's blue pencil.

**Motion, and what it means.** Engrave (`?play=engrave`, also on a chapter change): a pen sweeps right
from the old bookmark to the new one, laying down written bars (an unwritten stretch is passed at once);
moving the bookmark back redraws the shorter score with no travel. Page turn: views slide
in from the right like a turned page (back slides left). Playback (`?play=play`): a conductor's playhead
crosses the bars, the beat's notes are ringed in pencil, the fact appears as the lyric; it ends on the
final barline with a held chord. Solo (`?play=solo`): the part opens from the score. Reduced motion shows
end states only.
**Use.** On a phone the dock (score, parts, play, bookmark) is under the thumb; the parts list has a find
field and the most recently heard voices first; a name opens its part (2 touches + optional typing). A tap on
a bar shows it large; a tap on a note reads its fact. Desktop: the same, plus a find field (type, Enter). Routes: `#/` score, `#/e/<id>` part, `#/ch/<n>` bars ending at n, `#/index` parts.
Frames: 1 score; 2 playback caught mid-bar; 3 a part; 4 Parts with a name being found.
**Budget.** SVG only: no WebGL, no canvas, nothing to fail on a phone GPU. The overview is one SVG rebuilt
only on a chapter change (node count not measured). Audio: at most ~12 oscillators per beat, each stopped
within 2 s; one generated reverb impulse (2 s, mono). Not yet run on a real phone.

**First visit.** A blank full score (a staff per kind, empty bars, the final double bar circled "?") with
the chapter question under it.
**Approximated or missing.** Engraving is hand-drawn SVG (no music font): clefs and beams are crude, overview
heads collide where a bar is ~13 px. Pitch carries identity, not melody: there is no real voice-leading or
harmony beyond a pentatonic scale. Timbres are simple subtractive synthesis. No scrubbing by drag, no page
turns between systems inside the overview, no rubbing-out motion going back. Overview labels on the phone are
8-9 px (a pocket score: reading happens in bars and parts). The sound has not been listened to by a person.
