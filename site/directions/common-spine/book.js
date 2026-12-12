// The Common Spine: the leaves that are not lying flat. Each wing is one sheet bound to the spine along a
// hinge. Its cross-section is a flat run (drawn in HTML, never here), one bend, a straight rise and a curl at
// the free edge. The camera maps the z = 0 plane to CSS pixels one to one, so anything lying flat in the
// scene sits exactly on the HTML beneath it, whatever the camera's point of view.
import * as THREE from "three";

const MAXSIDE = 4096;

const VERT = /* glsl */ `
attribute float aS;
attribute float aH;
varying vec2 vUv;
varying vec3 vN;
varying float vS;
varying float vH;
varying float vZ;
void main() {
  vUv = uv;
  vN = normalize(normalMatrix * normal);
  vS = aS;
  vH = aH;
  vZ = position.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uMap;
uniform vec3 uBack;
uniform vec3 uLight;
uniform float uFlat;
uniform float uLs;
uniform float uLh;
uniform vec2 uTex;
varying vec2 vUv;
varying vec3 vN;
varying float vS;
varying float vH;
varying float vZ;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  if (vS < uFlat - 0.25) discard;
  vec3 L = normalize(uLight);
  vec3 N = normalize(vN);
  bool front = gl_FrontFacing;
  if (!front) N = -N;
  vec4 tex = texture2D(uMap, vUv);
  vec3 col;
  if (front) {
    col = tex.rgb;
  } else {
    // the back of a dyed leaf, with a faint show-through of the print
    float ink = clamp((tex.r + tex.g - 0.4) * 0.7, 0.0, 1.0);
    col = mix(uBack, vec3(1.0), ink * 0.07);
  }
  // lit so that a leaf lying flat shows exactly its own colour (it must meet the HTML page seamlessly);
  // the white print keeps most of its brightness so names stay white on a leaf turned from the light
  float d = dot(N, L);
  float shade = 1.0 + 0.62 * (d - L.z);
  float inkMask = front ? smoothstep(0.45, 0.9, tex.g) : 0.0;
  shade = mix(shade, 1.0 - 0.35 * (1.0 - shade), inkMask);
  vec3 Hh = normalize(L + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(dot(N, Hh), 0.0), 60.0) * 0.16 * smoothstep(0.0, 30.0, vZ);
  // contact shade where the leaf leaves the spine or its own flat run
  float crease = 1.0 - 0.30 * exp(-max(vS - uFlat, 0.0) / 22.0) * smoothstep(0.0, 10.0, vZ);
  col = col * shade * crease + spec;
  // the paper's edge catches light: free edge and the two side edges
  float edge = max(smoothstep(3.0, 0.0, uLs - vS), max(smoothstep(2.2, 0.0, vH), smoothstep(2.2, 0.0, uLh - vH)));
  col = mix(col, min(col * 1.35 + 0.10, vec3(1.0)), edge * 0.75);
  // dyed-paper grain, fixed to the leaf (deterministic)
  float g = hash(floor(vUv * uTex));
  col += (g - 0.5) * 0.022;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// One leaf's cross-section as points [p, q]: p along the page direction in the spine's plane, q towards the
// viewer. pose: s0 flat run, R1 bend radius, alpha rise angle, straight run, R2 curl radius, gamma curl angle.
export function crossSection(Ls, NS, pose) {
  const { s0 = 0, R1 = 80, alpha = 0, straight = 1e6, R2 = 120, gamma = 0 } = pose;
  const b1 = s0 + R1 * Math.abs(alpha);
  const c0 = b1 + straight;
  const theta = (s) => {
    if (s <= s0) return 0;
    if (s <= b1) return Math.sign(alpha) * (s - s0) / R1;
    if (s <= c0) return alpha;
    return alpha + Math.sign(gamma) * Math.min(Math.abs(gamma), (s - c0) / R2);
  };
  const pts = [[0, 0]];
  const step = Ls / NS;
  let p = 0, q = 0, s = 0;
  for (let j = 1; j <= NS; j++) {
    const sub = 6, ds = step / sub;
    for (let k = 0; k < sub; k++) {
      const th = theta(s + ds * (k + 0.5));
      p += Math.cos(th) * ds;
      q += Math.sin(th) * ds;
    }
    s += step;
    pts.push([p, q]);
  }
  return pts;
}

class Wing {
  constructor(book, NH = 24, NS = 128) {
    this.book = book;
    this.NH = NH;
    this.NS = NS;
    const n = (NH + 1) * (NS + 1);
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.uv = new Float32Array(n * 2);
    this.aS = new Float32Array(n);
    this.aH = new Float32Array(n);
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aS", new THREE.BufferAttribute(this.aS, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aH", new THREE.BufferAttribute(this.aH, 1).setUsage(THREE.DynamicDrawUsage));
    this.geom = g;
    this.flip = null;
    this.tex = document.createElement("canvas");
    this.tex.width = 4;
    this.tex.height = 4;
    this.texture = new THREE.CanvasTexture(this.tex);
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.anisotropy = book.maxAniso;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: this.texture },
        uBack: { value: new THREE.Vector3(0.07, 0.15, 0.62) },
        uLight: { value: new THREE.Vector3(-0.3, 0.45, 0.85) },
        uFlat: { value: 0 },
        uLs: { value: 1 },
        uLh: { value: 1 },
        uTex: { value: new THREE.Vector2(256, 256) },
      },
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    book.scene.add(this.mesh);
  }

  // Typeset the page into the texture. draw(ctx, w, h) works in page pixels; scale is texture px per page px.
  paint(w, h, scale, draw) {
    const k = Math.max(0.5, Math.min(scale, this.book.maxTex / Math.max(w, h)));
    this.tex.width = Math.round(w * k);
    this.tex.height = Math.round(h * k);
    const ctx = this.tex.getContext("2d");
    ctx.setTransform(k, 0, 0, k, 0, 0);
    draw(ctx, w, h);
    this.texture.dispose();
    this.texture.needsUpdate = true;
    this.mat.uniforms.uTex.value.set(this.tex.width, this.tex.height);
  }

  // spec: { H0, H1 (CSS px), a (unit, CSS px), Ls, pose, uvOf(h, s) -> [u, v] (0..1, v up), back [r,g,b], light [x,y,z] }
  set(spec) {
    const { H0, H1, a, Ls, pose, uvOf } = spec;
    const { NH, NS } = this;
    const Lh = Math.hypot(H1[0] - H0[0], H1[1] - H0[1]);
    const cs = crossSection(Ls, NS, pose);
    // winding: the face that looks at the viewer when the leaf lies flat is the front (the printed side)
    const dx = (H1[0] - H0[0]) / Lh, dy = (H1[1] - H0[1]) / Lh;
    const zc = -dx * a[1] + dy * a[0];
    const flip = zc < 0;
    if (this.flip !== flip) {
      const idx = [];
      const id = (i, j) => j * (NH + 1) + i;
      for (let j = 0; j < NS; j++) {
        for (let i = 0; i < NH; i++) {
          const A = id(i, j), B = id(i + 1, j), C = id(i, j + 1), Dd = id(i + 1, j + 1);
          if (flip) idx.push(A, Dd, B, A, C, Dd);
          else idx.push(A, B, Dd, A, Dd, C);
        }
      }
      this.geom.setIndex(idx);
      this.flip = flip;
    }
    for (let j = 0; j <= NS; j++) {
      const s = (j / NS) * Ls;
      const [p, q] = cs[j];
      for (let i = 0; i <= NH; i++) {
        const h = (i / NH) * Lh;
        const k = j * (NH + 1) + i;
        const x = H0[0] + dx * h + a[0] * p;
        const y = H0[1] + dy * h + a[1] * p;
        this.pos[k * 3] = x;
        this.pos[k * 3 + 1] = -y;
        this.pos[k * 3 + 2] = q;
        const [u, v] = uvOf(h, s, Lh, Ls);
        this.uv[k * 2] = u;
        this.uv[k * 2 + 1] = v;
        this.aS[k] = s;
        this.aH[k] = h;
      }
    }
    for (const name of ["position", "uv", "aS", "aH"]) this.geom.getAttribute(name).needsUpdate = true;
    this.geom.computeVertexNormals();
    const u = this.mat.uniforms;
    u.uFlat.value = pose.s0 ?? 0;
    u.uLs.value = Ls;
    u.uLh.value = Lh;
    if (spec.back) u.uBack.value.set(...spec.back);
    if (spec.light) u.uLight.value.set(...spec.light);
    this.mesh.visible = spec.visible !== false;
  }
}

export function makeBook(canvas, W, H) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2, MAXSIDE / Math.max(W, H));
  let renderer = null;
  let error = null;
  if (new URLSearchParams(location.search).get("gl") !== "0") {
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true,
        preserveDrawingBuffer: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: false });
      const gl = renderer.getContext();
      if (!gl || gl.isContextLost()) renderer = null;
    } catch (e) {
      renderer = null;
      error = String(e?.message ?? e);
    }
  }
  if (!renderer) return { ok: false, error: error ?? "WebGL is off here" };
  renderer.setPixelRatio(dpr);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = (g, program, vs, fs) => {
    const log = [g.getProgramInfoLog(program), g.getShaderInfoLog(vs), g.getShaderInfoLog(fs)].filter(Boolean).join(" | ");
    error = `shader did not compile or link: ${log || "no log"}`;
  };
  const gl = renderer.getContext();
  const book = {
    ok: true,
    get error() { return error; },
    renderer,
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    maxTex: Math.min(MAXSIDE, gl.getParameter(gl.MAX_TEXTURE_SIZE)),
    maxAniso: renderer.capabilities.getMaxAnisotropy(),
    wings: [],
    onLost: null,
  };
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    error = "WebGL context lost";
    book.onLost?.(error);
  });
  // A camera at (px, py) above the page, D px away, whose frustum maps z = 0 exactly onto the CSS viewport.
  book.setCamera = (px, py, D) => {
    const near = 1, far = D * 6, k = near / D;
    book.camera.position.set(px, -py, D);
    book.camera.rotation.set(0, 0, 0);
    book.camera.updateMatrixWorld(true);
    book.camera.projectionMatrix.makePerspective(-px * k, (W - px) * k, py * k, (py - H) * k, near, far);
    book.camera.projectionMatrixInverse.copy(book.camera.projectionMatrix).invert();
  };
  book.wing = () => {
    const w = new Wing(book);
    book.wings.push(w);
    return w;
  };
  // Draw once; report whether the frame really reached the screen.
  book.render = () => {
    if (error) return false;
    try {
      renderer.render(book.scene, book.camera);
    } catch (e) {
      error = String(e?.message ?? e);
      return false;
    }
    return !error && !gl.isContextLost();
  };
  return book;
}
