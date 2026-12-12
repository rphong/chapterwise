// Raking Light: the paper. A sheet is a list of drawing ops (text and rules, in CSS px) of three kinds:
// "ink" (what is true now), "blind" (a dent with no ink: what the ink replaced) and "wet" (new ink).
// The ops are painted into colour channels of two canvases at device resolution, and one fragment shader
// turns those into a height field lit by a lamp at a given direction and elevation.

export const FACE = '"Libre Caslon Text", "EB Garamond", serif';
export const font = (size, { weight = 400, italic = false } = {}) => `${italic ? "italic " : ""}${weight} ${size}px ${FACE}`;

// ---------- painting ops into channels ----------
// T: r = blind depth (blurred), g = ink coverage (crisp), b = ink bite (the press of the type, blurred).
// W: r = wet ink (blurred: a meniscus standing on the paper).
export function makeSurface(cssW, cssH, dpr) {
  const w = Math.max(1, Math.round(cssW * dpr));
  const h = Math.max(1, Math.round(cssH * dpr));
  const T = document.createElement("canvas");
  const W = document.createElement("canvas");
  T.width = W.width = w;
  T.height = W.height = h;
  return { T, W, w, h, cssW, cssH, dpr, ops: [] };
}

function drawOp(ctx, op) {
  if (op.t === "text") {
    ctx.font = op.font;
    ctx.fillText(op.s, op.x, op.y);
  } else if (op.t === "rect") {
    ctx.fillRect(op.x, op.y, op.w, op.h);
  }
}

const hasFilter = (() => {
  try {
    const c = document.createElement("canvas").getContext("2d");
    c.filter = "blur(1px)";
    return c.filter === "blur(1px)";
  } catch {
    return false;
  }
})();

function soft(ctx, px, color) {
  if (hasFilter) {
    ctx.filter = px > 0 ? `blur(${px}px)` : "none";
    ctx.shadowBlur = 0;
  } else {
    ctx.shadowColor = color;
    ctx.shadowBlur = px * 2;
  }
}

export function paint(surface, ops) {
  surface.ops = ops;
  const { T, W, dpr } = surface;
  const t = T.getContext("2d");
  const w = W.getContext("2d");
  for (const c of [t, w]) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.filter = "none";
    c.fillStyle = "#000";
    c.fillRect(0, 0, surface.w, surface.h);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalCompositeOperation = "lighter";
    c.textBaseline = "alphabetic";
  }
  for (const op of ops) {
    if (op.k === "blind") {
      const d = op.d ?? 1;
      const col = `rgba(255,0,0,${d.toFixed(3)})`;
      soft(t, (op.soft ?? 1) * 0.62 * dpr, col);
      t.fillStyle = col;
      drawOp(t, op);
    } else {
      soft(t, 0, "rgba(0,255,0,1)");
      t.fillStyle = "rgba(0,255,0,1)";
      drawOp(t, op);
      if (op.k === "wet") {
        // new ink stands on the paper as a bead; it has not bitten in yet
        soft(w, 0.6 * dpr, "rgba(255,0,0,1)");
        w.fillStyle = "rgba(255,0,0,1)";
        drawOp(w, op);
      } else {
        soft(t, 0.5 * dpr, "rgba(0,0,255,0.55)");
        t.fillStyle = "rgba(0,0,255,0.55)";
        drawOp(t, op);
      }
    }
  }
  for (const c of [t, w]) {
    c.filter = "none";
    c.shadowBlur = 0;
  }
}

// ---------- the shader ----------
const VS = `attribute vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }`;
const FS = `
precision highp float;
uniform sampler2D uT;
uniform sampler2D uW;
uniform vec2 uRes;
uniform float uDpr;
uniform vec2 uLampPx;
uniform vec3 uGlow;
uniform float uElev;
uniform float uFall;
uniform vec4 uSheet;
uniform float uSeed;
uniform float uDent;
uniform float uBite;
uniform float uWetH;
uniform float uCockle;

float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec4 tex(vec2 p){ return texture2D(uT, p / uRes); }
// the pressed relief only: dents and the bite of dry ink (the wet bead is kept apart, so it lights the ink and never the paper)
float hT(vec2 p){
  vec4 t = texture2D(uT, p / uRes);
  return -t.r * uDent - t.b * uBite;
}
float hW(vec2 p){ return texture2D(uW, p / uRes).r * uWetH; }
float hP(vec2 p){
  vec2 c = p / uDpr;
  // laid lines and chain lines kept faint; the tooth is random fibre, not a brushed grain
  float laid = sin(c.y * 1.9635 + sin(c.x * 0.013) * 1.5) * 0.012;
  float cx = mod(c.x + 31.0, 92.0) - 46.0;
  float chain = exp(-cx * cx / 7.0) * 0.03;
  float fib = (vnoise(c * 0.55 + uSeed) - 0.5) * 0.045 + (vnoise(c * 1.4 + 7.0) - 0.5) * 0.02;
  float cockle = (vnoise(c / 240.0 + uSeed) - 0.5) * uCockle + (vnoise(c / 90.0 + 3.0) - 0.5) * uCockle * 0.25;
  return (laid + chain + fib + cockle) * uDpr;
}
float H(vec2 p){ return hT(p) + hP(p); }

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 c = p / uDpr;
  // outside the sheet: the desk, lit by the same lamp, with the sheet's shadow on it
  vec2 q = max(vec2(uSheet.x - p.x, uSheet.y - p.y), vec2(p.x - uSheet.z, p.y - uSheet.w));
  float outside = max(q.x, q.y);
  float fall = 1.0 - uFall * smoothstep(0.0, 1.0, distance(p, uGlow.xy) / uGlow.z);
  vec3 lampC = vec3(1.0, 0.935, 0.83);
  vec3 ambC = vec3(0.6, 0.7, 0.88);
  if (outside > 0.0) {
    vec2 toLamp = normalize(uLampPx - p);
    vec2 off = p + toLamp * 10.0 * uDpr / max(tan(uElev), 0.2);
    vec2 q2 = max(vec2(uSheet.x - off.x, uSheet.y - off.y), vec2(off.x - uSheet.z, off.y - uSheet.w));
    float under = smoothstep(14.0, -6.0, max(q2.x, q2.y) / uDpr);
    float grain = (vnoise(c * vec2(0.08, 1.4)) - 0.5) * 0.05 + (vnoise(c * 0.5) - 0.5) * 0.03;
    vec3 desk = vec3(0.205, 0.185, 0.17) * (1.0 + grain);
    vec3 col = desk * (lampC * fall * 0.95 + ambC * 0.18) * (1.0 - 0.55 * under);
    gl_FragColor = vec4(col, 1.0);
    return;
  }
  vec4 t = tex(p);
  float ink = t.g;
  float h0 = H(p);
  float hx = H(p + vec2(1.0, 0.0));
  float hy = H(p + vec2(0.0, 1.0));
  float w0 = hW(p);
  float wx = hW(p + vec2(1.0, 0.0)) - w0;
  float wy = hW(p + vec2(0.0, 1.0)) - w0;
  vec3 Nd = normalize(vec3(-(hx - h0), -(hy - h0), 1.0));
  vec3 Nw = normalize(vec3(-(hx - h0 + wx), -(hy - h0 + wy), 1.0));
  float onInk = smoothstep(0.08, 0.55, ink);
  vec3 N = normalize(mix(Nd, Nw, onInk));
  vec2 L2 = normalize(uLampPx - p);
  vec3 L = vec3(L2 * cos(uElev), sin(uElev));
  // self-shadow inside dents: march toward the lamp over the text height field
  float sh = 1.0;
  float ht0 = hT(p);
  if (ht0 < -0.03 * uDpr) {
    float tanE = tan(uElev);
    for (int i = 1; i <= 14; i++) {
      float s = float(i) * 0.85 * uDpr;
      float hr = ht0 + s * tanE;
      float hs = hT(p + L2 * s);
      sh = min(sh, clamp(1.0 - (hs - hr) * 1.4 / uDpr, 0.0, 1.0));
      if (hr > 0.0) break;
    }
  }
  float norm = 1.0 / max(sin(uElev), 0.11);
  float lit = max(dot(N, L), 0.0) * norm * sh;
  lit = lit < 1.0 ? lit : 1.0 + (lit - 1.0) / (1.0 + (lit - 1.0) * 1.1);
  float depth = clamp(-ht0 / uDent, 0.0, 1.0);
  float ao = 1.0 - depth * 0.22;
  // pale blue-gray writing paper with a cloudy formation, as paper has and metal does not
  float form = (vnoise(c / 22.0 + 11.0) - 0.5) * 0.075 + (vnoise(c / 6.0 + 3.0) - 0.5) * 0.035 + (vnoise(c * 0.7 + 5.0) - 0.5) * 0.02;
  vec3 paper = vec3(0.80, 0.845, 0.895) * (1.0 + form);
  float w = texture2D(uW, p / uRes).r;
  float wet = clamp(w * 2.2, 0.0, 1.0) * ink;
  // dry ink is brown-black; fresh ink is blue-black until it dries, and dampens the paper round it
  vec3 inkC = mix(vec3(0.17, 0.11, 0.075), vec3(0.04, 0.075, 0.25), wet);
  paper = mix(paper, paper * vec3(0.86, 0.9, 0.98), clamp(w * 1.4, 0.0, 1.0) * (1.0 - ink) * 0.35);
  vec3 alb = mix(paper, inkC, ink * 0.97);
  vec3 col = alb * (lampC * lit * fall + ambC * 0.2 * ao);
  // dry ink sheen: at a grazing angle the ink reflects the lamp and goes flat and pale
  float graze = pow(1.0 - sin(uElev), 7.0);
  col += lampC * ink * (1.0 - wet) * graze * 0.75 * fall * (0.6 + 0.4 * sh);
  // wet ink: a glossy bead that catches the lamp in bright streaks, and a soft wet sheen over it
  vec3 Hh = normalize(L + vec3(0.0, 0.0, 1.0));
  float nh = max(dot(Nw, Hh), 0.0);
  float spec = pow(nh, 14.0) * 2.2 + pow(nh, 80.0) * 2.4;
  col += lampC * clamp(w * 1.6, 0.0, 1.0) * onInk * (spec + 0.05) * fall;
  // the tops of the beads mirror the cool room above them
  col += vec3(0.5, 0.6, 0.8) * wet * 0.2 * smoothstep(0.9, 1.0, Nw.z);
  // the sheet's own edge catches a little light
  float edge = smoothstep(-3.0 * uDpr, 0.0, outside);
  col *= 1.0 - 0.18 * edge;
  gl_FragColor = vec4(col, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`shader: ${log}`);
  }
  return s;
}

function setupGL(canvas) {
  const gl = canvas.getContext("webgl", { antialias: false, preserveDrawingBuffer: true, alpha: false });
  if (!gl) return null;
  try {
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(prog)}`);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aP");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const texs = [gl.createTexture(), gl.createTexture()];
    for (const tx of texs) {
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const u = {};
    for (const n of ["uT", "uW", "uRes", "uDpr", "uLampPx", "uGlow", "uElev", "uFall", "uSheet", "uSeed", "uDent", "uBite", "uWetH", "uCockle"]) {
      u[n] = gl.getUniformLocation(prog, n);
    }
    return { gl, prog, texs, u };
  } catch (err) {
    console.warn(`raking-light: WebGL unavailable, drawing the flat fallback (${err.message})`);
    return null;
  }
}

// A view of one surface in one canvas. light: { lamp: [x, y] in CSS px (may be off the canvas),
// elev: degrees, fall: 0..1 }. sheet: [x0, y0, x1, y1] in CSS px; outside it is the desk.
export class Sheet {
  constructor(canvas, surface) {
    this.canvas = canvas;
    this.surface = surface;
    canvas.width = surface.w;
    canvas.height = surface.h;
    canvas.style.width = `${surface.cssW}px`;
    canvas.style.height = `${surface.cssH}px`;
    this.glx = setupGL(canvas);
    // a canvas that got a WebGL context but failed to compile cannot give a 2D one: swap in a fresh one
    if (!this.glx && !canvas.getContext("2d")) {
      const fresh = document.createElement("canvas");
      fresh.width = canvas.width;
      fresh.height = canvas.height;
      fresh.style.cssText = canvas.style.cssText;
      canvas.replaceWith(fresh);
      this.canvas = fresh;
    }
    this.uploaded = false;
  }

  upload() {
    const x = this.glx;
    if (!x) return;
    const { gl, texs } = x;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    [this.surface.T, this.surface.W].forEach((cv, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texs[i]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    });
    this.uploaded = true;
  }

  draw(light, sheet) {
    const s = this.surface;
    const dpr = s.dpr;
    const rect = sheet ?? [0, 0, s.cssW, s.cssH];
    if (!this.glx) return this.draw2D(light, rect);
    if (!this.uploaded) this.upload();
    const { gl, u } = this.glx;
    gl.viewport(0, 0, s.w, s.h);
    gl.uniform1i(u.uT, 0);
    gl.uniform1i(u.uW, 1);
    gl.uniform2f(u.uRes, s.w, s.h);
    gl.uniform1f(u.uDpr, dpr);
    gl.uniform2f(u.uLampPx, light.lamp[0] * dpr, light.lamp[1] * dpr);
    const glow = light.glow ?? [light.lamp[0], light.lamp[1], Math.max(s.cssW, s.cssH) * 1.2];
    gl.uniform3f(u.uGlow, glow[0] * dpr, glow[1] * dpr, Math.max(1, glow[2]) * dpr);
    gl.uniform1f(u.uElev, (Math.max(3, Math.min(85, light.elev)) * Math.PI) / 180);
    gl.uniform1f(u.uFall, light.fall ?? 0.4);
    gl.uniform4f(u.uSheet, rect[0] * dpr, rect[1] * dpr, rect[2] * dpr, rect[3] * dpr);
    gl.uniform1f(u.uSeed, light.seed ?? 3.7);
    gl.uniform1f(u.uDent, (light.dent ?? 0.95) * dpr);
    gl.uniform1f(u.uBite, (light.bite ?? 0.2) * dpr);
    gl.uniform1f(u.uWetH, (light.wet ?? 2.6) * dpr);
    gl.uniform1f(u.uCockle, light.cockle ?? 3.2);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the draw to finish
    return true;
  }

  // Without WebGL: the same sheet as a flat drawing with a two-tone emboss for the dents.
  draw2D(light, rect) {
    const s = this.surface;
    const ctx = this.canvas.getContext("2d");
    const dpr = s.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#3a3632";
    ctx.fillRect(0, 0, s.cssW, s.cssH);
    ctx.fillStyle = "#c9d0d5";
    ctx.fillRect(rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1]);
    const elev = Math.max(3, Math.min(85, light.elev));
    const k = Math.max(0.35, Math.min(1.6, 14 / elev));
    const dir = [light.lamp[0] - s.cssW / 2, light.lamp[1] - s.cssH / 2];
    const len = Math.hypot(dir[0], dir[1]) || 1;
    const ox = (dir[0] / len) * k;
    const oy = (dir[1] / len) * k;
    for (const op of s.ops) {
      if (op.k !== "blind") continue;
      const a = (op.d ?? 1) * Math.min(1, 10 / elev);
      ctx.fillStyle = `rgba(70,74,80,${(0.55 * a).toFixed(3)})`;
      ctx.save();
      ctx.translate(ox, oy);
      drawOp(ctx, op);
      ctx.restore();
      ctx.fillStyle = `rgba(255,252,244,${(0.8 * a).toFixed(3)})`;
      ctx.save();
      ctx.translate(-ox, -oy);
      drawOp(ctx, op);
      ctx.restore();
    }
    const pale = Math.max(0, 1 - Math.sin((elev * Math.PI) / 180)) ** 3;
    for (const op of s.ops) {
      if (op.k === "blind") continue;
      ctx.fillStyle = op.k === "wet" ? "#0b1226" : `rgb(${Math.round(32 + 110 * pale)},${Math.round(22 + 105 * pale)},${Math.round(18 + 100 * pale)})`;
      drawOp(ctx, op);
    }
    return false;
  }
}
