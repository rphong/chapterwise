# Fog of Memory: Loose Ends
Copied from fog-explore (same world, camera, fog and theme). Adds one idea: every question the book has raised
is a thread on its light. Open ones trail loose into the fog and fray; answered ones are drawn back to a short
stub tied in a small knot. A stranger reads it at a glance: loose threads are what the book has not explained yet.

## The questions (built at run time from the reader's view only; questions.js)
(a) Who is ...? A character whose name, for a stretch of chapters, is a description (a word in lower case other
than of, the, de, von and the like: "Gray-eyed inspector"). Raised where that name begins; tied off at the
chapter the view renames them. Answer: the new name.
(b) A status fact (characters and items) that leaves someone missing, at large, in hiding or fled ("Where is"),
not seen or unaccounted for ("What happened to"), or held ("What happens to"). A later status of the same kind
keeps the thread; any other status ties it off. Word lists in questions.js, restated in questions-check.mjs.
Open means unanswered as of the reader's chapter. Nothing is drawn or counted about answers to come: open
questions the book will and will not answer are built and drawn alike; a thread never points anywhere.

## What moves and why
Threads are fixed in the world like the lights: rooted at the light, leaning up and back into the fog (lean seeded
by the question), longer the longer it has stayed open (log of chapters since raised). Only tips sway, slowly,
a wave from root to tip, as if in moving air; fog and lights do not. A chapter that answers a question draws the
thread back and ties the knot (play=tie). Reduced motion: no sway, cuts. Old threads sink with their lights.

## Use
Hover a thread (desktop) or tap it (phone, second tap opens the light's card): its question, the chapter and the
fact that raised it; a knot gives the chapter and the answer. The light's own preview and card list its
questions. A few open questions are written at their frayed ends (4 desktop, 2 phone), and their threads are
drawn stronger. "N loose ends" (one control) dims the fog, the knots and every light without an open question,
writes up to 10 (phone 5) questions in the fog and lists all of them, newest first; choosing one flies to it.

## Budget and measures
fog-explore's draw plus thread points in the same pass: up to 116 + 4 x 26 samples per loose thread, 69 per
knot; 12,263 at 279 (49 loose, 23 knots). Frame 4 is the real page twice (two iframes), at chapters 11 and 12.
questions-check.mjs recomputes the questions independently at 12 and 279 and compares them with the page's
own thread buffer and list; it fails on a served copy with the held rule switched off. Numbers in NOTES.md.

## Faked or missing
Not run on a phone or a real GPU. The rules read the wiki's status and name slots only: a status the wiki never
updates keeps its thread loose whatever later chapters show (at 279: Fors's jailed partner). The check proves
the page follows the rules, not that the rules pick well. No per-chapter question pass written by hand.
