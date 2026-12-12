import {Wiki,position} from '../../core/wiki.js';
import {synopsisFor} from '../../core/gate.js';
import {alternate,makeIndex,address,esc,numeral,amount,sheets,newest} from './indexing.js';
import {createPress,Rustle} from './leaves.js';
import {dies,instrument} from './brass.js';

const $=s=>document.querySelector(s);
const main=$('main'),dialog=$('dialog');
const compact=matchMedia('(max-width: 940px)');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const frame=new URLSearchParams(location.search).get('frame');
const sid='lotm', sound=new Rustle(), travel=120;
const icon=(path)=>`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
const search=icon('M17 10a7 7 0 1 0 -14 0a7 7 0 1 0 14 0M15 15l6 6');
const back=icon('M20 12H4l7 -7M4 12l7 7');
const next=icon('M4 12H20l-7 -7M20 12l-7 7');
const library=icon('M3 5v15M7 4v16M11 7v13M15 5l5 15');
const mute=icon('M3 9h4l6 -5v16l-6 -5H3ZM17 10l5 5m0 -5l-5 5');
const loud=icon('M3 9h4l6 -5v16l-6 -5H3ZM16 8q4 4 0 8M19 5q7 7 0 14');
let book,idx,pos,run,ids,k,tick,rows,chosen,pinned,example,pairIndex,read,tab,focus,leaf,selectedFact;
let epoch=0,request,goal,drag,press,plain,geometry,space,revision,swapping;
const moving=()=>tick%travel!==0;
const phase=()=>tick%travel/travel;
const limit=()=>Math.max(0,...ids.map(id=>idx.tracks.get(id).length-1));
const title=()=>esc(book.title);
const total=()=>book.last_chapter.toLocaleString('en-US');
const name=r=>esc(r.e.name);
const readButton=()=>rows[chosen]?`<button class="read" data-read="${rows[chosen].id}">Read ${name(rows[chosen])}</button>`:'';
const stamp=r=>r.trigger?address(r.trigger):r.now;
const through=()=>`through ${pos}`;
const stopped=r=>`${numeral(r.index+1)} of ${r.total} ${through()}`;
const tag=r=>r.facts.length?`About ${name(r)}`:r.memo+(!r.mentions.length&&r.linked||r.mentions.length&&!r.linked?' only':'');
const datePair=r=>r.leaves?`${r.now} → ${r.to}`:stopped(r);
const listDates=r=>Array.from({length:r.leaves},(_,i)=>r.now+i+1);
function header(){
  return `<header><a href="../../index.html">${library} Library</a><i>${title()}</i>
   ${pos?`<button data-do="chapter" class="finish">Finished <strong>${pos}</strong> of ${total()} ﹀</button>
    <button data-do="find">${search}Find</button>`:`<span>${total()} chapters</span>`}</header>
    ${idx?.gaps?`<div class="gaps">${idx.gaps.split(', ').map(gap=>'Not written yet '+gap).join(' / ')} &nbsp; ${idx.runs.length>1?
      `Restart index <select aria-label="Written stretch">${idx.runs.map((r,i)=>`<option value="${i}" ${r===run?'selected':''}>${r.start}–${r.end}</option>`).join('')}</select>`:''}</div>`:''}`;
}
function form(){
  return `<form><label for="number">Last chapter finished?</label>
    <input required id="number" type="number" inputmode="numeric" min="${book.first_chapter}" max="${book.last_chapter}" value="${pos??''}">
    <button type="submit">Set chapter</button></form>`;
}
function remember(){
  rows=idx?ids.map((id,i)=>({...idx.entry(id,k),i})):Array.from({length:3},(_,i)=>({i,now:0,to:0,first:0,leaves:0,prev:0}));
}
function switchName(i,id){
  if(!idx.tracks.has(id))return;
  const old=ids.indexOf(id);
  if(old>=0)ids[old]=ids[i];
  ids[i]=id;chosen=i;example=false;
  k=Math.min(Math.round(tick/travel),limit());tick=k*travel;
  focus=selectedFact=leaf=null;
}
function match(){
  const slots=ids.map((_,i)=>i).filter(i=>i!==pinned).slice(-2);
  if(slots.length<2)return;
  const pairs=idx.pairs(k).filter(pair=>ids.every((id,i)=>slots.includes(i)||!pair.includes(id)));
  if(!pairs.length){showBox('No equal strides here','<p>Try another step or pin a different name.</p>');return}
  for(let i=0;i<pairs.length;i++){
    const pair=pairs[pairIndex++%pairs.length];
    if(pairs.length>1&&slots.every(s=>pair.includes(ids[s])))continue;
    slots.forEach((s,i)=>ids[s]=pair[i]);
    chosen=slots[0];focus=leaf=selectedFact=null;example=false;tick=k*travel;
    draw();break;
  }
}
function stop(){
  cancelAnimationFrame(request);request=null;goal=null;
}
function seek(t,silent=false){
  const old=tick;
  tick=Math.max(0,Math.min(limit()*travel,Math.round(t)));
  if(!silent&&sound.ctx&&tick!==old){
    const edge=Math.floor(Math.min(old,tick)/travel);
    for(const [i,id] of ids.entries()){
      const dates=idx.tracks.get(id);
      if(!dates[edge+1])continue;
      const n=dates[edge+1]-dates[edge];
      for(let j=0;j<n;j++){
        const moment=travel*(edge+.28+.44*(j+.5)/n);
        if(Math.min(old,tick)<moment&&Math.max(old,tick)>=moment)
          sound.play(i+j,Math.abs(moment-old)/travel*.6+i*.006);
      }
    }
  }
  k=Math.floor(tick/travel);
  if(!moving()&&tick!==old&&example)chosen=k===idx.k+1?ids.length-1:0;
}
function play(dir){
  if(request&&goal===dir){stop();draw();return}
  stop();leaf=focus=selectedFact=null;
  const target=travel*(dir>0?Math.floor(tick/travel)+1:Math.ceil(tick/travel)-1);
  if(plain){seek(target,true);draw();return}
  const start=performance.now(),origin=tick;
  goal=dir;revision=null;
  function animate(t){
    const delta=Math.min(Math.abs(target-origin),Math.max(1,Math.round((t-start)/1250*travel)));
    seek(origin+dir*delta);
    if(tick===target||tick===0||tick===limit()*travel){stop();draw();return}
    request=requestAnimationFrame(animate);
    draw(true);
  }
  request=requestAnimationFrame(animate);
}
function preset(){
  if(!idx.example)return;
  const record=n=>{while(tick!==n)seek(tick+Math.sign(n-tick),true)};
  const start=tick;
  if(frame==='2')record(start+travel/2);
  if(frame==='3'||frame==='4'){
    record(start+travel);
    if(frame==='4'&&idx.tracks.has(alternate)&&idx.tracks.get(alternate).length===idx.k+1){
      record(start);
      switchName(1,alternate);
      record(start+travel);
      openRead(alternate);tab='story';
    }
  }
}
function spread(r){
  const {i}=r;
  const info=pos?`<button class="name" data-read="${r.id}">${name(r)}</button>
   <div class="facts"><strong>${r.e.facts.length}</strong> ${r.e.facts.length===1?'fact':'facts'}</div>
   <div class="datesLine"><div class="detail">${r.latest?`Latest ${address(r.latest)}`:'No own facts'}</div>
   ${!r.facts.length?`<div class="detail reason">${r.memo} ${stamp(r)}</div>`:''}</div>`:'';
  return `<article class="volume" data-row="${i}">
    <svg class="book" aria-hidden="true"><use href="#paperback" width="100%" height="100%"/></svg>
    <svg class="ruler" aria-hidden="true"></svg>
    <div class="copy">${info}</div>
    ${idx&&!moving()?`<div class="cue">${r.park?`Parked<small>${stopped(r)}</small>`:r.leaves?`<span>${sheets(r.leaves)}</span><small>to Ch. ${r.to}</small>
      <svg viewBox="0 0 84 32" aria-hidden="true"><path d="M76 4Q58 29 12 16M21 11L10 16 19 25" stroke="currentColor" stroke-linecap="round" stroke-width="2.2" fill="none"/></svg>`:`<small>${stopped(r)}</small>`}</div>`:''}
    ${pos?`<button class="pad" data-evidence="${i}" aria-label="Chapter ${r.now}, ${esc(r.memo)}"><span>${r.now}</span></button>
      ${moving()?`<button class="throw" data-leaves="${i}">${datePair(r)}<b>${sheets(r.leaves)}</b></button>`:''}
      <div class="catch"></div>`:i===1?form():''}
    <svg class="legs" aria-hidden="true"></svg>
   </article>`;
}
function strip(){
  return `<section class="strip">${rows.map(r=>`<button data-evidence="${r.i}" class="${chosen===r.i?'picked':''}">
   <strong>${name(r)}</strong>
   <div class="miniature"><svg viewBox="0 0 118 50" aria-hidden="true">
      <use href="#paperback" width="118" height="45" y="6"/>
      <path d="M55 39 Q30 30 12 33" stroke="#b48c47" fill="none"/>
      ${instrument({...r,h:49,w:118},0,Math.min(2,34/Math.max(1,...rows.map(s=>s.now-s.prev))),false,false).top}
     </svg><span class="miniDate">Ch. ${r.now}</span></div>
   <big>${r.e.facts.length}</big> ${r.e.facts.length===1?'fact':'facts'}
   ${!read?`<small>${r.park?'Parked':(r.facts.length?'+ '+amount(r.facts.length):r.memo)+' '+stamp(r)}${r.latest&&!r.facts.length?`<br>Latest ${address(r.latest)}`:''}</small>`:''}
   </button>`).join('')}</section>`;
}
function stack(){
  return `<div class="backs"><div class="rail"></div><div class="volumes">${rows.map(spread).join('')}</div></div>`;
}
function controls(){
  const up=goal>0,down=goal<0;
  return `<footer>
   <div class="pedal"><button data-do="back" aria-label="Previous" ${!tick?'disabled':''}>${plain?'Previous':down?'Pause':back}</button>
   <button class="step" data-do="next" ${tick===limit()*travel?'disabled':''}>
   ${plain?'Next':up?'Pause':tick===limit()*travel?'Parked':(moving()?'Land on ':'Step to ')+numeral(k+2)} ${plain?'':next}</button>
   ${readButton()}<div class="engrave"><b>${numeral(k+1)} indexed chapter</b> ${example?'Example trio · ':''}simulated grip</div></div>
   <div class="keys">
    <button data-do="change">Change names</button>
    <button data-do="pair" ${ids.length<2||k>=limit()?'disabled':''}>Equal strides</button>
    <button data-do="sound" aria-label="Paper sound" aria-pressed="${!!sound.ctx}">${sound.ctx?loud:mute}</button>
    <button data-do="find">${search} Find</button>
   </div>
   </footer>`;
}
function tabs(r){
  if(r.facts.length<2)return '';
  return `<div class="filetabs">${r.facts.map((f,i)=>
   `<button data-fact="${r.i},${i}" class="${(selectedFact?.[0]===r.i?selectedFact[1]:r.facts.indexOf(r.trigger))===i?'open':''}">${address(f)}</button>`).join('')}</div>`;
}
function slip(r){
  const f=selectedFact?.[0]===r.i?r.facts[selectedFact[1]]:r.trigger;
  const rack=!moving()&&k>idx.k&&r.facts.length>1;
  return `<section class="slip">
    <button class="slipHead" data-evidence="${r.i}"><b>${f?address(f):r.now}</b>
    ${rack?'+'+amount(r.facts.length):tag(r)} ${!r.facts.length&&r.latest?`<small>Latest ${address(r.latest)}</small>`:''}</button>
    ${rack?tabs(r):''}
    <div class="sentence"><p>${idx.source(r,f)}</p></div>
    </section>`;
}
function evidence(r){
  const hasStory=synopsisFor(r.e).pieces.length;
  return `<section class="evidence"><button class="exit" data-do="close">Close</button>
    <h2>${name(r)}</h2><strong>${numeral(r.index+1)} indexed chapter · ${r.now}</strong>
    ${r.park?`<p>Parked at ${stopped(r)}.</p>`:''}
    <p>${amount(r.e.facts.length)} by chapter ${r.now}. ${hasStory?'':'No recap at this stop.'}</p>
    ${!r.facts.length&&r.latest?`<b>Latest about ${name(r)} · ${address(r.latest)}</b><p>${idx.source(r,r.latest)}</p>`:''}
    ${r.facts.length?`<h3>About ${name(r)}</h3>${r.facts.map(f=>`<p><b>${address(f)}</b> ${idx.source(r,f)}</p>`).join('')}`:''}
    ${r.mentions.length?`<h3>Mentions</h3>${r.mentions.map(f=>`<p><b>${address(f)}</b> ${idx.source(r,f)}</p>`).join('')}`:''}
    ${r.linked?`<h3>Chapter ${r.now} summary</h3><p>${idx.words(r.summary,r.now,r.id)}</p>`:''}
    ${r.now===r.e.intro?`<p>Introduced in ${r.now}</p>`:''}
    </section>`;
}
function leafList(r){
  return `<details><summary>${name(r)} · ${sheets(r.leaves)}</summary>
  <div class="dates">${listDates(r).map(n=>`<button data-leaf="${r.i},${n}">${n}</button>`).join('')}</div></details>`;
}
function caught(){
  const [i,n]=leaf;
  const r=rows[i],d=idx.at(n),ch=d.byChapter.get(n);
  return `<section class="evidence"><button class="exit" data-do="close">Close</button>
    <h2>Chapter ${n}</h2><strong>${esc(ch.title)}</strong>
    ${n===r.to?`<h3>${esc(d.entities.get(r.id).name)}</h3>${[...d.entities.get(r.id).facts,...d.entities.get(r.id).mentions].filter(f=>f.chapter===n).map(f=>
    `<p><b>${f.about===r.id?'About':'Mention'} ${address(f)}</b> ${idx.line(f,d,r.id)}</p>`).join('')}`:''}
    <h3>Summary</h3><p>${idx.words(ch.summary,n,r.id)}</p>${leafList(r)}</section>`;
}
function sources(){
  if(leaf)return caught();
  if(focus!=null)return evidence(rows[focus]);
  if(compact.matches){
    if(moving()){
      const a=rows[1],b=rows.at(-1);
      return `<section class="fold"><div class="along">
       ${a&&a!==b?`<button data-evidence="${a.i}">${a.memo} ${stamp(a)}</button>`:''}
       <button data-evidence="${b.i}">${b.memo} ${stamp(b)}</button></div>
       <div class="sentence"><p>${idx.source(b)}</p></div></section>`;
    }
    if(k>idx.k)return slip(rows[chosen]);
    return '';
  }
  return `<div class="proof">${rows.map(slip).join('')}</div>`;
}
function openRead(id){
  stop();read=idx.view.entities.get(id);tab='latest';
}
function reading(){
  const latest=newest(read);
  const r=rows.find(row=>row.id===read.id&&row.park);
  const then=r?`<section class="then"><button data-evidence="${r.i}">Parked · ${stopped(r)}</button>
    <span>${amount(r.e.facts.length)} at ${r.now}${!synopsisFor(r.e).pieces.length?' · No recap then':''}</span>
    <div class="past">${r.mentions.map(f=>`<p><b>Mention ${address(f)}</b> ${idx.source(r,f)}</p>`).join('')}</div></section>`:'';
  return `<div class="arrest">${compact.matches?strip():stack()}${then}</div>
   <article class="reader ${tab}">
     <div class="byline">Reading ${through()}</div><h2>${esc(read.name)}</h2>
     <div class="switch"><button data-do="latest">Latest &nbsp;${latest.map(address).join(' &nbsp; ')}</button>
       <button data-do="story">Story so far</button></div>
     <div class="readings">
     <section class="recent"><h3>Latest</h3>${latest.length?latest.map(f=>`<p><b>${address(f)}</b>${idx.line(f,idx.view,read.id)}</p>`).join(''):'No facts filed here.'}
     <details><summary>Mentions (${read.mentions.length})</summary>${read.mentions.slice().reverse().map(f=>
       `<p><b>Mention ${address(f)}</b>${idx.line(f,idx.view,read.id)}</p>`).join('')}</details></section>
     <section class="history"><h3>Story so far</h3>${idx.story(read)||'No story filed here.'}</section>
     </div>
   </article>
   <footer class="readingKeys"><button data-do="close">${back} Books</button>
     <button data-do="find">${search} Find</button><button data-do="${tab==='latest'?'story':'latest'}">${tab==='latest'?'Story so far':'Latest'}</button></footer>`;
}
function heading(){
  return `<div class="heading"><h1>${moving()?numeral(k+1)+' → '+numeral(k+2):'Their '+numeral(k+1)+' indexed chapter'}</h1>
   <span>${moving()?'Tap a leaf to hold its chapter':k>idx.k?'Tap a landing to see what changed.':'Turn to the next chapter for each name.'}</span></div>`;
}
function scene(){
  if(!idx)return `<div class="heading"><h1>In Step</h1></div>${stack()}`;
  if(read)return reading();
  if(!rows.length)return '<p>No names indexed here.</p>';
  const folded=compact.matches&&k>idx.k&&!moving();
  const tray=focus!=null||leaf;
  const flat=plain?`<div class="flat">${rows.map(r=>`<section><button data-evidence="${r.i}">${name(r)} · Ch. ${r.now} · ${amount(r.e.facts.length)}</button>${leafList(r)}</section>`).join('')}</div>`:'';
  return `${heading()}${flat||(folded||compact.matches&&tray?strip():stack())}
    <aside>${sources()}</aside>${controls()}`;
}
function measure(){
  geometry=[];
  if(!$('.volume'))return;
  const outer=$('canvas').getBoundingClientRect();
  for(const r of rows){
    const el=$(`[data-row="${r.i}"]`),box=el.getBoundingClientRect();
    geometry.push({...r,el,w:box.width,h:box.height,x:box.x-outer.x,y:box.y-outer.y});
  }
  // The largest visible span fixes the scale on all the books. Slide every
  // chapter coordinate with the planted point, including fractions of a tick.
  const {w,h}=geometry[0];
  const reach=Math.max(1,...rows.map(r=>r.now-r.first+r.leaves));
  space=Math.min(w*.34,h*.94)/reach;
  if(idx&&space<2&&!read){
    const unit=$('.heading span');
    if(unit)unit.textContent='Shared scale · '+(space>=1?space.toFixed(1)+' px per chapter':Math.ceil(1/space)+' chapters per px');
  }
}
function paint(){
  for(const r of geometry){
    const el=r.el,wide=!compact.matches&&!read;
    const {top,base,x,y}=instrument(r,phase(),space,!idx,wide);
    el.querySelector('.legs').innerHTML=top;
    el.querySelector('.ruler').innerHTML=base;
    if(!idx){
      const field=el.querySelector('input');
      if(field)field.style.left=((x-r.w*.03)/(.45*r.w)*100)+'%';
      continue;
    }
    const pad=el.querySelector('.pad');
    pad.style.left=x+'px';pad.style.top=y+'px';
    if(moving()&&r.leaves&&wide&&!goal){
      const dates=listDates(r);
      const selected=dates.length>10?dates.filter((n,i)=>i%Math.ceil(dates.length/9)===0||n===r.to):dates;
      el.querySelector('.catch').innerHTML=selected.map(n=>{
        const p=(n-r.now-.5)/r.leaves;
        const a=Math.min(1,Math.max(0,(phase()-.44*p)/.56))*3.06+.045;
        const left=r.leaves===1?.31:.30+.50*p;
        const height=.755-.61*Math.sin(r.leaves===1?2.87:a);
        return `<button data-leaf="${r.i},${n}" style="left:${left*100}%;top:${height*100}%">${n}</button>`;
      }).join('');
    }
  }
  if(press)press.draw(geometry,read?0:phase());
}
function draw(fast=false){
  if(!book)return;
  if(fast&&revision===k+':'+moving()&&geometry.length&&focus==null&&!leaf){paint();return}
  remember();
  revision=k+':'+moving();
  const area=$('#page');
  const mode=!idx?'empty':read?'reading':leaf||focus!=null?'examining':moving()?'turning':k>idx.k?'landed':'waiting';
  main.className=mode+(plain?' simple':'')+(idx?.gaps?' gapsOn':'')+(goal?' running':'');
  area.innerHTML=header()+scene();
  if(idx&&moving()&&!read&&!plain&&compact.matches){
    const hit=$('.sentence .hit');
    if(hit){const sc=$('.sentence');sc.scrollTop=hit.getBoundingClientRect().top-sc.getBoundingClientRect().top-30}
  }
  measure();paint();
}
function showBox(label,html){
  dialog.innerHTML=`<button class="exit" data-do="dismiss">Close</button><h2>${label}</h2>${html}`;
  if(!dialog.open)dialog.showModal();
}
function directory(slot){
  swapping=slot;
  showBox(slot==null?'Find':'Change a name',`
   ${slot==null?'':`<div class="names">${rows.map(r=>`<div>
    <button data-slot="${r.i}" aria-pressed="${slot===r.i}">${name(r)}</button>
    <button data-pin="${r.i}">${r.i===pinned?'Unpin':'Pin'}</button></div>`).join('')}</div>
    <p>Equal strides keeps the pinned name and matches the others by distance and facts so far.</p>`}
   <input id="query" type="search" placeholder="Name or alias" aria-label="Name or alias"><div id="results"></div>`);
  $('#query').oninput=results;
  results();$('#query').focus();
}
function results(){
  const term=$('#query').value.toLowerCase().trim();
  const matches=idx.directory.filter(e=>(swapping==null||idx.tracks.has(e.id))&&
    [e.name,...e.aliases.map(a=>a.name)].some(s=>s.toLowerCase().includes(term)));
  const out=$('#results');
  out.innerHTML=matches.map(e=>`<button data-${swapping==null?'read':'swap'}="${esc(e.id)}">${esc(e.name)}
    <small>${e.aliases.map(a=>esc(a.name)).join(', ')}</small></button>`).join('')||'No match';
  out.scrollTop=0;
}
function browse(i){
  showBox(name(rows[i]),leafList(rows[i]));
  dialog.querySelector('details').open=true;
}
function resetGPU(){
  press?.close();press=null;
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  $('canvas')?.remove();main.append(canvas);
  if(!reduce.matches&&idx){
    try{
      press=createPress(canvas,()=>{
        if(!canvas.isConnected)return;
        stop();press=null;plain=true;seek(Math.round(tick/travel)*travel,true);draw();
      });
    }catch(e){console.warn('Using dated text',e.message)}
  }
  plain=!press&&!!idx;
}
async function load(n){
  const ticket=++epoch;
  stop();dialog.close();dialog.replaceChildren();
  document.documentElement.removeAttribute('data-cw-ready');
  main.replaceChildren();
  press?.close();press=null;sound.close();
  idx=book=read=focus=leaf=selectedFact=drag=run=swapping=goal=null;
  geometry=rows=ids=null;
  pos=n;tick=k=pairIndex=chosen=0;pinned=null;
  main.className='loading';main.innerHTML='<h2>In Step</h2>';
  try{
    const wiki=new Wiki('../../data');
    const manifest=await wiki.open(sid);
    if(ticket!==epoch)return;
    if(!Number.isInteger(n)||n<manifest.first_chapter||n>manifest.last_chapter)pos=null;
    const view=pos?await wiki.at(pos):null;
    if(ticket!==epoch)return;
    book=manifest;document.title=book.title+' | In Step';
    if(view){
      idx=makeIndex(view,book);run=idx.runs.at(-1);
      ids=idx.ids;example=idx.example;tick=idx.k*travel;seek(tick,true);
      if(ticket===1)preset();
    }
    main.innerHTML=dies+'<div id="page"></div>';
    resetGPU();
    if(plain&&moving())seek(k*travel,true);
    draw();
    await document.fonts.ready;
    requestAnimationFrame(()=>{if(ticket===epoch)document.documentElement.dataset.cwReady='1'});
  }catch(err){
    if(ticket!==epoch)return;
    console.warn(err);
    book=null;
    main.className='loading';main.innerHTML='<h2>Couldn’t open the book</h2><button data-do="retry">Retry</button>';
  }
}

document.addEventListener('submit',e=>{
  e.preventDefault();
  const n=e.target.querySelector('input').valueAsNumber;
  if(Number.isInteger(n)&&n>=book.first_chapter&&n<=book.last_chapter){
    position.set(sid,n);load(n);
  }
});
document.addEventListener('change',e=>{
  if(e.target.tagName!=='SELECT')return;
  stop();run=idx.runs[Number(e.target.value)];idx.setRun(run);ids=[...idx.tracks.keys()].slice(0,3);
  k=tick=chosen=0;pinned=read=focus=leaf=selectedFact=null;example=false;draw();
});
document.addEventListener('click',e=>{
  const item=e.target.closest('button,a[data-read]');
  if(!item||item.form)return;
  const d=item.dataset, action=d.do;
  if(action==='retry'){load(pos);return}
  if(action==='back'||action==='next'){play(action==='back'?-1:1);return}
  if(action==='dismiss'){dialog.close();return}
  if(goal){stop();draw()}
  if(action==='chapter'){showBox('Finished',form());return}
  if(action==='find'||action==='change'||d.slot!=null){
    directory(action==='find'?null:Number(d.slot??chosen));return;
  }
  if(d.pin!=null){pinned=pinned===+d.pin?null:+d.pin;directory(swapping);return}
  if(d.swap){switchName(swapping,d.swap);dialog.close()}
  if(action==='pair'){match();return}
  if(action==='sound'){if(sound.ctx)sound.close();else sound.start()}
  if(action==='close'){read=focus=leaf=null}
  if(d.read){e.preventDefault();dialog.close();openRead(d.read)}
  if(action==='latest'||action==='story')tab=action;
  if(d.evidence!=null){chosen=+d.evidence;read=leaf=null;focus=chosen}
  if(d.fact){selectedFact=d.fact.split(',').map(Number);chosen=selectedFact[0]}
  if(d.leaves!=null){browse(+d.leaves);return}
  if(d.leaf){dialog.close();leaf=d.leaf.split(',').map(Number);chosen=leaf[0];read=focus=null}
  draw();
});
document.addEventListener('keydown',e=>{
  if(dialog.open||!idx||e.target.tagName==='INPUT'||e.target.tagName==='SELECT')return;
  if(e.key==='Escape'){stop();read=leaf=focus=null;draw()}
  if(e.key==='/'){e.preventDefault();stop();directory(null)}
  if(read)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();play(e.key==='ArrowRight'?1:-1);
  }
  if(e.key===' '&&e.target===document.body){e.preventDefault();stop();draw()}
});
main.addEventListener('pointerdown',e=>{
  if(!idx||plain||read||!e.target.closest('.backs,.heading')||e.target.closest('button,input,a'))return;
  const was=!!goal;stop();
  const row=e.target.closest('.volume');
  drag={x:e.clientX,tick,was,id:e.pointerId,row:row?+row.dataset.row:null};
  main.setPointerCapture(e.pointerId);
  if(was)draw();
});
main.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const delta=(e.clientX-drag.x)/Math.min(innerWidth*.68,540);
  if(Math.abs(delta)<.01&&!drag.moved)return;
  drag.moved=true;focus=leaf=selectedFact=null;
  seek(drag.tick+delta*travel);draw(true);
});
main.addEventListener('pointerup',e=>{
  if(!drag||drag.moved||drag.row==null||!moving())return;
  const r=geometry[drag.row];
  const x=(e.clientX-r.x-main.getBoundingClientRect().left)/r.w;
  const y=(e.clientY-r.y-main.getBoundingClientRect().top)/r.h;
  if(!r.leaves||x<.27||x>.86||y>.85)return;
  // Pick the projected outer ray closest to the finger. The date list
  // still exposes coincident edges when the stack is nearly flat.
  const angle=Math.atan2((.795-y)/.6,(x-.551)/.263);
  const rank=(phase()-.56*(angle-.045)/3.06)/.44;
  const i=Math.max(1,Math.min(r.leaves,Math.round(rank*r.leaves+.5)));
  leaf=[r.i,r.now+i];chosen=r.i;draw();
});
main.addEventListener('lostpointercapture',()=>{if(drag?.moved)draw();drag=null});
window.addEventListener('resize',()=>{if(book&&document.activeElement.tagName!=='INPUT')draw()});
window.addEventListener('storage',e=>{
  if(e.key===null||e.key==='chapterwise:'+sid+':pos')load(position.get(sid));
});
reduce.addEventListener('change',()=>{if(idx){stop();seek(Math.round(tick/travel)*travel,true);resetGPU();draw()}});
load(frame==='first'?null:position.get(sid));
