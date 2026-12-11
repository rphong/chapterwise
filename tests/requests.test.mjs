// The request gate used by tools/capture.mjs. Each rule has a case it must pass and one it must flag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blockInfo, leaksIn } from "../tools/gate-requests.mjs";
import { planFetch } from "../site/core/gate.js";
import { parseRoute, href, bookHref, homeHref, seriesFromUrl } from "../site/core/routes.js";

const B = "http://localhost:5199/data/lotm";

test("blockInfo reads a block's series and last chapter from its path", () => {
  assert.deepEqual(blockInfo(`${B}/b1/0055.json`), { sid: "lotm", end: 55 });
  assert.deepEqual(blockInfo(`${B}/b10/0040.json`), { sid: "lotm", end: 49 });
  assert.deepEqual(blockInfo(`${B}/b100/0100.json`), { sid: "lotm", end: 199 });
  assert.equal(blockInfo(`${B}/manifest.json`), null);
  assert.equal(blockInfo("http://localhost:5199/data/index.json"), null);
});

test("the gate passes exactly what planFetch asks for, at every position", () => {
  for (const pos of [1, 9, 10, 55, 99, 100, 199, 279]) {
    const urls = planFetch(1, pos).map((p) => `${B}/${p.path}`);
    assert.deepEqual(leaksIn(urls, { lotm: pos }), [], `pos ${pos}`);
  }
});

test("positive control: one block past the reader is flagged", () => {
  assert.equal(leaksIn([`${B}/b1/0056.json`], { lotm: 55 }).length, 1);
  assert.equal(leaksIn([`${B}/b10/0050.json`], { lotm: 55 }).length, 1); // 50-59 reaches past 55
  assert.equal(leaksIn([`${B}/b100/0200.json`], { lotm: 279 }).length, 1);
});

test("no chapter set: any block is a leak; manifests are fine", () => {
  assert.equal(leaksIn([`${B}/b1/0001.json`], {}).length, 1);
  assert.deepEqual(leaksIn([`${B}/manifest.json`, "http://localhost:5199/data/index.json"], {}), []);
});

test("each series is gated by its own chapter (a home page shows several books)", () => {
  const mini = "http://localhost:5199/data/mini";
  const pos = { lotm: 279, mini: 2 };
  assert.deepEqual(leaksIn([`${B}/b1/0279.json`, `${mini}/b1/0002.json`], pos), []);
  assert.equal(leaksIn([`${mini}/b1/0003.json`], pos).length, 1);
  assert.equal(leaksIn([`${mini}/b1/0001.json`], { lotm: 279 }).length, 1); // a book not started
});

test("routes parse and round-trip", () => {
  assert.deepEqual(parseRoute(""), { name: "recap" });
  assert.deepEqual(parseRoute("#/"), { name: "recap" });
  assert.deepEqual(parseRoute("#/e/klein-moretti"), { name: "entity", id: "klein-moretti" });
  assert.deepEqual(parseRoute("#/ch/75"), { name: "chapter", n: 75 });
  assert.deepEqual(parseRoute("#/index?type=character&q=du"), { name: "index", type: "character", q: "du" });
  assert.deepEqual(parseRoute("#/index"), { name: "index", type: "", q: "" });
  assert.deepEqual(parseRoute("#/ch/abc"), { name: "recap" });
  assert.deepEqual(parseRoute(href.entity("a b")), { name: "entity", id: "a b" });
  assert.deepEqual(parseRoute(href.index("place")), { name: "index", type: "place", q: "" });
  assert.deepEqual(parseRoute(href.chapter(3)), { name: "chapter", n: 3 });
});

test("links between home and books are relative to the site root", () => {
  assert.equal(bookHref("lotm"), "./book.html?series=lotm");
  assert.equal(bookHref("lotm", "../../"), "../../book.html?series=lotm");
  assert.equal(homeHref("../../"), "../../index.html");
  assert.equal(seriesFromUrl("?series=mini"), "mini");
  assert.equal(seriesFromUrl("", "lotm"), "lotm");
});
