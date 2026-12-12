# Fog of Memory: Then and Now (proof of concept, round 5)
A variant of Fog of Memory pass 4 (site/directions/fog-memory, kept as it is), rebuilt to the round-5 treatment.
**Loop.** Everything met is a light in fog; its depth is the covered chapters since the book last mentioned it
(an unwritten stretch costs no depth). At first light one relationship is already open: the most written-about
character active at the bookmark (near, under the thumb) and the far end of that character's earliest fact that
links exactly one other entry (a fact whose other end is less than a quarter of the sky's depth away is skipped,
so the two lights always sit at clearly different depths). The fact sits on a page of lit mist, in dark ink,
under its chapter as a dateline; thin wedges run from the page to the two lights (the page seen edge on). Under
the near name, in warm white on dark air, its standing role marked "Now" and its latest fact dated.
**Dark ink on light is then; light ink on dark is now.** Any line that is not a standing value wears its chapter.
**The reverse side.** Pull down on the sentence (or tap "Look into chapter N"): the type holds still, the edge
catches the light, the present sky turns about the ray, and the page opens into a cut. Inside is a smaller sky,
the book as it stood at the fact's chapter, built from `wiki.at(n)` with its own lights, depths and names, fitted
into the air the cut opens. The far light shows twice: a cold speck outside, near and hot inside, named with
its chapter. Moving sideways slides the two skies apart. The cut stays as left; "Back to N" closes it. The
arrows (or a sideways swipe) leaf through every fact on the tie, and the inner sky follows the leaf.
**Under the thumb.** Touch the near name: the sky dims and stills, its light becomes the dot by the heading, its
three latest facts are set newest first, then its last mention in another entry's fact. "Story so far" lands on
the latest passage; scrolling up goes back to the start, with a clean break at each unwritten stretch. An entry
with no facts of its own is its dated mentions, each with a door into that chapter's sky, and no empty story.
Find steps the page aside and puts the near character first: three touches to any story. Touch a ray's name and
its relationship becomes the page at the last fact the two share; the open ray's far name leads to its entry.
**Motion.** Turn (about 4 s): half a second of glint on the edge, then the cut widens while the far light's inner
copy rushes from the outer depth to a near hot light. Advance: one breath of stillness, names mentioned again
come forward, the rest fall back one layer per newly covered chapter. A rewind shuts the cut and redraws from the
lower view at once. Reduced motion: every change lands at its end state; a pull swaps straight to the open cut.
**Budget.** Two skies composited by one mask texture (the cut path at half CSS resolution, the same path the SVG
edges and fallback clip use). Per frame: 4 draws into the halo target (1/2 size, 1/3 on phones), 6 to the
screen; at most ~400 light instances per sky, <= 8 ray instances; the post pass reads 7 textures per pixel. The
inside degrades first: phones get 8 fog banks inside (12 on desktop) against 14 outside (16), and no inner ray
glow. The sentence is DOM text and never waits on WebGL. Pixel ratio <= 2, buffer <= 4096 px a side.
**Fallbacks.** Shader failure or a lost context (or `?gl=0`, `?glbreak=1`) hides the canvas; an SVG draws both
skies, the earlier one clipped to the same cut path, with real text for every name. `?motion=reduce` = the system
setting. `?probe=quiet` opens the opening's far end if it has no facts of its own (else the most-mentioned such
entry), chosen from the view. **Frames.** 1 first light; 2 the cut half open; 3 latest facts and story; 4 Find.
Plays: `?play=turn`, `?play=advance`. **Faked or missing.** Fog is noise banks, not raymarched volumes; the turn
rotates the present sky, it does not twist a sheet. Not run on a phone or a real GPU (the capture browser draws
WebGL in software). No "All connections" list; the last name read is not restored across visits.
