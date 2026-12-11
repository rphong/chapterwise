// Your Edition: a cover drawn by the wiki from exactly what the reader has read. Concept sketch.
// Everything on a cover comes from wiki.viewOf(sid, n) with n at or below the reader's chapter.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs } from "../../core/gate.js";

const TAU = Math.PI * 2, CX = 500, CY = 850;
const wiki = new Wiki("../../data");
const frame = Number(new URLSearchParams(location.search).get("frame")) || 1;
const phone = innerWidth < 700;
const dpr = Math.min(2, window.devicePixelRatio || 1);
const stage = document.querySelector("#stage");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function hash32(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; }
function rng(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// kind of thing -> stroke family and range of symmetry. Abstract tool shapes only.
const FORM = { character: ["scallop", 4, 9], place: ["course", 3, 6], group: ["bead", 5, 9], event: ["tick", 6, 11], item: ["lozenge", 3, 6], concept: ["whorl", 4, 8] };
const KIND = [["character", "people"], ["place", "places"], ["group", "groups"], ["event", "events"], ["item", "things"], ["concept", "ideas"]];
const CLOTHS = [["#12464f", "#e2bd62"], ["#6e1f2a", "#e6c273"], ["#1d3a6b", "#e0c06a"], ["#27492f", "#e3c46c"], ["#3a2a52", "#e0b47a"]];
const shade = (hex, f) => `rgb(${[1, 3, 5].map((i) => Math.round(Math.min(255, parseInt(hex.slice(i, i + 2), 16) * f))).join(",")})`;

// One mark: shape from the id, one stroke per fact, one outer ring per other name, lustre from recency.
function markOf(e, pos) {
  const r = rng(hash32(e.id));
  const [style, lo, hi] = FORM[e.type] ?? FORM.group;
  const n = lo + Math.floor(r() * (hi - lo + 1));
  const k = e.facts.length;
  const u = Math.min(1.25, Math.max(0.8, Math.sqrt(n / 6)));
  let Q = 0; while (n * Q * (Q + 1) / 2 < k) Q++;
  const names = Math.min(3, e.aliases.length);
  const core = k ? u * (Q + 0.55) : 0.5;
  return { id: e.id, name: e.name, type: e.type, style, n, k, u, Q, rot: r() * TAU, twist: (r() - 0.5) * 0.5, names, core, r: core + names * 0.42,
    lustre: Math.max(0, Math.min(1, 1 - (pos - e.lastSeen) / 30)), intro: e.intro, lastSeen: e.lastSeen };
}
const ranges = (nums) => { const out = []; for (const n of nums) { const l = out[out.length - 1]; if (l && n === l[1] + 1) l[1] = n; else out.push([n, n]); } return out; };
const EMPTY = { pos: null, marks: [], nums: [], seams: [], tip: null, R: 1, lines: 0 };

// The coil: marks in order of entry, each dropped onto what is already there, a little further round.
function build(view) {
  const marks = [...view.entities.values()].sort((a, b) => a.intro - b.intro).map((e) => markOf(e, view.pos));
  const placed = [], gap = 0.22, nums = [], seams = [];
  let prev = null;
  const drop = (th, r) => { const ux = Math.cos(th), uy = Math.sin(th); let t = 0; for (const p of placed) { const a = p.x * ux + p.y * uy, R = p.r + r + gap, b2 = p.x * p.x + p.y * p.y - a * a; if (b2 < R * R) { const s = a + Math.sqrt(R * R - b2); if (s > t) t = s; } } return t; };
  const put = (r, extra = 0) => {
    let th = -Math.PI / 2, d = 0;
    if (prev) {
      const arc = prev.r + r + gap + extra, step = arc / Math.max(prev.d, arc);
      let best = Infinity;
      for (let f = 0.5; f <= 1.61; f += 0.05) { const t = prev.th + step * f, dd = drop(t, r), cost = dd + f * 0.05; if (cost < best) { best = cost; th = t; d = dd; } }
    }
    prev = { x: Math.cos(th) * d, y: Math.sin(th) * d, r, th, d };
    placed.push(prev);
    return prev;
  };
  const seam = ([from, to]) => { // chapters the wiki has not written: a plain, labelled stretch of the coil
    const rs = 1.5, len = 46;
    const a0 = prev ? prev.th + (prev.r + rs + gap) / Math.max(prev.d, 1) : -Math.PI / 2;
    const d0 = Math.max(drop(a0, rs), 9);
    let d = d0; for (let i = 0; i <= 40; i++) d = Math.max(d, drop(a0 + (i / 40) * (len / d0), rs));
    const span = len / d, S = Math.ceil(len / (2 * rs));
    for (let i = 0; i <= S; i++) { const th = a0 + span * i / S; prev = { x: Math.cos(th) * d, y: Math.sin(th) * d, r: rs, th, d }; placed.push(prev); }
    seams.push({ from, to, d, a0, a1: a0 + span });
  };
  const miss = ranges(view.missing);
  let gi = 0, decade = 0, lastCh = 0;
  for (const m of marks) {
    while (gi < miss.length && miss[gi][1] < m.intro) seam(miss[gi++]);
    const dec = Math.floor(m.intro / 10) * 10;
    if (dec > decade) { decade = dec; const p = put(1.05, 0.5); nums.push({ text: String(dec), x: p.x, y: p.y }); }
    const p = put(m.r, m.intro !== lastCh ? 0.55 : 0);
    lastCh = m.intro; m.x = p.x; m.y = p.y;
  }
  while (gi < miss.length) seam(miss[gi++]);
  const t = put(2.4, 0.4);
  return { pos: view.pos, marks, nums, seams, tip: { x: t.x, y: t.y }, R: Math.max(...placed.map((p) => p.d + p.r)), lines: marks.reduce((s, m) => s + m.k, 0) };
}

function paintMark(ctx, m, x, y, U, lw) {
  const P = (a, r) => [x + Math.cos(a) * r * U, y + Math.sin(a) * r * U];
  ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.arc(x, y, Math.max(lw * 0.9, (m.k ? m.u * 0.2 : 0.3) * U), 0, TAU); ctx.fill();
  let left = m.k; const u = m.u;
  for (let q = 1; q <= m.Q && left > 0; q++) {
    const slots = m.n * q, rad = q * u, da = TAU / slots, ph = m.rot + q * m.twist + (q % 2 ? 0 : da / 2), cnt = Math.min(slots, left);
    left -= cnt;
    ctx.beginPath();
    for (let j = 0; j < cnt; j++) {
      const a = ph + j * da;
      if (m.style === "scallop") { const A = P(a - 0.44 * da, rad - 0.3 * u), C = P(a, rad + 0.92 * u), B = P(a + 0.44 * da, rad - 0.3 * u); ctx.moveTo(A[0], A[1]); ctx.quadraticCurveTo(C[0], C[1], B[0], B[1]); }
      else if (m.style === "course") { const side = Math.floor(j / q), seg = j % q, A = P(m.rot + side * TAU / m.n, rad), B = P(m.rot + (side + 1) * TAU / m.n, rad), f0 = (seg + 0.14) / q, f1 = (seg + 0.86) / q; ctx.moveTo(A[0] + (B[0] - A[0]) * f0, A[1] + (B[1] - A[1]) * f0); ctx.lineTo(A[0] + (B[0] - A[0]) * f1, A[1] + (B[1] - A[1]) * f1); }
      else if (m.style === "bead") { const B = P(a, rad), br = Math.max(u * 0.2 * U, lw * 0.75); ctx.moveTo(B[0] + br, B[1]); ctx.arc(B[0], B[1], br, 0, TAU); }
      else if (m.style === "tick") { const A = P(a, rad - 0.36 * u), B = P(a, rad + 0.36 * u); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); }
      else if (m.style === "lozenge") { const w = Math.min(da * 0.36, 0.36 * u / rad), p0 = P(a, rad - 0.36 * u), p1 = P(a + w, rad), p2 = P(a, rad + 0.36 * u), p3 = P(a - w, rad); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]); ctx.closePath(); }
      else { const A = P(a - 0.42 * da, rad - 0.34 * u), C = P(a - 0.05 * da, rad + 0.1 * u), B = P(a + 0.42 * da, rad + 0.34 * u); ctx.moveTo(A[0], A[1]); ctx.quadraticCurveTo(C[0], C[1], B[0], B[1]); }
    }
    if (m.style === "bead") ctx.fill(); else ctx.stroke();
  }
  for (let i = 0; i < m.names; i++) { ctx.beginPath(); ctx.lineWidth = lw * 0.7; ctx.arc(x, y, (m.core + 0.42 * (i + 0.6)) * U, 0, TAU); ctx.stroke(); }
}

let grainTile = null;
function grain() {
  if (grainTile) return grainTile;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d"), im = x.createImageData(128, 128), r = rng(7);
  for (let i = 0; i < im.data.length; i += 4) { const v = r() < 0.5 ? 0 : 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = Math.floor(r() * 26); }
  x.putImageData(im, 0, 0);
  return (grainTile = c);
}

// ctx is in cover units: the cover is 1000 x 1500. U is the size of one ring pitch; k is pixels per unit.
function paintCover(ctx, cv, book, ed, U, k) {
  const [cloth, foil] = book.cloth;
  ctx.fillStyle = cloth; ctx.fillRect(0, 0, 1000, 1500);
  let g = ctx.createRadialGradient(340, 560, 0, 340, 560, 1250);
  g.addColorStop(0, "rgba(255,255,255,.16)"); g.addColorStop(0.5, "rgba(255,255,255,.02)"); g.addColorStop(1, "rgba(0,0,0,.32)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1000, 1500);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = ctx.createPattern(grain(), "repeat"); ctx.fillRect(0, 0, cv.width, cv.height); ctx.restore();
  ctx.fillStyle = "rgba(0,0,0,.2)"; ctx.fillRect(44, 0, 14, 1500); ctx.fillStyle = "rgba(255,255,255,.07)"; ctx.fillRect(58, 0, 3, 1500);
  ctx.strokeStyle = "rgba(0,0,0,.26)"; ctx.lineWidth = 3; ctx.strokeRect(96, 60, 848, 1380); ctx.lineWidth = 1.2; ctx.strokeRect(108, 72, 824, 1356);
  const grad = (a, b, c) => { const q = ctx.createRadialGradient(340, 600, 0, 340, 600, 900); q.addColorStop(0, a); q.addColorStop(0.3, b); q.addColorStop(1, c); return q; };
  const bright = grad("#fff7d6", foil, shade(foil, 0.66)), dull = grad(shade(foil, 0.7), shade(foil, 0.5), shade(foil, 0.38));
  const lw = Math.max(0.17 * U, 1.1 / k), o = 0.9 / k;
  for (const m of ed.marks) {
    const x = CX + m.x * U, y = CY + m.y * U;
    ctx.globalAlpha = 1; ctx.fillStyle = ctx.strokeStyle = "rgba(0,0,0,.34)"; paintMark(ctx, m, x - o, y - o, U, lw);
    const tone = m.lustre > 0.5 ? bright : dull;
    ctx.globalAlpha = m.lustre > 0.5 ? 1 : m.lustre > 0.02 ? 1 : 0.86;
    ctx.fillStyle = ctx.strokeStyle = m.lustre > 0.02 && m.lustre <= 0.5 ? grad(foil, shade(foil, 0.78), shade(foil, 0.55)) : tone;
    paintMark(ctx, m, x, y, U, lw);
  }
  ctx.globalAlpha = 1; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = dull; ctx.font = `500 ${1.35 * U}px Fraunces, Georgia, serif`;
  for (const n of ed.nums) ctx.fillText(n.text, CX + n.x * U, CY + n.y * U);
  for (const s of ed.seams) {
    ctx.strokeStyle = "rgba(0,0,0,.3)"; ctx.lineWidth = Math.max(0.12 * U, 1 / k);
    for (const off of [-1.4, 1.4]) { ctx.beginPath(); ctx.arc(CX, CY, (s.d + off) * U, s.a0 - 0.02, s.a1 + 0.02); ctx.stroke(); }
    const label = `CHAPTERS ${s.from}–${s.to} NOT WRITTEN YET`, flip = Math.sin((s.a0 + s.a1) / 2) > 0;
    ctx.fillStyle = grad(foil, shade(foil, 0.8), shade(foil, 0.6)); ctx.font = `500 ${1.7 * U}px Fraunces, Georgia, serif`;
    for (let i = 0; i < label.length; i++) {
      const f = (i + 0.5) / label.length, a = flip ? s.a1 - (s.a1 - s.a0) * f : s.a0 + (s.a1 - s.a0) * f;
      ctx.save(); ctx.translate(CX + Math.cos(a) * s.d * U, CY + Math.sin(a) * s.d * U); ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); ctx.fillText(label[i], 0, 0); ctx.restore();
    }
  }
  ctx.fillStyle = ctx.strokeStyle = bright;
  if (ed.tip && ed.pos != null) {
    const x = CX + ed.tip.x * U, y = CY + ed.tip.y * U;
    ctx.font = `600 ${2.3 * U}px Fraunces, Georgia, serif`; ctx.fillText(String(ed.pos), x, y + 0.1 * U);
    ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(x, y, 2.3 * U, 0, TAU); ctx.stroke();
  }
  // lettering: the title, and the statement no stock cover carries
  const words = String(book.title).split(/\s+/), lines = [""];
  ctx.font = "400 100px Fraunces, Georgia, serif";
  for (const w of words) { const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w; if (ctx.measureText(t).width > 760 && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t; }
  lines.forEach((t, i) => ctx.fillText(t, 500, 205 + i * 108 - (lines.length - 2) * 30));
  ctx.font = "italic 400 40px Fraunces, Georgia, serif";
  ctx.fillText(ed.pos == null ? "not yet begun" : `the edition of chapter ${ed.pos}`, 500, 1338);
  ctx.fillStyle = grad(foil, shade(foil, 0.8), shade(foil, 0.6)); ctx.font = "500 23px Fraunces, Georgia, serif";
  if (book.author) ctx.fillText(String(book.author).toUpperCase().split("").join(" "), 500, 1396);
}

let U = 8;
function drawCover(cv, book, ed, cssW, cssH = cssW * 1.5, view = [0, 0, 1000]) {
  cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr); cv.style.width = `${cssW}px`; cv.style.height = `${cssH}px`;
  const ctx = cv.getContext("2d"), k = cv.width / view[2];
  ctx.setTransform(k, 0, 0, k, -view[0] * k, -view[1] * k);
  paintCover(ctx, cv, book, ed, U, k);
  return k / dpr; // css pixels per cover unit
}
function inkMark(cv, m, size, col) {
  cv.width = cv.height = size * dpr; cv.style.width = cv.style.height = `${size}px`;
  const ctx = cv.getContext("2d"), s = (size * dpr) / (2 * (m.r + 0.4));
  ctx.fillStyle = ctx.strokeStyle = col; paintMark(ctx, m, size * dpr / 2, size * dpr / 2, s, Math.max(1.1 * dpr, 0.17 * s));
}

async function main() {
  await Promise.all(["400 100px Fraunces", "italic 400 40px Fraunces", "500 23px Fraunces", "600 20px Fraunces"].map((f) => document.fonts.load(f))).catch(() => {});
  const index = await wiki.index();
  const books = [];
  for (const s of index.series) {
    const m = await wiki.manifestOf(s.id);
    books.push({ id: s.id, title: m.title ?? s.title, author: m.author, last: m.last_chapter, pos: position.get(s.id), cloth: CLOTHS[hash32(s.id) % CLOTHS.length] });
  }
  const book = books.find((b) => b.pos != null) ?? books[0];
  const views = new Map();
  const viewAt = async (b, n) => { const key = `${b.id}@${n}`; if (!views.has(key)) views.set(key, await wiki.viewOf(b.id, n)); return views.get(key); };
  const edAt = async (b, n) => (n == null ? EMPTY : build(await viewAt(b, n)));
  const ed = await edAt(book, book.pos);
  U = 410 / Math.max(ed.R, 20); // one scale for every cover in the library, fitted to this reader's chapter
  const root = document.documentElement.style;
  root.setProperty("--cloth", book.cloth[0]); root.setProperty("--gold", book.cloth[1]);
  const W = innerWidth, H = innerHeight;
  const count = (e) => `${e.marks.length} marks, ${e.lines} lines`;
  const wm = `<p class="wm">Chapterwise <span>your library, ${books.length} books</span></p>`;

  if (frame === 1) {
    const states = [1, 12, 45, 90, 260, book.pos].filter((n, i, a) => book.pos != null && n <= book.pos && a.indexOf(n) === i);
    const others = books.filter((b) => b !== book);
    stage.innerHTML = `<div class="f1">${wm}<div class="book"><canvas id="big"></canvas></div><div class="col">
      <div class="others">${others.map((b) => `<div class="book"><canvas data-b="${esc(b.id)}"></canvas></div><br>${esc(b.title)}<br>chapter ${b.pos ?? 0} of ${b.last}`).join("")}</div>
      <h1>Your<br>edition</h1>
      <p class="lede"><i>${esc(book.title)}</i>, as bound for a reader who has finished chapter ${book.pos} of ${book.last}. Nobody designed this cover: it is drawn from what you have read.</p>
      <ul class="notes"><li><b>${ed.marks.length} marks.</b> One for each person, place and thing you have met, wound outward from chapter 1 at the centre in the order they entered the book.</li>
      <li><b>${ed.lines} lines.</b> One for each fact you know. Learn something and its mark gains a line.</li>
      <li><b>Bright is recent.</b> What the last chapters mentioned shines; the rest has dulled.</li>
      ${ed.seams.map((s) => `<li><b>The plain stretch</b> is chapters ${s.from}–${s.to}: the wiki has not written them yet.</li>`).join("")}
      <li><b>It stops at ${book.pos}.</b> Read on tonight and the cover is struck again.</li></ul>
      <div class="states">${states.map((n) => `<figure><div class="book"><canvas data-n="${n}"></canvas></div><figcaption>${n}</figcaption></figure>`).join("")}</div>
      <p class="cap">The same cover at chapters you have passed.</p></div></div>`;
    drawCover(document.querySelector("#big"), book, ed, phone ? 250 : 520);
    for (const c of document.querySelectorAll("canvas[data-n]")) drawCover(c, book, await edAt(book, Number(c.dataset.n)), phone ? 44 : 70);
    for (const c of document.querySelectorAll("canvas[data-b]")) { const b = books.find((x) => x.id === c.dataset.b); drawCover(c, b, await edAt(b, b.pos), phone ? 64 : 96); }
  } else if (frame === 2) {
    const ns = [12, 90, book.pos].filter((n) => n <= book.pos);
    stage.innerHTML = `<div class="f2"><h1>One book. Its cover at chapter ${ns.join(", ").replace(/, (\d+)$/, " and $1")}.</h1><div class="row3">${ns.map((n) =>
      `<figure><div class="book"><canvas data-n="${n}"></canvas></div><figcaption><b class="num">${n}</b><span data-c="${n}"></span></figcaption></figure>`).join("")}</div></div>`;
    for (const c of document.querySelectorAll("canvas[data-n]")) {
      const e = await edAt(book, Number(c.dataset.n));
      drawCover(c, book, e, phone ? 160 : 396);
      document.querySelector(`[data-c="${c.dataset.n}"]`).textContent = count(e);
    }
  } else if (frame === 3) {
    const vw = phone ? 200 : 440, view = [CX - (phone ? 30 : 95), CY - (phone ? 190 : 150), vw];
    stage.innerHTML = `<div class="f3"><canvas id="macro"></canvas><div id="tags"></div><div class="legend"><h2>How a mark is made</h2>
      <div class="kinds">${KIND.map(([t, l]) => `<div><canvas data-k="${t}"></canvas>${l}</div>`).join("")}</div>
      <p><b>Form</b> is the kind of thing; its turn and symmetry come from its id.</p><p><b>One line for each fact you know.</b> Rings fill from the inside out.</p>
      <p><b>An outer ring</b> for each other name it has gone by. <b>Bright</b> means the book mentioned it lately.</p></div></div>`;
    const s = drawCover(document.querySelector("#macro"), book, ed, W, H, view);
    const inView = ed.marks.map((m) => ({ m, x: (CX + m.x * U - view[0]) * s, y: (CY + m.y * U - view[1]) * s }))
      .filter((p) => p.x > 30 && p.x < W - 230 && p.y > 30 && p.y < H - (phone ? 300 : 40) && !(p.x < 480 && p.y > H - 300 && !phone)).sort((a, b) => b.m.k - a.m.k);
    const chosen = [];
    for (const p of inView) { if (chosen.length < (phone ? 5 : 9) && chosen.every((q) => Math.abs(q.y - p.y) > 44 || Math.abs(q.x - p.x) > 300)) chosen.push(p); }
    document.querySelector("#tags").innerHTML = chosen.map((p) => `<div class="tag" style="left:${Math.round(p.x + Math.min(p.m.r * U * s * 0.6, 60))}px;top:${Math.round(p.y - 12)}px">${esc(p.m.name)}: ${p.m.k} ${p.m.k === 1 ? "line" : "lines"}, met in chapter ${p.m.intro}</div>`).join("");
    for (const c of document.querySelectorAll("canvas[data-k]")) {
      const [style, lo] = FORM[c.dataset.k];
      inkMark(c, { style, n: lo + 2, k: (lo + 2) * 3 - 2, u: 1, Q: 2, rot: -Math.PI / 2, twist: 0.2, names: 0, core: 2.55, r: 2.55 }, phone ? 44 : 56, book.cloth[1]);
    }
  } else {
    const view = await viewAt(book, book.pos);
    const bw = phone ? 300 : 500, bh = bw * 1.5, ang = phone ? 76 : 64;
    const last = view.chapters[view.chapters.length - 1];
    const sum = last ? renderRefs(last.summary, view, (e, label) => `<b>${esc(label)}</b>`, esc) : "";
    const recent = ed.marks.slice().sort((a, b) => b.lastSeen - a.lastSeen || b.k - a.k).slice(0, phone ? 4 : 6);
    stage.innerHTML = `<div class="f4"><div class="scene" style="left:${(W - bw) / 2 + (phone ? 0 : 40)}px;top:${phone ? 150 : 50}px"><div class="open" style="width:${bw}px;height:${bh}px">
      <div class="leaf"><div class="in" style="width:${phone ? 176 : 262}px"><p class="k">${esc(book.title)}</p><h2>The story so far</h2>
      <p class="thru">through chapter ${book.pos}${last ? `, “${esc(last.title)}”` : ""}</p><p class="sum">${sum}</p>
      <ul>${recent.map((m, i) => `<li><canvas data-i="${i}"></canvas><span>${esc(m.name)}, ${m.k} lines</span></li>`).join("")}</ul></div></div>
      <canvas id="board" style="transform:rotateY(-${ang}deg)"></canvas></div></div><p class="cap4">Open the cover to enter the book.</p></div>`;
    drawCover(document.querySelector("#board"), book, ed, bw);
    document.querySelectorAll("canvas[data-i]").forEach((c, i) => inkMark(c, recent[i], phone ? 30 : 36, "#12363d"));
  }
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
}

main().catch((err) => { stage.textContent = `Could not draw the edition: ${err.message}`; console.error(err); document.documentElement.dataset.cwReady = "1"; });
