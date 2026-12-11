# Murmuration (wild-signal)

**Idea:** everything the wiki may tell you flies as one flock of real sentences (1,457 at chapter 279); call a name and that name's sentences leave the flock and land, newest first, as its entry.

**Signature moment (frame 1):** a school of red sentences peels out of the flock, swells from hairline to readable type along its flight path, and settles on ruled wires under the name you called.

**Rules (all from the view):** one mark = one fact, its length the sentence's length. Place along the flock = chapter (tail = chapter 1, head = your chapter, nearest = newest). Lane around the flock = entity, hashed from its id so it never moves. Unwritten chapters are a labelled break of open sky. Italic in flight, roman once perched. Sentences about a name land; sentences that only mention it stay near, unperched.

**Frames**
1. The call: three letters typed, a character's sentences: some landed, twenty in flight as tapering ribbons of real text, the rest still red in the flock.
2. Landed: the entry. What holds now (slot facts), then everything else newest first; mentions hover at the right.
3. Back after a month: the last chapter's summary perched; the names with the most sentences in the last ten chapters, each with its newest sentence, tethered to the flock by the rest.
4. The same sky scrubbed back to chapter 12: 147 sentences, schools labelled with the names they had then; a scrubber that ends at the bookmark.

**Technique (sketch):** one 2D canvas. The flock is a tube around a Catmull-Rom spine; three levels of detail (hairline, word-dashes, glyphs); ribbons are per-glyph text on cubic paths with a perspective taper; the haze is a kernel sum of the real marks. Seeded from fact and entity ids: no clock, no input.

**Rough or faked:** no motion or simulation (poses are hand-set per frame); fake perspective; the call field, scrubber and controls are drawings; in-flight text is cut short by its taper; no hit-testing or search.

**Full build:** WebGL2 instanced MSDF glyphs (about 294,000 characters, all resident), GPU flocking with cohesion per entity, landing as a continuous re-flow from ribbon to wrapped line, live chapter scrubbing, touch any mark to bring its sentence to you, and the next chapter's sentences flying in when the bookmark moves.
