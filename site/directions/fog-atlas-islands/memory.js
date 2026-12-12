import { indexNames } from "./search.js";
import { weight, rangeText, synopsisFor, renderRefs, refIds } from "../../core/gate.js";

export const clamp = (n, a=0, b=1) => Math.min(b, Math.max(a,n));
export const mix = (a,b,t) => a+(b-a)*t;
export function ease(x) { const t=clamp(x); return t*t*(3-2*t); }
export function seed(s) {
  let n=0x811c9dc5;
  for (const c of s) n=Math.imul(n^c.charCodeAt(0),16777619);
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
export const escape = s => String(s).replace(/[&<>"']/g, ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
export const words = (f,v) => renderRefs(f.text,v,(_,name)=>escape(name),escape);
export const date = (a,b=a) => a===b ? "Chapter "+a : "Chapters "+a+"–"+b;
const time = (a,b) => a.chapter-b.chapter || a.order-b.order;
export const depth = back => 2.05 + 1.08*Math.log1p(back/3.4);

export function memory(view, manifest) {
  const byId=new Map(), missing=[...view.missing];
  for(let n=manifest.extracted_through+1;n<=view.pos;n++) missing.push(n);
  for(const e of view.entities.values()) {
    const back=view.pos-e.lastSeen;
    if(!Number.isInteger(e.lastSeen) || !Number.isInteger(back) || back<0) throw Error("Missing last mention");
    byId.set(e.id,{e,id:e.id,back,z:depth(back),w:weight(e),links:new Map()});
  }
  // A fork joins the subject to each tip. No edge between tips.
  const edges=[];
  for(const f of view.facts.values()) {
    const a=byId.get(f.about);
    if(!a || f.correctedBy) continue;
    for(const id of new Set(refIds(f.text))) {
      const b=byId.get(id);
      if(!b || b===a) continue;
      let facts=a.links.get(id);
      if(!facts) {
        facts=[];
        a.links.set(id,facts);
        b.links.set(a.id,facts);
        edges.push({a,b,facts});
      }
      facts.push(f);
    }
  }
  // A chapter counts once even when both ends mention the other several times.
  const pairs=[];
  for(const n of byId.values()) n.mate=null;
  for(const edge of edges) {
    edge.count=new Set(edge.facts.map(f=>f.chapter)).size;
    edge.key=[edge.a.id,edge.b.id].sort().join(" ");
  }
  edges.sort((a,b)=>b.count-a.count || (a.key<b.key?-1:1));
  for(const edge of edges) {
    const {a,b,count}=edge;
    if(count<2) break;
    if(a.mate || b.mate) continue;
    a.mate=b;
    b.mate=a;
    pairs.push(edge);
  }
  const list=[...byId.values()].sort((a,b)=>b.w-a.w || a.back-b.back);
  return {view,pairs,index:indexNames(list),byId,list,edges,missing,latest:view.chapters.at(-1)?.chapter};
}


// Plain text of a fact, with every link shown as its label. The caller escapes it.
export const plain = (f,v) => renderRefs(f.text,v,(_,name)=>name,s=>s);
// A full stop after a title or an initial does not end the sentence.
const SHORT=new Set(["mr","mrs","ms","dr","st","mt","jr","sr","no","vs","prof","rev","fr","sgt","capt","col","gen","lt"]);
export function firstSentence(text) {
  const t=String(text).replace(/\s+/g," ").trim();
  const end=/[.!?](?=\s+[A-Z"'“‘(]|$)/g;
  let s=t, m;
  while((m=end.exec(t))) {
    const word=t.slice(0,m.index).match(/(\S+)$/)?.[1] ?? "";
    if(t[m.index]==="." && (SHORT.has(word.toLowerCase()) || /^[A-Z]$/.test(word))) continue;
    s=t.slice(0,m.index+1);
    break;
  }
  if(s.length>170) s=s.slice(0,165).replace(/\s+\S*$/,"")+"…";
  return s;
}
export function correction(f,v) {
  return f.correctedBy ? '<span class="revision">Corrected in chapter '+f.correctedBy.chapter+'. '+words(f.correctedBy,v)+'</span>' : "";
}
const dateLine=(title,f,sky)=>'<section><h3>'+escape(title)+'</h3><p>'+words(f,sky.view)+correction(f,sky.view)+'</p></section>';

export function related(sky,n) {
  return [...n.links].map(([id,facts])=>({n:sky.byId.get(id),f:facts.at(-1),count:facts.length}))
    .sort((a,b)=> time(b.f,a.f) || b.count-a.count || b.n.w-a.n.w);
}

export function reading(sky,n,mode,links) {
  const {e}=n,v=sky.view;
  const item=f=>dateLine(date(f.chapter)+(f.about===n.id?"":" in "+v.entities.get(f.about).name),f,sky);
  if(mode==="ties") {
    const cited=new Map(links.map(r=>[r.n.id,r.f]));
    const rows=related(sky,n);
    rows.sort((a,b)=>Number(cited.has(b.n.id))-Number(cited.has(a.n.id)));
    return rows.map(({n:other,f})=>{
      const source=cited.get(other.id);
      const reason=source?'<span class="source"><i>Linked in '+source.chapter+'</i> '+words(source,v)+'</span>':"";
      return '<button class="tie" data-to="'+escape(other.id)+'"><strong>'+escape(other.e.name)+'</strong>'+
        reason+(source===f?"":'<span><i>'+date(f.chapter)+'</i> '+words(f,v)+'</span>')+'</button>';
    }).join("");
  }
  if(mode==="story") {
    const {pieces,uncovered}=synopsisFor(e);
    const rows=(!e.facts.length?e.mentions:uncovered).map(f=>({...f,from:f.chapter,to:f.chapter}));
    const all=[...pieces,...rows].sort((a,b)=>a.from-b.from || (a.chapter && b.chapter ? time(a,b) : a.to-b.to));
    let out="",previous=0;
    for(const p of all) {
      const gap=sky.missing.filter(c=>c>previous && c<p.from);
      if(gap.length) out+='<p class="gap">'+rangeText(gap)+' not written yet in the wiki</p>';
      out+=p.chapter ? item(p) : dateLine(date(p.from,p.to),p,sky);
      previous=p.to;
    }
    return out || '<p>No facts recorded here yet.</p>';
  }
  const newest=[...e.mentions,...e.facts].sort((a,b)=>time(b,a));
  return newest.slice(0,4).map(item).join("");
}
