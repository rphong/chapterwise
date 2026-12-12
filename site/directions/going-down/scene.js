import {esc,button,ref,copy,stops,change,preview,since} from './lift.js'
import {cast} from './type.js'
import {shaft} from './shaft.js'

const title=s=>esc(s.name)
const id=s=>s.f.id
export const canRelease=s=>s.then.name!==s.subject.name
export function grip(b,s) {
  const next=change(b,'release',id(s))
  const nextStop=stops(next).floor
  const arrow=nextStop===stops(b.load).floor?'':s.original?'↑ ':'↓ '
  return button('release',`<span>${s.original?'Put name back':'Leave name at '+s.date}</span>
    <strong>${arrow}${preview(b,next)}</strong><i>${arrow}${arrow?'to '+nextStop:preview(b,next)}</i>`,'grip',id(s))
}
function key(b,s){
  return button('detail',ref(s.f),'tag'+(s.f.chapter===stops(b.load).floor?' binding':''),id(s))
}
function auxiliary(b,s) {
  const name=button('read',title(s),s.date===stops(b.load).floor?'binding':'',s.subject.id)
  return `<div class="cargo" data-part="${id(s)}">${key(b,s)}<div><b>${name}</b>
    <p>${copy(b,s.f)}</p></div></div>`
}
function columns(b) {
  const {floor}=stops(b.load)
  return `<div class="columns">${b.load.map(s=>`<div>
    <h3>${button('read',title(s)+' · '+s.date,s.date===floor?'binding':'',s.subject.id)}</h3>
    ${key(b,s)}<p>${copy(b,s.f)}</p>
    ${canRelease(s)?grip(b,s):''}</div>`).join('')}</div>`
}
function sign(s,hot) {
  return `<div class="letters">${button('read',esc(hot?s.subject.name:s.name),'word',s.subject.id)}
    <canvas aria-hidden="true"></canvas></div>`
}
const mobile=matchMedia('(max-width: 800px)')
export function scene(b,flat) {
  const s=b.focus
  if(!s)return '<div class="room vacant">Load a fact to begin</div>'
  const {floor}=stops(b.load)
  const red=canRelease(s)
  const extra=b.load.find(p=>p!==s && p.f.chapter===floor && red && p.f.chapter>s.f.chapter)
  const rest=b.load.filter(p=>p!==s && p!==extra)
  const docked=s.original && red
  const lowered=docked && floor<since(s.subject)
  const compact=b.sid==='mini'
  const edgeClass=extra?'tied':lowered?'below':'above'
  const stamp=`${b.custom?'Your load':'Example load'} · target ${b.target} · simulated weight`
  if(flat)return `<div class="static">${columns(b)}<div class="plate">${stamp} · Earliest ${floor}</div></div>`
  const contact=(n)=>n===floor?' binding':''
  const nameplate=`<div class="beam ${red?'hot':''} ${docked?'away':''} ${!docked?contact(s.date):''}">
    ${sign(s,red)}${red?grip(b,s):button('detail','Held at '+floor,'held',id(s))}</div>`
  return `<div class="room ${edgeClass} ${compact?'small':''} ${docked?'released':''} ${red?'red':''}">
    <canvas aria-hidden="true" class="shaft"></canvas>
    <div class="wall high"></div><div class="wall low"></div>
    <div class="target">Trying <b>${b.target}</b></div>
    <div class="freight">${rest.map(p=>auxiliary(b,p)).join('')}</div>
    ${nameplate}
    ${docked?`<div class="old">${button('read',title(s),'',s.subject.id)}</div>`:''}
    <div class="ticket primary">${key(b,s)}<p>${copy(b,s.f)}</p></div>
    ${extra?`<div class="ticket foot">${key(b,extra)}<p>${copy(b,extra.f)}</p></div>`:''}
    <div class="plate">${stamp}</div>
    </div>`
}
export function install(b,box,fail) {
  const room=box.querySelector('.room')
  if(!room || !b.focus)return
  const s=b.focus,red=canRelease(s),top=since(s.subject)
  const {floor}=stops(b.load)
  // The low landing is the earliest foot after the later heading and
  // the extra catch are both removed. A tie must not paint a second upper floor.
  const reduced=b.load.filter(p=>p===s || p.f.chapter!==floor)
  const bottom=red?stops(reduced.map(p=>p===s?{...p,date:p.then.from}:p)).floor:Math.min(b.target,floor)
  const upper=red?Math.max(top,floor):floor
  const tied=room.classList.contains('tied')
  const small=room.classList.contains('small')
  const short=box.classList.contains('condensed')
  const phone=mobile.matches
  const h=room.clientHeight
  if(!h)return
  const compact=short
  const draw=shaft(room.querySelector('.shaft'))
  const beam=room.querySelector('.beam'),die=beam.querySelector('canvas')
  const column=room.querySelector('.high'),pit=room.querySelector('.low')
  const label=(n)=>`<b style="font-size:${Math.min(1,2.05/String(n).length)}em">${n}</b>`
  column.innerHTML='<span>Chapter</span>'+label(upper)
  if(bottom!==upper && bottom!==b.target)pit.innerHTML=label(bottom)
  const wall=room.querySelector('.target')
  const set=(k,v)=>room.style.setProperty('--'+k,v)
  const fold=room.classList.contains('released')
  function place(){
    const value=b.motor.y
    const down=red && top>s.f.chapter && !tied?Math.max(0,Math.min(1,(top-value)/(top-s.f.chapter))):0
    const high=h*(compact?.88:tied?.53:small?.46:(phone?.385:.37)-down*(phone?.145:.169))
    const low=h*((tied?.914:.90)-down*(phone?.325:.359))
    const actual=red?Math.max(0,Math.min(1,(top-value)/Math.max(1,top-s.f.chapter))):0
    const offset=b.departure!=null && b.departure!==floor && !red
      ? h*.18*(floor-value)/Math.abs(b.departure-floor):0
    const seat=tied?high:high+actual*(low-high)+offset
    const mark=compact?null:(b.target===upper?high+h*.066:
      b.target>upper?h*.10:b.target<bottom?h*.85:b.target===bottom?h*.76:
      high+(low-high)*((upper-b.target)/(upper-bottom)) + h*(tied?.056:.041-down*.032))
    const on=Math.abs(value-floor)<.0001
    const pos=(el,y)=>el.style.top=y+'px'
    pos(column,high);pos(pit,low)
    column.classList.toggle('lit',on && upper===floor)
    pit.classList.toggle('lit',on && bottom===floor && bottom!==upper)
    if(mark!==null)pos(wall,mark)
    else wall.hidden=true
    set('seat',seat+'px')
    set('bar',(tied && fold?high-h*.267:fold?high:seat)+'px')
    set('tilt',b.motor.angle+'deg')
    set('pitch',((1-2*down)*10)+'deg')
    set('down',down)
    room.classList.toggle('touch',on)
    draw({high,low:compact || bottom===upper?null:low,seat,down,mark,bottom,compact,hot:red,rests:on,tied})
  }
  place()
  for(const p of room.querySelectorAll('.cargo p,.ticket p')){
    if(p.scrollHeight>p.clientHeight+2 && p.clientHeight>0) {
      p.classList.add('long')
      p.onscroll=()=>p.style.setProperty('--scroll',100*p.scrollTop/(p.scrollHeight-p.clientHeight)+'%')
      p.tabIndex=0
      p.setAttribute('aria-label','Scroll for the rest of this fact')
    }
  }
  const dispose=die && die.clientWidth && !compact?cast(die,red?s.subject.name:s.name,red,fail):null
  return {place,dispose}
}
