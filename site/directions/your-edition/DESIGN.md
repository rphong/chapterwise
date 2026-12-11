# Your Edition (concept sketch)

**Idea.** Each book in the library is the edition only this reader owns: a foil-stamped cloth cover that
nobody designed, drawn by the wiki from exactly what they have read, and unfinished exactly where they stopped.

**Signature.** One coil of marks wound outward from chapter 1 at the centre. Its loose end is the reader's
chapter, stamped with the number. The same book at chapters 12, 90 and 279: one system, three densities.

**The system (all from the view, nothing from the story).**
- One mark per entity, in order of entry, dropped onto the coil (accretion spiral, deterministic).
- Form = kind of thing (six abstract stroke families); symmetry, turn and twist = hash of the id.
- One stroke per fact known, filling rings from the inside out, so area is knowledge and a mark grows.
- One enclosing ring per other name it has gone by. Brightness = how recently the book mentioned it.
- A small gap between chapters; tiny numerals every ten chapters; unwritten chapters are a plain
  labelled stretch ("chapters 91-249 not written yet"). Cloth colour = hash of the book id.

**Frames.** 1 home: the edition at 279, large, with earlier states as a strip and the second book small.
2 the cover at 12, 90 and 279 side by side. 3 close view with marks named and the grammar. 4 the cover
swinging open onto the story so far.

**Technique.** Canvas 2D, seeded; foil as a shared radial gradient, deboss as an offset shadow; CSS 3D hinge.

**Rough or faked.** No WebGL material yet (flat-lit foil, no weave); marks repack when sizes change, so they
drift between chapters; scale is fitted to chapter 279; labels in frame 3 are placed crudely; no interaction.

**A full build would add.** A real foil and cloth shader with a moving light; a stable growth law to the last
chapter; a scrubber that re-strikes the cover through every chapter read; marks as live entry badges; print export.
