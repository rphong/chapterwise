// Fog of Memory, Then and Now: the drawing. Two skies. A is the present; B is the sky as it stood at an earlier
// chapter, seen through the cut: the outline of the open page, a path drawn once into a small mask texture that
// every pass samples. Halos of both skies go into one small float target, each kept to its own side of the cut;
// one full-screen pass lays both fogs (A charcoal under gray banks, B lit mist) from one drifting density field
// and lets the halo light catch on them; banks, rays and cores are drawn sharp on top; one wisp is drawn after
// the present and before the past, so it crosses the cut in front of one image and behind the other.
import * as THREE from "three";
import { vw, vh, DPR as CSS_DPR, PHONE, F, FOV, rnd } from "./field.js";

const qs = new URLSearchParams(location.search);
const canvas = document.querySelector("#fog");
// Device limits: pixel ratio at most 2 and no side of the drawing buffer (or any texture) over 4096 px.
const MAXSIDE = 4096;
const DPR = Math.min(CSS_DPR, 2, MAXSIDE / Math.max(vw, vh));
// Without WebGL (or with ?gl=0, which takes the same path) the page still works: main.js draws both skies as
// SVG. A shader that fails to compile or link, or a lost context, sends the page down the same path.
let renderer = null;
if (qs.get("gl") !== "0") {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: false });
    if (!renderer.getContext() || renderer.getContext().isContextLost()) renderer = null;
  } catch { renderer = null; }
}
let glError = renderer ? null : "WebGL is off here";
const failed = [];
function fail(why) {
  if (glError && glError !== "WebGL is off here") return;
  glError = String(why || "WebGL failed").slice(0, 400);
  canvas.style.visibility = "hidden";
  console.warn("fog drawing switched off:", glError);
  for (const f of failed) f(glError);
}
export const glOK = () => !!renderer && !glError;
export function onGLFail(fn) { failed.push(fn); if (!glOK()) fn(glError); }
if (renderer) {
  renderer.setPixelRatio(DPR);
  renderer.setSize(vw, vh, false);
  renderer.autoClear = false;
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = (g, program, vs, fs) => {
    const log = [g.getProgramInfoLog(program), g.getShaderInfoLog(vs), g.getShaderInfoLog(fs)].filter(Boolean).join(" | ");
    fail(`shader did not compile or link: ${log || "no log"}`);
  };
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); fail("WebGL context lost"); });
} else { canvas.width = Math.round(vw * DPR); canvas.height = Math.round(vh * DPR); canvas.style.visibility = "hidden"; }
const BW = canvas.width, BH = canvas.height;
const gl = renderer ? renderer.getContext() : null;
const MAXTEX = gl ? Math.min(MAXSIDE, gl.getParameter(gl.MAX_TEXTURE_SIZE)) : MAXSIDE;
const floatOK = !!gl && !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
const hs = PHONE ? 3 : 2;
const rt = new THREE.WebGLRenderTarget(Math.min(MAXTEX, Math.ceil(BW / hs)), Math.min(MAXTEX, Math.ceil(BH / hs)), {
  type: floatOK ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  depthBuffer: false, generateMipmaps: false,
});

// The cut: white inside the open page, black outside, at half CSS resolution.
const MS = 0.5;
const maskCanvas = document.createElement("canvas");
maskCanvas.width = Math.max(2, Math.round(vw * MS));
maskCanvas.height = Math.max(2, Math.round(vh * MS));
const mctx = maskCanvas.getContext("2d");
const tCut = new THREE.CanvasTexture(maskCanvas);
tCut.minFilter = tCut.magFilter = THREE.LinearFilter;
tCut.generateMipmaps = false;
export function setCut(d) {
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.fillStyle = "#000";
  mctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
  if (d) { mctx.setTransform(MS, 0, 0, MS, 0, 0); mctx.fillStyle = "#fff"; mctx.fill(new Path2D(d)); }
  tCut.needsUpdate = true;
}

// Seeded, tileable noise: r, g, b are fog at three scales (equalised to a flat histogram), a is grain.
function makeNoise() {
  const N = 256, data = new Uint8Array(N * N * 4);
  let seed = 0x9e3779b9 | 0;
  const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const octave = (period) => {
    const g = new Float32Array(period * period);
    for (let i = 0; i < g.length; i++) g[i] = rand();
    const out = new Float32Array(N * N), cell = N / period;
    for (let y = 0; y < N; y++) {
      const fy = y / cell, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const ya = (y0 % period) * period, yb = ((y0 + 1) % period) * period;
      for (let x = 0; x < N; x++) {
        const fx = x / cell, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const xa = x0 % period, xb = (x0 + 1) % period;
        const a = g[ya + xa] + (g[ya + xb] - g[ya + xa]) * sx, b = g[yb + xa] + (g[yb + xb] - g[yb + xa]) * sx;
        out[y * N + x] = a + (b - a) * sy;
      }
    }
    return out;
  };
  const fbm = (periods) => {
    const acc = new Float32Array(N * N);
    let amp = 1;
    for (const p of periods) { const o = octave(p); for (let i = 0; i < acc.length; i++) acc[i] += o[i] * amp; amp *= 0.5; }
    const idx = Array.from(acc.keys()).sort((i, j) => acc[i] - acc[j]);
    const out = new Float32Array(N * N);
    idx.forEach((i, r) => { out[i] = r / (N * N - 1); });
    return out;
  };
  const ch = [fbm([4, 8, 16, 32, 64]), fbm([8, 16, 32, 64]), fbm([16, 32, 64, 128])];
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = ch[0][i] * 255; data[i * 4 + 1] = ch[1][i] * 255; data[i * 4 + 2] = ch[2][i] * 255; data[i * 4 + 3] = rand() * 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Shared by both skies.
export const U = {
  uSigma: { value: 0.075 }, uTime: { value: 0 }, uDpr: { value: DPR }, uMinPx: { value: 1.25 * DPR },
  uRes: { value: new THREE.Vector2(BW, BH) }, uRtRes: { value: new THREE.Vector2(rt.width, rt.height) },
  uVPA: { value: new THREE.Vector2(BW / 2, BH / 2) }, uVPB: { value: new THREE.Vector2(BW / 2, BH / 2) },
  uDimA: { value: 0 }, uDimB: { value: 0 },
  uText: { value: new THREE.Vector4(0, 0, 0, 0) }, // device px, origin bottom left: the sentence; inner cores dim under it
  uName: { value: new THREE.Vector4(0, 0, 0, 0) }, // the near name and its now-line; rays and the wisp keep off it
  tNoise: { value: makeNoise() }, tHalo: { value: rt.texture }, tCut: { value: tCut },
};
const ADD = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true };
const OVER = { ...ADD, blendDst: THREE.OneMinusSrcAlphaFactor };

const NB = 16; // banks per sky, at most
const COMMON = /* glsl */ `
uniform float uSigma;
uniform float uDim;
uniform float uSide;
float hazeOf(float d) { return 1.0 - exp(-uSigma * max(d - 4.5, 0.0)); }
float nearFade(float d) { return smoothstep(3.0, 4.2, d); }
float inRect(vec4 r, vec2 p) { return step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.y) * step(p.y, r.w); }
`;
// Fragment shaders only: 1 on this sky's side of the cut, 0 on the other.
const SIDE = /* glsl */ `
uniform sampler2D tCut;
uniform vec2 uMaskRes;
float sideOf() { float c = texture2D(tCut, gl_FragCoord.xy / uMaskRes).r; return uSide > 0.5 ? c : 1.0 - c; }
`;
// The banks between the eye and a point: a light is veiled by every bank in front of it and by none behind it.
const VEIL = /* glsl */ `
uniform vec4 uBankP[${NB}]; // x, y, z, half width (this sky's own frame)
uniform vec4 uBankQ[${NB}]; // half height, seed, density, -
uniform int uBankN;
uniform float uVeil;
uniform float uTime;
uniform vec3 uEye; // the eye in this sky's own frame
uniform sampler2D tNoise;
float veilOf(vec3 L) {
  float v = 1.0;
  for (int i = 0; i < ${NB}; i++) {
    if (i >= uBankN) break;
    vec4 P = uBankP[i]; vec4 Q = uBankQ[i];
    if (P.z >= uEye.z - 0.8 || P.z <= L.z) continue;
    vec2 xy = mix(uEye.xy, L.xy, (P.z - uEye.z) / (L.z - uEye.z));
    vec2 loc = (xy - P.xy) / vec2(P.w, Q.x);
    float edge = 1.0 - smoothstep(0.35, 1.0, length(loc));
    if (edge <= 0.0) continue;
    vec2 nv = loc * vec2(P.w, Q.x) * 0.045 + vec2(Q.y, Q.y * 1.7);
    float n = texture2D(tNoise, nv + vec2(uTime * 0.006, 0.0)).r * 0.65 + texture2D(tNoise, nv * 2.3 + vec2(0.0, uTime * 0.004)).g * 0.35;
    float dz = uEye.z - P.z;
    float a = smoothstep(0.42, 0.85, n) * edge * Q.z * smoothstep(0.8, 3.2, dz) * (1.0 - 0.6 * hazeOf(dz));
    v *= 1.0 - min(0.9, uVeil * a);
  }
  return v;
}
`;
const BREAK = qs.get("glbreak") === "1" ? "\nthis line is not GLSL;" : ""; // positive control for fail()

const haloVS = COMMON + VEIL + /* glsl */ `
attribute vec3 iPos;
attribute vec4 iA; // radius (world), peak, age, lit (exempt from dimming and veils)
varying vec2 vC;
varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float d = -mv.z;
  float hz = hazeOf(d);
  mv.xy += position.xy * iA.x * (1.0 + 1.1 * hz); // with distance the glow spreads into the fog
  gl_Position = d < 0.8 || iA.y <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
  vC = position.xy;
  vec3 warm = uSide > 0.5 ? vec3(1.0, 0.62, 0.26) : vec3(1.0, 0.70, 0.36);
  vec3 tint = mix(warm, vec3(0.58, 0.67, 0.78), clamp(iA.z * 0.9 + hz * 0.25, 0.0, 1.0));
  vCol = tint * iA.y * nearFade(d) * mix(1.0, 0.45, hz) * mix(1.0 - uDim, 1.0, iA.w) * mix(veilOf(iPos), 1.0, iA.w);
}`;
const haloFS = COMMON + SIDE + /* glsl */ `
varying vec2 vC;
varying vec3 vCol;
void main() {
  float t = max(0.0, 1.0 - length(vC));
  gl_FragColor = vec4(vCol * t * t * (0.35 + 0.65 * t * t) * sideOf(), 1.0);
}`;

const coreVS = COMMON + VEIL + /* glsl */ `
attribute vec3 iPos;
attribute vec4 iA; // radius (world), peak, age, lit
uniform vec2 uRes;
uniform float uFocal;
uniform float uMinPx;
varying vec2 vC;
varying float vI;
varying float vAge;
varying vec2 vFp;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float d = -mv.z;
  vec4 clip = projectionMatrix * mv;
  vec2 ndc = clip.xy / clip.w;
  float hz = hazeOf(d);
  float rpx = max(iA.x * uFocal / max(d, 0.01), uMinPx) * (1.0 + 0.5 * hz);
  gl_Position = d < 1.0 || iA.y <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(ndc + position.xy * rpx * 3.0 / uRes * 2.0, 0.0, 1.0);
  vC = position.xy;
  vFp = (ndc * 0.5 + 0.5) * uRes;
  vI = iA.y * (1.0 - 0.5 * iA.z) * (1.0 - 0.9 * hz) * mix(veilOf(iPos), 1.0, iA.w) * nearFade(d) * mix(1.0 - uDim, 1.0, iA.w);
  vAge = clamp(iA.z * 0.9 + hz * 0.3, 0.0, 1.0);
}`;
const coreFS = COMMON + SIDE + /* glsl */ `
uniform vec4 uText;
varying vec2 vC;
varying float vI;
varying float vAge;
varying vec2 vFp;
void main() {
  float r = length(vC) * 3.0;
  float disc = exp(-r * r * 1.15);
  float skirt = 0.20 / (1.0 + r * r * 1.4) * smoothstep(3.0, 1.0, r);
  float s = sideOf();
  if (uSide < 0.5) {
    vec3 col = mix(vec3(1.0, 0.80, 0.50), vec3(0.74, 0.82, 0.92), vAge);
    gl_FragColor = vec4(mix(col, vec3(1.0, 0.97, 0.90), disc * 0.75) * (disc + skirt) * vI * s, 1.0);
  } else {
    // on lit mist a light is an ember: orange round a white heart when near, a cold gray speck when far
    float a = clamp((disc * 1.1 + skirt * 1.6) * vI, 0.0, 1.0) * s * (1.0 - 0.7 * inRect(uText, vFp));
    vec3 hot = mix(vec3(0.93, 0.47, 0.10), vec3(1.0, 0.97, 0.88), smoothstep(0.35, 0.95, disc));
    vec3 col = mix(hot, vec3(0.32, 0.37, 0.45), vAge);
    gl_FragColor = vec4(col * a, a);
  }
}`;

// Rays: a line between two lights, drawn in screen space between their projected ends, each end hazed and
// veiled at its own depth, so a ray into an old light fades into the fog along its length.
const tieVS = COMMON + VEIL + /* glsl */ `
attribute vec3 iA;
attribute vec3 iB;
attribute vec4 iT; // intensity, age, lit, width (device px)
uniform vec2 uRes;
uniform float uDpr;
uniform float uGlow;
varying float vI;
varying float vS;
varying vec3 vCol;
void main() {
  float t = position.x * 0.5 + 0.5;
  vec4 a = modelViewMatrix * vec4(iA, 1.0);
  vec4 b = modelViewMatrix * vec4(iB, 1.0);
  float nr = 1.2;
  if (iT.x <= 0.0 || (-a.z < nr && -b.z < nr)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vI = 0.0; return; }
  if (-a.z < nr) a = mix(a, b, (-nr - a.z) / (b.z - a.z));
  if (-b.z < nr) b = mix(b, a, (-nr - b.z) / (a.z - b.z));
  vec4 ca = projectionMatrix * a;
  vec4 cb = projectionMatrix * b;
  vec2 pa = ca.xy / ca.w * 0.5 * uRes;
  vec2 pb = cb.xy / cb.w * 0.5 * uRes;
  vec2 dir = pb - pa;
  float len = length(dir);
  dir = len > 0.001 ? dir / len : vec2(1.0, 0.0);
  float gap = min(len * 0.3, 7.0 * uDpr); // a little air round each light
  vec2 p = mix(pa + dir * gap, pb - dir * gap, t);
  float w = iT.w * (uGlow > 0.5 ? 7.0 : 1.0) * 0.5 + uDpr;
  p += vec2(-dir.y, dir.x) * position.y * w;
  gl_Position = vec4(p / (0.5 * uRes), 0.0, 1.0);
  float d = mix(-a.z, -b.z, t);
  float hz = hazeOf(d);
  float veil = mix(veilOf(t < 0.5 ? iA : iB), 1.0, 0.6 * iT.z);
  vI = iT.x * (1.0 - 0.8 * hz) * veil * smoothstep(1.2, 2.6, d);
  vS = position.y;
  vCol = mix(mix(vec3(1.0, 0.80, 0.52), vec3(0.62, 0.70, 0.80), clamp(iT.y * 0.85 + hz * 0.4, 0.0, 1.0)), vec3(1.0, 0.76, 0.42), iT.z * 0.7);
}`;
const tieFS = COMMON + SIDE + /* glsl */ `
uniform float uGlow;
uniform vec4 uName;
uniform vec4 uText;
varying float vI;
varying float vS;
varying vec3 vCol;
void main() {
  if (vI <= 0.0) discard;
  float x = abs(vS);
  float prof = uGlow > 0.5 ? exp(-x * x * 4.0) * 0.5 : 1.0 - smoothstep(0.35, 1.0, x);
  // no ray crosses the near name, and the earlier sky's ray passes behind the sentence, not through it
  float m = sideOf() * (1.0 - 0.85 * inRect(uName, gl_FragCoord.xy)) * (1.0 - 0.9 * uSide * inRect(uText, gl_FragCoord.xy));
  if (uSide < 0.5) gl_FragColor = vec4(vCol * vI * prof * m, 1.0);
  else { float a = clamp(vI * prof * m * 0.9, 0.0, 1.0); gl_FragColor = vec4(vec3(0.72, 0.36, 0.08) * a, a); }
}`;

// Banks of fog hung in the corridor at many depths.
const sheetVS = COMMON + /* glsl */ `
attribute vec3 iPos;
attribute vec4 iA; // half width, half height, seed, density
varying vec2 vC;
varying vec2 vN;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float d = -mv.z;
  mv.xy += position.xy * iA.xy;
  gl_Position = d < 0.6 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
  vC = position.xy;
  vN = position.xy * iA.xy * 0.045 + vec2(iA.z, iA.z * 1.7);
  vA = iA.w * smoothstep(0.8, 3.2, d) * (1.0 - 0.6 * hazeOf(d)) * (1.0 - 0.6 * uDim);
}`;
const sheetFS = COMMON + SIDE + /* glsl */ `
uniform sampler2D tHalo;
uniform sampler2D tNoise;
uniform vec2 uRes;
uniform float uTime;
varying vec2 vC;
varying vec2 vN;
varying float vA;
void main() {
  float edge = 1.0 - smoothstep(0.35, 1.0, length(vC));
  float n = texture2D(tNoise, vN + vec2(uTime * 0.006, 0.0)).r * 0.65 + texture2D(tNoise, vN * 2.3 + vec2(0.0, uTime * 0.004)).g * 0.35;
  float a = smoothstep(0.42, 0.85, n) * edge * vA * sideOf();
  vec3 lit = texture2D(tHalo, gl_FragCoord.xy / uRes).rgb;
  vec3 col = uSide > 0.5 ? mix(vec3(0.99, 0.98, 0.95), vec3(1.0, 0.88, 0.66), min(1.0, lit.r * 0.8)) : vec3(0.50, 0.53, 0.56) + lit * 1.4;
  gl_FragColor = vec4(col * a, a);
}`;

// Both fogs from one density field: the present's charcoal and gray, the past's lit mist.
const postMat = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false,
  uniforms: { ...Object.fromEntries(["tHalo", "tNoise", "tCut", "uRes", "uVPA", "uVPB", "uTime", "uDimA", "uDimB"].map((k) => [k, U[k]])) },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform sampler2D tHalo;
uniform sampler2D tNoise;
uniform sampler2D tCut;
uniform vec2 uRes;
uniform vec2 uVPA;
uniform vec2 uVPB;
uniform float uTime;
uniform float uDimA;
uniform float uDimB;
varying vec2 vUv;
void main() {
  vec2 frag = gl_FragCoord.xy;
  float cut = texture2D(tCut, frag / uRes).r;
  vec3 lit = texture2D(tHalo, vUv).rgb;
  vec3 col = vec3(0.0);
  if (cut < 0.999) {
    vec2 q = (frag - uVPA) / uRes.y;
    float r = length(q * vec2(2.0 * uRes.y / uRes.x, 2.0));
    float n1 = texture2D(tNoise, q * vec2(0.30, 0.62) + vec2(uTime * 0.004, 0.11)).r;
    float n2 = texture2D(tNoise, q * vec2(0.75, 1.90) + vec2(-uTime * 0.007, 0.37)).g;
    float n3 = texture2D(tNoise, q * vec2(1.90, 4.60) + vec2(uTime * 0.011, 0.71)).b;
    float wisp = smoothstep(0.28, 0.76, n1 * 0.55 + n2 * 0.30 + n3 * 0.15);
    vec3 amb = mix(vec3(0.330, 0.355, 0.380), vec3(0.200, 0.215, 0.235), smoothstep(0.0, 0.55, r));
    amb = mix(amb, vec3(0.100, 0.110, 0.125), smoothstep(0.45, 1.3, r));
    amb *= (0.80 + 0.42 * wisp) * (1.0 - 0.55 * uDimA);
    col = amb + (1.0 - amb) * (1.0 - exp(-lit * 1.5 * (1.0 - 0.6 * uDimA)));
  }
  if (cut > 0.001) {
    // the same field, smaller and nearer: the sky of an earlier chapter
    vec2 q = (frag - uVPB) / uRes.y;
    float r = length(q * vec2(2.0 * uRes.y / uRes.x, 2.0));
    float n1 = texture2D(tNoise, q * vec2(0.52, 1.10) + vec2(uTime * 0.005, 0.53)).r;
    float n2 = texture2D(tNoise, q * vec2(1.30, 3.10) + vec2(-uTime * 0.008, 0.19)).g;
    float wisp = smoothstep(0.25, 0.80, n1 * 0.65 + n2 * 0.35);
    vec3 amb = mix(vec3(0.915, 0.895, 0.845), vec3(0.735, 0.725, 0.695), smoothstep(0.08, 1.15, r));
    amb *= (0.935 + 0.085 * wisp) * (1.0 - 0.45 * uDimB);
    float l = 1.0 - exp(-dot(lit, vec3(0.5, 0.35, 0.15)) * 1.6);
    vec3 b = mix(amb, vec3(1.0, 0.83, 0.58), l * 0.6);
    col = mix(col, b, cut);
  }
  col += (texture2D(tNoise, frag / 256.0).a - 0.5) * 0.024;
  gl_FragColor = vec4(col, 1.0);
}`,
});

// One wisp in front of the present and behind the past.
const frontMat = new THREE.ShaderMaterial({
  ...OVER, uniforms: { ...Object.fromEntries(["tNoise", "uRes", "uTime", "uText", "uName"].map((k) => [k, U[k]])) },
  vertexShader: /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform sampler2D tNoise;
uniform vec2 uRes;
uniform float uTime;
uniform vec4 uText;
uniform vec4 uName;
float inRect(vec4 r, vec2 p) { return step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.y) * step(p.y, r.w); }
void main() {
  vec2 q = gl_FragCoord.xy / uRes.y;
  float n = texture2D(tNoise, q * vec2(0.20, 0.52) + vec2(uTime * 0.010, 0.29)).r * 0.7 + texture2D(tNoise, q * vec2(0.55, 1.25) + vec2(-uTime * 0.007, 0.61)).g * 0.3;
  float a = smoothstep(0.70, 0.92, n) * 0.24 * (1.0 - 0.85 * max(inRect(uText, gl_FragCoord.xy), inRect(uName, gl_FragCoord.xy)));
  gl_FragColor = vec4(vec3(0.55, 0.57, 0.60) * a, a);
}`,
});

const quad = new THREE.PlaneGeometry(2, 2);
function instanced(count, spec) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.attributes.position);
  const A = {};
  for (const [name, size] of Object.entries(spec)) {
    A[name] = new Float32Array(Math.max(1, count) * size);
    const attr = new THREE.InstancedBufferAttribute(A[name], size);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, attr);
  }
  g.instanceCount = 0;
  return { g, A };
}

// A sky: its own camera, its own banks, lights and rays, its own side of the cut.
function makeSky(side) {
  const cam = new THREE.PerspectiveCamera(FOV, vw / vh, 0.1, 200);
  const turn = new THREE.Matrix4(); // the present sky turns about the open ray
  const own = {
    uSide: { value: side }, uDim: side ? U.uDimB : U.uDimA, uVeil: { value: 2.2 }, uBankN: { value: 0 }, uEye: { value: new THREE.Vector3() },
    uBankP: { value: Array.from({ length: NB }, () => new THREE.Vector4()) }, uBankQ: { value: Array.from({ length: NB }, () => new THREE.Vector4()) },
    uFocal: { value: F * DPR }, uGlow: { value: 0 },
  };
  const uni = (mask, ...k) => ({ ...own, uMaskRes: mask, ...Object.fromEntries(k.map((n) => [n, U[n]])) });
  const shared = ["uSigma", "uTime", "tNoise", "tCut"];
  const mats = {
    halo: new THREE.ShaderMaterial({ ...ADD, uniforms: uni(U.uRtRes, ...shared), vertexShader: haloVS, fragmentShader: haloFS }),
    core: new THREE.ShaderMaterial({ ...(side ? OVER : ADD), uniforms: uni(U.uRes, ...shared, "uRes", "uMinPx", "uText"), vertexShader: coreVS, fragmentShader: coreFS }),
    tie: new THREE.ShaderMaterial({ ...(side ? OVER : ADD), uniforms: uni(U.uRes, ...shared, "uRes", "uDpr", "uName", "uText"), vertexShader: tieVS, fragmentShader: tieFS + BREAK }),
    glow: new THREE.ShaderMaterial({ ...ADD, uniforms: { ...uni(U.uRtRes, ...shared, "uRes", "uDpr", "uName", "uText"), uGlow: { value: 1 } }, vertexShader: tieVS, fragmentShader: tieFS }),
    sheet: new THREE.ShaderMaterial({ ...OVER, uniforms: uni(U.uRes, ...shared, "uRes", "tHalo"), vertexShader: sheetVS, fragmentShader: sheetFS }),
  };
  const roots = { halo: new THREE.Scene(), sheet: new THREE.Scene(), sharp: new THREE.Scene() };
  const groups = Object.fromEntries(Object.entries(roots).map(([k, s]) => { const g = new THREE.Group(); g.matrixAutoUpdate = false; s.add(g); return [k, g]; }));
  return { side, cam, turn, own, mats, roots, groups, lights: null, ties: null, sheets: null, meshes: {} };
}
export const A = makeSky(0), B = makeSky(1);
const fit = (mesh) => { mesh.frustumCulled = false; return mesh; };
function swap(sky, key, group, mesh) {
  sky.meshes[key] = mesh;
  group.add(mesh);
}

// Lights: one halo (in the scattering target) and one core per thing met.
export function initLights(sky, n) {
  for (const k of ["halo", "core"]) { const m = sky.meshes[k]; if (m) { m.parent?.remove(m); m.geometry.dispose(); sky.meshes[k] = null; } }
  sky.halo = instanced(n, { iPos: 3, iA: 4 });
  sky.core = instanced(n, { iPos: 3, iA: 4 });
  sky.halo.g.instanceCount = n; sky.core.g.instanceCount = n;
  swap(sky, "halo", sky.groups.halo, fit(new THREE.Mesh(sky.halo.g, sky.mats.halo)));
  swap(sky, "core", sky.groups.sharp, fit(new THREE.Mesh(sky.core.g, sky.mats.core)));
  sky.meshes.core.renderOrder = 2;
}
export function setLight(sky, i, x, y, z, haloR, haloPk, coreR, corePk, age, lit) {
  const H = sky.halo.A, C = sky.core.A, j = i * 3, k = i * 4;
  H.iPos[j] = x; H.iPos[j + 1] = y; H.iPos[j + 2] = z;
  C.iPos[j] = x; C.iPos[j + 1] = y; C.iPos[j + 2] = z;
  H.iA[k] = haloR; H.iA[k + 1] = haloPk; H.iA[k + 2] = age; H.iA[k + 3] = lit;
  C.iA[k] = coreR; C.iA[k + 1] = corePk; C.iA[k + 2] = age; C.iA[k + 3] = lit;
}
export function lightsDone(sky) {
  for (const s of [sky.halo, sky.core]) if (s) { s.g.attributes.iPos.needsUpdate = true; s.g.attributes.iA.needsUpdate = true; }
}

// Rays: a few lit lines between lights. The glow copy throws their light into the fog (the present only on phones).
export function initTies(sky, n) {
  for (const k of ["tie", "glow"]) { const m = sky.meshes[k]; if (m) { m.parent?.remove(m); sky.meshes[k] = null; } }
  if (sky.ties) sky.ties.g.dispose();
  sky.ties = instanced(n, { iA: 3, iB: 3, iT: 4 });
  sky.ties.g.instanceCount = n;
  const t = fit(new THREE.Mesh(sky.ties.g, sky.mats.tie));
  t.renderOrder = 1;
  sky.groups.sharp.add(t);
  sky.meshes.tie = t;
  if (!(PHONE && sky.side)) { const g = fit(new THREE.Mesh(sky.ties.g, sky.mats.glow)); sky.groups.halo.add(g); sky.meshes.glow = g; }
}
export function setTie(sky, i, ax, ay, az, bx, by, bz, inten, age, lit, width) {
  if (!sky.ties || i >= sky.ties.g.instanceCount) return;
  const A_ = sky.ties.A.iA, B_ = sky.ties.A.iB, T = sky.ties.A.iT, j = i * 3, k = i * 4;
  A_[j] = ax; A_[j + 1] = ay; A_[j + 2] = az;
  B_[j] = bx; B_[j + 1] = by; B_[j + 2] = bz;
  T[k] = inten; T[k + 1] = age; T[k + 2] = lit; T[k + 3] = width * DPR;
}
export function tiesDone(sky) {
  if (!sky.ties) return;
  for (const k of ["iA", "iB", "iT"]) sky.ties.g.attributes[k].needsUpdate = true;
}

// Banks from depth 6.8 to z1 (world units ahead of the eye), corridor half-size xc, yc.
export function initBanks(sky, count, z1, xc, yc, seed) {
  count = Math.min(NB, count);
  if (sky.meshes.sheet) { sky.meshes.sheet.parent?.remove(sky.meshes.sheet); sky.meshes.sheet.geometry.dispose(); }
  const s = instanced(count, { iPos: 3, iA: 4 });
  for (let i = 0; i < count; i++) {
    const id = `${seed}${i}`;
    const t = 1 - (i + 0.5) / count, z = 6.8 + t * (z1 - 6.8); // the nearest layer stands clear of every bank
    const u = (rnd(id, "u") * 2 - 1) * 0.8, v = (rnd(id, "v") * 2 - 1) * 0.7;
    const hw = (0.55 + 0.5 * rnd(id, "w")) * xc * (0.5 + z / 12);
    s.A.iPos.set([u * xc * (0.4 + z / 14), v * yc * (0.4 + z / 14), -z], i * 3);
    s.A.iA.set([hw, hw * 0.45, rnd(id, "s") * 9, (sky.side ? 0.2 : 0.16) + 0.16 * rnd(id, "d")], i * 4);
    sky.own.uBankP.value[i].set(u * xc * (0.4 + z / 14), v * yc * (0.4 + z / 14), -z, hw);
    sky.own.uBankQ.value[i].set(hw * 0.45, rnd(id, "s") * 9, (sky.side ? 0.2 : 0.16) + 0.16 * rnd(id, "d"), 0);
  }
  s.g.instanceCount = count;
  sky.own.uBankN.value = count;
  const m = fit(new THREE.Mesh(s.g, sky.mats.sheet));
  sky.groups.sheet.add(m);
  sky.meshes.sheet = m;
}

// depth: how far down the corridor the eye stands. ox, oy: the vanishing point moved by (CSS px). zoom < 1
// makes the sky smaller on screen (the earlier sky is a smaller one). sx: the eye's sideways shift (world).
const _m = new THREE.Matrix4();
export function setCam(sky, depth, ox = 0, oy = 0, zoom = 1, sx = 0, sy = 0) {
  const c = sky.cam;
  c.position.set(sx, sy, -depth);
  c.zoom = zoom;
  if (ox || oy) c.setViewOffset(vw, vh, -ox, -oy, vw, vh); else c.clearViewOffset();
  c.updateProjectionMatrix();
  c.updateMatrixWorld(true);
  (sky.side ? U.uVPB : U.uVPA).value.set((vw / 2 + ox) * DPR, (vh / 2 - oy) * DPR);
  sky.own.uFocal.value = F * DPR * zoom;
  eye(sky);
}
function eye(sky) {
  _m.copy(sky.turn).invert();
  sky.own.uEye.value.copy(sky.cam.position).applyMatrix4(_m);
}
// The present sky turned by angle about the line through p and q (world points).
const _ax = new THREE.Vector3(), _r = new THREE.Matrix4(), _t = new THREE.Matrix4();
export function setTurn(sky, p, q, angle) {
  if (!angle || !p || !q) sky.turn.identity();
  else {
    _ax.set(q.x - p.x, q.y - p.y, q.z - p.z).normalize();
    sky.turn.makeTranslation(p.x, p.y, p.z).multiply(_r.makeRotationAxis(_ax, angle)).multiply(_t.makeTranslation(-p.x, -p.y, -p.z));
  }
  for (const g of Object.values(sky.groups)) { g.matrix.copy(sky.turn); g.matrixWorldNeedsUpdate = true; }
  eye(sky);
}
const _v = new THREE.Vector3();
export function proj(sky, x, y, z) {
  _v.set(x, y, z).applyMatrix4(sky.turn).applyMatrix4(sky.cam.matrixWorldInverse);
  const d = -_v.z;
  _v.applyMatrix4(sky.cam.projectionMatrix);
  return { sx: (_v.x * 0.5 + 0.5) * vw, sy: (1 - (_v.y * 0.5 + 0.5)) * vh, d };
}
// The world point (in the sky's own frame) that shows at CSS pixel (x, y), d units in front of the eye.
export function unproj(sky, x, y, d) {
  const c = sky.cam;
  const dir = new THREE.Vector3((x / vw) * 2 - 1, 1 - (y / vh) * 2, 0.5).unproject(c).sub(c.position).normalize();
  const p = c.position.clone().addScaledVector(dir, d / -dir.z);
  return p.applyMatrix4(_m.copy(sky.turn).invert());
}
// A screen rectangle (CSS px) as a device-px uniform, origin bottom left.
export function setRect(name, r) {
  const v = U[name].value;
  if (!r) v.set(0, 0, 0, 0); else v.set(r.left * DPR, (vh - r.bottom) * DPR, r.right * DPR, (vh - r.top) * DPR);
}

const postScene = new THREE.Scene(), frontScene = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
postScene.add(fit(new THREE.Mesh(quad, postMat)));
frontScene.add(fit(new THREE.Mesh(quad, frontMat)));
let showB = true;
export function inner(on) { showB = on; }
export function draw() {
  if (!renderer || glError) return;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(A.roots.halo, A.cam);
  if (showB) renderer.render(B.roots.halo, B.cam);
  renderer.setRenderTarget(null);
  renderer.render(postScene, flat);
  renderer.render(A.roots.sheet, A.cam);
  renderer.render(A.roots.sharp, A.cam);
  renderer.render(frontScene, flat);
  if (showB) { renderer.render(B.roots.sheet, B.cam); renderer.render(B.roots.sharp, B.cam); }
}
// Block until the frame is really drawn (the capture browser rasterises in software).
export function sync() {
  if (gl && !glError) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}
