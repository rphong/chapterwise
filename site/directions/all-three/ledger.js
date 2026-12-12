import { REF, refIds, synopsisFor, weight, rangeText } from "../../core/gate.js";

export const esc = s => String(s).replace(/[&<>"']/g, x =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[x]));
export const date = f => f.chapter + '/' + (f.order + 1);
const when = r => r.chapter ?? r.to;
const newest = (a,b) => when(b)-when(a) || b.order-a.order;
const key = s => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const peak = 'tingen-city', next = 'khoy-university', left = 'gray-eyed-inspector', right = 'azik';
export const ends = [[0,1], [0,2], [1,2]];

export function indexOfView(view, first) {
  const {entities, chapters, facts} = view;
  const names = new Map(), files = new Map(), members = new Map();
  const entries = [...entities.values()].sort((a,b)=>weight(b)-weight(a) || a.name.localeCompare(b.name));
  const missing = [];
  for (let n=first; n<=view.pos; n++) if (!view.byChapter.has(n)) missing.push(n);

  // Replay only heading changes. A bare link takes the last spelling at the end of its own chapter.
  for (const ch of chapters) {
    for (const e of ch.entities) {
      names.set(e.id, [{at:ch.chapter, label:e.name}]);
      files.set(e.id, new Set());
    }
    for (const f of ch.facts) {
      const history = names.get(f.about);
      if (history && f.slot==='name' && f.alias && key(f.alias)!==key(history.at(-1).label))
        history.push({at:ch.chapter, label:f.alias});
      const set = new Set([f.about, ...refIds(f.text)].filter(id=>names.has(id)));
      members.set(f.id, set);
      for (const id of set) files.get(id).add(f.id);
    }
  }
  const label = (id, at=view.pos) => names.get(id)?.findLast(x=>x.at<=at)?.label;
  const short = [...facts.values()].flatMap(f=>[...f.text.matchAll(REF)])
    .find(m=>m[1]===peak && m[2])?.[2];
  const name = id=>id===peak && short ? short : label(id);
  function common(ids) {
    if (!ids.every(id=>files.has(id))) return [];
    const pool = ids.map(id=>files.get(id)).sort((a,b)=>a.size-b.size);
    return [...pool[0]].filter(k=>pool.every(set=>set.has(k))).map(k=>facts.get(k)).sort(newest);
  }
  function options(a,b) {
    // Build the two neighbourhoods independently. Never rank a suggestion by the centre.
    function neighbours(id) {
      const set = new Set();
      for (const k of files.get(id)) for (const m of members.get(k)) set.add(m);
      return set;
    }
    const l=neighbours(a), r=neighbours(b);
    return entries.filter(e=>e.id!==a && e.id!==b && l.has(e.id) && r.has(e.id));
  }
  const start = [peak,left,right].map(id=>files.has(id)?id:null);
  if (!common(start.slice(1)).length) {
    start[1] ||= entries[0]?.id;
    const pair = entries.find(e=>e.id!==start[1] && common([e.id,start[1]]).length && options(e.id,start[1]).length);
    if(pair) {
      start[2]=pair.id;
      const candidates=options(start[1],start[2]);
      start[0]=(candidates.find(e=>!common([e.id,...start.slice(1)]).length) ?? candidates[0]).id;
    }
  }
  for (const i of [1,2,0]) if (!start[i]) {
    const picked = start.filter(Boolean);
    const candidate = entries.find(e=>!picked.includes(e.id) && picked.every(id=>common([id,e.id]).length));
    start[i] = (candidate || entries.find(e=>!picked.includes(e.id)))?.id;
  }
  function cast(ids=start, keep=null) {
    const pairs = ends.map(pair=>common(pair.map(i=>ids[i])));
    const shared = common(ids);
    const picked = shared.find(f=>f.id===keep) ?? shared[0];
    const shown = pairs.map(list=>list.find(f=>f.id===picked?.id) ?? list[0]);
    const choices = options(ids[1],ids[2]).filter(e=>e.id!==ids[0]);
    const want = ids[0]===peak ? next : peak;
    const trial = choices.find(e=>e.id===want) ?? choices[0] ??
      entries.find(e=>!ids.includes(e.id));
    return {ids,pairs,shared,picked,shown,trial};
  }
  function latest(id) {
    const e=entities.get(id);
    return (e.facts.length ? e.facts : e.mentions).slice().sort(newest).slice(0,2);
  }
  function story(id) {
    const e=entities.get(id), {pieces,uncovered}=synopsisFor(e);
    return [...pieces,...uncovered,...(e.facts.length?[]:e.mentions)].sort(newest);
  }
  function prose(r, marked=[]) {
    let out='', last=0;
    for (const m of r.text.matchAll(REF)) {
      out+=esc(r.text.slice(last,m.index));
      const word=label(m[1],when(r)), grip=marked.indexOf(m[1]);
      const text=esc(m[2] ?? word ?? '…');
      out+=word ? `<a href="#read" data-read="${esc(m[1])}"${grip<0?'':` data-grip="${grip}"`}>${text}</a>` : text;
      last=m.index+m[0].length;
    }
    return out+esc(r.text.slice(last));
  }
  function correction(f) {
    const prior=facts.get(f.corrects), later=f.correctedBy;
    return (prior?`<strong>Corrects ${date(prior)}</strong> `:'')+
      (later?`<strong>Corrected at ${date(later)}</strong> ${prose(later)}`:'');
  }
  return {name,label,entries,entities,cast,start,options,common,prose,latest,story,correction,
    gaps:rangeText(missing)};
}
