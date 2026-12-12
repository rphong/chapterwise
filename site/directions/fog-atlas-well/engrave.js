// A depth pass through the five ledges, then the burin at display resolution.
// The projected distance d and the plate radius r are in mouth radii.
const vertex = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
const common = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 colour;
uniform sampler2D grain,air;
uniform vec2 size,centre;
uniform float radius,zoom,curl,focus,bands;
vec2 plate(){
  vec2 p=(uv*size-centre)/radius;
  return p*(1.+curl*focus)/(zoom+curl*length(p));
}
float noise(vec2 p){return texture(grain,p/256.).r;}
float fb(vec2 p){
  mat2 m=mat2(1.65,-1.28,1.28,1.65);
  float f=.52*noise(p); p=m*p;
  f+=.27*noise(p); p=m*p;
  f+=.14*noise(p); p=m*p;
  return f+.07*noise(p);
}
`;
const march = common+`
void main(){
  vec2 p=plate(); float r=length(p);
  vec2 dir=p/max(.001,r);
  float s=(1.-r)*bands/.92;
  float lip=fract(min(s,bands-.00001));
  float depth=clamp(1.-r,0.,1.);
  vec2 q=p*vec2(2.3,3.7);
  vec2 winds=vec2(fb(q),fb(q+6.2))-.5;
  vec2 rock=(p+.11*winds)*10.;
  float billow=fb(rock), curlNoise=fb(rock*2.7+5.);
  float body=0., glow=0., bank=0.;
  for(int i=0;i<14;i++){
    float t=(float(i)+.5)/14.;
    vec2 u=q+vec2(.62*t,-.91*t)+winds*1.27;
    float n=fb(u*1.75)+.16*noise(u*21.)-.08;
    float under=lip+.25*t*t+.55*(billow-.5)+.2*(n-.5);
    float ledge=smoothstep(.46,1.08,under)*smoothstep(.08,.26,t);
    float fog=smoothstep(.39,.72,n+.18*winds.y);
    float hit=mix(fog,.74*ledge+.26*fog,step(0.,s));
    float a=hit*.24*(1.-body);
    glow+=a*(1.-t);
    body+=a;
    bank+=fog*(1.-t)/7.;
  }
  float light=.5+.5*dot(dir,vec2(.56,.83));
  float wall=.016+.31*depth+.17*light+.27*body+.35*(billow-.5);
  float wind=fb(p*6.+dir*1.7+3.*winds);
  float crown=lip+.58*(wind-.5)+.28*(curlNoise-.5);
  wall+=.39*smoothstep(.15,.96,crown)-.08*glow;
  wall+=.18*smoothstep(.84,1.,lip)-.19*exp(-14.*abs(crown-.26));
  wall=mix(wall,.79+.34*(billow-.5),1.-smoothstep(.04,.118,r));
  wall-=.16*exp(-lip*7.);
  float mist=.04+.46*bank+.15*(billow-.5)+.2*body;
  float land=smoothstep(1.005,1.21,r);
  float outside=mist*land*(.04+.93*smoothstep(.17,.6,bank));
  colour=vec4(r>1.?outside:wall,billow,curlNoise,bank);
}`;
const cut = common+`
// Coverage of a cut with a continuously varying shoulder.
float ink(float phase,float width){
  float edge=max(.001,fwidth(phase));
  float c=clamp(.5+(.5*width-abs(fract(phase+.5)-.5))/edge,0.,1.);
  return mix(c,width,smoothstep(.44,1.,edge));
}
void main(){
  vec4 density=texture(air,uv);
  vec2 p=plate(); float r=length(p);
  float s=(1.-r)*bands/.92, lip=fract(min(s,bands-.0001));
  float tone=clamp(density.x,0.,1.);
  float b=density.y-.5, fine=density.z-.5;
  float unit=mix(69.,153.,smoothstep(180.,430.,radius));
  float grainA=noise(p*42.),grainB=noise(p*101.);
  float folds=.058*b+.018*fine+.0014*(grainA-.5);
  float t=atan(p.y,p.x);
  float surge=sin(8.*t+19.*r+3.*b)+.55*sin(15.*t-24.*r+2.*b)+.19*cos(37.*t+10.*r);
  folds+=.009*surge;
  folds*=smoothstep(.028,.24,r)*.85+.15;
  float inside=1.-smoothstep(1.,1.006,r);
  float arch=(r+folds*(.28+.72*sin(lip*3.14159)))*unit;
  // Outside the mouth longer courses follow the broken banks.
  float stream=(p.y+.36*p.x+sin(3.1*p.x+p.y)*.055+.072*b+.009*fine)*unit;
  float phase=mix(stream,arch,inside);
  float edge=min(lip,1.-lip);
  float ridge=1.-smoothstep(.0,.1,edge);
  float paper=clamp((r-1.)*.9,0.,.38);
  float dry=.17*(grainA-.5)+.12*(grainB-.5);
  float width=clamp(.89*tone+dry,0.,.92);
  // Finer cuts occupy the gaps that open as a ledge passes the eye.
  float reach=zoom*(1.+curl*focus)/pow(1.+curl*(focus-r),2.);
  float stroke=mix(ink(phase,width),ink(phase*2.,width),smoothstep(1.42,2.7,reach));
  stroke=mix(stroke,ink(phase*4.,width),smoothstep(3.,5.,reach));
  stroke=mix(stroke,ink(phase*8.,width),smoothstep(6.,10.,reach));
  float across=(p.x*.88-p.y*.54+folds*.5)*unit;
  float cross=mix(ink(across,.32),ink(across*3.,.34),smoothstep(1.8,5.,reach));
  float dash=clamp(.12+tone*2.55+dry*2.,0.,1.);
  float amount=(.16*tone+stroke*.78*dash);
  amount+=cross*.66*smoothstep(.55,.89,tone)*(1.-amount);
  // A narrow uncut crest beside the seam keeps the two shelves distinct.
  float fw=max(fwidth(s),.0001);
  float seam=clamp(.5+(.0065-edge)/fw,0.,1.);
  float high=1.-smoothstep(.0,.045+fw,lip);
  amount*=1.-high*.87*inside;
  amount=mix(amount,.86,seam*step(-fw,s)*step(s,bands-.5));
  float pit=smoothstep(.039,.087,r+.07*folds);
  amount=mix(.91-.24*ink((r+folds)*unit*3.,.3),amount,pit);
  vec3 sheet=vec3(245.,239.,223.)/255.;
  vec3 soot=mix(vec3(.077,.094,.115),vec3(.277,.306,.32),smoothstep(.3,1.35,r));
  vec3 result=mix(sheet,soot,clamp(amount,0.,1.));
  result=mix(vec3(1.),result,smoothstep(.020,.023,r+folds*.55));
  colour=vec4(result,1.);
}`;

export function press(canvas, flat, forceFlat) {
  const g=!forceFlat && canvas.getContext("webgl2",{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
  if (!g) return fallback(canvas,flat);
  let lost=false;
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();lost=true;fallback(canvas,flat).print(last,lastPlate);});
  function shader(type,src) {
    const s=g.createShader(type);
    g.shaderSource(s,src);g.compileShader(s);
    if(!g.getShaderParameter(s,g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(s));
    return s;
  }
  function program(src) {
    const p=g.createProgram();
    g.attachShader(p,shader(g.VERTEX_SHADER,vertex));
    g.attachShader(p,shader(g.FRAGMENT_SHADER,src));
    g.linkProgram(p);
    if(!g.getProgramParameter(p,g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p));
    g.useProgram(p);
    const loc=k=>g.getUniformLocation(p,k);
    g.uniform1i(loc("grain"),0);g.uniform1i(loc("air"),1);
    const size=loc("size"),centre=loc("centre");
    const keys=["radius","zoom","curl","focus","bands"].map(loc);
    return (v,P)=>{
      g.useProgram(p);
      g.uniform2f(size,v.w,v.h);g.uniform2f(centre,v.cx,v.h-v.cy);
      [v.R,v.zoom,v.curl,v.focus,P.bands.length].forEach((n,i)=>g.uniform1f(keys[i],n));
      g.drawArrays(g.TRIANGLES,0,3);
    };
  }
  const trace=program(march), engrave=program(cut);
  function texture(unit,mode) {
    const t=g.createTexture();
    g.activeTexture(g.TEXTURE0+unit);g.bindTexture(g.TEXTURE_2D,t);
    for(const key of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D,key,mode);
    for(const key of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D,key,g.LINEAR);
    return t;
  }
  texture(0,g.REPEAT);
  let rng=19351;
  const data=Uint8Array.from({length:256**2},()=> (rng=Math.imul(rng,1664525)+1013904223>>>0)>>>24);
  g.texImage2D(g.TEXTURE_2D,0,g.R8,256,256,0,g.RED,g.UNSIGNED_BYTE,data);
  const air=texture(1,g.CLAMP_TO_EDGE), buffer=g.createFramebuffer();
  let last,lastPlate;
  return {print(v,P) {
    last=v;lastPlate=P;
    if(lost) return fallback(canvas,flat).print(v,P);
    const scale=Math.min(2,devicePixelRatio,4096/Math.max(v.w,v.h));
    const w=Math.round(v.w*scale),h=Math.round(v.h*scale);
    const step=Math.min(1,Math.sqrt(410000/(v.w*v.h)));
    const rw=Math.round(v.w*step),rh=Math.round(v.h*step);
    g.bindFramebuffer(g.FRAMEBUFFER,buffer);
    if(canvas.width!==w || canvas.height!==h){
      canvas.width=w;canvas.height=h;
      g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,rw,rh,0,g.RGBA,g.UNSIGNED_BYTE,null);
      g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,air,0);
    }
    g.viewport(0,0,rw,rh);trace(v,P);
    g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,w,h);engrave(v,P);
  }};
}

export function fallback(canvas,flat) {
  canvas.hidden=true;flat.removeAttribute("hidden");document.documentElement.dataset.flat="1";
  return {print(v,P) {
    if (!v) return;
    const circles=[];
    for(const b of P.bands) {
      for(let j=0;j<26;j++) {
        const r=v.project(b.outer-(b.outer-b.inner)*j/26);
        if (r>v.w*3+v.h) continue;
        circles.push('<circle r="'+r+'" opacity="'+(j===0?.86:.07+j/45)+'" stroke-width="'+(j===0?1.3:1)+'"/>');
      }
    }
    flat.innerHTML='<g transform="translate('+v.cx+' '+v.cy+')" stroke="#384144" fill="none">'+circles.join("")+'</g>';
  }};
}
