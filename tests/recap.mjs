// Loaded by gate.test.mjs so the same checks run in CI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Wiki, catchUp } from "../site/core/wiki.js";
import { buildView, refIds } from "../site/core/gate.js";
import { storyboard, passages } from "../site/directions/previously-on/story.js";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const built = process.env.CHAPTERWISE_DATA ?? join(import.meta.dirname, "..", "site", "data");
const mini = join(import.meta.dirname, "fixtures", "mini");

function filesAt(dir) {
  return new Map(readdirSync(dir).sort().map((name) => {
    assert.match(name, /^c\d{4}\.json$/);
    return [Number(name.slice(1, 5)), read(join(dir, name))];
  }));
}

// Check raw responses before Wiki can filter them. A fresh cache for each reader
// makes even requests that would hit a previous reader's cache observable.
async function audit(t, manifest, files) {
  const { id, first_chapter, last_chapter, extracted_through, recap } = manifest;
  assert.deepEqual(recap, [...files.keys()]);
  assert.ok(Number.isInteger(first_chapter) && Number.isInteger(last_chapter) && first_chapter <= last_chapter);
  assert.ok(Number.isInteger(extracted_through) && recap.every((n) => n <= extracted_through));
  let pos;
  const requested = [];
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url) => {
    if (url === "data/" + id + "/manifest.json") return { ok: true, json: () => manifest };
    assert.ok(url.startsWith("data/" + id + "/recap/"), url);
    const [, digits] = url.match(/\/recap\/c(\d{4})\.json$/);
    const n = Number(digits);
    requested.push(n);
    assert.ok(n <= pos, "requested chapter " + n + " at " + pos);
    const file = files.get(n);
    assert.equal(file.chapter, n);
    assert.ok(file.pieces.length > 0);
    for (const p of file.pieces) assert.equal(p.to, n, "piece ends at " + p.to + " in chapter " + n);
    return { ok: true, json: () => file };
  };
  for (pos = first_chapter - 1; pos <= last_chapter; pos++) {
    requested.length = 0;
    const wiki = new Wiki();
    await wiki.open(id);
    const pieces = await wiki.recap(pos);
    const expected = recap.filter((n) => n <= pos);
    assert.deepEqual(requested, expected);
    assert.deepEqual(pieces, expected.flatMap((n) => files.get(n).pieces));
  }
}

function fixture() {
  const files = filesAt(join(mini, "recap"));
  const meta = read(join(mini, "series.json"));
  const chapters = readdirSync(join(mini, "chapters")).map((name) => Number(name.slice(1, 5)));
  return [{ ...meta, recap: [...files.keys()], extracted_through: Math.max(...chapters) }, files];
}

test("recap gate catches a piece planted one chapter early", async (t) => {
  const [manifest, files] = fixture();
  files.get(2).pieces.push(files.get(3).pieces[0]);
  await assert.rejects(audit(t, manifest, files), /piece ends at 3 in chapter 2/);
});

test("mini recap requests and pieces are safe at every chapter", (t) => audit(t, ...fixture()));

test("tour keeps the supplied text and draws only subject-to-reference ties from its basis", () => {
  const chapters = [...filesAt(join(mini, "chapters")).values()];
  const view = buildView(chapters, 3);
  const pieces = [...fixture()[1].values()].flatMap(file => file.pieces);
  const stops = storyboard([...pieces].reverse(), view);
  assert.deepEqual(stops.map(s => s.text), pieces.map(p => p.text));
  for (const { piece, ids, links } of stops) {
    assert.ok(links.length);
    assert.ok(links.some(l => ids.slice(0, 3).includes(l.from) && ids.slice(0, 3).includes(l.to)));
    for (const link of links) {
      const f = view.facts.get(link.fact.id);
      assert.ok(piece.basis.includes(f.id));
      assert.equal(link.from, f.about);
      assert.ok(refIds(f.text).includes(link.to) || f.same_as === link.to);
    }
  }
  assert.throws(() => storyboard(pieces, buildView(chapters, 2)), /Missing recap fact/);
  assert.throws(() => storyboard([{ ...pieces[0], basis: pieces[1].basis }], view), /Missing recap fact/);
});

test("titles stay with their names when a passage breaks", () => {
  const a = "A " + "long ".repeat(24) + "sentence.";
  const b = "Dr. Example wrote " + "another ".repeat(10) + "sentence.";
  assert.deepEqual(passages(a + " " + b), [a, b]);
});

test("rewinding a reader excludes later recaps both in flight and cached", async (t) => {
  const [manifest, files] = fixture();
  const pending = Promise.withResolvers();
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(url);
    if (url === "data/mini/manifest.json") return { ok: true, json: () => manifest };
    if (url === "data/mini/recap/c0002.json") return { ok: true, json: () => files.get(2) };
    assert.equal(url, "data/mini/recap/c0003.json");
    return { ok: true, json: () => pending.promise };
  });
  const wiki = new Wiki();
  await wiki.open("mini");
  const later = wiki.recap(3);
  assert.deepEqual(await wiki.recap(2), files.get(2).pieces);
  pending.resolve(files.get(3));
  assert.deepEqual(await later, [...files.get(2).pieces, ...files.get(3).pieces]);
  assert.deepEqual(await wiki.recap(2), files.get(2).pieces);
  assert.deepEqual(await wiki.recap(1), []);
  assert.deepEqual(requests, ["data/mini/manifest.json", "data/mini/recap/c0002.json", "data/mini/recap/c0003.json"]);
});

if (existsSync(join(built, "index.json"))) {
  for (const { id } of read(join(built, "index.json")).series) {
    test(id + " built recap requests and pieces are safe at every chapter", (t) => {
      const dir = join(built, id);
      const manifest = read(join(dir, "manifest.json"));
      const path = join(dir, "recap");
      const files = existsSync(path) ? filesAt(path) : new Map();
      if (id === "mini") assert.deepEqual(files, fixture()[1]);
      return audit(t, manifest, files);
    });
  }
}

test("a recap range excludes earlier files and pieces spanning its start, and rejects wrong endings", async () => {
  const wiki = new Wiki();
  wiki.manifest = { recap: [10, 20, 30], extracted_through: 30 };
  wiki.sid = "series";
  const note = { from: 20, to: 20 };
  const block = { from: 11, to: 20 };
  wiki.getJSON = async (path) => {
    assert.equal(path, "series/recap/c0020.json");
    return { chapter: 20, pieces: [note, block] };
  };
  assert.deepEqual(await wiki.recap(20, 15), [note]);
  block.to++;
  await assert.rejects(wiki.recap(20, 15), /misfiled recap/);
});

test("catch up keeps the earliest rollup when two overlap and fills the tail in order", () => {
  const spans = [[491, 491], [441, 490], [441, 450], [451, 451], [451, 460], [461, 470],
    [471, 480], [481, 490], [492, 492]];
  const pick = () => catchUp(spans.map(([from, to]) => ({ from, to }))).map((p) => [p.from, p.to]);
  assert.deepEqual(pick(), [[441, 490], [491, 491], [492, 492]]);
  spans.push([401, 450]);
  assert.deepEqual(pick(), [[401, 450], [451, 460], [461, 470], [471, 480], [481, 490], [491, 491], [492, 492]]);
});
