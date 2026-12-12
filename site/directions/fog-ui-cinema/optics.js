import { theme } from "./theme.js";

// World-space fog, graded like film. Density is noise fixed in the world, warped twice so the banks billow;
// light is a cold backlight (moonlight with a forward-scattering phase, a one-tap shade towards it and a powder
// term, so banks get silver edges) plus a world-space grid baked once per chapter from every light at its base
// power. Nothing here reads the selection: hover, selection and search only change the per-light boost and
// accent and the tie samples drawn on top. The fog is drawn at one quality per device, chosen once at start,
// and reused while the camera rests. The grain is fixed to the screen, so it never flickers.
const S = theme.scene;
const v3 = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(",")})`;
const unit = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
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
// q returns the warped noise coordinate, so the shading can reuse it.
float densityQ(vec3 p,float t,out vec3 q){
  q=p*fogScale+vec3(.53,.14,.031);
  // Two slow warps roll the banks into billows.
  float wa=textureLod(fog,q*.5+vec3(.11,.37,.73),0.).r-.5;
  float wb=textureLod(fog,q*.5+vec3(.61,.05,.29),0.).r-.5;
  q+=vec3(wa,wb,.5*wa)*.62;
  float f=textureLod(fog,q,0.).r;
  float detail=textureLod(fog,q*2.6,0.).r-.5;
  float bank=f+.36*(wa+wb)+.3*detail;
  float mass=smoothstep(.45,.80,bank);
  // The past is a little thicker than the present.
  float age=.8+.5*smoothstep(2.2,6.4,p.z);
  return (fogFloor+mass*mass*2.5)*age*fogDensity*smoothstep(${S.fog.clear[0].toFixed(3)},${S.fog.clear[1].toFixed(3)},t);
}
float density(vec3 p,float t){ vec3 q; return densityQ(p,t,q); }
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
in vec2 tex;
out vec4 pixel;
const vec3 keyDir=${v3(unit(S.fog.key))};
float hg(float c,float g){ float g2=g*g; return (1.-g2)/pow(1.+g2-2.*g*c,1.5); }
void main(){
  vec2 uv=vec2(tex.x,1.-tex.y);
  vec3 dir=vec3((uv.x-.5)*aspect/focal,(uv.y-.5)/focal,1.);
  // A fixed per-pixel offset: the same picture every frame for the same pose.
  float jitter=grain(gl_FragCoord.xy);
  float dz=(far-near)/float(steps), ds=dz*length(dir);
  // Scattering towards the lens: forward lobe for the silver edges, a weak back lobe for body.
  float cosT=-dot(normalize(dir),keyDir);
  float phase=.72*hg(cosT,.6)+.28*hg(cosT,-.25);
  vec3 sum=vec3(0.);
  float T=1.;
  const vec3 keyC=${v3(S.fog.keyLight)}*${S.fog.keyStrength.toFixed(3)}, ambient=${v3(S.fog.ambient)};
  const vec3 shift=-keyDir*fogScale*.34;
  for(int i=0;i<64;i++){
    if(i>=steps || T<.02) break;
    float t=near+(float(i)+.3+.4*jitter)*dz;
    vec3 p=cam+t*dir;
    vec3 q;
    float sigma=densityQ(p,t,q);
    float absorb=1.-exp(-sigma*ds);
    // One tap towards the moon: how much bank stands between this point and the light.
    float toward=textureLod(fog,q+shift,0.).r;
    float shade=exp(-3.1*smoothstep(.42,.84,toward));
    float powder=1.-exp(-sigma*2.4);
    vec3 key=keyC*shade*(.3+.7*powder)*phase*.3;
    vec3 lamp=glow(p)*${S.fog.glow.toFixed(3)}*(.6+.4*powder);
    sum+=T*absorb*(key+ambient*(.5+.5*shade)+lamp);
    T*=1.-absorb;
  }
  vec3 rgb=sum+T*${v3(S.ground)};
  pixel=vec4(sqrt(1.-exp(-rgb*${S.exposure.toFixed(3)})),1.);
}`;
const finish = `#version 300 es
precision highp float;
uniform sampler2D air;
uniform float aspect;
in vec2 tex;
out vec4 pixel;
float grain(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
void main(){
  vec2 uv=vec2(tex.x,1.-tex.y);
  vec3 c=texture(air,tex).rgb;
  // A soft tent over the low-resolution march, so its texels never show as blocks. Nine taps a pixel: a
  // wider five-tap diagonal kernel left a faint checker on the phone (tried 12:55).
  vec2 v=1.2/vec2(textureSize(air,0));
  vec3 avg=.25*(texture(air,tex+v).rgb+texture(air,tex-v).rgb+
                 texture(air,tex+v*vec2(1.,-1.)).rgb+texture(air,tex-v*vec2(1.,-1.)).rgb);
  vec3 ring=.25*(texture(air,tex+v*vec2(1.7,0.)).rgb+texture(air,tex-v*vec2(1.7,0.)).rgb+
                  texture(air,tex+v*vec2(0.,1.7)).rgb+texture(air,tex-v*vec2(0.,1.7)).rgb);
  c=.3*c+.42*avg+.28*ring;
  // The grade: cold and nearly monochrome, deep darks, a soft shoulder.
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,${S.saturation.toFixed(3)});
  c=pow(max(c,vec3(0.)),vec3(1.32));
  c=mix(c,c*c*(3.-2.*c),${(S.contrast - 1).toFixed(3)}*2.);
  float dark=smoothstep(.18,.8,length((uv-.5)*vec2(.86+.06*aspect,1.08)));
  c=${v3(S.lift)}+c*(1.-dark*${S.vignette.toFixed(3)});
  // Grain fixed to the screen: two hashes per device pixel, stronger in the darks. It never flickers.
  float g=grain(gl_FragCoord.xy)+grain(gl_FragCoord.yx*1.37+19.7)-1.;
  c+=g*${S.grain.toFixed(3)}*(.55+.6*(1.-l));
  pixel=vec4(c,1.);
}`;
// Point sources and tie samples as round kernels; hairline ties as lines (kind 3).
const sources = common + `
layout(location=0) in vec3 point;
layout(location=1) in vec3 tangent;
layout(location=2) in vec4 props;  // world radius, power, warmth, kind: 0 light, 1 tie sample, 2 named light, 3 hairline
layout(location=3) in vec2 extra;  // light: twinkle phase, appear; tie: position along, group (0 chosen, 1 hover)
layout(location=4) in vec2 boost;  // per light: brightness for hover, selection and search; accent for the chosen
uniform float time, twinkle, reveal, aperture, focusDist;
out vec3 tint;
out vec4 sizes;
flat out float kind;
flat out float haze;
const vec3 warmC=${v3(S.lights.warm)}, coolC=${v3(S.lights.cool)}, accentC=${v3(S.lights.accent)};
void main(){
  kind=props.w;
  vec3 rel=point-cam;
  float d=rel.z;
  haze=0.;
  if(d<.1){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; sizes=vec4(0.); tint=vec3(0.); return; }
  vec2 projected=rel.xy*focal/d;
  gl_Position=vec4(projected*vec2(2./aspect,-2.),0.,1.);
  float F=screen.y*focal;
  float coc=F*aperture*abs(1./d-1./focusDist);
  float rad=max(.59,props.x*F/d);
  float through=visibility(cam+normalize(rel)*.25,point,7);
  // Light seen through fog spreads: the halo widens as the fog in front thickens.
  haze=clamp(1.-through,0.,1.);
  float flux=props.y*(kind==2.?max(.5,through):kind==3.?max(.35,through):through);
  flux*=smoothstep(.3,1.05,d)*boost.x;
  if(kind==0.) flux*=mix(1.,.4,smoothstep(2.4,6.,d));
  if(kind==0. || kind==2.) flux*=(1.+twinkle*sin(time*(.55+1.1*extra.x)+extra.x*40.))*extra.y;
  tint=mix(coolC,warmC,props.z);
  if(kind==0. || kind==2.) tint=mix(tint,accentC,boost.y);
  if(kind==3.) tint=mix(coolC,warmC,.5)*.8;
  if(kind==1.){
    // Group 0: the chosen light's ties, amber, drawn outwards with a hot front. Group 1: the hovered light's, silver.
    float s=extra.x;
    bool shown=extra.y>.5;
    tint=shown?mix(coolC,warmC,.6):accentC;
    float pulse=(!shown && reveal<1.)?3.1*smoothstep(0.,1.,1.-(reveal-s)*8.):0.;
    flux*=shown?1.:step(s,reveal)*(1.+pulse);
    rad=max(.80,rad);
    coc*=.24;
    haze*=.3;
  }
  float extent=kind==2.?min(118.,rad*21.+coc*2.+10.*haze):(kind==1.?rad*3.1+coc:rad*(6.+6.5*haze)+coc*1.6);
  gl_PointSize=clamp(2.*extent*scale,2.,246.);
  sizes=vec4(gl_PointSize*.5/scale,rad,coc,flux);
}`;
const splat = `#version 300 es
precision highp float;
in vec3 tint;
in vec4 sizes;
flat in float kind;
flat in float haze;
out vec4 pixel;
float square(float x){return x*x;}
void main(){
  if(kind==3.){ pixel=vec4(tint*sizes.w,1.); return; }
  vec2 p=(gl_PointCoord*2.-1.)*sizes.x;
  float d=length(p), r=sizes.y, c=sizes.z;
  float footprint=sqrt(r*r+c*c);
  float crisp=(1.-smoothstep(0.,r*1.7,c))*(1.-.55*haze);
  float pupil=1.-smoothstep(footprint*.70,footprint*1.07,d);
  float core=mix(pupil,exp(-square(d/r)*1.75),crisp);
  vec3 result;
  if(kind==1.){
    result=tint*(core+.2*exp(-d/footprint))*square(r/footprint);
  } else {
    float energy=mix(.11,1.,square(r/footprint));
    // A lamp in fog: a small core and a halo that widens with the fog in front of it.
    float spread=1.85*footprint*(1.+1.1*haze);
    float halo=(.3+.08*haze)*exp(-d/spread)*sqrt(energy);
    // A small light deep in the fog is a soft glow, not a pinpoint star: its core gives way to its halo.
    if(kind==0.){ core*=1.-.6*haze; halo*=1.+.9*haze; }
    float streak=0.;
    if(kind==2.){
      halo+=.12*exp(-d/(15.+12.*haze));
      // A faint horizontal streak, as a cinema lens draws a lamp.
      streak=.2*exp(-abs(p.y)*1.5-abs(p.x)/(17.+8.*haze))*(.3+.7*crisp);
    }
    result=tint*(halo+streak)+mix(tint,${v3(S.lights.core)},.8*crisp)*core*energy;
  }
  pixel=vec4(result*sizes.w*(1.-smoothstep(.70,1.,d/sizes.x)),1.);
}`;

// The noise volume, built once and shared by the GPU and by the CPU sampler for the names.
let noiseCache = null;
function noiseVolume(n) {
  if (noiseCache?.n === n) return noiseCache.bytes;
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
  const bytes = Uint8Array.from(out, (v) => Math.min(255, Math.max(0, 128 + 255 * v)));
  noiseCache = { n, bytes };
  return bytes;
}

// The same density on the CPU, for the names: how much fog stands between the lens and a light.
// Mirrors densityQ() and visibility() above (trilinear, repeating, texel centres at (i + .5) / N).
export function fogSampler() {
  const N = 64, vol = noiseVolume(N), F = S.fog;
  const tap = (x, y, z) => {
    const u = x * N - 0.5, v = y * N - 0.5, w = z * N - 0.5;
    const i = Math.floor(u), j = Math.floor(v), k = Math.floor(w);
    const fu = u - i, fv = v - j, fw = w - k;
    const m = (a) => ((a % N) + N) % N;
    const i0 = m(i), i1 = m(i + 1), j0 = m(j) * N, j1 = m(j + 1) * N, k0 = m(k) * N * N, k1 = m(k + 1) * N * N;
    const at = (a, b, c) => vol[a + b + c];
    const x00 = at(i0, j0, k0) + (at(i1, j0, k0) - at(i0, j0, k0)) * fu, x10 = at(i0, j1, k0) + (at(i1, j1, k0) - at(i0, j1, k0)) * fu;
    const x01 = at(i0, j0, k1) + (at(i1, j0, k1) - at(i0, j0, k1)) * fu, x11 = at(i0, j1, k1) + (at(i1, j1, k1) - at(i0, j1, k1)) * fu;
    const y0 = x00 + (x10 - x00) * fv, y1 = x01 + (x11 - x01) * fv;
    return (y0 + (y1 - y0) * fw) / 255;
  };
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const density = (p, t) => {
    const q = [p[0] * F.scale[0] + 0.53, p[1] * F.scale[1] + 0.14, p[2] * F.scale[2] + 0.031];
    const wa = tap(q[0] * 0.5 + 0.11, q[1] * 0.5 + 0.37, q[2] * 0.5 + 0.73) - 0.5;
    const wb = tap(q[0] * 0.5 + 0.61, q[1] * 0.5 + 0.05, q[2] * 0.5 + 0.29) - 0.5;
    q[0] += wa * 0.62; q[1] += wb * 0.62; q[2] += 0.5 * wa * 0.62;
    const f = tap(q[0], q[1], q[2]), detail = tap(q[0] * 2.6, q[1] * 2.6, q[2] * 2.6) - 0.5;
    const mass = smooth(0.45, 0.8, f + 0.36 * (wa + wb) + 0.3 * detail);
    const age = 0.8 + 0.5 * smooth(2.2, 6.4, p[2]);
    return (F.floor + mass * mass * 2.5) * age * F.density * smooth(F.clear[0], F.clear[1], t);
  };
  // Transmittance from the lens (x, y, z) to the point p, in `count` steps, as the light's vertex shader does.
  return (cam, p, count = 7) => {
    const rel = [p[0] - cam.x, p[1] - cam.y, p[2] - cam.z], len = Math.hypot(...rel);
    if (rel[2] < 0.1 || len < 0.3) return 1;
    const from = [cam.x + rel[0] / len * 0.25, cam.y + rel[1] / len * 0.25, cam.z + rel[2] / len * 0.25];
    const ds = [(p[0] - from[0]) / count, (p[1] - from[1]) / count, (p[2] - from[2]) / count];
    let optical = 0;
    for (let i = 0; i < count; i++) {
      const s = [from[0] + (i + 0.5) * ds[0], from[1] + (i + 0.5) * ds[1], from[2] + (i + 0.5) * ds[2]];
      optical += density(s, s[2] - cam.z);
    }
    return Math.exp(-Math.hypot(...ds) * optical);
  };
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
  // Vertex arrays: lights (static, with a separate boost-and-accent buffer), tie samples, hairlines.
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
      g.vertexAttribPointer(4, 2, g.FLOAT, false, 8, 0);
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
    // Per light, interleaved: [boost, accent].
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
      g.vertexAttrib2f(4, 1, 0);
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
