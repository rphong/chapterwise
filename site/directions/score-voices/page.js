import {Wiki,position} from '../../core/wiki.js'
import {rangeText,renderRefs,synopsisFor,weight} from '../../core/gate.js'
import {seriesFromUrl,href,parseRoute} from '../../core/routes.js'
import {compose,colours} from './music.js'
import {cut,perform,pulse,pickup,duration} from './sound.js'
import {svg,rule,flourish,line,ring} from './engrave.js'
import {printSystem,unroll,scoreMotion,frontispiece} from './stage.js'

const $=q=>document.querySelector(q)
const host=$('#book'),leaf=$('#leaf')
const phone=matchMedia('(max-width:860px)')
const reduce=matchMedia('(prefers-reduced-motion: reduce)')
const args=new URLSearchParams(location.search)
const sid=seriesFromUrl(location.search,'lotm')
const wiki=new Wiki('../../data')
const man=await wiki.open(sid)
const title=esc(man.title)
document.title=man.title+' | The Score'
const first=man.first_chapter,limit=man.last_chapter
const frame=Number(args.get('frame')),demo=args.get('play')
let score,part,note,screen,runner,request,loadNumber=0,turn=0
const pos=()=>score.view.pos
const voices=()=>Array.from(score.voices.values())
const bars=()=>score.bars
const lookup=id=>score.voices.get(id)
function evidence(v,id) {
  const fact=score.view.facts.get(id)
  // A passage can cite another subject even if this voice has no cue there.
  return v.notes.find(n=>n.fact.id===id) ?? lookup(fact.about).notes.find(n=>n.fact===fact)
}
const entry=v=>href.entity(v.id)
const ptr=(b,p=b.lead,n=recent(p))=>href.chapter(b.ch)+'?v='+encodeURIComponent(p.v.id)+'&k='+n.k
function recent(p){return p.notes.findLast(n=>n.full) ?? p.notes.at(-1)}
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
const prose=text=>renderRefs(text,score.view,(_,label)=>esc(label),esc)
const plural=(n,name)=>n+' '+name+(n===1?'':'s')
const searchIcon=svg(23,23,'<circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/>'+rule('M14 14L21 21',2))
const backIcon=svg(15,20,rule('M12 2L3 10L12 18',1.8))
const nextIcon=svg(15,20,rule('M3 2L12 10L3 18',1.8))
const triangle=svg(18,22,'<path d="M1 1L17 11L1 21Z"/>')
const square=svg(16,16,'<path d="M0 0H16V16H0Z"/>')
const down=svg(14,10,rule('M1 2L7 8L13 2',1.7))
const find=(cls='')=>`<button class="lookup ${cls}" data-act="find">${searchIcon} Find<span class="desk">a voice</span></button>`
const setButton=()=>`<button class="set" data-act="position">Read through chapter ${pos()} ${down}</button>`
const playText=()=>triangle+'<span>Play alone, then together</span>'
const control=(label,code,icon,ok)=>`<button class="center" data-act="${code}" aria-label="${label}" ${ok?'':'disabled'}>${icon}</button>`
const previous=()=>bars()[bars().indexOf(part.bar)-1]
const next=()=>bars()[bars().indexOf(part.bar)+1]
const detail=(v)=>v.e.aliases.length ? 'Also '+v.e.aliases.map(a=>esc(a.name)).join(', ') : ''
function tools(detailPage=false) {
  return `<div class="tools"><button class="ears" data-act="hear">${playText()}</button>
    ${detailPage?'<button class="story btn" data-act="story">Story so far</button>':
    '<a class="story btn" href="'+entry(part.v)+'/story">Story so far</a>'}
    ${find('phone')}</div><p class="notice" role="status"></p>`
}
function form(n) {
  return `<form><label for="number">Last chapter you finished (of ${limit})</label>
  <div class="stepper"><button type="button" data-act="minus" aria-label="One chapter earlier">−</button>
  <input required id="number" type="number" inputmode="numeric" min="${first}" max="${limit}" value="${n??''}" placeholder="…">
  <button type="button" data-act="plus" aria-label="One chapter later">+</button></div>
  <button class="solid">Set my chapter</button></form>`
}
function cover(){
  screen='cover'
  host.innerHTML=`<section class="cover"><h1>${title}</h1>
  <p class="instruction">Your book in music. One bar per chapter.<br>One voice for every name.</p>
  <div class="vacant"></div>${form(null)}</section>`
  frontispiece($('.vacant'),phone.matches)
}
function missing() {
  const gaps=[...score.view.missing]
  for(let i=man.extracted_through+1;i<=pos();i++) gaps.push(i)
  return gaps
}
function showSheet(p,n=recent(p),mode='') {
  const former=mode==='lift'&&!reduce.matches?$('.feature>svg'):null
  stop()
  screen='sheet'
  const bar=p.bar
  note=n;part=p
  const gap=missing(), trailing=gap.includes(pos())
  const caption=trailing?`<p>Ch. ${rangeText(gap)} not written yet</p>`:''
  const count=bar.parts.length
  const history=bars().map(b=>`<rect width="1.3" x="${(b.ch-1)*2}" y="${16-Math.min(16,b.n)}" height="${Math.min(16,b.n)}"/>`).join('')
  host.innerHTML=`<section class="edition">
   <section class="plate">
    <div class="top">${setButton()} ${find('desk')}<button data-act="parts" class="phone center">${count>13?'13 of ':''}${count} voices ${down}</button></div>
    <h1 class="bookname">${title}</h1>
    <div class="instruction center desk">${flourish()} Each note opens a fact. Pick a voice. ${flourish()}</div>
    <div class="how phone">One bar per chapter. Slide the notes to read.</div>
    <div class="ensemble"></div>
    <div class="archive"><div class="folio desk"><button class="center" data-act="chapters">Chapters ${first}–${pos()} ${down}</button>
      <div class="edges"><svg viewBox="0 0 ${pos()*2} 16" preserveAspectRatio="none" aria-hidden="true" fill="currentColor">${history}</svg></div>
      ${gap.length && !trailing?'<em>Ch. '+rangeText(gap)+' not written yet</em>':''}</div>${caption}</div>
   </section>
   <section class="paper">
    <nav class="barNav" aria-label="Browse written chapters">
      ${control('Previous written chapter','prev',backIcon,previous())}
      <button class="btn" data-act="chapters"><span><strong>Ch. ${bar.ch}</strong> ${esc(bar.title)}</span> ${down}</button>
      ${control('Next written chapter','next',nextIcon,next())}
    </nav>
    <div class="head"><h2>${esc(p.v.e.name)}</h2>
      <p class="parts"><b>${colours[p.v.instrument]}</b> &ensp; ${plural(p.count,'fact')}, ${plural(p.notes.length-p.count,'mention')}</p></div>
    <div class="feature" role="slider" tabindex="0" aria-label="Slide along the part to read each note" aria-valuemin="1" aria-valuemax="${p.notes.length}"></div>
    <div class="reading"></div>${tools()}
   </section>
   <div class="catwalk"></div>
  </section>`
  printSystem(p,phone.matches,choose)
  readNote(n)
  if(phone.matches){
    const limit=$('.tools').getBoundingClientRect().top-7
    const bottom=()=>$('.reading p').getBoundingClientRect().bottom+scrollY
    if(bottom()>limit){
      $('.edition').classList.add('compact')
      printSystem(p,true,choose)
      readNote(n)
      if(bottom()>limit)$('.reading').style.setProperty('--copy','17px')
    }
  }
  if(!reduce.matches) {
    if(mode==='lift') unroll(former)
    if(mode==='turn') scoreMotion(p)
  }
}
function choose(p,n) {
  if(!p) return
  if(part===p) {
    if(n) readNote(n)
  } else showSheet(p,n??recent(p),'lift')
  history.replaceState(null,'',ptr(part.bar,part,note))
}
function links(n,v) {
  return n.part.bar.chords[n.k].filter(x=>x.v!==v && (n.full||x.full)).map(x=>
    `<button data-pair="${esc(x.v.id)}">Read with ${esc(x.v.e.name)}</button>`).join('')
}
const correction=f=>f.correctedBy?` <span class="nextFact">Updated in chapter ${f.correctedBy.chapter}.</span>`:''
function readNote(n) {
  note=n
  const {notes,v}=part,i=notes.indexOf(n)
  const list=notes.filter(m=>m.full===n.full)
  const label=(n.full?'Fact ':'Mention ')+(list.indexOf(n)+1)+' of '+list.length
  $('.reading').innerHTML=`<div class="marks">
    ${control('Earlier note','earlier',backIcon,i>0)}<span>${label} &ensp; Beat ${n.k+1}<i class="dynamic" title="Written dynamic">${n.dynamic}</i></span>
    ${control('Later note','later',nextIcon,i+1<notes.length)}</div>
    <p>${prose(n.fact.text)}${correction(n.fact)}</p><div class="noteMore">
    <button data-act="recent">Recent facts</button>${links(n,v)}</div>`
  const f=$('.feature')
  f.setAttribute('aria-valuenow',i+1)
  f.setAttribute('aria-valuetext',label)
  f.highlight(n)
}
function reader(v,focus=false) {
  screen='reader'
  const own=v.notes.filter(n=>n.full)
  const latest=own.length?own:v.notes
  const last=latest.at(-1)
  if(!last) { showSheet(bars().at(-1).lead);return }
  part=last.part;note=last
  const {pieces,uncovered}=synopsisFor(v.e)
  // Closed sections have no engravings. Even the longest entry starts with
  // just the latest notes plus prose, then draws evidence as the reader opens it.
  const build=[]
  function deferred(label,render){
    const index=build.push(render)-1
    return `<details data-section="${index}"><summary>${label}</summary></details>`
  }
  const article=n=>`<article>
    <div class="sides"><button class="btn" data-fact="${esc(n.fact.id)}">Ch. ${n.fact.chapter} &ensp; Beat ${n.k+1}
    ${miniature(n)}</button></div>
    ${n.v!==v?'<a class="sourceName" href="'+entry(n.v)+'">'+esc(n.v.e.name)+'</a>':''}
    <p>${prose(n.fact.text)}${correction(n.fact)}</p>
    ${n.v===v?'<div class="noteMore">'+links(n,v)+'</div>':''}</article>`
  const chunks=pieces.map(s=>({to:s.to,html:`<article><div class="row">Chapters ${s.from}–${s.to}</div>
    <p>${prose(s.text)}</p>
    ${deferred(plural(s.basis.length,'supporting note'),()=>s.basis.map(id=>article(evidence(v,id))).join(''))}</article>`}))
  for(const f of uncovered) chunks.push({to:f.chapter,html:article(own.find(n=>n.fact===f))})
  if(!chunks.length) for(const n of latest) chunks.push({to:n.fact.chapter,html:article(n)})
  const gap=missing()
  host.innerHTML=`<section class="reader"><header><div class="top">
    <button class="center" data-act="return">${backIcon} Score</button>${setButton()}${find('desk')}</div>
    <h1>${esc(v.e.name)}</h1><p class="alias">${detail(v)}</p>
    <button class="mini" data-act="return" aria-label="Lift this part in the score"></button>
    <p>${colours[v.instrument]} in chapter ${part.bar.ch}</p>${tools(true)}</header>
    <div class="readingRoom ${focus?'focus':''}">
    <section id="latest"><h2>Recent ${own.length?'facts':'mentions'}</h2>
    ${latest.slice(-3).reverse().map(article).join('')}
    ${v.e.mentions.length&&own.length?deferred(plural(v.e.mentions.length,'mention'),()=>v.notes.filter(n=>!n.full).reverse().map(article).join('')):''}</section>
    <section id="story"><h2>Story so far</h2>
    ${gap.length?'<p class="divider">Ch. '+rangeText(gap)+' not written yet</p>':''}
    ${!pieces.length&&!phone.matches?'<p class="divider">'+(chunks.length>3?'Earlier notes, newest first':'All notes are in the recent list.')+'</p>':''}
    ${chunks.reverse().sort((a,b)=>b.to-a.to).slice(!pieces.length&&!phone.matches?3:0).map(c=>c.html).join('')}</section></div></section>`
  const el=$('.mini'),m=line(part,el.clientWidth,el.clientHeight,{big:true})
  for(const d of host.querySelectorAll('details[data-section]')){
    d.addEventListener('toggle',()=>d.insertAdjacentHTML('beforeend',build[Number(d.dataset.section)]()),{once:true})
  }
  el.innerHTML=svg(el.clientWidth,el.clientHeight,m.staff+m.ink)
  if(focus&&phone.matches) $('.story').textContent='Recent facts'
}
function miniature(n) {
  const m=line(n.part,185,46),q=m.coords[n.k]
  return svg(185,46,m.staff+m.ink+ring(q.x,q.y,6,'class="selected"'))
}
function dialog(label,body) {
  stop()
  leaf.innerHTML=`<div class="innernav"><h2 id="leafTitle">${label}</h2><button data-act="close">Close</button></div>${body}`
  leaf.showModal()
}
function results(label,body){dialog(label,'<div class="results">'+body+'</div>')}
function pairs(a,b) {
  const shared=a.notes.filter(n=>n.part.bar.chords[n.k].some(m=>m.v===b&&(m.full||n.full))).reverse()
  results('Read together',`<p>${esc(a.e.name)} &amp; ${esc(b.e.name)}</p>
    <a href="${entry(b)}">Read ${esc(b.e.name)} ${nextIcon}</a>
    ${shared.map(n=>`<button data-fact="${esc(n.fact.id)}"><span><small>Ch. ${n.fact.chapter} &ensp; Beat ${n.k+1}</small>${prose(n.fact.text)}${correction(n.fact)}</span></button>`).join('')}`)
}
function index(q='',type='') {
  const all=voices().filter(v=>!type||v.e.type===type).sort((a,b)=>weight(b.e)-weight(a.e)||a.e.name.localeCompare(b.e.name))
  results('Find a voice',`<input type="search" aria-label="Name or alias" placeholder="Name or alias" value="${esc(q)}" autofocus><div id="hits"></div>`)
  const field=$('.results input')
  function filter(){
    const query=field.value.trim().toLowerCase()
    const show=all.filter(v=>[v.e.name,...v.e.aliases.map(a=>a.name)].some(s=>s.toLowerCase().includes(query)))
    $('#hits').innerHTML=show.map(v=>`<a href="${entry(v)}"><span>${esc(v.e.name)}<small>${detail(v)}</small></span><em>${esc(v.e.type)}</em></a>`).join('')||'<p>No match through chapter '+pos()+'.</p>'
    $('.results').scrollTop=0
  }
  field.oninput=filter
  field.onkeydown=e=>{if(e.key==='Enter') $('#hits a')?.click()}
  filter()
  field.focus()
}
function chapterMenu() {
  const gap=missing()
  results('Written chapters',(gap.length?'<p>Ch. '+rangeText(gap)+' not written yet</p>':'')+
    [...bars()].reverse().map(b=>`<a href="${href.chapter(b.ch)}">${b.ch}. ${esc(b.title)} <em>${plural(b.n,'beat')}</em></a>`).join(''))
}
function partsMenu(){
  results('Voices in chapter '+part.bar.ch,part.bar.parts.map((p,i)=>`<button data-seat="${i}"><span>${esc(p.v.e.name)}
    <small>${plural(p.count,'fact')}, ${plural(p.notes.length-p.count,'mention')}</small></span><em>${colours[p.v.instrument]}</em></button>`).join(''))
}

function stop(){
  runner=null
  turn++
  cut()
  cancelAnimationFrame(request)
  host.classList.remove('playing','together','alone')
  $('.ears')?.style.removeProperty('--progress')
  for(const el of host.querySelectorAll('.now')) el.classList.remove('now')
  if($('.ears')) $('.ears').innerHTML=playText()
  $('.feature')?.settle?.()
}
function performFrame(t){
  const one=duration(part.bar)
  const together=t>=one
  const phase=together?t-one:t
  const k=Math.floor((phase-pickup)/pulse)
  const {prior}=runner
  $('.ears').style.setProperty('--progress',Math.min(100,Math.max(0,t*50/one))+'%')
  if(together!==prior) {
    runner.prior=together
    host.classList.toggle('together',together)
    host.classList.toggle('alone',!together)
    $('.ears').innerHTML=square+(together?'Together':'Alone')
    if(together && !reduce.matches) $('.feature')?.returnPart?.()
  }
  if(runner.k!==k){
    runner.k=k
    if(together) for(const seal of host.querySelectorAll('[data-stamp]')){
      seal.classList.toggle('pressed',Number(seal.dataset.stamp)<=k)
      seal.classList.toggle('struck',Number(seal.dataset.stamp)===k)
    }
    for(const el of host.querySelectorAll('.now')) el.classList.remove('now')
    if(k>=0 && k<part.bar.n) for(const el of host.querySelectorAll('[data-note="'+k+'"]')) {
      el.classList.add('now')
      if(!reduce.matches && (together?el.closest('.seat')||el.closest('.mini'):el.closest('.feature')||el.closest('.mini')))
        el.animate([{transform:'scale(1.55)'},{transform:'none'}],{delay:Number(el.dataset.roll)*1000,duration:190,easing:'ease-out'})
    }
  }
  if(!reduce.matches) $('.feature')?.tick(together,(phase-pickup)/pulse)
}
async function hear(silent=false,still=null){
  if(runner) {stop();return}
  const thisTurn=++turn
  runner={}
  let clock
  if(!silent) clock=await perform(part)
  if(thisTurn!==turn) return
  if(!clock){
    if(!silent) $('.notice').textContent='Sound unavailable. Following the printed notes.'
    const start=performance.now()
    clock=()=>(performance.now()-start)/1000
  }
  host.classList.add('playing')
  if(still!=null){performFrame(still);return}
  const run=()=>{
    const t=clock()
    if(t>=2*duration(part.bar)){
      stop()
      if(!reduce.matches&&screen==='sheet')unroll()
      return
    }
    performFrame(t)
    request=requestAnimationFrame(run)
  }
  run()
}
function route(mode='') {
  leaf.close()
  stop()
  scrollTo(0,0)
  if(!score){cover();return}
  if(!bars().length) {
    cover()
    $('.instruction').textContent='Not written yet through chapter '+pos()
    $('#number').value=pos()
    return
  }
  const r=parseRoute(location.hash)
  if(r.name==='entity' && lookup(r.id)) {reader(lookup(r.id),location.hash.endsWith('/story'));return}
  const b=bars().find(b=>b.ch===r.n)??bars().at(-1)
  const q=new URLSearchParams(location.hash.split('?')[1])
  const p=b.parts.find(p=>p.v.id===q.get('v'))??b.lead
  const n=q.has('k')?p.notes.find(n=>n.k===Number(q.get('k'))):null
  showSheet(p,n??recent(p),mode)
  if(r.name==='index') index(r.q,r.type)
}
async function setPosition(n,initial=false) {
  const token=++loadNumber
  const advancing=score && n>pos()
  stop()
  leaf.close();leaf.replaceChildren()
  if(!initial){
    host.replaceChildren()
    score=part=note=null
    history.replaceState(null,'',href.recap())
    position.set(sid,n)
  }
  const view=n==null?null:await wiki.at(n)
  if(loadNumber!==token)return
  score=view?compose(view):null
  route(advancing?'turn':'')
}
document.addEventListener('submit',e=>{
  e.preventDefault()
  const n=$('#number').valueAsNumber
  if(Number.isInteger(n)&&n>=first&&n<=limit) setPosition(n)
})
document.addEventListener('click',e=>{
  const target=e.target.closest('button,a')
  if(!target)return
  const {act,seat,pair,fact}=target.dataset
  if(target.tagName==='A'){
    leaf.close()
    if(target.hash===location.hash){e.preventDefault();route()}
    return
  }
  if(seat!=null) {leaf.close();choose(part.bar.parts[Number(seat)]);return}
  if(pair){pairs(part.v,lookup(pair));return}
  if(fact){
    const f=evidence(part.v,fact)
    leaf.close()
    const url=ptr(f.part.bar,f.part,f)
    if(location.hash===url) route()
    else location.hash=url
    return
  }
  switch(act) {
    case 'close':leaf.close();break
    case 'minus':case 'plus':{
      const field=$('#number')
      field.value=Math.min(limit,Math.max(first,Number(field.value)+(act==='plus'?1:-1)))
      break
    }
    case 'position':dialog('Your bookmark',form(pos()));$('#number').select();break
    case 'find':index();break
    case 'parts':partsMenu();break
    case 'chapters':chapterMenu();break
    case 'prev':case 'next':location.hash=href.chapter((act==='prev'?previous():next()).ch);break
    case 'earlier':case 'later':{
      choose(part,part.notes[part.notes.indexOf(note)+(act==='earlier'?-1:1)])
      $('[data-act="'+act+'"]')?.focus({preventScroll:true})
      break
    }
    case 'hear':hear();break
    case 'recent':location.hash=entry(part.v);break
    case 'return':location.hash=ptr(part.bar,part,note);break
    case 'story':{
      if(phone.matches){
        const focus=$('.readingRoom').classList.toggle('focus')
        target.textContent=focus?'Recent facts':'Story so far'
      }
      $(phone.matches?'.readingRoom':'#story').scrollIntoView()
      break
    }
  }
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!leaf.open)stop()
  if(e.key==='/'&&score&&!leaf.open){e.preventDefault();index()}
})
addEventListener('hashchange',()=>route('turn'))
let width=innerWidth
addEventListener('resize',()=>{
  if(width===innerWidth)return
  width=innerWidth
  if(screen==='sheet')showSheet(part,note)
  else route()
})
addEventListener('pagehide',stop)

await setPosition(position.get(sid),true)
await document.fonts.ready
if(screen==='sheet')showSheet(part,note)
if(score&&screen==='sheet'){
  if(frame===1) hear(true,pickup+pulse*(note.k+.4))
  if(frame===2) hear(true,duration(part.bar)+pickup+pulse*(note.k+.35))
  if(frame===3) reader(part.v,true)
  if(frame===4) {
    const linked=part.notes.flatMap(n=>part.bar.chords[n.k].filter(m=>m.v!==part.v&&(n.full||m.full)))
    if(linked.length)pairs(part.v,linked[0].v)
    else partsMenu()
  }
}
requestAnimationFrame(()=>{
  document.documentElement.dataset.cwReady='1'
  if(screen!=='sheet')return
  if(demo==='twice')hear(true)
  if(demo==='lift')setTimeout(()=>choose(part.bar.parts.find(p=>p!==part)),140)
  if(demo==='advance'&&previous()){
    const destination=part
    showSheet(previous().lead)
    setTimeout(()=>showSheet(destination,recent(destination),'turn'),170)
  }
})
