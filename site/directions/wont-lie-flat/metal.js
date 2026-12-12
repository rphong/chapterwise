// Each instance is a pair of cross sections. Join them along the spring or sweep
// out a single hinged tab. The round and annular profiles share the same light.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 ends;
layout(location=1) in vec4 sides;
layout(location=2) in vec4 style;
uniform vec2 size;
out vec2 uv;
flat out vec4 ink;
void main(){
  vec2 q=vec2(float(gl_VertexID/2),float(gl_VertexID%2));
  uv=q*2.-1.;
  ink=style;
  vec2 p=mix(ends.xy,ends.zw,q.x)+mix(sides.xy,sides.zw,q.x)*uv.y;
  gl_Position=vec4(p/size*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
flat in vec4 ink;
out vec4 pixel;
float gauss(float a,float b) { return exp(-a*a*b); }
void main(){
  vec3 brass=vec3(1.,.73,.265), pearl=vec3(.94,1.,.98);
  float u=uv.y, r=length(uv);
  vec3 col;
  float a=ink.y;
  if(ink.x<.5){
    col=vec3(.003,.041,.023); a*=gauss(u,4.);
  }else if(ink.x<1.5){
    float d=clamp(ink.z,-1.,1.);
    float k=sqrt(max(0.,1.-u*u));
    vec3 base=mix(pearl,brass,ink.w);
    col=base*(.25+.62*k-.28*u*d)+.26*gauss(u+.32*d,18.)+vec3(.36,.31,.16)*gauss(u-.84,120.);
    a*=1.-smoothstep(.89,1.,abs(u));
  }else if(ink.x<2.5){
    float l=dot(uv,vec2(-.4,-.9));
    col=mix(vec3(.12,.074,.009),brass,.57+.54*sin(20.*r)*l+.36*sin(35.*r));
    col+=gauss(r-.76,380.)*.52+gauss(r-.54,700.)*.36;
    if(r<.48) col=vec3(.01,.047,.034);
    a*=1.-smoothstep(.92,1.,r);
  }else{
    vec3 base=mix(vec3(.80,.70,.43),vec3(.99,.79,.28),ink.z);
    col=base*(.76+.24*cos(uv.x*2.1)-.11*u+.19*ink.w);
    if (abs(uv.x)>.87) col*=.61;
    if (abs(uv.y)<.027) col*=.67;
    col+=.19*gauss(uv.y+.91,150.);
  }
  pixel=vec4(col,a);
}`

export class Metal {
  constructor(canvas,fail) {
    const gl=this.gl=canvas.getContext('webgl2',{antialias:true,alpha:true,preserveDrawingBuffer:true,depth:false})
    if (!gl) throw Error('No graphics')
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail()})
    const program=this.program=gl.createProgram()
    for (const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(kind)
      gl.shaderSource(shader,src)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program,shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    this.size=gl.getUniformLocation(program,'size')
    this.buffer=gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer)
    for(let i=0;i<3;i++){
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,i*16)
      gl.vertexAttribDivisor(i,1)
    }
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    this.data=[]
  }
  pin(x,y,r,opacity) {
    this.data.push(x-r,y,x+r,y,0,r*.8,0,r*.8,2,opacity,0,0)
  }
  tab(x,y,w,h,slope,reviewed,rise,phase) {
    const skew=-w*(.045+.26*rise)
    this.data.push(x-w,y-w*slope,x+w,y+w*slope,skew,h,skew,h,3,1,+reviewed,rise)
    if(phase){
      const angle=phase*Math.PI/6
      const up=Math.cos(angle)*Math.sign(phase)
      const shift=Math.sin(angle)*h*.28,dy=up*h/2
      this.data.push(x-w+shift,y-w*slope+dy,x+w+shift,y+w*slope+dy,shift,dy,shift,dy,
        3,1,+(up<0),-.7+.9*Math.abs(up))
    }
  }
  pipe(points,r,opacity,shadow,gold=false) {
    let nx,ny
    for (let i=0;i<points.length;i++) {
      const p=points[Math.max(0,i-1)], q=points[Math.min(points.length-1,i+1)]
      const len=Math.hypot(q.x-p.x,q.y-p.y)||1
      const x=shadow?0:(p.y-q.y)/len, y=shadow?1:(q.x-p.x)/len
      const width=shadow?r*(1.1+2*Math.sin(i*Math.PI/(points.length-1))):r
      const a=points[i]
      const dy=shadow?r*1.4:0
      if(i) this.data.push(p.x,p.y+dy,a.x,a.y+dy,nx,ny,x*width,y*width,shadow?0:1,opacity,y+.34*x,+gold)
      nx=x*width
      ny=y*width
    }
  }
  draw(w,h) {
    const gl=this.gl
    gl.viewport(0,0,gl.canvas.width,gl.canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.uniform2f(this.size,w,h)
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(this.data),gl.DYNAMIC_DRAW)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,this.data.length/12)
    this.data.length=0
  }
  dispose(){
    const gl=this.gl
    gl.deleteBuffer(this.buffer)
    gl.deleteProgram(this.program)
  }
}

// Fixed step damped springs with pinned ends and a bend force from neighbouring nodes.
export class Staple {
  constructor(){this.nodes=[]}
  solve(target,steps) {
    if (this.nodes.length!==target.length) this.nodes=target.map(p=>({...p,vx:0,vy:0}))
    const chain=this.nodes, n=chain.length-1
    Object.assign(chain[0],target[0])
    Object.assign(chain[n],target[n])
    for(let k=0;k<steps;k++){
      for(let i=1;i<n;i++){
        const a=chain[i-1],p=chain[i],b=chain[i+1],goal=target[i]
        p.vx=.73*p.vx+.12*(goal.x-p.x)+.105*(a.x+b.x-2*p.x)
        p.vy=.73*p.vy+.12*(goal.y-p.y)+.105*(a.y+b.y-2*p.y)
      }
      for(let i=1;i<n;i++) {chain[i].x+=chain[i].vx;chain[i].y+=chain[i].vy}
    }
    return chain
  }
}
