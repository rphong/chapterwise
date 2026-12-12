import assert from "node:assert/strict";
import { Wiki } from "../../core/wiki.js";
import { layout,field } from "./field.js";
import { memory } from "./memory.js";
import { search as live } from "./search.js";

// Reuse peek's local transport verbatim. Its example output is irrelevant.
// Only Wiki requests blocks. The check itself has no file or network reader.
const broken=process.argv.includes("--broken");
const args=process.argv, print=console.log;
try {
  process.argv=[...args.slice(0,2),"lotm","12"];
  console.log=()=>{};
  await import("../../../tools/peek.mjs");
} finally {
  console.log=print;
  process.argv=args;
}
const search=broken ? (await import("./broken-search.js")).search : live;
const counts=()=>({entries:0,searches:0,shared:0,rankErrors:0,depthErrors:0});
const total=counts();
function report(title,c){
  console.log(title+" entries="+c.entries+" searches="+c.searches+" joint-first queries="+c.shared+
    " search mismatches="+c.rankErrors+" depth mismatches="+c.depthErrors+" mismatches="+(c.rankErrors+c.depthErrors));
}
for(const pos of [12,279]) {
  const wiki=new Wiki("data"), book=await wiki.open("lotm"), v=await wiki.at(pos);
  assert.equal(v.pos,pos);
  assert(v.entities.size>0 && v.byChapter.has(pos));
  const c=counts();
  // Build the expected answers directly from the reader's view before indexing.
  const expected=new Map(), spellings=new Map();
  for(const [id,e] of v.entities) {
    assert.equal(e.id,id);
    assert(Number.isInteger(e.lastSeen) && e.lastSeen===Math.max(...e.appearances) && v.byChapter.has(e.lastSeen));
    assert(Array.isArray(e.aliases));
    const names=[e.name,...e.aliases.map(a=>a.name)];
    for(const name of names){
      assert(typeof name==="string" && name.trim());
      if(!spellings.has(name)) spellings.set(name,new Set());
      spellings.get(name).add(id);
    }
    const k=v.chapters.filter(ch=>ch.chapter>e.lastSeen && ch.chapter<=pos).length;
    expected.set(id,{names,z:2.05+1.08*Math.log((3.4+k)/3.4)});
  }
  const model=memory(v,book);
  assert.equal(model.list.length,v.entities.size);
  // Inspect the settled phone projection, including the final point buffer.
  const scene=field(layout(model,390,844,{}),{t:1,reveal:1,eye:[0,0],moving:false});
  const actual=new Map();
  assert.equal(scene.camera,0);
  let vertex=0;
  for(const [id,p] of scene.positions){
    const z=scene.points[vertex*10+2];
    assert(Number.isFinite(z) && p[2]===z);
    actual.set(id,z);
    vertex++;
  }
  assert.equal(actual.size,expected.size);
  for(const [id,{names,z}] of expected){
    c.entries++;
    assert(Number.isFinite(actual.get(id)));
    if(Math.abs(actual.get(id)-z)>1e-12) c.depthErrors++;
    for(const name of names){
      c.searches++;
      const owners=spellings.get(name);
      if(owners.size>1) c.shared++;
      const result=search(model.index,name);
      assert(Array.isArray(result));
      if(!result.length){c.rankErrors++;continue;}
      const first=result[0];
      assert(typeof first.name==="string" && Array.isArray(first.pages) && first.pages.length>0);
      const ids=first.pages.map(n=>n.id);
      assert(ids.every(key=>actual.has(key)));
      if(first.name!==name || !ids.includes(id) || ids.length!==owners.size ||
         [...owners].some(key=>!ids.includes(key))) c.rankErrors++;
    }
  }
  assert.equal(c.entries,v.entities.size);
  assert(c.searches>c.entries);
  report("chapter "+pos,c);
  for(const key of Object.keys(total)) total[key]+=c[key];
}
report("total",total);
if(total.rankErrors || total.depthErrors) process.exitCode=1;
