// Face Down (sketch). The book as a deck of cards, one per chapter. What the reader has read lies face up on
// a lamplit table, dealt into piles of ten; the rest of the book is one face-down block of identical backs,
// banded with the one number known about it. Every printed word comes from the reader's view through
// site/core/wiki.js (or is interface copy); the block is drawn from one number, the book's last chapter.
import * as THREE from "three";
import { Wiki, position } from "../../core/wiki.js";
import { seriesFromUrl } from "../../core/routes.js";
import { renderRefs, refIds, rangeText } from "../../core/gate.js";

const Q = new URLSearchParams(location.search);
const FRAME = [1, 2, 3, 4].includes(Number(Q.get("frame"))) ? Number(Q.get("frame")) : 0;
const SID = seriesFromUrl(location.search, "lotm");
const wiki = new Wiki("../../data");
const root = document.documentElement;
const ui = document.getElementById("ui");
const said = document.getElementById("said");
const glCanvas = document.getElementById("table");
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => n.toLocaleString("en-US");
const PHONE = innerWidth < 700;
const DPR = Math.min(2, window.devicePixelRatio || 1, 4096 / Math.max(innerWidth, innerHeight));

const CW = 7, CH = 12;  // a card in cm, tarot proportions
const T = 0.009;        // thickness per card in every pile and in the block: one value, so heights compare
const TL = 0.035;       // a loose card (fan, turned), a little thicker so its edge catches the lamp
const STOCK = "#ece3cf", WHITE = "#f5f4ef", INK = "#2b2219", BACK = "#3f4f63", KRAFT = "#d9c7a0";
let VIEW = null;

// ---------- small helpers ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const plain = (text) => renderRefs(String(text ?? ""), VIEW, (e, label) => label, (s) => s);
const span = (a, b) => (a === b ? `${a}` : `${a}–${b}`);
function runs(nums) {
  const out = [];
  for (const n of [...nums].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]);
  }
  return out;
}
function cv(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}
function wrap(x, text, maxW) {
  const out = [];
  let line = "";
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    const t = line ? `${line} ${w}` : w;
    if (line && x.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
function clampLines(x, lines, max, maxW) {
  if (lines.length <= max) return lines;
  const out = lines.slice(0, Math.max(1, max));
  let last = out[out.length - 1];
  while (last.length && x.measureText(`${last}…`).width > maxW) last = last.replace(/\s*\S+$/, "");
  out[out.length - 1] = `${last}…`;
  return out;
}
function fit(x, text, font, size, maxW) {
  let s = size;
  x.font = font(s);
  while (s > 8 && x.measureText(text).width > maxW) { s -= 2; x.font = font(s); }
  return s;
}
async function fontsReady() {
  const specs = ['700 40px "Playfair Display"', '900 40px "Playfair Display"', 'italic 700 40px "Playfair Display"',
    '400 20px "Old Standard TT"', 'italic 400 20px "Old Standard TT"', '700 20px "Old Standard TT"'];
  await Promise.all(specs.map((s) => document.fonts.load(s).catch(() => null)));
}

// ---------- the deck, from the view ----------
// Piles are the wiki's own ten-chapter stretches (its synopsis pieces); a longer piece bands the tens inside it;
// chapters the wiki has not written are a pile of white faces; the newest stretch is still fanned out.
function deckModel(view, m, pos) {
  const tens = new Map(), longs = new Map();
  for (const c of view.chapters) for (const p of c.synopses ?? []) {
    if (p.to > pos) continue;
    (p.to - p.from <= 9 ? tens : longs).set(`${p.from}-${p.to}`, [p.from, p.to]);
  }
  const tenList = [...tens.values()].sort((a, b) => a[0] - b[0]);
  let fan;
  const last = tenList[tenList.length - 1];
  if (last && last[1] === pos) { tenList.pop(); fan = range(last[0], last[1]); } else fan = range(last ? last[1] + 1 : m.first_chapter, pos);
  fan = fan.filter((n) => view.byChapter.has(n));
  const longList = [...longs.values()].sort((a, b) => a[0] - b[0]);
  const inLong = (t) => longList.find(([a, b]) => a <= t[0] && t[1] <= b);
  const groups = [];
  for (const L of longList) groups.push({ kind: "bundle", from: L[0], to: L[1], tens: tenList.filter((t) => inLong(t) === L) });
  for (const t of tenList) if (!inLong(t)) groups.push({ kind: "ten", from: t[0], to: t[1] });
  for (const [a, b] of runs(view.missing)) groups.push({ kind: "blank", from: a, to: b });
  groups.sort((g, h) => g.from - h.from);
  return { groups, fan, unturned: m.last_chapter - pos, total: m.last_chapter, pos };
}
function range(a, b) { const out = []; for (let n = a; n <= b; n++) out.push(n); return out; }
function chaptersOf(g) {
  if (g.kind === "bundle") return g.tens.flatMap(([a, b]) => range(a, b));
  return range(g.from, g.to);
}

// The names a chapter's card prints: who its summary and facts touch, people first.
function namesOf(ch) {
  const ids = [];
  const add = (id) => { if (!ids.includes(id) && VIEW.entities.has(id)) ids.push(id); };
  refIds(ch.summary).forEach(add);
  for (const f of ch.facts) { add(f.about); refIds(f.text).forEach(add); }
  const es = ids.map((id) => VIEW.entities.get(id));
  const people = es.filter((e) => e.type === "character");
  return (people.length >= 3 ? people : [...people, ...es.filter((e) => e.type !== "character")]).slice(0, 6);
}
// The name on the top card a reader is likeliest to have lost: met long ago, seen rarely since.
function likeliestForgotten(ch, pos) {
  const people = namesOf(ch).filter((e) => e.intro < ch.chapter);
  people.sort((a, b) => (pos - b.intro) / b.appearances.size - (pos - a.intro) / a.appearances.size);
  return people[0] ?? null;
}

// ---------- printed faces (canvas) ----------
function paper(x, w, h, base, seed, amt = 0.05) {
  x.fillStyle = base;
  x.fillRect(0, 0, w, h);
  const r = rng(seed);
  const n = Math.round((w * h) / 110);
  for (let i = 0; i < n; i++) {
    const s = r();
    x.fillStyle = s < 0.55 ? `rgba(90,66,36,${amt * r()})` : `rgba(255,255,255,${amt * 1.5 * r()})`;
    x.fillRect(r() * w, r() * h, 1 + r() * 1.6, 1 + r() * 1.6);
  }
}
function roundClip(x, w, h, k) {
  const r = 26 * k;
  x.beginPath();
  x.roundRect(0, 0, w, h, r);
  x.clip();
}
function rules(x, w, h, k, color) {
  x.strokeStyle = color;
  x.lineWidth = 2.4 * k;
  x.beginPath(); x.roundRect(20 * k, 20 * k, w - 40 * k, h - 40 * k, 10 * k); x.stroke();
  x.lineWidth = 1 * k;
  x.beginPath(); x.roundRect(28 * k, 28 * k, w - 56 * k, h - 56 * k, 6 * k); x.stroke();
}
function corners(x, w, k, label, color, size = 42) {
  x.fillStyle = color;
  x.textBaseline = "alphabetic";
  x.font = `700 ${size * k}px "Playfair Display"`;
  x.textAlign = "left"; x.fillText(label, 44 * k, (44 + size) * k);
  x.textAlign = "right"; x.fillText(label, w - 44 * k, (44 + size) * k);
}

// A chapter's face: its number, its title, the start of its summary, the names it touches.
function chapterFace(ch, { k = 1, print = 1, mark = null } = {}) {
  const w = 560 * k, h = 960 * k, c = cv(w, h), x = c.getContext("2d");
  roundClip(x, w, h, k);
  paper(x, w, h, STOCK, ch.chapter * 13 + 7);
  rules(x, w, h, k, "rgba(70,50,32,0.8)");
  corners(x, w, k, String(ch.chapter), INK);
  x.fillStyle = INK;
  x.textAlign = "center";
  x.font = `900 ${128 * k}px "Playfair Display"`;
  x.fillText(String(ch.chapter), w / 2, 228 * k);
  x.font = `italic 400 ${40 * k}px "Old Standard TT"`;
  const tl = clampLines(x, wrap(x, ch.title, w - 110 * k), 2, w - 110 * k);
  tl.forEach((l, i) => x.fillText(l, w / 2, (290 + i * 46) * k));
  let y = (290 + (tl.length - 1) * 46 + 28) * k;
  x.fillRect(w / 2 - 36 * k, y, 72 * k, 1.8 * k);
  y += 30 * k;
  // names at the foot, each underlined: they are what a thumb touches
  const names = namesOf(ch);
  const isNew = new Set(ch.entities.map((e) => e.id));
  const NS = 29, GAP = 30;
  x.font = `700 ${NS * k}px "Old Standard TT"`;
  const lines = [];
  let cur = [], curW = 0;
  const maxN = w - 100 * k;
  for (const e of names) {
    const tw = x.measureText(e.name).width + (isNew.has(e.id) ? 52 * k : 0);
    if (cur.length && curW + GAP * k + tw > maxN) { lines.push(cur); cur = []; curW = 0; }
    cur.push({ e, tw });
    curW += (cur.length > 1 ? GAP * k : 0) + tw;
  }
  if (cur.length) lines.push(cur);
  const footTop = h - (64 + lines.length * 44) * k;
  // the start of the summary, in type big enough to read at a glance
  x.textAlign = "left";
  x.font = `400 ${31 * k}px "Old Standard TT"`;
  const maxW = w - 100 * k;
  const room = Math.max(1, Math.floor((footTop - 22 * k - y) / (41 * k)));
  clampLines(x, wrap(x, plain(ch.summary), maxW), room, maxW)
    .forEach((l, i) => x.fillText(l, 50 * k, y + 30 * k + i * 41 * k));
  x.fillStyle = "rgba(70,50,32,0.55)";
  x.fillRect(50 * k, footTop - 4 * k, w - 100 * k, 1 * k);
  lines.forEach((ln, li) => {
    let px = 50 * k;
    const py = footTop + (38 + li * 44) * k;
    for (const { e, tw } of ln) {
      x.fillStyle = INK;
      x.font = `700 ${NS * k}px "Old Standard TT"`;
      x.fillText(e.name, px, py);
      const nw = x.measureText(e.name).width;
      x.fillRect(px, py + 6 * k, nw, 1.6 * k);
      if (isNew.has(e.id)) {
        x.font = `italic 400 ${22 * k}px "Old Standard TT"`;
        x.fillStyle = "#8a2a1e";
        x.fillText("new", px + nw + 8 * k, py - 11 * k);
      }
      if (mark && e.id === mark) {
        x.strokeStyle = "rgba(155,47,34,0.9)";
        x.lineWidth = 3.6 * k;
        x.beginPath();
        x.ellipse(px + nw / 2, py - 9 * k, nw / 2 + 15 * k, 26 * k, -0.03, 0, Math.PI * 2);
        x.stroke();
      }
      px += tw + GAP * k;
    }
  });
  if (print < 1) unprint(x, w, h, k, print, ch.chapter);
  return c;
}
// Mid-turn: the face is still blank stock below a ragged line; the ink is arriving along it.
function unprint(x, w, h, k, print, seed) {
  const r = rng(seed * 31 + 5);
  const y0 = h * print;
  const edge = [];
  for (let i = 0; i <= 48; i++) edge.push([(i / 48) * w, y0 + (r() - 0.5) * 16 * k + Math.sin(i * 0.55) * 7 * k]);
  const g = x.createLinearGradient(0, y0 - 90 * k, 0, y0);
  g.addColorStop(0, "rgba(236,227,207,0)");
  g.addColorStop(1, "rgba(236,227,207,0.85)");
  x.fillStyle = g;
  x.fillRect(0, y0 - 90 * k, w, 90 * k);
  x.save();
  x.beginPath();
  x.moveTo(0, h);
  for (const [px, py] of edge) x.lineTo(px, py);
  x.lineTo(w, h);
  x.closePath();
  x.clip();
  paper(x, w, h, STOCK, seed + 99);
  x.restore();
  for (let i = 0; i < 420; i++) {
    const px = r() * w;
    const ey = edge[Math.min(48, Math.round((px / w) * 48))][1];
    x.fillStyle = `rgba(43,34,25,${0.12 + r() * 0.5})`;
    x.fillRect(px, ey - 10 * k + r() * 16 * k, (1 + r() * 2.4) * k, (1 + r() * 1.8) * k);
  }
}
// The card on top of a squared pile: its stretch, and the titles of the ten chapters under it.
function contentsFace(g, { k = 1 } = {}) {
  const w = 560 * k, h = 960 * k, c = cv(w, h), x = c.getContext("2d");
  roundClip(x, w, h, k);
  paper(x, w, h, STOCK, g.from * 7 + 3);
  rules(x, w, h, k, "rgba(70,50,32,0.8)");
  x.fillStyle = INK;
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  const label = span(g.from, g.to);
  fit(x, label, (s) => `900 ${s}px "Playfair Display"`, 124 * k, w - 100 * k);
  x.fillText(label, w / 2, 200 * k);
  x.fillRect(w / 2 - 36 * k, 236 * k, 72 * k, 1.8 * k);
  let y = 300 * k;
  if (g.kind === "bundle") {
    x.font = `italic 400 ${27 * k}px "Old Standard TT"`;
    x.fillText("told as one stretch", w / 2, 280 * k);
    y = 360 * k;
    for (const [a, b] of g.tens) {
      const first = VIEW.byChapter.get(a);
      x.textAlign = "right";
      x.font = `700 ${30 * k}px "Playfair Display"`;
      x.fillText(span(a, b), 190 * k, y);
      x.textAlign = "left";
      x.font = `italic 400 ${25 * k}px "Old Standard TT"`;
      x.fillText(clampLines(x, [first ? first.title : ""], 1, w - 270 * k)[0], 210 * k, y);
      y += 92 * k;
    }
  } else {
    for (const n of range(g.from, g.to)) {
      const ch = VIEW.byChapter.get(n);
      if (!ch) continue;
      x.textAlign = "right";
      x.font = `700 ${25 * k}px "Playfair Display"`;
      x.fillText(String(n), 128 * k, y);
      x.textAlign = "left";
      x.font = `400 ${25 * k}px "Old Standard TT"`;
      x.fillText(clampLines(x, wrap(x, ch.title, w - 200 * k), 1, w - 200 * k)[0], 146 * k, y);
      y += 56 * k;
    }
  }
  return c;
}
// A chapter the reader has read and the wiki has not written: its number and nothing else.
function blankFace(n, { k = 1 } = {}) {
  const w = 560 * k, h = 960 * k, c = cv(w, h), x = c.getContext("2d");
  roundClip(x, w, h, k);
  paper(x, w, h, WHITE, (n ?? 1) * 5 + 11, 0.03);
  rules(x, w, h, k, "rgba(96,102,110,0.5)");
  if (n != null) corners(x, w, k, String(n), "#5d636b", 46);
  x.fillStyle = "#7b8088";
  x.textAlign = "center";
  x.font = `italic 400 ${33 * k}px "Old Standard TT"`;
  x.fillText("not written yet", w / 2, h * 0.52);
  return c;
}
// Every back is this back. No symbol: a lattice and a rule.
function backFace({ k = 1 } = {}) {
  const w = 560 * k, h = 960 * k, c = cv(w, h), x = c.getContext("2d");
  roundClip(x, w, h, k);
  paper(x, w, h, BACK, 4242, 0.06);
  x.save();
  x.beginPath();
  x.roundRect(34 * k, 34 * k, w - 68 * k, h - 68 * k, 8 * k);
  x.clip();
  x.strokeStyle = "rgba(176,192,206,0.26)";
  x.lineWidth = 1.6 * k;
  const s = 26 * k;
  for (let d = -h; d < w + h; d += s) {
    x.beginPath(); x.moveTo(d, 0); x.lineTo(d + h, h); x.stroke();
    x.beginPath(); x.moveTo(d, h); x.lineTo(d + h, 0); x.stroke();
  }
  x.restore();
  x.strokeStyle = "rgba(226,216,196,0.62)";
  x.lineWidth = 2.6 * k;
  x.beginPath(); x.roundRect(20 * k, 20 * k, w - 40 * k, h - 40 * k, 10 * k); x.stroke();
  x.lineWidth = 1.1 * k;
  x.beginPath(); x.roundRect(34 * k, 34 * k, w - 68 * k, h - 68 * k, 8 * k); x.stroke();
  return c;
}
// The free edge catches the most light. It falls off quickly between the cards.
function riffleStock(wid, depth) {
  const w = wid * 80, h = depth * 80, c = cv(w, h), x = c.getContext("2d");
  paper(x, w, h, STOCK, 777, 0.04);
  const shade = x.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, "rgba(64,38,16,0)");
  shade.addColorStop(0.1, "rgba(64,38,16,0.5)");
  shade.addColorStop(1, "rgba(64,38,16,0.65)");
  x.fillStyle = shade;
  x.fillRect(0, 0, w, h);
  return c;
}
function titleFace(m, { k = 1 } = {}) {
  const w = 560 * k, h = 960 * k, c = cv(w, h), x = c.getContext("2d");
  roundClip(x, w, h, k);
  paper(x, w, h, STOCK, 99, 0.05);
  rules(x, w, h, k, "rgba(70,50,32,0.8)");
  x.fillStyle = INK;
  x.textAlign = "center";
  x.font = `italic 700 ${64 * k}px "Playfair Display"`;
  const tl = wrap(x, m.title, w - 120 * k);
  const top = 380 * k - (tl.length - 1) * 36 * k;
  tl.forEach((l, i) => x.fillText(l, w / 2, top + i * 74 * k));
  let y = top + tl.length * 74 * k + 10 * k;
  x.fillRect(w / 2 - 36 * k, y - 22 * k, 72 * k, 1.8 * k);
  x.font = `400 ${27 * k}px "Old Standard TT"`;
  wrap(x, m.author ?? "", w - 120 * k).forEach((l, i) => x.fillText(l, w / 2, y + 30 * k + i * 34 * k));
  x.font = `italic 400 ${25 * k}px "Old Standard TT"`;
  x.fillText(`${fmt(m.last_chapter)} chapters,`, w / 2, h - 170 * k);
  x.fillText("one card each", w / 2, h - 136 * k);
  return c;
}
// A paper band. lines: [{t, size, font, strike}]
function bandFace(lines, wcm, hcm, seed = 1) {
  const ppc = 90;
  const w = wcm * ppc, h = hcm * ppc, c = cv(w, h), x = c.getContext("2d");
  paper(x, w, h, KRAFT, seed, 0.07);
  const r = rng(seed + 3);
  x.strokeStyle = "rgba(120,92,52,0.12)";
  for (let i = 0; i < 60; i++) { x.beginPath(); const y = r() * h; x.moveTo(0, y); x.lineTo(w, y + (r() - 0.5) * 8); x.stroke(); }
  x.fillStyle = "rgba(60,40,20,0.35)";
  x.fillRect(0, 6, w, 2); x.fillRect(0, h - 8, w, 2);
  const total = lines.reduce((s, l) => s + l.size * ppc * 1.12, 0);
  let y = (h - total) / 2;
  x.textAlign = "center";
  x.textBaseline = "alphabetic";
  for (const l of lines) {
    const px = l.size * ppc;
    y += px * 1.02;
    const font = l.font ?? "700 SIZEpx \"Old Standard TT\"";
    x.font = font.replace("SIZE", px);
    x.fillStyle = l.color ?? INK;
    const tx = l.dx ? w / 2 + l.dx * ppc : w / 2;
    x.fillText(l.t, tx, y);
    if (l.strike) {
      const tw = x.measureText(l.t).width;
      x.fillStyle = "#8a2a1e";
      x.fillRect(tx - tw / 2 - 4, y - px * 0.32, tw + 8, Math.max(2, px * 0.07));
    }
    y += px * 0.1;
  }
  return c;
}
function baizeCanvas() {
  const s = 512, c = cv(s, s), x = c.getContext("2d");
  x.fillStyle = "#233a30";
  x.fillRect(0, 0, s, s);
  const r = rng(17);
  for (let i = 0; i < 26000; i++) {
    const v = r();
    x.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.16 * r()})` : `rgba(130,165,140,${0.08 * r()})`;
    const a = r() * Math.PI;
    const len = 1 + r() * 4;
    x.fillRect(r() * s, r() * s, Math.max(1, Math.cos(a) * len), Math.max(1, Math.sin(a) * len));
  }
  return c;
}
function edgeCanvas(white = false) {
  const c = cv(8, 512), x = c.getContext("2d");
  const r = rng(white ? 8 : 9);
  for (let y = 0; y < 512; y++) {
    const v = r();
    const base = white ? [246, 245, 240] : [244, 238, 224];
    const d = v < 0.22 ? -34 : v < 0.5 ? -12 : 0;
    x.fillStyle = `rgb(${base[0] + d},${base[1] + d},${base[2] + d})`;
    x.fillRect(0, y, 8, 1);
  }
  return c;
}

// ---------- the table (three.js) ----------
let renderer = null, scene = null, camera = null, shaderFailed = false;
const texCache = new Map();
function tex(c, key) {
  if (key && texCache.has(key)) return texCache.get(key);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (key) texCache.set(key, t);
  return t;
}
const matCache = new Map();
function std(key, opts) {
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...opts }));
  return matCache.get(key);
}
const GEO = {};
function geos() {
  GEO.face = new THREE.PlaneGeometry(CW, CH); GEO.face.rotateX(-Math.PI / 2);
  GEO.back = new THREE.PlaneGeometry(CW, CH); GEO.back.rotateX(Math.PI / 2);
  GEO.box = new THREE.BoxGeometry(1, 1, 1);
  GEO.upright = new THREE.PlaneGeometry(CW, CH);
}
function faceMat(canvas, key, extra = {}) {
  return new THREE.MeshStandardMaterial({ map: tex(canvas, key), roughness: 0.72, metalness: 0, alphaTest: 0.5, ...extra });
}
function backMat() {
  return std("back", { map: tex(backFace({ k: 0.6 }), "back"), roughness: 0.6, alphaTest: 0.5 });
}
function edgeMat(white) {
  const key = white ? "edgeW" : "edge";
  if (!matCache.has(key)) {
    const t = tex(edgeCanvas(white), key);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    matCache.set(key, new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
  }
  return matCache.get(key);
}
function mesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

// One loose card lying face up (or face down with faceUp false).
function looseCard(faceCanvas, key, { faceUp = true, extra } = {}) {
  const g = new THREE.Group();
  const body = mesh(GEO.box, std("stockBody", { color: STOCK, roughness: 0.85 }));
  body.scale.set(CW - 0.24, TL, CH - 0.24);
  body.position.y = TL / 2;
  g.add(body);
  const top = mesh(GEO.face, faceUp ? faceMat(faceCanvas, key, extra) : backMat(), { cast: false });
  top.position.y = TL + 0.002;
  g.add(top);
  return g;
}

// A squared pile of n cards with a little hand-squared jitter, and its top card's face.
function pileMesh(n, topCanvas, key, seed, { white = false, layers = null } = {}) {
  const g = new THREE.Group();
  const r = rng(seed);
  const inst = new THREE.InstancedMesh(GEO.box, std(white ? "whiteBody" : "stockBody2", { color: white ? WHITE : STOCK, roughness: 0.85 }), n);
  inst.castShadow = true;
  inst.receiveShadow = true;
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  let lastRot = 0;
  const jit = [];
  for (let i = 0; i < n; i++) {
    const layer = layers ? layers(i) : 0;
    const rot = layer + (r() - 0.5) * 0.035;
    const jx = (r() - 0.5) * 0.32, jz = (r() - 0.5) * 0.32;
    jit.push({ x: jx, z: jz, rot, y: i * T });
    e.set(0, rot, 0);
    q.setFromEuler(e);
    mtx.compose(new THREE.Vector3(jx, i * T + T / 2, jz), q, new THREE.Vector3(CW, T, CH));
    inst.setMatrixAt(i, mtx);
    lastRot = rot;
  }
  g.add(inst);
  const top = mesh(GEO.face, faceMat(topCanvas, key), { cast: false });
  top.position.set(jit[n - 1].x, n * T + 0.003, jit[n - 1].z);
  top.rotation.y = lastRot;
  g.add(top);
  g.userData = { height: n * T, jit };
  return g;
}

// A paper band across a pile or block: a box for the wrap, a printed plane on top.
function band(hcm, bw, canvas, key) {
  const g = new THREE.Group();
  const wrapBox = mesh(GEO.box, std("kraft", { color: KRAFT, roughness: 0.9 }));
  wrapBox.scale.set(CW + 0.08, hcm + 0.04, bw);
  wrapBox.position.y = (hcm + 0.04) / 2;
  g.add(wrapBox);
  const geo = new THREE.PlaneGeometry(CW + 0.08, bw);
  geo.rotateX(-Math.PI / 2);
  const top = mesh(geo, new THREE.MeshStandardMaterial({ map: tex(canvas, key), roughness: 0.9 }), { cast: false });
  top.position.y = hcm + 0.045;
  g.add(top);
  return g;
}

// The unturned block: one squared box of identical backs, banded with how many there are.
function block(count, bandLines) {
  const g = new THREE.Group();
  const h = count * T;
  const edge = edgeMat(false).clone();
  edge.map = edge.map.clone();
  edge.map.repeat.set(1, Math.max(1, count / 160));
  edge.map.needsUpdate = true;
  const box = mesh(GEO.box, [edge, edge, backMat(), backMat(), edge, edge]);
  box.scale.set(CW, h, CH);
  box.position.y = h / 2;
  g.add(box);
  const bw = 4.6;
  g.add(band(h, bw, bandFace(bandLines, CW + 0.08, bw, count), `band-${bandLines.map((l) => l.t).join("|")}`));
  g.userData.height = h;
  return g;
}

function setupGL() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  } catch {
    return false;
  }
  if (!renderer.getContext()) return false;
  renderer.debug.onShaderError = () => { shaderFailed = true; };
  renderer.setPixelRatio(DPR);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  geos();
  return true;
}

function baseScene(lampAt, lampTo) {
  scene = new THREE.Scene();
  scene.background = new THREE.Color("#070b0a");
  const baize = tex(baizeCanvas(), "baize");
  baize.wrapS = baize.wrapT = THREE.RepeatWrapping;
  baize.repeat.set(22, 22);
  const cloth = mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ map: baize, roughness: 1, metalness: 0 }), { cast: false });
  cloth.rotation.x = -Math.PI / 2;
  scene.add(cloth);
  // the lamp: warm, from above the reader's end of the table; its pool falls off into the cold room
  const lamp = new THREE.SpotLight("#ffd39a", 4.2, 0, 0.62, 1, 0);
  lamp.position.copy(lampAt);
  lamp.target.position.copy(lampTo);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.camera.near = 40;
  lamp.shadow.camera.far = 400;
  lamp.shadow.radius = 4;
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.02;
  scene.add(lamp, lamp.target);
  // the room: cold and dim, with a little light from the reader's side so the edges of a stack read
  scene.add(new THREE.HemisphereLight("#9fb2c6", "#0d1311", 0.42));
  const front = new THREE.DirectionalLight("#c9d4e0", 0.38);
  front.position.set(20, 30, 120);
  scene.add(front);
  const rim = new THREE.DirectionalLight("#b9c8da", 0.3);
  rim.position.set(-60, 80, -120);
  scene.add(rim);
}

function look(pos, at, fov) {
  camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 5, 900);
  camera.position.copy(pos);
  camera.lookAt(at);
  return camera;
}

// ---------- layout ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Where the piles lie: a path from the fan back to the start of the book.
function pathPoints(n, phone) {
  const ctrl = phone
    ? [V(-0.5, 0, -10), V(3, 0, -26), V(-3, 0, -42), V(3, 0, -58), V(-3, 0, -74), V(3, 0, -90), V(-3, 0, -106), V(3, 0, -122), V(-2, 0, -138)]
    : [V(-14, 0, -6), V(-24, 0, -17), V(-30, 0, -31), V(-30, 0, -46), V(-24, 0, -59), V(-14, 0, -68), V(-1, 0, -73), V(12, 0, -75), V(25, 0, -75)];
  const curve = new THREE.CatmullRomCurve3(ctrl);
  return curve.getSpacedPoints(Math.max(1, n - 1)).slice(0, n);
}

// Lays out the table at a reader's chapter. Returns what each frame needs to find again.
function dealTable(model, m, opts = {}) {
  const phone = PHONE;
  const placed = {};
  const groups = [...model.groups].reverse(); // nearest first
  const pts = pathPoints(groups.length + 1, phone);
  groups.forEach((g, i) => {
    const p = pts[i];
    const seed = g.from * 3 + 1;
    let obj;
    if (g.kind === "blank") {
      const n = g.to - g.from + 1;
      obj = pileMesh(n, blankFace(g.to, { k: 0.6 }), `blank-${g.to}`, seed, { white: true });
      obj.add(band(obj.userData.height, 3.4, bandFace([{ t: span(g.from, g.to), size: 1.05 }, { t: "not written yet", size: 0.66, font: 'italic 400 SIZEpx "Old Standard TT"' }], CW + 0.08, 3.4, 5), `band-blank-${g.from}`));
    } else if (g.kind === "bundle") {
      const chs = chaptersOf(g);
      const per = Math.ceil(chs.length / g.tens.length);
      obj = pileMesh(chs.length, contentsFace(g, { k: 0.75 }), `bundle-${g.from}`, seed, { layers: (i2) => (Math.floor(i2 / per) % 2 ? 0.07 : -0.07) });
      obj.add(band(obj.userData.height, 2.2, bandFace([{ t: span(g.from, g.to), size: 0.95 }], CW + 0.08, 2.2, 9), `band-bundle-${g.from}`));
      obj.children[obj.children.length - 1].position.z = 3.6;
    } else {
      obj = pileMesh(chaptersOf(g).length, contentsFace(g, { k: 0.75 }), `contents-${g.from}`, seed);
    }
    obj.position.set(p.x, 0, p.z);
    obj.rotation.y = (rng(seed)() - 0.5) * 0.08;
    scene.add(obj);
    placed[`${g.from}`] = { g, obj };
  });
  // the title card, where the book begins
  const tp = pts[groups.length];
  const title = looseCard(titleFace(m, { k: 0.6 }), "title");
  title.position.set(tp.x, 0, tp.z);
  title.rotation.y = 0.05;
  scene.add(title);

  // the fan: the newest stretch, not yet squared
  const fanChs = opts.fan ?? model.fan;
  const fan = [];
  const pivot = phone ? V(-3.4, 0, 19.5) : V(-2, 0, 21);
  const R = phone ? 12.5 : 13.5;
  const [a0, a1] = phone ? [-0.64, 0.06] : [-0.7, 0.08];
  fanChs.forEach((n, i) => {
    const ch = VIEW.byChapter.get(n);
    const top = i === fanChs.length - 1;
    const card = looseCard(chapterFace(ch, { k: top ? 1 : 0.5, mark: top ? opts.mark : null }), `ch-${n}-${top ? "top" : "s"}-${opts.mark ?? ""}`);
    const a = fanChs.length > 1 ? a0 + ((a1 - a0) * i) / (fanChs.length - 1) : a1;
    card.position.set(pivot.x + R * Math.sin(a), i * TL * 1.15, pivot.z - R * Math.cos(a));
    card.rotation.y = -a;
    scene.add(card);
    fan.push({ n, card, a });
  });

  // the block of unturned cards, under the reader's right thumb
  const blockAt = phone ? V(6.6, 0, 12.8) : V(13, 0, 0);
  const unturned = block(opts.unturned ?? model.unturned, opts.bandLines ?? [
    { t: fmt(model.unturned), size: 1.5, font: '900 SIZEpx "Playfair Display"' },
    { t: "not turned", size: 0.72, font: 'italic 400 SIZEpx "Old Standard TT"' },
  ]);
  unturned.position.copy(blockAt);
  unturned.rotation.y = -0.05;
  scene.add(unturned);

  return { placed, fan, unturned, blockAt, pivot };
}

// ---------- frames ----------
function frameTable(model, m) {
  baseScene(PHONE ? V(4, 120, 34) : V(6, 125, 46), PHONE ? V(0, 0, -4) : V(-2, 0, -6));
  dealTable(model, m);
  if (PHONE) look(V(0.5, 70, 44), V(0, 0, -34), 50);
  else {
    look(V(2, 22, 34), V(-3, 0, -20), 46);
    camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.12, innerWidth, innerHeight);
  }
  said.textContent = `Chapter ${model.pos} lies face up on top of the fan; ${fmt(model.unturned)} cards are still face down.`;
}

function frameTurn(model, m) {
  // The reader was at the chapter before; the next card comes off the block, printing as it turns.
  const n = model.pos;
  const ch = VIEW.byChapter.get(n);
  const before = model.unturned + 1;
  baseScene(PHONE ? V(10, 120, 34) : V(16, 125, 44), PHONE ? V(3, 0, 6) : V(8, 0, 2));
  const fanBefore = model.fan.filter((c) => c < n);
  const t = dealTable(model, m, {
    fan: fanBefore,
    unturned: model.unturned,
    bandLines: [
      { t: fmt(before), size: 0.8, font: '700 SIZEpx "Playfair Display"', color: "rgba(43,34,25,0.6)", strike: true },
      { t: fmt(model.unturned), size: 1.28, font: '900 SIZEpx "Playfair Display"' },
      { t: "not turned", size: 0.6, font: 'italic 400 SIZEpx "Old Standard TT"' },
    ],
  });
  // The top card turning over its far edge toward the reader: past upright, face up toward the lamp, printed
  // from its free end down; the half by the hinge is still blank stock.
  const h = t.unturned.userData.height;
  const hinge = new THREE.Group();
  hinge.position.set(0, h + 0.02, -CH / 2);
  const faceGeo = new THREE.PlaneGeometry(CW, CH);
  faceGeo.rotateX(Math.PI / 2);
  faceGeo.translate(0, -0.006, CH / 2);
  const backGeo = new THREE.PlaneGeometry(CW, CH);
  backGeo.rotateX(-Math.PI / 2);
  backGeo.translate(0, TL + 0.006, CH / 2);
  const face = mesh(faceGeo, faceMat(chapterFace(ch, { k: 1, print: 0.55 }), `turn-${n}`), { cast: false });
  const back = mesh(backGeo, backMat(), { cast: false });
  const body = mesh(GEO.box, std("stockBody", { color: STOCK, roughness: 0.85 }));
  body.scale.set(CW - 0.3, TL, CH - 0.3);
  body.position.set(0, TL / 2, CH / 2);
  hinge.add(face, back, body);
  hinge.rotation.x = -2.02;
  t.unturned.add(hinge);
  if (PHONE) look(V(0.5, 46, 46), V(2.5, 6, -2), 50);
  else look(V(0.5, 30, 38), V(5.5, 6, -13), 44);
  // The near corner of the block, riffled to show the blank undersides.
  riffle(t.unturned, h);
  said.textContent = `Chapter ${n} turning over off the face-down block, its face printing as it comes; the band now reads ${fmt(model.unturned)} not turned.`;
}

// A riffled corner: a few cards' near corners bent up off the block. Backs on top, blank stock under.
function riffle(blockObj, h) {
  // The thumb runs up the near edge: each card's edge bends up and flicks back. Seen from the reader's side
  // the bent edges show their undersides, the faces, and every one of them is blank stock.
  const wid = 4.4, depth = 2.5, x0 = -CW / 2 + wid / 2;
  // Simulate warm bounce on the stock without changing the light on the rest of the table.
  const stock = tex(riffleStock(wid, depth), "riffle");
  const under = new THREE.MeshStandardMaterial({
    map: stock, roughness: 0.75, emissive: "#ffe6c4", emissiveMap: stock, emissiveIntensity: 1.5,
  });
  const over = backMat();
  const strip = (normalUp) => {
    const g = new THREE.PlaneGeometry(wid, depth);
    g.rotateX(normalUp ? -Math.PI / 2 : Math.PI / 2);
    g.translate(x0, normalUp ? 0.003 : -0.003, depth / 2);
    if (normalUp) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (wid / CW), uv.getY(i) * (depth / CH));
    }
    return g;
  };
  const topGeo = strip(true), underGeo = strip(false);
  const flaps = 11, step = T * 4, hingeZ = CH / 2 - depth;
  // Even the lowest edge must tilt past the sight line, especially on the higher phone camera.
  const eye = blockObj.worldToLocal(camera.position.clone());
  const sight = Math.atan2(eye.y - h + (flaps - 1) * step, eye.z - hingeZ);
  for (let i = 0; i < flaps; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(0, h + 0.004 - i * step, hingeZ);
    pivot.rotation.x = -THREE.MathUtils.lerp(1.42, sight + 0.085, i / (flaps - 1));
    for (const [geo, mat] of [[topGeo, over], [underGeo, under]]) {
      const f = new THREE.Mesh(geo, mat);
      f.castShadow = true;
      f.receiveShadow = true;
      pivot.add(f);
    }
    blockObj.add(pivot);
  }
}

function framePulled(model, m) {
  // A name on the top card is touched: every card that mentions it slides out of its pile.
  const top = VIEW.byChapter.get(model.fan[model.fan.length - 1]);
  const e = VIEW.entities.get(Q.get("name") ?? "") ?? likeliestForgotten(top, model.pos);
  baseScene(PHONE ? V(4, 120, 30) : V(8, 125, 40), PHONE ? V(0, 0, -30) : V(-2, 0, -12));
  const t = dealTable(model, m, { mark: e?.id });
  if (!e) return;
  // Each card that mentions the name comes half out of its pile, askew, its number showing; the cards of
  // one pile step out one under another, oldest lowest.
  const hits = new Set(e.appearances);
  for (const { g, obj } of Object.values(t.placed)) {
    if (g.kind === "blank") continue;
    const chs = chaptersOf(g).filter((n) => hits.has(n));
    chs.forEach((n, j) => {
      const ch = VIEW.byChapter.get(n);
      const card = looseCard(chapterFace(ch, { k: 0.6 }), `ch-${n}-pulled`, { extra: { emissive: new THREE.Color("#4a3414"), emissiveIntensity: 0.28 } });
      const top = obj.userData.height;
      card.position.set(4.6 + j * 1.9, top + 0.01 + j * TL * 1.2, 2.2 - j * 2.6);
      card.rotation.y = -0.2 - j * 0.07;
      obj.add(card);
    });
  }
  for (const { n, card, a } of t.fan) {
    if (!hits.has(n)) continue;
    card.position.x += 4.2 * Math.sin(a);
    card.position.z -= 4.2 * Math.cos(a);
  }
  if (PHONE) {
    look(V(0.5, 70, 44), V(0, 0, -34), 50);
    camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.47, innerWidth, innerHeight);
  } else {
    look(V(1, 33, 44), V(-6, 0, -22), 50);
    camera.setViewOffset(innerWidth, innerHeight, innerWidth * 0.17, 0, innerWidth, innerHeight);
  }
  showColumn(e, model);
  said.textContent = `${e.name}: the cards that mention ${e.name} slide out of their piles, and come to hand newest last.`;
}

// The pulled name's cards, in order, newest at the thumb. Where the wiki has a story piece for a stretch,
// the piece lies over that stretch's cards, as on the table.
function showColumn(e, model) {
  const pieces = e.pieces.filter((p) => !e.pieces.some((q) => q !== p && q.from <= p.from && p.to <= q.to && (q.from !== p.from || q.to !== p.to)));
  const apps = [...e.appearances].sort((a, b) => a - b);
  const items = [];
  const used = new Set();
  for (const n of apps) {
    if (used.has(n)) continue;
    const p = pieces.find((q) => q.from <= n && n <= q.to);
    if (p) {
      apps.filter((c) => p.from <= c && c <= p.to).forEach((c) => used.add(c));
      items.push({ piece: p, covers: apps.filter((c) => p.from <= c && c <= p.to) });
      continue;
    }
    used.add(n);
    const own = e.facts.find((f) => f.chapter === n);
    const ment = e.mentions.find((f) => f.chapter === n);
    const f = own ?? ment;
    const ch = VIEW.byChapter.get(n);
    items.push({ n, title: ch?.title ?? "", text: f ? f.text : ch?.summary ?? "" });
  }
  const who = e.slots.get("role") ?? e.slots.get("status") ?? e.facts[0];
  const hi = (s) => esc(plain(s)).replace(new RegExp(`\\b(${e.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})\\b`, "g"), "<mark>$1</mark>");
  const col = document.createElement("section");
  col.id = "column";
  col.setAttribute("aria-label", `${e.name}, the cards that mention them`);
  const last = items.length - 1;
  col.innerHTML = `
    <article class="card head">
      <h2>${esc(e.name)}</h2>
      <p class="where">In chapters <b>${esc(rangeText(e.appearances))}</b>${e.aliases.length ? `; also called ${e.aliases.map((a) => esc(a.name)).join(", ")}` : ""}</p>
      ${who ? `<p class="who">${esc(plain(who.text))}</p>` : ""}
    </article>
    ${items.map((it, i) => it.piece
      ? `<article class="card ch piece${i === last ? " now" : ""}"><p class="n">${span(it.piece.from, it.piece.to)} <span class="span">the story, chapters ${esc(rangeText(it.covers))}</span></p><p class="t">${hi(it.piece.text)}</p></article>`
      : `<article class="card ch${i === last ? " now" : ""}"><p class="n">${it.n} <i>${esc(it.title)}</i>${i === last ? '<span class="tag">your chapter</span>' : ""}</p><p class="t">${hi(it.text)}</p></article>`).join("")}`;
  ui.appendChild(col);
}

function frameSpread(model, m) {
  // The white pile fanned open across the table: every chapter the wiki has not written, numbered, empty.
  const g = model.groups.find((x) => x.kind === "blank");
  baseScene(PHONE ? V(2, 120, 20) : V(4, 125, 30), V(0, 0, -4));
  if (!g) { look(V(0, 60, 50), V(0, 0, 0), 40); return; }
  const nums = range(g.from, g.to);
  const per = PHONE ? 12 : 32;
  const dx = PHONE ? 1.56 : 1.7, dz = PHONE ? 3.25 : 3.5;
  const rows = Math.ceil(nums.length / per);
  const width = (per - 1) * dx + CW;
  const z0 = PHONE ? -((rows - 1) * dz) / 2 - 2 : -((rows - 1) * dz) / 2 - 1;
  const atlas = numberAtlas(nums);
  const blankT = tex(blankFace(null, { k: 0.5 }), "blank-generic");
  const blankM = new THREE.MeshStandardMaterial({ map: blankT, roughness: 0.75, alphaTest: 0.5 });
  const body = std("whiteBody", { color: WHITE, roughness: 0.85 });
  const tagGeo = new THREE.PlaneGeometry(1.9, 1.05);
  tagGeo.rotateX(-Math.PI / 2);
  const r = rng(91);
  nums.forEach((n, i) => {
    const row = Math.floor(i / per), col = i % per;
    const c = new THREE.Group();
    const b = mesh(GEO.box, body);
    b.scale.set(CW - 0.24, TL * 0.6, CH - 0.24);
    b.position.y = TL * 0.3;
    const f = mesh(GEO.face, blankM, { cast: false });
    f.position.y = TL * 0.6 + 0.002;
    const tagT = atlas.tex.clone();
    tagT.repeat.set(1 / atlas.cols, 1 / atlas.rows);
    tagT.offset.set((i % atlas.cols) / atlas.cols, 1 - (Math.floor(i / atlas.cols) + 1) / atlas.rows);
    const tag = mesh(tagGeo, new THREE.MeshStandardMaterial({ map: tagT, roughness: 0.75 }), { cast: false });
    tag.position.set(-CW / 2 + 0.24 + 0.95, TL * 0.6 + 0.004, -CH / 2 + 0.42 + 0.52);
    c.add(b, f, tag);
    // spread by hand: each row bows a little and every card sits a touch off true
    const u = col / Math.max(1, per - 1);
    const bow = -Math.sin(u * Math.PI) * (PHONE ? 0.9 : 1.6);
    c.position.set(-width / 2 + CW / 2 + col * dx + (r() - 0.5) * 0.28, row * 0.05 + col * 0.0012, z0 + row * dz + bow + (r() - 0.5) * 0.3);
    c.rotation.y = (r() - 0.5) * 0.06 + (u - 0.5) * 0.06;
    scene.add(c);
  });
  // the band, slipped off and laid beside the spread
  const bw = PHONE ? 3.6 : 3.4, bl = PHONE ? 24 : 34;
  const bandGeo = new THREE.PlaneGeometry(bl, bw);
  bandGeo.rotateX(-Math.PI / 2);
  const lines = [{ t: `${span(g.from, g.to)} not written yet`, size: PHONE ? 1.15 : 1.25, font: '700 SIZEpx "Old Standard TT"' },
    { t: `${nums.length} chapters you have read that the wiki has not written`, size: PHONE ? 0.62 : 0.66, font: 'italic 400 SIZEpx "Old Standard TT"' }];
  const bandM = new THREE.MeshStandardMaterial({ map: tex(bandFace(lines, bl, bw, 21), "band-open"), roughness: 0.9 });
  const bandMesh = mesh(bandGeo, bandM);
  bandMesh.position.set(PHONE ? 0 : -4, 0.03, z0 - CH / 2 - bw / 2 - 1.2);
  bandMesh.rotation.y = PHONE ? 0.01 : 0.012;
  scene.add(bandMesh);
  // the written neighbours at either end
  if (!PHONE) {
    const before = model.groups.filter((x) => x.to < g.from && x.kind !== "blank").pop();
    const after = model.groups.find((x) => x.from > g.to && x.kind !== "blank");
    const zMid = z0 + ((rows - 1) * dz) / 2;
    if (before) {
      const p = pileMesh(chaptersOf(before).length, contentsFace(before, { k: 0.75 }), `contents-${before.from}`, before.from * 3 + 1);
      p.position.set(-width / 2 - 7.5, 0, zMid);
      scene.add(p);
    }
    if (after) {
      const p = pileMesh(chaptersOf(after).length, contentsFace(after, { k: 0.75 }), `contents-${after.from}`, after.from * 3 + 1);
      p.position.set(width / 2 + 7.5, 0, zMid);
      scene.add(p);
    }
  }
  if (PHONE) look(V(0, 56, 40), V(0, 0, -6), 52);
  else look(V(0, 42, 44), V(0, 0, -6), 46);
  said.textContent = `The white pile spread open: chapters ${span(g.from, g.to)}, ${nums.length} cards, each numbered and empty: not written yet.`;
}
function numberAtlas(nums) {
  const cols = 10, rows = Math.ceil(nums.length / cols);
  const cw = 152, ch = 84;
  const c = cv(cols * cw, rows * ch), x = c.getContext("2d");
  paper(x, c.width, c.height, WHITE, 3, 0.03);
  x.fillStyle = "#555b63";
  x.textBaseline = "middle";
  x.textAlign = "left";
  x.font = `700 ${50}px "Playfair Display"`;
  nums.forEach((n, i) => x.fillText(String(n), (i % cols) * cw + 6, Math.floor(i / cols) * ch + ch / 2 + 3));
  const t = tex(c, "atlas");
  return { tex: t, cols, rows };
}

// ---------- first visit: the deck uncut ----------
function firstVisit(m) {
  baseScene(V(6, 120, 34), V(0, 0, 0));
  const deck = block(m.last_chapter, [
    { t: fmt(m.last_chapter), size: 1.5, font: '900 SIZEpx "Playfair Display"' },
    { t: "not turned", size: 0.72, font: 'italic 400 SIZEpx "Old Standard TT"' },
  ]);
  deck.position.set(PHONE ? 0 : -10, 0, PHONE ? -8 : 2);
  deck.rotation.y = -0.06;
  scene.add(deck);
  const title = looseCard(titleFace(m, { k: 0.6 }), "title");
  title.position.set(PHONE ? -6 : -24, 0, PHONE ? -22 : 0);
  title.rotation.y = 0.12;
  scene.add(title);
  if (PHONE) look(V(0, 62, 34), V(0, 4, -6), 50);
  else look(V(0, 52, 56), V(0, 4, 0), 40);
  const slip = document.createElement("section");
  slip.id = "cut";
  slip.innerHTML = `<h1>Cut the deck where you stopped</h1>
    <p>One card for each of the ${fmt(m.last_chapter)} chapters. Every card above your cut is turned face up; nothing under it is printed.</p>
    <form><label for="cutn">After chapter</label><input id="cutn" inputmode="numeric" min="${m.first_chapter}" max="${m.last_chapter}" required><button>Cut</button></form>`;
  Object.assign(slip.style, PHONE ? { left: "20px", bottom: "26px" } : { left: "58%", top: "46%" });
  ui.appendChild(slip);
  slip.querySelector("form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const n = Number.parseInt(slip.querySelector("input").value, 10);
    if (!Number.isInteger(n) || n < m.first_chapter || n > m.last_chapter) return;
    position.set(SID, n);
    location.reload();
  });
  said.textContent = `${m.title}: all ${fmt(m.last_chapter)} cards face down. Cut the deck at the last chapter you finished.`;
}

// ---------- no WebGL: the same piles as a list ----------
function flat(model, m) {
  glCanvas.style.display = "none";
  const el = document.createElement("section");
  el.id = "flat";
  const groups = model ? [...model.groups].reverse() : [];
  const top = model ? VIEW.byChapter.get(model.fan[model.fan.length - 1]) : null;
  el.innerHTML = model ? `<h1>${esc(m.title)}</h1><ol>
    <li class="stack"><b>${fmt(model.unturned)}</b> not turned</li>
    ${top ? `<li><b>${top.chapter}</b> ${esc(top.title)}: ${esc(plain(top.summary))}</li>` : ""}
    ${model.fan.length > 1 ? `<li>Fanned: ${span(model.fan[0], model.fan[model.fan.length - 1])}</li>` : ""}
    ${groups.map((g) => `<li class="${g.kind === "blank" ? "blank" : ""}"><b>${span(g.from, g.to)}</b> ${g.kind === "blank" ? "not written yet" : g.kind === "bundle" ? "told as one stretch" : "squared"}</li>`).join("")}
  </ol>` : `<h1>${esc(m.title)}</h1><p>Enter the last chapter you finished.</p>`;
  ui.appendChild(el);
}

// ---------- live extras ----------
function findSlip(model) {
  const f = document.createElement("form");
  f.id = "find";
  f.innerHTML = `<input aria-label="Find a name" placeholder="Find a name" list="names"><button>Pull</button>
    <datalist id="names">${[...VIEW.entities.values()].map((e) => `<option value="${esc(e.name)}">`).join("")}</datalist>`;
  f.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const q = f.querySelector("input").value.trim().toLowerCase();
    const e = [...VIEW.entities.values()].find((x) => x.name.toLowerCase() === q || x.aliases.some((a) => a.name.toLowerCase() === q))
      ?? [...VIEW.entities.values()].find((x) => x.name.toLowerCase().includes(q));
    if (!e) return;
    const u = new URL(location.href);
    u.searchParams.set("pull", e.id);
    location.href = u.toString();
  });
  ui.appendChild(f);
}

// ---------- main ----------
async function main() {
  const m = await wiki.open(SID);
  await fontsReady();
  const stored = position.get(SID);
  const glOK = setupGL();
  if (!FRAME && stored == null) {
    if (!glOK) flat(null, m); else firstVisit(m);
    return draw(m, null);
  }
  const pos = stored ?? m.extracted_through;
  VIEW = await wiki.at(pos);
  const model = deckModel(VIEW, m, pos);
  if (!glOK || !model.fan.length) { flat(model, m); return ready(); }
  const live = !FRAME;
  const f = FRAME || (Q.get("pull") ? 3 : 1);
  if (live && Q.get("pull")) Q.set("name", Q.get("pull"));
  if (f === 1) frameTable(model, m);
  if (f === 2) frameTurn(model, m);
  if (f === 3) framePulled(model, m);
  if (f === 4) frameSpread(model, m);
  if (live && f === 1) findSlip(model);
  return draw(m, model);
}

function draw(m, model) {
  if (!renderer || !scene || !camera) return ready();
  renderer.render(scene, camera);
  if (shaderFailed) {
    glCanvas.style.display = "none";
    flat(model, m);
    return ready();
  }
  requestAnimationFrame(() => {
    renderer.render(scene, camera);
    ready();
  });
  if (!FRAME) {
    addEventListener("resize", () => {
      renderer.setSize(innerWidth, innerHeight, false);
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    });
  }
}
function ready() {
  requestAnimationFrame(() => { root.dataset.cwReady = "1"; });
}

main().catch((err) => {
  ui.innerHTML = `<p style="color:#ece3cf;padding:24px;font:16px 'Old Standard TT'">Could not lay out the table: ${esc(err.message)}</p>`;
  ready();
});
