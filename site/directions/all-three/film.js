// Each node rides the wire plane, with six springs carrying the transverse wave at 120 Hz.
const N=42, count=(N+1)*(N+2)/2;
const triangles=[], nodes=[];
for (let i=0;i<=N;i++) for(let j=0;j<=i;j++){
  const k=i*(i+1)/2+j, a=1-i/N, b=(i-j)/N, c=j/N;
  const rim=i===N || j===0 || j===i;
  const around=rim?[]:[k-1,k+1,k-i-1,k-i,k+i+1,k+i+2];
  nodes.push({k,a,b,c,around,rim,belly:Math.pow(27*a*b*c,.62)});
  if(i<N) {
    triangles.push(k,k+i+1,k+i+2);
    if(j<i) triangles.push(k,k+i+2,k+1);
  }
}
const elements=new Uint16Array(triangles);
export class Sheet {
  constructor(id) {
    this.id=id;
    this.z=new Float32Array(count);
    this.v=new Float32Array(count);
    this.wet=new Uint8Array(count);
    this.vertices=new Float32Array(count*9);
    this.xy=new Float32Array(count*2);
  }
  step({p,water,span}, touch, rear) {
    const {z,v,wet}=this;
    for(const {k,a,b,c,around,rim,belly} of nodes) {
      const x=p[0].x*a+p[1].x*b+p[2].x*c, y=p[0].y*a+p[1].y*b+p[2].y*c;
      if(rim) continue;
      const submerged=y>=water;
      if(wet[k] && !submerged) v[k]+=.025;
      wet[k]=Number(submerged);
      let tension=0;
      for (const n of around) tension+=z[n]-z[k];
      const d=touch ? ((x-touch.x)**2+(y-touch.y)**2)/(span*span*.033) : 0;
      const force=touch ? Math.exp(-d)*touch.power : 0;
      const target=belly*(rear?.14:.065)+force*.69;
      v[k]=(v[k]+.158*tension+.009*(target-z[k])-(submerged?.12:0)*z[k])*(submerged?.66:.934);
    }
    for(const {k} of nodes) z[k]+=v[k];
  }
  project({p,span,water},stretch) {
    const {z,vertices:out,xy}=this;
    // A close lens enlarges the slope just before the wire. Rim points stay pinned.
    const cx=(p[0].x+p[1].x+p[2].x)/3, cy=(p[0].y+p[1].y+p[2].y)/3;
    for(const {k,a,b,c,belly} of nodes) {
      const x=p[0].x*a+p[1].x*b+p[2].x*c, y=p[0].y*a+p[1].y*b+p[2].y*c;
      const lens=1+stretch*belly*1.38+z[k]*.46;
      xy[2*k]=cx+(x-cx)*lens;
      xy[2*k+1]=cy+(y-cy)*(lens-stretch*belly*.46)+stretch*belly*span*.034;
    }
    for(const {k,a,b,c,around,belly} of nodes) {
      const offset=k*9;
      let nx=0,ny=0;
      for(const n of around){
        nx+=(xy[2*n]-xy[2*k])*(z[k]-z[n]);
        ny+=(xy[2*n+1]-xy[2*k+1])*(z[k]-z[n]);
      }
      const unit=N*N/span*.36;
      out[offset]=xy[2*k]; out[offset+1]=xy[2*k+1];
      out[offset+2]=z[k]+belly*stretch*.25;
      out[offset+3]=a; out[offset+4]=b; out[offset+5]=c;
      out[offset+6]=nx*unit; out[offset+7]=ny*unit;
      out[offset+8]=Math.max(0,1-Math.abs(water-xy[2*k+1])/(span*.16));
    }
    return out;
  }
}
const vs=`#version 300 es
in vec3 point;
in vec3 weights;
in vec3 slopes;
uniform vec2 box;
out vec3 bary, normalWet, pos;
void main(){
  pos=point;
  bary=weights;
  normalWet=slopes;
  gl_Position=vec4(point.x*2./box.x-1., 1.-2.*point.y/box.y, -point.z*.72, 1.);
}`;
const fs=`#version 300 es
precision highp float;
in vec3 bary,normalWet,pos;
uniform float back,press;
uniform vec2 box;
out vec4 color;
void main(){
  vec2 q=vec2(bary.z-bary.y,1.-bary.x);
  vec3 n=normalize(vec3(normalWet.xy+vec2(q.x,q.y-.6)*.55,1.));
  vec3 eye=normalize(vec3((box*.5-pos.xy)/box.y,1.12));
  float angle=clamp(dot(n,eye),.0,1.);
  float edge=min(bary.x,min(bary.y,bary.z));
  float r=length((q-vec2(.06,.7))*vec2(.79,1.15));
  float swirl=3.3*exp(-11.*dot(q-vec2(.29,.76),q-vec2(.29,.76)))
             -2.3*exp(-17.*dot(q-vec2(-.38,.69),q-vec2(-.38,.69)));
  vec2 v=q+vec2(sin(swirl*1.25+q.y*12.+3.*q.x),cos(q.x*9.+swirl*1.6))*.035;
  float flow=sin(v.y*14.+v.x*5.+swirl*2.+pos.z*9.);
  float lace=sin(32.*v.y+7.*v.x+swirl*6.+flow*1.7);
  float drainage=pow(max(q.y,0.),3.)*.88+.29*flow+.09*lace+.09*sin(v.x*8.+v.y*18.);
  float nm=361.+199.*drainage+pos.z*210.+123.*normalWet.z+363.*exp(-edge*21.)+back*125.;
  // Round trip optical path through water with one phase reversal.
  float path=2.*nm*sqrt(1.33*1.33-1.+angle*angle);
  vec3 waves=.5-.5*cos(6.283185*path/vec3(660.,539.,447.));
  vec3 pearl=mix(vec3(.26,.52,.87),vec3(1.,.99,.81),waves);
  pearl+=vec3(.28,-.10,.12)*(waves.r-waves.g);
  pearl=mix(pearl,vec3(.24,1.,.92),waves.g*waves.b*(1.-waves.r)*.85);
  float fres=pow(1.-angle,1.45);
  float light=dot(n,normalize(vec3(-.49,-.47,1.)));
  float gleam=smoothstep(.975,1.,light)+.72*smoothstep(.957,.999,dot(n,normalize(vec3(.68,.33,.6))));
  float line=abs(.34-r+.038*flow+.05*n.y);
  pearl+=.18*gleam+.35*exp(-line*190.)+.32*exp(-edge*170.);
  pearl+=fres*.16;
  float pool=smoothstep(.0,.19,edge);
  // The border thickens on the bend. Let light through to the metal behind it.
  float white=press*.68*smoothstep(.10,.22,edge)*(1.-smoothstep(.24,.54,r));
  vec3 lightBox=reflect(-eye,n);
  float strip=1.-smoothstep(.006,.035,abs(lightBox.x+.41+lightBox.y*.34));
  float rim=1.-smoothstep(.014,.065,edge);
  pearl+=.46*strip*press+.18*rim;
  pearl=mix(pearl,vec3(1.,.985,.865),max(white,pool*.32));
  color=vec4(pearl,clamp(.96-.19*pool-.13*press+.09*fres+back*.05,.38,.99));
}`;

export function surface(canvas,onLoss) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true});
  if(!gl) return null;
  let valid=true;
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault(); valid=false; onLoss()});
  const program=gl.createProgram();
  for(const [kind,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
    const s=gl.createShader(kind);
    gl.shaderSource(s,source);
    gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) {
      console.warn(gl.getShaderInfoLog(s));
      return null;
    }
    gl.attachShader(program,s);
    gl.deleteShader(s);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    console.warn(gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  const field=name=>gl.getUniformLocation(program,name);
  const box=field('box'), back=field('back'), press=field('press');
  const points=gl.createBuffer(), indices=gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,elements,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,points);
  ['point','weights','slopes'].forEach((name,i)=>{
    const idx=gl.getAttribLocation(program,name);
    gl.vertexAttribPointer(idx,3,gl.FLOAT,false,36,i*12);
    gl.enableVertexAttribArray(idx);
  });
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  return {
    paint(layers,w,h,stretch) {
      if(!valid) return;
      const ratio=Math.min(devicePixelRatio,2,4096/w,4096/h);
      if(canvas.width!==Math.round(w*ratio) || canvas.height!==Math.round(h*ratio)) {
        canvas.width=Math.round(w*ratio);
        canvas.height=Math.round(h*ratio);
        gl.viewport(0,0,canvas.width,canvas.height);
      }
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(box,w,h);
      for(let i=layers.length-1;i>=0;i--) {
        const {mesh,geom}=layers[i];
        gl.clear(gl.DEPTH_BUFFER_BIT);
        const bend=i?0:stretch;
        gl.uniform1f(back,i);
        gl.uniform1f(press,bend);
        gl.bufferData(gl.ARRAY_BUFFER,mesh.project(geom,bend),gl.DYNAMIC_DRAW);
        // A fold can cover the same pixel twice. Only shade the surface nearest the eye.
        gl.depthFunc(gl.LESS);
        gl.colorMask(false,false,false,false);
        gl.drawElements(gl.TRIANGLES,elements.length,gl.UNSIGNED_SHORT,0);
        gl.colorMask(true,true,true,true);
        gl.depthFunc(gl.EQUAL);
        gl.drawElements(gl.TRIANGLES,elements.length,gl.UNSIGNED_SHORT,0);
      }
    },
    close(){
      valid=false;
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.deleteBuffer(points); gl.deleteBuffer(indices); gl.deleteProgram(program);
    }
  };
}
