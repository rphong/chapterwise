import {scale,read,rank} from './model.js'
import {skin} from './skin.js'

const clamp = (x,min,max) => Math.min(max,Math.max(min,x))
const tau = Math.PI*2
function enamel(ctx,x,y,w,h,r,colors,side=false) {
  ctx.beginPath()
  ctx.roundRect(x,y,w,h,r)
  if (typeof colors === 'string') ctx.fillStyle=colors
  else {
    const g=ctx.createLinearGradient(x,y,side ? x+w:x,side ? y:y+h)
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c))
    ctx.fillStyle=g
  }
  ctx.fill()
}

function panel(ctx,{w,h,s,top,travel,depth},runs) {
  ctx.clearRect(0,0,w,h)
  const rail=h-top
  runs.forEach(({max},i)=>{
    ctx.save()
    ctx.translate((i+.5)*s,0)
    const slot=Math.min(s*.27,44)
    const groove=(extra,fill)=>enamel(ctx,-slot*.5-extra,top*.44-extra,slot+2*extra,rail+extra*2,slot/2+extra,fill)
    groove(4,['#14216f','#506ddd','#93aaff'])
    groove(2,['#080e3e','#16227e'])
    groove(0,['#040c3c','#253c99','#2038a2','#101961'],true)
    enamel(ctx,-slot*.095,top*.72,slot*.19,travel+depth*.83,5,['#081042','#1f3380','#071246'],true)
    for(let n=0;n<=max;n++) {
      const y=top+travel*(1-scale(n,max))
      const major=n<3 || n%5===0 || n===max
      if(!major && scale(n+1,max)*travel-scale(n,max)*travel<2.6) continue
      for(const sign of [-1,1]) {
        const len=major ? Math.min(s*.115,18) : Math.min(s*.055,9)
        const x=(slot*.5+s*.075)*sign
        ctx.fillStyle=major?'#b3cdff':'#738eed'
        ctx.fillRect(x,y,sign*len,major?1.6:1)
      }
    }
    ctx.restore()
  })
}

function shaft(c,x,y,{s,h,depth}) {
  const width=Math.min(s*.425,84)
  c.save()
  c.translate(x,y+depth*.62)
  c.shadowColor='#020839a0'
  c.shadowOffsetX=4
  c.shadowOffsetY=3
  c.shadowBlur=7
  enamel(c,-width*.5,0,width,h,4,['#7c3909','#ffbe1c','#fff190','#ffb304','#bc5505','#ffd868','#c76603'],true)
  c.shadowColor='transparent'
  const step=clamp(depth*.10,5,10)
  for(let dy=step;dy<h-y-depth*.74;dy+=step){
    enamel(c,-width*.54,dy,width*1.08,step*.97,step*.45,['#6d2409','#d87704','#ffdd42','#ffac05','#a74002','#ed9711','#6e240a'],true)
    enamel(c,-width*.47,dy,width*.96,step*.74,2,['#fff7ae83','#ffb80010','#60180094'])
  }
  c.restore()
}

function key(c,x,y,{s,depth:d}) {
  const width=Math.min(s*.756,d*1.75)
  c.save()
  c.translate(x-width/2,y)
  const face=(dy,h,pad,fill,side=false)=>enamel(c,pad,dy,width-pad*2,h,Math.min(h*.48,d*.30),fill,side)
  c.shadowColor='#0308379c'
  c.shadowBlur=d*.14
  c.shadowOffsetX=d*.06
  c.shadowOffsetY=d*.12
  face(.105*d,.89*d,0,'#693018')
  c.shadowColor='transparent'
  face(.084*d,.9*d,0,['#c36c04','#ffac02','#ffdc40','#ffa30a','#c66600','#904007','#ee9807'],true)
  face(.072*d,.86*d,.4,['#f8a400','#ffdd41','#fff290','#f2a400','#e06800','#af4103'],true)
  face(.05*d,.82*d,0,'#a54b05')
  face(0,d*.85,0,['#ffffec','#fff381','#ffca04','#ffed43','#de7e00'])
  face(d*.035,d*.765,d*.04,['#ffdb28','#fff581','#ffe335','#ffcb0f'])
  face(d*.052,d*.61,d*.068,['#fffde7b0','#fff77c48','#ffdb2405'])
  enamel(c,width*.235,d*.742,width*.53,d*.024,d*.012,'#fffabd90')
  c.restore()
}

// Two pen passes give the stroke its dark underside and its unbroken highlight.
// The control points are the raw thumb heights, independent of the springs.
function trace(c,g,levels,stroke=true) {
  const {s,top,travel,depth,cut,r}=g
  const width=stroke ? r*.44 : depth*.62
  c.save()
  if(cut>0) {
    c.beginPath()
    c.rect(0,0,cut-6,g.h)
    c.rect(cut+6,0,g.w-cut-6,g.h)
    c.clip()
  }
  c.lineCap='round'
  c.lineJoin='round'
  for(const [dy,thick,col] of stroke ? [[3,1.3,'#4313595e'],[1.4,1.08,'#c60d55'],[0,1,'#ff669f'],[-1.6,.34,'#ffb4cc']] :
    [[5,1.3,'#d26c03'],[0,1,'#ffca03'],[-5,.42,'#fff48d']]){
    c.beginPath()
    let prev = null
    levels.forEach((u,i)=>{
      if(u===null){prev=null;return}
      const x=s*(i+.5), y=top+(1-u)*travel+dy
      if(prev!==null) {
        const py=top+(1-prev)*travel+dy
        c.bezierCurveTo(x-s*.53,py+2,x-s*.46,y-3,x,y)
      } else {
        c.moveTo(x-.38*s,y+Math.min(s*.1,10))
        c.quadraticCurveTo(x-.18*s,y-1,x,y)
      }
      if(levels[i+1]==null) c.quadraticCurveTo(x+s*.19,y+1,x+s*.38,y-7)
      prev=u
    })
    c.lineWidth=width*thick
    c.strokeStyle=col
    c.stroke()
  }
  c.restore()
}

function knob(c,x,y,r,held) {
  c.save()
  c.translate(x,y)
  const circle=(a,b,rad,color)=>{
    c.fillStyle=color
    c.beginPath()
    c.arc(a,b,rad,0,tau)
    c.fill()
  }
  if(held){
    c.strokeStyle='#ffa3c5'
    c.lineWidth=2.2
    for(let i=-1;i<=1;i++) {
      const a=-.93+i*.55
      c.beginPath()
      c.moveTo(Math.cos(a)*r*1.34,Math.sin(a)*r*1.34)
      c.lineTo(Math.cos(a)*r*1.69,Math.sin(a)*r*1.69)
      c.stroke()
    }
  }
  circle(0,3,r+1,'#67195382')
  circle(0,1,r+1,'#b50b55')
  circle(0,-.4,r+.7,'#ffdbed')
  const gloss=c.createRadialGradient(-r*.3,-r*.52,r*.12,0,0,r*1.12)
  gloss.addColorStop(0,'#ffcee5')
  gloss.addColorStop(.5,'#ff91bf')
  gloss.addColorStop(1,'#ff4784')
  circle(0,0,r-1,gloss)
  c.restore()
}

export function mount(box,b,change,held=false,focus=null) {
  const [back,film,front] = box.querySelectorAll('canvas')
  const c=front.getContext('2d'), base=back.getContext('2d')
  const count=b.runs.length, reduce=matchMedia('(prefers-reduced-motion: reduce)')
  let g, motion=0, drag, dead=false, gpu, current
  const labels=[...box.querySelectorAll('.values')]
  const springs=b.runs.map(()=>({v:0,p:0,goal:0}))
  function solve() {
    current=focus || b.best[0]
    springs.forEach((q,i)=>{
      q.goal=current ? scale(current.counts[i],b.runs[i].max) : 0
    })
  }
  function step() {
    for(const q of springs) {
      q.v+=(445*(q.goal-q.p)-28*q.v)/120
      q.p+=q.v/120
    }
  }
  function stop() {
    for(const q of springs){q.p=q.goal;q.v=0}
  }
  function paint(){
    if(dead || !g) return
    const {w,h,s,top,travel,r,depth,cut}=g
    const raw=b.hand.map((n,i)=>n===null ? null : b.raw?.[i] ?? scale(n,b.runs[i].max))
    const ys=springs.map(q=>top+(1-clamp(q.p,-.025,1.025))*travel)
    c.clearRect(0,0,w,h)
    if(current){
      ys.forEach((y,i)=>shaft(c,s*(i+.5),y,g))
      if(gpu) gpu.paint(g,ys)
      else trace(c,{...g,top:top+depth*.49},springs.map(q=>q.p),false)
      ys.forEach((y,i)=>key(c,s*(i+.5),y,g))
    } else {
      if(gpu) gpu.paint(g,[])
      ys.forEach((y,i)=>key(c,s*(i+.5),y,g))
    }
    trace(c,g,raw)
    labels.forEach((pair,i)=>{
      const [pink,gold]=pair.children
      const x=s*(i+.5)
      gold.textContent=current ? current.counts[i] : ''
      const marker=raw[i]===null ? -Infinity : top+travel*(1-raw[i])
      const gap=marker-ys[i]
      // Leave the drawn point alone. Move the printed count across its own
      // key when a large miss would put the thumb directly over the ink.
      const hit=gap>depth*.18 && gap<depth*.9
      const lane=Math.min(s*.756,depth*1.75)
      gold.style.left=hit ? 'calc(50% - '+lane*.32+'px)' : '50%'
      gold.style.fontSize=hit ? Math.max(14,lane*.21)+'px' : ''
      gold.style.top=ys[i]+depth*.57+'px'
      pink.hidden=raw[i]===null
      if (!pink.hidden) {
        const y=top+travel*(1-raw[i])
        knob(c,x,y,r,(held && i===count-1)||drag?.i===i)
        pink.textContent=b.hand[i]
        pink.style.top=y+'px'
      }
    })
    if(cut>0 && raw.at(-1)!==null){
      const y=top+travel*(1-raw.at(-1))
      c.save()
      c.translate(cut,y)
      c.strokeStyle='#fff1fc'
      c.lineWidth=2.4
      for(const dx of [-3,3]){
        c.beginPath()
        c.moveTo(dx+3,-10)
        c.lineTo(dx-3,10)
        c.stroke()
      }
      c.restore()
    }
  }
  function resize(){
    const w=box.clientWidth, h=box.clientHeight
    if(!w||!h) return
    const ratio=Math.min(devicePixelRatio,2,4096/w,4096/h)
    for(const layer of [back,film,front]){
      layer.width=Math.round(w*ratio)
      layer.height=Math.round(h*ratio)
    }
    for (const ctx of [base,c]) ctx.setTransform(front.width/w,0,0,front.height/h,0,0)
    const s=w/count, depth=Math.min(107,h*.39,s*.76), r=clamp(depth*.228,10,25)
    const top=r*1.56+4,travel=h-top-depth*1.14
    const cut=b.runs.at(-1).pieces.length>1 ? w-s*.835 : -10
    g={w,h,s,top,travel,r,depth,cut}
    box.style.setProperty('--hand',Math.max(16,r*1.18)+'px')
    box.style.setProperty('--index',Math.max(18,depth*.425)+'px')
    panel(base,g,b.runs)
    paint()
  }
  function tick(){
    motion=0
    step();step()
    if(springs.some(q=>Math.abs(q.goal-q.p)+Math.abs(q.v)>.002)) motion=requestAnimationFrame(tick)
    else stop()
    paint()
  }
  function update(complete){
    rank(b)
    solve()
    if(reduce.matches) stop()
    else if(!motion) motion=requestAnimationFrame(tick)
    paint()
    change(complete)
  }
  function move(e){
    if(!g || drag?.id!==e.pointerId) return
    const rect=box.getBoundingClientRect()
    const x=e.clientX-rect.left
    const i=clamp(Math.floor(x/g.s),0,count-1)
    const v=clamp(1-(e.clientY-rect.top-g.top)/g.travel,0,1)
    if(!b.raw) b.raw=b.hand.map((n,j)=>n===null ? null : scale(n,b.runs[j].max))
    const assign=(i,r)=>{
      b.raw[i]=r
      b.hand[i]=read(r,b.runs[i].max)
    }
    if(drag.i!=null && drag.i!==i){
      const delta=i-drag.i
      for(let t=1;t<Math.abs(delta);t++) assign(drag.i+t*Math.sign(delta),drag.v+(v-drag.v)*t/Math.abs(delta))
    }
    assign(i,v)
    drag.i=i
    drag.v=v
    update(false)
  }
  box.onpointerdown=e=>{
    if(!e.isPrimary || e.button!==0) return
    box.setPointerCapture(e.pointerId)
    held=false
    b.sample=false
    b.split=null
    drag={id:e.pointerId}
    move(e)
  }
  box.onpointermove=move
  box.onpointerup=box.onpointercancel=e=>{
    if(drag?.id!==e.pointerId) return
    drag=null
    update(true)
  }
  solve()
  // Replay a held contact just before the first overshoot, or the full release.
  for(let t=0;t<(held ? 17:100);t++) step()
  if(!held||reduce.matches) stop()
  resize()
  gpu=skin(film,()=>{gpu=null;paint()})
  paint()
  const observer=new ResizeObserver(resize)
  observer.observe(box)
  return {
    set:()=>{held=false;update(true)},
    dispose(){
      dead=true
      observer.disconnect()
      cancelAnimationFrame(motion)
      gpu?.dispose()
      for(const layer of [back,film,front])layer.width=layer.height=1
    }
  }
}
