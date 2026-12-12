# Fog of Memory, Volume
Built from scratch. One shared fact hangs between the most written-about active character
and the other end of their earliest single-reference fact. The two sides of the lens are one tie.
A branch carries the date of its displayed fact. The ends of the open tie give last mentions.
Depth counts written chapters since that mention, with logarithmic compression. Gaps add nothing.

## Reading
Touch a name for its latest facts, then Story so far. Find adds one touch and searches aliases.
The connections list puts any tie on stage. Arrows step through its facts in chapter and source order.
Drag across the fog for parallax. Pull the sentence down and stop anywhere, or tap to open it in 1.85 s.
The eye shifts from the plane of the sentence into the chapter behind it. Both dates remain visible.
Touching either copy reads through the bookmark. The earlier lights and their labels use their own view.
On desktop use the same controls, / for Find, arrows for facts and Escape to return.
Advancing moves lights to new depths in 2.22 s. Lowering clears the later view before loading.
Travel eases at both ends with a cubic smoothstep. Reduced motion goes straight to the destination.

## Real and approximate
One WebGL2 volume. A 64³ noise texture feeds a warped density field shared by camera and shadow rays.
The march integrates extinction and single scattering, with up to three direct lights and a cool sky.
Other lights and fibres illuminate the fog through a 72 × 64 × 48 grid. No multiple scattering.
A filament is sampled along a 3D curve. Each sample receives light and loses it to intervening fog.
Round kernels approximate its cross section. Thin-lens rays focus the air, analytical blur discs the sources.
The DOM stays sharp. A raster approximation of the sentence shadows the air. The display has one physical focus.
The earlier sky opens by displacing density and lights. Bearings and the hollow are composed for legibility.
Only a subset of ties is drawn. Names yield to text in crowded areas. Find reaches the whole view.
Shader or context failure leaves live text and an SVG projection. No saved last tie, tilt sensor or chapter pages.

## Staging and cost
First visit uses just the two ends of an anonymous aperture. Frames 1–4 show the opening, earlier sky,
latest facts and Find. Plays turn, advance and parallax stage real controls without saving a chapter.
Turn slows to 3.1 s. Advance starts up to eleven covered chapters back. Nothing animates at idle.
Three draws per frame. DPR ≤ 2 and sides ≤ 4096. Motion adapts over 13–32 steps and 2–4 shadow samples.
Settled hardware budget up to 480k fog pixels and 47 steps. Real GPU and iPhone timing unmeasured.
SwiftShader used 13 steps in motion and 27 at rest. With ?play=turn&timing=1, geometry through readback,
phone median 36.0 ms over 85 moving frames, desktop 59.0 ms over 52. First frames cost 256.1 and 392.6 ms.
Peak point samples in that turn were 15,652 and 32,465 respectively. The final resolve can visibly sharpen.

## Borrowed
Blue-green shadows leave headroom for light. Warmth marks recent mentions. Newsreader keeps long lines calm.
