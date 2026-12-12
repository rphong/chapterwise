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
export const ident = e => e.slots.get("role") ?? e.slots.get("status") ?? e.facts.at(-1) ?? e.mentions.at(-1);
export const date = (a,b=a) => a===b ? "Chapter "+a : "Chapters "+a+"–"+b;
const time = (a,b) => a.chapter-b.chapter || a.order-b.order;
export const depth = back => 2.05 + 1.08*Math.log1p(back/3.4);

export function memory(view, manifest) {
  const byId=new Map(), missing=[...view.missing];
  for(let n=manifest.extracted_through+1;n<=view.pos;n++) missing.push(n);
  const ages=new Map();
  for(const c of [...view.byChapter.keys()].reverse()) ages.set(c,ages.size);
  for(const e of view.entities.values()) {
    const back=ages.get(e.lastSeen);
    if(!Number.isInteger(back)) throw Error("Missing last mention");
    byId.set(e.id,{e,id:e.id,back,z:depth(back),w:weight(e),links:new Map()});
  }
  // A fork joins the subject to each tip. No edge between tips.
  const edges=[];
  for(const f of view.facts.values()) {
    const a=byId.get(f.about);
    if(!a) continue;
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
  const list=[...byId.values()].sort((a,b)=>b.w-a.w || a.back-b.back);
  const active=list.filter(n=>!n.back);
  const first=active.find(n=>n.e.type==="character") ?? active[0] ?? list[0];
  return {view,byId,list,edges,first,ages,missing,gap:rangeText(missing),latest:view.chapters.at(-1)?.chapter};
}

export function pairing(sky,a=sky.first,b=null,leaf=null) {
  if(!a) return {ends:[]};
  if(!b) {
    const first=a.e.facts.find(f=>{
      const targets=new Set(refIds(f.text).filter(id=>a.links.has(id)));
      return targets.size===1;
    });
    const id=first ? refIds(first.text).find(id=>a.links.has(id)) : a.links.keys().next().value;
    b=sky.byId.get(id);
    leaf=first;
  }
  const pages=b ? a.links.get(b.id) : [];
  const index=leaf ? pages.indexOf(leaf) : 0;
  const pool=sky.list.filter(n=>a.links.has(n.id) && n!==b);
  const ends=[];
  while(ends.length<3 && pool.length) {
    const rank=n=>{
      const sep=Math.min(...[a,b,...ends].map(o=>Math.abs(o.z-n.z)));
      return (0.65+sep)*Math.log(2+a.links.get(n.id).length)*Math.log(4+n.w)/(1+n.e.name.length/14);
    };
    pool.sort((l,r)=>rank(r)-rank(l));
    ends.push(pool.shift());
  }
  return {a,b,pages,index,f:pages[index],ends};
}

export function correction(f,v) {
  return f.correctedBy ? '<span class="revision">Corrected in chapter '+f.correctedBy.chapter+' · '+words(f.correctedBy,v)+'</span>' : "";
}

export function reading(sky,n,story) {
  const {e}=n,v=sky.view;
  const fact=f=>'<p>'+words(f,v)+correction(f,v)+'</p>';
  const label=s=>'<h3>'+escape(s)+'</h3>';
  const item=f=>label(date(f.chapter)+(f.about===n.id?"":" · Mentioned under "+v.entities.get(f.about).name))+fact(f);
  const solo=!e.facts.length;
  const head='<h1>'+escape(e.name)+'</h1><p class="when">'+escape(e.type)+' · Last mentioned in chapter '+e.lastSeen+'</p>';
  let body="";
  if(!story) {
    const rows=solo ? e.mentions : e.facts;
    body='<h2>'+(solo ? "Mentions on other pages":"Latest facts")+'</h2>';
    body+=[...rows].reverse().slice(0,solo?rows.length:3).map(item).join("");
    if(!solo && e.mentions.length) body+=item(e.mentions.at(-1));
    if(!rows.length) body+='<p>No facts recorded here yet.</p>';
  } else {
    const {pieces,uncovered}=synopsisFor(e);
    const rows=(solo?e.mentions:uncovered).map(f=>({...f,from:f.chapter,to:f.chapter}));
    const all=[...pieces,...rows].sort((a,b)=>a.from-b.from || time(a,b));
    body='<h2>Story so far</h2>';
    let previous=0;
    for(const p of all) {
      const gap=sky.missing.filter(c=>c>previous && c<p.from);
      if(gap.length) body+='<p class="gap">'+rangeText(gap)+' not written yet in the wiki</p>';
      if(p.chapter) body+=item(p);
      else body+=label(date(p.from,p.to))+fact(p);
      previous=p.to;
    }
    if(!all.length) body+='<p>No facts recorded here yet.</p>';
  }
  return head+body;
}
