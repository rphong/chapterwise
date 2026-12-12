import { theme } from "./theme.js";

// World-space fog. Density is noise fixed in the world; light is a world-space grid baked once per chapter
// from every light at its base power (each light's gaslight pool), plus a fixed cold moonlight from above.
// Nothing here reads the selection: hover, selection and search only change the per-light boost and the tie
// samples drawn on top. The fog is drawn at one quality per device, chosen once at start, and reused while the
// camera rests.
// The reader's lamp: the march also stores, per pixel, how much fog lies within the lamp's slab of depth (alpha
// channel). The composite lights that fog around the lamp's place on screen, every frame, with a pool that is
// exactly zero beyond its rim. So moving the lamp never re-marches the fog and never touches it outside the pool.
const S = theme.scene;
const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(",")})`;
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
const float fogFloor=${S.fog.floor.toFixed(4)}, fogDensity=${S.fog.density.toFixed(4)};
float grain(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float square(float x){return x*x;}
// One density for primary rays and for the light reaching each point source. t: distance ahead of the lens.
float density(vec3 p,float t){
  vec3 q=p*fogScale+vec3(.53,.14,.031);
  q.y+=.095*sin(p.x*2.45+q.z*1.91)+.23*q.x;
  float swirl=textureLod(fog,q*.71,0.).r-.5;
  q.xy+=vec2(.35,-.29)*swirl;
  float f=textureLod(fog,q,0.).r;
  float detail=textureLod(fog,q*3.7,0.).r-.5;
  float bank=f+.47*swirl+.40*detail;
  float mass=smoothstep(${S.fog.mass[0].toFixed(3)},${S.fog.mass[1].toFixed(3)},bank);
  // Long banks running across the world, slowly turning with depth.
  float stream=.51+.49*cos(3.1*(p.y+.29*p.x)+1.3*sin(p.z*1.3+p.x*.9));
  // The past is a little thicker than the present.
  float age=.8+.45*smoothstep(2.2,6.2,p.z);
  return (fogFloor+mass*mass*(.69+stream*2.1))*age*fogDensity*smoothstep(${S.fog.clear[0].toFixed(3)},${S.fog.clear[1].toFixed(3)},t);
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
const L = S.lamp;
const march = common + `
uniform int steps;
uniform float near, far;
in vec2 tex;
out vec4 pixel;
// Winitzki's erf: smooth enough to integrate the lamp's slab across a march step.
float erf1(float x){
  float x2=x*x, e=sqrt(1.-exp(-x2*(1.2732395+.147*x2)/(1.+.147*x2)));
  return x<0.?-e:e;
}
void main(){
  vec2 uv=vec2(tex.x,1.-tex.y);
  vec3 dir=vec3((uv.x-.5)*aspect/focal,(uv.y-.5)/focal,1.);
  // A fixed per-pixel offset: the same picture every frame for the same pose.
  float jitter=grain(gl_FragCoord.xy);
  float dz=(far-near)/float(steps), ds=dz*length(dir);
  vec3 sum=vec3(0.);
  float T=1., slab=0.;
  const float lampD=${L.depth.toFixed(3)}, lampW=${L.width.toFixed(3)};
  const vec3 lit0=${v3(S.fog.daylight[0])}, lit1=${v3(S.fog.daylight[1])}, under=${v3(S.fog.shadow)};
  for(int i=0;i<64;i++){
    if(i>=steps || T<.02) break;
    float t=near+(float(i)+.3+.4*jitter)*dz;
    vec3 p=cam+t*dir;
    float sigma=density(p,t);
    float absorb=1.-exp(-sigma*ds);
    vec3 q=p*fogScale+vec3(.53,.14,.031);
    // Cold moonlight: how open the air is above this point, two taps up, so bank tops light and undersides fall dark.
    float o1=smoothstep(.45,.86,textureLod(fog,q+vec3(-.03,-.085,.016),0.).r);
    float o2=smoothstep(.45,.86,textureLod(fog,q+vec3(-.07,-.2,.035),0.).r);
    float sky=exp(-1.7*o1-1.1*o2);
    // Where the moonlight falls: a very slow field fixed in the world.
    float open=smoothstep(.40,.80,textureLod(fog,p*vec3(.055,.085,.05)+vec3(.21,.67,.43),0.).r);
    float ridge=smoothstep(.12,.86,sigma);
    vec3 day=mix(lit0,lit1,sky)*(.07+1.35*open)*sky*sky*(.145+ridge)*${S.fog.top.toFixed(3)};
    vec3 scatter=glow(p)*${S.fog.glow.toFixed(3)}*1.05+day+under*(1.-sky)*.4;
    sum+=T*absorb*scatter;
    // The lamp's slab: the share of this step's fog that lies near the lamp's depth (exact over the step).
    float a0=near+float(i)*dz;
    slab+=T*absorb*(erf1((a0+dz-lampD)/lampW)-erf1((a0-lampD)/lampW))*lampW*.8862/dz;
    T*=1.-absorb;
  }
  vec3 rgb=sum+T*${v3(S.ground)};
  pixel=vec4(sqrt(1.-exp(-rgb*${S.exposure.toFixed(3)})),sqrt(clamp(slab*.75,0.,1.)));
}`;
const finish = `#version 300 es
precision highp float;
uniform sampler2D air;
uniform vec2 screen, lampAt;
uniform float lampR, lampPower;
in vec2 tex;
out vec4 pixel;
float grain(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
const vec3 lampC=${v3(L.color)};
void main(){
  vec2 uv=vec2(tex.x,1.-tex.y);
  vec4 a=texture(air,tex);
  vec2 v=1.25/vec2(textureSize(air,0));
  vec4 avg=.25*(texture(air,tex+v)+texture(air,tex-v)+texture(air,tex+v*vec2(1.,-1.))+texture(air,tex-v*vec2(1.,-1.)));
  a=mix(a,avg,.3);
  vec3 c=a.rgb;
  // The lamp: lights the fog it finds near its depth, inside a pool that is exactly zero beyond lampR.
  vec2 px=uv*screen;
  float d=length(px-lampAt)/lampR;
  float pool=d<1.?pow(1.-d*d,2.):0.;
  if(pool>0. && lampPower>0.){
    float fogNear=a.a*a.a/.75;
    vec3 lit=lampC*lampPower*pool*(fogNear*${(L.power).toFixed(3)}+${L.air.toFixed(3)}*pool*pool);
    c=sqrt(max(vec3(0.),1.-(1.-c*c)*exp(-lit*${S.exposure.toFixed(3)})));
  }
  float dark=smoothstep(.24,.74,length((uv-.5)*vec2(.89,1.08)));
  c=${v3(S.lift)}+pow(max(c,vec3(0.)),vec3(${S.gamma.toFixed(3)}))*(1.-dark*${S.vignette.toFixed(3)});
  c+=(grain(gl_FragCoord.xy)-.5)*${S.grain.toFixed(3)};
  // The flame itself: a small steady teardrop, white-hot at its heart and amber at its edge, and its near glow.
  if(lampPower>0.){
    vec2 f=px-lampAt;
    float r=length(f), up=max(0.,-f.y);
    float w=3.6*(1.-.78*smoothstep(0.,13.,up)), h=f.y>0.?4.:11.;
    float flame=exp(-f.x*f.x/(w*w)-f.y*f.y/(h*h));
    vec3 add=lampPower*(mix(lampC*1.25,${v3(S.lights.core)},smoothstep(.3,.85,flame))*flame*1.2+lampC*(exp(-r/9.)*.26+exp(-r/34.)*.08));
    // Screened, not added: on bright fog the flame keeps its amber and its shape instead of clipping to yellow.
    c=1.-(1.-clamp(c,0.,1.))*(1.-clamp(add,0.,1.));
  }
  pixel=vec4(c,1.);
}`;
// Point sources and tie samples as round kernels; hairline ties as lines (kind 3).
const sources = common + `
layout(location=0) in vec3 point;
layout(location=1) in vec3 tangent;
layout(location=2) in vec4 props;  // world radius, power, warmth, kind: 0 light, 1 tie sample, 2 named light, 3 hairline
layout(location=3) in vec2 extra;  // light: twinkle phase, appear; tie: position along, unused
layout(location=4) in float boost; // hover, selection and search, per light; 1 for everything else
uniform float time, twinkle, reveal, aperture, focusDist;
out vec3 tint;
out vec4 sizes;
flat out float kind;
const vec3 warmC=${v3(S.lights.warm)}, coolC=${v3(S.lights.cool)};
void main(){
  kind=props.w;
  vec3 rel=point-cam;
  float d=rel.z;
  if(d<.1){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; sizes=vec4(0.); tint=vec3(0.); return; }
  vec2 projected=rel.xy*focal/d;
  gl_Position=vec4(projected*vec2(2./aspect,-2.),0.,1.);
  float F=screen.y*focal;
  float coc=F*aperture*abs(1./d-1./focusDist);
  float rad=max(.59,props.x*F/d);
  float through=visibility(cam+normalize(rel)*.25,point,7);
  float flux=props.y*(kind==2.?max(.55,through):kind==3.?max(.35,through):through);
  // Lights that drift behind the lens fade out over the last stretch; small far lights are dim stars
  // that brighten as the eye approaches.
  flux*=smoothstep(.3,1.05,d)*boost;
  if(kind==0.) flux*=mix(1.,.42,smoothstep(2.4,6.,d));
  if(kind==0. || kind==2.) flux*=(1.+twinkle*sin(time*(.55+1.1*extra.x)+extra.x*40.))*extra.y;
  tint=mix(coolC,warmC,props.z);
  if(kind==1.){
    // Group 0: the chosen light's ties, drawn outwards with a hot front. Group 1: shown at once.
    float s=extra.x;
    bool shown=extra.y>.5;
    float pulse=(!shown && reveal<1.)?3.1*smoothstep(0.,1.,1.-(reveal-s)*8.):0.;
    flux*=shown?1.:step(s,reveal)*(1.+pulse);
    rad=max(.80,rad);
    coc*=.24;
  }
  float extent=kind==2.?min(118.,rad*21.+coc*2.):(kind==1.?rad*3.1+coc:rad*6.+coc*1.6);
  gl_PointSize=clamp(2.*extent*scale,2.,246.);
  sizes=vec4(gl_PointSize*.5/scale,rad,coc,flux);
}`;
const splat = `#version 300 es
precision highp float;
in vec3 tint;
in vec4 sizes;
flat in float kind;
out vec4 pixel;
float square(float x){return x*x;}
void main(){
  if(kind==3.){ pixel=vec4(tint*sizes.w,1.); return; }
  vec2 p=(gl_PointCoord*2.-1.)*sizes.x;
  float d=length(p), r=sizes.y, c=sizes.z;
  float footprint=sqrt(r*r+c*c);
  float crisp=1.-smoothstep(0.,r*1.7,c);
  float pupil=1.-smoothstep(footprint*.70,footprint*1.07,d);
  float core=mix(pupil,exp(-square(d/r)*1.75),crisp);
  vec3 result;
  if(kind==1.){
    result=tint*(core+.14*exp(-d/footprint))*square(r/footprint);
  } else {
    // A gas lamp seen through fog: a round mantle and a soft bloom, no star spikes.
    float energy=mix(.11,1.,square(r/footprint));
    float halo=.35*exp(-d/(1.85*footprint))*sqrt(energy);
    if(kind==2.) halo+=.24*exp(-d/(3.2*footprint+3.))+.085*exp(-d/24.);
    result=tint*halo+mix(tint,${v3(S.lights.core)},.85*crisp)*core*energy;
  }
  pixel=vec4(result*sizes.w*(1.-smoothstep(.70,1.,d/sizes.x)),1.);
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

// World-space grid of the light every source casts into the fog, at base power. Baked per chapter.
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
    const ints = new Set(["fog", "glowA", "glowB", "air", "steps"]);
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
  const airTex = tex(3, P);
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
      g.activeTexture(g.TEXTURE3);
      g.bindTexture(P, airTex);
      g.texImage2D(P, 0, g.RGBA, rw, rh, 0, g.RGBA, g.UNSIGNED_BYTE, null);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, P, airTex, 0);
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
  const baseParams = (scene) => ({
    cam: [scene.cam.x, scene.cam.y, scene.cam.z], focal: scene.cam.f, aspect: scene.w / scene.h,
    screen: [scene.w, scene.h], fog: 0, glowA: 1, glowB: 2, air: 3, glowMix, gridLo: grid.lo, gridHi: grid.hi,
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
        reveal: scene.reveal, aperture: 0.011, focusDist: 2.1,
        // The lamp, in CSS pixels: where it hangs and the rim of its pool. Composite only.
        lampAt: scene.lamp ? [scene.lamp.x, scene.lamp.y] : [-1e4, -1e4],
        lampR: Math.max(1, scene.lamp?.rim ?? 1), lampPower: scene.lamp?.power ?? 0,
      };
      const key = [scene.cam.x, scene.cam.y, scene.cam.z].map((v) => v.toFixed(5)).join() + "|" + rw + "x" + rh + "|" + glowMix.toFixed(4) + "|" + params.far.toFixed(3);
      let fogDrawn = false;
      if (key !== fogKey) { marchTo(params, rw, rh); fogKey = key; fogDrawn = true; }
      g.viewport(0, 0, ...size);
      g.disable(g.BLEND);
      finishP(params);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE);
      drawP(params);
      g.vertexAttrib1f(4, 1);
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
