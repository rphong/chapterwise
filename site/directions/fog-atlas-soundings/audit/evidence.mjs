import assert from "node:assert/strict";
import { Wiki } from "../../../core/wiki.js";
import { refIds } from "../../../core/gate.js";
import { memory, who, evidence, reading } from "../memory.js";
import { search } from "../search.js";

// Use the local transport from peek. Wiki still plans and loads every block.
const args=process.argv, print=console.log;
try {
  process.argv=[...args.slice(0,2),"lotm","10"];
  console.log=()=>{};
  await import("../../../../tools/peek.mjs");
} finally {
  process.argv=args;
  console.log=print;
}
const wiki=new Wiki("data"), book=await wiki.open("lotm");
const inspector="gray-eyed-inspector";
const pair=(a,b)=>JSON.stringify([a,b].sort());
const identity=text=>assert(typeof text==="string" && text.trim() && !/\[\[|\]\]/.test(text));
assert.throws(()=>identity("unfinished [[reference"));
assert.throws(()=>identity(null));

// Rebuild pairs from each fact. Two objects of the same fact do not form a pair.
function checkLinks(v,sky) {
  const expected=new Map();
  let corrections=0;
  for(const f of v.facts.values()) {
    assert(Number.isInteger(f.chapter) && f.chapter<=v.pos);
    if(f.correctedBy) {corrections++; continue;}
    if(!v.entities.has(f.about)) continue;
    for(const id of new Set(refIds(f.text))) {
      if(id===f.about || !v.entities.has(id)) continue;
      const key=pair(f.about,id);
      if(!expected.has(key)) expected.set(key,[]);
      expected.get(key).push(f.id);
    }
  }
  assert(expected.size>0);
  const count=expected.size;
  for(const {a,b,facts} of sky.edges) {
    const key=pair(a.id,b.id);
    assert.deepEqual(facts.map(f=>f.id),expected.get(key));
    assert.equal(a.links.get(b.id),facts);
    assert.equal(b.links.get(a.id),facts);
    expected.delete(key);
  }
  assert.equal(expected.size,0);
  assert.equal(sky.list.reduce((sum,n)=>sum+n.links.size,0),2*count);
  return {count,corrections};
}

function checkIdentities(v,sky) {
  let identities=0,long=0,lines=0,withLines=0;
  for(const e of v.entities.values()) {
    const n=sky.byId.get(e.id);
    assert.equal(n.e,e);
    const clue=who(v,e);
    identity(clue);
    identities++;
    if(clue.length>130) long++;
    const links=evidence(sky,n);
    assert(links.length<=2);
    assert.equal(new Set(links.map(x=>x.n.id)).size,links.length);
    if(links.length) withLines++;
    for(const {n:other,f,verb,incoming} of links) {
      assert.equal(v.entities.get(other.id),other.e);
      assert.equal(v.facts.get(f.id),f);
      assert.equal(f.correctedBy,null);
      assert(n.links.get(other.id).includes(f));
      assert.equal(typeof incoming,"boolean");
      assert.equal(f.about,incoming?other.id:e.id);
      assert(refIds(f.text).includes(incoming?e.id:other.id));
      assert(typeof verb==="string" && verb.trim() && f.text.includes(verb));
      lines++;
    }
  }
  assert.equal(identities,v.entities.size);
  return {identities,long,lines,withLines};
}

const cases=[
  [10,10,2,["c0010-12"]],
  [12,12,2,["c0012-01","c0010-12"]],
  [205,205,95,["c0205-09","c0010-12"]],
  [279,260,108,["c0250-04","c0010-12"]],
];
const early=await wiki.at(10);
const oldName=early.entities.get(inspector).name;
for(const [pos,last,neighbours,source] of cases) {
  const v=await wiki.at(pos), sky=memory(v,book);
  assert.equal(v.pos,pos);
  const {count,corrections}=checkLinks(v,sky);
  const {identities,long,lines,withLines}=checkIdentities(v,sky);
  const n=sky.byId.get(inspector), card=reading(sky,n,"ties");
  assert.equal(n.e.lastSeen,last);
  assert.equal(n.links.size,neighbours);
  assert.deepEqual(evidence(sky,n).map(x=>x.f.id),source);
  const buttons=[...card.matchAll(/data-kind="([^"]+)" data-to="([^"]+)"/g)];
  assert.deepEqual(buttons.map(m=>m[2]).sort(),[...n.links.keys()].sort());
  for(const [,kind,id] of buttons) assert.equal(kind,v.entities.get(id).type);
  assert(search(sky.index,oldName)[0].pages.includes(n));
  const hits=search(sky.index,"gray"), kinds=new Set(sky.list.map(row=>row.e.type));
  if(pos===12) {
    assert.equal(kinds.size,5);
    assert(!kinds.has("event"));
    assert.equal(who(v,n.e),v.facts.get("c0012-12").text.split(" is named")[0].replace(/^The \S+ /,"The "));
  }
  if(pos===279) {
    assert.equal(hits.length,4);
    assert.equal(hits[0].pages[0],n);
    assert.equal(hits[0].name,oldName);
    assert.equal(hits[1].pages[0].e.type,"place");
    assert.equal(who(v,n.e),"High-ranking inspector");
    const oldSky=memory(early,book), old=oldSky.byId.get(inspector);
    assert.equal(search(oldSky.index,n.e.name).length,0);
    assert.equal(who(early,n.e),"");
    assert.deepEqual(evidence(oldSky,n),[]);
    for(const mode of ["story","ties","facts"]) assert(!reading(oldSky,old,mode).includes(n.e.name));
    // The first action just passed the positive test. Correct it in memory and check it drops out.
    const action=v.facts.get(source[0]);
    action.correctedBy={id:"test"};
    try {
      const revised=memory(v,book);
      assert(!revised.edges.some(edge=>edge.facts.includes(action)));
      assert(!evidence(revised,revised.byId.get(inspector)).some(x=>x.f===action));
    } finally { action.correctedBy=null; }
  }
  print("chapter "+pos+" pairs="+count+" corrected facts skipped="+corrections+
    " identities="+identities+"/"+v.entities.size+" over 130 chars="+long+
    " entries with extracts="+withLines+" lines="+lines+" kinds="+kinds.size+
    " gray hits="+hits.length+" last="+n.e.lastSeen+" neighbours="+n.links.size+
    " tie buttons="+buttons.length+" action chapters="+evidence(sky,n).map(x=>x.f.chapter).join(","));
}
