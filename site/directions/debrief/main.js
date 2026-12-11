// The Debrief (concept sketch). When the bookmark moves forward, the wiki replays what those chapters changed.
// Four key frames: ?frame=1 overture, 2 a description becomes a name, 3 a status struck and rewritten, 4 settled.
// All data comes through core/wiki.js. The replayed step (chapters 11-12) never passes the reader's chapter.
import { renderRefs, weight } from "../../core/gate.js";
import { Wiki, position } from "../../core/wiki.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || position.series() || "lotm";
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 1;
const STEP = { from: 10, to: 12 }; // the bookmark move this sketch replays

const BONE = [240, 231, 213], AMBER = [255, 176, 59], COOL = [150, 178, 204];
const F = {
  name: (px) => `800 ${px}px "Fraunces"`,
  desc: (px) => `italic 300 ${px}px "Fraunces"`,
  text: (px, w = 400) => `${w} ${px}px "Newsreader"`,
};
const $ = (s) => document.querySelector(s);
const cv = $("#plate"), ctx = cv.getContext("2d"), stage = $("#stage");
let W = 0, H = 0, DPR = 1, PHONE = false;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)].map(Math.round);
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (n) => { let x = Math.imul(n + 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const plain = (text, view) => renderRefs(text, view, (e, label) => label, (s) => s);
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const clock = (t) => `0:${String(Math.floor(t)).padStart(2, "0")}`;

function resize() {
  W = window.innerWidth; H = window.innerHeight; DPR = Math.min(window.devicePixelRatio || 1, 2); PHONE = W < 700;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
}
function ground() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; ctx.shadowBlur = 0;
  ctx.fillStyle = "#0d2135"; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W / 2, H * 0.46, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.75);
  g.addColorStop(0, "rgba(30,62,92,0.5)"); g.addColorStop(1, "rgba(4,12,22,0.7)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function put(html, css, cls = "") {
  const el = document.createElement("div");
  el.className = `lab ${cls}`; el.innerHTML = html; Object.assign(el.style, css); stage.append(el); return el;
}
function ink(text, x, y, font, rgb, alpha, align = "center", op = "screen") {
  ctx.save(); ctx.font = font; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
  ctx.globalCompositeOperation = op; ctx.globalAlpha = alpha; ctx.fillStyle = rgba(rgb, 1);
  ctx.fillText(text, x, y); ctx.restore();
}

// ---------- glyphs as signed distance fields (work px; positive outside)
const WORK = 160, CW = 336, CH = 288, BY = 200, INF = 1e20;
const gcv = document.createElement("canvas"); gcv.width = CW; gcv.height = CH;
const gctx = gcv.getContext("2d", { willReadFrequently: true });
const fields = new Map();
const _f = new Float64Array(CW + CH), _v = new Uint16Array(CW + CH), _z = new Float64Array(CW + CH + 1);
function edt1d(grid, off, stride, n) {
  const f = _f, v = _v, z = _z;
  v[0] = 0; z[0] = -INF; z[1] = INF; f[0] = grid[off];
  for (let q = 1, k = 0, s = 0; q < n; q++) {
    f[q] = grid[off + q * stride];
    const q2 = q * q;
    do { const r = v[k]; s = (f[q] - f[r] + q2 - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k], qr = q - r;
    grid[off + q * stride] = f[r] + qr * qr;
  }
}
function edt(grid) {
  for (let x = 0; x < CW; x++) edt1d(grid, x, CW, CH);
  for (let y = 0; y < CH; y++) edt1d(grid, y * CW, 1, CW);
}
function fieldOf(ch, fontAt) {
  const key = `${fontAt(WORK)}|${ch}`;
  let G = fields.get(key);
  if (G) return G;
  gctx.clearRect(0, 0, CW, CH);
  gctx.font = fontAt(WORK); gctx.textAlign = "center"; gctx.textBaseline = "alphabetic"; gctx.fillStyle = "#fff";
  gctx.fillText(ch, CW / 2, BY);
  const px = gctx.getImageData(0, 0, CW, CH).data, n = CW * CH;
  const outer = new Float64Array(n), inner = new Float64Array(n);
  let x0 = CW, y0 = CH, x1 = -1, y1 = -1;
  for (let i = 0; i < n; i++) {
    const a = px[i * 4 + 3] / 255;
    outer[i] = a >= 1 ? 0 : a <= 0 ? INF : Math.pow(Math.max(0, 0.5 - a), 2);
    inner[i] = a >= 1 ? INF : a <= 0 ? 0 : Math.pow(Math.max(0, a - 0.5), 2);
    if (a > 0.5) { const x = i % CW, y = (i / CW) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  edt(outer); edt(inner);
  const d = new Float32Array(n);
  let depth = 0;
  for (let i = 0; i < n; i++) { d[i] = Math.sqrt(outer[i]) - Math.sqrt(inner[i]); if (-d[i] > depth) depth = -d[i]; }
  G = { d, x0, y0, x1, y1, depth, empty: x1 < x0 };
  fields.set(key, G);
  return G;
}

const tmp = document.createElement("canvas"), tctx = tmp.getContext("2d");
// One exposure of the in-between of glyph fields A and B (either may be null) at mix m: A erodes, B grows, and
// the two are joined by a smooth union. cx: centre of the advance box, by: baseline, size: font size (CSS px).
// line > 0 draws only the contour, that many device px wide (the earlier exposures of a moving letter).
function stamp(A, B, m, cx, by, size, rgb, alpha, line = 0) {
  if (alpha <= 0.004) return;
  const k = (size * DPR) / WORK;
  let useA = !!A && !A.empty, useB = !!B && !B.empty && B !== A, eA = 0, eB = 0;
  if (useB) {
    const a = clamp(m / 0.86), b = clamp((m - 0.14) / 0.86);
    eA = useA ? (A.depth + 1.5) * Math.pow(a, 1.15) : 0;
    eB = (B.depth + 1.5) * Math.pow(1 - b, 1.15);
    if (a >= 1) useA = false;
    if (b <= 0) useB = false;
  }
  if (!useA && !useB) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const G of [useA ? A : null, useB ? B : null]) {
    if (!G) continue;
    x0 = Math.min(x0, G.x0); y0 = Math.min(y0, G.y0); x1 = Math.max(x1, G.x1); y1 = Math.max(y1, G.y1);
  }
  const ox = cx * DPR, oy = by * DPR;
  const X0 = Math.floor(ox + (x0 - 2 - CW / 2) * k), X1 = Math.ceil(ox + (x1 + 3 - CW / 2) * k);
  const Y0 = Math.floor(oy + (y0 - 2 - BY) * k), Y1 = Math.ceil(oy + (y1 + 3 - BY) * k);
  const ow = X1 - X0, oh = Y1 - Y0;
  if (ow < 1 || oh < 1 || ow * oh > 6e6) return;
  const img = new ImageData(ow, oh), out = img.data;
  const dA = useA ? A.d : null, dB = useB ? B.d : null, K = 7, inv = 1 / k, mx = CW - 1, my = CH - 1;
  for (let y = 0; y < oh; y++) {
    const wy = (Y0 + y + 0.5 - oy) * inv + BY - 0.5, iy = Math.floor(wy), fy = wy - iy;
    const r0 = (iy < 0 ? 0 : iy > my ? my : iy) * CW, r1 = (iy + 1 < 0 ? 0 : iy + 1 > my ? my : iy + 1) * CW;
    for (let x = 0; x < ow; x++) {
      const wx = (X0 + x + 0.5 - ox) * inv + CW / 2 - 0.5, ix = Math.floor(wx), fx = wx - ix;
      const c0 = ix < 0 ? 0 : ix > mx ? mx : ix, c1 = ix + 1 < 0 ? 0 : ix + 1 > mx ? mx : ix + 1;
      let d = 1e9;
      if (dA) d = (dA[r0 + c0] * (1 - fx) + dA[r0 + c1] * fx) * (1 - fy) + (dA[r1 + c0] * (1 - fx) + dA[r1 + c1] * fx) * fy + eA;
      if (dB) {
        const b = (dB[r0 + c0] * (1 - fx) + dB[r0 + c1] * fx) * (1 - fy) + (dB[r1 + c0] * (1 - fx) + dB[r1 + c1] * fx) * fy + eB;
        if (dA) { const h = Math.max(K - Math.abs(d - b), 0) / K; d = Math.min(d, b) - h * h * K * 0.25; } else d = b;
      }
      const al = line > 0 ? 0.5 - (Math.abs(d) * k - line * 0.5) : 0.5 - d * k;
      if (al > 0) { const p = (y * ow + x) * 4; out[p] = rgb[0]; out[p + 1] = rgb[1]; out[p + 2] = rgb[2]; out[p + 3] = al >= 1 ? 255 : al * 255; }
    }
  }
  tmp.width = ow; tmp.height = oh; tctx.putImageData(img, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(tmp, X0, Y0);
  ctx.restore();
}

// ---------- setting type as separate glyphs
function fit(lines, fontAt, maxW, maxSize) {
  ctx.save(); ctx.font = fontAt(100);
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
  ctx.restore();
  return Math.min(maxSize, (maxW / w) * 100);
}
function setLines(lines, fontAt, size, cx, baseY, lead) {
  ctx.save(); ctx.font = fontAt(size);
  const out = [];
  lines.forEach((line, li) => {
    const x0 = cx - ctx.measureText(line).width / 2;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === " ") continue;
      const right = ctx.measureText(line.slice(0, i + 1)).width, adv = ctx.measureText(line[i]).width;
      out.push({ ch: line[i], x: x0 + right - adv / 2, y: baseY + li * lead, size, i: out.length });
    }
  });
  ctx.restore();
  out.forEach((g) => { g.u = out.length > 1 ? g.i / (out.length - 1) : 0.5; });
  return out;
}
// Which letter of the old name feeds which letter of the new: identical letters first, then nearest in reading order.
function matchLetters(src, dst) {
  const used = new Set(), took = new Map(dst.map((d) => [d.i, []])), carried = new Set();
  for (const d of dst) {
    let best = null;
    for (const s of src) {
      if (used.has(s.i) || s.ch.toLowerCase() !== d.ch.toLowerCase()) continue;
      if (!best || Math.abs(s.u - d.u) < Math.abs(best.u - d.u)) best = s;
    }
    if (best) { used.add(best.i); carried.add(best.i); took.get(d.i).push(best); }
  }
  const open = dst.filter((d) => took.get(d.i).length === 0), pool = open.length ? open : dst;
  for (const s of src) {
    if (used.has(s.i)) continue;
    let best = pool[0];
    for (const d of pool) if (Math.abs(d.u - s.u) < Math.abs(best.u - s.u)) best = d;
    took.get(best.i).push(s); used.add(s.i);
  }
  const pairs = [];
  for (const d of dst) {
    const list = took.get(d.i);
    if (!list.length) pairs.push({ s: null, d, carried: false, rank: 0 });
    list.forEach((s, rank) => pairs.push({ s, d, carried: carried.has(s.i), rank }));
  }
  return pairs;
}

// ---------- what the step changed (the diff of two views)
function diffViews(before, after, A, B) {
  const names = [], arrivals = [], rewrites = [];
  for (const [id, e] of after.entities) {
    const was = before.entities.get(id);
    if (!was) { arrivals.push({ kind: "arrival", label: "An arrival", e, chapter: e.intro }); continue; }
    if (was.name !== e.name) {
      names.push({ kind: "name", label: "A name", e, from: was.name, to: e.name, since: was.nameSince ?? was.intro, chapter: e.nameSince ?? B, fact: e.slots.get("name") ?? null });
    }
    for (const [slot, now] of e.slots) {
      const old = was.slots.get(slot);
      if (slot !== "name" && old && old.id !== now.id) rewrites.push({ kind: "rewrite", label: `A ${slot}`, e, slot, old, now, chapter: now.chapter });
    }
  }
  const facts = [...after.facts.values()].filter((f) => f.chapter > A && f.chapter <= B);
  const order = { name: 0, arrival: 1, rewrite: 2 };
  const cues = [...names, ...arrivals, ...rewrites].sort((p, q) => p.chapter - q.chapter || order[p.kind] - order[q.kind]);
  return { names, arrivals, rewrites, facts, about: new Set(facts.map((f) => f.about)), cues };
}
function buildTimeline(S) {
  const DUR = { name: 6, arrival: 3, rewrite: 4 };
  let t = 4;
  const chapters = [], ticks = [], cues = [{ kind: "overture", label: "Overture", t0: 0, t1: 4 }];
  for (let n = S.A + 1; n <= S.B; n++) {
    const t0 = t, mine = S.d.cues.filter((c) => c.chapter === n);
    for (const c of mine) { c.t0 = t; t += DUR[c.kind]; c.t1 = t; cues.push(c); }
    if (!mine.length) t += 2;
    const ch = S.after.byChapter.get(n);
    chapters.push({ n, title: ch ? ch.title : "not written yet", t0, t1: t });
    const fs = S.d.facts.filter((f) => f.chapter === n);
    fs.forEach((f, i) => ticks.push(t0 + ((i + 0.5) / fs.length) * (t - t0)));
  }
  cues.push({ kind: "settled", label: "Settled", t0: t, t1: t + 3 });
  return { chapters, ticks, cues, total: t + 3 };
}
function drawScore(S, now, frames) {
  const tl = S.tl, pct = (t) => `${((100 * t) / tl.total).toFixed(3)}%`;
  let h = `<div class="bar"><div class="fill" style="width:${pct(now)}"></div>`;
  for (const s of tl.chapters) h += `<div class="seg" style="left:${pct(s.t0)};width:${pct(s.t1 - s.t0)}"><b>${PHONE ? "Ch" : "Chapter"} ${s.n}</b><span>${esc(s.title)}</span></div>`;
  for (const t of tl.ticks) h += `<i class="tick${t <= now ? " on" : ""}" style="left:${pct(t)}"></i>`;
  tl.cues.forEach((c, i) => {
    const n = frames.get(c), cls = `cue${now >= c.t0 && now < c.t1 ? " now" : now >= c.t1 ? " done" : ""}${i === tl.cues.length - 1 ? " end" : ""}`;
    const at = `style="left:${pct(c.t0)}"`, text = `<span>${esc(c.label)} ${clock(c.t0)}</span>`;
    h += n ? `<a class="${cls}" href="?series=${encodeURIComponent(SID)}&frame=${n}" ${at}>${text}</a>` : `<div class="${cls}" ${at}>${text}</div>`;
  });
  h += `<div class="head" style="left:${pct(now)}"></div></div><p class="time">${clock(now)} / ${clock(tl.total)}</p>`;
  $("#score").innerHTML = h;
}

// ---------- frame 1: overture
function number(v, cx, by, size, alpha, rgb, crisp, line = 0) {
  const n0 = Math.floor(v + 1e-9), fr = v - n0, a = String(n0);
  if (fr < 1e-6) { ink(a, cx, by, F.name(size), rgb, alpha, "center", crisp ? "source-over" : "screen"); return; }
  const b = String(n0 + 1).padStart(a.length), a2 = a.padStart(b.length);
  ctx.save(); ctx.font = F.name(100);
  const adv = (c) => (c === " " ? 0 : ctx.measureText(c).width);
  const ws = [...a2].map((c, i) => (lerp(adv(c), adv(b[i]), fr) * size) / 100);
  ctx.restore();
  let x = cx - ws.reduce((p, q) => p + q, 0) / 2;
  [...a2].forEach((c, i) => {
    const A = c === " " ? null : fieldOf(c, F.name), B = b[i] === " " ? null : fieldOf(b[i], F.name);
    stamp(A, B, fr, x + ws[i] / 2, by, size, rgb, alpha, line);
    x += ws[i];
  });
}
function drawOverture(S) {
  ground();
  const { A, B, d } = S, steps = B - A, SUB = 2, N = steps * SUB;
  // The bookmark as one plate: each chapter number set whole, the in-between shapes as contours, nearer each time.
  const s1 = PHONE ? Math.min(W * 0.6, 240) : Math.min(H * 0.5, W * 0.3, 450);
  const P0 = PHONE ? [W * 0.15, H * 0.118, 0.27] : [W * 0.118, H * 0.167, 0.27];
  const P1 = PHONE ? [W * 0.31, H * 0.192, 0.46] : [W * 0.208, H * 0.333, 0.45];
  const P2 = PHONE ? [W * 0.6, H * 0.385, 1] : [W * 0.365, H * 0.72, 1];
  const b = P2, hop = PHONE ? H * 0.045 : H * 0.07;
  for (let i = 0; i <= N; i++) {
    const p = i / N, l0 = 2 * (p - 0.5) * (p - 1), l1 = -4 * p * (p - 1), l2 = 2 * p * (p - 0.5);
    const [x, y, k] = [0, 1, 2].map((j) => l0 * P0[j] + l1 * P1[j] + l2 * P2[j]);
    const whole = i % SUB === 0;
    if (whole) number(A + i / SUB, x, y, k * s1, 0.28 + 0.72 * Math.pow(p, 1.7), i === N ? BONE : mix3(COOL, BONE, p), i === N);
    else number(A + i / SUB, x, y - hop * k, k * s1, 0.62, mix3(COOL, BONE, p), false, 1.25 * DPR);
  }
  const what = (c) => (c.kind === "name" ? "a name for" : c.kind === "arrival" ? "an arrival" : `a ${c.slot} rewritten`);
  const who = (c) => (c.kind === "name" ? `<i class="was">${esc(c.from)}</i>` : esc(S.before.entities.get(c.e.id)?.name ?? c.e.name));
  const rows = d.cues.map((c) => `<li class="${c.kind}"><span class="what">${esc(what(c))}</span><b>${who(c)}</b><span class="ch">ch ${c.chapter}</span></li>`).join("");
  put(`<p class="kick">You read on.</p>
    <h1>${WORDS[steps] ?? steps} ${steps === 1 ? "chapter" : "chapters"}. Here is what ${steps === 1 ? "it" : "they"} changed.</h1>
    <ol class="prog">${rows}<li class="facts"><span class="what">and</span><b>${d.facts.length} facts</b><span class="ch">in ${d.about.size} entries</span></li></ol>`,
  PHONE ? { left: "20px", right: "20px", top: `${H * 0.425}px` } : { left: `${Math.round(W * 0.565)}px`, right: "56px", top: `${H * 0.15}px` }, "over");
  if (!PHONE) put(`<p class="note">Your bookmark, from chapter ${A} to chapter ${B}</p>`, { left: "56px", top: `${b[1] + 34}px` });
}

// ---------- frame 2: a description becomes a name
function drawName(S, cue, T, trails = 5) {
  ground();
  const srcLines = PHONE ? cue.from.split(" ") : [cue.from], dstLines = PHONE ? cue.to.split(" ") : [cue.to];
  const srcSize = fit(srcLines, F.desc, PHONE ? W * 0.64 : W * 0.56, PHONE ? 60 : 104);
  const dstSize = fit(dstLines, F.name, PHONE ? W - 48 : W - 220, PHONE ? 150 : 232);
  const dstLead = dstSize * 0.97, srcY = PHONE ? H * 0.215 : H * 0.285;
  const dstY = PHONE ? H * 0.735 - (dstLines.length - 1) * dstLead : H * 0.725;
  const src = setLines(srcLines, F.desc, srcSize, W / 2, srcY, srcSize * 1.05);
  const dst = setLines(dstLines, F.name, dstSize, W / 2, dstY, dstLead);
  const pairs = matchLetters(src, dst);
  // Letters leave in the order of the new name, and every letter that feeds one new letter travels together.
  const STAG = 0.34, DUR = 0.62, nD = Math.max(1, dst.length - 1), sway = PHONE ? 16 : 36;
  const local = (p, t) => clamp((t - STAG * (p.d.i / nD)) / DUR);
  const at = (p, t) => {
    const e = easeSine(t), sx = p.s ? p.s.x : p.d.x, sy = p.s ? p.s.y : lerp(srcY, p.d.y, 0.5), ss = p.s ? p.s.size : p.d.size * 0.6;
    const w = (hash((p.s ? p.s.i : 50 + p.d.i) * 13 + 5) - 0.5) * 2 * sway * Math.sin(Math.PI * t);
    return { x: lerp(sx, p.d.x, easeIO(t)) + w, y: lerp(sy, p.d.y, e), size: lerp(ss, p.d.size, e), m: smooth(0.06, 0.94, t) };
  };
  // the mapping, as hairlines from the foot of each old letter to the head of the new one
  ctx.save(); ctx.lineWidth = 1; ctx.globalCompositeOperation = "screen";
  for (const p of pairs) {
    if (!p.s) continue;
    ctx.strokeStyle = rgba(p.carried ? AMBER : COOL, p.carried ? 0.36 : 0.14);
    ctx.beginPath();
    for (let i = 0; i <= 36; i++) { const t = i / 36, q = at(p, t), y = q.y - q.size * lerp(-0.1, 0.78, t); if (i) ctx.lineTo(q.x, y); else ctx.moveTo(q.x, y); }
    ctx.stroke();
  }
  ctx.restore();
  for (const g of src) ink(g.ch, g.x, g.y, F.desc(g.size), BONE, 0.26);
  // earlier exposures as contours (oldest first), then the present one filled
  for (let j = trails; j >= 0; j--) {
    for (const p of pairs) {
      const t = local(p, T - j * 0.05);
      if (t >= 1 || (j > 0 && t <= 0)) continue;
      if (t <= 0) { if (p.s) ink(p.s.ch, p.s.x, p.s.y, F.desc(p.s.size), BONE, 0.9); continue; }
      const q = at(p, t), A = p.s ? fieldOf(p.s.ch, F.desc) : null, Bf = fieldOf(p.d.ch, F.name);
      if (j === 0) stamp(A, Bf, q.m, q.x, q.y, q.size, p.carried ? AMBER : BONE, 1);
      else stamp(A, Bf, q.m, q.x, q.y, q.size, p.carried ? AMBER : COOL, 0.62 * Math.pow(0.8, j - 1) * (1 - smooth(0.8, 1, t)), 1.2 * DPR);
    }
  }
  const landed = new Set(pairs.filter((p) => local(p, T) >= 1).map((p) => p.d.i));
  const kept = new Set(pairs.filter((p) => p.carried).map((p) => p.d.i));
  for (const g of dst) if (landed.has(g.i)) ink(g.ch, g.x, g.y, F.name(g.size), kept.has(g.i) ? AMBER : BONE, 1, "center", "source-over");
  return { srcTop: srcY - srcSize * 0.8, dstBottom: dstY + (dstLines.length - 1) * dstLead, dstSize, carried: pairs.filter((p) => p.carried).map((p) => p.s.ch) };
}
function labelsName(S, cue, g) {
  const ch = S.after.byChapter.get(cue.chapter);
  put(`<p class="kick">A name</p><p class="sub">Chapter ${cue.chapter}${ch ? `, ${esc(ch.title)}` : ""}</p>`, PHONE ? { left: "20px", top: "56px" } : { left: "56px", top: "92px" });
  put(`<p class="note">known to you since chapter ${cue.since} as</p>`, { left: "0", right: "0", top: `${g.srcTop - (PHONE ? 26 : 44)}px`, textAlign: "center" });
  put(`${cue.fact ? `<p class="fact">${esc(plain(cue.fact.text, S.after))}</p>` : ""}
    <p class="carry">${g.carried.length} letters carried over<b>${esc(g.carried.join(" "))}</b></p>`,
  { left: "20px", right: "20px", top: `${g.dstBottom + g.dstSize * 0.3}px`, textAlign: "center" });
}

// ---------- frame 3: a status struck and rewritten
function wrap(text, font, x, y, maxW, lead) {
  ctx.save(); ctx.font = font;
  const space = ctx.measureText(" ").width, toks = [];
  let cx = x, cy = y, line = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = ctx.measureText(word).width;
    if (cx > x && cx + w > x + maxW) { cx = x; cy += lead; line++; }
    toks.push({ word, x: cx, y: cy, w, line, key: word.toLowerCase().replace(/['’]s\b/g, "").replace(/[^a-z0-9]/g, "") });
    cx += w + space;
  }
  ctx.restore();
  return { toks, bottom: cy };
}
const STOP = new Set(["that", "with", "from", "have", "been", "were", "they", "this", "also", "after", "their", "which", "when", "into", "there", "would", "about", "still", "while", "since"]);
function drawRewrite(S, cue, T) {
  ground();
  const oldText = plain(cue.old.text, S.before), newText = plain(cue.now.text, S.after);
  const colX = PHONE ? 20 : Math.round(W * 0.31), colW = PHONE ? W - 40 : W - colX - 84;
  const oldSize = PHONE ? 22 : 36, newSize = PHONE ? 29 : 52;
  const nameSize = fit([cue.e.name], F.name, PHONE ? W * 0.62 : colX - 96, PHONE ? 64 : 150);
  const oldTop = PHONE ? 244 : H * 0.29;
  const O = wrap(oldText, F.text(oldSize), colX, oldTop, colW, oldSize * 1.36);
  const newTop = O.bottom + (PHONE ? 84 : 132);
  const Nw = wrap(newText, F.text(newSize, 500), colX, newTop, colW, newSize * 1.28);
  const used = new Set(), carry = [];
  for (const n of Nw.toks) {
    if (n.key.length < 4 || STOP.has(n.key)) continue;
    const i = O.toks.findIndex((t, k) => !used.has(k) && t.key === n.key);
    if (i < 0) continue;
    used.add(i); O.toks[i].carried = n.carried = true; carry.push({ o: O.toks[i], n });
  }
  ink(cue.e.name, PHONE ? 20 : 56, PHONE ? 152 : oldTop + nameSize * 0.36, F.name(nameSize), BONE, 1, "left", "source-over");
  // the old line: struck, except where a word was lifted out
  for (const t of O.toks) ink(t.word, t.x, t.y, F.text(oldSize), BONE, t.carried ? 0.16 : 0.5, "left", "source-over");
  ctx.save(); ctx.strokeStyle = rgba(BONE, 0.95); ctx.lineCap = "round"; ctx.lineWidth = Math.max(1.6, oldSize * 0.075);
  let run = null;
  const flush = () => {
    if (!run) return;
    const y = run.y - oldSize * 0.27, tilt = (hash(Math.round(run.x0) + run.line * 97) - 0.5) * oldSize * 0.14;
    ctx.beginPath(); ctx.moveTo(run.x0 - 5, y + tilt); ctx.lineTo(run.x1 + 5, y - tilt); ctx.stroke(); run = null;
  };
  for (const t of O.toks) {
    if (t.carried || (run && run.line !== t.line)) flush();
    if (!t.carried) { if (!run) run = { x0: t.x, y: t.y, line: t.line }; run.x1 = t.x + t.w; }
  }
  flush(); ctx.restore();
  // the new line: the kept words have crossed over (amber); a hairline and a few early exposures show from where
  for (const t of Nw.toks) ink(t.word, t.x, t.y, F.text(newSize, 500), t.carried ? AMBER : BONE, 1, "left", "source-over");
  carry.forEach((c, i) => {
    const bend = (hash(i * 31 + 7) - 0.3) * (PHONE ? 30 : 90);
    const at = (t) => ({ x: lerp(c.o.x, c.n.x, easeSine(t)) + bend * Math.sin(Math.PI * t), y: lerp(c.o.y, c.n.y, easeIO(t)), size: lerp(oldSize, newSize, easeIO(t)), w: lerp(c.o.w, c.n.w, t) });
    ctx.save(); ctx.strokeStyle = rgba(AMBER, 0.42); ctx.lineWidth = 1; ctx.beginPath();
    for (let k = 0; k <= 30; k++) { const t = 0.04 + 0.9 * (k / 30), q = at(t), x = q.x + q.w / 2, y = q.y - q.size * lerp(-0.2, 0.85, t); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke(); ctx.restore();
    [0.44, 0.31, 0.18].forEach((t, j) => {
      const q = at(t * clamp(T / 0.7, 0.3, 1));
      ink(c.n.word.replace(/[^\w]+$/, ""), q.x, q.y, F.text(q.size, 500), AMBER, 0.16 + 0.1 * j, "left", "screen");
    });
  });
  const ch = S.after.byChapter.get(cue.chapter);
  put(`<p class="kick">A ${esc(cue.slot)}, struck and rewritten</p><p class="sub">Chapter ${cue.chapter}${ch ? `, ${esc(ch.title)}` : ""}</p>`, PHONE ? { left: "20px", top: "56px" } : { left: "56px", top: "92px" });
  put(`<p class="meta">${esc(cue.e.type)}, first met in chapter ${cue.e.intro}</p>`, PHONE ? { left: "20px", top: "170px" } : { left: "56px", top: `${oldTop + nameSize * 0.66 + 6}px` });
  put(`<p class="when">as you had it since chapter ${cue.old.chapter}</p>`, { left: `${colX}px`, top: `${oldTop - oldSize - (PHONE ? 26 : 34)}px` });
  put(`<p class="when new">as of chapter ${cue.now.chapter}</p>`, { left: `${colX}px`, width: `${colW}px`, top: `${newTop - newSize - (PHONE ? 24 : 34)}px`, textAlign: "right" });
}

// ---------- frame 4: settled into the wiki
function drawSettled(S) {
  ground();
  const { after, d, B } = S, touched = new Set(d.cues.map((c) => c.e.id));
  const cast = [...after.entities.values()].sort((p, q) => p.intro - q.intro), top = Math.max(...cast.map(weight));
  const lo = PHONE ? 10.5 : 15, hi = PHONE ? 16 : 30;
  const names = cast.map((e) => {
    const k = Math.log(1 + weight(e)) / Math.log(1 + top);
    return `<span class="${touched.has(e.id) ? "hit" : d.about.has(e.id) ? "fed" : ""}" style="font-size:calc(var(--k, 1) * ${lerp(lo, hi, k).toFixed(1)}px);font-weight:${Math.round(240 + 620 * k)}">${esc(e.name)}</span>`;
  }).join(" ");
  const row = (c) => {
    if (c.kind === "name") return `<li class="name"><s>${esc(c.from)}</s><b>${esc(c.to)}</b><em>a name, chapter ${c.chapter}</em></li>`;
    if (c.kind === "arrival") return `<li><b>${esc(c.e.name)}</b><em>arrived, chapter ${c.chapter}</em>${c.e.facts[0] ? `<q>${esc(plain(c.e.facts[0].text, after))}</q>` : ""}</li>`;
    return `<li><b>${esc(c.e.name)}</b><em>${esc(c.slot)} rewritten, chapter ${c.chapter}</em><q>${esc(plain(c.now.text, after))}</q></li>`;
  };
  const rows = [...d.names, ...d.cues.filter((c) => c.kind !== "name")].map(row).join("");
  const el = put(`<div><p class="kick">Settled.</p><p class="sub">${d.cues.length} changes and ${d.facts.length} facts, filed.</p><ol class="ledger">${rows}</ol></div>
    <div><p class="casthead">Your wiki as it stood at chapter ${B}: ${after.entities.size} entries, ${after.facts.size} facts.<span> A name's weight is how much you know.</span></p><p class="cast">${names}</p></div>`,
  {}, "settled");
  // every entry stays on the plate: shrink the paragraph until its last name clears the score
  const castEl = el.querySelector(".cast"), limit = H - (PHONE ? 92 : 108);
  for (let k = 1; k > 0.5 && castEl.getBoundingClientRect().bottom > limit; k -= 0.04) castEl.style.setProperty("--k", (k - 0.04).toFixed(2));
}

// ---------- run
async function main() {
  resize();
  const wiki = new Wiki("../../data");
  const manifest = await wiki.open(SID);
  const pos = position.get(SID), A = STEP.from, B = STEP.to;
  if (pos == null || pos < B) {
    ground();
    stage.innerHTML = `<p class="none">This sketch replays the step from chapter ${A} to chapter ${B}. Set your bookmark to chapter ${B} or later to see it.</p>`;
    return;
  }
  const [before, after] = await Promise.all([wiki.viewOf(SID, A), wiki.viewOf(SID, B)]);
  await Promise.all([F.name(100), F.desc(100), F.text(30), F.text(30, 500), `600 30px "Fraunces"`, `300 30px "Fraunces"`, `italic 400 30px "Fraunces"`, `italic 400 20px "Newsreader"`]
    .map((f) => document.fonts.load(f, "Dunn Smith 0123456789")));
  const S = { manifest, pos, A, B, before, after, d: diffViews(before, after, A, B) };
  S.tl = buildTimeline(S);
  const nameCue = S.d.names[0] ?? null;
  const rewriteCue = [...S.d.rewrites].sort((p, q) => q.chapter - p.chapter)[0] ?? null;
  const settled = S.tl.cues[S.tl.cues.length - 1];
  const frames = new Map([[S.tl.cues[0], 1], [settled, 4]]);
  if (nameCue) frames.set(nameCue, 2);
  if (rewriteCue) frames.set(rewriteCue, 3);
  $("#top").innerHTML = `<p class="book"><b>${esc(manifest.title)}</b><i>The Debrief</i></p>
    <p class="replay">${PHONE ? `Replay of chapters ${A + 1} to ${B}. Your bookmark is at chapter ${pos}.`
    : `Replaying your step from chapter ${A} to chapter ${B}. Your bookmark is at chapter ${pos}.${FRAME === 2 ? " Click to play this moment." : ""}`}</p>`;
  stage.innerHTML = "";
  let now = 1.6;
  if (FRAME === 2 && nameCue) {
    now = nameCue.t0 + 0.68 * (nameCue.t1 - nameCue.t0);
    labelsName(S, nameCue, drawName(S, nameCue, 0.68));
    let playing = false;
    stage.addEventListener("click", () => {
      if (playing) return;
      playing = true;
      const t0 = performance.now();
      const tick = (t) => { const T = Math.min(1, (t - t0) / 7000); drawName(S, nameCue, T, 2); if (T < 1) requestAnimationFrame(tick); else playing = false; };
      requestAnimationFrame(tick);
    });
  } else if (FRAME === 3 && rewriteCue) {
    now = rewriteCue.t0 + 0.7 * (rewriteCue.t1 - rewriteCue.t0);
    drawRewrite(S, rewriteCue, 0.7);
  } else if (FRAME === 4) {
    now = S.tl.total;
    drawSettled(S);
  } else {
    drawOverture(S);
  }
  drawScore(S, now, frames);
}

main().finally(() => {
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
});
