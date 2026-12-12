# Fog of Memory: Atlas
Copied from fog-explore. The same fixed world of named lights (depth = time since the book last mentioned a
name), held as a printed star chart: cream paper, engraved haze, ink stars, depth read off a measured scale.

## The world and the scale
Positions, depth rule (z = 2.05 + 1.08 ln(1 + k/3.4)) and the free camera are fog-explore's, unchanged.
Engraved rings float at fixed depths, centred on the world's axis, each at a round chapter (at 279: 270, 250,
200, 100; at most four). They are graduated like an instrument's dial, drawn in the composite at full resolution
and dimmed by the fog in front of them, so they sit inside the volume and move only with the camera. The first
ring legend on screen reads "Last mentioned by 270", the rest "By 250", and so on, set along one radius.

## Controls
One line of legend under the title. A slim scale bar in chapters (log scale) with - and + that step one ring
shallower or deeper; a press or drag on the bar travels to that depth; the "Now" mark flies back to the start.
The search is an atlas index: dot leaders to the chapter of last mention, an alias reads "see <name>".
Hover (or a tap on a phone) draws an annotation: a circle round the star, a hairline leader, and a label with the
name, "last mentioned in chapter N" and one line from the newest fact. Click (or "Open the full entry") opens the
card. Drag pans, wheel or pinch moves in depth, with momentum. Phone: scale bar and index at the bottom.

## The look
Paper and ink. The fog is fog-explore's world-space volume, composited as ink on paper: denser and shaded banks
take more ink, lit tops are spared, the stars' light clears and warms the paper around them. The composite
engraves the tone as fine wavy hatching (a crossing set in the darkest banks) over a pale wash. Stars are ink dots
with fine rays, fading into the paper with depth and behind fog; a star near the eye gets an engraved circle of
its true size instead of a growing blot. One deep blue marks what is chosen (star, ties, name). Type: EB Garamond,
real small caps, old-style figures. The question for a new reader sits in a title cartouche.

## Steady fog
Nothing in the fog or rings reads hover, selection or search. stability.mjs now masks dark and blue marks on a
light page (it masked bright marks on fog-explore's dark one, and still does). Desktop recap, one run each:
fog-ui-atlas idle 0.00%, hover 0.00%, after hover 0.00%, select 0.00% (mean 0.03 of 255), pan control 49.96%;
fog-explore idle 0.00%, hover 0.13%, after hover 0.00%, select 0.00% (mean 0.08), pan control 15.01%.

## Budget
fog-explore's raymarch into a low-resolution target (one extra RGBA8 attachment: fog transmittance at each
ring), a full-resolution composite (hatching and rings), a knockout and an ink pass over the lights, one tie pass,
one hairline pass. At most 30 DOM names and 4 ring labels. Measured only in the software capture browser
(tier 1, 24 steps), frame intervals while flying: desktop 66.7 ms median (fog-explore 66.7), phone 50 ms
(fog-explore 33.4) and 16.7 ms at rest. Each page ran its own ?play=explore over the same 3.6 s window (on the
phone 15 fog frames here against 95 there), so the phone comparison is rough. Not run on a phone or a real GPU.

## Borrowed
Cream paper with a serif: the direction asks for paper and ink; the accent is a deep blue, not rust. Hairlines
are the atlas's own leaders, rings and scale, not a broadsheet frame.

## Faked or missing
- The hatching is laid on one plane three units ahead of the camera: it pans with the scene and its tone comes
  from the volume, but the lines themselves have no parallax between near and far banks.
- The rings are centred on the world's axis; after a long pan sideways they leave the screen.
- The annotation's line is the newest fact, not a written description: sometimes it is an event, not who the
  person is.
- check.mjs only searches exact names; the ranking of partial matches is not checked (a broken ranking of
  prefixes passed it, a weight-only sort failed it with 144 mismatches).
- The phone composite looks costlier than fog-explore's (50 ms against 33.4 ms a fog frame in software, from
  few frames).
- Without WebGL the chart is flat: rings, ink dots and names, no engraving.
