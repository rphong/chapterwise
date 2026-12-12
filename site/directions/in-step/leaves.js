// One mesh, once per leaf. Across the spread the fore edge rotates about the
// gutter. Each strip further out trails the root angle. Vary the curl across
// the other axis too so the gripped corner is the last one down.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec2 uv;
uniform vec2 size;
uniform vec4 book;
uniform float stroke;
uniform int count;
out vec2 paper;
out float light;
void main(){
  float i=float(gl_InstanceID), n=float(count);
  float rank=(i+.5)/n;
  float phase=clamp((stroke-.44*rank)/.56,0.,1.);
  float a=mix(.045,3.105,phase);
  if(count==1) a+=1.29*sin(a);
  float s=uv.x, b=uv.y;
  float bend=sin(a);
  float angle=a+bend*(.47*(1.-s)-.18*b);
  vec2 p=vec2(.551,.795);
  p+=vec2(.263*s*cos(angle),-.60*s*sin(angle));
  p+=vec2((.027+.018*bend)*b,-(.38-.24*bend)*b);
  p.y-=.055*sin(s*3.14159)+.026*sin(5.*s)*b;
  vec2 xy=book.xy+p*book.zw;
  gl_Position=vec4((xy/size*2.-1.)*vec2(1.,-1.),0.,1.);
  paper=uv;
  light=.76+.21*abs(cos(angle-.24))+.085*sin(4.0*s)-.18*b+.09*s;
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 paper;
in float light;
out vec4 color;
void main(){
  float s=paper.x, b=paper.y;
  vec3 cream=vec3(1.,.982,.85), ink=vec3(.036,.114,.35);
  vec3 c=mix(vec3(.51,.56,.76),cream,smoothstep(0.,.83,s));
  c*=light+.16*smoothstep(.89,1.,s);
  float lines=step(.94,fract(b*10.))*step(.26,s)*step(s,.86)*step(.1,b)*step(b,.89);
  c=mix(c,ink,lines*.25);
  float edge=min(min(1.-s,.36*b),.36*(1.-b));
  c=mix(ink,c,smoothstep(.001,.009,edge));
  if(s>.972 && s<.992)c=vec3(1.,.95,.61);
  color=vec4(c,1.);
}`;

export function createPress(canvas,lost){
  const g=canvas.getContext('webgl2',{alpha:true,antialias:true,depth:false,preserveDrawingBuffer:true});
  if(!g) return null;
  const onLoss=e=>{e.preventDefault();lost()};
  canvas.addEventListener('webglcontextlost',onLoss);
  const program=g.createProgram();
  for(const [type,source] of [[g.VERTEX_SHADER,vertex],[g.FRAGMENT_SHADER,fragment]]){
    const shader=g.createShader(type);
    g.shaderSource(shader,source);
    g.compileShader(shader);
    if(!g.getShaderParameter(shader,g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(shader));
    g.attachShader(program,shader);
    g.deleteShader(shader);
  }
  g.linkProgram(program);
  if(!g.getProgramParameter(program,g.LINK_STATUS)) throw Error(g.getProgramInfoLog(program));
  g.useProgram(program);
  const mesh=[];
  for(let i=0;i<40;i++)for(let j=0;j<8;j++)
    for(const [x,y] of [[0,0],[1,0],[1,1],[1,1],[0,1],[0,0]]) mesh.push((i+x)/40,(j+y)/8);
  const buffer=g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER,buffer);
  g.bufferData(g.ARRAY_BUFFER,new Float32Array(mesh),g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0,2,g.FLOAT,false,0,0);
  const u=Object.fromEntries(['size','book','count','stroke'].map(name=>[name,g.getUniformLocation(program,name)]));
  return {
    draw(books,phase){
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h)return;
      const scale=Math.min(devicePixelRatio,2,4096/w,4096/h);
      const x=Math.floor(w*scale),y=Math.floor(h*scale);
      if(canvas.width!==x||canvas.height!==y){canvas.width=x;canvas.height=y}
      g.viewport(0,0,x,y);
      g.clear(g.COLOR_BUFFER_BIT);
      if(!phase) return;
      g.uniform2f(u.size,w,h);
      g.uniform1f(u.stroke,phase);
      for(const r of books){
        if(!r.leaves)continue;
        g.uniform4f(u.book,r.x,r.y,r.w,r.h);
        g.uniform1i(u.count,r.leaves);
        g.drawArraysInstanced(g.TRIANGLES,0,mesh.length/2,r.leaves);
      }
    },
    close(){
      canvas.removeEventListener('webglcontextlost',onLoss);
      g.deleteBuffer(buffer);
      g.deleteProgram(program);
      g.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
}

// Seed the noise to give successive leaves the same rustle on the return stroke.
export class Rustle {
  start(){
    if(!window.AudioContext)return false;
    this.ctx=new AudioContext();
    this.ctx.resume();
    const rate=this.ctx.sampleRate;
    this.paper=this.ctx.createBuffer(1,Math.round(rate*.088),rate);
    const noise=this.paper.getChannelData(0);
    let seed=197,prev=0;
    for(let i=0;i<noise.length;i++){
      seed=seed*16807%2147483647;
      const v=seed/2147483647-.5, t=i/noise.length;
      noise[i]=(v-prev*.7)*Math.sin(Math.PI*t)**.45*Math.exp(-3*t)*.14;
      prev=v;
    }
    return true;
  }
  play(i,delay){
    if(!this.ctx)return;
    const s=this.ctx.createBufferSource();
    s.buffer=this.paper;
    s.playbackRate.value=.83+(i*19%11)*.035;
    s.connect(this.ctx.destination);
    s.start(this.ctx.currentTime+delay);
  }
  close(){this.ctx?.close();this.ctx=null;this.paper=null}
}
