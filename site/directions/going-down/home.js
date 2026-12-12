import {Wiki,position} from '../../core/wiki.js'
import {bookHref} from '../../core/routes.js'
import {esc,button,ref,copy,latest,story,change,preview,choose,slip,stops,spring,makeBook} from './lift.js'
import {scene,install,canRelease,grip} from './scene.js'

const main=document.querySelector('main'), modal=document.querySelector('dialog')
const motion=matchMedia('(prefers-reduced-motion: reduce)')
const phone=matchMedia('(max-width: 800px)')
const fmt=n=>n.toLocaleString('en-US')
const stored=()=>Object.fromEntries(['lotm','mini'].map(sid=>[sid,position.get(sid)]))
let frame=new URLSearchParams(location.search).get('frame')
let books=[],epoch=0,reader,graphics=true,active,scheduled,touch,chooseFor
const displays=new Map()
const get=sid=>books.find(b=>b.sid===sid)
const flat=()=>motion.matches || !graphics
const close=()=>{modal.close();modal.replaceChildren();chooseFor=null}
const fail=()=>{
  if(!graphics)return
  graphics=false
  render()
}
function clear(){
  cancelAnimationFrame(scheduled)
  touch=null
  main.replaceChildren()
  for(const scene of displays.values())scene.dispose?.()
  displays.clear()
}
function dates(b) {
  return b.gap?`<div class="gap">Not written yet　${b.gap}</div>`:''
}
function title(b){
  const {m,n}=b
  return `<div class="title"><a href="${bookHref(b.sid,'../../')}">${esc(m.title)} <span>↗</span></a>
    ${n?button('chapter',`Finished <b>${fmt(n)}</b> of ${fmt(m.last_chapter)} ﹀`,'finished'):`<span>${fmt(m.last_chapter)} chapters</span>`}</div>`
}
function input(b,edit=false) {
  return `<form data-sid="${b.sid}"><label>Last chapter finished?
    <input type="number" inputmode="numeric" required min="${b.m.first_chapter}" max="${b.m.last_chapter}"
      value="${edit && b.n?b.n:''}" name="chapter" autocomplete="off"></label>
    <button type="submit" class="call"><i aria-hidden="true"></i>Set chapter</button></form>`
}
function door(b){
  return `<section data-sid="${b.sid}" class="closed">${title(b)}
    <div class="doors"><i class="panel"></i><i class="panel"></i>
      <div class="callbox">${input(b)}</div></div>
      ${button('chapter','Set chapter','callAlt')}</section>`
}
function extras(b) {
  const s=b.load.find(x=>x!==b.focus && (x.f===b.extra || x.f===b.swap))
  if(!s || !b.extra || !b.swap || b.load.some(x=>x!==s && (x.f===b.extra || x.f===b.swap)))return ''
  const f=s.f===b.extra?b.swap:b.extra
  const id=s.f.id
  return `<div class="exchange">
    ${button('remove',`Remove ${ref(s.f)} <b>· ${preview(b,change(b,'remove',id))}</b>`,'',id)}
    <div>${button('offer',`Swap for ${ref(f)} <b>· ${preview(b,change(b,'swap',id,f))}</b>`,'',id)}
    <p>${copy(b,f)}</p></div></div>`
}
function body(b) {
  const s=b.focus, add=b.extra && !b.load.some(p=>[b.extra,b.swap].includes(p.f))
  const name=s?button('read','Read '+esc(s.subject.name),'read',s.subject.id):''
  return `${title(b)}${dates(b)}${scene(b,flat())}${extras(b)}
    <nav>${button('load','Change load')}${add?button('add','+ Add '+ref(b.extra),'add',b.extra.id):''}${name}</nav>`
}
function passage(b,f) {
  const label=f.to?`Chapters ${f.from}–${f.to}`:`Chapter ${f.chapter} ・ Fact ${f.order+1}`
  const correction=f.corrects?b.view.facts.get(f.corrects):null
  return `<article><b>${label}</b>
    ${correction?`<em>Corrects ${ref(correction)}</em>`:''}
    ${f.correctedBy?`<em>Corrected by ${ref(f.correctedBy)}</em>`:''}
    <p>${copy(b,f,true)}</p></article>`
}
function reading(){
  const {b,e,all}=reader
  const recent=latest(e),own=e.facts.length
  const items=all && own?story(e):recent
  return `<aside data-sid="${b.sid}">
    <div class="desk"><span>Reading through ${fmt(b.n)}</span>${button('back','Back to lift ↑')}</div>
    <h2>${esc(e.name)}</h2>
    <div class="tabs">${button('latest','Latest <span>'+recent.map(ref).join('　')+'</span>',all?'':'on')}
    ${button('story','Story so far',all?'on':'')}</div>
    <div class="pages" tabindex="0">${dates(b)}${!own?'<h3>Incoming mentions</h3>':''}
      ${items.map(f=>passage(b,f)).join('') || 'No facts filed yet.'}</div></aside>`
}
function openRead(b,id,all=false) {
  reader={b,e:b.view.entities.get(id),all}
  active=b.sid
  close()
  if(main.querySelector('aside') && main.firstElementChild.dataset.sid===b.sid)
    main.querySelector('aside').outerHTML=reading()
  else render()
  window.scrollTo(0,0)
}
function render(skipArt=false){
  clear()
  const started=books.filter(b=>b.n)
  const order=reader?[reader.b,...books.filter(b=>b!==reader.b)]:[...books]
  if(phone.matches && !reader && active==='mini')order.reverse()
  const both=!started.length
  document.body.className=[both?'new':'',reader?'reading':'',flat()?'flat':'',started.length===1?'single':''].join(' ')
  document.querySelector('header button').hidden=both
  document.querySelector('h1').textContent=both?'Where did you stop?':'How far back can these facts go?'
  main.innerHTML=order.map((b,i)=>!b.n?door(b):
    `<section data-sid="${b.sid}" class="open ${!i?'main':'side'} ${i && (reader||phone.matches)?'condensed':''} ${extras(b)?'more':''}">${body(b)}</section>`).join('')+
    (reader?reading():'')
  if(flat() || skipArt===true)return
  for(const box of main.querySelectorAll('.open')){
    const b=get(box.dataset.sid)
    if(!b.focus)continue
    try{
      const view=install(b,box,fail)
      if(view)displays.set(b,view)
    } catch(err) {
      console.warn(err.message)
      fail()
      return
    }
  }
  move()
}
function move(){
  let last=performance.now(), left=0
  const loop=now=>{
    left+=Math.min(80,now-last)*.120
    last=now
    const count=Math.floor(left)
    left-=count
    let more=false
    for(const [b,v] of displays){
      if(b.motor.resting || b.freeze)continue
      for(let i=0;i<count;i++)b.motor.tick()
      v.place()
      more=true
    }
    if(more)scheduled=requestAnimationFrame(loop)
  }
  if([...displays.keys()].some(b=>!b.motor.resting && !b.freeze))scheduled=requestAnimationFrame(loop)
}
function commit(b,op,id,f,recording=false) {
  const next=op==='reset'?b.example.map(f=>slip(b,f)):change(b,op,id,f)
  const old=b.load
  b.departure=b.motor.y
  const prior=op==='release' && !recording && !flat()?main.querySelector(`section[data-sid="${b.sid}"] .beam`)?.getBoundingClientRect():null
  if(!recording) {
    close()
    reader=null
    active=b.sid
    if(phone.matches)for(const other of books)if(other!==b && other.n)other.motor=spring(other.load)
  }
  choose(b,next)
  if(!old.length || !next.length || flat() || op==='reset') b.motor=spring(next)
  else b.motor.aim(next)
  if(['add','remove','swap','reset'].includes(op)) b.custom=op!=='reset' && !recording
  b.freeze=false
  if(recording)return
  render()
  if(prior){
    const bar=main.querySelector(`section[data-sid="${b.sid}"] .beam`)
    if(!bar)return
    const rect=bar.getBoundingClientRect()
    // Retract only after the tied foot is already on its shelf.
    const dx=(prior.left+prior.width/2)-(rect.left+rect.width/2)
    const dy=(prior.top+prior.height/2)-(rect.top+rect.height/2)
    bar.animate([{translate:dx+'px '+dy+'px',scale:String(prior.width/rect.width)},{translate:'0px 0px',scale:'1'}],
      {duration:230,easing:'cubic-bezier(.19,.75,.32,1)'})
  }
}
function sheet(b,content) {
  modal.dataset.sid=b.sid
  modal.innerHTML=`<div class="desk">${esc(b.m.title)}${button('close','Close ×')}</div>${content}`
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function loadMenu(b) {
  const {floor}=stops(b.load)
  sheet(b,`<h2>Change load</h2>
    <p>Reading through ${fmt(b.n)}. Trying ${b.target}. ${floor?'Earliest together at '+floor+'.':''}</p>
    <p>Only these words and headings are dated. This trial can’t check another reader’s message.</p>
    <div class="choices">${button('choose','Add a fact')}${button('reset','Example load')}</div>
    ${b.load.map(s=>`<article><h3>${esc(s.name)} · ${s.date}</h3>
      ${canRelease(s)?grip(b,s):''}${passage(b,s.f)}
      <div class="choices">${button('replace','Swap '+ref(s.f),'',s.f.id)}
      ${button('remove','Remove · '+preview(b,change(b,'remove',s.f.id)),'',s.f.id)}</div></article>`).join('')}`)
}
function search(b,mode,id){
  chooseFor={mode,id}
  sheet(b,`<h2>${mode==='read'?'Find':'Choose a fact'}</h2>
    ${books.filter(o=>o.n).length>1 && mode==='read'?`<div class="choices">${books.filter(o=>o.n).map(o=>button('findBook',esc(o.m.title),b===o?'on':'',o.sid)).join('')}</div>`:''}
    <input type="search" placeholder="Name or alias" aria-label="Name or alias">
    <div class="results"></div>`)
  const input=modal.querySelector('input')
  const update=()=>{
    const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
    const q=norm(input.value)
    modal.querySelector('.results').innerHTML=b.index.filter(e=>mode==='read'||e.facts.length)
      .filter(e=>[e,...e.aliases].some(a=>norm(a.name).includes(q))).map(e=>button(mode==='read'?'read':'facts',
        esc(e.name)+(q && !norm(e.name).includes(q)?'　'+esc(e.aliases.find(a=>norm(a.name).includes(q)).name):''),'',e.id)).join('')||'No matches'
  }
  input.oninput=update
  input.focus()
  update()
}
function offer(b,id,f){
  const s=b.load.find(p=>p.f.id===id)
  const next=change(b,s?'swap':'add',id,f)
  chooseFor={id,f}
  sheet(b,`<h2>${s?'Exchange':'Add a fact'}</h2>
    ${s?`<h3>Out · ${esc(s.name)}</h3>${passage(b,s.f)}`:''}
    <h3>In · ${esc(b.view.entities.get(f.about).name)}</h3>${passage(b,f)}
    <p>Trying ${b.target} · ${preview(b,next)}</p>
    ${button('apply',s?'Swap for '+ref(f):'Add '+ref(f),'action')}`)
}
document.addEventListener('click',ev=>{
  const t=ev.target.closest('[data-do]')
  if(!t)return
  ev.preventDefault()
  const b=get(t.closest('[data-sid]')?.dataset.sid??active)
  const {do:op,id}=t.dataset
  if(op==='close')return close()
  if(op==='chapter')return sheet(b,input(b,true))
  if(op==='read')return openRead(b,id)
  if(op==='story'||op==='latest')return openRead(b,reader.e.id,op==='story')
  if(op==='back'){reader=null;render();return}
  if(op==='load')return loadMenu(b)
  if(op==='detail'){
    const s=b.load.find(s=>s.f.id===id)
    return sheet(b,`<h2>${esc(s.name)}</h2>${passage(b,s.f)}
      ${button('read','Read '+esc(s.subject.name),'action',s.subject.id)}`)
  }
  if(op==='find'||op==='findBook')return search(id?get(id):b,'read')
  if(op==='choose'||op==='replace')return search(b,op,id)
  if(op==='facts'){
    const e=b.view.entities.get(id)
    sheet(b,`<h2>${esc(e.name)}</h2>
      ${[...e.facts].reverse().map(f=>`<article>${passage(b,f)}${b.load.some(s=>s.f===f)?
        'On board':button('pick','Choose '+ref(f),'',f.id)}</article>`).join('')}`)
    return
  }
  if(op==='pick')return offer(b,chooseFor.id,b.view.facts.get(id))
  if(op==='offer')return offer(b,id,b.swap.id===id?b.extra:b.swap)
  if(op==='apply')return commit(b,chooseFor.id?'swap':'add',chooseFor.id,chooseFor.f)
  if(op==='add')return commit(b,op,'',b.view.facts.get(id))
  if(['remove','release','reset'].includes(op))return commit(b,op,id)
})
// Travel previews the catch before a finger lets go. Sliding back cancels.
document.addEventListener('pointerdown',e=>{
  const grip=e.target.closest('.beam .grip')
  if(!grip || e.button!==0)return
  grip.setPointerCapture(e.pointerId)
  touch={grip,x:e.clientX,y:e.clientY,bar:grip.closest('.beam'),distance:0}
})
document.addEventListener('pointermove',e=>{
  if(!touch)return
  const t=touch
  t.distance=Math.min(1,Math.hypot(e.clientX-t.x,e.clientY-t.y)/72)
  if(t.distance>.12)t.moved=true
  t.bar.style.setProperty('--pull',t.distance)
})
function finish(e){
  if(!touch)return
  const t=touch
  touch=null
  t.bar.style.removeProperty('--pull')
  if(!t.moved || e.type==='pointercancel')return
  const skip=ev=>ev.stopPropagation()
  t.grip.addEventListener('click',skip,{once:true})
  setTimeout(()=>t.grip.removeEventListener('click',skip),100)
  if(t.distance>.65)commit(get(t.grip.closest('section').dataset.sid),'release',t.grip.dataset.id)
}
document.addEventListener('pointerup',finish)
document.addEventListener('pointercancel',finish)
document.addEventListener('keydown',ev=>{
  if(modal.open)return
  if(ev.key==='Escape' && reader){reader=null;render()}
  if(ev.key==='/' && active){ev.preventDefault();search(get(active),'read')}
})
document.addEventListener('submit',ev=>{
  ev.preventDefault()
  const n=ev.target.elements.chapter.valueAsNumber,sid=ev.target.dataset.sid
  const m=get(sid).m
  if(!Number.isInteger(n)||n<m.first_chapter||n>m.last_chapter)return
  const limits=Object.fromEntries(books.map(b=>[b.sid,b.n]))
  frame=null
  start({...limits,[sid]:n},sid)
})
async function start(limits,confirm){
  const run=++epoch
  delete document.documentElement.dataset.cwReady
  clear()
  close()
  books=[]
  reader=null
  active=null
  if(confirm)position.set(confirm,limits[confirm])
  const wiki=new Wiki('../../data')
  const data=await Promise.all(['lotm','mini'].map(async sid=>{
    const m=await wiki.manifestOf(sid)
    let n=limits[sid]
    if(frame==='first'||frame==='4'||frame==='3' && sid==='mini')n=null
    if(frame==='3' && n)n=Math.min(n,12)
    if(!Number.isInteger(n)||n<m.first_chapter || n>m.last_chapter)n=null
    const view=n?await wiki.viewOf(sid,n):null
    const b=makeBook(m,n,view)
    if(view)b.motor=spring(b.load)
    return b
  }))
  if(run!==epoch)return
  books=data
  active=confirm??books.find(b=>b.n)?.sid
  const b=get('lotm')
  if((frame==='2'||frame==='3') && b.focus && canRelease(b.focus)){
    if(frame==='3' && b.extra)commit(b,'add','',b.extra,true)
    commit(b,'release',b.focus.f.id,null,true)
    b.motor.seekContact()
    b.freeze=true
    if(frame==='2')reader={b,e:b.focus.subject,all:true}
  }
  // Show selectable text while the font loads. Check the bookmark again
  // before drawing the raised letters in case the reader has gone back.
  render(true)
  await document.fonts.load('800 52px Newsreader')
  await document.fonts.ready
  if(run!==epoch)return
  if(!flat())render()
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(run===epoch)document.documentElement.dataset.cwReady='1'
  }))
}
window.addEventListener('resize',()=>{if(books.length)render()})
motion.addEventListener('change',()=>{if(books.length)render()})
window.addEventListener('storage',e=>{
  if(!e.key || e.key.endsWith(':pos')){frame=null;start(stored())}
})
start(stored())
