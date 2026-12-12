import assert from "node:assert/strict";
import { Wiki } from "../../core/wiki.js";
import { compose, lens, project } from "./section.js";
import { memory } from "./memory.js";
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
    expected.set(id, { names, z: v.chapters.at(-1).chapter - e.lastSeen });
  }
  const model = memory(v, book);
  assert.equal(model.list.length, v.entities.size);
  // Test each projected point and the ruler on both plates. Equal dates
  // must agree at fractional as well as integer camera positions.
  const actual = new Map();
  for(const [w,h,phone] of [[390,620,true],[1440,704,false]]) {
    const a=compose(model,phone), b=compose(model,phone);
    assert.equal(a.atlas.length,expected.size);
    for(const amount of [0,.155,.5,.94,1]) {
      const z=amount*a.maxZ;
      const camera=lens(w,h,phone,a.maxZ,z,0);
      let prior=Infinity, previousDate=-1;
      for(const [i,row] of a.atlas.entries()) {
        const p=project(row,camera), q=project(b.atlas[i],camera);
        assert([p.px,p.py,p.age].every(Number.isFinite));
        if(q.n.id!==p.n.id||p.px!==q.px||p.py!==q.py)c.placeErrors++;
        const d=expected.get(p.n.id).z-z;
        const level=camera.focus+h*(phone?.43:.334)*Math.sign(d)*Math.log(1+Math.abs(d)/17);
        if(Math.abs(level-p.py)>1e-8)c.depthErrors++;
        if(previousDate>=0 && (previousDate===p.age ? p.py!==prior : p.py>=prior))c.depthErrors++;
        prior=p.py;previousDate=p.age;
        actual.set(p.n.id,p.age);
      }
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
  if (pos !== 278) report("chapter " + pos, c);
  for (const key of Object.keys(total)) total[key] += c[key];
}
report("total (12, 278, 279)", total);
if (total.rankErrors || total.depthErrors || total.placeErrors) process.exitCode = 1;
