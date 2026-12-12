# Your Edition (proof of concept, claude-opus-5-5, round 3: a binding that takes successive impressions)

**The loop.** The home page is your library. Each book is a cloth binding. Everyone and everything you have met
in it is an engraved rosette, and every fact you know about them is one cut in that rosette. Set the chapter you
have just finished and the binding takes the new impressions. Old ornaments gain fresh cuts in place; new ones
appear where their chapter falls. Open the book whenever you like.

**Placement law.** An invisible Archimedean coil, wound out from a round well at the centre (R0 178, R 452,
8 turns, radius^2 linear in chapter/1,432). A rosette sits where its chapter falls on the coil, so it never
moves. Its symmetry (5 to 10), its band styles and its rotation come from a hash of its id.

**Growth law.** Facts are cut in chronological order into concentric bands, inside out. Band j holds sym*(j+1)
cuts, so a cut never moves once made. A new fact is a new stroke at the open end of the outer band. This
chapter's cuts are full lustre, carry a pointed graver's incision past the band's edge, and sit in a blind halo
of flattened cloth. They stay that way at rest until the next written chapter. Older cuts dull with the age of
the rosette's last mention. Scale changes the drawing. Whole cover: each band is one solid arc with a 38% dark
interval. Inspection scale: each cut is drawn as tick, petal, chevron or dot, alternating band by band.

**The well.** The large central engraving repeats the chosen rosette at up to 30 units per band, in full
detail, while the original stays where it is. At rest it shows the latest change; Find a name replaces it.

**Unwritten chapters** leave a clean break in the field, with an upright caption in the break. During an
advance an upright label over the still cover names the run.

**Page.** The bar holds the saved chapter, the edit stepper and Set, and Open the book, at the top on both
sizes. Below the cover is a fixed slot for the latest change: name, one sentence (the first sentence of the
fact from that chapter) and a story link. Find a name lights one rosette and puts its name, sentence and link
in the same slot. Counts, other names and the key sit behind `<details>`. Other books are smaller bindings.
On a phone the cover is 260 x 390 and vertical swipes scroll the page (`touch-action: pan-y`) until a tap
starts inspection (`Whole cover` ends it). Lowering the bookmark swaps at once to the smaller model and drops
cached views above it. There is no backward animation.

**Plays and checks.**
- `?play=one` (alias `recut`): a locked close-up of the latest change's open end, from the last written
  chapter below the reader's chapter to the reader's chapter, with cuts arriving one at a time.
- `?play=strike`: the long advance from chapter 12, with the cover held still.
- `?play=press`: one impression at macro scale. The leaf peels diagonally off the fresh cuts.
- `?play=light`: a light sweep.
- `?from=N`: the advance from chapter N.
- `?flat=1`: no WebGL.
- `?check=law` checks fixed positions, ids and cut order. `&control=1` must fail.

**Not done or weak.** The press demo has no 3D curl. Its torn edge and contact shadow do not read at
capture size. The whole cover at chapter 279 is a small field in a large cloth. The stored-return path
(localStorage) is untested by any strip.
