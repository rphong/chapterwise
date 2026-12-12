// Strata: the reader's book as a wall of rock. Beds are chapters, pressed by age; veins are things met.
// All data through site/core/wiki.js. Frames: ?frame=1..4 (see DESIGN.md).
import { Wiki, position } from "../../core/wiki.js";
import { weight, renderRefs } from "../../core/gate.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || position.series() || "lotm";
const FRAME = Number(qs.get("frame") || 0);
const W = innerWidth, H = innerHeight, DPR = Math.min(2, devicePixelRatio || 1);
const PHONE = W < 600;
const TOP = PHONE ? 104 : 70;           // the surface: nothing above it but words
const AVAIL = H - TOP;
const TEXT_L = PHONE ? 14 : 40, TEXT_W = PHONE ? W - 28 : 560;
const VEIN_X0 = PHONE ? 10 : 650, VEIN_DX = PHONE ? 1.12 : 2.3; // constant: a vein keeps its x for ever
const BAND_H = 22;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const MINERAL = { character: [214, 92, 66], place: [110, 165, 186], location: [110, 165, 186], organization: [150, 128, 196],
  item: [222, 178, 70], object: [222, 178, 70], artifact: [222, 178, 70] };
const mineral = (t) => MINERAL[t] || [150, 186, 128];

const wiki = new Wiki("../../data");
const $ = (id) => document.getElementById(id);

// ---------- layout: rows top to bottom (beds and unwritten bands) ----------
function rowsFor(view) {
  const rows = [];
  const missing = new Set(view.missing);
  let c = view.pos;
  while (c >= 1) {
    if (missing.has(c)) {
      const hi = c;
      while (c >= 1 && missing.has(c)) c--;
      rows.push({ band: true, from: c + 1, to: hi, h: BAND_H });
    } else {
      const ch = view.byChapter.get(c);
      if (ch) rows.push({ ch, chapter: c, h: 0 });
      c--;
    }
  }
  return rows;
}

// Fit r so that beds pressed by h_k = hmin + (h0 - hmin) r^k fill `total`.
function fitR(n, h0, hmin, total) {
  const sum = (r) => { let s = 0; for (let k = 0; k < n; k++) s += hmin + (h0 - hmin) * r ** k; return s; };
  let lo = 0.01, hi = 0.999;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (sum(m) > total) hi = m; else lo = m; }
  return (lo + hi) / 2;
}

function place(rows) { let y = TOP; for (const r of rows) { r.y = y; y += r.h; } return y; }

// ---------- DOM: pressed type ----------
const wall = $("wall");
function bedEl(r, html, cls = "") {
  const d = document.createElement("div");
  d.className = "bed " + cls;
  d.style.cssText = `left:${TEXT_L}px;top:${r.y}px;width:${TEXT_W}px;height:${r.h}px`;
  d.innerHTML = `<div class="in">${html}</div>`;
  wall.appendChild(d);
  return d;
}
function press(d, h, pad = 0) {
  const inn = d.firstChild;
  const nat = inn.offsetHeight + pad;
  const s = Math.min(1, h / nat);
  inn.style.transform = `translateY(${h > nat ? (h - nat) / 2 : 0}px) scaleY(${s})`;
  return s;
}
const inkFor = (age) => (age < 0.06 ? "#2a2018" : `rgba(244,234,214,${Math.max(0.55, 0.95 - age * 0.4)})`);
const link = (cls) => (e, label) => `<b class="${cls}">${esc(label)}</b>`;

// ---------- rock: one fragment shader over a per-row data texture ----------
const rock = $("rock");
const gl = rock.getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
function drawRock(rows, bottom, lastPos) {
  rock.width = Math.round(W * DPR); rock.height = Math.round(H * DPR);
  rock.style.width = W + "px"; rock.style.height = H + "px";
  const nRows = rock.height;
  const data = new Uint8Array(nRows * 4);
  let i = 0;
  for (let py = 0; py < nRows; py++) {
    const y = (py + 0.5) / DPR;
    const o = py * 4;
    if (y < TOP) { data[o + 3] = 255; continue; }
    if (y >= bottom) { data[o + 3] = 254; continue; }
    while (i < rows.length - 1 && y >= rows[i].y + rows[i].h) i++;
    const r = rows[i];
    const age = r.band ? 0.5 : (lastPos - r.chapter) / lastPos;
    data[o] = Math.round(Math.min(1, age) * 255);
    data[o + 1] = Math.round(Math.min(1, (y - r.y) / Math.max(r.h, 0.001)) * 255);
    data[o + 2] = r.band ? 0 : Math.round(Math.min(1, (r.ch.facts.length || 0) / 18) * 255);
    data[o + 3] = r.band ? 128 : r.open ? 64 : 0;
  }
  const vs = `#version 300 es
  in vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;
  const fs = `#version 300 es
  precision highp float;
  uniform sampler2D rows; uniform vec2 res; uniform float dpr; uniform float veinX; out vec4 o;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float s=0., a=.5; for(int k=0;k<4;k++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
  void main(){
    int py = int(res.y - gl_FragCoord.y);
    vec4 d = texelFetch(rows, ivec2(0, py), 0);
    vec2 px = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / dpr;
    float flag = d.a * 255.;
    if (flag > 253.5) { o = vec4(vec3(.078,.067,.055), 1.); return; }
    if (flag > 100. && flag < 200.) { // unwritten: flat, plain, no texture
      o = vec4(vec3(.30,.31,.33), 1.); return; }
    float age = d.r, pos = d.g, shade = d.b;
    float tone = pow(age, .45);
    vec3 young = vec3(.80,.72,.58), mid = vec3(.44,.36,.29), deep = vec3(.18,.15,.13);
    vec3 c = tone < .5 ? mix(young, mid, tone*2.) : mix(mid, deep, tone*2.-1.);
    // sediment grain: long, thin, horizontal
    // each bed its own deposit: tint and grain seeded from the chapter's age (a count, not content)
    float seed = floor(age*255. + .5);
    float hb = h(vec2(seed, 7.)), hb2 = h(vec2(seed, 19.));
    float g = fbm(vec2(px.x*.03, px.y*.32 + seed*3.1));
    float g2 = fbm(vec2(px.x*.09, px.y*1.1));
    vec3 tint = hb < .33 ? vec3(1.06,.98,.90) : hb < .66 ? vec3(.93,.95,.98) : vec3(1.08,.93,.84);
    c *= tint * (.86 + .26*hb2);
    float sp = h(floor(px*1.5) + seed);
    c *= .84 + .28*g + .10*g2 - .10*step(.93, sp);
    c *= 1. - .18*shade;                       // denser chapters lie darker
    c *= mix(1.04, .86, smoothstep(.2, 1., pos)); // graded bedding: each bed darkens to its floor
    // lamina line at the floor of every bed
    float floorPx = (1. - pos);
    c *= 1. - .35*step(pos, .999)*smoothstep(.985, 1., pos);
    if (flag > 50. && flag < 80.) c = mix(c, vec3(.36,.29,.22), .55); // opened around a vein: quiet ground for text
    c *= 1. - .10*smoothstep(veinX-40., veinX, px.x);  // vein field slightly darker
    o = vec4(c, 1.);
  }`;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(pr); gl.useProgram(pr);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, nRows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.uniform2f(gl.getUniformLocation(pr, "res"), rock.width, rock.height);
  gl.uniform1f(gl.getUniformLocation(pr, "dpr"), DPR);
  gl.uniform1f(gl.getUniformLocation(pr, "veinX"), PHONE ? -999 : VEIN_X0);
  gl.viewport(0, 0, rock.width, rock.height);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---------- veins ----------
const vc = $("veins");
function veinsOf(view) {
  const list = [...view.entities.values()].sort((a, b) => a.intro - b.intro || a.id.localeCompare(b.id));
  list.forEach((e, k) => (e.x = VEIN_X0 + k * VEIN_DX));
  return list;
}
function drawVeins(view, rows, list, lit) {
  vc.width = Math.round(W * DPR); vc.height = Math.round(H * DPR);
  vc.style.width = W + "px"; vc.style.height = H + "px";
  const g = vc.getContext("2d"); g.scale(DPR, DPR);
  const rowOf = new Map(rows.filter((r) => !r.band).map((r) => [r.chapter, r]));
  const span = (e, hit) => {
    const [R, G, B] = mineral(e.type);
    const w = Math.min(PHONE ? 5 : 11, (PHONE ? 0.5 : 0.8) + Math.sqrt(weight(e)) * (PHONE ? 0.2 : 0.42));
    const dim = lit && !hit ? 0.28 : 1;
    for (const r of rows) {
      const c = r.band ? r.to : r.chapter;
      const lo = r.band ? r.from : r.chapter;
      if (c > e.lastSeen || lo < e.intro) continue;
      if (r.band) { // crossing an unwritten stretch: a plain thread, nothing claimed
        g.fillStyle = `rgba(230,230,230,${0.35 * dim})`; g.fillRect(e.x - 0.3, r.y, 0.6, r.h); continue;
      }
      const on = e.appearances.has(c);
      const ww = hit ? w * 1.3 + 2 : on ? w : 0.6;
      g.fillStyle = hit ? (on ? "#ffd27a" : "rgba(255,210,122,.7)") : `rgba(${R},${G},${B},${(on ? 0.92 : 0.45) * dim})`;
      g.fillRect(e.x - ww / 2, r.y, ww, Math.max(r.h, 0.35));
    }
  };
  for (const e of list) if (e !== lit) span(e, false);
  if (lit) {
    g.save(); g.shadowColor = "rgba(255,200,110,.9)"; g.shadowBlur = 14; span(lit, true); g.restore();
  }
}

// greedy vertical labels on the heaviest veins, set in the newest bed
function labelVeins(list, rows, n) {
  if (PHONE) return;
  const top = rows[0];
  const placed = [];
  for (const e of [...list].sort((a, b) => weight(b) - weight(a))) {
    if (placed.length >= n) break;
    if (e.lastSeen < top.chapter - 1) continue;
    if (placed.some((x) => Math.abs(x - e.x) < 15)) continue;
    placed.push(e.x);
    const d = document.createElement("div");
    d.className = "vlab";
    d.style.left = e.x + 13 + "px"; d.style.top = top.y + 8 + "px";
    d.textContent = e.name;
    wall.appendChild(d);
  }
}

function surface(m, pos, extra = "") {
  $("surface").style.height = TOP + "px";
  $("surface").innerHTML = `<div><div class="bk">${esc(m.title)}</div><div class="at">Surface · chapter ${pos}</div></div>
    <div class="note">${(m.last_chapter - pos).toLocaleString("en")} of ${m.last_chapter.toLocaleString("en")} chapters unread: they have no shape here.</div>${extra}`;
}
const findCtl = (e) => e
  ? `<div id="find" class="on">Following <b>${esc(e.name)}</b> <span class="x">×</span></div>`
  : `<div id="find">Find a vein…</div>`;

// ---------- frame 1 / 4: the wall at rest ----------
async function rest(view, m, fit) {
  const rows = rowsFor(view);
  const beds = rows.filter((r) => !r.band);
  // newest bed: full height with its summary
  const r0 = beds[0];
  const html = (r, withSum) => `<div class="ttl"><span class="n">${r.chapter}</span>${esc(r.ch.title)}</div>` +
    (withSum ? `<p class="sum">${renderRefs(r.ch.summary, view, link(""), esc)}</p>` : "");
  r0.h = 1; place(rows);
  const probe = bedEl(r0, html(r0, true)); const nat0 = probe.firstChild.offsetHeight + 14; probe.remove();
  const hmin = PHONE ? 1.5 : 1.2;
  if (!fit) {
    const bands = rows.filter((r) => r.band).reduce((s, r) => s + r.h, 0);
    fit = { h0: nat0, hmin, r: fitR(beds.length, nat0, hmin, AVAIL - bands) };
  }
  beds.forEach((r, k) => (r.h = fit.hmin + (fit.h0 - fit.hmin) * fit.r ** k));
  const bottom = place(rows);
  drawRock(rows, bottom, view.pos);
  for (const r of rows) {
    if (r.band) {
      const d = bedEl(r, "");
      d.className = "bed band"; d.style.width = (PHONE ? W - 28 : W - 80) + "px";
      d.textContent = r.from === r.to ? `Chapter ${r.from}: not written yet in this wiki` : `Chapters ${r.from}–${r.to}: not written yet in this wiki`;
      continue;
    }
    if (r.h < 0.4) continue;
    const age = (view.pos - r.chapter) / view.pos;
    let d = bedEl(r, html(r, r.h > 50));
    d.style.color = inkFor(age);
    if (r.h > 50 && press(d, r.h, 14) < 0.28) { d.remove(); d = bedEl(r, html(r, false)); d.style.color = inkFor(age); }
    press(d, r.h, r.h > 30 ? 10 : 0);
  }
  const list = veinsOf(view);
  drawVeins(view, rows, list, null);
  labelVeins(list, rows, 26);
  if (bottom < H - 4) {
    const d = document.createElement("div"); d.className = "base";
    d.style.left = TEXT_L + "px"; d.style.top = bottom + 10 + "px";
    d.textContent = `Base of the column · chapter 1 · a reader at chapter ${view.pos}`;
    wall.appendChild(d);
  }
  surface(m, view.pos, findCtl(null));
  return fit;
}

// ---------- the followed vein, chosen by rule ----------
async function chooseVein(view) {
  const chars = [...view.entities.values()].filter((e) => e.type === "character").sort((a, b) => weight(b) - weight(a));
  const pool = chars.slice(1).filter((e) => e.lastSeen > view.pos - 10 && e.intro <= view.pos - 100);
  for (const e of pool) {
    const then = (await wiki.at(e.intro)).entities.get(e.id);
    if (then && then.name !== e.name) return e;
  }
  return pool[0] || chars[1] || chars[0];
}

function storyIn(e, ch, view) {
  let fs = e.facts.filter((f) => f.chapter === ch);
  if (!fs.length) fs = e.mentions.filter((f) => f.chapter === ch).slice(0, 2);
  const l = (x, label) => x.id === e.id ? `<b class="lit">${esc(label)}</b>` : `<b>${esc(label)}</b>`;
  return fs.map((f) => `<p class="fx">${renderRefs(f.text, view, l, esc)}</p>`).join("");
}

// frame 2 (root = false) and frame 3 (root = true): the wall pressed again around one thing
async function follow(view, m, e, root) {
  const rows = rowsFor(view);
  const mine = rows.filter((r) => !r.band && e.appearances.has(r.chapter) && !(root && r.chapter === e.intro));
  const flat = 0.45;
  const others = rows.filter((r) => !r.band && !mine.includes(r) && !(root && r.chapter === e.intro));
  others.forEach((r) => (r.h = flat));
  const bands = rows.filter((r) => r.band).reduce((s, r) => s + r.h, 0);
  const html = (r) => `<div class="ttl"><span class="n">${r.chapter}</span>${esc(r.ch.title)}</div>${storyIn(e, r.chapter, view)}`;
  let rootH = 0, rootHtml = "";
  if (root) {
    const v0 = await wiki.at(e.intro);
    const e0 = v0.entities.get(e.id);
    const ch0 = v0.byChapter.get(e.intro);
    rootHtml = `<div class="ttl" style="color:#ffe2a6"><span class="n">${e.intro}</span>${esc(ch0.title)}</div>
      <div class="knew"><small>${e0.name !== e.name ? "First appearance, under the name the book gave then" : "First appearance"}</small>${esc(e0.name)}</div>
      ${e0.name !== e.name ? `<div class="now">known by chapter ${view.pos} as ${esc(e.name)}</div>` : ""}
      ${e0.facts.map((f) => `<p class="fx">${renderRefs(f.text, v0, (x, l) => `<b${x.id === e.id ? ' class="lit"' : ""}>${esc(l)}</b>`, esc)}</p>`).join("")}`;
    const rr = rows.find((r) => r.chapter === e.intro);
    rr.open = true; rr.h = 1; place(rows);
    const p = bedEl(rr, rootHtml); rootH = Math.min(AVAIL * 0.6, p.firstChild.offsetHeight + 30); p.remove();
    rr.h = rootH;
  }
  // newest of its beds at natural height; the rest pressed with distance
  const r0 = mine[0]; r0.h = 1; place(rows);
  const p = bedEl(r0, html(r0)); const nat0 = p.firstChild.offsetHeight + 16; p.remove();
  const room = AVAIL - bands - others.length * flat - rootH;
  const h0 = Math.min(nat0, room * (root ? 0.32 : 0.42));
  const hmin = PHONE ? 2.2 : 2;
  const r = fitR(mine.length, h0, hmin, room);
  mine.forEach((b, k) => { b.h = hmin + (h0 - hmin) * r ** k; b.open = true; });
  const bottom = place(rows);
  drawRock(rows, bottom, view.pos);
  for (const b of rows) {
    if (b.band) {
      const d = bedEl(b, ""); d.className = "bed band"; d.style.width = (PHONE ? W - 28 : W - 80) + "px";
      d.textContent = `Chapters ${b.from}–${b.to}: not written yet`; continue;
    }
    if (!b.open || b.h < 0.4) continue;
    const isRoot = root && b.chapter === e.intro;
    const d = bedEl(b, isRoot ? rootHtml : html(b), "open");
    d.style.color = "#f4ead6";
    press(d, b.h, 12);
  }
  const list = veinsOf(view);
  drawVeins(view, rows, list, list.find((x) => x.id === e.id));
  const lit = list.find((x) => x.id === e.id);
  const topRow = rows.find((x) => x.chapter === e.lastSeen);
  const rootRow = rows.find((x) => x.chapter === e.intro);
  const lab = document.createElement("div"); lab.className = "root";
  if (PHONE) { lab.style.right = "16px"; } else lab.style.left = lit.x + 12 + "px";
  if (root) { lab.style.top = rootRow.y - 22 + "px"; lab.textContent = `root · chapter ${e.intro}`; }
  else { lab.style.top = topRow.y + 6 + "px"; lab.textContent = `${e.name} · ${mine.length} beds · root at chapter ${e.intro}`; }
  if (!PHONE || root) wall.appendChild(lab);
  surface(m, view.pos, findCtl(e));
}

async function main() {
  const m = await wiki.open(SID);
  const pos = Math.min(position.get(SID) ?? 279, m.last_chapter);
  await document.fonts.ready;
  const view = await wiki.at(pos);
  if (FRAME === 4) {
    // same pressing law as the reader's own wall, applied to a reader at chapter 60
    const probeFit = await (async () => { const f = await rest(view, m, null); wall.innerHTML = ""; return f; })();
    const v60 = await wiki.at(Math.min(60, pos));
    await rest(v60, m, probeFit);
  } else if (FRAME === 2 || FRAME === 3) {
    await follow(view, m, await chooseVein(view), FRAME === 3);
  } else {
    await rest(view, m, null);
    if (!FRAME) {
      vc.style.pointerEvents = "auto";
      vc.addEventListener("click", async (ev) => {
        const list = veinsOf(view);
        const hit = list.filter((e) => Math.abs(e.x - ev.clientX) < 4).sort((a, b) => weight(b) - weight(a))[0];
        if (!hit) return;
        wall.innerHTML = ""; await follow(view, m, view.entities.get(hit.id), false);
      });
    }
  }
  requestAnimationFrame(() => requestAnimationFrame(() => (document.documentElement.dataset.cwReady = "1")));
}
main().catch((err) => {
  document.body.insertAdjacentHTML("beforeend", `<pre style="position:fixed;z-index:9;left:20px;top:80px;color:#f88">${esc(err.stack || err)}</pre>`);
  document.documentElement.dataset.cwReady = "1";
});
