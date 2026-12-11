# The Debrief (concept sketch)

**Idea.** When the bookmark moves forward, the wiki does not silently update: it replays what those chapters
changed in what you know, one change at a time, as type that physically transforms.

**Signature.** A description becomes a name. The letters of "Gray-eyed inspector" leave their line and re-form
as "Dunn Smith" on one plate, like a chronophotograph: each letter filled where it is now, with its earlier
positions as contours. Letters the two share travel intact (amber); the rest thin, fuse and regrow.
**Rule.** What holds, travels. What is void is struck. What is new arrives. Letters for a name, words for a status.

**Frames** (the replayed step is chapters 11 to 12; the reader is at 279, so it is labelled a replay)
1. Overture: the bookmark as a strobe numeral 10, 11, 12; the programme of what changed; the score below.
2. The rename in mid-morph.
3. A status struck and rewritten (ch 10's `status` fact replaced by ch 12's): kept words cross over in amber,
   the rest is struck, with gaps in the strike where words lifted out.
4. Settled: the changes filed; the whole wiki at chapter 12 as one paragraph of names, weight = how much you know.

**Technique.** Canvas 2D. Each glyph is rasterised once into a signed distance field (two-pass EDT); an
in-between is the smooth union of the source eroding and the target growing, resampled at display size.
Letters match identical first, then nearest in reading order. All content is the diff of `viewOf(10)` and `viewOf(12)`.
**Rough or faked.** A distance-field blend, not outline correspondence. Score timings are placeholders; no sound.
Frames are stills (click frame 2 to play its morph on the CPU). The arrival is listed, not staged.
**Full build.** GPU glyph fields at 60 fps, one take with sound, real ink for the strike, replay of any step.
**Borrowed.** Dark plate with one warm accent: multiple exposures need a dark ground.
