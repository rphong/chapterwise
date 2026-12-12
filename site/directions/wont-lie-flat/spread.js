import { Metal, Staple } from './metal.js'
import { paper } from './paper.js'
import { addr, ends, crosses } from './binding.js'

const mix=(a,b,t)=>a+(b-a)*t
const arc=t=>Math.pow(Math.max(0,Math.sin(Math.PI*t)),.36)

export class Spread {
  constructor(el,fail) {
    this.el=el
    this.paper=el.querySelector('#pages')
    this.canvas=el.querySelector('#wire')
    this.tags=el.querySelector('#tags')
    this.springs=new Map()
    this.paths=new Map()
    this.flips=new Map()
    this.fault=()=>{this.unavailable=true;fail()}
  }
  init() {
    try { this.metal=new Metal(this.canvas,this.fault) }
    catch { this.fault() }
  }
  dispose() {
    this.metal?.dispose()
    this.metal=null
    this.springs.clear()
    this.paths.clear()
  }
  // A stop carries its own hinge angle even when a fast drag skips the magnifier.
  flip(previous,front) {
    const dir=Math.sign(front-previous)
    for(let c=Math.min(previous,front);c<Math.max(previous,front);c++)this.flips.set(c,dir)
  }
  advance() {
    for(const [c,phase] of this.flips) {
      if(Math.abs(phase)>=5)this.flips.delete(c)
      else this.flips.set(c,phase+Math.sign(phase))
    }
    return this.flips.size
  }
  draw(book,strip,t=1,from=null,steps=38) {
    if(!this.metal) return
    const w=this.el.clientWidth,h=this.el.clientHeight,mid=w/2,small=w<760
    if (!w || !h) return
    const res=Math.min(devicePixelRatio,2,4096/w,4096/h)
    for (const surface of [this.canvas,this.paper]){
      const width=Math.floor(w*res),height=Math.floor(h*res)
      if (surface.width!==width || surface.height!==height) {surface.width=width;surface.height=height}
    }
    const ctx=this.paper.getContext('2d')
    ctx.setTransform(res,0,0,res,0,0)
    const m=this.metal, flat=book.lifted, main=book.main, n=book.view.pos
    this.paths.clear()
    const a=from ? mix(from.load,book.tension(),t) : book.tension()
    const turn=from && !flat && Math.abs(book.break-from.c)===1 && t<1 ? (book.break-from.c)*t:0
    const {foot,radius,lip}=paper(ctx,w,h,a,small,flat,strip,turn)
    let labels=''
    const tag=(x,y,type,text)=>{ labels+=`<span style="left:${x}px;top:${y}px" class="${type}">${text}</span>` }
    const frac=c=>c<=book.break?(book.break-c)/book.break:(c-book.break-1)/Math.max(1,n-book.break)
    for(let c=1;c<=n;c++){
      if (!book.view.byChapter.has(c)) continue
      const sign=c<=book.break?-1:1
      const u=frac(c)+.5/(sign<0?book.break:n-book.break)
      const x=mid+sign*u*radius
      const width=radius/(sign<0?book.break:n-book.break)
      const slope=(foot(u+.002)-foot(u-.002))/(.004*radius)*sign
      const active=main && book.marks.get(main.id).has(c)
      m.tab(x,foot(u)+lip*.43,Math.min(width*.46,14),lip*.28,slope,!!active,0,this.flips.get(c))
    }
    const wires=[]
    const push=(p,path,r,opacity,kind)=>{
      if(!this.springs.has(p.id)) this.springs.set(p.id,new Staple())
      const spring=this.springs.get(p.id)
      const old=from?.paths.get(p.id)
      this.paths.set(p.id,path)
      const target=old&&t<1?path.map(({x,y},i)=>{
        const prev=old[Math.round((old.length-1)*i/(path.length-1))]
        const leaf=Math.max(book.break,from.c)
        const along=i/(path.length-1)
        const weight=turn ? (leaf===p.a?1-along:leaf===p.b?along:0) : 0
        const phase=weight ? Math.PI*t : 0
        const stretch=mix(t,.5-.5*Math.cos(phase),weight)
        const reach=Math.abs(mix(prev.x-mid,mid-x,t))/radius
        // Project the pin onto the same arc as the leaf in paper.js.
        const curl=weight*Math.sign(turn)*Math.sin(phase)*Math.sin(reach*Math.PI)*w*.09
        return {x:mix(prev.x,x,stretch)+curl,y:mix(prev.y,y,t)-weight*Math.sin(phase)*h*reach*.21}
      }):path
      const pts=spring.solve(target,steps)
      wires.push({p,pts,r,opacity,kind})
    }
    // The sockets on a leaf are offset along the fold for each fact. A compressed
    // fore-edge projection keeps the two sockets of the near pair far enough apart.
    const across=(p,y,width,spread,r,lift,kind)=>{
      const x1=mid-width-spread*frac(p.a),x2=mid+width+spread*frac(p.b)
      const path=Array.from({length:33},(_,i)=>{
        const u=i/32
        return {x:mix(x1,x2,.5-.5*Math.cos(Math.PI*u)),y:y-lift*arc(u)+r*Math.sin(Math.PI*u)*.65}
      })
      push(p,path,r,kind==='back'&&book.marks.get(p.id).has(book.break)?.68:1,kind)
      const pts=wires.at(-1).pts
      return [pts[0].x,pts.at(-1).x]
    }
    const coil=(p,x,y,rx,ry,highlight)=>{
      const path=Array.from({length:49},(_,i)=>{
        const u=i/48,d=u*Math.PI*5
        const size=rx*(1+.27*Math.abs(frac(p.a)-frac(p.b)))
        return {x:x+size*((u-.5)*1.55-.54*Math.cos(d)),y:y-ry*(.72*Math.sin(Math.PI*u)+.66*Math.sin(d))}
      })
      push(p,path,highlight?(small?2.5:4):(small?1.3:2.1),highlight?1:.63,'coil')
    }
    if (!flat) {
      const others=book.taut.filter(p=>p!==main).sort((x,y)=>x.a-y.a||x.old.order-y.old.order)
      const adj=book.adjacent
      const inFlight=turn && t<.93 && adj && main && (main.a===adj.b || main.b===adj.a)
      const start=strip?.265:small?.224:.207
      const end=strip?.435:small?.369:.36
      const spacing=Math.min(strip?.086:small?.042:.049,(end-start)/Math.max(1,others.length-1))
      const focusY=(strip?.663:small?.497:.492)*h
      for (const s of [-1,1]){
        const loose=book.pairs.filter(p=>p!==adj && !crosses(p,book.break) && (s<0?p.b<=book.break:p.a>book.break))
        if (!small && !strip) loose.forEach((p,i)=>{
          const u=(i+.5)/loose.length
          const dx=.34+.031*Math.sin(Math.PI*u)+.021*frac(p.a)
          const y=h*(.188+.244*u)
          coil(p,mid+s*dx*w,y,Math.min(21,w*.012+p.length*.135),Math.min(h*.013,8),false)
        })
      }
      others.forEach((p,j)=>{
        const y=(start+spacing*j)*h
        const [x1,x2]=across(p,y,w*(small?.104:.069),w*(small?.187:.135),strip?small?1.85:2.8:small?2.55:3.85,
          Math.min(spacing*h*(small?.59:.60),9+Math.sqrt(p.length)*1.72),'back')
        const reviewed=book.marks.get(p.id).has(book.break)
        const type='end '+(reviewed?'done':'')
        const delta=small?9:13
        if(!strip || spacing*h>14 || others.length<=3){
          tag(x1-delta,y,type+' before',addr(p.old))
          tag(x2+delta,y,type+' after',addr(p.fix))
        }
      })
      if (adj) {
        const s=adj.b<=book.break?-1:1
        const x=mid+w*s*(small?(strip?.357:.31):strip?.285:.252),y=h*(strip?.492:small?.374:.327)
        coil(adj,x,y,w*(small?.041:.025),h*(strip?.053:.036),true)
        if(!inFlight)tag(x+(small?4*s:0),y+(small?(strip?14:17):22),'neighbour',ends(adj))
      }
      if (main) {
        const [x1,x2]=across(main,focusY,w*(small?.142:.114),w*(small?.049:.065),strip?(small?4:6.5):small?5.7:9,Math.min(h*(strip?.145:.098),82),'main')
        if(inFlight){
          for (const wire of wires.filter(w=>w.p===main||w.p===adj)){
            const [start,last]=[wire.pts[0],wire.pts.at(-1)]
            tag(start.x,start.y+22,'travelling',addr(wire.p.old))
            tag(last.x,last.y+22,'travelling',addr(wire.p.fix))
          }
        }else{
          tag(x1-(small?18:29),focusY,'address before',addr(main.old))
          tag(x2+(small?18:29),focusY,'address after',addr(main.fix))
          if(!strip)tag(mid,focusY,'key','Chapter / fact')
        }
      }
    } else {
      const y=h*.36
      const [x1,x2]=across(main,y,w*(small?.312:.294),w*.085,small?5.4:8,h*.13,'main')
      tag(x1,y-h*.137,'range',addr(main.old))
      tag(x2,y-h*.137,'range',addr(main.fix))
      const front=book.front
      const count=small?3:7
      const space=Math.min(85,w/(2*count+1.65))
      for(let j=-count;j<=count;j++){
        const c=front+j
        if(!crosses(main,c))continue
        const x=mid+space*j,up=j<0
        const rise=up?Math.exp((j+1)*.5):0
        const cy=h*.582-rise*h*.07
        const ht=Math.min(h*(.091+.017*rise),31)
        ctx.fillStyle='#002c20'
        ctx.fillRect(x-space*.49,cy-ht+3,space*.98,2*ht+5)
        m.tab(x,cy,space*.477,ht,0,!up,rise,this.flips.get(c))
        tag(x,cy+2,'flap'+(up?' up':'')+(j===0?' caught':''),c)
      }
      const t0=book.progress/main.length
      this.rail=[x1,x2]
      const x=mix(x2,x1,t0)
      tag(x,y-h*.13*arc(Math.acos(2*t0-1)/Math.PI)+3,'grip','‹')
    }
    const focus=wires.find(w=>w.kind==='main')
    const mate=wires.find(w=>w.p===book.adjacent)
    if(focus && mate && (focus.p.a===mate.p.b || focus.p.b===mate.p.a)) {
      // A little gold leaf joins two holes in the very same sheet.
      const left=focus.p.a===mate.p.b
      const a=focus.pts.at(left?0:-1),b=mate.pts.at(left?-1:0)
      ctx.save()
      ctx.beginPath();ctx.moveTo(a.x,a.y)
      ctx.bezierCurveTo(a.x,a.y-h*(strip?.096:.18),b.x+(left?1:-1)*w*.13,b.y,b.x,b.y)
      ctx.strokeStyle='#033e29aa';ctx.lineWidth=small?8:13;ctx.stroke()
      ctx.strokeStyle='#eac474';ctx.lineWidth=small?4:8;ctx.stroke()
      ctx.strokeStyle='#b47d21';ctx.lineWidth=small?2:5;ctx.stroke()
      ctx.strokeStyle='#ffeea8';ctx.lineWidth=1;ctx.stroke();ctx.restore()
    }
    for(const {pts,r,opacity,kind} of wires) {
      if(kind!=='coil'){
        const shadow=pts.map((p,i)=>({x:p.x+r*.4,y:p.y+Math.sin(Math.PI*i/(pts.length-1))*Math.min(r*1.8,h*.026)}))
        m.pipe(shadow,r*1.58,opacity*.52,true)
      }
      m.pipe(pts,r,opacity*.68,true)
    }
    for(const {pts,r,opacity} of wires){
      for(const p of [pts[0],pts.at(-1)])m.pin(p.x,p.y,r*2.18,opacity)
      m.pipe(pts,r,opacity,false)
    }
    m.draw(w,h)
    this.wires=wires
    if (this.markup!==labels) {this.tags.innerHTML=labels;this.markup=labels}
  }
}
