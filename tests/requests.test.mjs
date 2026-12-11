// The request gate used by tools/capture.mjs. Each rule has a case it must pass and one it must flag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blockEnd, leaksIn } from "../tools/gate-requests.mjs";
import { planFetch } from "../site/core/gate.js";

const B = "http://localhost:5199/data/lotm";

test("blockEnd reads a block's last chapter from its path", () => {
  assert.equal(blockEnd(`${B}/b1/0055.json`, "lotm"), 55);
  assert.equal(blockEnd(`${B}/b10/0040.json`, "lotm"), 49);
  assert.equal(blockEnd(`${B}/b100/0100.json`, "lotm"), 199);
  assert.equal(blockEnd(`${B}/manifest.json`, "lotm"), null);
  assert.equal(blockEnd("http://localhost:5199/data/index.json", "lotm"), null);
});

test("the gate passes exactly what planFetch asks for, at every position", () => {
  for (const pos of [1, 9, 10, 55, 99, 100, 199, 279]) {
    const urls = planFetch(1, pos).map((p) => `${B}/${p.path}`);
    assert.deepEqual(leaksIn(urls, pos, "lotm"), [], `pos ${pos}`);
  }
});

test("positive control: one block past the reader is flagged", () => {
  assert.equal(leaksIn([`${B}/b1/0056.json`], 55, "lotm").length, 1);
  assert.equal(leaksIn([`${B}/b10/0050.json`], 55, "lotm").length, 1); // 50-59 reaches past 55
  assert.equal(leaksIn([`${B}/b100/0200.json`], 279, "lotm").length, 1);
});

test("no chapter set: any block is a leak; manifests are fine", () => {
  assert.equal(leaksIn([`${B}/b1/0001.json`], null, "lotm").length, 1);
  assert.deepEqual(leaksIn([`${B}/manifest.json`, "http://localhost:5199/data/index.json"], null, "lotm"), []);
});

test("another series' blocks are refused", () => {
  assert.equal(leaksIn(["http://localhost:5199/data/mini/b1/0001.json"], 279, "lotm").length, 1);
});
