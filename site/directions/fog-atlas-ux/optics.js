import { theme } from "./theme.js";

// World-space fog, printed. Density is noise fixed in the world; the light of the stars is a world-space grid
// baked once per chapter at base power. The march lays down ink: banks take ink, their tops lit from above take
// less, and a star's light clears and warms the paper around it. It also records how much fog lies in front of
// each depth ring. The composite engraves that tone as fine wavy hatching at full resolution and draws the rings
// inside the volume. Nothing here reads the selection: hover, selection and search only change the per-light
// boost and the tie samples drawn on top. The fog is drawn at one quality per device and reused at rest.
const S = theme.scene;
const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(",")})`;
const f = (x) => Number(x).toFixed(4);
const common = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
uniform vec3 cam;
uniform vec2 screen;
uniform float focal, aspect, scale;
uniform sampler3D fog, glowA, glowB;
uniform float glowMix;
uniform vec3 gridLo, gridHi;
const vec3 fogScale=${v3(S.fog.scale)};
const float fogFloor=${f(S.fog.floor)}, fogDensity=${f(S.fog.density)};
float grain(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float square(float x){return x*x;}
// One density for primary rays and for the light reaching each star. t: distance ahead of the lens.
float density(vec3 p,float t){
  vec3 q=p*fogScale+vec3(.53,.14,.031);
  q.y+=.095*sin(p.x*2.45+q.z*1.91)+.23*q.x;
  float swirl=textureLod(fog,q*.71,0.).r-.5;
  q.xy+=vec2(.35,-.29)*swirl;
  float f=textureLod(fog,q,0.).r;
  float detail=textureLod(fog,q*3.7,0.).r-.5;
  float bank=f+.47*swirl+.40*detail;
  float mass=smoothstep(.49,.84,bank);
  // Long banks running across the world, slowly turning with depth.
  float stream=.51+.49*cos(3.1*(p.y+.29*p.x)+1.3*sin(p.z*1.3+p.x*.9));
  float age=.8+.45*smoothstep(2.2,6.2,p.z);
  return (fogFloor+mass*mass*(.69+stream*2.1))*age*fogDensity*smoothstep(${f(S.fog.clear[0])},${f(S.fog.clear[1])},t);
}
float visibility(vec3 from,vec3 to,int count){
  vec3 ds=(to-from)/float(count);
  float optical=0.;
  for(int i=0;i<12;i++){
    if(i>=count) break;
    vec3 p=from+(float(i)+.5)*ds;
    optical+=density(p,p.z-cam.z);
  }
  return exp(-length(ds)*optical);
}
vec3 glow(vec3 p){
  vec3 g=(p-gridLo)/(gridHi-gridLo);
  vec3 a=textureLod(glowA,g,0.).rgb;
  if(glowMix<=0.) return a;
  return mix(a,textureLod(glowB,g,0.).rgb,glowMix);
}
`;
const triangle = `#version 300 es
out vec2 tex;
void main(){
  tex=vec2((gl_VertexID<<1)&2, gl_VertexID&2);
  gl_Position=vec4(tex*2.-1.,0.,1.);
}`;
const march = common + `
uniform int steps;
uniform float near, far;
uniform vec4 ringZ;
in vec2 tex;
layout(location=0) out vec4 pixel;
layout(location=1) out vec4 front;
void main(){
  vec2 uv=vec2(tex.x,1.-tex.y);
  vec3 dir=vec3((uv.x-.5)*aspect/focal,(uv.y-.5)/focal,1.);
  // A fixed per-pixel offset: the same picture every frame for the same pose.
  float jitter=grain(gl_FragCoord.xy);
  float dz=(far-near)/float(steps), ds=dz*length(dir);
  float ink=0., warm=0., shade=0.;
  float T=1.;
  vec4 ahead=ringZ-cam.z, ringT=vec4(-1.);
  for(int i=0;i<64;i++){
    if(i>=steps || T<.02) break;
    float t=near+(float(i)+.3+.4*jitter)*dz;
    // The fog in front of each ring: the transmittance at the first sample past it.
    vec4 past=step(ahead,vec4(t))*step(ringT,vec4(-.5));
    ringT=mix(ringT,vec4(T),past);
    vec3 p=cam+t*dir;
    float sigma=density(p,t);
    float absorb=1.-exp(-sigma*ds);
    vec3 q=p*fogScale+vec3(.53,.14,.031);
    // How open the air is just above this point, and where the top light falls: lit tops take less ink.
    float sky=exp(-2.4*smoothstep(.45,.86,textureLod(fog,(q+vec3(-.03,-.085,.016)),0.).r));
    float open=smoothstep(.40,.80,textureLod(fog,p*vec3(.055,.085,.05)+vec3(.21,.67,.43),0.).r);
    float lit=clamp(sky*sky*(.3+.95*open),0.,1.);
    vec3 g=glow(p);
    float cleared=clamp(g.r*${f(S.fog.clearing)},0.,1.);
    float here=(1.-${f(S.fog.lift)}*lit)*(1.-cleared)*(1.-${f(S.fog.past)}*smoothstep(2.6,7.,p.z))*(.55+.6*smoothstep(.15,1.1,sigma));
    float a=T*absorb;
    ink+=a*here;
    shade+=a*(1.-lit)*(1.-cleared);
    warm+=a*g.g;
    T*=1.-absorb;
  }
  ringT=mix(ringT,vec4(T),step(ringT,vec4(-.5)));
  pixel=vec4(1.-exp(-ink*${f(S.fog.ink * 1.35)}),1.-exp(-warm*3.),clamp(shade,0.,1.),1.);
  front=ringT;
}`;
const E = S.engraving, R = S.rings;
const finish = `#version 300 es
precision highp float;
uniform sampler2D air, front;
uniform vec3 cam;
uniform vec2 screen;
uniform float focal, aspect, scale, hatch, ringR;
uniform vec4 ringZ, ringA;
in vec2 tex;
out vec4 pixel;
float grain(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
// Coverage of a line of width w (in periods) centred on the integers, anti-aliased; thin lines grow lighter.
float lineCov(float ph,float w){
  float aa=max(fwidth(ph),1e-4);
  float d=abs(fract(ph+.5)-.5);
  return clamp((.5*w-d)/aa+.5,0.,1.)*clamp(w/aa,0.,1.);
}
float band(float x,float half_,float fw){ return clamp((half_-abs(x))/fw+.5,0.,1.); }
void main(){
  vec2 uv=vec2(tex.x,1.-tex.y);
  vec4 a=texture(air,tex);
  vec2 v=1.25/vec2(textureSize(air,0));
  vec4 avg=.25*(texture(air,tex+v)+texture(air,tex-v)+texture(air,tex+v*vec2(1.,-1.))+texture(air,tex-v*vec2(1.,-1.)));
  a=mix(a,avg,.3);
  float tone=a.r, warm=a.g, shade=a.b;
  vec2 dir=vec2((uv.x-.5)*aspect/focal,(uv.y-.5)/focal);
  // Engraving: wavy hatching on a plane that travels with the camera, so the lines pan with the fog.
  float D=3.;
  vec2 h=cam.xy+dir*D;
  float sp=hatch*D/(focal*screen.y);
  float wav=.030*sin(h.x*3.7+1.6*sin(h.y*2.9+h.x*.7))+.012*sin(h.y*8.3-h.x*2.2);
  float ph1=(h.y*.95+h.x*.31+wav)/sp;
  float ph2=(h.x*.80-h.y*.60+.6*wav)/(sp*1.12);
  float l1=lineCov(ph1,clamp(tone*1.02,0.,.68));
  float l2=lineCov(ph2,clamp((tone-${f(E.cross)})*1.5,0.,.55));
  vec3 lineC=mix(${v3(S.haze)},${v3(S.shade)},clamp(shade*1.2,0.,1.));
  // A pale wash, warmed by the stars' light, then the engraved lines over it.
  vec3 c=mix(${v3(S.paper)},${v3(S.wash)},${f(E.wash)}*tone);
  c=mix(c,${v3(S.warm)},clamp(warm,0.,1.)*${f(S.fog.warmth)}*(1.-.5*tone));
  c=mix(c,lineC,${f(E.line)}*l1);
  c=mix(c,lineC,${f(E.line * 0.8)}*l2);
  // The depth rings: graduated circles on planes of fixed depth, dimmed by the fog in front of them.
  vec4 seen=texture(front,tex);
  float ringInk=0.;
  for(int i=0;i<4;i++){
    float z=ringZ[i];
    if(z<=0.) continue;
    float tr=z-cam.z;
    if(tr<.12) continue;
    vec2 p=cam.xy+dir*tr;
    float wpp=tr/(focal*screen.y);
    float r=length(p);
    float d=(r-ringR)/wpp;
    float fw=max(fwidth(d),.05);
    float line=band(d,.55,fw)+.6*band(d+6.,.32,fw);
    float th=atan(p.y,p.x)*.15915494;
    float arc=6.2831853*r/wpp;
    float minor=band(abs(fract(th*72.+.5)-.5)*arc/72.,.38,fw)*clamp((d+6.)/fw+.5,0.,1.)*clamp((-d)/fw+.5,0.,1.);
    float major=band(abs(fract(th*12.+.5)-.5)*arc/12.,.5,fw)*clamp((d+11.)/fw+.5,0.,1.)*clamp((2.5-d)/fw+.5,0.,1.);
    float mark=clamp(line+.8*minor+major,0.,1.);
    ringInk=max(ringInk,mark*ringA[i]*seen[i]*smoothstep(.12,.85,tr));
  }
  c=mix(c,${v3(R.ink)},ringInk);
  c+=(grain(gl_FragCoord.xy)-.5)*${f(E.grain)};
  pixel=vec4(c,1.);
}`;
// Stars, tie samples and hairlines as ink. Pass 0 clears a little paper around each named star (a knockout,
// as on a printed chart); pass 1 lays the ink, multiplying the paper (blend: dst * (1 - src)).
const sources = common + `
layout(location=0) in vec3 point;
layout(location=1) in vec3 tangent;
layout(location=2) in vec4 props;  // world radius, power, warmth, kind: 0 star, 1 tie sample, 2 named star, 3 hairline
layout(location=3) in vec2 extra;  // star: mark (field.js KINDS), appear; tie: position along, group (0 chosen, 1 shown at once)
layout(location=4) in float boost; // hover, selection and search, per light; 1 for everything else
uniform float time, twinkle, reveal;
out vec3 tint;
out vec4 sizes;
out float knock;
flat out float kind;
flat out float shape;
const vec3 warmC=${v3(S.lights.warm)}, coolC=${v3(S.lights.cool)}, blueC=${v3(S.lights.blue)};
void main(){
  kind=props.w;
  shape=(kind==0.||kind==2.)?extra.x:-1.;
  vec3 rel=point-cam;
  float d=rel.z;
  if(d<.1){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; sizes=vec4(0.); tint=vec3(1.); knock=0.; return; }
  vec2 projected=rel.xy*focal/d;
  gl_Position=vec4(projected*vec2(2./aspect,-2.),0.,1.);
  float F=screen.y*focal;
  float rad=max(.7,props.x*F/d*(kind==2.?.72:1.));
  float through=visibility(cam+normalize(rel)*.25,point,7);
  float cov=props.y*(kind==2.?mix(.42,1.,through):kind==3.?mix(.35,1.,through):through);
  cov*=smoothstep(.3,1.05,d);
  // Ink fades into the paper with distance.
  cov*=mix(1.,kind==2.?.58:.4,smoothstep(2.4,6.6,d));
  if(kind==0.||kind==2.) cov*=extra.y;
  knock=kind==2.?clamp(cov*min(boost,1.),0.,1.):0.;
  cov*=boost;
  tint=mix(coolC,warmC,props.z);
  if(kind==0.||kind==2.) tint=mix(tint,blueC,smoothstep(2.45,2.75,boost));
  if(kind==1.){
    float s=extra.x;
    bool shown=extra.y>.5;
    float front=(!shown && reveal<1.)?1.4*smoothstep(0.,1.,1.-(reveal-s)*10.):0.;
    cov*=shown?1.:step(s,reveal)*(1.+front);
    tint=shown?warmC:blueC;
    rad=clamp(rad,.75,1.5);
  }
  if(kind==3.) tint=warmC;
  float extent=kind==2.?rad*4.2+3.:(kind==1.?rad+1.5:rad*1.4+1.5);
  // Every kind but a character is an open mark of fixed construction, a little larger than a dot so that its
  // shape reads; open marks carry less ink, so they get a little more of it.
  float R=0.;
  if(shape>.5){
    R=clamp(rad*(kind==2.?.6:.7)*1.25+1.6,3.,kind==2.?6.4:4.8);
    extent=max(extent,R+2.5);
    cov=min(1.,cov*1.25);
  }
  gl_PointSize=clamp(2.*extent*scale,2.,246.);
  sizes=vec4(gl_PointSize*.5/scale,rad,R,cov);
}`;
const splat = `#version 300 es
precision highp float;
uniform int layer;
uniform float scale;
in vec3 tint;
in vec4 sizes;
in float knock;
flat in float kind;
flat in float shape;
out vec4 pixel;
// A fine engraved ray along one axis, tapering from about a pixel at the core to nothing at len.
float ray(float along,float across,float len){
  float t=clamp(along/len,0.,1.);
  float hw=mix(.62,.04,t);
  return clamp((hw-across)*scale+.5,0.,1.)*min(1.,2.*hw*scale)*(1.-smoothstep(.8,1.,t));
}
// Ink of a stroke of width w (CSS px) at distance e from its centre line.
float stroke(float e,float w){ return clamp((.5*w-abs(e))*scale+.5,0.,1.); }
// The mark of each kind but a character (field.js KINDS): 1 group, a ring of six dots round a dot, as an
// atlas marks a cluster; 2 place, an open square; 3 event, an open circle; 4 concept, an open diamond; 5 item,
// a solid triangle. p in CSS px from the centre, y down; R the mark's radius.
float mark(vec2 p,float R,float w){
  float d=length(p);
  if(shape<1.5){
    float a=atan(p.y,p.x),seg=1.0471976;
    float b=mod(a+seg*.5,seg)-seg*.5;
    vec2 q=vec2(cos(b),sin(b))*d-vec2(R,0.);
    return max(clamp((.95*w+.35-length(q))*scale+.5,0.,1.),clamp((.85*w+.25-d)*scale+.5,0.,1.));
  }
  if(shape<2.5){ vec2 a=abs(p); return stroke(max(a.x,a.y)-R*.82,w); }
  if(shape<3.5) return stroke(d-R,w);
  if(shape<4.5) return stroke((abs(p.x)+abs(p.y))*.7071-R*.78,w);
  // Equilateral triangle pointing up, filled.
  vec2 t=vec2(abs(p.x),-p.y+R*.32);
  float e=max(t.x*.8660+t.y*.5,-t.y)-R*.62;
  return clamp(-e*scale+.5,0.,1.);
}
void main(){
  if(kind==3.){
    if(layer==0) discard;
    pixel=vec4((1.-tint)*clamp(sizes.w*2.4,0.,1.),1.); return;
  }
  vec2 p=(gl_PointCoord*2.-1.)*sizes.x;
  float d=length(p), r=sizes.y;
  if(layer==0){
    if(kind!=2.) discard;
    float halo=1.-smoothstep(min(r*.9+1.,6.),min(r*1.9+3.,14.),d);
    pixel=vec4(${v3(S.paper)},halo*knock*.7);
    return;
  }
  float cov;
  if(kind==1.){
    cov=clamp((r-d)*scale+.5,0.,1.);
  } else if(shape>.5){
    cov=mark(p,sizes.z,kind==2.?1.15:.9);
  } else {
    // The ink dot stays small; a star near the eye is drawn as a dot in an engraved circle of its true size,
    // the way a star chart marks its brightest stars, rather than as a growing blot.
    float core=r*(kind==2.?.6:.7), cap=kind==2.?3.4:2.6;
    cov=clamp((min(core,cap)-d)*scale+.5,0.,1.);
    if(core>cap+1.5) cov=max(cov,clamp((.55-abs(d-core))*scale+.5,0.,1.)*min(1.,(core-cap-1.5)*.5));
    if(kind==2.){
      vec2 a=abs(p);
      float rays=max(ray(a.x,a.y,r*4.),ray(a.y,a.x,r*4.));
      vec2 b=abs(mat2(.7071,.7071,-.7071,.7071)*p);
      rays=max(rays,.75*max(ray(b.x,b.y,r*2.2),ray(b.y,b.x,r*2.2)));
      cov=max(cov,rays);
    }
  }
  pixel=vec4((1.-tint)*clamp(cov*sizes.w,0.,1.),1.);
}`;

function noiseVolume(n) {
  let state = 91734;
  const out = new Float32Array(n ** 3);
  for (let k = 4; k <= n; k *= 2) {
    const grid = Float32Array.from({ length: k ** 3 }, () => ((state = Math.imul(16807, state) >>> 0) / 4294967296 - 0.5));
    const a = new Uint16Array(n), b = new Uint16Array(n), w = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const d = i * k / n;
      a[i] = Math.floor(d); b[i] = (a[i] + 1) % k;
      const t = d - a[i]; w[i] = t * t * (3 - 2 * t);
    }
    const amp = 0.77 * (4 / k) ** 0.69;
    let j = 0;
    for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) {
      const i0 = (a[z] * k + a[y]) * k, i1 = (a[z] * k + b[y]) * k;
      const i2 = (b[z] * k + a[y]) * k, i3 = (b[z] * k + b[y]) * k;
      for (let x = 0; x < n; x++, j++) {
        const u = a[x], v = b[x], s = w[x], t = w[y];
        const l = (grid[i0 + u] * (1 - s) + grid[i0 + v] * s) * (1 - t) + (grid[i1 + u] * (1 - s) + grid[i1 + v] * s) * t;
        const h = (grid[i2 + u] * (1 - s) + grid[i2 + v] * s) * (1 - t) + (grid[i3 + u] * (1 - s) + grid[i3 + v] * s) * t;
        out[j] += amp * (l + (h - l) * w[z]);
      }
    }
  }
  return Uint8Array.from(out, (v) => Math.min(255, Math.max(0, 128 + 255 * v)));
}

// World-space grid of the light every star casts into the fog, at base power. Baked per chapter.
// Channels (theme.scene.lights.grid): red clears the haze, green warms the paper.
export const GRID = [64, 40, 48];
export function bakeGlow(sources, bounds) {
  const [X, Y, Z] = GRID;
  const lo = [-bounds.xmax - 0.5, -bounds.ymax - 0.5, Math.min(bounds.zmin, 2.05) - 0.7];
  const hi = [bounds.xmax + 0.5, bounds.ymax + 0.5, bounds.zmax + 0.8];
  const grid = new Float32Array(X * Y * Z * 3);
  const cell = [(hi[0] - lo[0]) / X, (hi[1] - lo[1]) / Y, (hi[2] - lo[2]) / Z];
  const G = S.lights.grid;
  for (const { p, r, strength, warm } of sources) {
    const t = [(p[0] - lo[0]) / cell[0] - 0.5, (p[1] - lo[1]) / cell[1] - 0.5, (p[2] - lo[2]) / cell[2] - 0.5];
    const rr = [r / cell[0], r / cell[1], r / cell[2]];
    const col = [G.warm[0] + G.warm[1] * warm, G.green[0] + G.green[1] * warm, G.blue[0] + G.blue[1] * warm];
    for (let c = Math.max(1, Math.floor(t[2] - rr[2])); c < Math.min(Z - 1, t[2] + rr[2] + 1); c++) {
      const z2 = ((c - t[2]) / rr[2]) ** 2;
      if (z2 >= 1) continue;
      for (let b = Math.max(1, Math.floor(t[1] - rr[1])); b < Math.min(Y - 1, t[1] + rr[1] + 1); b++) {
        const yz = z2 + ((b - t[1]) / rr[1]) ** 2;
        if (yz >= 1) continue;
        for (let a = Math.max(1, Math.floor(t[0] - rr[0])); a < Math.min(X - 1, t[0] + rr[0] + 1); a++) {
          const d = yz + ((a - t[0]) / rr[0]) ** 2;
          if (d >= 1) continue;
          const j = 3 * ((c * Y + b) * X + a), s = strength * (1 - d) ** 2;
          grid[j] += s * col[0]; grid[j + 1] += s * col[1]; grid[j + 2] += s * col[2];
        }
      }
    }
  }
  // Soft knee so a crowd of lights saturates gracefully.
  const bytes = new Uint8Array(X * Y * Z * 4);
  for (let i = 0, j = 0; i < grid.length; i += 3, j += 4) {
    for (let k = 0; k < 3; k++) bytes[j + k] = Math.round(255 * (1 - Math.exp(-grid[i + k] * 1.15)));
    bytes[j + 3] = 255;
  }
  return { bytes, lo, hi };
}

// Quality tiers: pixels in the fog target, and march steps. One is chosen per device at start.
const TIERS = [[56000, 20], [100000, 24], [165000, 28], [260000, 32], [400000, 36]];

export function renderer(canvas, fail, query) {
  if (query.get("gl") === "0") return null;
  const g = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!g || g.isContextLost()) return null;
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); fail("context lost"); });
  const program = (vs, fs) => {
    const p = g.createProgram();
    for (const [type, src] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) {
      const s = g.createShader(type);
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(s));
      g.attachShader(p, s);
      g.deleteShader(s);
    }
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p));
    const loc = {};
    for (let i = 0; i < g.getProgramParameter(p, g.ACTIVE_UNIFORMS); i++) {
      const { name } = g.getActiveUniform(p, i);
      loc[name] = g.getUniformLocation(p, name);
    }
    const ints = new Set(["fog", "glowA", "glowB", "air", "front", "steps", "layer"]);
    return (params) => {
      g.useProgram(p);
      for (const [k, u] of Object.entries(loc)) {
        const v = params[k];
        if (v === undefined) continue;
        if (ints.has(k)) g.uniform1i(u, v);
        else if (typeof v === "number") g.uniform1f(u, v);
        else if (v.length === 2) g.uniform2fv(u, v);
        else if (v.length === 3) g.uniform3fv(u, v);
        else g.uniform4fv(u, v);
      }
    };
  };
  const marchP = program(triangle, march + (query.get("glbreak") === "1" ? "\nbroken shader" : ""));
  const finishP = program(triangle, finish), drawP = program(sources, splat);
  const tex = (unit, target, mode = g.CLAMP_TO_EDGE) => {
    g.activeTexture(g.TEXTURE0 + unit);
    const t = g.createTexture();
    g.bindTexture(target, t);
    for (const a of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(target, a, g.LINEAR);
    for (const a of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T, g.TEXTURE_WRAP_R]) g.texParameteri(target, a, mode);
    return t;
  };
  const D = g.TEXTURE_3D, P = g.TEXTURE_2D, N = 64;
  tex(0, D, g.REPEAT);
  g.texImage3D(D, 0, g.R8, N, N, N, 0, g.RED, g.UNSIGNED_BYTE, noiseVolume(N));
  const [X, Y, Z] = GRID;
  const glows = [tex(1, D), tex(2, D)];
  for (const [i, t] of glows.entries()) {
    g.activeTexture(g.TEXTURE1 + i); g.bindTexture(D, t);
    g.texImage3D(D, 0, g.RGBA8, X, Y, Z, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(X * Y * Z * 4));
  }
  const airTex = tex(3, P), frontTex = tex(4, P);
  const fbo = g.createFramebuffer();
  // Vertex arrays: lights (static, with a separate boost buffer), tie samples, hairlines.
  const STRIDE = 12;
  const makeVao = (withBoost) => {
    const vao = g.createVertexArray(), buf = g.createBuffer();
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, buf);
    for (const [i, count, offset] of [[0, 3, 0], [1, 3, 3], [2, 4, 6], [3, 2, 10]]) {
      g.enableVertexAttribArray(i);
      g.vertexAttribPointer(i, count, g.FLOAT, false, STRIDE * 4, offset * 4);
    }
    let boost = null;
    if (withBoost) {
      boost = g.createBuffer();
      g.bindBuffer(g.ARRAY_BUFFER, boost);
      g.enableVertexAttribArray(4);
      g.vertexAttribPointer(4, 1, g.FLOAT, false, 4, 0);
    }
    g.bindVertexArray(null);
    return { vao, buf, boost, count: 0 };
  };
  const lightsV = makeVao(true), tiesV = makeVao(false), linesV = makeVao(false);
  const upload = (V, data, usage = g.STATIC_DRAW) => {
    g.bindBuffer(g.ARRAY_BUFFER, V.buf);
    g.bufferData(g.ARRAY_BUFFER, data, usage);
    V.count = data.length / STRIDE;
  };

  const ext = g.getExtension("WEBGL_debug_renderer_info");
  const software = !!ext && /swiftshader|llvmpipe|software/i.test(g.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  const max = Math.min(4096, g.getParameter(g.MAX_TEXTURE_SIZE), g.getParameter(g.MAX_RENDERBUFFER_SIZE));
  const sync = new Uint8Array(4);
  let grid = { lo: [-4, -3, 1.3], hi: [4, 3, 8] }, glowMix = 0, fogKey = "", target = "", tier = -1, measured = null;

  function marchTo(params, rw, rh) {
    g.bindFramebuffer(g.FRAMEBUFFER, fbo);
    if (target !== rw + "x" + rh) {
      target = rw + "x" + rh;
      for (const [unit, t, at] of [[3, airTex, g.COLOR_ATTACHMENT0], [4, frontTex, g.COLOR_ATTACHMENT1]]) {
        g.activeTexture(g.TEXTURE0 + unit);
        g.bindTexture(P, t);
        g.texImage2D(P, 0, g.RGBA, rw, rh, 0, g.RGBA, g.UNSIGNED_BYTE, null);
        g.framebufferTexture2D(g.FRAMEBUFFER, at, P, t, 0);
      }
      g.drawBuffers([g.COLOR_ATTACHMENT0, g.COLOR_ATTACHMENT1]);
      if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE) throw Error("Incomplete air target");
    }
    g.disable(g.BLEND);
    g.viewport(0, 0, rw, rh);
    marchP(params);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
  }
  const sizeFor = (w, h, t) => {
    const dpr = Math.min(devicePixelRatio, 2, max / w, max / h, software ? 1 : 2, Math.sqrt(2850000 / (w * h)));
    const zoom = Math.min(dpr, Math.sqrt(TIERS[t][0] / (w * h)));
    return { dpr, rw: Math.max(1, Math.round(w * zoom)), rh: Math.max(1, Math.round(h * zoom)) };
  };
  const NO_RINGS = [0, 0, 0, 0];
  const baseParams = (scene) => ({
    cam: [scene.cam.x, scene.cam.y, scene.cam.z], focal: scene.cam.f, aspect: scene.w / scene.h,
    screen: [scene.w, scene.h], fog: 0, glowA: 1, glowB: 2, air: 3, front: 4, glowMix, gridLo: grid.lo, gridHi: grid.hi,
    ringZ: scene.rings?.z ?? NO_RINGS, ringA: scene.rings?.a ?? NO_RINGS, ringR: scene.rings?.r ?? 1,
  });
  // Decide the device's tier once: time a few fog frames at a middle tier, then scale.
  function choose(scene) {
    if (tier >= 0) return tier;
    const phone = scene.w < 760;
    if (software) { tier = 1; measured = { software, tier }; return tier; }
    const probe = 2, params = { ...baseParams(scene), steps: TIERS[probe][1], near: 0.22, far: 7 };
    const { rw, rh } = sizeFor(scene.w, scene.h, probe);
    const times = [];
    for (let i = 0; i < 4; i++) {
      const t0 = performance.now();
      marchTo(params, rw, rh);
      g.bindFramebuffer(g.FRAMEBUFFER, fbo);
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, sync);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      times.push(performance.now() - t0);
    }
    const ms = times.slice(1).sort((a, b) => a - b)[1];
    const perUnit = ms / (rw * rh * TIERS[probe][1]);
    const budget = phone ? 11 : 6.5;
    tier = 0;
    for (let i = TIERS.length - 1; i >= 0; i--) {
      const s = sizeFor(scene.w, scene.h, i);
      if (perUnit * s.rw * s.rh * TIERS[i][1] <= budget) { tier = i; break; }
    }
    measured = { ms: +ms.toFixed(2), probe, tier, software };
    return tier;
  }

  const api = {
    software,
    info: () => ({ tier, measured, tiers: TIERS }),
    // Static per chapter: the lights, the standing network and the glow they cast.
    setLights(data) { upload(lightsV, data, g.DYNAMIC_DRAW); },
    moveLights(data) { g.bindBuffer(g.ARRAY_BUFFER, lightsV.buf); g.bufferSubData(g.ARRAY_BUFFER, 0, data); },
    setBoost(data) { g.bindBuffer(g.ARRAY_BUFFER, lightsV.boost); g.bufferData(g.ARRAY_BUFFER, data, g.DYNAMIC_DRAW); },
    setLines(data) { upload(linesV, data); },
    setTies(data) { upload(tiesV, data); },
    // Bake into the spare grid and cross-fade to it (mix 0..1), or replace at once.
    setGlow(baked, fade) {
      const slot = fade ? 1 : 0;
      g.activeTexture(g.TEXTURE1 + slot);
      g.bindTexture(D, glows[slot]);
      g.texSubImage3D(D, 0, 0, 0, 0, X, Y, Z, g.RGBA, g.UNSIGNED_BYTE, baked.bytes);
      if (!fade) { grid = { lo: baked.lo, hi: baked.hi }; glowMix = 0; fogKey = ""; }
      else api.pending = baked;
    },
    // Finish a cross-fade: the spare grid becomes the main one. Same bounds are required for a fade.
    setGlowMix(m) { glowMix = m; },
    settleGlow() {
      if (!api.pending) return;
      api.setGlow(api.pending, false);
      api.pending = null;
    },
    pending: null,
    draw(scene) {
      const { w, h } = scene;
      const t0 = performance.now();
      const tr = choose(scene);
      const { dpr, rw, rh } = sizeFor(w, h, tr);
      const size = [Math.floor(w * dpr), Math.floor(h * dpr)];
      if (canvas.width !== size[0] || canvas.height !== size[1]) { [canvas.width, canvas.height] = size; fogKey = ""; }
      const params = {
        ...baseParams(scene), scale: dpr, steps: TIERS[tr][1], near: 0.22,
        far: Math.max(2.5, scene.depthEnd - scene.cam.z), time: scene.time, twinkle: scene.twinkle,
        reveal: scene.reveal, hatch: S.engraving.spacing[w < 760 ? 0 : 1],
      };
      const key = [scene.cam.x, scene.cam.y, scene.cam.z].map((v) => v.toFixed(5)).join() + "|" + rw + "x" + rh + "|" +
        glowMix.toFixed(4) + "|" + params.far.toFixed(3) + "|" + params.ringZ.map((z) => z.toFixed(4)).join();
      let fogDrawn = false;
      if (key !== fogKey) { marchTo(params, rw, rh); fogKey = key; fogDrawn = true; }
      g.viewport(0, 0, ...size);
      g.disable(g.BLEND);
      finishP(params);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.enable(g.BLEND);
      g.vertexAttrib1f(4, 1);
      // Pass 0: paper knockouts around named stars.
      g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
      drawP({ ...params, layer: 0 });
      if (lightsV.count) { g.bindVertexArray(lightsV.vao); g.drawArrays(g.POINTS, 0, lightsV.count); }
      // Pass 1: ink multiplies the paper.
      g.blendFunc(g.ZERO, g.ONE_MINUS_SRC_COLOR);
      drawP({ ...params, layer: 1 });
      if (linesV.count) { g.bindVertexArray(linesV.vao); g.drawArrays(g.LINES, 0, linesV.count); }
      if (tiesV.count) { g.bindVertexArray(tiesV.vao); g.drawArrays(g.POINTS, 0, tiesV.count); }
      if (lightsV.count) { g.bindVertexArray(lightsV.vao); g.drawArrays(g.POINTS, 0, lightsV.count); }
      g.bindVertexArray(null);
      if (query.has("timing")) g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, sync);
      if (g.getError() !== g.NO_ERROR || g.isContextLost()) throw Error("Graphics interrupted");
      return { ms: performance.now() - t0, fogDrawn, rw, rh, steps: TIERS[tr][1], tier: tr, points: lightsV.count + tiesV.count, software };
    },
  };
  return api;
}
