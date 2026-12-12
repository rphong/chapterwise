import { rangeText, renderRefs, synopsisFor, weight } from '../../core/gate.js'

export const esc = s => String(s).replace(/[&<>"]/g, c=>({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'})[c])
export const ref = f => f.chapter + '/' + (f.order+1)
export const since = e => e.nameSince ?? e.intro
export const button = (action,label,cl='',id='') =>
  `<button type="button" data-do="${action}" data-id="${esc(id)}" class="${cl}">${label}</button>`

// Replay only the heading rule of the gate, including its spelling equivalence.
// Each lookup is bounded by the filing date, even when rendering a long Story.
function headings(view) {
  const lines = new Map()
  const key = s => s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
  for(const ch of view.chapters) {
    for (const e of ch.entities) lines.set(e.id,[{id:e.id,name:e.name,from:ch.chapter}])
    for (const f of ch.facts) {
      const line=lines.get(f.about)
      if(line && f.slot==='name' && f.alias && key(line.at(-1).name)!==key(f.alias))
        line.push({id:f.about,name:f.alias,from:ch.chapter})
    }
  }
  return (id,n)=>lines.get(id)?.findLast(item=>item.from<=n)
}
export function copy(b,f,links=false) {
  const entities={get:id=>b.nameAt(id,f.to ?? f.chapter)}
  return renderRefs(f.text,{entities},(e,label)=>links
    ? `<a href="#read" data-do="read" data-id="${esc(e.id)}">${esc(label)}</a>`
    : esc(label), esc)
}
export function story(e) {
  const {pieces,uncovered}=synopsisFor(e)
  const end=x=>x.to ?? x.chapter
  return pieces.concat(uncovered).sort((a,b)=>end(b)-end(a) || (b.order ?? -1)-(a.order ?? -1))
}
export function latest(e) {
  return (e.facts.length?e.facts:e.mentions).slice(-2).reverse()
}

export function slip(b,f,original=false) {
  const subject=b.view.entities.get(f.about), then=b.nameAt(f.about,f.chapter)
  return {f,subject,then,original,name:original?then.name:subject.name,date:original?then.from:since(subject)}
}
export function stops(load) {
  const feet=load.flatMap(s=>[
    {s,at:s.f.chapter,part:'fact'},
    {s,at:s.date,part:'name'}
  ])
  const floor=feet.length?Math.max(...feet.map(t=>t.at)):null
  return {floor,contacts:feet.filter(t=>t.at===floor)}
}
export function change(b,op,id,f) {
  const load=b.load.flatMap(s=>{
    if(s.f.id!==id) return [s]
    if(op==='remove') return []
    if(op==='swap') return [slip(b,f)]
    if(op==='release') return [slip(b,s.f,!s.original)]
    throw Error('Unknown action')
  })
  if(op==='add') load.push(slip(b,f))
  return load
}
export function preview(b,next) {
  const {floor}=stops(next)
  return floor==null?'empty':(floor===stops(b.load).floor?'still ':'would reach ')+floor
}
export function choose(b,load) {
  b.load=load
  const {floor}=stops(load)
  b.focus=load.find(s=>s.then.name!==s.subject.name && since(s.subject)>=floor)
    ?? load.find(s=>Math.max(s.f.chapter,s.date)===floor)
}
export function makeBook(m,n,view) {
  const b={m,sid:m.id,n,view}
  if(!view) return b
  const missing=[]
  for(let i=m.first_chapter;i<=n;i++) if(!view.byChapter.has(i)) missing.push(i)
  b.gap=rangeText(missing)
  b.nameAt=headings(view)
  b.index=[...view.entities.values()].sort((a,c)=>weight(c)-weight(a))
  const facts=[...view.facts.values()].filter(f=>view.entities.has(f.about))
  // Recorded selections use record IDs, never display data.
  const picks=m.id==='lotm'?['c0001-03','c0010-09']:['c0001-03','c0002-03']
  let pair=picks.map(id=>view.facts.get(id)).filter(Boolean)
  if(pair.length<2) pair=[...new Set(pair.concat(facts.slice(-2)))].slice(0,2)
  choose(b,pair.map(f=>slip(b,f)))
  b.example=pair
  if(m.id==='lotm') {
    b.extra=view.facts.get('c0012-01')
    b.swap=view.facts.get('c0012-12')
  }
  const base=b.extra?.chapter ?? stops(b.load).floor ?? n
  b.target=Math.max(m.first_chapter,base-1)
  return b
}

// Up is positive in chapter space. A single rigid contact manifold clips all
// downward travel. A pickup hoists the car before its new dogs seat.
export function spring(load) {
  let floor=stops(load).floor, y=floor, speed=0, angle=0, spin=0, lean=0, time=0
  function aim(next) {
    const state=stops(next)
    if(state.floor===null) return
    floor=state.floor
    const torque=state.contacts.reduce((sum,c)=>sum+(c.part==='name'?-1:1),0)
    lean=torque/state.contacts.length*1.15
    if(y<floor) speed=0
  }
  aim(load)
  angle=lean
  function tick() {
    const dt=1/120
    if(y!==floor) {
      const up=y<floor
      speed+=((floor-y)*(up?98:39)-speed*(up?14:7)-(up?0:1.6))*dt
      y+=speed*dt
      if((!up && y<=floor)||(up && y>=floor)) {
        spin+=Math.max(-11,Math.min(11,speed*3))
        y=floor
        speed=0
      }
    }
    spin+=((lean-angle)*180-spin*14)*dt
    angle+=spin*dt
    time++
  }
  return {aim,tick,get y(){return y},get angle(){return angle},get ticks(){return time},
    get resting(){return floor===y && Math.abs(angle-lean)<.002 && Math.abs(spin)<.02},
    seekContact(){
      for(let i=0;i<600;i++){tick();if(y===floor)return}
      throw Error('No landing')
    }}
}
