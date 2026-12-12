import {Wiki, position} from '../../core/wiki.js';
import {esc,date,ends,indexOfView} from './ledger.js';
import {Sheet,surface} from './film.js';
import {between,bare,frame,waterSurface} from './wire.js';

const $=q=>document.querySelector(q);
const root=$('#book'), modal=$('#overlay');
const series='lotm', pose=new URLSearchParams(location.search).get('frame');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const fmt=n=>n.toLocaleString('en-US');
const counts=n=>`${n} ${n===1?'fact':'facts'}`;
const button=(doIt,text,cls='',extra='')=>`<button type="button" data-do="${doIt}" class="${cls}" ${extra}>${text}</button>`;
const plus=(one,two)=>`${esc(data.name(one))} <i>+</i> ${esc(data.name(two))}`;
const pairTitle=i=>plus(...ends[i].map(k=>cast.ids[k]));
const marked=f=>data.prose(f,cast.ids);
const guide=`Example choices · enlarged film · flat text`;
let manifest, data, pos, epoch=0, cast, open=false, reading=null, previous, flipped=-1;
let graphics, flat, layers=[], dip=0, push=0, touch, dragging, raf, token=0, g, query;
const connected=()=>root.querySelector('#wet') && data && cast;
const geom=()=>{
  const w=$('#stage').clientWidth,h=$('#stage').clientHeight,small=innerWidth<1020;
  const fan=!!reading && open;
  const bend=open;
  const cx=w/2;
  const water=!cast?h*.65:small?h-(fan?363:bend?158:329):h-(fan?164:bend?169:263);
  const y=!cast?water-270:small?(fan?113:bend?150:179):(fan?149:bend?172:205);
  const bottom=water-(small?55:71);
  const span=Math.min(w-(small?104:fan?210:136),small?465:bend?940:w*.439);
  const rise=bottom-y;
  const offset=dip*(water+10-y);
  const p=[{x:cx,y:y+offset},{x:cx-span/2,y:bottom+offset},{x:cx+span/2,y:bottom+offset}];
  if(dragging) p[dragging.i].y+=dragging.dy;
  const band=y+rise*.566+offset;
  const tabs=[];
  if(fan || (open && cast.shared.length>1)){
    const list=cast.shared.slice().reverse(), total=list.length;
    const dx=Math.min((w-24)/total,small?74:111);
    list.forEach((f,i)=>{
      const off=i-(total-1)/2;
      const tip={x:cx+off*dx,y:y+offset+(small?64:94)+Math.abs(off)/Math.max(1,total-1)*(small?20:60)};
      tabs.push({f,tip});
    });
  }
  return {w,h,cx,water,span,empty:!cast,bend,fan,small,p,tabs,band,rise};
};
function layerGeometry(layout,index) {
  if(!index) return layout;
  const {p,span}=layout;
  const peel=layout.tabs.find(t=>t.f.id===layers[index].mesh.id)?.tip;
  const tip=peel?{x:peel.x-span*.04,y:peel.y-18}:{x:p[0].x-span*.14,y:p[0].y+10};
  return {...layout,p:[tip,{x:Math.max(3,p[1].x-span*.154),y:p[1].y-44},p[2]]};
}
function put(el,x,y) {
  el.style.left=x+'px';el.style.top=y+'px';
}
function controls() {
  const {ids,picked,trial,shared,pairs}=cast;
  const heading=open?'Who filed it?':'All three in one fact?';
  const filing=picked && data.label(picked.about,picked.chapter);
  const swap=picked && !ids.includes(picked.about);
  const press=picked ? `<b>${shared.length} with all three</b><strong>${date(picked)}</strong><em>Press to read</em>`:'';
  return `<div id="question"><h1>${heading}</h1>
    <span>Only filing names and marked links count.</span></div>
    <div id="wire">
      <svg id="under" aria-hidden="true"></svg><canvas id="film" aria-hidden="true"></canvas>
      <svg id="over" aria-hidden="true"></svg>
      <div id="contact"></div>
      ${ids.map((id,i)=>button('replace:'+i,`<span>${esc(data.name(id))}</span> <i aria-hidden="true"></i>`,'grip center',`aria-label="Change ${esc(data.name(id))}" title="Pull down or tap to change"`)).join('')}
      ${pairs.map((fs,i)=>button('pair:'+i,`<b>${fs.length}</b> ${fs.length===1?'fact':'facts'}`,'pearl center',`aria-label="${counts(fs.length)} with ${esc(ends[i].map(k=>data.name(ids[k])).join(' and '))}"`)).join('')}
      ${!picked?button('try',`<b>${counts(shared.length)}</b> with all three`,'hole center')+
        (trial?button('try',`Try ${esc(data.name(trial.id))}`,'try center'):''):
        !open?button('press',press,'caught center'):
        `<div id="page" class="center">
          ${shared.length>1?`<div id="tabs">${shared.slice().reverse().map(f=>button('sheet:'+f.id,date(f),f===picked?'current':'')).join('')}</div>`:''}
          ${reading?`<b class="summary">${shared.length} with all three <i>·</i> ${date(picked)}</b>`:
          `<strong class="pageDate">${date(picked)}</strong>
          ${button(swap?'file':'read:'+picked.about,`Filed under <b>${esc(filing)}</b> ${swap?'↑':''}`,'file',swap?'title="Pull this heading onto the peak"':'')}`}
          <div class="words"><p>${marked(picked)}</p>${data.correction(picked)}</div>
        </div>`}
      <svg id="leaders" aria-hidden="true"></svg>
    </div>`;
}
function pairEvidence(i) {
  const f=cast.shown[i];
  return `<article class="proof edge${i}">
    ${button('pair:'+i,pairTitle(i),'pairlink')}
    ${f ? `<div class="ref">Ch. ${f.chapter} <i>/</i> Fact ${f.order+1}</div>
      <p>${marked(f)}</p>${data.correction(f)}`:'<p>No shared record here.</p>'}
    </article>`;
}
function evidence() {
  $('#pairs').innerHTML=[0,1,2].map(pairEvidence).join('');
}
function setPositions(){
  const {p,cx,w,h,water,small,band,bend,fan,rise,span,tabs}=g;
  root.style.setProperty('--water',water+'px');
  root.style.setProperty('--sky',w+'px');
  if(!cast) return;
  const plane=$('#wire');
  plane.style.clipPath=`inset(0 0 ${Math.max(0,h-water+2)}px 0)`;
  $('#contact').style.clipPath=`polygon(${p.map(v=>v.x+'px '+v.y+'px').join(',')})`;
  const [lower,upper]=frame(g,cast,flat);
  $('#under').innerHTML=lower;
  $('#over').innerHTML=upper;
  plane.querySelectorAll('.grip').forEach((e,i)=>{
    const edge=e.offsetWidth/2+7;
    put(e,Math.max(edge,Math.min(w-edge,p[i].x)),p[i].y);
  });
  plane.querySelectorAll('.pearl').forEach((e,i)=>{
    const [a,b]=ends[i], point=between(p[a],p[b],i===2?.5:fan?.43:bend?.22:.328);
    if(i!==2 && tabs.length>1 && !fan) point.y=p[0].y+rise*.275;
    if(i!==2 && bend) point.x=cx+(i===0?-1:1)*(tabs.length>1?(small?w/2-36:span*.47):span*.16);
    if(i===2 && !dragging && dip>0 && dip<.2) point.y=Math.min(point.y,water-(small?33:42));
    put(e,point.x,point.y);
  });
  if(!cast.picked) {
    put($('.hole'),cx-(small?12:15),band);
    if($('.try')) put($('.try'),cx,band+rise*.214);
  } else if(!open) put($('.caught'),cx,p[0].y+rise*.625);
  else {
    const page=$('#page');
    const spread=tabs.length>1 && tabs.length*(small?58:83)<=w-6;
    if($('#tabs')) $('#tabs').classList.toggle('spread',spread);
    put(page,cx,p[0].y+rise*(fan?.72:tabs.length>1?.57:.51));
    if(spread) {
      const rect=page.getBoundingClientRect(), origin=$('#stage').getBoundingClientRect();
      $('#tabs').querySelectorAll('button').forEach((el,i)=>{
        const pt=tabs[i].tip;
        put(el,pt.x-rect.left+origin.left,pt.y-rect.top+origin.top);
      });
    }
  }
  leaders();
}
function leaders(){
  if(!cast) return;
  const {small,bend,fan,water,cx,span}=g;
  const origin=$('#stage').getBoundingClientRect();
  const centre=el=>{
    const r=el.getBoundingClientRect();
    return {x:r.left+r.width/2-origin.left,y:r.top+r.height/2-origin.top};
  };
  let paths='';
  if(!small && !fan && (!bend || $('.words').scrollHeight<=$('.words').clientHeight+1)) {
    const grips=document.querySelectorAll('.grip'), pearls=document.querySelectorAll('.pearl');
    const starts=bend?document.querySelectorAll('#page [data-grip]'):document.querySelectorAll('.pairlink');
    starts.forEach((el,j)=>{
      const i=bend?Number(el.dataset.grip):j;
      if(!bend && i===2) return;
      const v=centre(el), to=centre(bend?grips[i]:pearls[i]);
      const dir=Math.sign(to.x-v.x);
      const x=v.x+(bend?0:dir*(el.offsetWidth*.5+12));
      const y=v.y+(bend?(i===0?-17:16):0);
      if(bend && i===0) {
        const left=el.getBoundingClientRect().left-origin.left;
        paths+=`<path fill="none" stroke="#6d2144" stroke-width="1.2" d="M${left} ${y+6} C${left-145} ${y+6} ${left-60} ${to.y+41} ${to.x} ${to.y}"/><circle fill="#6d2144" cx="${left}" cy="${y+6}" r="3"/>`;
        return;
      }
      const mid=bend?y+(i===0?-1:1)*Math.abs(y-to.y)*.39:y;
      paths+=`<path fill="none" stroke="#6d2144" stroke-width="1.3" d="M${x} ${y} C${x+dir*30} ${mid} ${to.x-dir*80} ${to.y} ${to.x} ${to.y}"/><circle fill="#6d2144" cx="${x}" cy="${y}" r="3"/>`;
    });
  }
  if(bend && !fan && $('.words').scrollHeight<=$('.words').clientHeight+1){
    const el=$('#page p'), words=esc(el.innerText), b=el.getBoundingClientRect().bottom-origin.top;
    const y=Math.min(b+14,water-110), d=small?174:span*.39;
    paths+=`<g opacity=".32" fill="#773443" font-size="${small?14:20}" font-style="italic">
      <path id="arc" fill="none" d="M${cx-d} ${y} q${d} ${small?56:99} ${2*d} 0"/>
      <text text-anchor="middle" transform="translate(0 ${y*2+(small?44:82)}) scale(1 -1)"><textPath href="#arc" startOffset="50%">${words}</textPath></text></g>`;
  }
  $('#leaders').innerHTML=paths;
}
function step() {
  layers.forEach((layer,i)=>{
    layer.geom=layerGeometry(g,i);
    const force=touch || (push?{x:g.cx,y:g.p[0].y+g.rise*.66,power:push}:null);
    layer.mesh.step(layer.geom,i?null:force,i);
  });
}
function paint(layout=true) {
  if(layout) setPositions();
  graphics?.paint(layers,g.w,g.h,push);
}
function chooseLayers(){
  const {shared,picked}=cast;
  const rear=shared[shared.indexOf(picked)+1] ?? shared.find(f=>f!==picked);
  layers=[picked,rear].filter(Boolean).map(f=>layers.find(l=>l.mesh.id===f.id) ?? {mesh:new Sheet(f.id)});
}
function resetGraphics() {
  const target=$('#film');
  graphics?.close();
  graphics=null;
  flat=reduced.matches;
  if(!flat) {
    graphics=surface(target,()=>{
      graphics=null;flat=true;target.hidden=true;
      if(connected()) paint();
    });
    flat=!graphics;
  }
  target.hidden=flat;
}
function size() {
  if(!$('#stage')) return;
  g=geom();
  root.style.setProperty('--water',g.water+'px');
  waterSurface($('#wet'),g);
  if(!cast) { $('#loop').innerHTML=bare(g); return; }
  step(); paint();
}
function halt(){
  cancelAnimationFrame(raf);
  token++;
  touch=null;
}
function run(ticks,move,end) {
  halt();
  const id=token;
  let at=0,last=performance.now();
  function turn(now){
    if(id!==token) return;
    const stop=flat?ticks:Math.min(ticks,at+Math.max(1,Math.min(8,Math.round((now-last)*.12))));
    last=now;
    while(at<stop){move(++at/ticks);step()}
    paint(move===lift);
    if(at<ticks) raf=requestAnimationFrame(turn);
    else end?.();
  }
  if(flat) turn(last); else raf=requestAnimationFrame(turn);
}
function lift(t) {
  dip=(1-t)**2;
  g=geom();
}
function pressure(t) {
  push=1-(1-t)**3;
}
function showWire() {
  root.classList.toggle('bend',open);
  root.classList.toggle('fan',!!reading && open);
  // Keep the same canvas and GPU resources across choices.
  const film=$('#film');
  $('#work').innerHTML=controls();
  if(film) $('#film').replaceWith(film);
  evidence(); dock();
  chooseLayers();
}
function mount(){
  showWire(); resetGraphics(); size();
}
function change(i,id,withReader=false,freeze=false,keep=cast.picked?.id) {
  halt();
  previous={ids:cast.ids.slice(),keep:cast.picked?.id};
  cast=data.cast(cast.ids.map((k,j)=>i===j?id:k),keep);
  flipped=i;
  open=withReader && !!cast.picked;
  reading=open?id:null;
  push=open?1:0;
  dip=flat?0:1;
  showWire();
  g=geom();
  waterSurface($('#wet'),g);
  if(freeze) {
    // Seek the real lift to just after the lower wire clears the bath.
    for(let n=1;n<=80;n++) {
      lift(n/80);step();
      if(!withReader && g.p[1].y<=g.water-(g.small?28:33)) break;
    }
    paint();
  } else {
    step();paint(); run(80,lift);
  }
}
function stretch(freeze=false) {
  halt(); open=true; dip=0;
  showWire();g=geom();waterSurface($('#wet'),g);
  if(freeze) {
    for(let n=1;n<=39;n++) {pressure(n/39);step()}
    paint();
  } else {
    step();paint();run(39,pressure);
  }
}
function file(freeze=false) {
  const f=cast.picked;
  if(!cast.ids.includes(f.about)) change(0,f.about,true,freeze);
  else read(f.about);
}

function record(f,id) {
  const caption=f.chapter ? `Ch. ${f.chapter} <i>/</i> Fact ${f.order+1}` :
    (f.from===f.to?`Ch. ${f.to}`:`Chapters ${f.from}–${f.to}`);
  return `<article><div class="ref">${caption}</div>
    ${f.about!==id && f.chapter?`<em>${id?'Mention · ':''}Filed under ${esc(data.label(f.about,f.chapter))}</em>`:''}
    <p>${data.prose(f)}</p>${data.correction(f)}</article>`;
}
function library(id,story) {
  const recent=data.latest(id);
  const part=(title,fs,cls)=>`<section class="${cls}"><h3>${title}</h3>
    ${fs.map(f=>record(f,id)).join('')||'<p>No records yet.</p>'}</section>`;
  return `<h2>${esc(data.label(id))}</h2>
    ${story ? `<div class="pin">Latest &nbsp; ${recent.map(date).join(' &nbsp; ')}</div>`:''}
    <div class="reading${story?' both':''}">
    ${part('Latest',recent,'latest')}
    ${story?part('Story so far',data.story(id),'story'):''}</div>`;
}
function dock() {
  const id=cast.ids[1];
  const lab=button('read:'+id,'Read '+esc(data.name(id)),'read');
  $('#reader').innerHTML=reading?library(reading,true):'';
  const controls=reading?button('back','Back to film')+button('read:'+reading,'Latest','read'):
    lab+(open?button('back','Lower film'):button('replace:0','Change peak'))+
    (cast.shared.length>1?button('sheets','All films'):'')+
    (previous?button('undo','Undo'):'');
  $('#dock').innerHTML=`<em>${guide}</em><div>${controls}</div>`;
}
function dialog(content,tools='') {
  modal.innerHTML=`<div class="scroll">${content}</div><div class="bar">${button('close','Close')}${tools}</div>`;
  if(!modal.open) modal.showModal();
  $('.scroll').scrollTop=0;
  $('.bar button:last-child').focus({preventScroll:true});
}
function read(id,story=false) {
  dialog(library(id,story),button((story?'read:':'story:')+id,story?'Latest':'Story so far','read'));
}
function records(i) {
  const list=cast.pairs[i], k=3-ends[i][0]-ends[i][1];
  const more=button('replace:'+k,'Change '+esc(data.name(cast.ids[k])),'read');
  dialog(`<h2>${pairTitle(i)}</h2><h3>${counts(list.length)} with both</h3>
    <p>Filing names and marked links count. A shared record doesn’t imply a meeting.</p>
    ${list.map(f=>`<section>${record(f)}${button('carry:'+f.id,'Try in the middle','carry')}<output></output></section>`).join('')}`,more);
}
function picker(i=-1) {
  query=i;
  const [a,b]=cast.ids.filter((_,j)=>j!==i), swap=i!==-1;
  const title=swap?'Replace '+esc(data.name(cast.ids[i])):'Find a name';
  const pair=swap?data.common([a,b]):[];
  const suggestions=pair.length?data.options(a,b).filter(e=>e.id!==cast.ids[i]):[];
  dialog(`<h2>${title}</h2>
    <input id="find" type="search" placeholder="Any name or alias" aria-label="Any name or alias" autocomplete="off">
    <div id="options"></div>`);
  const update=()=>{
    const q=$('#find').value.toLowerCase().trim();
    const rows=entries=>entries.map(e=>button((swap?'pick:':'read:')+e.id,esc(e.name)+
      (q&&e.aliases.length?`<small>${e.aliases.map(a=>esc(a.name)).join(', ')}</small>`:''),'choice')).join('');
    const choices=data.entries.filter(e=>(!swap||!cast.ids.includes(e.id)) &&
      [e.name,...e.aliases.map(a=>a.name)].some(s=>s.toLowerCase().includes(q)));
    $('#options').innerHTML=(!q&&suggestions.length?
      `<h3>Shares a fact with each</h3>${rows(suggestions)}<h3>All names</h3>`:'')+
      (rows(choices)||'<p>No matching name.</p>');
  };
  update();$('#find').oninput=update;
  if(i===-1) $('#find').focus();
}
function input(n) {
  return `<form><label for="number">Last chapter finished?</label>
    <div><input required type="number" inputmode="numeric" id="number" min="${manifest.first_chapter}" max="${manifest.last_chapter}" value="${n??''}">
    of ${fmt(manifest.last_chapter)}</div><button class="read">Set chapter</button></form>`;
}
function header() {
  return `<header><a href="../../index.html"><span>‹</span> Library</a>
    <strong>${esc(manifest.title)}</strong>
    ${pos ? button('edit',`Finished <b>${fmt(pos)}</b> of ${fmt(manifest.last_chapter)} ⌄`,'edit')+
      button('find','<i class="lens"></i>Find','find'):''}
    </header>${data?.gaps?`<div id="gaps">Not written yet &nbsp; ${data.gaps}</div>`:''}`;
}
function boot(which) {
  root.innerHTML=`${header()}<div id="stage"><canvas id="wet"></canvas>
    ${cast?`<div id="work"></div><section id="pairs"></section>`:
      `<svg id="loop" aria-hidden="true"></svg>${input()}`}</div>
      <section id="reader"></section><footer id="dock"></footer>`;
  if(!cast) return size();
  mount();
  if(which>=2 && cast.trial) change(0,cast.trial.id,false,true);
  if(which>=3 && cast.picked) stretch(true);
  if(which>=4 && cast.picked) file(true);
}
async function load(n,which) {
  halt();
  const serial=++epoch;
  delete document.documentElement.dataset.cwReady;
  modal.close();modal.replaceChildren();
  graphics?.close();graphics=null;
  root.replaceChildren();root.className='';
  layers=[];cast=data=reading=previous=dragging=g=query=null;
  open=false;dip=push=0;
  if(which===undefined) position.set(series,n);
  const wiki=new Wiki('../../data');
  const m=await wiki.open(series);
  if(serial!==epoch) return;
  manifest=m;
  pos=n>=m.first_chapter && n<=m.last_chapter?n:null;
  if(pos) {
    const view=await wiki.at(pos);
    if(serial!==epoch) return;
    data=indexOfView(view,m.first_chapter);
    if(data.entries.length>=3) cast=data.cast();
  }
  boot(which);
  if(which===undefined && cast && !flat) run(80,lift);
  await document.fonts.ready;
  if(serial!==epoch) return;
  if(connected()) setPositions();
  requestAnimationFrame(()=>{
    if(serial===epoch) document.documentElement.dataset.cwReady='1';
  });
}
function pickRecord(f) {
  cast=data.cast(cast.ids,f.id);
  modal.close();stretch();
}
function tryNext() {
  if(cast.trial) change(0,cast.trial.id); else picker(0);
}
function back() {
  halt();
  if(reading) reading=null;
  else {open=false; push=0}
  dip=0;showWire();size();
}
let skip=false;
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-do], [data-read]');
  if(!el) return;
  e.preventDefault();
  if(skip && e.detail) {skip=false;return}
  if(el.dataset.read) return read(el.dataset.read);
  const [act,id]=el.dataset.do.split(':');
  switch(act){
    case 'close': modal.close();break;
    case 'edit': dialog(input(pos));$('#number').focus();$('#number').select();break;
    case 'find': picker();break;
    case 'read': read(id);break;
    case 'story': read(id,true);break;
    case 'pair': records(+id);break;
    case 'press': stretch();break;
    case 'file': file();break;
    case 'back': back();break;
    case 'undo': {
      change(flipped,previous.ids[flipped],false,false,previous.keep);break;
    }
    case 'replace': picker(+id);break;
    case 'pick': modal.close();change(query,id);break;
    case 'try': tryNext();break;
    case 'sheets':
      dialog(`<h2>${counts(cast.shared.length)} with all three</h2>${cast.shared.map(f=>
        `<article>${button('sheet:'+f.id,'Open '+date(f),'file')}<p>${marked(f)}</p></article>`).join('')}`);
      break;
    case 'sheet':
    case 'carry': {
      const f=cast.shared.find(f=>f.id===id);
      if(f) pickRecord(f);
      else el.nextElementSibling.textContent='This record only holds the pair.';
      break;
    }
  }
});
document.addEventListener('submit',e=>{
  e.preventDefault();
  load(e.target.querySelector('input').valueAsNumber);
});
document.addEventListener('keydown',e=>{
  if(modal.open || !connected()) return;
  if(e.key==='Escape' && open) back();
  if(e.key==='/'){e.preventDefault();picker()}
});
root.addEventListener('pointerdown',e=>{
  if(!cast || !e.isPrimary || e.button!==0) return;
  skip=false;
  const el=e.target.closest('.grip,.file,.caught,.hole,#contact');
  if(!el) return;
  const fileGrip=el.classList.contains('file'), grip=el.classList.contains('grip');
  if(open && !grip && !fileGrip) return;
  halt();
  const y=e.clientY, id=cast.picked?.id;
  let far=0;
  const ribbon=$('.hole'), cloth=$('#thread');
  function relax() {
    if(ribbon) ribbon.style.translate='';
    if(cloth) cloth.style.translate='';
    if($('.caught')) $('.caught').style.translate='';
  }
  el.setPointerCapture(e.pointerId);
  if(grip) dragging={i:Number(el.dataset.do.split(':')[1]),dy:0};
  const follow=event=>{
    if(!el.isConnected || cast.picked?.id!==id) return;
    const dy=event.clientY-y;
    far=Math.max(far,Math.abs(dy));
    if(grip){
      dragging.dy=Math.max(0,dy);g=geom();step();paint();
    } else if(fileGrip) el.style.translate=`0 ${Math.min(0,dy)}px`;
    else if(id && !flat) {
      // The sheet catches the grip. The same stroke through a hole can travel freely.
      const z=Math.tanh(dy/68);
      $('.caught').style.translate=`0 ${z*11}px`;
      touch={x:event.clientX,y:event.clientY,power:Math.min(1,.52+Math.abs(dy)/90)};
    } else if(!flat && ribbon && cloth) {
      const travel=54*Math.tanh(dy/62);
      cloth.style.translate=ribbon.style.translate=`0 ${travel}px`;
    }
  };
  follow(e);
  const pulse=()=>{
    if(!touch || !el.isConnected) return;
    step();step();paint(false);
    raf=requestAnimationFrame(pulse);
  };
  if(touch) pulse();
  const release=ev=>{
    halt();
    el.onpointermove=el.onpointerup=el.onpointercancel=null;
    if(!el.isConnected) return;
    const pulled=grip && g.p[dragging.i].y>=g.water-20, i=dragging?.i;
    dragging=null;el.style.translate='';relax();
    if(grip) size();
    if(ev.type==='pointercancel') return;
    if(!grip && !fileGrip && far>36 && Math.abs(ev.clientY-y)<14) {
      skip=true;
      if(!flat && id) run(52,()=>{});
      setTimeout(()=>{skip=false},0);
      return;
    }
    if(grip && pulled) {skip=true;picker(i)}
    else if(fileGrip && y-ev.clientY>35){skip=true;file()}
    else if(!grip&&!fileGrip) {
      skip=true;
      if(id) stretch();else tryNext();
    }
    setTimeout(()=>{skip=false},0);
  };
  el.onpointermove=follow;el.onpointerup=el.onpointercancel=release;
});
window.addEventListener('resize',size);
reduced.addEventListener('change',()=>{if(connected()){halt();resetGraphics();size()}});
load(pose==='first'?null:position.get(series),Number(pose)).catch(error=>{
  root.textContent='This book could not be opened.';
  console.error(error);
});
