---
name: Previously On
colors: {paper: "#f2eadb", ink: "#221b15", blue: "#1d3d8c", gilt: "#ab6823"}
typography: {face: EB Garamond, phone: 19px, desktop: 20-26px}
motion: {flight: 620-1350ms, reduced: fade}
---

## Overview

**The bold move** is a flight through an engraving. The lights from a passage rise through
the other names. Their paths unfold from the subjects of the cited facts.
**Borrowed** from Atlas, an earlier design, are the chapter rings, paper and engraved stars.

## Layout

Previously On sets the recap's passages in a column in the left margin of the chart. On a
phone the column sits below the chart. The passage at the reading line holds the chart: its
names light up and the camera frames them. The header line runs through the range, with a
mark every 10, 50 or 100 chapters by its length, and a press on it goes to that chapter. A
tap on a name, a star or a tie opens a preview. While the column is open the chart takes no
drag, pinch or wheel; the × closes it.

## Motion

The camera arcs between different bearings and chapter depths. The hatching sits at
several depths inside the fog. It moves only with the eye. Reduced motion fades the scene.
The route uses whole sentences from rollups, blocks and notes in chapter order.
Between two passages the chart holds each for the first and last 30% of the way and hands
over in the middle 40%. A line joins the subject of a cited fact to a reference in it. A
tap on the line shows the fact. Which citations fit each sentence is an estimate from the
names and other words they share.

## Budget

One low resolution march, one composite and up to four draws for lights and ties.
At 390 × 844 the largest fog target is 215 × 465 with 24 steps. Pixel ratio caps
at 1.5 on phones and 2 elsewhere. At rest the renderer reuses the last frame.
Chapter 492 has 1,535 lights. Each passage brings forward the names it mentions and the
ends of up to four ties its cited facts state. An entry draws up to 32 recent ties plus
the one under the pointer.
Without WebGL the chart keeps its projection, names and ties but loses the hatching.
The phone layout is checked in a browser. Hardware performance remains untested.
