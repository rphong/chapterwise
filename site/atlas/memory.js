import { indexNames } from "./search.js";
import { weight, rangeText, synopsisFor, renderRefs, renderSources, refIds, loreFor } from "../core/gate.js";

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
  return {view,index:indexNames(list),byId,list,edges,first,ages,missing,gap:rangeText(missing),latest:view.chapters.at(-1)?.chapter};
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
// Who they are, in one line from the reader's view: the first sentence of their article's lede, else of the
// latest story-so-far piece, else their role, else their latest fact or mention.
export function who(v,e) {
  const piece=loreFor(e)?.lede ?? synopsisFor(e).pieces.at(-1);
  const f=piece ?? e.slots.get("role") ?? e.facts.at(-1) ?? e.mentions.at(-1);
  return f ? firstSentence(plain(f,v)) : "";
}

export function correction(f,v) {
  return f.correctedBy ? '<span class="revision">Corrected in chapter '+f.correctedBy.chapter+'. '+words(f.correctedBy,v)+'</span>' : "";
}
const dateLine=(title,f,sky)=>'<section><h3>'+escape(title)+'</h3><p>'+words(f,sky.view)+correction(f,sky.view)+'</p></section>';

export function related(sky,n) {
  return [...n.links].map(([id,facts])=>({n:sky.byId.get(id),f:facts.at(-1),count:facts.length}))
    .sort((a,b)=> time(b.f,a.f) || b.count-a.count || b.n.w-a.n.w);
}

// The entry is rebuilt on navigation. Keep its listeners on the reading pane.
const pane = globalThis.document?.getElementById("read");
pane?.addEventListener("click", (event) => {
  const mark = event.target.closest(".source-mark");
  if (mark) mark.nextElementSibling.showModal();
});
pane?.addEventListener("keydown", (event) => {
  // Let the dialog handle Escape without also closing the Atlas entry.
  if (event.target.closest(".sources")) event.stopPropagation();
});

// An entity's lore article as the reader's chapter allows: the lede, each section, then the facts it does
// not hold yet, dated like the rest of the entry.
function article(a,sky) {
  const v=sky.view;
  const item=f=>'<li>'+words(f,v)+correction(f,v)+'</li>';
  const paragraph=b=>(b===a.lede ? '<p class="lede">' : '<p>')+words(b,v)+'</p>'+renderSources(b,v,item);
  let out=a.lede ? paragraph(a.lede) : "";
  for(const s of a.sections) out+='<h2>'+escape(s.title)+'</h2><section class="lore">'+s.blocks.map(paragraph).join("")+'</section>';
  if(a.pending.length) out+='<h2>Not yet in the article</h2>'+a.pending.map(f=>dateLine(date(f.chapter),f,sky)).join("");
  return out;
}

// The entry's text in each mode. With an article, "facts" shows the article and "story" lists every fact by
// chapter (the chapter notes) in place of the story-so-far pieces.
export function reading(sky,n,mode,via) {
  const {e}=n,v=sky.view;
  const art=loreFor(e);
  const item=f=>dateLine(date(f.chapter)+(f.about===n.id?"":" in "+v.entities.get(f.about).name),f,sky);
  if(mode==="ties") return related(sky,n).map(({n:other,f})=>
    '<button class="tie" data-to="'+escape(other.id)+'"><strong>'+escape(other.e.name)+'</strong>'+
    '<em>'+date(f.chapter)+'</em><span>'+words(f,v)+correction(f,v)+'</span></button>').join("");
  if(mode==="story") {
    const {pieces,uncovered}=art ? {pieces:[],uncovered:e.facts} : synopsisFor(e);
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
  let text='';
  const link=via && n.links.get(via.id)?.at(-1);
  if(link) text+='<button class="return" data-to="'+escape(via.id)+'">Back to '+escape(via.e.name)+'</button>'+
    dateLine('Connected in chapter '+link.chapter,link,sky);
  if(art) return text+article(art,sky);
  const latest=[...e.facts].reverse();
  if(e.mentions.length && (!latest.length || time(e.mentions.at(-1),latest[0])>0)) latest.unshift(e.mentions.at(-1));
  const role=e.slots.get("role") ?? e.slots.get("affiliation");
  if(role && role!==link && !latest.slice(0,3).includes(role)) text+=dateLine((role.slot==="role"?"Role":"Affiliation")+" in chapter "+role.chapter,role,sky);
  const facts=(e.facts.length ? latest : [...e.mentions].reverse()).filter(f=>f!==link);
  if(facts.length) text+='<h2>'+(e.facts.length?'Latest facts':'Mentions')+'</h2>'+facts.slice(0,3).map(item).join("");
  return text || '<p>No facts recorded here yet.</p>';
}
