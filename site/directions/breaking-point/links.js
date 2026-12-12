import { refIds, renderRefs } from "../../core/gate.js";

const key = (a,b) => [a,b].sort().join("|");
export const esc = t => String(t).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

export function indexLinks(view) {
  const pairs = new Map(), names = new Map();
  for(const ch of view.chapters) {
    for(const e of ch.entities) names.set(e.id,[{from:ch.chapter,name:e.name}]);
  }
  for(const fact of view.facts.values()) {
    if(fact.slot==="name" && fact.alias) names.get(fact.about).push({from:fact.chapter,name:fact.alias});
    for(const target of new Set(refIds(fact.text))) {
      if(target===fact.about || !view.entities.has(target)) continue;
      const k=key(fact.about,target);
      if(!pairs.has(k)) pairs.set(k,{ends:k.split("|"),facts:[],dates:new Set()});
      const pair=pairs.get(k);
      pair.dates.add(fact.chapter);
      pair.facts.push(fact);
    }
  }
  function groups(min) {
    const adj = new Map([...view.entities.keys()].map(id=>[id,new Set()]));
    for(const {ends:[a,b],dates} of pairs.values()) {
      if(dates.size<min) continue;
      adj.get(a).add(b);
      adj.get(b).add(a);
    }
    const parts=[],seen=new Set();
    for(const id of adj.keys()) {
      if(seen.has(id)) continue;
      const part=new Set([id]);
      for(const u of part) {
        seen.add(u);
        for(const other of adj.get(u)) part.add(other);
      }
      parts.push([...part]);
    }
    return {adj,parts:parts.sort((a,b)=>b.length-a.length)};
  }
  function wording(f,mark) {
    // Resolve unlabelled references at the source date, including inside corrections.
    const ch=f.chapter ?? f.to;
    const at={entities:{get:id=>{
      const v=names.get(id)?.findLast(record=>record.from<=ch);
      return v && {id,name:v.name};
    }}};
    return renderRefs(f.text,at,(e,label)=>mark===e.id?"<strong>"+esc(label)+"</strong>":esc(label),esc);
  }
  return {groups,wording,pairs,pair:(a,b)=>pairs.get(key(a,b))};
}
