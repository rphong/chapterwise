# What the recording can establish

From the project root run `node site/directions/score-voices/proof.mjs`. It rebuilds
`audio-results.json` from the gated chapter 279 view in Chromium. Each test uses the page's
composer, synthesizer and playback scheduler. OfflineAudioContext records at the 24 kHz
source rate, before any output-device resampling. The results below are from that run.

## Could the player be picked back out?

A part here means one audible voice in one chapter. The 120 written bars give 1,500
parts for 330 distinct voices. Each test starts with the recorded solo and ensemble.
The recording of the ensemble with that player removed is a negative control.
All three recordings pass through two high-pass sections at 320 Hz and two low-pass
sections at 4,200 Hz. This deliberately removes much of the bass and upper air.

For each attack take 4,096 samples starting at its scheduled onset. Find the highest peak
in the windowed solo spectrum in bins 54–719. The mix needs a local maximum within one bin
(5.86 Hz), at least 2/5 of that amplitude and 1/7 of the largest mix peak.
Also project the filtered mix onto the filtered solo waveform. Require a coefficient between
1/2 and 3/2 and cosine similarity above 12/100. These are amplitude and correlation gates.
Counts below use both tests. The same decisions run against the muted recordings.

| Source | Both tests passed | Passed after removal |
|---|---:|---:|
| Full note | 1,458 / 1,458 | 0 / 1,458 |
| Mention | 1,028 / 1,033 | 0 / 1,033 |
| Chapter 279 alone | 21 / 21 | 0 / 21 |

Spectral matching alone also flagged 27/2,491 absent attacks. The joint test recovered
every attack in 1,495/1,500 parts. All 330/330 voices, including the 42/42 heard only as
mentions, had at least one completely recovered part. The five misses are recorded by chapter
and zero-based beat in the JSON. The composer was iterated against this book. This is an
in-sample diagnostic with the exact solo and a known clock. Human recall is a different test.

For timbre, use the first five in-band harmonic neighbourhoods and four short energy windows
of each filtered solo attack. Normalize both groups. The nearest example from a different
voice with the same articulation and feature length gave the right colour on 2,486/2,491
attacks. Written pitch locates the harmonics. This tests the eight timbres in isolation.
A listener still has to remember a line through the other instruments and long silences.

## Did the performance change?

Every solo choice is scheduled and rendered again. Compare the second pass sample for sample
against a separate ensemble-only render. There were 0/146,527,200 changed samples.
The loudest ensemble peak was 0.246001 rounded up, relative to a clipping level of 1.
For each player subtract a fresh render with the player omitted. The largest absolute
sample difference between the recovered contribution and actual solo was 1.49e−8.
Measure the contribution peak from each onset up to the next on that part. None of
2,491 peaks exceeded the written ceiling. Maximum measured peak / ceiling was 0.99999924
rounded up. A deliberately doubled player measured 1.999998 times its ceiling.
The first solo matched itself and removing that player changed 52,546 samples.
The 119 bars also present one chapter earlier retained their pitch, colour, timing and dynamics.

## Page checks

Run `node site/directions/score-voices/check.mjs` from the project root. It uses the capture
viewports and browser, enters through the chapter form, and starts playback with a real click
or tap. Each viewport recorded 440 animation frame intervals during the two passes.

| Viewport | Median | 95th percentile | Longest |
|---|---:|---:|---:|
| 390 × 844 at 2× | 16.7 ms | 16.7 ms | 16.8 ms |
| 1440 × 900 at 1× | 16.7 ms | 16.7 ms | 50.0 ms |

An earlier desktop run had one 199.9 ms interval. Timing can vary under load.
These are browser frame intervals. Real GPU and iPhone performance remain unmeasured.
Across nine sampled states per size, the smallest enabled target was 44 px, smallest measured
type 16 px and minimum nominal foreground/background contrast 5.85 to 1. This compares CSS
colours before the paper texture. Find, first result, Story so far took three taps.
The phone sweep visited all 330 entries and 120 written chapters. It found no horizontal
overflow. The least space from the end of the opening fact to the controls was 21.18 px.
Other notes and long passages can scroll. The sweep expanded 1,432/1,432 supporting notes.
Of these, 197 came from another subject where the current voice had no cue.
Reduced motion and the small fixture are exercised too.

The capture CLI also tries to write the shared gallery. Loading `scope.cjs` with the Node
preload option skips that single write. It leaves the screenshots, history and gate intact.
