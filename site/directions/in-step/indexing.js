import {buildView,rangeText,refIds,renderRefs,synopsisFor,weight} from '../../core/gate.js';

export const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const address=f=>f.chapter+'/'+(f.order+1);
export const numeral=n=>n+(['th','st','nd','rd'][n%100>=11&&n%100<=13?0:n%10]||'th');
export const amount=n=>n+' fact'+(n===1?'':'s');
export const sheets=n=>n+(n===1?' leaf':' leaves');
export const newest=e=>e.facts.slice(-2).reverse();
const span=p=>p.from===p.to?p.from:p.from+'–'+p.to;
const initial=['gray-eyed-inspector','kenley-white','baronet-pound'];
export const alternate='mike-joseph';

export function makeIndex(view,manifest){
  const gaps=[],runs=[];
  for(let n=manifest.first_chapter;n<=view.pos;n++){
    if(!view.byChapter.has(n)){gaps.push(n);continue}
    if(runs.at(-1)?.end!==n-1)runs.push({start:n});
    runs.at(-1).end=n;
  }
  // Rebuild from the confirmed prefix. Keep a small cache of complete stops,
  // and only name maps for the dates embedded in passages.
  const stops=new Map(),labels=new Map();
  function at(n){
    if(n===view.pos)return view;
    if(!view.byChapter.has(n))throw Error('No page');
    if(!stops.has(n)){
      if(stops.size>=7)stops.delete(stops.keys().next().value);
      stops.set(n,buildView(view.chapters,n));
    }
    return stops.get(n);
  }
  function words(text,n,id){
    if(!labels.has(n)){
      const entities=new Map();
      for(const [key,e] of at(n).entities)entities.set(key,{id:key,name:e.name});
      labels.set(n,{entities});
    }
    return renderRefs(text,labels.get(n),(e,label)=>
      `<a href="#read" data-read="${esc(e.id)}"${e.id===id?' class="hit"':''}>${esc(label)}</a>`,esc);
  }
  function line(f,end,id){
    const other=f.correctedBy;
    const original=f.corrects&&end.facts.get(f.corrects);
    return words(f.text,f.chapter,id)
      +(original?`<small>Corrects ${address(original)}</small>`:'')
      +(other?`<small>Corrected at ${address(other)}</small>${words(other.text,other.chapter,id)}`:'');
  }
  function story(e){
    const {pieces,uncovered}=synopsisFor(e);
    return [...pieces,...uncovered].sort((a,b)=>(b.to??b.chapter)-(a.to??a.chapter)||
      (b.order??-1)-(a.order??-1)).map(f=>{
        if(f.chapter)return `<p><b>${address(f)}</b>${line(f,view,e.id)}</p>`;
        const corrections=f.basis.map(key=>view.facts.get(key)?.correctedBy).filter(Boolean);
        return `<p><b>Chapters ${span(f)}</b>${words(f.text,f.to,e.id)}
        ${corrections.map(c=>`<small>Correction at ${address(c)}</small>${line(c,view,e.id)}`).join('')}</p>`;
      }).join('');
  }
  function entry(id,k){
    const dates=tracks.get(id);
    const index=Math.min(k,dates.length-1),now=dates[index],prev=dates[Math.max(0,index-1)];
    const end=at(now),e=end.entities.get(id);
    const facts=e.facts.filter(f=>f.chapter===now);
    const mentions=e.mentions.filter(f=>f.chapter===now);
    const summary=end.byChapter.get(now).summary;
    const linked=refIds(summary).includes(id);
    const rename=facts.findLast(f=>f.slot==='name');
    const trigger=rename??(facts.length?(index===opening?facts.at(-1):facts[0]):mentions[0]);
    const memo=facts.length?'About':mentions.length?'Mention':linked?'Summary link':'Introduction';
    const to=dates[index+1]??now;
    return {id,index,now,prev,to,first:dates[0],total:dates.length,dates,e,trigger,summary,linked,
      facts,mentions,memo,latest:e.facts.at(-1),leaves:to-now,park:k>index};
  }
  function source(r,f=r.trigger){
    if(f)return line(f,at(r.now),r.id);
    return r.linked?words(r.summary,r.now,r.id):esc(r.e.name);
  }
  function pairs(k){
    const groups=new Map(),list=[];
    // Break ties by stable ID, independent of any later record counts.
    for(const id of [...tracks.keys()].sort()){
      const dates=tracks.get(id);
      if(!dates[k+1])continue;
      const n=view.entities.get(id).facts.filter(f=>f.chapter<=dates[k]).length;
      const key=[n,dates[k+1]-dates[k]].join('/');
      if(!groups.has(key))groups.set(key,[]);
      for(const other of groups.get(key))list.push([other,id]);
      groups.get(key).push(id);
    }
    return list;
  }
  const directory=[...view.entities.values()].sort((a,b)=>weight(b)-weight(a));
  const tracks=new Map();
  function setRun(run){
    tracks.clear();
    if(!run)return;
    for(const e of directory){
      if(e.type!=='character')continue;
      const dates=[...e.appearances].filter(n=>n>=run.start&&n<=run.end).sort((a,b)=>a-b);
      if(dates.length)tracks.set(e.id,dates);
    }
  }
  setRun(runs.at(-1));
  // Start one beat before the comparison landing.
  const opening=2;
  const example=initial.every(id=>tracks.get(id)?.length>opening+1);
  const ids=example?initial.slice():[...tracks.keys()].slice(0,initial.length);
  return {words,line,story,entry,source,pairs,tracks,view,at,directory,example,ids,
    k:example?opening:0,runs,setRun,gaps:rangeText(gaps)};
}
