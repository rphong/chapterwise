# Face Down (concept sketch)

**Idea.** The book is a deck of 1,432 cards, one per chapter: what you have read lies face up on a lamplit table, dealt into piles of ten under their contents cards, and the rest of the book is one face-down block of identical backs, banded with the one number known about it.

**Signature moment.** The next card comes off the block and turns: its face is blank stock in the air and prints as it comes over, and the band's count drops by one. The thumb riffles the block's near edge: backs on top, blank stock beneath; a face does not exist until it is turned.

**Frames.** 1: the table at chapter 279: block banded "1,153 not turned", the fan 270-279 with 279 on top (number, title, summary, names), piles going away up the table, the white pile 91-249 "not written yet", 1-50 banded as one longer stretch. 2: the turn of 279 (staged from the reader at 278): card half over and half printed, band 1,154 struck to 1,153, the near edge riffled. 3: a name pulled from the top card (Azik): every card that mentions him slides out of its pile, and his cards come to the thumb as a column, newest at the thumb, his card with who he is at the head: the story so far, read in order. 4: the white pile fanned open: 159 cards, numbered and empty, between written 81-90 and 250-259.

**Technique.** three.js: cards as thin boxes with canvas-printed faces, piles as jittered stacks, one warm spot (shadows) against a cool fill. The reading cards in frame 3 are DOM over the scene, with a warm gold highlight behind the pulled name. Every word is the view's (titles, summaries, facts, names) or interface copy. Without WebGL or on a shader failure: the same piles as a flat list.

**Staged.** Frame 2 is the arrival of 279 drawn from data the reader at 279 already holds; the half-printed face is a mask on the printed face. Frame 3's choice of Azik is the page's, not a hand's. Thickness is honest in proportion (every card the same thickness) but thinner than real stock so the block is not a tower. No physics: a seeded layout with jitter. Each riffled edge lifts past the camera angle, with warm reflected light simulated on the blank underside. Live (no frame) draws frame 1 at the stored chapter with one DOM search slip at the table's edge (frames leave it out). With no chapter stored the deck lies uncut and asks where to cut it.

**A full build would add.** The turn under the thumb, printing in the half second it takes; a riffle with sound and per-card ticks; piles squaring themselves every tenth card; any name pulled from any card; packets lifted to jump.

**Borrowed.** A green card table and a serif: the theme sheet allows tarot and generic card imagery. The cloth is dark and cold so the lamp, not the felt, carries the warmth. Backs are a plain lattice, identical on every card, no emblem.
