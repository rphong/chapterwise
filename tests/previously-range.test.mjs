import { test } from "node:test";
import assert from "node:assert/strict";
import { catchUp, Wiki } from "../site/core/wiki.js";
import { loadStretch, planRange } from "../site/directions/previously-on/range.js";

function reader(t, pieces) {
  const files = new Map(), requests = [];
  for (const piece of pieces) {
    if (!files.has(piece.to)) files.set(piece.to, { chapter: piece.to, pieces: [] });
    files.get(piece.to).pieces.push(piece);
  }
  const wiki = new Wiki();
  wiki.sid = "fixture";
  wiki.manifest = { recap: [...files.keys()], extracted_through: Math.max(...files.keys()) };
  t.mock.method(globalThis, "fetch", async url => {
    const [, digits] = url.match(/^data\/fixture\/recap\/c(\d{4})\.json$/);
    const chapter = Number(digits);
    requests.push(chapter);
    assert.ok(files.has(chapter));
    return { ok: true, json: () => files.get(chapter) };
  });
  return { wiki, requests };
}

const notes = (from, to) => Array.from({ length: to - from + 1 }, (_, i) =>
  ({ from: from + i, to: from + i, kind: "note" }));

test("one recap ending keeps longer pieces and checks both bounds before any request", async t => {
  const block = { from: 1, to: 10, kind: "block" };
  const { wiki, requests } = reader(t, [...notes(1, 11), block]);
  await assert.rejects(wiki.recap(10, 1, null), TypeError);
  assert.deepEqual(await wiki.recap(10, 1, 11), []);
  assert.deepEqual(await wiki.recap(10, 5, 4), []);
  assert.deepEqual(requests, []);
  assert.deepEqual(await wiki.recap(10, 1, 10), [...notes(10, 10), block]);
  assert.deepEqual(await wiki.recap(10, 2, 10), notes(10, 10));
  assert.deepEqual(requests, [10]);
  block.to++;
  await assert.rejects(wiki.recap(10, 1, 10), /misfiled recap/);
});

test("a gap needs no file and the first overview needs only its own ending", async t => {
  const overview = { from: 51, to: 100, kind: "rollup" };
  const { wiki, requests } = reader(t, [...notes(51, 160), overview]);
  const [gap, first, second] = planRange(wiki.manifest, 1, 155);
  assert.deepEqual(await loadStretch(wiki, gap), [{ from: 1, to: 50, kind: "gap" }]);
  assert.deepEqual(requests, []);
  assert.deepEqual(await loadStretch(wiki, first), [overview]);
  assert.deepEqual(requests, [100]);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(loadStretch(wiki, second, controller.signal), { name: "AbortError" });
  assert.deepEqual(requests, [100]);
  assert.deepEqual(planRange(wiki.manifest, 1, 12), [{ from: 1, to: 12, kind: "gap" }]);
  assert.deepEqual(planRange({}, 7, 7), [{ from: 7, to: 7, kind: "gap" }]);
});

test("jumping ahead or cutting a range preserves the greedy order across overlapping overviews", async t => {
  const pieces = [...notes(1, 92), ...Array.from({ length: 9 }, (_, i) =>
    ({ from: i * 10 + 1, to: i * 10 + 10, kind: "block" })),
    { from: 1, to: 50, kind: "rollup" }, { from: 41, to: 90, kind: "rollup" }];
  const { wiki: source, requests } = reader(t, pieces);
  for (const [lo, hi] of [[1, 92], [41, 90], [2, 91], [12, 89], [43, 92], [52, 77], [89, 89]]) {
    const wiki = Object.assign(new Wiki(), { sid: source.sid, manifest: source.manifest });
    const slots = planRange(wiki.manifest, lo, hi);
    const reverse = await Promise.all(slots.reverse().map(s => loadStretch(wiki, s)));
    const expected = catchUp(pieces.filter(p => p.from >= lo && p.to <= hi));
    assert.deepEqual(reverse.reverse().flat(), expected);
    assert.ok(requests.length && requests.every(n => n >= lo && n <= hi));
    if (lo === 41) assert.deepEqual(requests, [90]);
    requests.length = 0;
  }
});

test("a newly published overview can extend beyond the last note", async t => {
  const overview = { from: 1, to: 50, kind: "rollup" };
  const { wiki, requests } = reader(t, [...notes(1, 40), overview]);
  const [slot] = planRange(wiki.manifest, 1, 50);
  assert.deepEqual(await loadStretch(wiki, slot), [overview]);
  assert.deepEqual(requests, [50]);
});

test("a jump to the final note can skip all earlier files", async t => {
  const { wiki, requests } = reader(t, notes(1, 92));
  const last = planRange(wiki.manifest, 1, 92).at(-1);
  assert.deepEqual(await loadStretch(wiki, last), notes(92, 92));
  assert.deepEqual(requests, [92]);
});

test("a rewind during the first request stops later probes", async () => {
  const first = Promise.withResolvers(), requests = [];
  const wiki = { manifest: { recap: [3, 12, 52], extracted_through: 52 },
    recap(hi, lo, end) {
      requests.push(end);
      return first.promise;
    } };
  const controller = new AbortController();
  const pending = loadStretch(wiki, planRange(wiki.manifest, 3, 52)[0], controller.signal);
  assert.deepEqual(requests, [3]);
  controller.abort();
  first.resolve(notes(3, 3));
  await assert.rejects(pending, { name: "AbortError" });
  assert.deepEqual(requests, [3]);
});

test("a new span can start off a decade and cross a gap in note coverage", async t => {
  const overview = { from: 7, to: 56, kind: "rollup" };
  const pieces = [...notes(7, 20), overview, ...notes(60, 65)];
  const { wiki } = reader(t, pieces);
  const slots = planRange(wiki.manifest, 1, 70);
  const groups = await Promise.all(slots.map(slot => loadStretch(wiki, slot)));
  assert.deepEqual(groups.flat(), [
    { from: 1, to: 6, kind: "gap" }, overview, { from: 57, to: 59, kind: "gap" },
    ...notes(60, 65), { from: 66, to: 70, kind: "gap" },
  ]);
});
