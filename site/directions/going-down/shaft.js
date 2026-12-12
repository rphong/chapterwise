// A section through the shaft. Receding masonry, guides, paired ropes,
// braced bays, cast iron dogs and a see-through deck share the same projection.
export function shaft(canvas) {
  const w=canvas.clientWidth,h=canvas.clientHeight
  const d=Math.min(devicePixelRatio,2,4096/w,4096/h)
  canvas.width=Math.floor(w*d)
  canvas.height=Math.floor(h*d)
  const c=canvas.getContext('2d',{alpha:false})
  c.scale(d,d)
  const fill=(x,y,a,b,color)=>{c.fillStyle=color;c.fillRect(x,y,a,b)}
  function grad(x,y,a,b,...list){
    const g=c.createLinearGradient(x,y,a,b)
    list.forEach((v,i)=>g.addColorStop(i/(list.length-1),v))
    return g
  }
  function poly(color,...p){
    c.beginPath()
    c.moveTo(p[0],p[1])
    for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1])
    c.closePath()
    c.fillStyle=color
    c.fill()
  }
  function stroke(x,y,a,b,width,color){
    c.beginPath()
    c.moveTo(x,y)
    c.lineTo(a,b)
    c.lineWidth=width
    c.strokeStyle=color
    c.stroke()
  }
  function light(x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,color)
    g.addColorStop(1,'transparent')
    fill(x-r,y-r,r*2,r*2,g)
  }
  function bolt(x,y,r=3) {
    for(const [dy,scale,color] of [[1,1.2,'#061822'],[-1,1,'#88bcbf'],[0,.88,'#416370']]){
      c.beginPath();c.arc(x,y+dy,r*scale,0,Math.PI*2);c.fillStyle=color;c.fill()
    }
    stroke(x-r*.6,y+r*.35,x+r*.6,y-r*.35,1,'#142d37')
  }
  const steel=document.createElement('canvas')
  steel.width=steel.height=157
  const grit=steel.getContext('2d')
  const specks=grit.createImageData(157,157)
  let seed=110
  for(let i=0;i<specks.data.length;i+=4){
    seed=(seed*16807)%2147483647
    specks.data[i]=specks.data[i+1]=specks.data[i+2]=seed%256
    specks.data[i+3]=14
  }
  grit.putImageData(specks,0,0)
  const pat=c.createPattern(steel,'repeat')
  const slim=w<550
  const left=w*(slim?.166:.151),right=w*.953
  const width=right-left,mid=left+width*.5
  const post=Math.min(w*.04,32)
  function contact(x,y,side,lit) {
    c.save()
    c.translate(x,y)
    c.scale(side,1)
    const a=post*1.65
    poly('#061820',-a*.5,0,a,0,a,12,0,41,-a*.5,41)
    poly('#406377',-a*.5,4,a*.85,4,a*.85,11,0,34,-a*.5,34)
    poly('#19384b',-a*.15,10,a*.6,10,-a*.15,26)
    fill(-a*.68,-3,a*1.85,12,grad(0,-3,0,9,'#abd4dc','#536f78','#16212c'))
    if(lit){
      light(3,1,62,'#ffb51fa6')
      c.shadowColor='#ff9e00'
      c.shadowBlur=12*d
      fill(-a*.7,-4,a*1.88,8,'#ffb500')
      fill(-a*.69,-4,a*1.86,4,'#ffffad')
    }
    c.restore()
  }
  function grate(y,pitch) {
    const run=pitch
    const spread=width*.15
    const rail=(u,t)=>[left+width*u+(1-2*u)*spread*t,y+run*t]
    for(let i=0;i<=18;i++){
      const u=i/18
      const [x1,y1]=rail(u,0),[x2,y2]=rail(u,1)
      stroke(x1,y1+4,x2,y2+4,slim?3:5,'#061718')
      stroke(x1,y1,x2,y2,slim?1.5:2.7,'#537d80')
      stroke(x1+.5,y1,x2+.5,y2,.8,'#aff5df88')
    }
    for(let i=0;i<=5;i++){
      const j=i/5,t=1-(1-j)**1.45
      const [a,b]=rail(0,t),[x]=rail(1,t)
      fill(a,b,x-a,4,'#071e2a')
      fill(a,b,x-a,1.6,'#80a0a5')
    }
    for(const dir of [0,1]){
      const [a,b]=rail(dir,0),[x,z]=rail(dir,1)
      stroke(a,b,x,z,12,'#081e2b')
      stroke(a,b,x,z,8,'#436171')
      stroke(a,b-4,x,z-4,2,'#95c1bb')
    }
  }
  return (g)=>{
    const {high,low,mark,down,seat,hot,rests,compact,tied}=g
    const pitch=(1-down*2)
    fill(0,0,w,h,grad(0,0,0,h,'#397284','#122e42','#072033','#051422'))
    const vanY=pitch>=0?h*1.25:-h*.25
    for(const side of [-1,1]){
      const wall=side<0?left:right
      const next=wall-side*width*.22
      poly(grad(wall,0,next,0,'#081d2c','#275068','#0c293c'),wall,0,wall,h,next,h,next,0)
      for(let i=-2;i<7;i++){
        const y=h*(i*.28-.05+down*.14)
        const to=y+(vanY-y)*.42, back=y+h*.28
        stroke(wall,y,next,to,13,'#091c2e')
        stroke(wall,y-5,next,to-5,2,'#43717e')
        stroke(wall,back,next,to,7,'#071e32')
        stroke(wall,back+3,next,to+3,1.5,'#477582')
        bolt(next,to)
      }
      for(const u of [.08,.18,.245,.27]){
        const x=wall-side*width*u
        const end=x-side*width*.065*pitch
        stroke(x,0,end,h,slim?4:8,'#051928')
        stroke(x-1,0,end-1,h,1.5,'#487583')
      }
      for(let i=0;i<3;i++){
        const y=h*(.1+i*.37+down*.12)
        const x=wall-side*width*.14
        light(x,y,54,'#86f5ff4d')
        fill(x-4,y-15,8,30,'#081a27')
        fill(x-2,y-12,4,24,'#b3f9fe')
      }
    }
    // Lit landing and a deep well seen through the floor.
    if(low!==null){
      const y=low
      light(mid,y,width*.46,'#70d4e074')
      poly('#205560',left,y+4,right,y+4,right-width*.12,y-22,left+width*.12,y-22)
      fill(left,y,width,16,grad(0,y,0,y+16,'#88bebc','#274757','#0a1e2a'))
      fill(left,y,width,3,'#bfe9db')
      for(let i=left;i<right-10;i+=18)poly('#0a2333',i,y+5,i+10,y+5,i+4,y+14,i-6,y+14)
      if(!compact && down<.75) {
        c.save()
        c.globalAlpha=.84
        c.font='900 '+Math.min(h*(tied?.085:.132),width*.25)+'px Bahnschrift, sans-serif'
        c.textAlign='center'
        c.fillStyle='#d0f7ec'
        c.fillText(g.bottom,mid,y-9)
        c.restore()
      }
    }
    if(!compact) {
      grate(seat+(tied?h*.215:h*(.318-.42*down)),h*(tied?.154:.19)*pitch)
      for(const x of [left+width*.108,right-width*.108]){
        // Twisted suspension lines terminate at captive steel collars.
        fill(x-5,0,10,seat,grad(x-5,0,x+5,0,'#041e2c','#7d9c9a','#395365','#081c2b'))
        for(let y=-6+seat%7;y<seat-5;y+=7)stroke(x-4,y+5,x+4,y,1.6,'#092739b0')
        const a=slim?8:12
        fill(x-a,seat-h*.205,a*2,h*.05,grad(x-a,0,x+a,0,'#132835','#91a9a2','#234559','#061923'))
        if(!tied){
          fill(x-a,seat,a*2,h*.078,grad(x-a,0,x+a,0,'#1b414e','#afbbb2','#567277','#081f2e'))
          fill(x-a,seat+h*.022,2*a,3,'#244656')
        }
      }
    }
    // Enamel measuring column and chapter rail.
    fill(0,0,left,h,grad(0,0,left,0,'#0a2230','#264858','#386172','#142f42'))
    for(const y of [high,low,mark])if(y!=null) {
      fill(0,y-2,left,4,'#091a27')
      fill(0,y+2,left,1,'#6b8782')
    }
    for(const x of [left,right]){
      fill(x-post*.72,0,post*1.44,h,'#001827')
      fill(x-post*.52,0,post*1.04,h,grad(x-post*.52,0,x+post*.52,0,'#35616e','#55848a','#173846','#102934','#50767c'))
      fill(x-post*.26,0,post*.52,h,grad(x-post*.26,0,x+post*.26,0,'#90b6b3','#345967','#0e2537'))
      for(let i=-1;i<6;i++){
        const k=(.07+i*.22+down*.098)*h
        fill(x-post*.6,k,post*1.2,15,grad(0,k,0,k+15,'#8aa6aa','#254657','#0a3140'))
        bolt(x,k+6)
      }
    }
    for(const x of [0,w-6])fill(x,0,6,h,grad(x,0,x+6,0,'#091624','#4b7476','#142731'))
    fill(0,0,w,h,pat)
    if(mark!=null){
      c.save()
      c.setLineDash([12,7])
      stroke(0,mark,w,mark,3,'#ffda38')
      c.restore()
    }
    if(g.high!==null && high!==seat){
      contact(left,high,1,false);contact(right,high,-1,false)
    }
    if(rests){
      contact(left,seat,1,true);contact(right,seat,-1,true)
    }
    if(hot) {
      light(left,seat,85,'#ffbc2333')
      light(right,seat,85,'#ffbc2333')
    }
    fill(0,0,w,Math.min(h*.14,65),grad(0,0,0,Math.min(h*.14,65),'#001321cb','#00132100'))
    fill(0,h-22,w,22,grad(0,h-22,0,h,'#00132100','#001321db'))
  }
}
