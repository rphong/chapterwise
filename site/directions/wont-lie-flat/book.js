import { Wiki, position } from '../../core/wiki.js'
import { CorrectionReview, addr, ends, esc } from './binding.js'
import { Spread } from './spread.js'

const $=s=>document.querySelector(s)
const box=$('#book'), dialog=$('#dialog'), sid='lotm'
const requested=new URLSearchParams(location.search).get('frame')
const motion=matchMedia('(prefers-reduced-motion: reduce)')
const action=(key,text,extra='')=>`<button data-action="${key}" ${extra}>${text}</button>`
let manifest,book,art,reader,tab,run=0,anim=0,generation=0,drag,still=false,retry
let firstBreak,exchange,fold=0
const stop=()=>{cancelAnimationFrame(run);cancelAnimationFrame(anim);cancelAnimationFrame(fold);run=anim=fold=0;art?.flips.clear();drag=null}
const ready=()=>document.documentElement.dataset.cwReady='1'
const count=()=>`<b>${book.taut.length}</b> cross here <span><b>${book.unread}</b> still to read</span>`
const trialNote='<small>Example breaks · simulated resistance</small>'
const words=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const matches=(list,q)=>list.filter(e=>[e.name,...e.aliases.map(a=>a.name)].some(s=>words(s).includes(words(q))))
const number=(key,n,max)=>`<input id="${key}" aria-label="${key==='stop'?'My break':'Last chapter finished'}" type="number" inputmode="numeric" min="${manifest.first_chapter}" max="${max}" value="${n}" required>`
const counter=n=>`<form id="chapter"><label for="last">Last chapter finished?</label>
  <div class="brass">${number('last',n,manifest.last_chapter)}<button type="submit">Set chapter</button></div></form>`

async function load(n,frame) {
  const gen=++generation
  stop()
  dialog.close()
  dialog.replaceChildren()
  art?.dispose()
  book=reader=art=firstBreak=exchange=null
  still=motion.matches
  delete document.documentElement.dataset.cwReady
  box.className=''
  box.innerHTML='<div class="loading">Opening the book…</div>'
  $('#finished').hidden=$('#find').hidden=$('#gap').hidden=true
  $('#finished').textContent=$('#gap').textContent=''
  retry=()=>load(n,frame)
  try {
    const wiki=new Wiki('../../data')
    const m=await wiki.open(sid)
    if (gen!==generation)return
    manifest=m
    $('#title').textContent=m.title
    if (n==null || n<m.first_chapter || n>m.last_chapter) {
      box.className='first'
      box.innerHTML=`<section class="closed"><div class="cloth">
        <div class="stamp"><div class="ornament"></div><h1>${esc(m.title)}</h1>
        <em>${m.last_chapter.toLocaleString('en-US')} chapters</em></div>
        ${counter('')}</div></section>`
      ready()
      return
    }
    const view=await wiki.at(n)
    if(gen!==generation)return
    book=new CorrectionReview(view)
    firstBreak=book.break
    exchange=book.exchange
    book.trial(Number(frame))
    $('#finished').hidden=$('#find').hidden=false
    $('#finished').innerHTML=`Finished <b>${view.pos}</b> of ${m.last_chapter.toLocaleString('en-US')} ﹀`
    if(book.gaps.length){
      $('#gap').hidden=false
      $('#gap').textContent='Not written yet · '+book.gapLabel
    }
    box.innerHTML=`<div id="scene"><canvas id="pages"></canvas><canvas id="wire"></canvas><div id="tags"></div>
      <div id="print"></div></div><div id="reading"></div><footer></footer>`
    art=new Spread($('#scene'),()=>{ if(gen===generation){stop();still=true;render()} })
    if (frame==='4' && book.pinned) {reader=book.pinned;tab='story'}
    render()
    if(!still){art.init();paint()}
    if(frame==='part' && !still)$('#scene').animate([
      {clipPath:'inset(0 47% 0 47%)',transform:'scaleY(.9)'},
      {clipPath:'inset(0)',transform:'scaleY(1)'}
    ],{duration:540,easing:'ease-out'})
    await document.fonts.ready
    if(gen===generation) ready()
  } catch(err) {
    if(gen!==generation)return
    console.error(err)
    box.innerHTML=`<section class="loading">Couldn’t open this chapter. ${action('retry','Retry')}</section>`
  }
}

function summary(){
  const c=book.view.byChapter.get(book.break)
  return c?`<article><h3>Chapter ${c.chapter} · ${esc(c.title)}</h3><p>${book.rich(c.summary,c.chapter)}</p></article>`:
    `<article>Chapter ${book.break} · Not written yet</article>`
}
function facing(p){
  return `<div class="pair">${book.record(p.old,'',false)}${book.record(p.fix,'Correction under',false)}</div>`
}
function dates(){
  return `<div class="dates"><span>My break <b>${book.break}</b></span><span>Finished <b>${book.view.pos}</b></span></div>`
}
function inscription(){
  const p=book.main
  if(reader && book.lifted)return `<div id="visits">Review for this visit</div><div id="reviewline">${book.progress} of ${p.length} stops</div>`
  if(reader) return `<div class="held"><span>My break <b>${book.break}</b></span><span id="totals">${count()}</span></div>`
  if(book.lifted)return `<div id="visits">Review for this visit</div><div id="reviewline"></div>`
  if(!p)return dates()
  return dates()+`<div class="faces">
    <article><h3>${esc(book.name(p.old))}</h3><p>${book.rich(p.old.text,p.a)}</p></article>
    <article><h3>Correction</h3><p>${book.rich(p.fix.text,p.b)}</p></article>
    </div>`
}
function lifted(){
  const p=book.main
  const other=book.taut.find(q=>q!==p)
  return `<section class="records" tabindex="0">${facing(p)}
    ${other?`<div class="companion">${facing(other)}</div>`:''}</section>`
}
function reviewline(){
  if (!book?.lifted || reader)return
  $('#reviewline').innerHTML=`<strong>${book.progress} of ${book.main.length} stops</strong>
    <span id="totals">${count()}</span>`
  const track=$('#sweep')
  if(track)track.value=book.progress
  const roll=$('[data-action="resume"]')
  if(roll)roll.textContent=run?'Catch':book.progress===book.main.length?'Replay':book.progress?'Resume':'Sweep'
}
function reading(){
  const last=book.latest(reader),story=book.story(reader)
  const renderFacts=list=>list.map(r=>book.record(r)).join('')
  return `<section class="biography ${tab}">
    <div class="name"><h2>${esc(reader.name)}</h2> <span>Through ${book.view.pos}</span></div>
    <div class="tabs">${action('latest','Latest <b>'+last.map(addr).join(' &nbsp; ')+'</b>')}${action('story','Story so far')}</div>
    <div class="columns"><section tabindex="0"><h3>Latest</h3>${renderFacts(last)||'No facts filed here yet.'}
      ${reader.mentions.length?`<details><summary>Incoming mentions (${reader.mentions.length})</summary><div id="incoming"></div></details>`:''}</section>
    <section tabindex="0"><h3>Story so far</h3>${renderFacts(story)||'No facts filed here yet.'}</section></div></section>`
}
function turnList(){
  const n=book.break+1
  if(n>book.view.pos)return ''
  const next=book.at(n)
  const diff=(a,b)=>a.filter(p=>!b.includes(p)).map(ends).join(', ')||'None'
  return `<div class="changes"><b>Turn to ${n}</b><div>Releases &nbsp; ${diff(book.taut,next)}</div><div>Catches &nbsp; ${diff(next,book.taut)}</div></div>`
}
function controls(){
  const read=book.pinned?action('read','Read '+esc(book.pinned.name),'class="read"'):''
  if(reader)return `<div class="actions">${action('back','‹ Back to book')}${trialNote}
    ${action(tab==='story'?'latest':'story',tab==='story'?'Latest':'Story so far','class="gold"')}</div>`
  if(book.lifted)return `<div class="actions">
    <div class="sweeper">${action('list','Wires ⌄')}<input id="sweep" dir="rtl" type="range" aria-label="Review backwards" min="0" max="${book.main.length}" value="${book.progress}">
    ${action('undo','Undo')}${action('resume','Sweep','class="gold"')}</div>
    <div class="buttons">${action('lower','Lower')}${read}</div></div>${trialNote}`
  const next=book.break+1
  return `<div class="actions">
    <div class="turns">${action('prev','‹','aria-label="Previous leaf" '+(book.break===1?'disabled':''))}
    ${action('break','Break '+book.break+' ⌄')}
    ${action('next',next<=book.view.pos?'Turn '+next+' ›':'›','aria-label="Next leaf" '+(next>book.view.pos?'disabled':''))}</div>
    <div class="balance"><div id="totals">${count()}</div>${trialNote}</div>
    <div class="buttons">${book.main?action('lift','↑ Lift '+book.taut.length,'class="gold"'):action('list','Wires')}${read}</div>
    </div>`
}
function render(){
  if(!book)return
  const flat=book.lifted&&!reader
  box.className=[still?'plain':'',reader?'open':flat?'flat':!book.main?'slack':'jam'].join(' ')
  $('#print').innerHTML=inscription()
  $('#reading').innerHTML=reader?reading():flat?lifted():!book.main?summary():''
  $('footer').innerHTML=controls()
  if(still){
    $('#tags').replaceChildren()
    if(!reader && !flat)$('#print').innerHTML=dates()
    if(!reader)$('#reading').innerHTML=`<div class="fallback">${flat?`<p>Review ${book.main.b-1} back through ${book.main.a}</p>`:''}
      ${book.main?facing(book.main):summary()}${turnList()}${action('list','All wires')}</div>`
  }
  reviewline()
}
function paint(t,from,steps){if(art&&!still)art.draw(book,!!reader,t,from,steps)}
function move(change){
  stop()
  const from={c:book.break,load:book.tension(),paths:new Map(art.paths)}
  change()
  render()
  if(still || reader){paint();return}
  let i=0
  const step=()=>{
    const t=++i/23
    paint(t*t*(3-2*t),from,i===23?38:2)
    if(i<23)anim=requestAnimationFrame(step)
    else anim=0
  }
  step()
}
function seek(n){
  const was=book.front
  book.seek(n)
  reviewline()
  if(still)return
  art.flip(was,book.front)
  paint()
  if(fold || !art.flips.size)return
  const step=()=>{
    const busy=art.advance()
    paint()
    fold=busy?requestAnimationFrame(step):0
  }
  fold=requestAnimationFrame(step)
}
function resume(){
  if(run) {stop();reviewline();paint();return}
  if(book.progress===book.main.length)seek(0)
  if(still){seek(book.main.length);return}
  let last
  const tick=now=>{
    if(last==null)last=now
    const n=Math.floor((now-last)/45)
    if(n){last+=45*n;seek(book.progress+n)}
    if(book.progress<book.main.length)run=requestAnimationFrame(tick)
    else {run=0;reviewline()}
  }
  run=requestAnimationFrame(tick)
  reviewline()
}
function openReader(e,which='latest'){
  stop()
  dialog.close()
  reader=e
  tab=which
  render();paint()
}
function show(title,body){
  stop();reviewline();paint()
  dialog.innerHTML=`<div class="panel"><h2>${title}</h2>${action('close','Close')}</div>${body}`
  dialog.showModal()
}
function results(q){
  $('#results').innerHTML=matches(book.index,q).map(e=>
    `<button data-read="${esc(e.id)}">${esc(e.name)}<i>${e.aliases.map(a=>esc(a.name)).join(', ')}</i></button>`
  ).join('')||'<p>No match yet.</p>'
}
function chooseBreak(){
  const options=[...new Set([firstBreak,exchange?.a,exchange?.b,book.view.pos].filter(Number.isInteger))]
  show('My break',`<form id="change">${number('stop',book.break,book.view.pos)}<button>Open here</button></form>
    <input id="range" aria-label="Choose break" type="range" min="1" max="${book.view.pos}" value="${book.break}">
    <div class="examples">${options.map(c=>action('choose',c,`data-stop="${c}"`)).join('')}</div>
    ${turnList()}${action('list','All wires ⌄')}`)
}
function showList(){
  const group=list=>list.map(p=>action('select',`<b>${ends(p)}</b> ${esc(book.name(p.old))}`,`data-id="${esc(p.id)}"`)).join('')
  const rest=book.pairs.filter(p=>!book.taut.includes(p) && p.length)
  show('Corrections',`<div class="listing">${turnList()}<h3>${count()}</h3>${group(book.taut)}
    ${rest.length?'<h3>At other breaks</h3>'+group(rest):''}</div>`)
}

// A first-time reader can pull the brass catch or press it normally.
box.addEventListener('pointerdown',e=>{
  const button=e.target.closest('.brass button')
  if(!button || !button.form.checkValidity())return
  const y=e.clientY
  button.setPointerCapture(e.pointerId)
  button.onpointermove=event=>{
    if(!motion.matches)button.style.transform='translateY('+Math.max(0,Math.min(38,event.clientY-y))+'px)'
  }
  button.onpointercancel=button.onpointerup=event=>{
    button.onpointermove=null
    button.style.transform=''
    if(event.type==='pointerup' && event.clientY-y>24)button.form.requestSubmit()
  }
})
document.addEventListener('submit',e=>{
  e.preventDefault()
  if(e.target.id==='chapter'){
    const n=$('#last').valueAsNumber
    position.set(sid,n)
    load(n,book ? null : 'part')
  }else if(e.target.id==='change'){
    const c=$('#stop').valueAsNumber
    dialog.close()
    move(()=>book.turn(c))
  }
})
document.addEventListener('input',e=>{
  const el=e.target
  if(el.id==='range')$('#stop').value=el.value
  if(el.id==='query')results(el.value)
  if(el.id==='sweep'){stop();seek(el.valueAsNumber)}
})
document.addEventListener('toggle',e=>{
  const target=e.target.querySelector?.('#incoming')
  if(e.target.open && target && reader && !target.childElementCount)
    target.innerHTML=[...reader.mentions].reverse().map(f=>book.record(f,'Mention under')).join('')
},true)
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action],[data-read]')
  if(!el)return
  e.preventDefault()
  if(el.dataset.read){openReader(book.view.entities.get(el.dataset.read));return}
  const key=el.dataset.action
  if(key!=='resume')dialog.close()
  switch(key){
    case 'retry': retry();break
    case 'edit': show('Finished',counter(book.view.pos));break
    case 'find':
      show('Find',`<input type="search" id="query" placeholder="Name or alias"><div id="results"></div>`)
      results('');$('#query').focus();break
    case 'next': move(()=>book.turn(book.break+1));break
    case 'prev': move(()=>book.turn(book.break-1));break
    case 'break':chooseBreak();break
    case 'choose':move(()=>book.turn(Number(el.dataset.stop)));break
    case 'lift':move(()=>book.lift());break
    case 'lower':move(()=>book.turn(book.break));break
    case 'resume':resume();break
    case 'undo':stop();seek(book.progress-1);break
    case 'list':showList();break
    case 'select':{
      const p=book.pairs.find(pair=>pair.id===el.dataset.id)
      move(()=>{if(!book.taut.includes(p))book.turn(p.a);book.lift(p.id)})
      break
    }
    case 'read':openReader(book.pinned);break
    case 'story':case 'latest':openReader(reader,key);break
    case 'back':openReader(null);break
  }
})
function pointer(e){
  const rect=$('#scene').getBoundingClientRect()
  return {x:e.clientX-rect.left,y:e.clientY-rect.top}
}
box.addEventListener('pointerdown',e=>{
  if(run && e.target.closest('#reading')){stop();reviewline();paint()}
  if(!book || still || reader || !e.target.closest('#scene') || e.target.closest('article') || !book.main)return
  const {x,y}=pointer(e)
  if(book.lifted){
    stop();reviewline();paint()
    drag={x,y,origin:book.progress}
  }else{
    const near=art.wires.filter(w=>w.kind!=='coil').map(w=>({p:w.p,d:Math.min(...w.pts.map(pt=>Math.hypot(pt.x-x,pt.y-y)))})).sort((a,b)=>a.d-b.d)[0]
    drag={x,y,hit:near?.d<23?near.p:null}
  }
  box.setPointerCapture(e.pointerId)
})
box.addEventListener('pointermove',e=>{
  if(!drag || !book.lifted)return
  const delta=drag.x-pointer(e).x
  const [x1,x2]=art.rail
  const n=drag.origin+Math.round(delta*book.main.length/(x2-x1))
  if(n!==book.progress)seek(n)
})
box.addEventListener('pointerup',e=>{
  if(!drag)return
  const {x,y}=pointer(e)
  if(!book.lifted){
    const {hit,x:x0,y:y0}=drag
    if(Math.abs(x-x0)>45)move(()=>book.turn(book.break+Math.sign(x0-x)))
    else if(hit || y0-y>25)move(()=>book.lift(hit?.id))
  }
  drag=null
})
box.addEventListener('pointercancel',()=>drag=null)
document.addEventListener('keydown',e=>{
  if(!book || dialog.open || e.target.matches('input') || e.metaKey || e.ctrlKey || e.altKey)return
  if(e.key==='Escape' && reader)openReader(null)
  else if(e.key==='/'){e.preventDefault();$('#find').click()}
  else if(!reader && ['ArrowLeft','ArrowRight'].includes(e.key)){
    const d=e.key==='ArrowLeft'?-1:1
    if(book.lifted){stop();seek(book.progress-d)}
    else move(()=>book.turn(book.break+d))
  }
})
window.addEventListener('resize',()=>{ if(book)paint() })
motion.addEventListener('change',()=>{
  if(!book)return
  stop();still=motion.matches || art.unavailable
  if(!still && !art.metal)art.init()
  render();paint()
})
window.addEventListener('storage',e=>{
  if(e.key==='chapterwise:'+sid+':pos' || !e.key)load(position.get(sid))
})
load(requested==='first'?null:position.get(sid),requested)
