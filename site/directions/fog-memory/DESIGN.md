# Fog of Memory (proof of concept; pass 4: the stars connected)
**Loop.** Everything you have met is a light in gray fog; its depth is how many written chapters ago the book
last mentioned it. Lines join what the book's facts join. At rest one light is in focus (name, one-line
identification, date, how many ties) and its ties are lit; its tied neighbours carry the few names on screen
(5 phone, 10 desktop). Tap a light: it takes the focus, and if you walked along a tie the card says what joins
the two. Tap the focus (or pick from Find): the name stays under the eye, becomes the heading, and the light
comes to sit beside it with its threads still running back into the fog.
## Pass 4: constellations
- **A tie** is made by a fact about one thing whose text links another (`[[id]]`), only facts up to the
  bookmark in the reader's view. Strength: how many facts make it (log, 1..8). Age: written chapters since the
  latest fact renewed it, on the lights' own depth scale; recency = exp(-age/30). At most 3000 ties, strongest
  and most recent first.
- **Ties live in memory.** Each end is hazed and veiled at its own depth, so a tie into an old light fades into
  the fog along its length; old ties are dim and cool, recently renewed ones warm. A thing tied to almost
  everything has its resting ties dimmed (3/sqrt(degree)) so it does not hide the other constellations.
- **Lit ties** (the focus's) are brighter, wider and amber, a bead of light runs out from the focus along each,
  and they are also drawn wide into the halo target, so their light scatters on the fog banks. Groups and
  places become visible hubs: a group in focus lights its members.
- **A lit tie shows its facts**: tap it (phone) or hover it (desktop) for a card with up to 3 facts, newest
  first, and the chapter of the first. An open entry ends with "What ties it to others, latest first".
- **Moving the bookmark** rebuilds the ties from the new view: lowering hides every tie until the lower view is
  in; on a raise new ties arrive with their lights.
- **Watch it form** (`?play=form`, or the header button): the sky builds from chapter 1 to the bookmark in
  4-12 s. It uses only the reader's view: each light appears at its first chapter and sinks as later chapters
  pass; each tie appears with its first fact and brightens when renewed. Header stays "Finished N"; the rail
  cursor says "The sky after chapter c".
- **First visit** (no chapter set): an anonymous sample sky (seeded lights and threads that stand for nothing,
  no data) surrounds the chapter question, with one paragraph saying what the page is.
- **Put-back fix**: the dark backdrop under an open entry is its own layer that fades out (0.35 s) instead of
  leaving with the entry at the end of the motion.
## Real devices
Every shader's compile and link status is checked (three.js `debug.onShaderError`); a failure, or a lost
context, hides the canvas and the page carries on as with `?gl=0` (labels, focus, Find, entries; a header note
says the fog cannot be drawn). `?glbreak=1` breaks one shader on purpose to prove that path. Pixel ratio is at
most 2 and the drawing buffer at most 4096 px a side; the halo target is 1/2 size (1/3 on phones); the noise
texture is 256 px. Geometry is disposed whenever the sky is rebuilt. WebGL2 is assumed (three.js 0.185).
Vertex shaders read 60 vec4 bank uniforms and sample a texture (WebGL2 guarantees 256 and 16).
## Kept from earlier passes
One clock (header pins "Finished N"; the rail cursor is the movable label). Unwritten stretches are a labelled
break on the rail. Reduced motion (or `?motion=reduce`): same focus, every motion jumps to its end, no
time-lapse. Frames: 1 resting sky with the focus's constellation lit; 2 camera deep, focus on a mid-depth
light; 3 entry open, threads leaving the heading's light; 4 Find open. Demos `?play=reach|back|fly|turn|lower|form`.
## Approximated or missing
Fog is noise banks plus a per-vertex veil, not a raymarched volume; ties are screen-space quads, not lit
filaments; the time-lapse keeps each light's final bearing and moves only its depth. Not run on a real GPU or
phone here: the capture browser draws WebGL in software, so timings and real-GPU failures are untested beyond
the forced-failure check.
