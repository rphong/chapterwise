# Fog of Memory: Lantern
Copied from fog-explore. You carry a lamp into the fog, and the controls are the lamp. Same world: every name the
reader has met is a light with one fixed place per chapter; the longer since the book last mentioned it, the deeper.

## Controls
Desktop: the pointer is the lamp (a small steady flame; the arrow is hidden over the fog). Where it hangs the fog
glows amber, names inside its pool turn bright and gain their "last in" line, and the light nearest its centre shows
its calling card beside it; a click opens the full card. Holding the button and dragging carries the lamp and the
view together; let go and the fog glides on under the lamp. Before the pointer arrives the lamp rests right of and
below the centre, off the crowded middle.
Phone: the lamp hangs at a fixed point a little below mid-screen, above the resting thumb. One finger drags the fog
past it (also when the drag starts on the card); whatever drifts into the pool above the card previews itself just
below the lamp, inside the thumb's reach; tap the card to open it. Tapping another light glides it into the lamp.
Depth: a brass and iron gauge on the right edge, marked in chapters, "Now" at the top. Drag its slider or scroll and
the lamp sinks through the fog with the view. "Now" (or Home) brings both back up.
Search, chapter dial and card keep fog-explore's routes: "Who is this again?" is search, a few letters, a tap.

## What moves and why
Only what the reader moves: the lamp (a short lag, as if carried), the camera (drag, glide, scroll, flights to a
chosen light), the gauge slider with the depth. Names fade in as the lamp reaches them. No twinkle, no flicker.
Reduced motion: the lamp follows at once, flights cut, no glide.

## The fog
World-space density and a light grid baked once per chapter, as in fog-explore, but lit like gaslight in fog: each
light casts a warm pool into the fog (amber only when recent; warmth falls off steeply with depth, so old ones are
dim and cold), and a cold gray moonlight falls from above on the tops of the banks. The lamp is a separate term: the
march stores, per pixel, how much fog lies near the lamp's depth; the composite lights that fog inside a pool that is
exactly zero past its rim. So the base fog never changes with hover, selection or search, and the lamp changes only
the fog in its own pool, only when the reader moves it (stability.mjs: 0.00% outside the pool).

## Theme
Gas-lamp amber against cold gray fog; one period serif (Old Standard TT); calling cards in ivory with a gilt rule;
brass and iron for the gauge, the search plate and the chapter dial. No ornament beyond that.

## Budget
One raymarch only when the camera moves (software GL in the capture browser: 400x250 fog target, 24 steps); the
lamp adds one analytic term per march step and is drawn in the composite every frame. One points draw, one lines draw.

## Faked or missing
Not run on a phone or a real GPU (capture browser only). Lamp light casts no shadows; the flame is a drawn shape.
