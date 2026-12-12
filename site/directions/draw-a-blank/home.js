import {Wiki,position} from '../../core/wiki.js'
import {rangeText} from '../../core/gate.js'
import {bookHref} from '../../core/routes.js'
import {bank,rank,parts,example,tieExample,record} from './model.js'
import {mount} from './bank.js'
import {esc,namesAt,entry,preview,dates,reading,seek} from './reader.js'

const main=document.querySelector('main'), dialog=document.querySelector('dialog')
const frame=new URLSearchParams(location.search).get('frame')
const books=new Map(), active=new Map()
const fmt=n=>n.toLocaleString('en-US')
const btn=(action,label,cls='')=>`<button class="${cls}" data-action="${action}">${label}</button>`
const screen=matchMedia('(max-width: 820px)')
let session=0, reader=null, chosen='lotm', held=frame==='1'
const logo=`<svg viewBox="0 0 56 36" width="49" height="36" aria-hidden="true">
  <path d="M7 10v9m14 3v7M35 8v8m14-4v9" stroke="#ffdc36" stroke-width="10" stroke-linecap="round"/>
  <path d="M2 5C12 3 11 19 21 19S26 2 35 2s9 7 19 5" stroke="#ff85b4" fill="none" stroke-width="4" stroke-linecap="round"/></svg>`
const glass='<svg width="21" height="21" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="9" r="7"/><path d="m14 14 6 6"/></svg>'
const slashes='<i class="slash" aria-hidden="true"></i>'
function dispose() {
  for (const ui of active.values()) ui.dispose()
  active.clear()
}
function close() {
  dialog.close()
  dialog.replaceChildren()
}
function show(book,body) {
  dialog.dataset.sid=book.sid
  dialog.innerHTML=`<div class="dialogTop">${esc(book.m.title)}${btn('close','Close')}</div>${body}`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop=0
}

function positionRow(book) {
  const {m,n,gaps}=book
  const label = `Finished <b>${fmt(n)}</b> of ${fmt(m.last_chapter)} <span class="edit">⌄</span>`
  return `<div class="meta">${btn('edit',label)}
    ${book.early && !reader?`<small class="earlyNote">${note(book)}</small>`:''}
    ${gaps.length?`<span class="missing">${slashes}${gaps.map(rangeText).join(', ')} not written yet</span>`:''}</div>`
}
const bookLink=book=>`<a class="bookLink" href="${bookHref(book.sid,'../../')}">${esc(book.m.title)}<span aria-hidden="true">↗</span></a>`
function title(book) {
  return `<div class="bookTop"><h2>${bookLink(book)}</h2>
    ${positionRow(book)}</div>`
}
function form(book) {
  return `<form data-sid="${book.sid}" class="setter" autocomplete="off">
    <label for="${book.sid}">Last chapter finished?</label>
    <div class="mechanism"><div class="spring"></div><div class="piston">
      <input id="${book.sid}" type="number" name="chapter" inputmode="numeric" min="${book.m.first_chapter}" max="${book.m.last_chapter}" required value="${book.n ?? ''}">
    </div></div>
    <button type="submit">Set chapter</button></form>`
}
function empty(book) {
  const {sid,m}=book
  return `<section class="empty ${chosen===sid?'chosen':''}" data-sid="${sid}">
    ${btn('choose',`<span>${esc(m.title)}</span><small>${fmt(m.last_chapter)} chapters</small>`,'choose')}
    ${form(book)}</section>`
}
function controls(book) {
  const b=book.b
  return `<div class="controls">${b.tie ? btn('tie','Try a tie'):''}
    ${btn('counts','Edit counts')}${btn('clear','Clear')}${btn('replay','Example')}</div>`
}
function legend() {
  return '<div class="legend"><span>Your guess</span><span>In the index</span></div>'
}
function board(book) {
  const {runs,mini}=book.b
  if(!runs.length) return ''
  return `<div class="rack" style="--n:${runs.length}">
    <div class="instrument" aria-label="${mini?'Presence per run':'Drag to draw chapter counts'}">
      <canvas aria-hidden="true"></canvas><canvas aria-hidden="true"></canvas><canvas aria-hidden="true"></canvas>
      ${runs.map(()=>'<div class="values"><b></b><strong></strong></div>').join('')}
    </div>
    <div class="ranges">${runs.map(r=>`<span>${r.pieces.map(p=>'<b>'+rangeText(p)+'</b>').join(slashes)}</span>`).join('')}</div></div>`
}
function nameButton(row,classes='') {
  return `<button class="${classes}" data-id="${esc(row.e.id)}">${esc(row.e.name)}</button>`
}
function matches(book) {
  const b=book.b, [winner]=b.best
  if (!winner) return '<div class="emptyLine">Drag on a track or enter counts.</div>'
  const tie=b.best.length>1
  const distinct=tie && b.best.some(t=>t.counts.some((n,i)=>n!==winner.counts[i]))
  const names=tie ? `<div class="tied">${b.best.map(r=>distinct?`<button data-id="${esc(r.e.id)}">${esc(r.e.name)} <small>${r.counts.join(" / ")}</small></button>`:nameButton(r)).join('')}</div>` :
    `<button class="result" data-id="${esc(winner.e.id)}"><strong>${esc(winner.e.name)}</strong><span>Latest <i>›</i></span></button>`
  const runners=b.next.slice(0,4)
  return `<div class="match ${tie?'many':''}"><em>${tie ? fmt(b.best.length)+' tied' : 'Closest'}</em>${names}</div>
    ${b.offer ? btn('split','Split after '+b.offer.at,'split'):''}
    ${b.split ? btn('unsplit',b.split.count+' through '+b.split.at+' · Undo split','split'):''}
    ${!tie && (book.early||b.mini) ? preview(book,winner) : ''}
    ${!tie && !b.mini && !book.early ? `<div class="next"><em>Next closest</em>${runners.map(r=>nameButton(r)).join('')}</div>`:''}
    <div class="reduced">${btn('index','Rankings & dates')}${dates(winner,true)}</div>`
}
function note(book) {
  return book.b.sample ? 'Example stroke · no history saved' : 'Only drawn runs count. Zero means no indexed chapters.'
}
function bankHTML(book) {
  const b=book.b
  return `<section class="book ${b.mini?'mini':'mainBook'}" data-sid="${book.sid}">
    ${title(book)}
    ${b.mini ? `<h3>${b.runs.length===2?'Present in each half':'Present in this run'}</h3>`:''}
    <div class="assembly">
    ${board(book)}
    <div class="results" aria-live="polite">${matches(book)}</div></div>
    <div class="under"><small>${note(book)}</small>${controls(book)}</div>
    </section>`
}
function header(first) {
  return `<header class="mast"><div class="logo">${logo}Chapterwise</div>${reader ? bookLink(reader.book) : ''}
    <nav>${btn('library','Library')}${first?'':btn('find',glass+'Find')}</nav></header>`
}
function intro(first) {
  return first ?
    `<div class="intro"><h1>Where did you stop?</h1><p>Set a chapter to find names without spoilers.</p></div>` :
    `<div class="intro"><div><h1>Draw when they appeared</h1>
      <p><span>Forgot a name? </span>Drag to guess how many chapters they’re in.</p></div>
      ${legend()}</div>`
}

function demoButton(b) {
  return b.tie && !b.showingTie && b.hand.some(n=>n!==null) ? btn('tie','Try a tie') : btn('replay','Example')
}

function home(){
  const first=![...books.values()].some(x=>x.v)
  const list=[...books.values()].sort((a,b)=>Number(!!b.v)-Number(!!a.v))
  const book=list[0]
  return `${header(first)}${intro(first)}
    <div class="library ${first?'first':''} ${book.early?'early':''}">
    ${list.map(o=>o.v ? bankHTML(o): empty(o)).join('')}</div>
    ${first?'':`<footer data-sid="${book.sid}">${demoButton(book.b)}${btn('counts','Edit counts')}${btn('clear','Clear')}${btn('index','Matches')}</footer>`}`
}

function opened() {
  const {book,e,story,pick}=reader
  const row=book.b.ranked.find(r=>r.e.id===e.id)
  const other=[...books.values()].find(o=>o!==book)
  const onBank=row && book.b.best.includes(row)
  return `${header(false)}
    <div class="opened ${onBank?'':'plain'}" data-sid="${book.sid}">
    <div class="memory">${title(book)}
    ${onBank ? `${legend()}${board(book)}
      <div class="unfold">${dates(row)}</div>
      <div class="math"><span>Squared error <b>${row.cost}</b></span>
      ${book.b.next.length ? `<span>Next best <b>${book.b.next[0].cost}</b></span>`:''}
      ${btn('index','All dates')}</div><small>${note(book)}</small>` : ''}
    ${btn('back','‹ Back to the drawing','return')}
    <div class="other" data-sid="${other.sid}">${other.v ? title(other) : btn('edit',esc(other.m.title)+' · Set chapter')}</div></div>
    ${reading(book,e,story,pick)}</div>
    <footer data-sid="${book.sid}">${btn('back','‹ Draw')}${btn('latest','Latest',story?'':'active')}${btn('story','Story',story?'active':'')}${btn('find',glass+'Find')}</footer>`
}

function draw() {
  dispose()
  close()
  main.className=reader?'reading':''
  main.innerHTML=reader ? opened() : home()
  for (const el of main.querySelectorAll('.instrument')) {
    const book=books.get(el.closest('[data-sid]').dataset.sid)
    const focus=reader && book.b.ranked.find(r=>r.e===reader.e)
    if (reader) el.inert=true
    const ui=mount(el,book.b,complete=>{
      const root=el.closest('.book')
      root.querySelector('.results').innerHTML=matches(book)
      root.querySelector('.under small').textContent=note(book)
      const earlyLabel=root.querySelector('.earlyNote')
      if (earlyLabel) earlyLabel.textContent=note(book)
      const footer=main.querySelector('footer')
      if (complete && footer.dataset.sid===book.sid) footer.firstElementChild.outerHTML=demoButton(book.b)
    },held && !reader && !book.b.mini,focus)
    active.set(book.sid,ui)
  }
  window.scrollTo(0,0)
  seek()
}

function openName(book,id,story=false) {
  const e=book.v.entities.get(id)
  if(!e) return
  held=false
  reader={book,e,story,pick:0}
  draw()
}

function search(book) {
  show(book,`<h2>Find</h2>
    <div class="switch">${[...books.values()].filter(o=>o.v).map(o=>
      `<button data-action="find" data-sid="${o.sid}" aria-pressed="${book===o}">${esc(o.m.title)}</button>`).join('')}</div>
    <input type="search" aria-label="Name or alias" placeholder="Name or alias" autocomplete="off"><div class="hits"></div>`)
  const field=dialog.querySelector('input')
  const norm=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
  const fill=()=>{
    const q=norm(field.value)
    dialog.querySelector('.hits').innerHTML=[...book.v.entities.values()].filter(e=>[e,...e.aliases].some(a=>norm(a.name).includes(q)))
      .map(e=>`<button data-id="${esc(e.id)}">${esc(e.name)}<small>${e.aliases.map(a=>esc(a.name)).join(', ')}</small></button>`).join('') || '<p>No match in your chapters.</p>'
  }
  field.oninput=fill
  fill()
  field.focus()
}

function counts(book) {
  const b=book.b
  show(book,`<h2>${b.mini?'Presence':'Your guess'}</h2>
    <p>Leave a run empty to skip it. Enter zero for no indexed chapters.</p>
    <div class="fields">${b.runs.map((r,i)=>`<label>${r.label}<input type="number" inputmode="numeric" min="0" max="${r.max}" value="${b.hand[i]??''}" aria-label="${r.label}"></label>`).join('')}</div>
    <div class="live"></div>${btn('close','Done','primary')}`)
  const inputs=[...dialog.querySelectorAll('input')]
  function refresh() {
    dialog.querySelector('.live').innerHTML=`${b.best.map(t=>nameButton(t)).join('')}${b.best.length===1? dates(b.best[0],true):''}`
  }
  refresh()
  for(const field of inputs) field.oninput=()=>{
    if (!inputs.every(x=>x.checkValidity())) return
    b.hand=inputs.map((x,i)=>{
      const n=x.value==='' ? null:x.valueAsNumber
      if (b.raw && n!==b.hand[i]) b.raw[i]=null
      return n
    })
    b.sample=false
    b.split=null
    active.get(book.sid).set()
    refresh()
  }
}

function listMatches(book) {
  const b=book.b
  const list=b.ranked.length ? b.ranked : b.rows
  show(book,`<h2>${b.ranked.length?'All matches':'Characters'}</h2>
    <p>Each error is squared and added. Blank runs are skipped. Zero means no chapter in the written index.</p>
    ${b.offer?btn('split','Split after '+b.offer.at,'split'):''}
    <div class="rankList">${list.map(row=>`<section><div>${nameButton(row)}
    ${row.cost==null?'':`<span>Error ${row.cost}</span>`}</div><details><summary>Indexed chapters</summary>${dates(row,true)}</details></section>`).join('')}</div>`)
}

function split(book) {
  const b=book.b, {i,at,counts}=b.offer
  const options=[...new Set(counts)].sort((a,c)=>a-c)
  show(book,`<h2>Split after ${at}</h2><p>How many of the ${b.hand[i]} were in chapters ${rangeText(b.runs[i].days.filter(d=>d<=at))}?</p>
    <div class="options">${options.map(n=>`<button data-count="${n}">${n}</button>`).join('')}</div>
    ${b.best.map((t,i)=>`<div class="splitRow">${nameButton(t)}<strong>${counts[i]}</strong></div>`).join('')}`)
}

document.addEventListener('click',ev=>{
  const el=ev.target.closest('button,a[data-id]')
  if (!el || el.type==='submit' && el.closest('form')) return
  ev.preventDefault()
  const sid=el.closest('[data-sid]')?.dataset.sid ?? reader?.book.sid ?? [...books.values()].find(x=>x.v)?.sid ?? chosen
  const book=books.get(sid), b=book.b
  if (el.dataset.id) return openName(book,el.dataset.id)
  if (el.dataset.day) {
    const n=Number(el.dataset.day),e=book.v.entities.get(el.dataset.person)
    const facts=[...e.facts,...e.mentions].filter(f=>f.chapter===n).sort((x,y)=>x.order-y.order)
    show(book,`<h2>${esc(book.name(e.id,n))}</h2>${facts.map(f=>entry(book,f,e)).join('')||'<p>Indexed in chapter '+n+'</p>'}${btn('close','Back')}`)
    return
  }
  if (el.dataset.count) {
    const {i,at}=b.offer
    b.split={i,at,count:Number(el.dataset.count)}
    if (reader) {reader=null;rank(b);draw();return}
    close()
    active.get(sid).set()
    return
  }
  switch (el.dataset.action) {
    case 'choose':
      chosen=sid
      main.querySelectorAll('.empty').forEach(x=>x.classList.toggle('chosen',x.dataset.sid===sid))
      document.getElementById(sid)?.focus()
      break
    case 'library':
      show(book,`<h2>Library</h2>${[...books.values()].map(o=>`<section data-sid="${o.sid}" class="shelf">
        ${o.v?title(o)+btn('go','Draw here'):btn('edit',esc(o.m.title)+' · '+fmt(o.m.last_chapter)+' chapters')}</section>`).join('')}`)
      break
    case 'edit': show(book,form(book));dialog.querySelector('input').select();break
    case 'go':
      chosen=sid
      reader=null
      draw()
      main.querySelector('.book[data-sid="'+sid+'"]').scrollIntoView()
      break
    case 'close': close();break
    case 'find': search(book);break
    case 'counts': counts(book);break
    case 'index': listMatches(book);break
    case 'split': split(book);break
    case 'unsplit': b.split=null;active.get(sid).set();break
    case 'tie': b.showingTie=true;record(b,b.tie);active.get(sid).set();break
    case 'replay': b.showingTie=false;example(b,book.early);active.get(sid).set();break
    case 'clear':
      b.hand.fill(null)
      b.raw=null
      b.sample=false
      b.split=null
      active.get(sid).set()
      break
    case 'date':
      reader.pick=Number(el.dataset.pick)
      document.querySelectorAll('.latest header button').forEach((t,i)=>t.setAttribute('aria-pressed',i===reader.pick))
      document.querySelectorAll('.latest .copy>div').forEach((t,i)=>t.classList.toggle('picked',i===reader.pick))
      if (reader.story && screen.matches) {
        reader.story=false
        draw()
      }
      const copy=document.querySelector('.latest .copy')
      copy.scrollTop+=copy.querySelector('.picked').getBoundingClientRect().top-copy.getBoundingClientRect().top
      break
    case 'start': document.querySelector('.story .copy').scrollTop=0;break
    case 'story': reader.story=true;draw();break
    case 'latest': reader.story=false;draw();break
    case 'back': reader=null;draw();break
  }
})
document.addEventListener('keydown',e=>{
  if(dialog.open || !books.size || e.target.matches('input')) return
  if (e.key==='Escape' && reader) { reader=null;draw() }
  if (e.key==='/') {e.preventDefault();main.querySelector('[data-action="find"]')?.click()}
})

function limits() {
  return new Map(['lotm','mini'].map(s=>[s,position.get(s)]))
}
async function setup(stops,stage,untouched=null) {
  const local=++session
  close()
  dispose()
  reader=null
  books.clear()
  main.replaceChildren()
  delete document.documentElement.dataset.cwReady
  const list=await Promise.all([...stops].map(async ([sid,n])=>{
    if (sid===untouched?.sid && n===untouched.n) return untouched
    const wiki=new Wiki('../../data')
    const m=await wiki.open(sid)
    if (stage==='4' || stage==='first' || stage==='3' && sid==='mini') n=null
    if (n===null || n<m.first_chapter) return {m,sid,n:null}
    if (stage==='3') n=Math.min(n,12)
    n=Math.min(n,m.last_chapter)
    const v=await wiki.at(n)
    const gaps=parts(Array.from({length:n-m.first_chapter+1},(_,i)=>i+m.first_chapter).filter(d=>!v.byChapter.has(d)))
    const b=bank(v,sid==='mini')
    const early=!b.mini && n<=12
    if (stage!==null) example(b,early)
    rank(b)
    b.tie=tieExample(b)
    return {sid,m,n,v,gaps,b,name:namesAt(v),early}
  }))
  if (session!==local) return
  for (const book of list) books.set(book.sid,book)
  const [big,small]=list
  if (big.b?.sample && big.b.runs.length===4 && small.b?.runs.length===2) {
    const v=big.b.hand
    record(small.b,[v.slice(0,2),v.slice(2)].map(half=>Number(half.some(x=>x>0))))
  }
  if (stage==='2' && big.b?.best.length) openName(big,big.b.best[0].e.id,true)
  else draw()
  await document.fonts.ready
  if (session!==local) return
  seek()
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if (session===local) document.documentElement.dataset.cwReady='1'
  }))
}

document.addEventListener('submit',e=>{
  e.preventDefault()
  const sid=e.target.dataset.sid
  const n=e.target.elements.chapter.valueAsNumber
  const stops=new Map([...books.values()].map(o=>[o.sid,o.n]))
  stops.set(sid,n)
  position.set(sid,n)
  chosen=sid
  held=false
  setup(stops,null,[...books.values()].find(o=>o.sid!==sid))
})
window.addEventListener('storage',e=>{
  if(!e.key || [...books.keys()].some(s=>e.key==='chapterwise:'+s+':pos')) setup(limits(),null)
})
screen.addEventListener('change',()=>{ if (reader) requestAnimationFrame(seek) })
setup(limits(),frame ?? 'live')
