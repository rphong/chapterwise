// The press: prints a scene's ink onto its paper. Three images come in, all the scene's size:
//   base  the surface without ink (paper, table, shadows, the light pool)
//   ink   R black ink, G red ink, B wood (big type, which shows grain)
//   imp   the ink blurred: the height map of the impression
// WebGL lights the impression with a raking light, squashes ink to the edges, mottles big solids, lets
// the red working sit a little out of register, and adds paper fibre. Compile and link are checked;
// if anything fails the caller prints flat in 2D instead.

const VS = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }`;
const FS = `precision highp float;
uniform sampler2D uBase, uInk, uImp;
uniform vec2 uScene, uView;
uniform float uScroll, uScale, uPx;
uniform vec3 uLight;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float h(vec2 uv){ vec3 t = texture2D(uImp, uv).rgb; return t.r + t.g; }
void main(){
  vec2 frag = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  vec2 sp = frag * uScale + vec2(0.0, uScroll);
  vec2 uv = sp / uScene;
  vec3 base = texture2D(uBase, uv).rgb;
  vec4 ink = texture2D(uInk, uv);
  float redK = texture2D(uInk, uv - vec2(0.55, -0.35) * uPx / uScene).g;
  // impression: the paper is pressed down under the type; a raking light finds the walls
  vec2 d = vec2(1.3 * uPx) / uScene;
  float hx = h(uv + vec2(d.x, 0.0)) - h(uv - vec2(d.x, 0.0));
  float hy = h(uv + vec2(0.0, d.y)) - h(uv - vec2(0.0, d.y));
  vec3 n = normalize(vec3(hx * 1.6, hy * 1.6, 1.0));
  vec3 L = normalize(uLight);
  float shade = 1.0 + (dot(n, L) - L.z) * 0.5;
  // paper fibre: long soft fibres plus fine tooth
  float fib = fbm(vec2(sp.x / (2.2 * uPx), sp.y / (7.0 * uPx)));
  float tooth = vn(sp / (0.9 * uPx));
  vec3 paper = base * (0.955 + 0.07 * fib + 0.025 * tooth) * shade;
  // ink: edges sharpened and roughened by the fibre, big solids mottled and lighter in the middle (squash)
  float body = clamp(h(uv), 0.0, 1.0);
  float mott = fbm(sp / (5.0 * uPx));
  float grain = fbm(vec2(sp.x / (1.6 * uPx), sp.y / (46.0 * uPx)));
  float rough = (tooth - 0.5) * 0.26 + (fib - 0.5) * 0.12;
  float k = smoothstep(0.2, 0.8, ink.r + rough);
  float r = smoothstep(0.2, 0.8, redK + rough);
  float solid = smoothstep(0.55, 1.0, body);
  float dens = 1.0 - solid * (0.035 + 0.09 * mott) - ink.b * solid * 0.13 * smoothstep(0.5, 0.82, grain);
  vec3 inkK = vec3(0.07, 0.066, 0.075);
  vec3 inkR = vec3(0.72, 0.12, 0.09);
  vec3 col = paper;
  col = mix(col, col * inkR * 1.08, r * clamp(dens + 0.04, 0.0, 1.0));
  col = mix(col, inkK + col * 0.05, k * dens);
  gl_FragColor = vec4(col, 1.0);
}`;

export function makePress(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext("webgl", { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false })
      || canvas.getContext("experimental-webgl");
  } catch { gl = null; }
  if (!gl) return null;
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn("press: shader", gl.getShaderInfoLog(s)); return null; }
    return s;
  };
  const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn("press: link", gl.getProgramInfoLog(prog)); return null; }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);
  const tex = ["uBase", "uInk", "uImp"].map((name, i) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U(name), i);
    return t;
  });
  let scene = null;
  return {
    load(sc) {
      scene = sc;
      [sc.base, sc.ink, sc.imp].forEach((c, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, tex[i]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
      });
      const err = gl.getError();
      return err === gl.NO_ERROR;
    },
    draw({ scroll = 0, light = [-0.62, -0.55, 0.56], dpr = 0 } = {}) {
      if (!scene) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U("uScene"), scene.base.width, scene.base.height);
      gl.uniform2f(U("uView"), canvas.width, canvas.height);
      gl.uniform1f(U("uScale"), scene.s / (dpr || canvas.width / canvas.clientWidth || 1));
      gl.uniform1f(U("uScroll"), scroll * scene.s);
      gl.uniform1f(U("uPx"), scene.s);
      gl.uniform3f(U("uLight"), light[0], light[1], light[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    gl,
  };
}
