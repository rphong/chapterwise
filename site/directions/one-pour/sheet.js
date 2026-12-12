
const material = `#version 300 es
layout(location=0) in vec3 bead;
uniform vec2 box;
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1);
  vec2 pos=(bead.xy+bead.z*uv)/box;
  gl_Position=vec4(pos*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
const kernel = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
void main(){
  float k=max(0.,1.-dot(uv,uv));
  color=vec4(.192*k*k*k,0.,0.,0.);
}`;
const plane = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
  gl_Position=vec4(2.*uv-1.,0.,1.);
}`;
const optics = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D film;
uniform vec2 stepUV;
out vec4 color;
float depth(vec2 p){return texture(film,p).r;}
float stripe(float x,float r){return 1.-smoothstep(r*.55,r,abs(x));}
void main(){
  float d=depth(uv);
  vec2 X=vec2(stepUV.x,0.),Y=vec2(0.,stepUV.y);
  float under=depth(uv+Y*3.8+X*1.8);
  if(d<.066 && under<.087){color=vec4(0.);return;}
  float mask=smoothstep(.066,.123,d);
  vec2 slope = vec2(depth(uv-X)-depth(uv+X),depth(uv-Y)-depth(uv+Y));
  vec2 fine = vec2(depth(uv-X*.39)-depth(uv+X*.39),depth(uv-Y*.39)-depth(uv+Y*.39));
  vec3 n=normalize(vec3((slope+.35*fine)*2.4,.57+d));
  vec2 p=uv+n.xy*.14;
  float edge=1.-n.z;
  float y=1.-uv.y;
  float r=sin(15.*p.x+1.4*sin(14.*p.y))*.5+.5;
  float ribs=sin(p.x*76.+sin(p.y*21.)*2.)*.5+.5;
  float rim=stripe(d-.162,.09);
  vec3 ink=vec3(.004,.181,.156);
  vec3 emerald=vec3(.004,.635,.382);
  vec3 juice=vec3(.59,.99,.325);
  float glow=clamp(.84-1.04*d+.57*r+.22*ribs+.27*n.x,0.,1.);
  vec3 c=mix(ink,emerald,glow)*(.82+.28*sin(p.x*8.+3.));
  c=mix(c,juice,clamp(rim*.52+(1.-smoothstep(.10,.45,d))*(.25+r*.41)+edge*.36,0.,1.));
  c=mix(c,vec3(.005,.18,.139),stripe(d-.096,.053)*.88);
  vec3 refl=reflect(vec3(0.,0.,-1.),n);
  float windowLight=stripe(refl.x-.37+sin(p.x*17.)*.105,.121)*smoothstep(.03,.42,refl.y);
  float ceiling=stripe(refl.y-.72,.094)*(.35+.65*r);
  float slit=stripe(refl.x+.72,.035)*smoothstep(.0,.37,refl.y+.12);
  float glint=pow(max(0.,dot(n,normalize(vec3(-.53,.46,.7)))),48.);
  float base = smoothstep(.09,.31,edge);
  c+=vec3(.84,1.,.84)*(windowLight*.96+ceiling*1.1+slit+glint+base*.16);
  c+=vec3(.42,.69,.4)*stripe(d-.37,.088)*max(0.,-n.y)*r;
  c+=vec3(.44,.66,.17)*stripe(d-.27,.041)*max(0.,-n.y);
  c+=vec3(.84,1.,.87)*stripe(d-.125,.016)*max(0.,.37+n.y);
  c=mix(c,ink,.52*(1.-smoothstep(.065,.22,y))*smoothstep(.23,.50,d));
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  c+=.012*(grain-.5);
  color=vec4(mix(vec3(.11,.45,.23),c,mask),max(mask,min(.14,under*.6)));
}`;

function renderer(canvas, gl) {
  const program=(vs,fs)=>{
    const p=gl.createProgram();
    for(const [kind,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,src);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  };
  const beads=program(material,kernel), glass=program(plane,optics);
  const buffer=gl.createBuffer(), vao=gl.createVertexArray();
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
  gl.enableVertexAttribArray(0);gl.vertexAttribDivisor(0,1);
  gl.bindVertexArray(null);
  const tex=gl.createTexture(), fb=gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
    gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
  for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
    gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
  let oldW=0, oldH=0;
  return (samples,{w,h})=>{
    const scale=Math.min(devicePixelRatio,2,4096/w,4096/h,Math.sqrt(780000/(w*h)));
    const W=Math.floor(w*scale), H=Math.floor(h*scale);
    if(W<1||H<1) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    if(W!==oldW||H!==oldH){
      oldW=canvas.width=W; oldH=canvas.height=H;
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,W,H,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error("Incomplete thickness buffer");
    }
    gl.viewport(0,0,W,H);
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.useProgram(beads);
    gl.uniform2f(gl.getUniformLocation(beads,"box"),w,h);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    // Interpolate the line integral between neighbouring samples along
    // each stretched thread, never between two different parcels.
    const data=new Float32Array(samples.length*15);
    let j=0;
    for(const a of samples){
      data[j++]=a.x;data[j++]=a.y;data[j++]=a.r;
      const b=a.prev;
      if(!b)continue;
      const steps=Math.min(5,Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/(.58*a.r)));
      for(let k=1;k<steps;k++){
        data[j++]=mix(a.x,b.x,k/steps);
        data[j++]=mix(a.y,b.y,k/steps);
        data[j++]=mix(a.r,b.r,k/steps);
      }
    }
    gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,j),gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,j/3);
    gl.bindVertexArray(null);gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,tex);gl.useProgram(glass);
    const unit=Math.min(w/390,h/395);
    gl.uniform2f(gl.getUniformLocation(glass,"stepUV"),3*unit/w,3*unit/h);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}

export class Sheet {
  constructor(canvas) {
    this.canvas=canvas;
    this.film=new ParticleSheet();
    canvas.addEventListener("webglcontextlost",ev=>{ev.preventDefault();this.fallback();});
    canvas.addEventListener("webglcontextrestored",()=>{
      if(!canvas.isConnected) return;
      this.init();this.draw();
    });
    this.init();
  }
  init() {
    try {
      const gl=this.canvas.getContext("webgl2",{alpha:true,premultipliedAlpha:false,antialias:false,depth:false});
      if(!gl) return this.fallback();
      this.paint=renderer(this.canvas,gl);
      this.canvas.parentElement.classList.remove("flat");
    }catch(e){this.fallback();console.warn(String(e));}
  }
  fallback(){
    this.paint=null;
    this.canvas.parentElement?.classList.add("flat");
    cancelAnimationFrame(this.request);
  }
  draw(){
    if(!this.paint||!this.L) return;
    try {this.paint(this.film.samples,this.L);}
    catch(e){this.fallback();console.warn(String(e));}
  }
  show(p,L,instant=false){
    this.L=L;
    cancelAnimationFrame(this.request);
    if(!this.paint) return;
    this.film.aim(p,L);
    if(instant||matchMedia("(prefers-reduced-motion: reduce)").matches){
      for(const a of this.film.samples){a.x=a.tx;a.y=a.ty;a.r=a.tr;a.vx=a.vy=0;}
      for(let i=0;i<5;i++)this.film.step();
      this.draw();
      return;
    }
    let i=0;
    const frame=()=>{
      this.film.step();this.film.step();this.draw();
      if(++i<12)this.request=requestAnimationFrame(frame);
    };
    frame();
  }
  dispose(){
    cancelAnimationFrame(this.request);
    this.paint=null;
    this.film=null;
    this.L=null;
    this.canvas.width=this.canvas.height=1;
    this.canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

// Keep the first fact at the left edge while pulling a shared one forward.
const mix=(a,b,t)=>a+(b-a)*t;
export function layout(p,w,h,mouths) {
  const rows=p?.rows??[], few=rows.length<=18;
  const focus=p?.focus;
  const fan=few && focus && p.unclaimed.has(focus.id);
  const fixed=few && focus;
  const order=few?[...rows]:[...p.free];
  const cap=Math.min(few?18:16,order.length), mid=Math.floor(cap/2);
  if(fixed) {
    order.splice(order.indexOf(focus),1);
    order.splice(mid,0,focus);
  }
  const wide=fixed?Math.min(.22,.68/cap+.083):0;
  const dx=(1-wide)/Math.max(1,cap-(fixed?1:0));
  const root=(mid*dx+wide*.5)*w;
  const slots=new Map();
  order.forEach((r,i)=>{
    const k=i%cap, hero=fixed && r===focus;
    const x=hero?root:((k+.5)*dx+(fixed&&k>mid?wide-dx:0))*w;
    const y=(hero?.36:.268+.024*Math.sin(k*38.733+1))*h;
    slots.set(r.id,{x,y,width:(hero?wide:dx)*w,hero});
  });
  const target=mouths?.find(m=>m.id===p?.aim);
  const x=target?target.x*w:root;
  const t=fan && p.held.has(focus.id)?p.depth:0;
  return {w,h,mouths,slots,fan,focus,few,root,x,cx:mix(root,x,t*.89),cy:(.36+.153*t)*h};
}

function field(p,L) {
  const {w,h,slots,mouths,root,x,cx,cy}=L;
  const unit=Math.min(w/390,h/395);
  const guides=new Map(), bank=new Map();
  if(!p){
    const surface=[];
    for(let i=0;i<=54;i++)for(let j=0;j<=14;j++){
      const u=i/54;
      surface.push([w*u,h*j/14*(.21+.19*Math.sin(Math.PI*u)**5),Math.max(w/54,h/36)*2.29]);
    }
    return new Map([[null,surface]]);
  }
  for(const m of mouths){
    const filed=p.stack.filter(s=>s.id===m.id).flatMap(s=>s.rows);
    filed.forEach((r,i)=>bank.set(r.id,{m,i,size:filed.length}));
  }
  // Each parcel retains its 144 material points through every change of shape.
  for(const r of p.rows) {
    const points=[];
    const put=(x,y,r,prev)=>points.push([x,y,r,prev]);
    guides.set(r.id,points);
    const filed=bank.get(r.id),s=slots.get(r.id);
    if(filed){
      const {m,i,size}=filed;
      const height=(.077+.179*Math.sqrt(size/p.rows.length))*h;
      const width=m.width*w*.89, total=144*size;
      const cols=Math.max(2,Math.round(Math.sqrt(total*width/height)));
      const rows=Math.ceil(total/cols);
      const spacing=Math.sqrt(width*height/total);
      for(let j=0;j<144;j++) {
        const idx=i*144+j, row=Math.floor(idx/cols);
        const u=(idx%cols+.5)/Math.min(cols,total-row*cols)-.5;
        const v=(row+.5)/rows;
        const px=m.x*w+u*width*(1-.12*v*v*v);
        const py=h*.947-height*(1-v)+h*(Math.cos(u*5)*.013+.008*Math.sin(10*u+i*.04)*(1-v));
        put(px,py,spacing*2.5);
      }
      continue;
    }
    if(!s||!p.unclaimed.has(r.id))continue;
    const t=p.held.has(r.id)?p.depth:0;
    if(!s.hero){
      const single=p.free.length===1 && L.few;
      const sw=single?Math.min(s.width,61*unit):s.width;
      const cap=(single?.05:.187)*h;
      const thick=Math.max(sw/8,(s.y-cap)/8,cap/10);
      for(let j=0;j<144;j++){
        const a=(j%8+.5)/8-.5;
        const b=(Math.floor(j/8)+.5)/18;
        const k=Math.max(0,b-.6)/.4;
        const edge=Math.sqrt(1-3.8*a*a);
        const width=single?.36+.64*Math.sin(k*2.3):1.08-.36*Math.sin(k*2.9);
        const px=s.x+a*sw*width+Math.sin(k*3.7+r.number)*sw*k*.09;
        const py=b<.6?cap*(b/.6):mix(cap,s.y+h*(.019+edge*.049),k);
        const bend=t*(.08+.92*b*b);
        if(single) {
          const u=(j+.5)/144;
          const width=(10+22*Math.exp(-Math.pow((u-.62)*8,2))+6*Math.pow(u,11))*unit;
          const aim=t*u;
          const down=h*(.46*u+.215*aim);
          put(mix(s.x+.22*sw*u**3,x,aim)+Math.sin(2.1*j)*width*.27,down,width,j?j-1:undefined);
        }else put(mix(px,x+a*sw*.75,bend),mix(py,h*(.15+.54*b),bend),thick*2.08);
      }
      continue;
    }
    const arms=mouths.filter(m=>r.ports.includes(m.id)), count=Math.max(1,arms.length);
    for(let j=0;j<36;j++) {
      const u=(j%6+.5)/6-.5,v=(Math.floor(j/6)+.5)/6;
      put(root+u*s.width*1.17,v*.227*h,Math.max(s.width/6,h*.227/6)*2.22);
    }
    for(let j=0;j<30;j++) {
      const k=(j+.5)/30;
      put(mix(root,cx,k*k*(3-2*k)),mix(h*.155,cy,k),
        (16+11*Math.cos(6*k)+3*Math.sin(k*4.8))*unit*(1-.28*t),j?35+j:undefined);
    }
    for(let j=0;j<24;j++){
      const a=j*2.39996,z=Math.sqrt(j/24);
      put(cx+Math.cos(a)*z*18*unit,cy+Math.sin(a)*z*18*unit,(24-6*z)*unit);
    }
    // Retract losing ends along the glass. The winning branch thickens.
    for(let j=0;j<54;j++){
      const m=arms[j%count], win=m?.id===p.aim;
      const u=(Math.floor(j/count)+.5)/Math.ceil(54/count);
      const end=(m?.x??.5)*w, lean=(end-root)/w;
      const k=u*(win?1:1-t*t*.095), peak=Math.sin(k*Math.PI);
      const branch=mix(root,end,k*k*(3-2*k));
      const px=mix(branch,mix(cx,end,k),t);
      const py=mix(cy,h*(.647+(win?.009:-.05)*t),k)-Math.abs(lean)*peak*.12*h+(win?0:.05*t*h*peak);
      put(px,py,(10+8*(1-peak)+Math.abs(lean)*7)*(1+(win?.15:-.53)*t)*unit,j<count?66:90+j-count);
    }
  }
  return guides;
}

// A fixed step of shallow double density relaxation under gravity with adhesion
// to the plate and attraction towards the outlets. Neighbours cross parcel IDs.
class ParticleSheet {
  constructor(){this.bodies=new Map();this.samples=[];}
  aim(p,L) {
    this.samples.length=0;
    this.cell=Math.max(8,Math.min(L.w/390,L.h/395)*12);
    for(const [id,points] of field(p,L)){
      let parcel=this.bodies.get(id);
      if(!parcel||parcel.length!==points.length){
        parcel=points.map(([x,y,r])=>({id,x,y,r,vx:0,vy:0}));
        this.bodies.set(id,parcel);
      }
      const active=!p || p.view.facts.get(id).chapter===p.to && p.unclaimed.has(id);
      for(let i=0;i<parcel.length;i++){
        const a=parcel[i];
        [a.tx,a.ty,a.tr]=points[i];
        a.prev=parcel[points[i][3]];
        a.active=active;
        this.samples.push(a);
      }
    }
  }
  step(){
    const h=this.cell,grid=new Map(),pairs=[];
    for(const a of this.samples){
      a.px=a.x;a.py=a.y;
      const pull=a.active?.174:.30;
      a.x+=a.vx*.49+(a.tx-a.x)*pull;
      a.y+=a.vy*.49+(a.ty-a.y)*pull+(a.active?h*.009:0);
      a.r+=(a.tr-a.r)*.4;
      if(!a.active)continue;
      const key=Math.floor(a.x/h)+Math.floor(a.y/h)*1024;
      a.rho=a.near=0;
      for(let j=-1024;j<=1024;j+=1024)for(let i=-1;i<=1;i++){
        const bucket=grid.get(key+i+j);
        if(!bucket)continue;
        for(const b of bucket){
          const dx=b.x-a.x,dy=b.y-a.y,d2=dx*dx+dy*dy;
          if(d2>=h*h||d2<.00001)continue;
          const d=Math.sqrt(d2),q=1-d/h,q2=q*q;
          a.rho+=q2;b.rho+=q2;
          a.near+=q*q2;b.near+=q*q2;
          pairs.push(a,b,dx/d,dy/d,q);
        }
      }
      if(!grid.has(key))grid.set(key,[]);
      grid.get(key).push(a);
    }
    for(let i=0;i<pairs.length;i+=5){
      const a=pairs[i],b=pairs[i+1],q=pairs[i+4];
      const pressure=(a.rho+b.rho-3.7)*.011;
      const near=(a.near+b.near)*.018;
      const cohesion=.027*(1-q);
      const delta=h*q*Math.min(.046,pressure+q*near-cohesion);
      const dx=pairs[i+2]*delta,dy=pairs[i+3]*delta;
      a.x-=dx;a.y-=dy;b.x+=dx;b.y+=dy;
    }
    for(const a of this.samples){a.vx=a.x-a.px;a.vy=a.y-a.py;}
  }
}
