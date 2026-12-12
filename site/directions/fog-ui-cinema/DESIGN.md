# Fog of Memory: Cinema
Copied from fog-explore. The same fixed world of named lights (depth = written chapters since the book last
mentioned a name, fog-lookup's rule), held like a film: nothing on screen but the fog until you reach for it.

## The picture
Full-bleed volumetric fog in cold silver-gray, graded like film: deep cool blacks, silver highlights, a soft
shoulder, a fixed fine grain that never flickers, a heavy vignette. Lights are lamps seen through fog, not
stars: a small core and a halo that widens with the fog in front of it. One accent, amber, belongs only to the
chosen light and its ties. Recent lights are a touch warmer white than old ones; nothing else is coloured.
One face, Fraunces: light and large for names, regular for reading. Fog, light grid and grain are world- or
screen-fixed and never read the hover, selection or search (stability.mjs).

## Controls
At rest: no chrome. A pointer move, a touch or a key that needs it wakes the chrome (book, chapter, a depth
line, the subtitle search, Back to now); it fades after about 3 s of stillness (4 s on a phone) unless search,
the chapter dialog or a pointer over the chrome holds it. First sight shows it once, with a one-line guide.
Desktop: drag pans, wheel or pinch moves in depth, with momentum; W/S or Up/Down glide deeper and back, A/D or
Left/Right drift, R/F rise and sink, all with gentle acceleration and a coast; Home goes back to now; / searches.
Phone: one finger pans, pinch moves in depth, a tap raises a name, a second tap opens the card.
Hover (or tap): the name rises out of its light in large light type, at a size set by the light's depth, dimmed
by the fog in front of it and lit from the light's side; a caption and who they are (at most four lines, three
on a phone) sit under it. The tap that raises a name never also opens it.
Moving away lets it sink back. Search: one centred line at the bottom like a subtitle; matches stack above it as
subtitle lines, only the matches stay named in the scene, and the camera keeps still unless the best match is
out of clear view. The card: a quiet panel at the side (bottom on a phone), large type, a dark gradient with no
blur. Who is this again on a phone: tap the subtitle line, type, tap the match (3; checked with real input).

## What moves and why
Only the camera (input, glides, flights to a chosen light) and the names (rise, sink, follow their lights). The
chrome fades in and out with the reader's hand. Ties draw outward in amber from the chosen light. Reduced
motion: no momentum, flights cut, names and chrome appear and vanish without travel.

## Budget
fog-explore's: one raymarch into a low-resolution target (60k to 400k px, 20 to 36 steps), a composite at
full size with the grade, a nine-tap soften and grain, one points draw, one lines draw, a 64 x 40 x 48 light
grid baked per chapter on the CPU. Fog transmittance for the named lights (at most 12 desktop, 7 phone) is
sampled on the CPU from the same noise volume. Measured in the capture browser (software GL), fog-explore
alongside as control, calm round: fog frames median 41.5 ms desktop (fog-explore 39.5), 27.9 ms phone (29.1).

## Faked or missing
Not run on a phone or a real GPU. Text names are DOM type styled into the scene, not geometry in it; their
fog veil is a CPU estimate along a few samples, not the shader's own transmittance.
