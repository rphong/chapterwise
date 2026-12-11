# The Atlas (concept sketch)

**Idea.** No pages: the whole library is one sheet under one camera, and each book is a disc that fills with
ink from the centre outward as you read, so the edge of the ink is the true edge of what you know.

**The geometry (the mechanic).** Every chapter owns a ring of equal area. Distance from the centre is the
chapter you first met a thing in; bearing is what it appeared with in that chapter. A thing is placed once,
from that chapter's data alone, and never moves: reading on only adds rings. The outer hairline is the last
chapter of the book (the one thing known about the future); between it and your chapter the sheet is bare.

**Signature.** One unbroken fall from "my library" to a single sentence about one person. The same sentence
is called out in frame 1 with how many times too small it is to read from there.

**Frames.** 1 library altitude, sheet seen at a tilt: both books at true relative scale (area = chapters).
2 one book: regions and names, the dashed band the wiki has not written yet, the magenta line at your
chapter. 3 one region (the most-written person met in the latest stretch): its facts set into the ground in
columns. 4 the sentence, large, under the chapter it came from.

**Technique.** Canvas 2D, one draw function, one projective camera (tilt falls to zero as it descends);
incremental first-fit layout in polar coordinates; text fitted to each region by binary search.

**Rough or faked.** Regions are discs, not the weighted cells intended. Labels are upright, not set on the
ground. No links, no flight animation, no chapter summaries in the ground text (frame 4 shows the summary in
a caption). Bearing uses only the first chapter's co-mentions. Region text is laid out only when near.

**A full build would add.** A power diagram on the fixed sites so regions swell with what the wiki knows;
ground-set type at every scale with real level of detail (tone, greeking, words); links that fly the camera;
a chapter ruler on the frame edge that stops at your chapter; WebGL text for a 60 fps descent.
