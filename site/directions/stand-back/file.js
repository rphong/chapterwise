import {refIds, renderRefs, synopsisFor, rangeText, weight} from "../../core/gate.js";

export const esc = value => String(value).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
export const date = f => f.chapter + "/" + (f.order+1);
export const newest = (a,b) => (b.to ?? b.chapter)-(a.to ?? a.chapter) || b.order-a.order;
export const key = s => s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();

export function library(view,book) {
  const items = [...view.entities.values()].sort((a,b)=>weight(b)-weight(a));
  const missing = [];
  for (let n=book.first_chapter;n<=view.pos;n++) if (!view.byChapter.has(n)) missing.push(n);

  // Keep the names available at the end of each written chapter. The same
  // ID can have several names. Only the heading uses the current one.
  const wording = new Map();
  const then = {entities:new Map()};
  for (const ch of view.chapters) {
    for (const e of ch.entities) then.entities.set(e.id,e);
    for (const f of ch.facts) {
      const e = then.entities.get(f.about);
      if (e && f.slot==="name" && f.alias && key(f.alias)!==key(e.name))
        then.entities.set(e.id,{id:e.id,name:f.alias});
    }
    for (const f of [...ch.facts,...(ch.synopses ?? [])]) {
      if (!f.id && f.to!==ch.chapter) continue;
      const parts = [];
      renderRefs(f.text,then,(e,label)=>{parts.push({id:e.id,label});return "";},
        label=>{parts.push({label});return "";});
      wording.set(f.id ?? f,parts);
    }
  }

  function prose(f,mark) {
    const parts = wording.get(f.id ?? f);
    return parts.map(({id,label})=>id && id===mark ? "<u>"+esc(label)+"</u>" : esc(label)).join("");
  }
  function correction(f) {
    const updates = [];
    if (f.corrects && view.facts.has(f.corrects)) updates.push("Corrects "+date(view.facts.get(f.corrects)));
    if (f.correctedBy) updates.push("Corrected by "+date(f.correctedBy));
    return updates.length ? " · "+updates.join(" · ") : "";
  }
  function tally(e,from) {
    const filed = e.facts.filter(f=>f.chapter>=from);
    const links = new Map();
    for (const f of filed) {
      for (const id of new Set(refIds(f.text))) {
        const other = view.entities.get(id);
        if (!other || id===e.id || other.intro>f.chapter) continue;
        if (!links.has(id)) links.set(id,[]);
        links.get(id).push(f);
      }
    }
    const best = Math.max(0,...Array.from(links.values(),rows=>rows.length));
    const tied = [...links.keys()].filter(id=>links.get(id).length===best).map(id=>view.entities.get(id));
    return {total:filed.length,tied,links};
  }
  function latest(e) {
    const own=e.facts.length>0;
    return {own, facts:(own ? e.facts : e.mentions).slice(-2).reverse()};
  }
  function story(e) {
    const {pieces,uncovered}=synopsisFor(e);
    return [...pieces,...uncovered].sort(newest);
  }
  return {items,missing:rangeText(missing),prose,correction,tally,latest,story};
}
