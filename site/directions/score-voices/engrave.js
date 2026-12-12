// Engraving units are staff spaces. Draw outlines for the two clefs and rests.
// All five rules, the beams and the heads share the same curved centre line.
const num=x=>+x.toFixed(2)
const path=(d,attrs='')=>`<path d="${d}" ${attrs}/>`
export const rule=(d,w,more='')=>path(d,`fill="none" stroke="currentColor" stroke-width="${num(w)}" ${more}`)
export const group=(x,y,s,inside,extra='')=>`<g transform="translate(${num(x)} ${num(y)}) scale(${num(s)})" ${extra}>${inside}</g>`
export const svg=(w,h,inside,cls='')=>`<svg class="${cls}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" fill="currentColor">${inside}</svg>`

// Treble clef, centre line through zero, spiral around the G line.
export const treble=path(`M1.29 1.81
 C.4 1.45 .58 -.11 1.96 -.21
 C3.58 -.3 3.91 2.52 1.83 2.59
 C.2 2.65 -.62 1.19 .13 -.23
 C.6 -1.13 1.95 -1.99 2.02 -3.33
 C2.05 -3.89 1.76 -4.37 1.54 -4.63
 C.85 -4.22 .73 -3.04 .97 -1.55
 L1.93 3.11 C2.07 3.94 1.4 4.19 .96 3.99
 C1.56 3.87 1.45 3.03 .84 3.12
 C.21 3.24 .4 4.28 1.4 4.21
 C2.03 4.16 2.23 3.62 2.11 3.04
 L1.1 -2.08 C.96 -2.98 1.29 -3.64 1.74 -3.86
 C2.04 -3.26 1.14 -2.22 .43 -1.4
 C-1.15 .45 -.47 2.83 1.76 2.8
 C4.17 2.76 4.07 -.66 1.99 -.85
 C.18 -1.01 -.28 1.32 1.29 1.81 Z`, 'fill-rule="nonzero"')
const bass=path('M.32 -.83 C.46 -2.4 3.52 -2.9 3.52 -.81 C3.52 .91 1.31 2.02 .1 2.35 C1.92 1.28 2.63 .34 2.63 -1 C2.63 -2.26 .82 -2.39 .56 -1.24 C1.52 -1.85 1.97 -.48 1.11 -.24 C.57 -.11 .29 -.46 .32 -.83Z')+
  '<circle cx="4.07" cy="-1.5" r=".24"/><circle cx="4.07" cy="-.5" r=".24"/>'
const rest=path('M-.43 -1.76 L.57 -.52 Q-.24 .1 .61 .86 Q-.46 .42 .03 1.54 Q-1.1 .57 -.02 .39 L-.49 -.19 Q.15 -.68 -.43 -1.76Z')
const flag=path('M0 0 C0 .98 1.59 1.16 .65 3.08 C1.96 1.04 .29 .61 .16 0Z')
const head=path('M-.74 .19 C-.73 -.16 -.19 -.56 .31 -.53 C.96 -.51 .89 .14 .25 .43 C-.32 .71 -.8 .46 -.74 .19Z')
export const point=(x,y)=>num(x)+' '+num(y)
export function ring(x,y,r,attr='') {
  return group(x,y,r,rule('M.57 -.89 C-.37 -1.29 -1.59 -.2 -1.05 .65 C-.61 1.31 1.21 .69 1.14 -.25 C1.07 -1.29 -.6 -1.13 -.97 -.34',.096,'stroke-linecap="round"'),attr)
}
function ledger(p) {
  let out=''
  for(let i=3;i<=Math.abs(p);i++) out+=rule('M-1 '+(Math.sign(p)*i-p)+'h2',.15)
  return out
}

// Engrave the whole bar. Small cues still have stems and flags, one attack per column.
// Several consecutive silent beats share a horizontal rest with a tick at each end.
export function line(part,w,h,{big=false,empty=false,stack=false}={}) {
  const bar=part?.bar
  const n=bar?.n ?? 1
  const scale=big ? Math.min(h/10.6,w/(n*1.42+7)) : Math.min(h/8.8,w/(n*1.45+8))
  const x0=scale*4.75,x1=w-scale*1.1
  const step=(x1-x0)/n
  const x=k=>x0+step*(k+.5)
  const bend=t=> big ? -Math.sin(2*Math.PI*t-.35)*.62 + .34*Math.cos(Math.PI*t) : 0
  const mid=X=>h*.5+scale*bend(X/w)
  const slope=X=>Math.atan((mid(X+1)-mid(X-1))*.5)*180/Math.PI
  const rot=X=>'rotate('+num(slope(X))+')'
  const at=(X,yy,s,thing,attr='')=>group(X,mid(X),scale,`<g transform="${rot(X)}">${group(0,yy,s,thing)}</g>`,attr)
  const notes=Array.from({length:n},(_,k)=>part?.notes.find(m=>m.k===k))
  const mean=empty?32:part.notes.reduce((s,m)=>s+m.d,0)/part.notes.length
  const G=mean>=28
  // Middle lines are B4 in treble and D3 in bass. Both count from C0.
  const pos=m=>((G?34:22)-m.d)/2
  const lw=big?1:stack?.58:.78
  const bars=big?Math.min(48,Math.round(w/10)):1
  const born=!empty && part.v.notes[0].part.bar===bar
  const start=!empty && born && !big && !stack ? Math.max(0,x(part.notes[0].k)-x0-step*.5) : 0
  let staff=''
  for(let j=-2;j<=2;j++){
    let d=''
    for(let k=0;k<=bars;k++) {
      const X=start+(w-start)*k/bars
      d+=(k?'L':'M')+point(X,mid(X)+scale*j)
    }
    staff+=rule(d,lw)
  }
  staff= `<g opacity="${big?.85:stack?.52:.7}">${staff}</g>`
  let ink=at(start+scale*.55,0,G?.94:.81,G?treble:bass)
  const stop=rule('M0 -2v4',.17)+rule('M.47 -2v4',.47)
  if(!empty) ink+=at(w-.74*scale,0,1,stop)
  const coords=[]
  const noteY=k=>mid(x(k))+scale*pos(notes[k])
  const pencil=(k)=>({x:x(k),y:noteY(k)})
  let k=start>0 ? part.notes[0].k : 0
  while(k<n && !empty) {
    if (!notes[k]) {
      let z=k
      while(z+1<n && !notes[z+1]) z++
      if(z===k) ink+=at(x(k),0,.86,rest,'opacity=".73"')
      else {
        const a=x(k)-step*.15,b=x(z)+step*.15
        ink+=rule('M'+point(a,mid(a))+'L'+point(b,mid(b)),scale*.46,'opacity=".78"')
          +at(a,0,1,rule('M0 -.67v1.34',.16))+at(b,0,1,rule('M0 -.67v1.34',.16))
      }
      k=z+1
      continue
    }
    const first=k
    while(k+1<n && notes[k+1] && k-first<3 && Math.floor((k+1)/4)===Math.floor(first/4)) k++
    const up=notes.slice(first,k+1).reduce((a,m)=>a+pos(m),0)>=0
    const side=up?1:-1
    const size=i=>notes[i].full?1:.71
    const stem=i=>x(i)+side*.68*size(i)*scale
    const tip=i=>mid(x(i))+(pos(notes[i])-side*(notes[i].full?3.05:2.45))*scale
    const dy=Math.max(-.8*scale,Math.min(.8*scale,tip(k)-tip(first)))
    const Y=Array.from({length:k-first+1},(_,j)=>tip(first+j)-dy*j/Math.max(1,k-first))
    const top=up?Math.min(...Y):Math.max(...Y)
    if(k!==first) {
      const A=stem(first),B=stem(k),f=side*scale*.45
      ink+=path('M'+point(A,top)+'L'+point(B,top+dy)+'v'+num(f)+'L'+point(A,top+f)+'Z')
      if(big && k-first>=2) {
        const edge=Math.max(2.6,...notes.slice(first,k+1).map(n=>side*pos(n)+.91))
        const p=mid(x(first))+side*scale*edge,q=mid(x(k))+side*scale*edge
        ink+=rule('M'+point(x(first),p)+'Q'+point((x(first)+x(k))/2,(p+q)/2+side*scale*1.09)+' '+point(x(k),q),1.3)
      }
    }
    for(let i=first;i<=k;i++) {
      const m=notes[i],X=x(i),y=noteY(i),s=size(i)
      const hi=top+dy*(i-first)/Math.max(1,k-first)
      coords[i]=pencil(i)
      let mark=group(X,y,scale,ledger(pos(m))+group(0,0,s,head))
      mark+=rule('M'+point(stem(i),y)+'V'+num(hi),Math.max(.77,scale*.115*s))
      if(first===k) mark+=group(stem(i)-side*.07*scale,hi,side*scale*.9,flag)
      if(big && !m.full) mark+=group(stem(i),y-side*scale,scale,rule('M-.51 .31L.51 -.33',.115))
      ink+=`<g data-note="${i}" data-roll="${m.roll}" class="attack">${mark}</g>`
    }
    k++
  }
  return {staff,ink,scale,coords,x0,step,mid}
}

export function brace(h) {
  const half=h/2
  const one=path('M12 0 C-7 6 19 '+(half-9)+' 0 '+half+' C25 '+(half-9)+' -2 9 12 0Z')
  return svg(14,h,one+group(0,h,1,'<g transform="scale(1,-1)">'+one+'</g>'))
}

// Small incised flourishes. The lines are echoes of a single curve.
export function flourish() {
  let o=''
  for(let i=0;i<8;i++) o+=rule('M0 10 Q22 '+(12-i*1.5)+' 38 10 T76 10',.65)
  return svg(76,20,o)
}
