import {svg,rule,line,point,group,treble,brace,ring} from './engrave.js'

const $=q=>document.querySelector(q)
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
const P=point
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const coords=el=>el.getBoundingClientRect()
const motion={duration:790,easing:'cubic-bezier(.22,.7,.22,1)',fill:'both'}
const lean=(p)=>p.notes.reduce((s,n)=>s+n.d,0)/p.notes.length
export function printSystem(part,phone,choose){
  const {bar}=part
  const band=$('.ensemble'),feature=$('.feature')
  const order=bar.parts.slice().sort((a,b)=>lean(b)-lean(a))
  const count=order.length
  const active=order.indexOf(part)
  const offset=phone?clamp(active-6,0,Math.max(0,count-13)):0
  const shown=phone?order.slice(offset,offset+13):order
  const seatSize=clamp(Math.min(153,innerHeight*.18)/shown.length,11,29)
  const tag=phone?'div':'button'
  if(count>11)band.dataset.many=''
  band.style.setProperty('--lines',shown.length)
  band.style.setProperty('--seat',seatSize+'px')
  band.innerHTML=`<div class="system" ${phone?`role="slider" tabindex="0" aria-label="Select voice" aria-valuemin="1" aria-valuemax="${count}" aria-valuenow="${active+1}" aria-valuetext="${esc(part.v.e.name)}"`:''}>
    ${shown.map(p=>`<${tag} class="seat ${p===part?'chosen':''}" ${phone?'':'aria-pressed="'+(p===part)+'"'}>
      <span class="name desk">${esc(p.v.e.name)}</span><span class="small"></span></${tag}>`).join('')}
    <div class="spine"></div>
  </div><i class="cursor"></i>`
  const system=$('.system'), seats=Array.from(system.querySelectorAll('.seat'))
  const items=seats.map((seat,i)=>{
    const width=seat.querySelector('.small').clientWidth
    const height=phone?seatSize:seat.clientHeight
    const chart=line(shown[i],width,height,{stack:phone})
    return {seat,small:seat.querySelector('.small'),width,height,chart,p:shown[i]}
  })
  const chosen=items.find(it=>it.p===part)
  function nearest(p,m,local) {
    const k=(local-m.x0)/m.step-.5
    return p.notes.reduce((a,b)=>Math.abs(k-a.k)<=Math.abs(k-b.k)?a:b)
  }
  for(const {seat,small,width,height,chart,p} of items){
    small.innerHTML=svg(width,height,chart.staff+'<g class="seatInk">'+chart.ink+'</g>')
    if(!phone)seat.onclick=e=>{
      const x=e.clientX-coords(small).left
      const n=nearest(p,chart,x)
      choose(p,x>=chart.x0&&Math.abs(x-chart.coords[n.k].x)<chart.step*.52?n:null)
      if(!e.detail)$('.seat.chosen').focus({preventScroll:true})
    }
  }
  if(!phone&&count>11)system.scrollTop=chosen.seat.offsetTop-system.clientHeight/2
  const spine=$('.spine')
  spine.style.top=items[0].height*.23+'px'
  spine.style.bottom=items.at(-1).height*.23+'px'
  spine.innerHTML=brace(spine.clientHeight)
  if(phone) {
    system.onpointerdown=e=>{
      if(e.button!==0)return
      system.setPointerCapture(e.pointerId)
      const pointTo=y=>{
        const i=clamp(Math.floor((y-coords(system).top)/seatSize),0,shown.length-1)
        for(let j=0;j<seats.length;j++)seats[j].classList.toggle('chosen',j===i)
        return shown[i]
      }
      pointTo(e.clientY)
      system.onpointermove=ev=>{if(system.hasPointerCapture(ev.pointerId))pointTo(ev.clientY)}
      system.onpointerup=ev=>choose(pointTo(ev.clientY))
      system.onpointercancel=()=>seats.forEach((s,i)=>s.classList.toggle('chosen',shown[i]===part))
    }
    system.onkeydown=e=>{
      if(!['ArrowUp','ArrowDown'].includes(e.key))return
      e.preventDefault()
      choose(order[active+(e.key==='ArrowUp'?-1:1)])
      $('.system').focus({preventScroll:true})
    }
  }
  const w=feature.clientWidth,h=feature.clientHeight
  const m=line(part,w,h,{big:true})
  const ghosts=part.notes.map(n=>{
    const p=m.coords[n.k]
    return `<g data-stamp="${n.k}" fill="none">${ring(p.x,p.y,m.scale*(n.full?1.04:.76))}
        <ellipse cx="${p.x}" cy="${p.y}" rx="${m.scale*.52}" ry="${m.scale*.36}"/></g>`
  }).join('')
  feature.innerHTML=svg(w,h,`<g class="rules">${m.staff}</g><g class="ink">${m.ink}</g>
    <g class="trace">${ghosts}</g><g class="pencil selected"></g>`)+
    '<i class="cursor"></i><div class="concert">All '+count+' voices</div>'
  feature.highlight=n=>{
    const q=m.coords[n.k],r=m.scale*(n.full?1.25:1)
    feature.querySelector('.pencil').innerHTML=ring(q.x,q.y,r)
    const x=phone?w*.5:w*.47, y=h-(phone?12:6)
    const leader=rule('M'+P(q.x,q.y+r*.83)+' C'+P(q.x,y+5)+' '+P(x,y-12)+' '+P(x,y+6),1.35)+
      rule('M'+P(x-4,y+2)+'l4 6 4 -6',1.4)
    feature.querySelector('.pencil').insertAdjacentHTML('beforeend',leader)
    system.querySelector('.dupline')?.remove()
    const hits=items.filter(t=>t.chart.coords[n.k]).map(t=>{
      const z=t.chart.coords[n.k],r=coords(t.small),s=coords(system)
      return {x:r.left-s.left+z.x,y:r.top-s.top+system.scrollTop+z.y}
    })
    if(hits.length>1) {
      const pins=hits.map(t=>ring(t.x,t.y,phone?3.9:7)).join('')
      const thread=rule('M'+hits.map(t=>P(t.x,t.y)).join('L'),phone?.9:1.2)
      system.insertAdjacentHTML('beforeend',svg(system.clientWidth,system.scrollHeight,thread+pins,'dupline'))
    }
    connect()
  }
  feature.onpointerdown=e=>{
    if(e.button!==0)return
    feature.setPointerCapture(e.pointerId)
    choose(part,nearest(part,m,e.clientX-coords(feature).left))
  }
  feature.onpointermove=e=>{
    if(feature.hasPointerCapture(e.pointerId))choose(part,nearest(part,m,e.clientX-coords(feature).left))
  }
  feature.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    const i=Number(feature.getAttribute('aria-valuenow'))-1
    const to=e.key==='Home'?0:e.key==='End'?part.notes.length-1:i+(e.key==='ArrowLeft'?-1:1)
    if(part.notes[to])choose(part,part.notes[to])
  }
  const crossing=$('.catwalk')
  function connect(){
    const frame=coords(crossing),left=coords(chosen.small),right=coords(feature),edge=coords($('.plate'))
    const a=left.right-frame.left,b=left.top-frame.top+left.height/2
    const X=right.left-frame.left,Y=right.top-frame.top+m.mid(0)
    const source=chosen.chart.scale,target=m.scale
    const color=phone?'y2="100%" x2="0%"':''
    const border=phone?edge.bottom-frame.top:edge.right-frame.left
    // The crossing can measure 0 wide while the sheet is still being laid out (seen on CI's slower machine);
    // a stop offset of border/0 is Infinity, which the SVG parser rejects. Clamp it into 0..1.
    const span=phone?frame.height:frame.width
    const cut=span>0?Math.min(1,Math.max(0,border/span)):0
    const defs=`<defs><linearGradient id="split" gradientUnits="userSpaceOnUse" x1="0" y1="0" ${color}>
     <stop offset="${cut}" stop-color="var(--gold)"/>
     <stop offset="${cut}" stop-color="var(--blue)"/></linearGradient></defs>`
    let out=''
    for(let j=-2;j<=2;j++) {
      const sy=b+j*source,ey=Y+j*target
      const d=phone
       ? 'M'+P(a,sy)+' C'+P(a+25-j*5,sy)+' '+P(a+25-j*5,border-13-j*3)+' '+P(a-18,border-13-j*3)
          +' C'+P(a-93,border-13-j*3)+' '+P(10-j*3.5,border-31-j*3)+' '+P(10-j*3.5,border+22)
          +' S'+P(10-j*3.5,ey+1)+' '+P(X+.5,ey)
       : 'M'+P(a,sy)+' C'+P(a+68+j*9,sy)+' '+P(X-79+j*11,ey+12)+' '+P(X+.5,ey)
      out+=`<path class="joinLine" d="${d}" fill="none" stroke-width="${phone?1:1.25}" stroke="url(#split)"/>`
    }
    const track=coords(system)
    crossing.innerHTML=svg(frame.width,frame.height,defs+`<g class="bridge">${out}</g>`)
    crossing.style.visibility=(left.bottom<track.top||left.top>track.bottom)?'hidden':''
    const deltaX=a-X-left.width, deltaY=b-right.top+frame.top-h*.5
    const home=`translate(${deltaX}px,${deltaY}px) scale(${left.width/w},${source/target})`
    feature.pose=home
  }
  connect()
  if(!phone&&count>11)system.onscroll=connect
  const large=feature.querySelector('.cursor'),small=band.querySelector('.cursor')
  const side=coords(chosen.small).left-coords(band).left
  for(const obj of [large,small])obj.setAttribute('aria-hidden','true')
  feature.tick=(company,t)=>{
    const main=company?small:large
    const chart=company?chosen.chart:m
    main.style.transform='translateX('+((company?side:0)+chart.x0+chart.step*clamp(t+.5,0,bar.n))+'px)'
  }
  let flight
  feature.returnPart=()=>{
    const cp=feature.querySelector('svg').cloneNode(true)
    cp.classList.add('moving')
    cp.querySelector('.trace').remove()
    cp.querySelector('.pencil').remove()
    cp.querySelectorAll('g').forEach(g=>g.style.opacity=1)
    feature.append(cp)
    flight=cp.animate(flightPath(feature),{...motion,direction:'reverse',duration:410})
    flight.onfinish=()=>cp.remove()
  }
  feature.settle=()=>{
    flight?.cancel()
    feature.querySelector('.moving')?.remove()
  }
}
function flightPath(f){
  // Roll a line of ink sideways as it crosses the margin, leaving the running
  // title readable even where the phone folds the stave back on itself.
  return [{transform:f.pose,color:'var(--gold)',opacity:1},
    {transform:f.pose,opacity:0,offset:.16},
    {transform:'translate(0,-12px) scale(.98,.15)',opacity:0,offset:.28},
    {transform:'translate(0,-8px) scale(1,.37)',color:'var(--blue)',opacity:.88,offset:.45},
    {transform:'none',opacity:1}]
}
export function unroll(former=null){
  const f=$('.feature')
  if(former){
    // Leave the previous printing under the new one until the fold reaches it.
    former.getAnimations({subtree:true}).forEach(a=>a.cancel())
    former.querySelector('.pencil').remove()
    former.querySelectorAll('[data-note]').forEach(el=>el.removeAttribute('data-note'))
    former.setAttribute('width',f.clientWidth)
    former.setAttribute('height',f.clientHeight)
    former.style.pointerEvents='none'
    f.append(former)
    former.animate([{transform:'none',opacity:.9},{transform:'scale(1,.1)',opacity:0}],
      {duration:225,easing:'ease-in',fill:'both'}).onfinish=()=>former.remove()
  }
  f.querySelector('svg').animate(flightPath(f),{...motion,duration:740})
  for(const p of document.querySelectorAll('.joinLine')) {
    const len=p.getTotalLength()
    p.animate([{strokeDasharray:len+'px',strokeDashoffset:len},{strokeDasharray:len+'px',strokeDashoffset:0}],motion)
  }
  f.querySelector('.pencil').animate([{opacity:0},{opacity:1}],{delay:420,duration:280,fill:'backwards'})
}
export function scoreMotion(part){
  for(const el of document.querySelectorAll('.seatInk,.feature .ink')){
    el.animate([{clipPath:'inset(-50% 100% -50% -8%)'},{clipPath:'inset(-50% -8% -50% -8%)'}],
      {duration:810,easing:'linear',fill:'backwards'})
  }
  $('.dupline')?.animate([{opacity:0},{opacity:1}],{...motion,duration:240,delay:730})
  for(const el of document.querySelectorAll('.attack')){
    const delay=+el.dataset.note*710/part.bar.n
    el.animate([{opacity:0,transform:'scale(1.8)'},{opacity:1,transform:'none'}],{...motion,duration:240,delay})
  }
  $('.feature .pencil').animate([{opacity:0},{opacity:1}],{...motion,duration:250,delay:730})
}
export function frontispiece(el,phone){
  const w=el.clientWidth,h=phone?245:300
  let out=''
  for(let j=-2;j<=2;j++) for(let i=-1;i<=1;i++){
    const y=h*.5+j*(phone?8:12)+i*(phone?67:88)
    const b=phone?71:146
    out+=rule('M'+P(-w*.18,y)+' C'+P(w*.08,y-b)+' '+P(w*.14,y+b)+' '+P(w*.5,y)+' S'+P(w*.82,y-b/2)+' '+P(w*1.2,y+b*.15),i===0?1.65:1,`opacity="${i===0?1:.45}"`)
  }
  const size=phone?25:30
  out+=group(w*.5-size*1.5,h*.5,size,treble,'style="color:var(--gold)"')
  el.innerHTML=svg(w,h,out)
}
