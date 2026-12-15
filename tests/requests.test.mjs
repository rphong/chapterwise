// The request gate used by tools/capture.mjs. Each rule has a case it must pass and one it must flag.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blockInfo, leaksIn } from "../tools/gate-requests.mjs";
import { statesFor, withQuery, ATLAS_FRAMES } from "../tools/review-states.mjs";
import { planFetch } from "../site/core/gate.js";
import { parseRoute, href, seriesFromUrl } from "../site/core/routes.js";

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

test("lore arrives only inside block files: a request for a lore file is flagged at any chapter", () => {
  assert.equal(leaksIn([`${B}/lore/city-of-silver.json`], { lotm: 492 }).length, 1);
  assert.equal(leaksIn(["http://h/data/mini/lore/alice.json"], { mini: 4 }).length, 1);
  assert.deepEqual(leaksIn([`${B}/b1/0137.json`, `${B}/manifest.json`], { lotm: 492 }), []);
});

test("no chapter set: any block is a leak; manifests are fine", () => {
  assert.equal(leaksIn([`${B}/b1/0001.json`], {}).length, 1);
  assert.deepEqual(leaksIn([`${B}/manifest.json`, "http://localhost:5199/data/index.json"], {}), []);
});

test("each series is gated by its own chapter (the site root can list several books)", () => {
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

test("a page opens the series in the URL, else the fallback, else none", () => {
  assert.equal(seriesFromUrl("?series=mini"), "mini");
  assert.equal(seriesFromUrl("", "lotm"), "lotm");
  assert.equal(seriesFromUrl("", null), null); // the Atlas then asks site/data/index.json
});

// The front ends as tools/capture.mjs lists them (it needs vite and Playwright, so they are written out here).
const ATLAS = { slug: "atlas", kind: "book", series: "lotm", path: "/index.html" };
const HOME = { slug: "home", kind: "home", path: "/index.html" };
const PLAIN = { slug: "plain", kind: "book", series: "lotm", path: "/book.html" };

test("the Atlas is captured live for each kind of reader and at two lore articles, then at its five key frames", () => {
  const book = statesFor(ATLAS);
  assert.deepEqual(book.map((s) => s.id),
    ["recap", "early", "ahead", "onboarding", "lore", "lore-mid", "f1", "f2", "f3", "f4", "f5"]);
  assert.deepEqual(book.map((s) => s.positions), [{ lotm: 279 }, { lotm: 12 }, { lotm: 493 }, {}, { lotm: 492 }, { lotm: 250 },
    { lotm: 492 }, { lotm: 492 }, { lotm: 492 }, { lotm: 492 }, { lotm: 492 }]);
  assert.equal(book[1].url, "/index.html?series=lotm#/e/gray-eyed-inspector");
  assert.deepEqual(book.slice(4, 6).map((s) => [s.url, s.expect]), [
    ["/index.html?series=lotm#/e/city-of-silver", "p.lede"], ["/index.html?series=lotm#/e/blond-supplicant", "p.lede"]]);
  assert.deepEqual(book.slice(6).map((s) => s.url), ATLAS_FRAMES.map((k) => `/index.html?series=lotm&frame=${k}`));
  // A reader ahead of the wiki may still fetch nothing past their own chapter.
  assert.equal(leaksIn(["http://h/data/lotm/b10/0480.json"], book[2].positions).length, 0);
  assert.equal(leaksIn(["http://h/data/lotm/b1/0494.json"], book[2].positions).length, 1);
  // The reader partway through an article may fetch through chapter 250 and no further.
  assert.equal(leaksIn(["http://h/data/lotm/b10/0241.json"], book[5].positions).length, 0);
  assert.equal(leaksIn(["http://h/data/lotm/b1/0251.json"], book[5].positions).length, 1);
  // The gate applies to a key frame like any page: the reader's own block passes, the next chapter's is a leak.
  assert.equal(leaksIn(["http://h/data/lotm/b1/0492.json"], book[6].positions).length, 0);
  assert.equal(leaksIn(["http://h/data/lotm/b1/0493.json"], book[6].positions).length, 1);
});

test("the site root is captured as a reader arrives, with no book in the URL", () => {
  const home = statesFor(HOME);
  assert.deepEqual(home.map((s) => s.id), ["first", "early", "returning"]);
  assert.deepEqual(home.map((s) => s.url), ["/index.html", "/index.html", "/index.html"]);
  assert.deepEqual(home.map((s) => s.positions), [{}, { lotm: 12 }, { lotm: 279, mini: 2 }]);
});

test("the plain book wiki is captured at all eleven book states", () => {
  const book = statesFor(PLAIN);
  assert.equal(book.length, 11);
  assert.equal(book[0].url, "/book.html?series=lotm#/");
  assert.deepEqual(book.find((s) => s.id === "onboarding").positions, {});
  assert.deepEqual(book.filter((s) => s.expect).map((s) => [s.id, s.url, s.positions]), [
    ["lore", "/book.html?series=lotm#/e/city-of-silver", { lotm: 492 }],
    ["lore-mid", "/book.html?series=lotm#/e/blond-supplicant", { lotm: 250 }]]);
});

test("a demo query goes ahead of the hash", () => {
  assert.equal(withQuery("/d/x/index.html?series=lotm#/e/a", "play=advance"), "/d/x/index.html?series=lotm&play=advance#/e/a");
  assert.equal(withQuery("/d/y/index.html", "play=grow"), "/d/y/index.html?play=grow");
  assert.equal(withQuery("/d/y/index.html?frame=2", ""), "/d/y/index.html?frame=2");
});
