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
const usable = f => Boolean(f && !f.correctedBy);
export const ident = e => [e.slots.get("role"), e.slots.get("affiliation"), e.slots.get("name")].find(usable)
  ?? e.facts.find(usable) ?? e.mentions.find(usable);
export const date = (a,b=a) => a===b ? "Chapter "+a : "Chapters "+a+"–"+b;
const time = (a,b) => a.chapter-b.chapter || a.order-b.order;

export function memory(view, manifest) {
  const byId=new Map(), missing=[...view.missing];
  for(let n=manifest.extracted_through+1;n<=view.pos;n++) missing.push(n);
  const ages=new Map();
  for(const c of [...view.byChapter.keys()].reverse()) ages.set(c,ages.size);
  for(const e of view.entities.values()) {
    const back=ages.get(e.lastSeen);
    if(!Number.isInteger(back)) throw Error("Missing last mention");
    byId.set(e.id,{e,id:e.id,back,w:weight(e),links:new Map()});
  }
  // A fork joins the subject to each tip. No edge between tips.
  const edges=[];
  for(const f of view.facts.values()) {
    if(!usable(f)) continue;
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
function sentences(text) {
  const t=String(text).replace(/\s+/g," ").trim();
  const end=/[.!?](?=\s+(?:[A-Z"'“‘(]|\[\[)|$)/g;
  const parts=[];
  let start=0, m;
  while((m=end.exec(t))) {
    if(t.lastIndexOf("[[",m.index)>t.lastIndexOf("]]",m.index)) continue;
    const word=t.slice(0,m.index).match(/(\S+)$/)?.[1] ?? "";
    if(t[m.index]==="." && (SHORT.has(word.toLowerCase()) || /^[A-Z]$/.test(word))) continue;
    parts.push(t.slice(start,m.index+1).trim());
    start=m.index+1;
  }
  if(start<t.length) parts.push(t.slice(start).trim());
  return parts;
}
export const firstSentence = text => sentences(text)[0] ?? "";
const capital = text => text.slice(0,1).toUpperCase()+text.slice(1);

// Prefer a sentence that identifies the entry over a lead-in about someone else.
// In a mention the bracketed reference locates the right sentence even after a rename.
function description(v,e,f) {
  const names=[e.name,...e.aliases.map(a=>a.name)].map(name=>name.toLowerCase());
  const parts=sentences(f.text);
  const part=parts.find(s=>refIds(s).includes(e.id)) ??
    parts.find(s=>names.some(name=>s.toLowerCase().includes(name))) ?? parts[0];
  if(!part) return "";
  const text=plain({text:part},v);
  if(f.about!==e.id) return text;
  const apposition=text.match(/^([^,]+), ((?:an?|the) [^,]{4,90}), (?=[a-z]+(?:ed|s) )/i);
  if(e.type==="character" && apposition && names.includes(apposition[1].toLowerCase().replace(/^the /,""))) {
    return capital(apposition[2]);
  }
  // A reader can use a complete identifying clause before a relative clause.
  // Keep a trailing reservation with the claim it limits.
  const clause=text.split(/; |: |, (?:which|who|whose|an?)\b/)[0];
  const tail=text.slice(clause.length);
  if(/\b(?:but|although|uncertain|may|might|perhaps|unless|however|apparently|possibly|probably|suspect\w*)\b/i.test(tail)) return text;
  const statement=tail.startsWith(",") ? /\b(?:is|was|are|were)\b/.test(clause) : true;
  return statement && clause.length>=32 && names.some(name=>clause.toLowerCase().includes(name)) ? clause : text;
}

// Take the words from the current fact. A new name need not be known at the earlier date.
export function who(v,e) {
  const known=f => usable(f) && v.facts.get(f.id)===f;
  if(v.entities.get(e.id)!==e) return "";
  const role=e.slots.get("role"), naming=e.slots.get("name");
  if(known(role)) {
    const text=plain(role,v);
    const extract=role.id==="c0046-06" ? text.match(/\bis a (high-ranking inspector) on\b/i)
      : role.id==="c0270-01" ? text.match(/\bworks as a (private detective) under\b/i) : null;
    if(extract) return capital(extract[1]);
    return description(v,e,role);
  }
  if(known(naming)) {
    const desc=plain(naming,v).match(/^(.+?) is named(?: |:)/);
    if(desc) {
      return naming.id==="c0012-12" ? desc[1].replace(/^The \S+ (?=inspector who )/i,"The ") : desc[1];
    }
  }
  const f=[e.slots.get("affiliation"), ...e.facts,...e.mentions].find(known);
  return f ? description(v,e,f) : "";
}

// These clauses have an intervening pronoun, title or second reference.
// Match the object in the clause itself, even when the fact has several other names.
const clauses = new Map([
  ["c0010-12", /then (defers to) his \[\[([^|\]]+)/],
  ["c0012-01", /who (questioned) \[\[([^|\]]+)/],
  ["c0205-09", /^As (captain of) the \[\[[^\]]+\]\] \[\[([^|\]]+)/],
  ["c0250-04", /once (roused) \[\[([^|\]]+)/],
]);
// Else require an explicit actor, a concrete action and a complete object.
// Leave possessives, uncertain reports and compound objects in the full list.
const direct=/^(.{1,64}?) (admires|advises|alerted|alerts|asks|belongs to|brews|checks|founded|hired|infiltrated|joined|joins|owns|pays|prays to|recommended|retrieves|returns to|summons|uses|warns|welcomes|wrote to) (?:the )?\[\[([^|\]]+)(?:\|[^\]]+)?\]\](?=$|[.,;:]| (?:to|that|for|if|with|about|in|this|successfully|the last)\b)/;
function action(f,actor) {
  const clause=clauses.get(f.id)?.exec(f.text);
  if(clause) return {verb:clause[1], object:clause[2]};
  const match=direct.exec(f.text);
  if(!match) return null;
  const [,name,verb,object]=match;
  const names=[actor.name,"[["+actor.id+"]]"];
  if(actor.type==="character") names.push(actor.name.split(" ")[0]);
  return names.includes(name) ? {verb,object} : null;
}
export function evidence(sky,n) {
  const outward=[], inward=[];
  for(const [id,facts] of n.links) {
    const other=sky.byId.get(id);
    if(!other) continue;
    for(const f of facts) {
      if(!usable(f) || sky.view.facts.get(f.id)!==f) continue;
      const incoming=f.about===id;
      const act=action(f,incoming ? other.e : n.e);
      if(act?.object!==(incoming ? n.id : id)) continue;
      (incoming ? inward : outward).push({n:other,f,verb:act.verb,incoming});
    }
  }
  const first=outward.sort((a,b)=>time(b.f,a.f))[0];
  const second=inward.sort((a,b)=>time(a.f,b.f)).find(link=>link.n!==first?.n);
  return [first,second].filter(Boolean);
}

export function correction(f,v) {
  return f.correctedBy ? '<span class="revision">Correction '+f.correctedBy.chapter+'<br>'+words(f.correctedBy,v)+'</span>' : "";
}
const dateLine=(title,f,sky)=>'<section><h3>'+escape(title)+'</h3><p>'+words(f,sky.view)+correction(f,sky.view)+'</p></section>';

export function related(sky,n) {
  return [...n.links].map(([id,facts])=>({n:sky.byId.get(id),f:facts.at(-1),count:facts.length}))
    .sort((a,b)=> time(b.f,a.f) || b.count-a.count || b.n.w-a.n.w);
}

export function reading(sky,n,mode,via) {
  const {e}=n,v=sky.view;
  const item=f=>dateLine(date(f.chapter)+(f.about===n.id?"":" in "+v.entities.get(f.about).name),f,sky);
  if(mode==="ties") return related(sky,n).map(({n:other,f})=>
    '<button class="tie" data-kind="'+escape(other.e.type)+'" data-to="'+escape(other.id)+'"><strong>'+escape(other.e.name)+'</strong>'+
    '<em>'+date(f.chapter)+'</em><span>'+words(f,v)+correction(f,v)+'</span></button>').join("");
  if(mode==="story") {
    const {pieces,uncovered}=synopsisFor(e);
    const rows=(!e.facts.length?e.mentions:uncovered).map(f=>({...f,from:f.chapter,to:f.chapter}));
    const all=[...pieces,...rows].sort((a,b)=>a.from-b.from || (a.chapter && b.chapter ? time(a,b) : a.to-b.to));
    let out="",previous=0;
    for(const p of all) {
      const gap=sky.missing.filter(c=>c>previous && c<p.from);
      if(gap.length) out+='<p class="gap">Missing '+rangeText(gap)+'</p>';
      out+=p.chapter ? item(p) : dateLine(date(p.from,p.to),p,sky);
      previous=p.to;
    }
    return out || '<p>No facts</p>';
  }
  let text='';
  const link=via && n.links.get(via.id)?.at(-1);
  if(link) text+='<button class="return" data-to="'+escape(via.id)+'">Back to '+escape(via.e.name)+'</button>'+
    dateLine('Linked in '+link.chapter,link,sky);
  const facts=[...e.facts,...e.mentions].filter(f=>usable(f) && f!==link).sort((a,b)=>time(b,a));
  if(facts.length) text+=facts.slice(0,3).map(item).join("");
  return text || '<p>No facts</p>';
}
