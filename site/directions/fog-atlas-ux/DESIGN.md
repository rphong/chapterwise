# Fog of Memory: Atlas, audited
fog-ui-atlas with the fixes of a hands-on UX audit (`design/audits/atlas-ux-audit.md`). The world, the fog,
the depth rule, the rings, the engraving and the controls are the Atlas's; what changed is below.

## Marks and words
Each kind of entry has its own mark, as a star atlas keys stars, clusters and nebulae: a character is an ink
star (rays when heavy), a group a ring of six dots, a place an open square, an event an open circle, a concept
an open diamond, an item a solid triangle. Size and ink still give weight and depth. A key under the title
lists the kinds in the reader's view, one word each, in place of the legend sentence. No caption under names
at rest; a search hit shows the spelling it matched when that is not the entry's name. The first ring on
screen reads "Last mentioned by 270", the others only their chapter. The chapter the view looks back to rides
on the scale's mark in place of the readout sentence. A magnifier stands for the index. The hover note leads
with the entry's role; the card names the kind beside the chapters.

## Ties
No standing network, and pointing draws no ties. Choosing an entry draws its 8 most recent ties (4 on the
phone) among those whose far end will lie in the open part of the screen once the camera arrives; only those
ends brighten and get names. On the phone the card often covers every far end; then no line is drawn, and the
card's tie list has them all.

## Where you are, and coming back
The dot in the Now button's circle is the view's place across the chart, on the rim at an edge. Closing an
entry or a search flies back to the view it was opened from, unless the reader moved the view meanwhile; the
names it brought in go and the displaced ones take back their sides. Names under the hover note are hidden
where they stand. The camera stops 1.45 units before the oldest lights, so the deepest view still has names.
On the phone a second tap opens the previewed entry only when its light is the nearest to the finger.

## Budget
As fog-ui-atlas, less the hairline network (up to 260 lines) and the fan of every tie on hover (up to 457
curves). The mark shapes cost a few instructions per point in the ink pass.

## Faked or missing
- The rings still read as zones, and close stars keep an engraved circle the key does not explain.
- Ties are ranked by their latest fact; how many facts back a tie is not drawn. Of the 8 drawn in the lookup
  play, 4 far ends get a name; the entry's own name and neighbours crowd out the rest.
- Without WebGL a character is a plain dot; the key draws it with rays.
- After three lookups in a row, 1 or 2 names can come back that were not there before.
- Not run on a phone or a real GPU; timings come from the software capture browser.
