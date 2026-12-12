# Fog of Memory (proof of concept, round 3: reaching for a half-forgotten name)
**Loop.** Everything you have met is a light in gray fog; its depth is how many written chapters ago the book
last mentioned it. At rest one light is in focus: its name, its one-line identification (the view's own brief:
latest status, role or location, else latest fact) and its date, in dark ink on a lamp-lit card. A few others
carry names (5 on a phone, 10 on desktop); every other light is a point. Tap a light or name: it takes the focus
at once. Tap the focus (or pick from Find): the name stays under the eye and becomes the heading; the entry
text is there in the first frame; the light comes out of the fog to sit beside the heading while the camera
catches up behind. Put it back: the name returns, the lamp goes home still in focus.
**What moves and what it means.**
- Reach (~0.7 s for the name, ~0.95 s for the light, ease-out): the chosen thing coming forward. Nothing waits.
- Fly (drag, wheel, arrows, rail tap; inertia): looking further back. Names follow their lights and fade out
  before they reach the header or rail; re-chosen about 3 times a second while moving.
- Bookmark: lowering drops later lights and our own cached views (a fresh Wiki) at once; only survivors glide
  (1.2 s). Raising commits (saves) first; survivors glide, then what is new fades in. The number never counts.
- Reduced motion (or `?motion=reduce`): the same focus; every one of those jumps to its end.
**One clock.** The header pins "Finished N" (the saved bookmark). The rail's movable cursor says "Last mentioned
around C" for where the camera looks. Inside an unwritten stretch: "Finished 100 · Wiki through 90".
**Rail.** Written chapters share its width; each unwritten stretch is one short labelled break.
**Phone (390x844).** Header, then field, then rail. An entry starts just under the header and scrolls; the rail
hides while it is open. Desktop: the entry is a left column ending above the rail.
**Depth.** z = 6 x (1 + 0.62 ln(1 + back/6)), back = written chapters since last mention.
**Size means one thing.** Every light has the same world size, so size on screen is distance. Weight shows only
as brightness and as which names get a label. All labels are one size (16 px phone, 17 px desktop).
**Fog.** 22 (phone) / 30 (desktop) instanced banks from just behind the reader's chapter to the oldest lights;
each light is veiled by every bank in front of it (vertex shaders march the banks: 30 x 2 texture reads per
vertex, about 700 quads). With distance a glow spreads and dims and a core dims. The focus light is unveiled.
**Budget.** 4 draw calls (halos into a 1/2-res target, 1/3 on phones; banks; cores; fog pass). Instances = lights
in view (330 at ch 279) + 60 wake halos + banks. Names are DOM: at most 11 elements, moved per frame.
Not run on a phone; the capture browser draws WebGL in software, so its timings mean nothing.
**Without WebGL** (or `?gl=0`, the same code path): no fog is drawn; labels, Find and entries work.
**Frames.** 1 resting field with the focus; 2 camera deep, focus on a mid-depth light; 3 entry open; 4 Find open.
Demos: `?play=reach|back|fly|turn|lower`. turn and lower start from another bookmark and do not save.
**Cut in round 3.** The dotted gap enclosure, gesture captions, counting bookmark, flight-before-reach, day look.
**Faked or missing.** Fog is analytic noise banks, not a raymarched volume. Labels dropped at a re-pick fade.
No chapter pages, no index beyond Find, no settings.
**Borrowed.** Dark ground with glows is a named default; the ground is gray fog and the lights are the data.
