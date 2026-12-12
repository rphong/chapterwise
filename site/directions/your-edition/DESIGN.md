# Your Edition (proof of concept, claude-opus-5-5, round 2; built on the round-2 sketch)

**The loop.** The home page is your library. Each book is a cloth cover with one coil tooled blind into it, wound
out from the centre to the book's last chapter (the public total). What you have read is struck in foil: one bar
per person, place or thing met, standing across the gilt line at the chapter it entered. Set the chapter you have
finished and the cover is struck again. Beside it (under it on a phone) a list names what your last chapter
added, each with a thin leader to its mark and one tap from its card. Find a name: its mark lights.
**The growth law (`law()` in main.js).** Chapter c ends at area fraction (c/total)^0.5 of the disk on a coil of
fixed pitch: a chapter's place depends only on c and the total, never on the reader. Marks first met in chapter
c share its arc in order of entry; a bar's half-length is log2(1 + facts), capped under half the pitch.
`?check=law` rebuilds the cover at chapters 1, 12, 90, 260 and compares every shared mark with the reader's
(0 moved); `&control=1` fits the scale to the reader, as the sketch did, and must fail (621 moved).
**What moves and what it means.**
- *The strike* (signature). The camera goes to the loose end (0.48 s), then follows it. Everything before the
  last three written chapters is travelled fast (0.7-2.3 s, unwritten chapters at a tenth of the pace, their
  stretch labelled "not written yet" along the line) with the camera pulled wide over the whole struck disk;
  it closes in again for the last three written chapters, pressed slowly (0.65-1.8 s each, by how many marks
  they add): each mark flashes white-hot as it is pressed and its name tag arrives beside it. Then a 0.5 s hold
  and a 1.1 s pull-back to the whole cover, during which every mark that grew anywhere glows once.
- *Light and tilt*: the board turns up to 3 degrees toward the light (CSS turn of the same object plus the
  shader's normals), so foil catches and blind tooling shows its walls. Desktop: the pointer. Phone: a slow
  travelling light, plus the device's tilt if the browser sends it without asking (no permission is requested).
- *Lustre*: bright foil = mentioned in the last few written chapters; dull = not for a while.
- *Look closer*: tap/click zooms 3-4x (380 ms ease-out), drag pans, wheel zooms. Going back lifts foil (0.9 s).
**Phone.** Find at the top, cover full width, then the list with leaders in a left gutter lane (upper items on
outer lanes, so none cross), then the 48 px stepper. The card keeps its mark in the upper third, above itself.
**Desktop.** Cover left at full height, the list beside it, Find, the book, stepper and shelf on the right.
**Budget.** One WebGL1 context, one quad, one draw call a frame. One RGBA mask texture at cover size x DPR
(capped at 2; about 732x1098 on a phone), redrawn and uploaded only while a strike, zoom or glow runs. Shader:
5 mask taps, 3 weave evaluations, 3 value-noise taps, Blinn-Phong. Idle, the light and tilt keep a rAF loop
running (battery not measured). Not run on a phone: the capture draws WebGL in software.
**Frames.** 1 home at 279 settled. 2 the strike 12 to 279 at 30% of its time. 3 zoomed, card of the entity with
the highest `weight`. 4 Find, two letters typed. **Plays.** `?play=strike`, `?play=one`, `?play=light`;
`?from=N` strikes from N to the reader's chapter as a returning reader; `?flat=1` draws without WebGL;
`#/e/<id>` selects a mark.
**Faked or missing.** The stored last-shown chapter (localStorage) is read by the same code path as `?from=`,
but that storage read itself is untested (the tools clear storage). The end-shape legend lives only on the card.
Unread coil is blind tooling: it encodes the public chapter total and nothing else. Entering a book opens the
plain book page (`bookHref`). **Borrowed.** Fraunces and Newsreader only; cool grey ground, not cream.
