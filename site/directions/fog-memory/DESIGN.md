# Fog of Memory (proof of concept)
**Loop.** You stand at your chapter looking back down the book. Everything you have met is a named light in
gray fog; its depth is how many written chapters ago the book last mentioned it. You move into the fog toward
older names and back, reach for one light, read it, put it back, and turn your chapter to watch the lights resettle.
**What moves and what it means.**
- Fly (drag, swipe, wheel, arrow keys; inertia): the camera travels back through the book. Near names pass
  and fade behind you; far ones resolve as you near them. A gauge on the chapter line says which chapters
  you are looking at, always.
- Reach (tap a light or its name): the light travels to you along a lit wake (~0.9 s, ease-out), the fog
  clears around it, its name travels from the light into the entry title. Put back reverses it.
- Turn (the chapter control): every light glides to its new depth (~1.6 s, ease-in-out); lights not yet met
  at the new chapter fade out, newly met ones fade in where they belong. The chapter number counts with them.
- Find (type a few letters, pick a name): the camera flies to that light and it is reached. `#/e/<id>` too.
- Reduced motion: every one of those jumps to its end state.
**Phone (390x844).** Full-screen fog; one thumb drags up to go deeper. Header with the chapter control and a
Find button (44 px). An opened entry is a sheet over the lower 60% that scrolls; Put back is at its top.
**Desktop (1440x900).** Wheel or drag to fly; click to reach; `/` to find; Esc to put back. Entry opens left.
**Depth.** z = 6 x (1 + 0.62 ln(1 + back/6)), back = written chapters since last mention. An unwritten
stretch takes one fixed short step and is a dashed frame labelled "not in the wiki yet", never fog.
**Budget.** 3 draw calls for lights (halos into a 1/2-res target, 1/3 on phones; cores; names) + 1 full-screen
fog pass + 1 instanced fog-bank call (22/30 quads, 2 noise reads + 1 halo read each, overdraw is the cost). Instances = entities in view (330 at ch 279) + 60 wake halos. Names: one canvas atlas, rebuilt only
when the camera settles or has moved a step (not per frame). Fog pass: 4 texture reads per pixel.
**Frames.** 1 the field at the reader's chapter; 2 the camera deep, at the oldest written stretch; 3 a far
light reached and open; 4 the field at chapter 60 (the start of `?play=turn`). Demos: `?play=turn|reach|back|fly`.
**Fog (round 2).** 22 (phone) / 30 (desktop) instanced fog banks hang from just behind the reader's chapter
(z 6.8) to the oldest lights. Every light, glow and name is veiled by each bank in front of it and none behind:
the vertex shaders march the same banks with the same noise (30 x 2 texture reads per vertex, about 700 quads).
Aerial perspective: with distance a glow spreads and dims, a core dims without growing, a name's colour goes to
the fog's tone and its edges to a blur; erosion fades out as you come close, so an old name is whole up close.
Names draw back to front; a far name may sit 40% behind a name 1.7x nearer, and the near one's backing covers
it. The weightiest recent names are up to 1.55x larger (1.3x on phones), capped so they fit. Names fade in over
200 ms when chosen. Desktop: the mouse shifts the eye a little (parallax at rest).
**Day look.** `?look=day`: same renderer and blends, other palette: pale luminous fog, ink names fading into
the fog's light, warm lamp tint. Lamp cores are nearly invisible on the pale ground.
**Faked or missing.** Not a raymarched volume. Names that would collide are dropped (light only); names
re-pick while flying (about 4 times a second); new ones fade in, dropped ones vanish. The chapter control sets the reader's place
(position.set) and turns the fog; there is no "view an earlier chapter" mode apart from frame 4 and the turn demo.
A deep link on load lands at the end state (no travel); in-page links and Find travel. Inline links in an
entry go through `#/e/<id>`. No chapter pages, no index beyond Find, no settings. Not run on a phone.
**Borrowed.** Dark ground with glows is a named default; here the ground is gray fog and the lights are the data.
