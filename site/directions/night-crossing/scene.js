// Night Crossing: the drawing. Two full-screen passes, no meshes.
// Pass A (half resolution): the slope of the river surface wherever a camera ray meets the water.
// Pass B (full resolution): every pixel casts one ray against the water, a landing stage and two harbour
// walls (z = -D: the bank you face first; z = +D: the other bank). Water pixels bend the ray by pass A's
// slope, reflect it, and sample whatever the reflected ray meets on a wall: the harbour canvas and, inside the
// lettered panel, the OPPOSITE passage's canvas texture. So the words in the river are really in the river.
import * as THREE from "three";

const COMMON = /* glsl */ `
uniform vec2 uRes; uniform float uF; uniform vec2 uC; uniform vec3 uCam; uniform float uYaw; uniform float uPitch;
uniform float uT;
vec3 rayDir(vec2 fc) {
  float sx = fc.x, sy = uRes.y - fc.y;
  vec3 d = vec3((sx - uC.x) / uF, -(sy - uC.y) / uF, -1.0);
  float cp = cos(uPitch), sp = sin(uPitch);
  d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
  float cy = cos(uYaw), sy2 = sin(uYaw);
  d = vec3(d.x * cy + d.z * sy2, d.y, -d.x * sy2 + d.z * cy);
  return normalize(d);
}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

const VERT = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG_A = /* glsl */ `
${COMMON}
uniform float uScale; uniform float uAmp; uniform float uEnc;
float hgt(vec2 p) {
  float h = 0.0;
  h += 0.50 * sin(p.y * 1.7 + p.x * 0.21 + uT);
  h += 0.32 * sin(p.y * 3.1 - p.x * 0.47 + 1.7 + uT * 1.3);
  h += 0.18 * sin(p.y * 5.9 + p.x * 0.83 + 4.1);
  h += 0.55 * vnoise(vec2(p.x * 0.55, p.y * 2.2));
  h += 0.12 * vnoise(vec2(p.x * 1.9, p.y * 6.5) + 7.0);
  return h;
}
void main() {
  vec3 d = rayDir(gl_FragCoord.xy * uScale);
  if (d.y > -1e-4) { gl_FragColor = vec4(0.5, 0.5, 0.0, 1.0); return; }
  float t = -uCam.y / d.y; vec3 P = uCam + t * d;
  float e = 0.04;
  float h0 = hgt(P.xz);
  vec2 g = vec2(hgt(P.xz + vec2(e, 0.0)) - h0, hgt(P.xz + vec2(0.0, e)) - h0) / e;
  g *= uAmp / (1.0 + t * 0.03);
  g.y *= 0.3; // calm along the line of sight, so reflected lines do not shear into each other
  gl_FragColor = vec4(clamp(g * uEnc * 0.5 + 0.5, 0.0, 1.0), 0.0, 1.0);
}
`;

const FRAG_B = /* glsl */ `
${COMMON}
uniform sampler2D uRip; uniform float uEnc;
uniform float uD; uniform vec2 uSet; // half width U, height Hs of each harbour canvas, in world units
uniform sampler2D uSetL; uniform sampler2D uSetE;
uniform sampler2D uTRL; uniform sampler2D uTRE; uniform sampler2D uTDL; uniform sampler2D uTDE;
uniform vec4 uRRL; uniform vec4 uRRE; uniform vec4 uRDL; uniform vec4 uRDE;
uniform vec4 uOn; // direct text L, direct text E, reflected text L, reflected text E
uniform float uMirror;
uniform float uHl; uniform float uLd; uniform float uFog;
uniform vec3 uLampD[16]; uniform vec3 uLampR[16]; uniform int uNL;
uniform vec3 uSkyTop; uniform vec3 uSkyHor; uniform vec3 uWater;

vec3 sky(vec3 d) {
  float e = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uSkyHor, uSkyTop, pow(smoothstep(0.0, 0.6, e), 0.75));
  return c + vec3(0.05, 0.035, 0.0) * exp(-e * 18.0);
}
vec4 setAt(sampler2D s, vec2 uy) {
  if (uy.y < 0.0 || uy.y > uSet.y) return vec4(0.0);
  return texture2D(s, vec2((uy.x + uSet.x) / (2.0 * uSet.x), uy.y / uSet.y));
}
vec4 textAt(sampler2D tx, vec4 r, vec2 uy, bool flip) {
  if (uy.x < r.x || uy.x > r.y || uy.y < r.z || uy.y > r.w) return vec4(0.0);
  float tv = (uy.y - r.z) / (r.w - r.z);
  if (flip) tv = 1.0 - tv;
  return texture2D(tx, vec2((uy.x - r.x) / (r.y - r.x), tv));
}
// Walls and sky only. refl: the ray has come off the water, so walls show their reflected text.
vec3 walls(vec3 o, vec3 d, bool refl, out float tHit) {
  tHit = 1e9; vec3 col = sky(d);
  if (d.z < 0.0) {
    float t = (-uD - o.z) / d.z;
    if (t > 0.0) {
      vec3 P = o + t * d; vec2 uy = P.xy;
      vec4 s = setAt(uSetL, uy);
      if (s.a > 0.004) {
        col = mix(col, s.rgb, s.a); tHit = t;
        vec4 tx = refl ? (uOn.z > 0.5 ? textAt(uTRL, uRRL, uy, uMirror < 0.5) : vec4(0.0)) : (uOn.x > 0.5 ? textAt(uTDL, uRDL, uy, false) : vec4(0.0));
        col = mix(col, tx.rgb, tx.a);
      }
    }
  } else if (d.z > 0.0) {
    float t = (uD - o.z) / d.z;
    if (t > 0.0) {
      vec3 P = o + t * d; vec2 uy = vec2(-P.x, P.y);
      vec4 s = setAt(uSetE, uy);
      if (s.a > 0.004) {
        col = mix(col, s.rgb, s.a); tHit = t;
        vec4 tx = refl ? (uOn.w > 0.5 ? textAt(uTRE, uRRE, uy, uMirror < 0.5) : vec4(0.0)) : (uOn.y > 0.5 ? textAt(uTDE, uRDE, uy, false) : vec4(0.0));
        col = mix(col, tx.rgb, tx.a);
      }
    }
  }
  return col;
}
vec3 fogged(vec3 c, float t) {
  float k = 1.0 - exp(-t * uFog);
  return mix(c, uSkyHor * 0.62, k * 0.85);
}
void main() {
  vec2 fc = gl_FragCoord.xy; vec3 d = rayDir(fc);
  float sx = fc.x, sy = uRes.y - fc.y;
  float tWall; vec3 col = walls(uCam, d, false, tWall);
  float tW = d.y < 0.0 ? -uCam.y / d.y : 1e9;
  // landing stage: dark wet planks between the reader and the water
  if (uLd > 0.0 && d.y < 0.0) {
    float tl = (uHl - uCam.y) / d.y; vec3 P = uCam + tl * d;
    vec3 fw = vec3(-sin(uYaw), 0.0, -cos(uYaw));
    float along = dot(P - uCam, fw);
    if (along < uLd && tl < tWall) {
      vec3 side = vec3(cos(uYaw), 0.0, -sin(uYaw));
      float across = dot(P - uCam, side);
      float plank = floor(along * 3.2);
      float seam = smoothstep(0.0, 0.05, fract(along * 3.2)) * smoothstep(1.0, 0.93, fract(along * 3.2));
      float grain = vnoise(vec2(across * 1.4, plank * 7.0)) * 0.5 + vnoise(vec2(across * 6.0, plank * 3.0)) * 0.25;
      vec3 c = vec3(0.085, 0.072, 0.062) * (0.75 + 0.35 * hash(vec2(plank, 3.0)) + 0.3 * grain) * (0.35 + 0.65 * seam);
      float edge = smoothstep(uLd - 0.12, uLd - 0.02, along);
      c += vec3(0.32, 0.22, 0.11) * edge * 0.55;
      c *= mix(0.55, 1.0, smoothstep(0.0, uLd, along));
      gl_FragColor = vec4(c, 1.0); return;
    }
  }
  if (tW < tWall) {
    vec3 P = uCam + tW * d;
    vec2 g = (texture2D(uRip, fc / uRes).xy - 0.5) * 2.0 / uEnc;
    vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
    vec3 r = reflect(d, n); r.y = abs(r.y);
    float tr; vec3 rc = walls(P, r, true, tr);
    float F = 0.02 + 0.98 * pow(1.0 - max(dot(-d, n), 0.0), 5.0);
    float band = vnoise(vec2(P.x * 0.35, P.z * 2.6)) * 0.6 + vnoise(vec2(P.x * 0.9, P.z * 7.0)) * 0.4;
    rc *= vec3(0.80, 0.88, 0.98) * (0.66 + 0.48 * band); // a reflection is cooler and broken by the swell
    col = mix(uWater, rc, clamp(0.3 + 0.75 * F, 0.0, 0.94));
    float glint = smoothstep(0.55, 1.0, vnoise(P.xz * vec2(1.3, 5.0)));
    col += uSkyHor * 0.10 * pow(vnoise(P.xz * vec2(0.7, 11.0)), 7.0) * F;
    for (int i = 0; i < 16; i++) {
      if (i >= uNL) break;
      vec3 L = uLampR[i];
      float dy = sy - L.y; if (dy < -6.0) continue;
      float w = L.z * (2.2 + max(dy, 0.0) * 0.035);
      float dx = sx - L.x;
      float s = exp(-dx * dx / (w * w)) * exp(-max(dy, 0.0) / (uRes.y * 0.28));
      col += vec3(1.0, 0.72, 0.38) * s * (0.22 + 0.85 * glint);
    }
    col = fogged(col, tW);
  } else if (tWall < 1e8) {
    col = fogged(col, tWall);
  }
  for (int i = 0; i < 16; i++) {
    if (i >= uNL) break;
    vec3 L = uLampD[i];
    vec2 q = vec2(sx, sy) - L.xy; float r2 = dot(q, q);
    float s = L.z;
    col += vec3(1.0, 0.78, 0.48) * (exp(-r2 / (s * s * 9.0)) * 0.55 + exp(-r2 / (s * s * 150.0)) * 0.12);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------- canvases ----------
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// A generic gaslit river frontage of brick and iron, painted as a silhouette canvas. Same for every reader.
// panel: {u0,u1,y0,y1} in wall units, kept as one long blank brick wall for the lettering.
// Returns the canvas and the lamps (wall-local u, y, size).
export function paintHarbour({ seed, U, Hs, panel, masts }) {
  const PX = 32;
  const cw = Math.round(2 * U * PX), ch = Math.round(Hs * PX);
  const c = document.createElement("canvas"); c.width = cw; c.height = ch;
  const g = c.getContext("2d");
  const R = rng(seed);
  const X = (u) => (u + U) * PX, Y = (y) => ch - y * PX;
  const lamps = [];
  const brick = (x0, x1, top, tone) => {
    const base = [44 + tone * 10, 31 + tone * 6, 27 + tone * 4];
    g.fillStyle = `rgb(${base.map(Math.round).join(",")})`;
    g.fillRect(X(x0), Y(top), X(x1) - X(x0), Y(0) - Y(top));
    // courses of brick, faint
    g.fillStyle = "rgba(0,0,0,0.16)";
    for (let y = 0.6; y < top; y += 0.22) g.fillRect(X(x0), Y(y), X(x1) - X(x0), 1);
    for (let i = 0; i < (x1 - x0) * top * 1.4; i++) {
      const u = x0 + R() * (x1 - x0), y = 0.6 + R() * (top - 0.6);
      g.fillStyle = `rgba(${R() < 0.5 ? "90,50,40" : "10,8,8"},${0.08 + R() * 0.1})`;
      g.fillRect(X(u), Y(y), 0.42 * PX, 0.2 * PX);
    }
  };
  const roof = (x0, x1, top, kind) => {
    g.fillStyle = "#1a1416";
    if (kind === 0) { // gable
      g.beginPath(); g.moveTo(X(x0 - 0.2), Y(top)); g.lineTo(X((x0 + x1) / 2), Y(top + (x1 - x0) * 0.32)); g.lineTo(X(x1 + 0.2), Y(top)); g.fill();
    } else { // parapet
      g.fillRect(X(x0 - 0.15), Y(top + 0.45), X(x1 + 0.15) - X(x0 - 0.15), 0.45 * PX);
    }
    if (R() < 0.55) { // chimney
      const u = x0 + 0.5 + R() * (x1 - x0 - 1), w = 0.5 + R() * 0.5, h = 1.6 + R() * 3.5;
      g.fillStyle = "#17110f"; g.fillRect(X(u), Y(top + h), w * PX, h * PX);
    }
  };
  const windows = (x0, x1, top, avoid) => {
    for (let y = 2.2; y < top - 1.2; y += 2.1) {
      for (let u = x0 + 0.9; u < x1 - 1.1; u += 1.7) {
        if (avoid && u > avoid.u0 - 1.4 && u < avoid.u1 + 0.6 && y > avoid.y0 - 1.8 && y < avoid.y1 + 1.2) continue;
        const lit = R() < 0.1;
        g.fillStyle = lit ? `rgba(236,176,96,${0.55 + R() * 0.4})` : "rgba(12,10,10,0.85)";
        g.fillRect(X(u), Y(y + 1.15), 0.75 * PX, 1.15 * PX);
      }
    }
  };
  // buildings across the width; the panel's building is one long blind wall taller than the lettering
  const pTop = panel.y1 + 1.6 + R() * 1.4;
  let u = -U;
  while (u < U) {
    let w = 5 + R() * 8;
    if (u < panel.u0 - 1.5 && u + w > panel.u0 - 1.5) w = panel.u0 - 1.5 - u; // stop at the blind wall
    if (u >= panel.u0 - 1.5 && u < panel.u1 + 1.5) {
      const x0 = panel.u0 - 1.5, x1 = panel.u1 + 1.5;
      brick(x0, x1, pTop, -0.6);
      roof(x0, x1, pTop, 1);
      // a ghost of an old painted sign: the lettering's ground
      g.fillStyle = "rgba(20,14,12,0.55)";
      g.fillRect(X(panel.u0 - 0.5), Y(panel.y1 + 0.4), X(panel.u1 + 0.5) - X(panel.u0 - 0.5), (panel.y1 - panel.y0 + 0.6) * PX);
      g.strokeStyle = "rgba(200,170,120,0.09)"; g.lineWidth = 2;
      g.strokeRect(X(panel.u0 - 0.5), Y(panel.y1 + 0.4), X(panel.u1 + 0.5) - X(panel.u0 - 0.5), (panel.y1 - panel.y0 + 0.6) * PX);
      lamps.push({ u: panel.u0 - 0.9, y: panel.y1 + 0.9, s: 1 }, { u: panel.u1 + 0.9, y: panel.y1 + 0.9, s: 1 });
      const n = Math.max(1, Math.round((panel.u1 - panel.u0) / 12));
      for (let i = 1; i < n; i++) lamps.push({ u: panel.u0 + ((panel.u1 - panel.u0) * i) / n, y: panel.y1 + 0.9, s: 0.8 });
      if (pTop - panel.y1 > 3.2) windows(x0, x1, pTop, { u0: -1e9, u1: 1e9, y0: -1e9, y1: panel.y1 + 0.6 });
      u = x1; continue;
    }
    if (w < 1) { u += w; continue; }
    const top = Math.max(pTop * (0.55 + R() * 0.6), 5);
    brick(u, u + w, top, R());
    windows(u, u + w, top, null);
    roof(u, u + w, top, R() < 0.5 ? 0 : 1);
    u += w;
  }
  // iron: two jib cranes on the quay, and (for one harbour) the masts of moored sailing ships
  g.strokeStyle = "#101215"; g.lineWidth = 3;
  for (const cu of [panel.u0 - 7 - R() * 6, panel.u1 + 6 + R() * 6]) {
    const h = pTop * (0.8 + R() * 0.3);
    g.beginPath(); g.moveTo(X(cu), Y(0.9)); g.lineTo(X(cu), Y(h)); g.lineTo(X(cu + (R() < 0.5 ? -1 : 1) * 6), Y(h * 0.72)); g.lineTo(X(cu), Y(h * 0.62)); g.stroke();
    g.lineWidth = 1.5;
    for (let k = 0; k < 9; k++) { g.beginPath(); g.moveTo(X(cu - 0.35), Y(1 + k * h / 9.5)); g.lineTo(X(cu + 0.35), Y(1 + (k + 0.5) * h / 9.5)); g.stroke(); }
    g.lineWidth = 3;
  }
  if (masts) {
    g.strokeStyle = "#121417";
    for (let k = 0; k < 3; k++) {
      const mu = -U + 3 + k * 4.5 + R() * 2, h = pTop * (1.1 + R() * 0.4);
      g.lineWidth = 3; g.beginPath(); g.moveTo(X(mu), Y(0.5)); g.lineTo(X(mu), Y(h)); g.stroke();
      g.lineWidth = 1.2;
      for (let y = h * 0.45; y < h; y += h * 0.18) { g.beginPath(); g.moveTo(X(mu - 1.6), Y(y)); g.lineTo(X(mu + 1.6), Y(y)); g.stroke(); }
      g.beginPath(); g.moveTo(X(mu), Y(h)); g.lineTo(X(mu + 4.2), Y(0.8)); g.moveTo(X(mu), Y(h)); g.lineTo(X(mu - 3.5), Y(0.8)); g.stroke();
    }
    g.fillStyle = "#111316"; // hulls
    for (let k = 0; k < 3; k++) { const mu = -U + 3 + k * 4.5; g.fillRect(X(mu - 2.2), Y(1.3), 4.6 * PX, 0.9 * PX); }
  }
  // quay coping and the stained foot of the wall
  g.fillStyle = "#1d1918"; g.fillRect(0, Y(0.9), cw, 0.9 * PX);
  g.fillStyle = "rgba(40,52,44,0.9)"; g.fillRect(0, Y(0.32), cw, 0.32 * PX);
  // gas lamps on standards along the quay, clear of the lettering
  for (let lu = -U + 2 + R() * 3; lu < U - 1; lu += 7 + R() * 4) {
    if (lu > panel.u0 - 2.5 && lu < panel.u1 + 2.5) continue;
    lamps.push({ u: lu, y: 3.5, s: 0.85, post: true });
  }
  for (const L of lamps) {
    g.fillStyle = "#0c0d0f";
    if (L.post) g.fillRect(X(L.u) - 2, Y(L.y - 0.15), 4, (L.y - 1) * PX);
    else { g.fillRect(X(L.u) - 1.5, Y(L.y), 3, 0.4 * PX); }
    // light on the brick around it
    const rad = g.createRadialGradient(X(L.u), Y(L.y), 2, X(L.u), Y(L.y), 4.2 * PX);
    rad.addColorStop(0, "rgba(255,196,120,0.40)"); rad.addColorStop(1, "rgba(255,196,120,0)");
    g.globalCompositeOperation = "source-atop"; g.fillStyle = rad; g.fillRect(X(L.u - 4.5), Y(L.y + 4.5), 9 * PX, 9 * PX);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#ffe7b8"; g.beginPath(); g.arc(X(L.u), Y(L.y), 0.2 * PX, 0, 7); g.fill();
  }
  return { canvas: c, lamps };
}

// Set a passage in a canvas: lettering in lamplight with a dark halo so it holds on brick, sky or water.
// runs: [{text, hl}] (hl = the name being crossed on). Returns {canvas, w, h} in CSS px; canvas is w*dpr wide.
export function letter(runs, { width, size, head, dpr = 2, font = '"Old Standard TT"', headFont = '"IM Fell English SC"', line = 1.38, color = "#efe2c4", hl = "#ffc96b", headColor = "#d8b98a" }) {
  const pad = Math.ceil(size * 0.5);
  const m = document.createElement("canvas").getContext("2d");
  m.font = `400 ${size}px ${font}`;
  // words are lists of segments, so a link followed by its punctuation stays one word
  const words = []; let open = false;
  for (const r of runs) {
    for (const part of r.text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { open = false; continue; }
      if (open && words.length) words[words.length - 1].push({ t: part, hl: r.hl });
      else words.push([{ t: part, hl: r.hl }]);
      open = true;
    }
  }
  const lines = []; let cur = []; let cw = 0;
  const space = m.measureText(" ").width;
  for (const wd of words) {
    wd.forEach((sg) => { sg.w = m.measureText(sg.t).width; });
    const ww = wd.reduce((a, sg) => a + sg.w, 0);
    if (cur.length && cw + space + ww > width) { lines.push(cur); cur = []; cw = 0; }
    cur.push({ segs: wd, ww }); cw += (cur.length > 1 ? space : 0) + ww;
  }
  if (cur.length) lines.push(cur);
  const lh = size * line, hh = head ? size * 1.5 : 0;
  let hs = size * 0.92;
  if (head) { m.font = `400 ${hs}px ${headFont}`; const hw = m.measureText(head).width + head.length; if (hw > width) hs *= width / hw; }
  const h = Math.ceil(pad * 2 + hh + lines.length * lh);
  const W = width + pad * 2;
  const c = document.createElement("canvas"); c.width = Math.ceil(W * dpr); c.height = Math.ceil(h * dpr);
  const g = c.getContext("2d"); g.scale(dpr, dpr);
  g.textBaseline = "alphabetic";
  const ink = (pass, col) => {
    if (pass === 0) { g.shadowColor = "rgba(6,6,8,0.95)"; g.shadowBlur = size * 0.55; g.fillStyle = "rgba(6,6,8,0.85)"; } else { g.shadowBlur = 0; g.fillStyle = col; }
  };
  const draw = (pass) => {
    let y = pad;
    if (head) {
      g.font = `400 ${hs}px ${headFont}`;
      g.letterSpacing = "1px";
      ink(pass, headColor);
      g.fillText(head, pad, y + size * 1.0);
      g.letterSpacing = "0px";
      y += hh;
    }
    g.font = `400 ${size}px ${font}`;
    for (const ln of lines) {
      let x = pad;
      for (const wd of ln) {
        for (const sg of wd.segs) { ink(pass, sg.hl ? hl : color); g.fillText(sg.t, x, y + size * 1.02); x += sg.w; }
        x += space;
      }
      y += lh;
    }
  };
  draw(0); draw(0); draw(1);
  return { canvas: c, w: W, h, pad };
}

// ---------- renderer ----------
export function makeScene(canvas, dpr) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true });
    if (!renderer.getContext()) return null;
  } catch { return null; }
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  const BW = canvas.width, BH = canvas.height;
  const rt = new THREE.WebGLRenderTarget(Math.ceil(BW / 2), Math.ceil(BH / 2), { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geo = new THREE.PlaneGeometry(2, 2);
  const tex = (c, rep) => {
    const t = new THREE.CanvasTexture(c);
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
    if (rep) t.wrapS = THREE.RepeatWrapping;
    return t;
  };
  const blank = document.createElement("canvas"); blank.width = blank.height = 2;
  const shared = {
    uRes: { value: new THREE.Vector2(BW, BH) }, uF: { value: 1 }, uC: { value: new THREE.Vector2() },
    uCam: { value: new THREE.Vector3() }, uYaw: { value: 0 }, uPitch: { value: 0 }, uT: { value: 0 },
  };
  const uA = { ...shared, uScale: { value: BW / rt.width }, uAmp: { value: 0.012 }, uEnc: { value: 8 } };
  const lampsD = Array.from({ length: 16 }, () => new THREE.Vector3());
  const lampsR = Array.from({ length: 16 }, () => new THREE.Vector3());
  const uB = {
    ...shared, uRip: { value: rt.texture }, uEnc: uA.uEnc,
    uD: { value: 40 }, uSet: { value: new THREE.Vector2(48, 24) },
    uSetL: { value: tex(blank) }, uSetE: { value: tex(blank) },
    uTRL: { value: tex(blank) }, uTRE: { value: tex(blank) }, uTDL: { value: tex(blank) }, uTDE: { value: tex(blank) },
    uRRL: { value: new THREE.Vector4() }, uRRE: { value: new THREE.Vector4() }, uRDL: { value: new THREE.Vector4() }, uRDE: { value: new THREE.Vector4() },
    uOn: { value: new THREE.Vector4() }, uMirror: { value: 0 },
    uHl: { value: 0 }, uLd: { value: 0 }, uFog: { value: 0.004 },
    uLampD: { value: lampsD }, uLampR: { value: lampsR }, uNL: { value: 0 },
    uSkyTop: { value: new THREE.Color("#353f4b") }, uSkyHor: { value: new THREE.Color("#b6b8ae") }, uWater: { value: new THREE.Color("#070b0e") },
  };
  const sA = new THREE.Scene(); sA.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_A, uniforms: uA, depthTest: false, depthWrite: false })));
  const sB = new THREE.Scene(); sB.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_B, uniforms: uB, depthTest: false, depthWrite: false })));
  return {
    gl: renderer.getContext(),
    tex,
    set(p) {
      const u = uB;
      u.uF.value = p.f * dpr; u.uC.value.set(p.cx * dpr, p.cy * dpr); u.uCam.value.set(...p.cam);
      u.uYaw.value = p.yaw; u.uPitch.value = p.pitch; u.uT.value = p.t ?? 0;
      u.uD.value = p.D; u.uSet.value.set(p.U, p.Hs);
      if (p.amp != null) uA.uAmp.value = p.amp;
      for (const k of ["SetL", "SetE", "TRL", "TRE", "TDL", "TDE"]) if (p[k]) { u[`u${k}`].value.dispose?.(); u[`u${k}`].value = tex(p[k], k.startsWith("Set")); }
      for (const k of ["RRL", "RRE", "RDL", "RDE"]) if (p[k]) u[`u${k}`].value.set(...p[k]);
      u.uOn.value.set(...p.on); u.uMirror.value = p.mirror ? 1 : 0;
      u.uHl.value = p.hl ?? 0; u.uLd.value = p.Ld ?? 0; u.uFog.value = p.fog ?? 0.004;
      const n = Math.min(16, p.lamps.length);
      p.lamps.slice(0, n).forEach((L, i) => { lampsD[i].set(L.d[0] * dpr, L.d[1] * dpr, L.s * dpr); lampsR[i].set(L.r[0] * dpr, L.r[1] * dpr, L.s * dpr); });
      u.uNL.value = n;
    },
    draw() {
      renderer.setRenderTarget(rt); renderer.render(sA, cam);
      renderer.setRenderTarget(null); renderer.render(sB, cam);
    },
  };
}

// The same camera as the shader, for placing DOM text and lamps. World point -> CSS px.
export function project(p, X) {
  let x = X[0] - p.cam[0], y = X[1] - p.cam[1], z = X[2] - p.cam[2];
  const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
  [x, z] = [x * cy - z * sy, x * sy + z * cy];
  const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
  [y, z] = [y * cp + z * sp, -y * sp + z * cp];
  if (z >= -1e-3) return null;
  return [p.cx + (p.f * x) / -z, p.cy - (p.f * y) / -z];
}
