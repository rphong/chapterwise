---
name: Previously On
colors: {paper: "#f2eadb", ink: "#221b15", blue: "#1d3d8c", gilt: "#ab6823"}
typography: {face: EB Garamond, phone: 19px, desktop: 24px}
motion: {flight: 1600ms, reduced: fade}
---

## Overview

**The bold move** is a flight through an engraving. The lights from a passage rise through
the other names. Their paths unfold from the subjects of the cited facts.
**Borrowed** from Atlas, an earlier design, are the chapter rings, paper and engraved stars.

## Layout

A short passage sits in the left margin of the chart. On a phone the margin folds below
the lights, with playback controls at the thumb. A tap opens a preview. A drag, pinch or
scroll leaves the camera in the reader's hands until they press Resume.

## Motion

The camera arcs between different bearings and chapter depths. The hatching sits at
several depths inside the fog. It moves only with the eye. Reduced motion fades the scene.
The route uses whole sentences from rollups, blocks and notes in chapter order.
The slider has one mark per piece. A line joins the subject of a cited fact to a
reference in it. A tap on the line shows the fact. Which citations fit each sentence
is an estimate from the names and other words they share.

## Budget

One low resolution march, one composite and up to four draws for lights and ties.
At 390 × 844 the largest fog target is 215 × 465 with 24 steps. Pixel ratio caps
at 1.5 on phones and 2 elsewhere. At rest the renderer reuses the last frame.
Chapter 492 has 1,535 lights. The tour brings up to three forward on phones and
four on desktop. An entry draws up to 32 recent ties plus the one under the pointer.
Without WebGL the chart keeps its projection, names and ties but loses the hatching.
The phone layout is checked in a browser. Hardware performance remains untested.
