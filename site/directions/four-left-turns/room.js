import { inkTexture } from "./paper.js";

// A rectilinear camera with off-axis film. Intersect the first room, clip
// against the arch on the wall, then resume the same ray in one neighbour.
const vert = `#version 300 es
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(p*2.-1.,0.,1.);
}`;
const frag = `#version 300 es
precision highp float;
uniform vec2 size, eye, focus;
uniform float yaw, horizon, room, phase, selected, twin, beam, origin, phone;
uniform vec4 notches;
uniform sampler2D ink;
uniform vec4 exits, rooms, slots;
out vec4 color;
float sat(float x){return clamp(x,0.,1.);}

float noise(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float soft(float x){return x*x*(3.-2.*x);}
float wave(vec2 p){
  vec2 c=floor(p), f=fract(p);
  return mix(mix(noise(c),noise(c+vec2(1,0)),soft(f.x)),mix(noise(c+vec2(0,1)),noise(c+1.),soft(f.x)),soft(f.y));
}
vec3 sea=vec3(.024,.165,.34);
vec3 enamel(vec3 c, vec2 p, float amount, float pixel){
  vec2 cell=floor(p), a=fract(p), b=min(a,1.-a);
  float m=min(b.x,b.y), v=noise(cell);
  float joint=(1.-smoothstep(.005,.009+pixel,m));
  float shine=exp(-65.*abs(min(a.x,1.-a.y)-.024));
  float shade=exp(-70.*abs(min(1.-a.x,a.y)-.02));
  float glaze=(v-.5)*.056+.033*(wave(p*3.2)-.5)+.02*(wave(p*18.)-.5);
  float detail=.22*shine-.12*shade+glaze;
  return mix(c+detail*amount,mix(c,sea,.48),amount*joint*.58);
}
float plane(vec2 origin, vec2 ray, out vec2 normal, out int side){
  vec2 path=(sign(ray)-origin)/(ray+vec2(1e-8));
  if(path.x<path.y){normal=vec2(sign(ray.x),0);side=ray.x>0.?2:0;return path.x;}
  normal=vec2(0,sign(ray.y));side=ray.y>0.?1:3;return path.y;
}
float arch(float u,float h){
  vec2 a=vec2(u,max(0.,h-1.17)*1.45);
  return length(a)-.572;
}
vec3 gold=vec3(1.,.737,.305), coral=vec3(1.,.478,.295);
vec3 lining(float a,float h,float u,int d,vec3 tint){
  // Stepped cobalt archivolt with two polished fillets and a ribbed reveal.
  float f=a+.003;
  float x=clamp(f/.112,0.,1.);
  vec3 c=mix(vec3(.011,.068,.26),vec3(.077,.29,.69),x);
  float theta=atan(u,max(0.,h-1.17)*1.45+.00001);
  float arg=h>1.17?theta*.57:sign(u)*(.895+1.17-h);
  float joint=smoothstep(.42,.49,abs(fract(arg*9.+.5)-.5));
  c+=.07*noise(vec2(floor(arg*9.+.5),room))-.1*joint;
  c+=vec3(.12,.28,.29)*smoothstep(.039,.061,f);
  c*=1.-.44*smoothstep(.063,.085,f);
  if(f<.022)c=tint*vec3(1.,.97,.87)*(.74+.36*cos(290.*f));
  if(f>.031&&f<.044)c=vec3(.36,.84,.96)*(.8+.34*sin(f*570.));
  if(f>.091)c=mix(sea,vec3(.34,.83,.86),smoothstep(.091,.111,f));
  c+=.38*exp(-390.*abs(f-.054));
  if(f<0.){
    c=mix(sea,tint,.45+.23*sin(f*188.));
    
  }
  return c;
}
// Print in wall coordinates. Wrap its centre across the joint, including
// when the marked room is seen from a neighbouring portal.
vec3 stamp(vec3 c,vec2 hit,float h,float id){
  if(id!=origin||hit.x>-.51||hit.y<.51)return c;
  vec2 v=vec2(-(hit.x+hit.y),.615-h);
  v*=vec2(mix(1.62,1.21,phone),mix(1.39,2.11,phone));
  v=mat2(.94,.34,-.34,.94)*v;
  float alpha=textureLod(ink,.5+v,0.).a;
  return mix(c,vec3(.01,.2,.84),alpha);
}
vec3 wall(vec2 p,int d,float pixel){
  float u=p.x,h=p.y;
  float a=arch(u,h);
  bool open=exits[d]>.5;
  bool left=d==1||d==3;
  vec3 tint=left?gold:coral;
  float v=left?.0:1.;
  vec3 c=mix(vec3(.36,.803,.788),vec3(.75,.959,.855),v);
  c=mix(c,vec3(.92,1.,.905),.4*sat(h-.9));
  float edge=1.-abs(u);
  c*=.94+.06*smoothstep(0.,.32,edge)-.14*exp(-32.*edge)-.13*exp(-12.*h);
  c+=.074*wave(p*1.7+room);
  float stripe=h-.76*u+.08*v+.01*wave(p*12.);
  c+=vec3(.095,.092,.048)*(smoothstep(.22,.26,stripe)-smoothstep(.87,.9,stripe));
  c+=.09*exp(-15.*abs(edge-.009));
  if(open){
    c-=vec3(.18,.18,.12)*exp(-15.*max(0.,a-.11));
    c+=tint*.12*exp(-8.*max(0.,a-.11));
  }
  vec2 uv=p*vec2(6.,4.);
  c=enamel(c,uv,.84,pixel);
  if(h<.053)c=sea+.06+.13*cos(h*144.);
  if(h<.069&&h>.058)c=vec3(.9,1.,.84);
  if(open&&a<.109)c=lining(a,h,u,d,tint);
  return c;
}
vec3 rear(vec2 p,float h,int d,vec3 tint,float pix){
  float id=rooms[d];
  vec3 lit=mix(tint,vec3(1.,.996,.83),.71);
  float window=abs(p.x+.48*p.y-.18);
  float band=1.-smoothstep(.55,.585,window);
  vec3 c=mix(tint,lit,.68+.23*band);
  c+=.035*noise(vec2(id,2.));
  c-=vec3(.04,.147,.138)*exp(-12.*min(1.-abs(p.x),h));
  c=enamel(c,vec2(5.,4.)*vec2(p.x,h)+.2,.21,pix);
  return c;
}
vec3 floorTile(vec2 p,vec2 ray,float pix){
  vec2 b=abs(p);
  float edge=1.-max(b.x,b.y);
  vec3 c=mix(vec3(.069,.405,.536),vec3(.41,.81,.771),sat(edge*3.));
  vec2 tile=p*5.;
  vec2 a=abs(fract(tile)-.5);
  if(a.x+a.y>.855)c=mix(sea,c,.24);
  c=enamel(c,tile,.99,pix);
  return c;
}
void main(){
  vec2 uv=gl_FragCoord.xy/size;
  vec2 f=vec2(-cos(yaw),sin(yaw));
  vec2 ray=f+vec2(-f.y,f.x)*(uv.x-.5)/focus.x;
  float slope=(uv.y-1.+horizon)/focus.y;
  vec2 n; int d;
  float t=plane(eye,ray,n,d);
  vec2 p=eye+t*ray;
  float h=.68+t*slope;
  float u=dot(p,vec2(-n.y,n.x));
  float pix=clamp(t*4./size.y,.003,.073);
  bool floorHit=h<0.;
  float z=abs(h);
  float edge=arch(u,z);
  vec3 tint=(d==1||d==3)?gold:coral;
  vec3 c;
  if(exits[d]>.5&&edge<0.){
    vec2 through=p-2.*n;
    vec2 n2; int d2;
    float t2=plane(through+.00005*n,ray,n2,d2);
    vec2 p2=through+ray*t2;
    float h2=.68+(t+t2)*slope;
    if(floorHit)h2=-h2;
    vec2 farUV=vec2(dot(p2,vec2(-n2.y,n2.x)),h2);
    c=stamp(rear(farUV,h2,d,tint,pix),p2,h2,rooms[d]);
    if(h2<0.) {
      vec2 fp=through+ray*(-.68/slope-t);
      c=enamel(tint+.045,fp*5.,.7,pix);
    }
    // Finite thickness. Clip the ray again at the back of the opening.
    float span=.066/max(.12,dot(ray,n));
    float u2=u+dot(ray,vec2(-n.y,n.x))*span;
    float lip=arch(u2,z+span*slope);
    c+=vec3(.17,.185,.073)*exp(-5.*abs(edge));
    c-=vec3(.047,.09,.05)*smoothstep(1.19,1.52,z);
    if(lip>.0)c=lining(edge,z,u,d,tint);
    if(edge>-.012)c=mix(c,vec3(1.,.985,.77),.7);
    if(float(d)==selected||float(d)==twin)c+=.16*beam*(1.-smoothstep(.0,.21,-edge));
  }else c=stamp(wall(vec2(u,z),d,pix),p,z,room);
  if(floorHit){
    vec2 fp=eye+ray*(-.68/slope);
    vec3 tile=floorTile(fp,ray,pix);
    float inway=1.-smoothstep(.51,.59,abs(u));
    float lit=inway*exits[d];
    c=mix(tile,c,.21+.28*lit);
    c+=tint*lit*(.12+.19*exp(-4.*(-h)));
    if((d==1||d==3)&&slots[d]>.0&&exits[d]>.5){
      float j=1.-dot(n,fp);
      float k=slots[d];
      float travel=float(d)==selected||float(d)==twin?phase:0.;
      float span=min(.24,k*.039);
      float rib=j/ span*k+travel;
      if(j<span&&abs(dot(fp,vec2(-n.y,n.x)))<.559){
        float notch=abs(floor(rib)+1.-notches[d]);
        vec3 b=mix(sea,notch<.1?vec3(.09,.35,1.):gold,.63+.37*sin(rib*6.283));
        c=mix(c,b,.85);
      }
    }
  }
  float grain=(noise(gl_FragCoord.xy)-.5)*.053;
  color=vec4(c+grain,1.);
}`;

export function graphics(canvas, failed) {
  const gl=canvas.getContext("webgl2",{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
  if (!gl) return null;
  canvas.addEventListener("webglcontextlost", event => {event.preventDefault();failed();});
  const program=gl.createProgram();
  for (const [type,src] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,inkTexture());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const loc=key=>gl.getUniformLocation(program,key);
  const num=(k,n)=>gl.uniform1f(loc(k),n);
  const vec=(k,x,y)=>gl.uniform2f(loc(k),x,y);
  const four=(k,v)=>gl.uniform4fv(loc(k),v);
  const code=f=>f?f.chapter*10000+f.order:0;
  return (walk,phone)=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const scale=Math.min(devicePixelRatio,2,4096/w,4096/h,Math.sqrt(1650000/(w*h)));
    const W=Math.floor(w*scale),H=Math.floor(h*scale);
    if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
    gl.viewport(0,0,W,H);
    const pose=walk?.pose()??{angle:.5,x:0,z:0,corner:1};
    const {x,z,corner,at}=pose, yaw=pose.angle*Math.PI/2;
    const back=(1-Math.max(Math.abs(x),Math.abs(z)))*(.55+.44*corner);
    const exits=walk?walk.book.rooms.get(at.id).exits:[null,null,null,null];
    vec("size",W,H);
    vec("eye",x+Math.cos(yaw)*back,z-Math.sin(yaw)*back);
    num("yaw",yaw);
    num("horizon",.558+(1-corner)*(phone?.078:0));
    num("origin",walk?code(walk.start):-1);
    num("phone",phone?1:0);
    vec("focus",.55*corner+(phone?1.08:.62)*(1-corner),.568*corner+(1-corner)*(phone?.4:.6));
    num("room",code(at));
    four("exits",exits.map(e=>e?1:0));
    four("rooms",exits.map(code));
    const files=exits.map((e,d)=>e&&d%2?walk.book.interval(at,d):null);
    four("slots",files.map(s=>s?s.strip.length:0));
    four("notches",files.map(s=>s?.marks.length?s.marks[0]:-1));
    const s=walk?.step;
    num("selected",s?s.d:-1);
    num("twin",s?exits.findIndex((e,d)=>d!==s.d&&e===s.to):-1);
    num("beam",s?Math.sin(Math.PI*s.pos/s.distance):0);
    num("phase",s?-s.pos:0);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.flush();
  };
}

