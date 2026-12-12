# In Confidence (sketch, book)

**Idea.** One person's entry, and a switch that asks who is looking: read it as You and you get every name and every line to your chapter; read it as someone in the story and the page folds itself down to what that person shares with them, under the names that person uses.
**Signature.** Throw the switch from You to Audrey Hall: the heading's six names fold shut like slats until only The Fool, Mr. Fool and The World stand, the page tints to her colour, and his record closes into a blind of hairlines with her 41 pages left open in it.
**Frames** (reader at lotm 279; subject = the heaviest character, Klein Moretti):
1. You: the stack of six names with the chapter each was attached; beside each name, the people whose own pages use it; the Read-as switch; latest lines and the story so far.
2. Mid-switch to Audrey Hall: three names folding, three staying; latest lines turning edge-on; her shared pages starting to open; the tint arriving.
3. Audrey Hall's view: her three names for him; 41 open lines; 420 folded to hairlines in place, with 91-249 marked "not written yet".
4. Face to face: The Fool / Mr. Fool / The World opposite Justice / Miss Justice, their shared pages between them as a dialogue (his pages left, hers right), and in small ink what you call them.
**Technique.** DOM text only. Every name and every line is a slat with a front face (text) and a back face (the knower's colour), turned with CSS 3D rotateX and shaded by angle; a closed slat collapses to a 1 px hairline. One function maps a progress value to every slat's angle and height, so frame 2 is that function frozen at t = 0.55 and the live page animates it. Knower colours come from a hash of the id (an abstract mark, not an emblem). Fraunces for names, Newsreader for text.
**Staged (the wiki does not record who was shown what).** Rules in `model.js`, run on the reader's view only:
- A text *names* someone if it is about them, links them, or writes out one of their names (whole words).
- Open lines for a knower = the concept's first-version rule: facts whose text names both. Labelled on screen as pages that name both, not as knowledge.
- A knower's names for him = his names written in pages *about the knower* (the words on the page beat link labels). None found = "no name written".
- Knowers = characters and groups with shared pages, most shared first; his own other identities excluded.
The concept's "shown not to know" band has no first-version rule, so it is not staged; everything not shared is one folded band.
**Rough.** No Cast search (a plain list), no reduced-motion path yet, story so far only in the You view, face to face is a frame only (no live control reaches it yet), the frame-2 choreography is hand-timed.
**Full build.** A per-chapter annotation pass written without hindsight (told / present / shown not to know) replacing the shared-pages rule; three bands; the switch as one thumb gesture; a dated line when new chapters change who knows what.
