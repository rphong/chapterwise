// The visible block curves up at the shoulders and falls back into the binding.
const tone=(ctx,x,y,u,v,stops)=>{
  const g=ctx.createLinearGradient(x,y,u,v)
  for (const [t,c] of stops) g.addColorStop(t,c)
  return g
}
const mix=(a,b,t)=>a+(b-a)*t

export function paper(ctx,w,h,load,small,flat,strip,turn) {
  ctx.clearRect(0,0,w,h)
  const mid=w/2
  const v=load*(small?.18:.28)
  const curve=t=>Math.pow(1-t,3.6)-.15*Math.sin(t*Math.PI)
  const leading=flat?.72:.865
  const lip=(flat?.082:strip?.086:.092)*h
  const foot=t=>(leading+v*(curve(t)-.81)*.38-.013*t)*h
  const radius=(small?.515:.46)*w
  const inset=small?.03:.13
  function edge(side,t,z,layer=0) {
    const top=h*(.046+v*.65*curve(t)+.018*t)
    const y=mix(top,foot(t),z)+layer*lip
    const x=mid+side*(t*radius*(1-inset*(1-z))+layer*9*t)
    return [x,y]
  }
  function line(s,z,f=0,lo=0,hi=1,n=68) {
    for(let i=0;i<=n;i++)ctx.lineTo(...edge(s,mix(lo,hi,i/n),z,f))
  }
  function leaf(s,f,d=0){
    ctx.beginPath()
    line(s,0,f,d,1-d)
    line(s,1,f,1-d,d)
    ctx.closePath()
  }
  ctx.save()
  ctx.lineJoin='round'
  for(const s of [-1,1]){
    // Hard cover, gilt edges and individual signatures.
    leaf(s,1.15,-.012)
    ctx.shadowColor='#000b';ctx.shadowBlur=23;ctx.shadowOffsetY=12
    ctx.lineWidth=12;ctx.strokeStyle='#001e19';ctx.stroke()
    ctx.fillStyle='#04553b';ctx.fill()
    ctx.shadowColor='transparent'
    for(const [f,color,width] of [[1.09,'#176245',9],[1.05,'#5f9562',1.5],[.995,'#271c0d',4]]){
      ctx.beginPath();line(s,1,f,0,1.018);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
    }
    const outer=mid+s*radius
    const edgeTone=tone(ctx,mid,0,outer,0,[[0,'#342411'],[.043,'#8a6430'],[.13,'#d1a455'],[.37,'#f6dd8d'],[.64,'#cfb16b'],[.87,'#be9a51'],[1,'#6c512b']])
    ctx.beginPath();line(s,1,1);line(s,1,0,1,0);ctx.closePath()
    ctx.fillStyle=edgeTone;ctx.fill()
    ctx.beginPath();ctx.moveTo(...edge(s,0,0,.1))
    for(const [t,z,f] of [[1,0,0],[1,1,0],[1,1,1],[1,0,1]]) ctx.lineTo(...edge(s,t,z,f))
    ctx.fillStyle='#ae9054';ctx.fill()
    for(let i=0;i<44;i++){
      const f=(i+.12*Math.sin(i*53))/44
      ctx.beginPath();line(s,1,f);ctx.lineTo(...edge(s,1,0,f))
      ctx.strokeStyle=i%7===0?'#321e0bae':i%2?'#fffed879':'#63421a7e'
      ctx.lineWidth=i%7===0?1.2:.65;ctx.stroke()
    }
    leaf(s,0)
    const base=tone(ctx,mid,0,outer,0,[[0,'#001913'],[.011,'#003526'],[.056,'#00523a'],[.14,'#096847'],[.38,s<0?'#188057':'#0d7451'],[.78,s<0?'#116c49':'#0b6144'],[.96,'#064830'],[1,'#002d22']])
    ctx.fillStyle=base;ctx.fill()
    ctx.save();ctx.clip()
    const shine=ctx.createRadialGradient(mid+s*radius*.5,h*.08,0,mid+s*radius*.46,h*.06,Math.max(radius,h)*.86)
    shine.addColorStop(0,'#89d98541');shine.addColorStop(.58,'#32a67400');shine.addColorStop(1,'#0012085e')
    ctx.fillStyle=shine;ctx.fillRect(0,0,w,h)
    // The shoulders catch the light while the moving hinge closes over the slot.
    const fold=tone(ctx,mid,0,outer,0,[[0,'#001307'],[.035,'#001507cc'],[.12,'#00210e96'],[.28,'#05210916'],[.57,'#d8fb940f'],[.78,'#1c6e4000'],[1,'#002b11af']])
    ctx.globalAlpha=.42+.55*load;ctx.fillStyle=fold;ctx.fillRect(0,0,w,h)
    ctx.globalAlpha=.5+load*.48
    ctx.fillStyle=tone(ctx,mid,0,outer,h,[[0,'#00150d01'],[.26,'#bbf58e17'],[.44,'#32ac5701'],[.8,'#00171248'],[1,'#00160992']])
    ctx.fillRect(0,0,w,h)
    ctx.restore()
    ctx.lineWidth=1.2;ctx.strokeStyle='#9dcb83';ctx.stroke()
    for (let i=0;i<4;i++) {
      ctx.beginPath();line(s,1,-i*.022);ctx.lineWidth=1
      ctx.strokeStyle=i%2?'#043729':'#92ab60';ctx.stroke()
    }
    for (let i=0;i<2;i++){
      const inset=.023+i*.009
      ctx.beginPath()
      line(s,inset,0,.045,1-inset)
      line(s,1-inset,0,1-inset,.045)
      ctx.lineWidth=i?1.25:.72
      ctx.strokeStyle=i?'#b3d77f60':'#dfdd89a8';ctx.stroke()
    }
  }
  ctx.restore()
  if(turn){
    const direction=Math.sign(turn)
    const ratio=Math.abs(turn)
    const phase=Math.PI*ratio
    const s=direction*Math.cos(phase)
    ctx.beginPath()
    for(const z of [0,1]){
      for(let i=0;i<=50;i++){
        const t=z?1-i/50:i/50
        const [x,y]=edge(s,t,z)
        ctx.lineTo(x+direction*Math.sin(phase)*Math.sin(t*Math.PI)*w*.09,y-Math.sin(phase)*h*t*.21)
      }
    }
    ctx.closePath()
    ctx.fillStyle=tone(ctx,mid,0,mid+Math.sign(s||1)*radius*.5,0,[[0,'#003025'],[.35,'#34975e'],[1,'#03754c']])
    ctx.fill();ctx.strokeStyle='#f2ce77';ctx.stroke()
  }
  return {foot,radius,lip}
}
