# The Debrief (proof of concept, round 3, pass 2)

**Loop.** Everything on the page is a function of one number, the chapter. Turn it and the text changes
where it stands. Move the bookmark forward and the page you are on becomes the stage: the change plays in
place, from the old chapter's page to the new one, under one thin caption (what is happening, 2 of 4,
counts by kind, Skip). Playing out, skipping (Skip, Esc) and seeking all end on the same settled page.
**Pages.** `#/` the cast: everyone met, in order of meeting, one paragraph; wght 260 to 720 = `weight(e)`.
`#/e/<id>` one entry: name, "also called", standing (one sentence per slot), story so far.
**Cast as stage.** First one sweep: every non-held change in reading order inside 0.9 to 2.2 s (new names
write in at their own place, renames flash and swap, weights swell; over 60 arrivals they fade in blue
instead of opening). Then the top 4 by kind and `weight` get a beat of 2.6 s each, in place: the page
glides to the name, which swells up to 2.3x where it sits (the paragraph makes room), re-forms letter by
letter (shared letters travel, the rest fall or grow in blue), and settles back; a changed standing opens
a margin note under the name, struck and rewritten word by word, that closes again.
**Entry as stage.** One beat per changed line: the name re-forms (a two-line name closes to one), each
slot is struck and rewritten or written in or out, new story lines write in. An entry first met inside the
stretch arrives whole. Unchanged entry: the caption says so and gives the book-wide counts.
**Bookmark vs looking back.** Track = chapter 1 to the bookmark, scrubs live, views rebuilt locally with
`buildView` from fetched chapters. Only the blue +1 or typing a chapter moves the bookmark and fetches.
Touch: drags are tracked by pointer id on the window (capture when granted), so a finger can leave the track.
**Phone (390).** Bar under the thumb (52x48 steps, 44 px track); cast names 44 px tall. **Desktop (1440).**
Two columns; arrows step, / finds, Esc skips.
**Look.** Light page, one family (Newsreader), ink and one proofreader's blue.
**Technique and budget.** DOM text and Web Animations on one clock (`Reel`, engine.js) with timed cues
(caption, scroll) that also run on seek and skip. Scroll is an eased 650 ms rAF glide. Letter overlays sit
in em so a swelling name carries them; at most ~4x a name's letter count of spans per beat, one SVG goo
filter only while letters fly. Sweep: one animation per changed name (330 at most here), weight easing
dropped above 150. Not run on a phone yet.
**Frames** (reader 279, replay 10 to 12): 1 cast mid-sweep; 2 a rename re-forming in the paragraph;
3 an entry's status struck in place; 4 the settled entry at 12, "looking back from 279".
**Plays.** `advance` (10 to 12), `jump` (60 to 90), `whole` (0 to bookmark), `scrub`. Hook `window.__debrief`.
**Faked or missing.** Letter travel, not outline correspondence. Ranking is a heuristic. No chapter pages,
indexes or settings. Reduced motion (settled page at once, top changes marked blue, caption until Close) was
exercised by stubbing `matchMedia` in the strip browser, not by the real media query.
**Borrowed.** Light neutral page with one blue: proofreader's marks want a page you read, not a dark plate.
