# Fog of Memory: Explore
Copied from fog-lookup. Proves the fog of named lights is a place you move through, not a deck of poses.

## The world
Every light has one fixed 3D place per chapter. Depth keeps fog-lookup's rule: z = 2.05 + 1.08 ln(1 + k/3.4),
k = written chapters strictly after the last mention, through the bookmark. Across the plane each light starts
from a spot seeded by its id; lighter lights settle towards their strongest ties among heavier ones (a tie to a
small circle pulls harder than a tie to a hub), and a short repulsion keeps lights apart. The plane widens with
depth. Selecting, hovering and searching never move a light; one chapter on, lights barely shift (check.mjs).

## Controls
Desktop: drag pans; wheel or two-finger scroll goes deeper (older) or back; pinch too. Arrows/WASD pan,
PageDown/+ deeper, PageUp/- back, Home or "Back to now" returns to the start. Hover a light or its name (nearest
within 24 px): it brightens, its ties glow faintly, a preview sits beside it. Click opens the card.
Phone: one finger pans (also when it starts on a name), a pinch moves in depth, a tap previews, a second tap on
the light or the preview opens the card. Momentum with damping; rubber-band edges in x, y and depth.

## What moves and why
Only the camera: input, and flights to a chosen light (an arc that rises out of the fog as it crosses). Names
follow their lights every frame, fade in on approach and out behind the lens; the most mentioned are larger and
win where it is crowded; a name never covers another name or a more important light. Chosen ties draw outward.
A chapter change moves lights in depth and lets the plane re-settle; going back removes later lights at once,
so nothing past the new chapter lingers. Reduced motion: no momentum, flights cut, no twinkle.

## Steady fog
Density is world-space noise. Light is a world-space grid baked once per chapter from every light at its base
power, plus a fixed cool top light. No lamp follows the selection, no screen-space structure, no aperture pulse,
no chapter phase. One fog quality per device, chosen once at start from four timed frames, and the fog image is
reused while the camera rests, so rest and motion match. stability.mjs: selecting changes 0.00% of fog pixels
here against 71.46% in fog-lookup; a 40 px drag (positive control) reads 15.02% here and 18.10% there.

## Budget
One raymarch into a low-resolution target (60k to 400k pixels, 20 to 36 steps, no shadow rays), a composite,
one points draw, one lines draw; light grid 64 x 40 x 48 baked on the CPU per chapter; at most 30 DOM names.
Capture browser (software): fog frames 39 ms desktop, 30 ms phone; frames reusing the fog 16 and 6 ms.

## Faked or missing
Real-GPU and phone frame times unmeasured. Tier choice untested on real hardware. Lights do not light each
other's halos; no shadows in the fog. Bigger chapter jumps re-settle the plane (lights slide sideways).
