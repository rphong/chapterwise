import assert from "node:assert/strict";
import { chart } from "./atlas.js";
import { evidence, clue } from "./clauses.js";
import { refIds } from "../../core/gate.js";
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
  // Count from the view before checking the model's greedy matching.
  const meetings = new Map();
  for (const f of v.facts.values()) {
    assert.equal(typeof f.text, "string");
    assert(Number.isInteger(f.chapter) && f.chapter <= pos);
    if (f.correctedBy || !v.entities.has(f.about)) continue;
    for (const id of refIds(f.text)) {
      if (id === f.about || !v.entities.has(id)) continue;
      const key=[f.about,id].sort().join(" ");
      if (!meetings.has(key)) meetings.set(key,new Set());
      meetings.get(key).add(f.chapter);
    }
  }
  assert.equal(model.edges.length,meetings.size);
  const order=[...meetings].sort(([a,A],[b,B])=>B.size-A.size || (a<b?-1:1));
  const mates=new Map();
  for (const [key,chapters] of order) {
    if (chapters.size<2) continue;
    const [a,b]=key.split(" ");
    if (!mates.has(a) && !mates.has(b)) {mates.set(a,b);mates.set(b,a);}
  }
  assert.equal(model.pairs.length,mates.size/2);
  let spans=0, subjects=0, singles=0;
  for (const n of model.list) {
    assert.equal(n.mate, mates.has(n.id) ? model.byId.get(mates.get(n.id)) : null);
    if (!n.mate) singles++;
    const description=clue(model,n);
    assert(typeof description==="string" && description.trim());
    const rows=evidence(model,n);
    if(rows.length)subjects++;
    assert(rows.length<=2);
    for(const {n:other,f,reason} of rows) {
      assert.equal(v.facts.get(f.id),f);
      assert(!f.correctedBy && f.chapter<=pos && reason.trim());
      assert(n.links.get(other.id).includes(f));
      const actor=f.about===n.id?n:other, target=actor===n?other:n;
      assert.equal(actor.id,f.about);
      assert(refIds(f.text).includes(target.id));
      spans++;
    }
  }
  for (const phone of [true,false]) {
    const a=chart(model,phone), b=chart(model,phone);
    assert.equal(a.homes.size,expected.size);
    for (const [node,p] of a.homes) {
      assert(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert.deepEqual(p,b.homes.get(node));
    }
  }
  assert(order.length && model.pairs.length);
  const first=model.pairs[0];
  assert.equal(first.count,meetings.get(first.key).size);
  if(pos===279) {
    assert.equal(model.pairs.length,113);
    assert.equal(singles,626);
    assert.equal(first.count,43);
    assert.equal(model.byId.get("gray-eyed-inspector").links.size,108);
  }
  console.log(`chapter ${pos} pairs=${model.pairs.length} singles=${singles} strongest=${first.count} chapters, ${spans} direct spans for ${subjects}/${model.list.length} subjects`);
  // Underlying layout before the camera study. Test repeatability and depth.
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
  // Check model space ends. The browser test measures the actual printed paths.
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
