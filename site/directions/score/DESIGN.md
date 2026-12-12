# The Score (concept sketch, round 3 wave 2)

- **Idea.** The book engraved as a full score that stops at the reader's chapter: a chapter is a bar, every
  fact is one note on the line of whoever it is about, and playing the last bars reads them back as lyrics.
- **Signature.** A cut-away orchestral score generated from the wiki: no staff exists before its voice
  enters, the name is engraved at the entrance, the unwritten chapters are a labelled empty stretch, and the
  last thing on the page is the final barline with the reader's blue pencil mark.
- **The mapping (one line).** Bar = chapter; note = one fact, in the order the chapter gives them, so the
  telling passes from voice to voice; open note = a standing fact (status, role, place); small note = a
  mention; pitch = who else is in the fact; clef = kind of thing; dynamic = how much the book has said.
- **What earns a line.** Per system the busiest voices of each kind get a staff ("French scoring": a voice
  resting through a system is left out); the rest of each kind share one line as clusters.
- **Frames.** 1 the whole score to the reader's chapter (desktop one wide system pair, phone a pocket-score
  page). 2 the last bars at reading size, playhead mid-bar, sounding notes ringed in blue pencil, the thread
  of the last beats, one fact as the lyric. 3 one voice soloed as a part: the end of its line with its last
  three notes as numbered lyrics, then the story so far as verses under each line. 4 the one-thumb route on a
  phone (desktop: three phone screens side by side; phone: the list of parts).
- **Technique.** SVG engraved by hand in code (clefs, heads, stems, beams, rests, multirests, brackets: no
  music font), Old Standard TT and Playfair Display, WebAudio synthesis started by a touch.
- **Rough or faked (as built).** Clefs, heads, stems, beams, ledgers and multirests are hand-drawn SVG and
  crude; noteheads collide in the overview, where a bar is 13 px. The unwritten stretch is a labelled band
  between systems, not counted bars. No real voice-leading: pitch is a hash degree of the co-subject. Rests
  appear only in the soloed part. The thread in frame 2 is a straight polyline. Sound plays the last bars
  (triangle/sine/square per clef, gain by dynamic) with a moving playhead, untested by ear and never in the
  stills. Live page: Parts, a filter box and tap-a-name work; no scrubbing, no tapping single notes.
- **Full build.** Scrubbing with the thumb, page turns between systems, a tempo for reading and one for
  listening, real voice-leading and timbres, tapping any note anywhere.
- **Borrowed.** Off-white paper and a serif: it is a printed score, and the accent is a conductor's blue
  pencil (the reader's own layer), not rust.
