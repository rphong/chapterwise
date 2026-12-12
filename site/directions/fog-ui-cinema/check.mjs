import assert from "node:assert/strict";
import { Wiki } from "../../core/wiki.js";
import { world, lightAttributes, curve, NEAR } from "./field.js";
import { memory, related } from "./memory.js";
import { search as live } from "./search.js";

// Reuse peek's local transport verbatim. Its example output is irrelevant.
// Only Wiki requests blocks. The check itself has no file or network reader.
const broken = process.argv.includes("--broken");
const args = process.argv, print = console.log;
try {
  process.argv = [...args.slice(0, 2), "lotm", "12"];
  console.log = () => {};
  await import("../../../tools/peek.mjs");
} finally {
  console.log = print;
  process.argv = args;
}
const search = broken ? (await import("./broken-search.js")).search : live;
const counts = () => ({ entries: 0, searches: 0, shared: 0, rankErrors: 0, depthErrors: 0, placeErrors: 0 });
const total = counts();
function report(title, c) {
  console.log(title + " entries=" + c.entries + " searches=" + c.searches + " joint-first queries=" + c.shared +
    " search mismatches=" + c.rankErrors + " depth mismatches=" + c.depthErrors + " place mismatches=" + c.placeErrors +
    " mismatches=" + (c.rankErrors + c.depthErrors + c.placeErrors));
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const worlds = new Map();
for (const pos of [12, 278, 279]) {
  const wiki = new Wiki("data"), book = await wiki.open("lotm"), v = await wiki.at(pos);
  assert.equal(v.pos, pos);
  assert(v.entities.size > 0 && v.byChapter.has(pos));
  const c = counts();
  // Expected answers straight from the reader's view, before any indexing or layout.
  const expected = new Map(), spellings = new Map();
  for (const [id, e] of v.entities) {
    assert.equal(e.id, id);
    assert(Number.isInteger(e.lastSeen) && e.lastSeen === Math.max(...e.appearances) && v.byChapter.has(e.lastSeen));
    assert(Array.isArray(e.aliases));
    const names = [e.name, ...e.aliases.map((a) => a.name)];
    for (const name of names) {
      assert(typeof name === "string" && name.trim());
      if (!spellings.has(name)) spellings.set(name, new Set());
      spellings.get(name).add(id);
    }
    const k = v.chapters.filter((ch) => ch.chapter > e.lastSeen && ch.chapter <= pos).length;
    expected.set(id, { names, z: NEAR + 1.08 * Math.log((3.4 + k) / 3.4) });
  }
  const model = memory(v, book);
  assert.equal(model.list.length, v.entities.size);
  // The world is built from the chapter alone: two builds agree to the bit, and the point buffer the renderer
  // uploads carries exactly the world's places. Nothing about hover, selection or search is an input.
  const W = world(model), again = world(model);
  const buffer = lightAttributes(model, W);
  assert.equal(buffer.length, expected.size);
  const actual = new Map();
  for (const a of buffer) {
    const p = W.lights.get(a.id)?.p;
    assert(p && a.p.every(Number.isFinite));
    if (!same(a.p, p) || !same(p, again.lights.get(a.id).p)) c.placeErrors++;
    actual.set(a.id, a.p[2]);
  }
  // Ties are drawn in place: every curve starts on its light and ends on its partner.
  for (const lead of model.list.slice(0, 12)) {
    for (const { n, f } of related(model, lead)) {
      const A = W.lights.get(lead.id).p, B = W.lights.get(n.id).p, pts = curve(A, B, f.id + "|" + n.id, 24);
      if (!same(pts[0], A) || pts.at(-1).some((x, i) => Math.abs(x - B[i]) > 1e-12)) c.placeErrors++;
    }
  }
  assert.equal(actual.size, expected.size);
  for (const [id, { names, z }] of expected) {
    c.entries++;
    assert(Number.isFinite(actual.get(id)));
    if (Math.abs(actual.get(id) - z) > 1e-12) c.depthErrors++;
    for (const name of names) {
      c.searches++;
      const owners = spellings.get(name);
      if (owners.size > 1) c.shared++;
      const result = search(model.index, name);
      assert(Array.isArray(result));
      if (!result.length) { c.rankErrors++; continue; }
      const first = result[0];
      assert(typeof first.name === "string" && Array.isArray(first.pages) && first.pages.length > 0);
      const ids = first.pages.map((n) => n.id);
      assert(ids.every((key) => actual.has(key)));
      if (first.name !== name || !ids.includes(id) || ids.length !== owners.size ||
        [...owners].some((key) => !ids.includes(key))) c.rankErrors++;
    }
  }
  assert.equal(c.entries, v.entities.size);
  assert(c.searches > c.entries);
  // Related lights sit near each other: plane distance to the strongest tie against distance to an unrelated light.
  const tie = [], other = [];
  model.list.forEach((n, i) => {
    const best = [...n.links].sort((x, y) => y[1].length - x[1].length || (x[0] < y[0] ? -1 : 1))[0];
    if (!best) return;
    const u = W.lights.get(n.id).uv, t = W.lights.get(best[0]).uv;
    const stranger = model.list[(i * 7919 + 13) % model.list.length];
    if (stranger === n || n.links.has(stranger.id)) return;
    const o = W.lights.get(stranger.id).uv;
    tie.push(Math.hypot(u[0] - t[0], u[1] - t[1]));
    other.push(Math.hypot(u[0] - o[0], u[1] - o[1]));
  });
  console.log("chapter " + pos + " plane distance, median: to strongest tie " + median(tie).toFixed(3) +
    ", to an unrelated light " + median(other).toFixed(3) + " (pairs " + tie.length + ")");
  assert(median(tie) < median(other));
  worlds.set(pos, W);
  if (pos !== 278) report("chapter " + pos, c);
  for (const key of Object.keys(total)) total[key] += c[key];
}
// One chapter on, lights keep their ground: plane shift of every light present in both chapters.
const a = worlds.get(278), b = worlds.get(279), shift = [];
for (const [id, L] of b.lights) {
  const o = a.lights.get(id);
  if (o) shift.push(Math.hypot(L.uv[0] - o.uv[0], L.uv[1] - o.uv[1]));
}
console.log("chapter 278 -> 279: " + shift.length + " lights in both, plane shift median " + median(shift).toFixed(4) +
  ", lights moved more than 0.05: " + shift.filter((s) => s > 0.05).length + " of " + shift.length + " (plane radius about 1)");
report("total (12, 278, 279)", total);
if (total.rankErrors || total.depthErrors || total.placeErrors) process.exitCode = 1;
