// The Glass: draws a staged page through glass. One WebGL fragment shader (magnifying disc with a clear band,
// frosted caps, refracting bevel with dispersion, contact shadow, frosted sheet). If WebGL is missing or a
// shader fails to compile or link, a 2D-canvas lens draws the same scene more plainly.

const VERT = `attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uPage;
uniform vec2 uRes;
uniform vec4 uDisc0;   // cx, cy, R, magnification (backing px, y down); R <= 0: off
uniform vec4 uDisc1;
uniform vec4 uSheet;   // x0, y0, x1, y1; x1 <= x0: off
uniform vec4 uOpt;     // band half-height (fraction of R), dpr, sheet corner radius, scrim
uniform vec4 uFrost;   // disc0 frosted, disc1 frosted, unused, unused

vec3 pg(vec2 p) { return texture2D(uPage, clamp(p / uRes, vec2(0.0), vec2(1.0))).rgb; }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 frost(vec2 p, float rad) {
  float rot = hash(floor(p)) * 6.2831;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 14; i++) {
    float fi = float(i);
    float a = fi * 2.39996 + rot;
    float rr = rad * sqrt((fi + 0.5) / 14.0);
    acc += pg(p + vec2(cos(a), sin(a)) * rr);
  }
  return acc / 14.0;
}

const vec2 LIGHT = vec2(-0.5547, -0.8321);

vec4 disc(vec2 p, vec4 D, float frosted) {
  float R = D.z;
  if (R <= 0.0) return vec4(0.0);
  vec2 d = p - D.xy;
  float len = length(d);
  float r = len / R;
  if (r > 1.0) return vec4(0.0);
  float dpr = uOpt.y;
  vec2 n = len > 0.001 ? d / len : vec2(0.0, -1.0);
  float bw = 0.12;
  float e = smoothstep(1.0 - bw, 1.0, r);
  float face = 1.0 - e;
  vec2 q = D.xy + d / D.w;
  float bend = e * e * R * 0.62;
  vec3 c;
  c.r = pg(q + n * bend * 0.93).r;
  c.g = pg(q + n * bend).g;
  c.b = pg(q + n * bend * 1.09).b;
  float band = uOpt.x * R;
  if (frosted > 0.5) {
    float inBand = 1.0 - smoothstep(band - 1.2 * dpr, band + 1.2 * dpr, abs(d.y));
    float fm = (1.0 - inBand) * face;
    if (fm > 0.002) {
      vec3 f = frost(q, 10.0 * dpr);
      f = mix(f, vec3(0.968, 0.982, 0.976), 0.80);
      f += (hash(p * 1.7) - 0.5) * 0.03;
      c = mix(c, f, fm);
    }
    float edgeY = abs(abs(d.y) - band);
    c = mix(c, vec3(1.0), (1.0 - smoothstep(0.0, 1.4 * dpr, edgeY)) * 0.55 * face);
    c *= 1.0 - (1.0 - smoothstep(0.0, 1.0 * dpr, abs(edgeY - 2.0 * dpr))) * 0.10 * face;
  }
  c *= mix(vec3(0.99, 0.998, 0.995), vec3(0.76, 0.92, 0.87), e);
  float lit = dot(n, LIGHT);
  c += vec3(1.0) * pow(max(lit, 0.0), 3.0) * e * e * 0.75;
  c *= 1.0 - pow(max(-lit, 0.0), 2.0) * e * 0.30;
  c += vec3(1.0) * smoothstep(0.972, 0.996, r) * 0.40;
  c *= 1.0 - 0.26 * exp(-pow((r - (1.0 - bw)) / 0.010, 2.0));
  float sheen = smoothstep(0.15, -0.95, dot(d / R, vec2(0.6, 0.8)));
  c += vec3(1.0) * sheen * 0.06 * face;
  float aa = 1.0 - smoothstep(R - 1.2 * dpr, R, len);
  return vec4(clamp(c, 0.0, 1.0), aa);
}

float discShadow(vec2 p, vec4 D) {
  if (D.z <= 0.0) return 0.0;
  vec2 o = D.xy + vec2(0.07, 0.17) * D.z;
  float sd = length(p - o) / D.z;
  return (1.0 - smoothstep(0.78, 1.22, sd)) * 0.34;
}
float discCaustic(vec2 p, vec4 D) {
  if (D.z <= 0.0) return 0.0;
  vec2 o = D.xy + vec2(0.07, 0.17) * D.z;
  float sd = length(p - o) / D.z;
  return exp(-pow((sd - 0.90) / 0.03, 2.0)) * 0.10;
}

float sdBox(vec2 p, vec2 c, vec2 h, float r) {
  vec2 q = abs(p - c) - h + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec4 sheet(vec2 p) {
  if (uSheet.z <= uSheet.x) return vec4(0.0);
  vec2 c = 0.5 * (uSheet.xy + uSheet.zw);
  vec2 h = 0.5 * (uSheet.zw - uSheet.xy);
  float r = uOpt.z;
  float dpr = uOpt.y;
  float sd = sdBox(p, c, h, r);
  if (sd > 0.0) return vec4(0.0);
  vec2 g = vec2(sdBox(p + vec2(1.0, 0.0), c, h, r) - sdBox(p - vec2(1.0, 0.0), c, h, r),
                sdBox(p + vec2(0.0, 1.0), c, h, r) - sdBox(p - vec2(0.0, 1.0), c, h, r));
  vec2 n = length(g) > 0.0 ? normalize(g) : vec2(0.0, -1.0);
  float bw = 18.0 * dpr;
  float e = smoothstep(-bw, 0.0, sd);
  float bend = e * e * 54.0 * dpr;
  vec3 col;
  col.r = pg(p + n * bend * 0.93).r;
  col.g = pg(p + n * bend).g;
  col.b = pg(p + n * bend * 1.09).b;
  vec3 f = frost(p, 14.0 * dpr);
  f = mix(f, vec3(0.966, 0.980, 0.975), 0.88);
  f += (hash(p * 1.3) - 0.5) * 0.022;
  col = mix(col, f, 1.0 - e);
  col *= mix(vec3(0.99, 0.998, 0.995), vec3(0.76, 0.92, 0.87), e);
  float lit = dot(n, LIGHT);
  col += vec3(1.0) * pow(max(lit, 0.0), 2.0) * e * e * 0.6;
  col += vec3(1.0) * smoothstep(-1.6 * dpr, -0.2 * dpr, sd) * 0.35;
  col *= 1.0 - 0.18 * exp(-pow((sd + bw) / (2.0 * dpr), 2.0));
  float aa = 1.0 - smoothstep(-1.0 * dpr, 0.0, sd);
  return vec4(clamp(col, 0.0, 1.0), aa);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float dpr = uOpt.y;
  vec3 col = pg(p);
  if (uSheet.z > uSheet.x) {
    vec2 c = 0.5 * (uSheet.xy + uSheet.zw);
    vec2 h = 0.5 * (uSheet.zw - uSheet.xy);
    float sd = sdBox(p, c, h, uOpt.z);
    col *= 1.0 - uOpt.w;
    col *= 1.0 - (1.0 - smoothstep(0.0, 26.0 * dpr, sd)) * 0.16 * step(0.0, sd);
  }
  col *= 1.0 - discShadow(p, uDisc0) - discShadow(p, uDisc1);
  col += discCaustic(p, uDisc0) + discCaustic(p, uDisc1);
  vec4 s = sheet(p);
  col = mix(col, s.rgb, s.a);
  vec4 g0 = disc(p, uDisc0, uFrost.x);
  col = mix(col, g0.rgb, g0.a);
  vec4 g1 = disc(p, uDisc1, uFrost.y);
  col = mix(col, g1.rgb, g1.a);
  gl_FragColor = vec4(col, 1.0);
}
`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn("the-glass: shader did not compile", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

// A WebGL glass renderer for one canvas, or null if WebGL or the shaders are unavailable.
export function glassGL(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  } catch { gl = null; }
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("the-glass: program did not link", gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const u = (n) => gl.getUniformLocation(prog, n);
  const loc = { page: u("uPage"), res: u("uRes"), d0: u("uDisc0"), d1: u("uDisc1"), sheet: u("uSheet"), opt: u("uOpt"), frost: u("uFrost") };
  let uploaded = null;
  return {
    kind: "webgl",
    // page: the staged page canvas (backing px). s: scene in CSS px; dpr converts.
    draw(page, s, dpr) {
      if (canvas.width !== page.width || canvas.height !== page.height) {
        canvas.width = page.width;
        canvas.height = page.height;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (uploaded !== s.pageVersion) {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page);
        uploaded = s.pageVersion;
      }
      gl.uniform1i(loc.page, 0);
      gl.uniform2f(loc.res, canvas.width, canvas.height);
      const d = (k) => {
        const g = s.discs[k];
        return g ? [g.cx * dpr, g.cy * dpr, g.r * dpr, g.mag] : [0, 0, 0, 1];
      };
      gl.uniform4fv(loc.d0, d(0));
      gl.uniform4fv(loc.d1, d(1));
      const sh = s.sheet;
      gl.uniform4fv(loc.sheet, sh ? [sh.x0 * dpr, sh.y0 * dpr, sh.x1 * dpr, sh.y1 * dpr] : [0, 0, 0, 0]);
      gl.uniform4fv(loc.opt, [s.band ?? 0.24, dpr, (sh?.radius ?? 28) * dpr, sh?.scrim ?? 0]);
      gl.uniform4fv(loc.frost, [s.discs[0]?.frosted === false ? 0 : 1, s.discs[1]?.frosted === false ? 0 : 1, 0, 0]);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      const err = gl.getError();
      return err === gl.NO_ERROR || err === gl.CONTEXT_LOST_WEBGL ? true : err;
    },
  };
}

// The same scene in a 2D canvas: magnified band by scaled drawing, milky caps, drawn rim. Plainer, still reads.
export function glass2D(canvas) {
  const ctx = canvas.getContext("2d");
  // Frost: blur what lies under it where the canvas supports filters; otherwise cover it almost fully.
  const canBlur = typeof ctx.filter === "string";
  return {
    kind: "2d",
    draw(page, s, dpr) {
      if (canvas.width !== page.width || canvas.height !== page.height) {
        canvas.width = page.width;
        canvas.height = page.height;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(page, 0, 0);
      ctx.scale(dpr, dpr);
      const sh = s.sheet;
      if (sh) {
        ctx.fillStyle = `rgba(0,0,0,${sh.scrim ?? 0})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const outline = () => {
          ctx.beginPath();
          ctx.roundRect(sh.x0, sh.y0, sh.x1 - sh.x0, sh.y1 - sh.y0, sh.radius ?? 28);
        };
        ctx.save();
        outline();
        ctx.fillStyle = "rgba(246,250,248,1)";
        ctx.shadowColor = "rgba(0,0,0,0.18)";
        ctx.shadowBlur = 24;
        ctx.fill();
        ctx.restore();
        ctx.save();
        outline();
        ctx.clip();
        if (canBlur) {
          ctx.filter = `blur(${6 * dpr}px)`;
          ctx.drawImage(page, 0, 0, page.width / dpr, page.height / dpr);
          ctx.filter = "none";
        }
        ctx.fillStyle = canBlur ? "rgba(246,250,248,0.86)" : "rgba(246,250,248,0.97)";
        ctx.fillRect(sh.x0, sh.y0, sh.x1 - sh.x0, sh.y1 - sh.y0);
        ctx.restore();
        outline();
        ctx.strokeStyle = "rgba(120,170,155,0.7)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      for (const g of s.discs) {
        if (!g) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(g.cx + g.r * 0.07, g.cy + g.r * 0.17, g.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0,0,0,0.12)";
        ctx.filter = "blur(10px)";
        ctx.fill();
        ctx.filter = "none";
        ctx.beginPath();
        ctx.arc(g.cx, g.cy, g.r, 0, Math.PI * 2);
        ctx.clip();
        const m = g.mag;
        ctx.setTransform(dpr * m, 0, 0, dpr * m, dpr * g.cx * (1 - m), dpr * g.cy * (1 - m));
        ctx.drawImage(page, 0, 0, page.width / dpr, page.height / dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (g.frosted !== false) {
          const b = (s.band ?? 0.24) * g.r;
          const caps = () => {
            ctx.beginPath();
            ctx.rect(g.cx - g.r, g.cy - g.r, g.r * 2, g.r - b);
            ctx.rect(g.cx - g.r, g.cy + b, g.r * 2, g.r - b);
          };
          if (canBlur) {
            ctx.save();
            caps();
            ctx.clip();
            ctx.filter = `blur(${5 * dpr}px)`;
            ctx.setTransform(dpr * m, 0, 0, dpr * m, dpr * g.cx * (1 - m), dpr * g.cy * (1 - m));
            ctx.drawImage(page, 0, 0, page.width / dpr, page.height / dpr);
            ctx.filter = "none";
            ctx.restore();
          }
          caps();
          ctx.fillStyle = canBlur ? "rgba(244,250,247,0.84)" : "rgba(244,250,247,0.95)";
          ctx.fill();
        }
        const rim = ctx.createRadialGradient(g.cx, g.cy, g.r * 0.86, g.cx, g.cy, g.r);
        rim.addColorStop(0, "rgba(120,180,160,0)");
        rim.addColorStop(1, "rgba(90,150,130,0.45)");
        ctx.fillStyle = rim;
        ctx.fillRect(g.cx - g.r, g.cy - g.r, g.r * 2, g.r * 2);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(g.cx, g.cy, g.r - 1, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      return true;
    },
  };
}
