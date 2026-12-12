import assert from "node:assert/strict";
import { Wiki } from "../../core/wiki.js";
import { plate, geometry, depthOf } from "./projection.js";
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
    expected.set(id, { names, last: e.lastSeen });
  }
  const model = memory(v, book);
  assert.equal(model.list.length, v.entities.size);
  const actual = new Map();
  for (const [w,h] of [[390,844],[1440,900]]) {
    const P = plate(model,w===390), again = plate(model,w===390);
    assert.equal(P.lights.length,expected.size);
    assert.equal(P.first,Math.min(...[...v.entities.values()].map(e=>e.lastSeen)));
    assert.equal(P.last,Math.max(...[...v.entities.values()].map(e=>e.lastSeen)));
    if(pos===279) assert.deepEqual(P.bands.map(b=>[b.lo,b.hi]),[[270,279],[250,269],[200,249],[100,199],[8,99]]);
    const ordered = [...P.lights].sort((a,b)=>a.c-b.c);
    for (const [j,L] of P.lights.entries()) {
      const {id}=L.n, e=expected.get(id);
      assert(e && Number.isFinite(L.r) && Number.isFinite(L.angle));
      if(L.angle!==again.lights[j].angle || L.r!==again.lights[j].r) c.placeErrors++;
      const band=P.bands.find(b=>b.lo<=e.last && b.hi>=e.last);
      if(!band || L.r<band.inner-1e-10 || L.r>band.outer+1e-10 || P.date(L.r)!==e.last) c.depthErrors++;
      actual.set(id,L.c);
    }
    for (const z of [0,.05,.16,.2,.21,.33,.4,.51,.7,.85,.93,1]) {
      const g=geometry(w,h,{x:0,y:0,z},P);
      let prev;
      for(const L of ordered) {
        if(!Number.isFinite(g.project(L.r))) break;
        const [x,y]=g.point(L.r,L.angle);
        const d=Math.hypot(g.cx-x,g.cy-y)/g.R;
        // Invert as the fragment shader does, from the actual screen coordinates.
        const r=d*(1+g.curl*g.focus)/(g.zoom+g.curl*d);
        if(!Number.isFinite(r) || Math.abs(r-L.r)>1e-10) c.placeErrors++;
        if(prev && (prev.c===L.c ? Math.abs(d-prev.d)>1e-9 : d<=prev.d)) c.depthErrors++;
        prev={c:L.c,d};
      }
    }
    for(const L of ordered) {
      const g=geometry(w,h,{x:0,y:0,z:depthOf(P,L.c)},P);
      if(g.chapter!==L.c) c.depthErrors++;
    }
  }
  assert.equal(actual.size, expected.size);
  for (const [id, { names, last }] of expected) {
    c.entries++;
    assert(Number.isFinite(actual.get(id)));
    if (actual.get(id)!==last) c.depthErrors++;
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
