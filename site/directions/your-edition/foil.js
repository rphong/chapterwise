// Foil on woven cloth: one full-canvas quad, one draw call. The 2D mask (main.js, paint) says where foil and
// blind tooling are; this shader gives them a surface that answers to one light.
// Mask: R = foil coverage, B = lustre x coverage (bright = mentioned lately), G = blind tooling (no foil) or
// strike flash (under foil). Cost per pixel: 5 mask taps, 3 weave evaluations, Blinn-Phong.
const VS = `attribute vec2 p; varying vec2 vUv; void main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `precision highp float;
varying vec2 vUv;
uniform sampler2D uMask;
uniform vec2 uPx;
uniform vec4 uView;
uniform vec2 uLight;
uniform vec3 uCloth;
uniform vec3 uFoil;
uniform float uK;
uniform vec3 uEye;
uniform float uLz;
uniform vec2 uTilt;
const float PI = 3.14159265;
float h1(vec2 c){ return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
float weave(vec2 p){
  vec2 q = p / 4.2; vec2 c = floor(q); vec2 f = fract(q);
  float s = mod(c.x + c.y, 2.0) * 2.0 - 1.0;
  float warp = sin(PI * f.x) * (0.62 + 0.38 * s * sin(PI * f.y));
  float weft = sin(PI * f.y) * (0.62 - 0.38 * s * sin(PI * f.x));
  float slub = 0.86 + 0.28 * h1(vec2(c.x, floor(c.y / 9.0))) * h1(vec2(floor(c.x / 9.0), c.y));
  return max(warp, weft) * slub;
}
void main(){
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec2 p = uView.xy + uv * uView.zw;
  if (p.x < 0.0 || p.y < 0.0 || p.x > 1000.0 || p.y > 1500.0) { gl_FragColor = vec4(0.0); return; }
  vec4 m = texture2D(uMask, uv);
  vec2 ex = vec2(uPx.x * 1.5, 0.0), ey = vec2(0.0, uPx.y * 1.5);
  vec4 mx = texture2D(uMask, uv + ex) - texture2D(uMask, uv - ex);
  vec4 my = texture2D(uMask, uv + ey) - texture2D(uMask, uv - ey);
  float amp = smoothstep(0.45, 1.4, uK);
  float e = 0.3;
  float h = weave(p), hx = weave(p + vec2(e, 0.0)), hy = weave(p + vec2(0.0, e));
  vec2 gw = vec2(hx - h, hy - h) / e * 0.8 * amp;
  vec3 L = normalize(vec3(uLight - p, uLz));
  vec3 V = normalize(uEye - vec3(p, 0.0));
  vec3 H = normalize(L + V);
  // cloth, with blind tooling pressed into it
  float blind = m.g * (1.0 - clamp(m.r * 1.5, 0.0, 1.0));
  // the board is tilted a few degrees toward the light; blind tooling is a pressed groove with walls
  vec3 nC = normalize(vec3(-gw + uTilt + vec2(mx.g, my.g) * 3.2 * (1.0 - m.r), 1.0));
  float dif = max(dot(nC, L), 0.0);
  // cloth below thread scale: streaks of warp and weft at device-pixel size, and the dye's slow mottle
  vec2 dp = p * uK;
  float grain = 0.5 * (h1(vec2(floor(dp.y / 1.7), floor(dp.x / 19.0))) + h1(vec2(floor(dp.x / 1.7) + 37.0, floor(dp.y / 19.0)))) - 0.5;
  float mottle = vnoise(p / 70.0) + 0.5 * vnoise(p / 23.0) - 0.75;
  vec3 cloth = uCloth * (0.8 + 0.2 * h * amp + 0.06 * (h1(floor(p / 4.2)) - 0.5) * amp + 0.13 * grain * (1.0 - amp) + 0.08 * mottle);
  vec3 col = cloth * (0.3 + 0.86 * dif) * (1.0 - 0.42 * blind);
  col += vec3(0.06) * pow(max(dot(nC, H), 0.0), 10.0) * (0.6 + 0.4 * (grain + 0.5));
  float dist = length(uLight - p), rad = 0.6 * uView.z;
  col *= 0.8 + 0.32 * exp(-dist * dist / (rad * rad));
  if (m.r > 0.003) {
    float lus = clamp(m.b / max(m.r, 0.004), 0.0, 1.0);
    float flash = clamp(m.g / max(m.r, 0.004), 0.0, 1.0);
    vec3 nF = normalize(vec3(-vec2(mx.r, my.r) * 1.8 - gw * 0.45 + uTilt, 1.0));
    float nh = max(dot(nF, H), 0.0);
    float sheen = pow(nh, mix(3.0, 7.0, lus));
    float core = pow(nh, mix(24.0, 70.0, lus));
    float fd = max(dot(nF, L), 0.0);
    vec3 dull = mix(uFoil * 0.62, uCloth * 1.2 + 0.08, 0.25);
    vec3 base = mix(dull, uFoil, lus);
    // metal: little diffuse, most of its light is the sheen where light and eye meet
    vec3 fc = base * (0.5 + 0.14 * fd) + base * sheen * mix(0.6, 1.7, lus) + vec3(1.0, 0.96, 0.85) * core * mix(0.2, 1.2, lus);
    fc = mix(fc, vec3(1.0, 0.98, 0.9), flash * 0.85);
    col = mix(col, fc, clamp(m.r * 1.1, 0.0, 1.0));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const hex3 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export class Foil {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    this.gl = gl;
    if (!gl) return;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    this.u = Object.fromEntries(["uMask", "uPx", "uView", "uLight", "uCloth", "uFoil", "uK", "uEye", "uLz", "uTilt"].map((n) => [n, gl.getUniformLocation(pr, n)]));
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.uniform1i(this.u.uMask, 0);
  }
  resize(w, h) { if (this.gl) this.gl.viewport(0, 0, w, h); }
  upload(mask) {
    const gl = this.gl; if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
    this.mw = mask.width; this.mh = mask.height;
  }
  draw(view, vh, light, cloth, k, tilt = { x: 0, y: 0 }) {
    const gl = this.gl; if (!gl || !this.mw) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.u.uPx, 1 / this.mw, 1 / this.mh);
    gl.uniform4f(this.u.uView, view.x, view.y, view.w, vh);
    gl.uniform2f(this.u.uLight, light.x, light.y);
    gl.uniform3fv(this.u.uCloth, hex3(cloth[0]));
    gl.uniform3fv(this.u.uFoil, hex3(cloth[1]));
    gl.uniform1f(this.u.uK, k);
    gl.uniform3f(this.u.uEye, view.x + view.w / 2, view.y + vh / 2, view.w * 2.0);
    gl.uniform1f(this.u.uLz, view.w * 0.42);
    gl.uniform2f(this.u.uTilt, tilt.x * 0.09, tilt.y * 0.09);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
