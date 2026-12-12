# Fine Print (wild-3, kind book)

**Idea:** the wiki never scrolls: what you know always fills exactly one screen, set as fine as it has to be, and the print grows wherever your thumb is.

**The bet:** he keeps pictures that his own reading shapes and drops what is slow to use. So the picture is the control: everyone he has met is on one screen, and one stroke of one thumb turns a half-remembered name into its story. Speed is the spectacle.

**Signature moment (frame 1):** every person met by chapter 279 as one solid wall of type; a thumb on the edge, and the wall swells there from fine print to a name readable at arm's length, with one line on who that is.

**Rules (all from the view):** one name per thing met, in alphabetical order. Weight of the type = how much the reader knows (`weight`). Point size = whatever makes the current set fill the screen exactly, so it is a function of the chapter: the few people of chapter 12 are set large, the many of chapter 279 are fine print. Every touch narrows what is on screen, and the type grows to fill it again.

**Frames**
1. The wall at chapter 279 with the thumb down: the swell, the name, one line. The name is picked by rule: the person the reader knows most about among those the wiki has not mentioned for 100 chapters.
2. Thumb lifted: that one person fills the screen. Name, where they stand, and the story so far set to fit: the newest stretch largest, older stretches finer.
3. One older stretch touched: it alone fills the screen, in large print.
4. The same wall at chapter 12, at rest: fewer people, larger print, under the names they had then.

**Technique (sketch):** DOM text only. Names are measured once per optical-size step; lines are packed outward from the thumb with a size falloff; one base size is found by bisection so the wall ends exactly at the bottom edge. Slabs are fitted by bisection on one length unit. Fraunces (weight and optical-size axes) for names, Newsreader for sentences. No clock, no randomness.

**Rough or faked (as built):** frames are staged; the thumb is a drawn oval at the right edge (frame 2 shows it dashed, lifted). The swell grows by distance in alphabetical order, not by distance on screen, so it is a run of names rising into the band and falling away, not a round lens. A name too wide for the screen is set finer on its own line. The wall fills the screen exactly (bisected base size, leftover height shared between lines); the slab and the stretch fill by bisection on one unit and may leave a few pixels. 139 people are not many: on the 279 wall only 8% (desktop) and 6% (phone) of the text is under 12 px, so it reads as small print, not microprint. On the slab older stretches shrink by 0.8 per step (capture lint: Old Neil's oldest stretch is 8.7 px on the phone; desktop sets it full width, about 164 characters a line). The live page (no `?frame`) picks by pointer height, opens on release, has no motion. The kind switch in the footer is text only. Aliases are not entries on the wall.

**Borrowed:** telephone-directory yellow and black, because this is a directory and fine print needs the highest contrast there is.

**Full build:** a GPU glyph engine re-setting the wall at display rate under the thumb (weight and optical size as continuous fields); letters carried from wall to slab and back, so the screen is always one solid block in motion; a haptic tick per name; typing narrows by the same law; every kind of thing; the reader inside an unwritten stretch, stated plainly.
