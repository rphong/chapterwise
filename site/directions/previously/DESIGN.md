# Previously (concept sketch)

- **Idea.** The refresher is a film nobody directed: an algorithm cuts the reader's last ten chapters into
  shots, and the set is the wiki's own page laid out as a landscape, with the names it mentions standing on it.
- **Signature.** A name the height of a building, backlit, standing on a plain made of the text of its own
  chapter, its long shadow running toward the lens; under the picture a scrub bar whose timeline is chapters 270-279.
- **The camera only looks back.** Later chapters are nearer the lens; what is unread is behind the camera,
  never drawn and never downloaded. The reader always stands on blank page.
- **Frames.** 1 NAME: the heaviest newcomer of chapter 270 and the fact that introduces it. 2 BEAT: a macro
  shot down onto the page, one sentence of a chapter summary in full ink. 3 PAIR: the two names of one sentence
  as a gate with the light between them (on a phone one stands on the other). 4 HERE: the page ends at the
  reader's chapter; "You are here" is painted on blank floor and the cast of the stretch recedes behind it.
- **Direction as an algorithm (real, rough; cut.js).** Lead = heaviest entity. Per chapter the summary sentence
  that names the most (new names count double) is staged; a newcomer with weight >= 8 gets a NAME shot; a
  staged sentence with two characters becomes a PAIR. Shot lengths give the timecode; every tick is a cut.
- **Technique (scene.js).** DOM 3D transforms: real text, one orbit camera, CSS blur and a tilt-shift backdrop
  blur for focus, opacity for haze, SVG grain. Fraunces for names, Newsreader for sentences.
- **Rough or faked.** Stills only: no motion, no scrubbing; "Just the text" is inert. Light and shadows are
  set per shot, not computed. Which four shots are shown is a fixed rule. 0:41 runs a second over the brief.
- **Full build.** WebGL type (real lens blur, light through letters), one continuous dolly-back with cuts, text
  printing onto the page as the camera retreats, a length that adapts to how long the reader was away.
- **Borrowed.** Letterbox bars and a video scrub bar: they are what says "film" in three seconds.
