// Fog of Memory: the drawing. Scattering halos go into a small float target; one full-screen pass lays the
// fog and lets the halo light catch on its banks; cores and names are drawn sharp on top.
import * as THREE from "three";
import { vw, vh, DPR as CSS_DPR, PHONE, F, FOV, rnd, lerp } from "./field.js";

export const TRAIL = 60;
const qs = new URLSearchParams(location.search);
const canvas = document.querySelector("#fog");
// Device limits: pixel ratio at most 2 and no side of the drawing buffer (or any texture) over 4096 px.
const MAXSIDE = 4096;
const DPR = Math.min(CSS_DPR, 2, MAXSIDE / Math.max(vw, vh));
// Without WebGL (or with ?gl=0, which takes the same path) the page still works: the fog is simply not
// drawn, and labels, Find and entries are plain DOM. A shader that fails to compile or link on the real
// device, or a lost context, sends the page down the same path (see fail()).
let renderer = null;
if (qs.get("gl") !== "0") {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: false });
    if (!renderer.getContext() || renderer.getContext().isContextLost()) renderer = null;
  } catch { renderer = null; }
}
export const GL = !!renderer;
let glError = renderer ? null : "WebGL is off here";
const failed = [];
// Every way the drawing can break ends here: the canvas goes, the page carries on without it.
function fail(why) {
  if (glError && glError !== "WebGL is off here") return;
  glError = String(why || "WebGL failed").slice(0, 400);
  canvas.style.visibility = "hidden";
  console.warn("fog drawing switched off:", glError);
  for (const f of failed) f(glError);
}
export const glOK = () => !!renderer && !glError;
export function onGLFail(fn) { failed.push(fn); if (renderer && glError) fn(glError); }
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
} else { canvas.width = Math.round(vw * DPR); canvas.height = Math.round(vh * DPR); }
const BW = canvas.width, BH = canvas.height;
const gl = renderer ? renderer.getContext() : null;
const MAXTEX = gl ? Math.min(MAXSIDE, gl.getParameter(gl.MAX_TEXTURE_SIZE)) : MAXSIDE;
const floatOK = !!gl && !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
const hs = PHONE ? 3 : 2;
const rt = new THREE.WebGLRenderTarget(Math.min(MAXTEX, Math.ceil(BW / hs)), Math.min(MAXTEX, Math.ceil(BH / hs)), {
  type: floatOK ? THREE.HalfFloatType : THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  depthBuffer: false, generateMipmaps: false,
});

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
        out[y * N + x] = lerp(lerp(g[ya + xa], g[ya + xb], sx), lerp(g[yb + xa], g[yb + xb], sx), sy);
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

export const U = {
  uSigma: { value: 0.075 }, uDay: { value: 0 }, /* the daylight palette was cut in round 3 */ uVeil: { value: 2.2 }, uBankN: { value: 0 },
  uBankP: { value: Array.from({ length: 30 }, () => new THREE.Vector4()) }, uBankQ: { value: Array.from({ length: 30 }, () => new THREE.Vector4()) }, uDim: { value: 0 }, uTime: { value: 0 }, uLive: { value: 0 },
  uRes: { value: new THREE.Vector2(BW, BH) }, uFocal: { value: F * DPR }, uMinPx: { value: 1.25 * DPR }, uDpr: { value: DPR }, uGlow: { value: 0 },
  uMaskA: { value: new THREE.Vector4(0, 0, 0, 0) }, uMaskB: { value: new THREE.Vector4(0, 0, 0, 0) },
  uVP: { value: new THREE.Vector2(BW / 2, BH / 2) }, uPocket: { value: new THREE.Vector4(0, 0, 1, 1) }, uPocketAmt: { value: 0 },
  tNoise: { value: makeNoise() }, tHalo: { value: rt.texture },
};
const pick = (...k) => Object.fromEntries(k.map((n) => [n, U[n]]));
const ADD = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true };
const OVER = { ...ADD, blendDst: THREE.OneMinusSrcAlphaFactor };

// Fog between the eye and a light: more of it with distance. Lights the camera is passing fade out.
const COMMON = /* glsl */ `
uniform float uSigma;
uniform float uDim;
float hazeOf(float d) { return 1.0 - exp(-uSigma * max(d - 4.5, 0.0)); }
float nearFade(float d) { return smoothstep(3.0, 4.2, d); }
`;

// The banks between the eye and a point, each as thin or thick as it is drawn there: a light (or a name) is
// veiled by every bank in front of it and by none behind it, using the same noise the banks are drawn with.
const VEIL = /* glsl */ `
uniform vec4 uBankP[30]; // x, y, z, half width
uniform vec4 uBankQ[30]; // half height, seed, density, -
uniform int uBankN;
uniform float uVeil;
uniform float uTime;
uniform sampler2D tNoise;
float veilOf(vec3 L) {
  float v = 1.0;
  for (int i = 0; i < 30; i++) {
    if (i >= uBankN) break;
    vec4 P = uBankP[i]; vec4 Q = uBankQ[i];
    if (P.z >= cameraPosition.z - 0.8 || P.z <= L.z) continue;
    vec2 xy = mix(cameraPosition.xy, L.xy, (P.z - cameraPosition.z) / (L.z - cameraPosition.z));
    vec2 loc = (xy - P.xy) / vec2(P.w, Q.x);
    float edge = 1.0 - smoothstep(0.35, 1.0, length(loc));
    if (edge <= 0.0) continue;
    vec2 nv = loc * vec2(P.w, Q.x) * 0.045 + vec2(Q.y, Q.y * 1.7);
    float n = texture2D(tNoise, nv + vec2(uTime * 0.006, 0.0)).r * 0.65 + texture2D(tNoise, nv * 2.3 + vec2(0.0, uTime * 0.004)).g * 0.35;
    float dz = cameraPosition.z - P.z;
    float a = smoothstep(0.42, 0.85, n) * edge * Q.z * smoothstep(0.8, 3.2, dz) * (1.0 - 0.6 * hazeOf(dz));
    v *= 1.0 - min(0.9, uVeil * a);
  }
  return v;
}
`;
const VU = ["uBankP", "uBankQ", "uBankN", "uVeil", "uTime", "tNoise"];

const haloMat = new THREE.ShaderMaterial({
  ...ADD, uniforms: pick("uSigma", "uDim", "uDay", ...VU),
  vertexShader: COMMON + VEIL + /* glsl */ `
attribute vec3 iPos;
attribute vec4 iA; // radius (world), peak, age, exempt from dimming
uniform float uDay;
varying vec2 vC;
varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float d = -mv.z;
  float hz = hazeOf(d);
  mv.xy += position.xy * iA.x * (1.0 + 1.1 * hz); // with distance the glow spreads into the fog
  gl_Position = d < 0.8 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
  vC = position.xy;
  vec3 tint = mix(vec3(1.0, 0.70, 0.36), vec3(0.58, 0.67, 0.78), clamp(iA.z * 0.9 + hz * 0.25, 0.0, 1.0));
  vCol = tint * mix(1.0, 1.4, uDay) * iA.y * nearFade(d) * mix(1.0, 0.45, hz) * mix(1.0 - uDim, 1.0, iA.w) * mix(veilOf(iPos), 1.0, iA.w);
}`,
  fragmentShader: /* glsl */ `
varying vec2 vC;
varying vec3 vCol;
void main() {
  float t = max(0.0, 1.0 - length(vC));
  gl_FragColor = vec4(vCol * t * t * (0.35 + 0.65 * t * t), 1.0);
}`,
});

const postMat = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, uniforms: pick("tHalo", "tNoise", "uRes", "uVP", "uTime", "uPocket", "uPocketAmt", "uDay"),
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform sampler2D tHalo;
uniform sampler2D tNoise;
uniform vec2 uRes;
uniform vec2 uVP;
uniform float uTime;
uniform vec4 uPocket;
uniform float uPocketAmt;
uniform float uDay;
varying vec2 vUv;
void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 q = (frag - uVP) / uRes.y;
  float r = length(q * vec2(2.0 * uRes.y / uRes.x, 2.0));
  // fog banks at three scales, stretched sideways
  float n1 = texture2D(tNoise, q * vec2(0.30, 0.62) + vec2(uTime * 0.004, 0.11)).r;
  float n2 = texture2D(tNoise, q * vec2(0.75, 1.90) + vec2(-uTime * 0.007, 0.37)).g;
  float n3 = texture2D(tNoise, q * vec2(1.90, 4.60) + vec2(uTime * 0.011, 0.71)).b;
  float wisp = smoothstep(0.28, 0.76, n1 * 0.55 + n2 * 0.30 + n3 * 0.15);
  // the fog's own gray: pale where the corridor runs deep, dark at the rim
  vec3 amb = mix(vec3(0.330, 0.355, 0.380), vec3(0.200, 0.215, 0.235), smoothstep(0.0, 0.55, r));
  amb = mix(amb, vec3(0.100, 0.110, 0.125), smoothstep(0.45, 1.3, r));
  amb *= 0.80 + 0.42 * wisp;
  // a pocket the arrived light has cleared
  float pk = uPocketAmt * (1.0 - smoothstep(0.55, 1.0, length((frag - uPocket.xy) / uPocket.zw)));
  amb *= 1.0 - 0.62 * pk;
  // lamp light scattered in the fog, caught on the banks
  vec3 lit = texture2D(tHalo, vUv).rgb * (0.35 + 1.25 * wisp);
  vec3 col = amb + (1.0 - amb) * (1.0 - exp(-lit * 1.5));
  if (uDay > 0.5) { // pale luminous fog: brightest down the corridor, lamps tint the mist warm
    vec3 dayAmb = mix(vec3(0.93, 0.92, 0.89), vec3(0.74, 0.75, 0.76), smoothstep(0.1, 1.2, r)) * (0.94 + 0.09 * wisp) * (1.0 - 0.10 * pk);
    col = mix(dayAmb, vec3(1.0, 0.80, 0.52), (1.0 - exp(-lit * 1.1)) * 0.55);
  }
  col += (texture2D(tNoise, frag / 256.0).a - 0.5) * 0.024;
  gl_FragColor = vec4(col, 1.0);
}`,
});

const coreMat = new THREE.ShaderMaterial({
  ...ADD, uniforms: pick("uSigma", "uDim", "uRes", "uFocal", "uMinPx", "uPocket", "uPocketAmt", ...VU),
  vertexShader: COMMON + VEIL + /* glsl */ `
attribute vec3 iPos;
attribute vec4 iA; // radius (world), peak, age, exempt
uniform vec2 uRes;
uniform float uFocal;
uniform float uMinPx;
uniform vec4 uPocket;
uniform float uPocketAmt;
varying vec2 vC;
varying vec3 vCol;
varying float vI;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float d = -mv.z;
  vec4 clip = projectionMatrix * mv;
  vec2 ndc = clip.xy / clip.w;
  float hz = hazeOf(d);
  float soft = 1.0 + 0.5 * hz; // fog softens a far light a little; it does not swell
  float rpx = max(iA.x * uFocal / max(d, 0.01), uMinPx) * soft;
  gl_Position = d < 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(ndc + position.xy * rpx * 3.0 / uRes * 2.0, 0.0, 1.0);
  vC = position.xy;
  vec2 fp = (ndc * 0.5 + 0.5) * uRes;
  float pk = uPocketAmt * (1.0 - smoothstep(0.55, 1.0, length((fp - uPocket.xy) / uPocket.zw))) * (1.0 - iA.w);
  vI = iA.y * (1.0 - 0.5 * iA.z) * (1.0 - 0.9 * hz) * mix(veilOf(iPos), 1.0, iA.w) * nearFade(d) * mix(1.0 - uDim, 1.0, iA.w) * (1.0 - 0.9 * pk);
  vCol = mix(vec3(1.0, 0.80, 0.50), vec3(0.74, 0.82, 0.92), clamp(iA.z * 0.9 + hz * 0.3, 0.0, 1.0));
}`,
  fragmentShader: /* glsl */ `
varying vec2 vC;
varying vec3 vCol;
varying float vI;
void main() {
  float r = length(vC) * 3.0;
  float disc = exp(-r * r * 1.15);
  float skirt = 0.20 / (1.0 + r * r * 1.4) * smoothstep(3.0, 1.0, r);
  gl_FragColor = vec4(mix(vCol, vec3(1.0, 0.97, 0.90), disc * 0.75) * (disc + skirt) * vI, 1.0);
}`,
});

const quad = new THREE.PlaneGeometry(2, 2);
export function instanced(count, spec) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute("position", quad.attributes.position);
  const A = {};
  for (const [name, size] of Object.entries(spec)) {
    A[name] = new Float32Array(count * size);
    const attr = new THREE.InstancedBufferAttribute(A[name], size);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(name, attr);
  }
  g.instanceCount = 0;
  return { g, A };
}
const haloScene = new THREE.Scene(), postScene = new THREE.Scene(), sharpScene = new THREE.Scene();
const add = (scene, geo, mat, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; scene.add(m); if (meshes) meshes.push(m); return m; };
let halo = null, core = null;
let meshes = null;
add(postScene, quad, postMat, 0);

// Old buffers are released on the GPU each time the sky is rebuilt (a bookmark change, a lowering), so
// moving the bookmark many times never grows memory.
const drop = (m) => { m.parent?.remove(m); if (m.geometry !== quad) m.geometry.dispose(); };
export function initLights(n) {
  for (const m of meshes ?? []) drop(m);
  meshes = [];
  halo = instanced(n + TRAIL, { iPos: 3, iA: 4 });
  core = instanced(n, { iPos: 3, iA: 4 });
  add(haloScene, halo.g, haloMat, 0);
  add(sharpScene, core.g, coreMat, 1);
  halo.g.instanceCount = n + TRAIL;
  core.g.instanceCount = n;
}
const put = (set, i, x, y, z, a, b, c, d) => {
  set.A.iPos.set([x, y, z], i * 3);
  set.A.iA.set([a, b, c, d], i * 4);
  set.g.attributes.iPos.needsUpdate = true;
  set.g.attributes.iA.needsUpdate = true;
};
export const setHalo = (i, x, y, z, radius, peak, age, exempt) => put(halo, i, x, y, z, radius, peak, age, exempt);
export const setCore = (i, x, y, z, radius, peak, age, exempt) => put(core, i, x, y, z, radius, peak, age, exempt);
// Banks of fog hung in the corridor at many depths: the camera flies through them, near banks slide past
// faster than far ones, and lamp light from the halo target catches on them.
const sheetMat = new THREE.ShaderMaterial({
  ...OVER, uniforms: pick("tHalo", "tNoise", "uRes", "uTime", "uSigma", "uDay"),
  vertexShader: COMMON + /* glsl */ `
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
  vA = iA.w * smoothstep(0.8, 3.2, d) * (1.0 - 0.6 * hazeOf(d));
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tHalo;
uniform sampler2D tNoise;
uniform vec2 uRes;
uniform float uTime;
uniform float uDay;
varying vec2 vC;
varying vec2 vN;
varying float vA;
void main() {
  float edge = 1.0 - smoothstep(0.35, 1.0, length(vC));
  float n = texture2D(tNoise, vN + vec2(uTime * 0.006, 0.0)).r * 0.65 + texture2D(tNoise, vN * 2.3 + vec2(0.0, uTime * 0.004)).g * 0.35;
  float a = smoothstep(0.42, 0.85, n) * edge * vA;
  vec3 lit = texture2D(tHalo, gl_FragCoord.xy / uRes).rgb;
  vec3 col = uDay > 0.5 ? mix(vec3(0.97, 0.96, 0.94), vec3(1.0, 0.86, 0.64), min(1.0, lit.r * 0.8)) : vec3(0.50, 0.53, 0.56) + lit * 1.4;
  gl_FragColor = vec4(col * a, a);
}`,
});
const sheetScene = new THREE.Scene();
let sheets = null;
// Banks from depth z0 to z1 (world units ahead of the reader), corridor half-size xc, yc.
export function initSheets(count, z1, xc, yc) {
  if (sheets) { sheetScene.remove(sheets.mesh); sheets.g.dispose(); }
  sheets = instanced(count, { iPos: 3, iA: 4 });
  for (let i = 0; i < count; i++) {
    const t = 1 - (i + 0.5) / count, z = 6.8 + t * (z1 - 6.8); // the nearest layer (reader's chapter, z 6) stands clear of every bank
    const u = (rnd("bank" + i, "u") * 2 - 1) * 0.8, v = (rnd("bank" + i, "v") * 2 - 1) * 0.7;
    const hw = (0.55 + 0.5 * rnd("bank" + i, "w")) * xc * (0.5 + z / 12);
    sheets.A.iPos.set([u * xc * (0.4 + z / 14), v * yc * (0.4 + z / 14), -z], i * 3);
    sheets.A.iA.set([hw, hw * 0.45, rnd("bank" + i, "s") * 9, 0.16 + 0.16 * rnd("bank" + i, "d")], i * 4);
  }
  sheets.g.instanceCount = count;
  U.uBankN.value = Math.min(30, count);
  for (let i = 0; i < Math.min(30, count); i++) {
    const P = sheets.A.iPos, A = sheets.A.iA;
    U.uBankP.value[i].set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], A[i * 4]);
    U.uBankQ.value[i].set(A[i * 4 + 1], A[i * 4 + 2], A[i * 4 + 3], 0);
  }
  sheets.mesh = new THREE.Mesh(sheets.g, sheetMat);
  sheets.mesh.frustumCulled = false;
  sheetScene.add(sheets.mesh);
}

// Ties: a line between two lights for each pair a fact connects. Drawn in screen space between the two
// projected ends (so a tie keeps a steady width), each end hazed and veiled at its own depth, so a tie that
// runs back to an old light fades into the fog along its length. Lit ties are also drawn wide and soft into
// the halo target, where their light scatters on the banks like a lamp's.
const tieVS = COMMON + VEIL + /* glsl */ `
attribute vec3 iA;
attribute vec3 iB;
attribute vec4 iT; // intensity, age of the tie, lit, width (device px)
uniform vec2 uRes;
uniform float uDpr;
uniform float uGlow;
varying float vI;
varying float vS;
varying float vT;
varying vec3 vCol;
varying float vLit;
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
  float gap = min(len * 0.3, 6.0 * uDpr); // a little air round each light
  vec2 p = mix(pa + dir * gap, pb - dir * gap, t);
  float w = iT.w * (uGlow > 0.5 ? 7.0 : 1.0) * 0.5 + uDpr;
  p += vec2(-dir.y, dir.x) * position.y * w;
  gl_Position = vec4(p / (0.5 * uRes), 0.0, 1.0);
  float d = mix(-a.z, -b.z, t);
  float hz = hazeOf(d);
  float veil = mix(veilOf(t < 0.5 ? iA : iB), 1.0, 0.7 * iT.z);
  vI = iT.x * (1.0 - 0.85 * hz) * veil * smoothstep(1.2, 2.6, d) * mix(1.0 - uDim, 1.0, iT.z);
  vS = position.y;
  vT = t;
  vLit = iT.z;
  vCol = mix(mix(vec3(1.0, 0.80, 0.52), vec3(0.62, 0.70, 0.80), clamp(iT.y * 0.85 + hz * 0.4, 0.0, 1.0)), vec3(1.0, 0.74, 0.40), iT.z * 0.8);
}`;
const tieFS = /* glsl */ `
uniform float uGlow;
uniform float uTime;
uniform vec4 uMaskA; // device px, origin bottom left: an open entry's prose; no tie crosses it
uniform vec4 uMaskB; // the header's words
float inRect(vec4 r, vec2 p) { return step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.y) * step(p.y, r.w); }
varying float vI;
varying float vS;
varying float vT;
varying vec3 vCol;
varying float vLit;
void main() {
  if (vI <= 0.0) discard;
  float x = abs(vS);
  float prof = uGlow > 0.5 ? exp(-x * x * 4.0) * 0.5 : 1.0 - smoothstep(0.35, 1.0, x);
  // on a lit tie a bead of light runs out from the focus: the act of remembering what joins them
  float bead = vLit * exp(-pow((fract(uTime * 0.32) * 1.4 - 0.2 - vT) * 7.0, 2.0)) * 0.9;
  float m = (1.0 - 0.95 * inRect(uMaskA, gl_FragCoord.xy)) * (1.0 - 0.8 * inRect(uMaskB, gl_FragCoord.xy));
  if (uGlow > 0.5) m *= 0.12 + 0.88 * vLit; // only lit ties throw much light into the fog
  gl_FragColor = vec4(vCol * vI * prof * (1.0 + bead) * m, 1.0);
}`;
const BREAK = qs.get("glbreak") === "1" ? "\nthis line is not GLSL;" : ""; // positive control for fail()
const tieMat = new THREE.ShaderMaterial({ ...ADD, uniforms: pick("uSigma", "uDim", "uRes", "uDpr", "uGlow", "uMaskA", "uMaskB", ...VU), vertexShader: tieVS, fragmentShader: tieFS + BREAK });
const tieGlowMat = new THREE.ShaderMaterial({ ...ADD, uniforms: { ...pick("uSigma", "uDim", "uRes", "uDpr", "uMaskA", "uMaskB", ...VU), uGlow: { value: 1 } }, vertexShader: tieVS, fragmentShader: tieFS });
let ties = null, tieMeshes = [];
export const MAXTIES = 3000;
export function initTies(n) {
  for (const m of tieMeshes) m.parent?.remove(m);
  if (ties) ties.g.dispose(); // both meshes share one geometry
  ties = instanced(Math.max(1, Math.min(n, MAXTIES)), { iA: 3, iB: 3, iT: 4 });
  const m1 = new THREE.Mesh(ties.g, tieMat), m2 = new THREE.Mesh(ties.g, tieGlowMat);
  for (const m of [m1, m2]) m.frustumCulled = false;
  sharpScene.add(m1); haloScene.add(m2);
  tieMeshes = [m1, m2];
  ties.g.instanceCount = Math.min(n, MAXTIES);
}
export function setTie(i, ax, ay, az, bx, by, bz, inten, age, lit, width) {
  if (!ties || i >= MAXTIES) return; // no allocation here: it runs for every tie on every moving frame
  const A = ties.A.iA, B = ties.A.iB, T = ties.A.iT, j = i * 3, k = i * 4;
  A[j] = ax; A[j + 1] = ay; A[j + 2] = az;
  B[j] = bx; B[j + 1] = by; B[j + 2] = bz;
  T[k] = inten; T[k + 1] = age; T[k + 2] = lit; T[k + 3] = width * DPR;
}
// Keep ties off a screen rectangle (CSS px) or clear it (null). which: "A" or "B".
export function tieMask(which, r) {
  const v = U["uMask" + which].value;
  if (!r) v.set(0, 0, 0, 0);
  else v.set(r.left * DPR, (vh - r.bottom) * DPR, r.right * DPR, (vh - r.top) * DPR);
}
export function tiesDone() {
  if (!ties) return;
  for (const k of ["iA", "iB", "iT"]) ties.g.attributes[k].needsUpdate = true;
}

export const cam = new THREE.PerspectiveCamera(FOV, vw / vh, 0.1, 200);
// depth: how far down the corridor the camera stands. ox, oy: the vanishing point shifted right and up (CSS px).
export const sway = { x: 0, y: 0 }; // a small sideways shift of the eye: parallax that shows the depth at rest
export function setCam(depth, ox, oy) {
  cam.position.set(sway.x, sway.y, -depth);
  if (ox || oy) cam.setViewOffset(vw, vh, -ox, oy, vw, vh); else cam.clearViewOffset();
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  U.uVP.value.set((vw / 2 + ox) * DPR, (vh / 2 + oy) * DPR);
}
const _v = new THREE.Vector3();
export function proj(x, y, z) {
  _v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
  const d = -_v.z;
  _v.applyMatrix4(cam.projectionMatrix);
  return { sx: (_v.x * 0.5 + 0.5) * vw, sy: (1 - (_v.y * 0.5 + 0.5)) * vh, d };
}
// The world point that shows at CSS pixel (x, y), d units in front of the camera.
export function unproj(x, y, d) {
  const dir = new THREE.Vector3((x / vw) * 2 - 1, 1 - (y / vh) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
  return cam.position.clone().addScaledVector(dir, d / -dir.z);
}

export function draw() {
  if (!renderer || glError) return;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 1);
  renderer.clear();
  renderer.render(haloScene, cam);
  renderer.setRenderTarget(null);
  renderer.render(postScene, cam);
  renderer.render(sheetScene, cam);
  renderer.render(sharpScene, cam);
}
// Block until the frame is really drawn (the capture browser rasterises in software).
export function sync() {
  if (gl && !glError) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}
