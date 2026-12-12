# Night Crossing (sketch) — concept by gpt-6.3-astra, drawn by claude-opus-5-5

**Idea.** The wiki's one unwritten stretch is a night river; a name written on both banks is the only way across,
and the river shows the other bank's words: the lettering on the quay wall reads one chapter, its reflection another.

**Signature.** A gaslit brick frontage carries the chapter 250 fact about Dunn Smith (real DOM text). Directly
under it, wavering in the water, the reflection reads the chapter 89 summary that last named him.

**Frames** (reader at 279; banks, names, chapters and passages all computed from the view):
1. Facing this bank across a broad river. Its wall reads "Chapters 250–259"; the reflection reads "Chapters 81–90".
   "Chapters 91–249 not written yet" lies in clear water. The five names written on both banks sit on the landing.
2. Dunn selected. Wall: chapter 250 fact (DOM). Water: chapter 89 summary (canvas texture sampled by reflected rays).
   Landing: his two latest facts (260, 250) and Story. Finished 279 stays outside the scene.
3. Halfway: looking down the river, the bank left behind on one edge, the bank ahead on the other, each meeting
   its reflection; the centre holds only the coverage notice.
4. Landed: the far harbour stands up; the wall now carries the chapter 89 summary as DOM, the 250 fact is in the
   water. His story so far opens to the right (desktop) or rises from the landing (phone).

**Technique.** three.js, two full-screen passes. Pass A (half resolution): ripple normals and fresnel from noise on
the water plane. Pass B (full): analytic ray cast per pixel against water, quay walls, landing and two harbour sets
(seeded canvas silhouettes of brick, iron, gas lamps); water pixels reflect the ray and sample the harbour canvas
and the opposite passage's canvas texture where the reflected ray meets the wall. No mesh, no idle motion.

**Rough / faked.** The reflection is real sampling, but the passage texture is set so the water reads right way up
(a true mirror inverts the glyphs; `?mirror=1` shows that, and it is still readable). Ripple slope along the line
of sight is damped to 0.3 so lines do not shear. Harbour sets are 2D silhouettes on planes. The crossing gesture is
not wired; frames are staged. No Find. Measured at 279: 28 characters on 81–90, 33 on 250–259, 5 on both.

**Full build.** Drag the waterline to cross with the reflection lifting into DOM at the line; per-name pairs of
passages; Swap banks button and static quotations for reduced motion / no WebGL; Find for everyone else.
