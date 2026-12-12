# Who Is This
Started from fog-volume. Kept the WebGL2 light transport and rebuilt the composition and reading loop.
Each light is one page. Depth z = 2.05 + 1.08 ln(1 + k / 3.4), with k the number of written chapters
strictly after lastSeen through the bookmark. Missing chapters are called out in words and add no depth.
First and last dates include mentions elsewhere. Only a fact about one page referring to another draws a tie.

## Reading
Touch the search field, type any part of a name, touch the result. Matching lights burn through the fog.
A shared spelling gets a joint first result with separate targets for each page. No identities are merged.
At 279 five exact spellings do this. The check requires the entire first group to equal the set of owners.
Tap lights directly or drag sideways for parallax. On desktop / opens search and Escape returns.
A dated card gives names, latest facts and one-touch access to the story as soon as the 760 ms flight starts.
Follow a labelled end or scroll the dated ties to bring a light into view and tap to follow.
Camera travel eases at both ends. The lens opens in transit and closes as the threads catch up.
On a chapter change only survivors can travel. The lower view replaces all words before it is drawn.
Reduced motion cuts to the destination. All readings and controls are ordinary text even without WebGL.

## Staging and limits
Frames stage the overview, a partial alias, arrival and a followed tie.
Plays stage lookup with a 1.2 s flight, ties over 2.06 s and rewind to 12 in 1.74 s.
Demos preserve the saved chapter. First visit has no entries. No sound, chapter pages or saved search.
Single scattering with extinction, a 64³ density texture and a 72 × 64 × 48 grid of diffuse light.
Three lamps at most cast shadow rays. No multiple scattering. Bright curves use point samples with soft kernels.
Finer ties use lines. At rest the overview limits background edges to 65 on phone or 132 on desktop.
Bearings are art directed for readable type. The overview labels up to five names on phone or eight on desktop.
Selecting a page draws its entire fan. Crowded hit regions resolve to the closest named pin first, then distance.
The SVG projection without WebGL is illustrative. Real GPU and iPhone timings unmeasured.

## Cost
Up to four draws for air, finish, point samples and lines. DPR up to 2, sides up to 4096, display up to 2.85 MP.
Motion adapts over 26k to 194k air pixels, 13 to 28 steps and two to four shadow samples.
Rest resolves at up to 480k air pixels with 47 steps and seven shadow samples. The sharpening is visible.
With play=lookup&timing=1 in SwiftShader, geometry through a blocking pixel read, no screenshot overhead,
phone median 21.0 ms over 59 moving frames, desktop 37.0 over 34. Peak vertices 9,596 and 30,815.
First draws took 581.5 and 410.3 ms. Final draws took 392.8 and 481.6 ms. No idle draw loop.
Software uses 13 steps in motion and 30 at rest. The device tiers use frame spacing to adjust cost.

## Borrowed
Deep blue leaves room for scattered light. Gold leads from the search field to the matches.
