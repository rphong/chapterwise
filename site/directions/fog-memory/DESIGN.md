# Fog of Memory (sketch)
**Idea.** The wiki is a volume of gray fog you stand in, looking back down the book: everything you have met
is a named light, and its depth is how long ago the book last mentioned it.
**Signature.** First sight: a corridor of named lights receding into fog, warm and sharp near the reader,
cold and half dissolved in the deep; then one far light reached for, brought to the reader and opened.
**Frames.** 1 the field at the reader's chapter. 2 the camera moved deep, among lights last mentioned long
ago, names eaten by the fog in proportion to age. 3 the weightiest far light pulled to the reader along a lit
wake and unfolded into its entry (real slot facts and story-so-far text). 4 the same space at chapter 60:
fewer lights, other ones near; the light from frame 3 is marked, near then.
**Mapping (all from the view).** depth = written chapters since `entity.lastSeen`; size = `weight(e)`;
bearing = hash of the id; erosion, warmth and brightness = age. Sub-labels are `lastSeen`. An unwritten
stretch (`view.missing`) takes no depth: it is a plain dashed frame in the corridor and a hatched block on
the chapter line, both labelled as not written yet. Nothing is drawn behind the reader.
**Technique.** three.js (field.js layout, gfx.js drawing, main.js staging). Instanced billboards: scattering
halos into a half-res target, composited over an analytic fog (noise banks lit by the halo sum), then cores
and names at full resolution. Names are a canvas atlas drawn 1:1 and pixel-snapped; the shader erodes glyphs
with noise and lifts a blurred ghost above them.
**Rough or faked.** Fog is layered and analytic, not raymarched. Collisions drop names (light only) and can
nudge a bearing. Far and old lights are over-bright blurs after the one fix round (frame 2 is blobby). Entry
is DOM over a cleared pocket. The chapter line is not a control. No motion: four stills; live, only the fog drifts.
**Full build adds.** A true volumetric march; flying the corridor; scrubbing chapters so lights glide to new
depths; an animated pull that carries the name into the entry title; sound.
**Borrowed.** Dark ground with glows is a named default; here the fog and lamps are the data.
