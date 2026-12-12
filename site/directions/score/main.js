// The Score: the reader's book engraved as a full score that stops at their chapter, a part for every voice,
// and an orchestra that plays the last bars. All data comes through core/wiki.js.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs } from "../../core/gate.js";
import { buildModel, castByKind, castTop, soloChoice, partOf, KINDS, KIND_MANY, KIND_ONE, CLEF } from "./model.js";
import * as E from "./engrave.js";
import * as A from "./audio.js";

const { esc, f1, BLUE, DEFS } = E;
const SID = "lotm";
const qs = new URLSearchParams(location.search);
const FRAME = qs.has("frame") ? Math.min(4, Math.max(1, Number.parseInt(qs.get("frame"), 10) || 1)) : 0;
const PLAY = qs.get("play");
const STILL = FRAME > 0;
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const app = document.getElementById("app");
const W = innerWidth, H = innerHeight, PHONE = W < 700;
let readySet = false;
const ready = () => { if (readySet) return; readySet = true; requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; })); };

const wiki = new Wiki("../../data");
const man = await wiki.open(SID);
const FIRST = man.first_chapter ?? 1, TOTAL = man.last_chapter;
let pos = position.get(SID), view = null, M = null, solo = null;
async function load(n) {
  view = await wiki.at(n);
  M = buildModel(view, man);
  E.use(M);
  pos = n;
  solo = soloChoice(M);
}
const link = (e, label) => `<a class="nm" href="#/e/${encodeURIComponent(e.id)}">${esc(label)}</a>`;
const rich = (t) => renderRefs(t, view, link, esc);
const plain = (t) => renderRefs(t, view, (e, label) => esc(label), esc);

// ---------- routes ----------
function parse() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  const p = path.split("/").filter(Boolean);
  const q = new URLSearchParams(query);
  if (p[0] === "e" && p[1]) return { name: "part", id: decodeURIComponent(p[1]), depth: 2 };
  if (p[0] === "ch" && /^\d+$/.test(p[1] ?? "")) return { name: "bars", n: Number(p[1]), v: q.get("v"), k: q.has("k") ? Number(q.get("k")) : null, depth: 2 };
  if (p[0] === "index") return { name: "parts", q: q.get("q") ?? "", depth: 1 };
  return { name: "score", depth: 0 };
}

// ---------- chrome: desktop header tools, phone dock, the bookmark ----------
function chrome() {
  const bm = pos == null ? "" : `<button class="btn ghost" data-act="bookmark" aria-label="Change your chapter">bar <b>${pos}</b> ✎</button>`;
  if (PHONE) {
    if (pos == null) return "";
    return `<nav id="dock">
      <a class="dk" href="#/">Score</a><a class="dk" href="#/index">Parts</a>
      <button class="dk play" data-act="play" aria-label="Play the last bars">▶</button>${bm.replace("btn ghost", "dk bm")}</nav>`;
  }
  if (pos == null) return "";
  return `<div id="tools"><div class="find-wrap"><input id="find" class="find" placeholder="find a part…" aria-label="Find a part by name" autocomplete="off"><div id="finds"></div></div>
    <a class="btn ghost" href="#/index">Parts</a><button class="btn b" data-act="play">▶ Play the last bars</button>${bm}</div>`;
}

// ---------- the pages ----------
let curPage = null, curRoute = null, pageState = {};
function newPage() { const d = document.createElement("div"); d.className = "page"; return d; }

async function go(route, { dir = 0, engraveFrom = null } = {}) {
  stopPlay();
  const page = newPage();
  pageState = { route, page };
  if (pos == null) onboarding(page);
  else if (route.name === "score") scorePage(page, engraveFrom);
  else if (route.name === "bars") barsPage(page, route);
  else if (route.name === "part") partPage(page, route.id);
  else if (route.name === "parts") partsPage(page, route.q);
  const old = curPage;
  app.querySelector("#stage").appendChild(page);
  curPage = page; curRoute = route;
  if (old) {
    if (RM || STILL || dir === 0) old.remove();
    else {
      // a page turn: the new page slides over from the turning side, the old one sinks a little
      const k = dir > 0 ? 1 : -1;
      page.animate([{ transform: `translateX(${k * 38}%)`, opacity: 0.2, boxShadow: "-30px 0 40px rgba(40,30,10,.25)" }, { transform: "translateX(0)", opacity: 1, boxShadow: "0 0 0 rgba(0,0,0,0)" }], { duration: 420, easing: "cubic-bezier(.2,.75,.2,1)" });
      old.animate([{ transform: "translateX(0)", opacity: 1 }, { transform: `translateX(${-k * 12}%)`, opacity: 0 }], { duration: 420, easing: "cubic-bezier(.4,0,.6,1)" }).onfinish = () => old.remove();
    }
  }
  if (pageState.after) pageState.after();
}

// ===== the score =====
function scorePage(page, engraveFrom) {
  const o = [];
  const spans = M.spans;
  const maxBars = PHONE ? 23 : 100;
  const blocks = [];
  for (const sp of spans) {
    if (sp.type === "gap") { blocks.push({ gap: sp }); continue; }
    for (let i = 0; i < sp.chs.length; i += maxBars) {
      let part = sp.chs.slice(i, i + maxBars);
      if (i + maxBars < sp.chs.length && sp.chs.length - (i + maxBars) < maxBars / 3) { part = sp.chs.slice(i); i = sp.chs.length; }
      blocks.push({ chs: part });
    }
  }
  const quota = PHONE ? { character: 4, group: 1, place: 1, item: 0, concept: 0, event: 0 } : { character: 5, group: 1, place: 1, item: 1, concept: 1, event: 1 };
  let keep = null;
  for (const b of blocks) if (b.chs) { b.fams = castByKind(M, b.chs, quota, keep); keep = b.fams; }
  const top = PHONE ? 104 : 118, bottom = PHONE ? 116 : 70;
  const x0 = PHONE ? 92 : 240, x1 = W - (PHONE ? 14 : 80);
  const bandH = PHONE ? 46 : 54, gapY = PHONE ? 8 : 16;
  // fit: system heights are proportional to the staff space, so measure at s = 1 and scale
  let units = 0, fixed = 0;
  for (const b of blocks) {
    if (b.gap) { fixed += bandH; continue; }
    units += E.system([], { x0, x1, y: 0, s: 1, cols: b.chs.map((ch) => ({ ch })), rows: E.rowsFrom(b.fams) }).h;
    fixed += gapY + 14;
  }
  const s = Math.max(1.6, Math.min(PHONE ? 3.4 : 5.2, (H - top - bottom - fixed) / Math.max(1, units)));
  let y = top;
  const sys = [];
  let tailGap = null;
  blocks.forEach((b, bi) => {
    if (b.gap) {
      const g = b.gap;
      const isTail = bi === blocks.length - 1;
      E.line(o, PHONE ? 14 : 56, y + 4, W - (PHONE ? 14 : 56), y + 4, 0.7, "#b3a98f");
      E.txt(o, W / 2, y + bandH * 0.62, `<tspan class="ttl" font-style="italic" font-size="${PHONE ? 18 : 24}">${g.from === g.to ? g.from : `${g.from}–${g.to}`}</tspan>   <tspan class="sc" font-size="${PHONE ? 13 : 15}">not written yet</tspan>${PHONE ? "" : `   <tspan font-style="italic" font-size="14" fill="${E.SOFT}">${g.n} chapter${g.n === 1 ? "" : "s"} this wiki has not filled in</tspan>`}`, `text-anchor="middle"`);
      E.line(o, PHONE ? 14 : 56, y + bandH - 6, W - (PHONE ? 14 : 56), y + bandH - 6, 0.7, "#b3a98f");
      if (isTail) tailGap = { y, g };
      y += bandH;
      return;
    }
    const cols = b.chs.map((ch) => ({ ch }));
    const so = [];
    const r = E.system(so, { x0, x1, y, s, cols, rows: E.rowsFrom(b.fams), barNum: 10, labelSize: PHONE ? 8.6 : 12, hits: true, detail: cols[0] && (x1 - x0) / cols.length > 60 });
    sys.push({ ...r, i: sys.length });
    o.push(`<g clip-path="url(#sw${sys.length - 1})">${so.join("")}</g>`);
    o.push(`<g class="hits">${r.hit}</g>`);
    y += r.h + gapY;
  });
  const last = sys[sys.length - 1];
  if (last?.final) E.pencilEnd(o, PHONE ? x1 - 16 : x1 + 34, PHONE ? last.staffTop - 14 : last.staffTop + 6, pos, !PHONE);
  if (tailGap) E.pencilEnd(o, PHONE ? W - 34 : W - 92, tailGap.y + bandH / 2, pos, !PHONE);
  const clips = sys.map((r) => `<clipPath id="sw${r.i}"><rect id="swr${r.i}" x="0" y="${f1(r.top - 40)}" width="${W}" height="${f1(r.bottom - r.top + 80)}"/></clipPath>`).join("");
  const svg = `<svg id="score" width="${W}" height="${Math.max(H, y + bottom)}" style="position:absolute;left:0;top:0">${DEFS}<defs>${clips}</defs>${o.join("")}<line id="pen" x1="0" x2="0" y1="0" y2="0" stroke="${BLUE}" stroke-width="2" opacity="0" filter="url(#pencil)"/></svg>`;
  const wrote = M.bars.length;
  const head = PHONE
    ? `<div class="hd" style="left:16px;right:16px;top:12px"><div class="sc" style="font-size:12px">Full score · as far as you have read</div>
       <div class="ttl" style="font-size:26px;line-height:1.1">${esc(man.title)}</div>
       <div class="it" style="font-size:14px">bars ${FIRST}–${pos} of ${TOTAL} · one bar a chapter</div></div>`
    : `<div class="hd" style="left:56px;top:22px"><div class="sc" style="font-size:13px">Full score · as far as you have read <span class="it" style="font-variant:normal;letter-spacing:0;color:${E.SOFT}">· ${esc(man.author ?? "")}</span></div>
       <div class="ttl" style="font-size:38px;line-height:1.1">${esc(man.title)}</div>
       <div class="it" style="font-size:15px">chapters ${FIRST} to ${pos} of ${TOTAL}, one bar a chapter · ${wrote} bar${wrote === 1 ? "" : "s"} written${tailGap ? ` · you are at chapter ${pos}, inside a stretch not written yet` : ""}</div></div>`;
  const glyph = (hollow, sz) => { const g = []; E.head(g, 9, 8, sz, hollow); return `<svg width="18" height="14" style="display:inline-block;vertical-align:-2px">${g.join("")}</svg>`; };
  const legend = PHONE
    ? `<div class="legend" style="bottom:76px"><span>bar = chapter · ${glyph(false, 5)} = a fact · tap a bar to read it, a name for its part</span></div>`
    : `<div class="legend" style="bottom:18px"><span><b>bar</b> = chapter</span><span>${glyph(false, 6)} a fact about the voice</span><span>${glyph(true, 6)} a standing fact</span><span>${glyph(false, 4)} a mention</span><span><b>pitch</b> = who else is in the fact</span><span><b>clef</b> = kind of thing</span><span><b><i>pp–ff</i></b> = how much the book has said</span><span class="it">click a bar to read it · a name for its part</span></div>`;
  page.innerHTML = svg + head + legend + (M.bars.length ? "" : `<p class="hd it" style="left:${PHONE ? 16 : 56}px;top:${H / 2}px;font-size:18px">Nothing is written in this wiki up to chapter ${pos} yet.</p>`);
  page.style.overflowY = "auto";
  pageState.sys = sys;
  pageState.after = () => {
    if (engraveFrom != null && !RM && !STILL) engrave(page, sys, engraveFrom);
  };
}
// The pen: bars are laid down left to right from one chapter to another.
function xAtCh(sys, ch) {
  for (const r of sys) {
    const c = r.cols.find((k) => k.ch >= ch);
    if (c && c.ch === ch) return { r, x: c.x };
    if (c) return { r, x: c.x };
  }
  return null;
}
function engrave(page, sys, from) {
  const start = performance.now();
  // the pen moves through written bars: an unwritten stretch is passed at once, it holds nothing to write
  const chs = M.bars.map((b) => b.ch);
  const i0 = Math.max(0, chs.findIndex((c) => c >= from));
  const n = Math.max(1, chs.length - i0);
  const D = Math.min(2400, 500 + n * 14);
  const pen = page.querySelector("#pen");
  const order = sys.map((r) => ({ r, a: r.cols[0].ch, b: r.cols[r.cols.length - 1].ch }));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const step = () => {
    const t = Math.min(1, (performance.now() - start) / D);
    const fi = i0 + n * ease(t);
    const ch = fi >= chs.length ? chs[chs.length - 1] + 1 : chs[Math.floor(fi)] + (fi - Math.floor(fi));
    for (const { r, a, b } of order) {
      const rect = page.querySelector(`#swr${r.i}`);
      if (!rect) return;
      let w;
      if (ch >= b + 1) w = W;
      else if (ch < a) w = r.x0 - 1;
      else { const c = r.cols[Math.floor(ch - a)] ?? r.cols[r.cols.length - 1]; w = c.x + c.w * (ch - Math.floor(ch)); }
      rect.setAttribute("width", f1(Math.max(0, w)));
      if (ch >= a && ch < b + 1) { pen.setAttribute("x1", f1(w)); pen.setAttribute("x2", f1(w)); pen.setAttribute("y1", f1(r.top - 6)); pen.setAttribute("y2", f1(r.bottom)); pen.setAttribute("opacity", "0.8"); }
    }
    if (t < 1) requestAnimationFrame(step); else pen.setAttribute("opacity", "0");
  };
  step();
}

// ===== a few bars at reading size: notes open their facts; the orchestra plays =====
function barsPage(page, route) {
  const target = Math.min(route.n, pos);
  const written = M.bars.filter((b) => b.ch <= target);
  if (!written.length) {
    page.innerHTML = `<div class="hd" style="left:${PHONE ? 16 : 56}px;right:${PHONE ? 16 : 56}px;top:${PHONE ? 20 : 120}px"><div class="ttl" style="font-size:30px">Bar ${route.n}</div><p style="font-size:18px">Chapter ${route.n} is not written yet in this wiki, and nothing before it is either.</p><a class="btn" href="#/">Back to the score</a></div>`;
    return;
  }
  const endBar = written[written.length - 1];
  const notWritten = endBar.ch !== route.n;
  const count = PHONE ? 1 : 3;
  const chs = written.slice(-count).map((b) => b.ch);
  const focus = route.v ? M.voices.get(route.v) : null;
  const { fams, rest } = castTop(M, chs, PHONE ? 5 : 7);
  let rows = E.rowsFrom(fams, rest);
  if (focus && !rows.some((r) => r.v === focus)) rows = [{ type: focus.clef === "X" ? "line" : "staff", v: focus, vs: [focus], clef: focus.clef, kind: focus.kind }, ...rows.map((r) => (r.shared ? { ...r, vs: r.vs.filter((v) => v !== focus) } : r))].filter((r) => r.vs.length);
  const s = PHONE ? 5.2 : 6.4;
  const notes = [];
  const o = [];
  const x0 = PHONE ? 96 : 230, x1 = W - (PHONE ? 14 : 70);
  const top = PHONE ? 108 : 118;
  const sys = E.system(o, { x0, x1, y: top, s, cols: chs.map((ch) => ({ ch })), rows, detail: true, titles: true, labelSize: PHONE ? 11.5 : 14, notes, timeSig: true, chords: true, hits: false });
  if (focus) { const r = rows.find((x) => x.v === focus); if (r) o.unshift(`<rect x="0" y="${f1(r.yt - 4)}" width="${W}" height="${f1(r.yb - r.yt + 8)}" fill="${BLUE}" opacity=".06"/>`); }
  // a touch target on every note
  const hit = notes.map((n) => `<circle class="hit" data-ch="${n.ch}" data-k="${n.k}" cx="${f1(n.x)}" cy="${f1(n.y)}" r="${PHONE ? 14 : 11}" fill="transparent"/>`).join("");
  const seq = chs.flatMap((ch) => M.barOf.get(ch).beats.map((b) => ({ ch, k: b.k, beat: b })));
  const lyY = sys.bottom + (PHONE ? 16 : 22);
  page.innerHTML = `<svg id="bars" width="${W}" height="${f1(lyY + 4)}" style="position:absolute;left:0;top:0">${DEFS}${o.join("")}<g id="ov"></g>${hit}</svg>
    <div class="hd" style="left:${PHONE ? 16 : 56}px;top:${PHONE ? 12 : 22}px;right:${PHONE ? 16 : 640}px">
      <div class="sc" style="font-size:12.5px">${chs.length > 1 ? `bars ${chs[0]}–${chs[chs.length - 1]}` : `bar ${chs[0]}`}${notWritten ? ` · chapter ${route.n} is not written yet` : ""}</div>
      <div class="ttl" style="font-size:${PHONE ? 24 : 30}px;line-height:1.1">${esc(man.title)}</div>
      <div class="navb">${prevNext(chs[0], chs[chs.length - 1])}</div></div>
    <div id="lyr" style="position:absolute;left:${PHONE ? 16 : x0}px;right:${PHONE ? 16 : 70}px;top:${f1(lyY)}px;bottom:${PHONE ? 76 : 0}px;overflow:auto;padding-bottom:24px"></div>`;
  page.style.overflow = "hidden";
  const st = pageState;
  st.seq = seq; st.notes = notes; st.chs = chs; st.sys = sys; st.s = s; st.rows = rows;
  // the selected beat: asked for, else the focus voice's last note in the bar, else the bar's first beat
  let sel = seq.find((b) => b.ch === endBar.ch && b.k === route.k);
  if (!sel && focus) sel = [...seq].reverse().find((b) => b.ch === endBar.ch && (b.beat.subj === focus || b.beat.others.includes(focus))) ?? [...seq].reverse().find((b) => b.beat.subj === focus || b.beat.others.includes(focus));
  if (!sel) sel = FRAME === 2 ? seq.filter((b) => b.ch === endBar.ch)[Math.floor(endBar.n / 2)] : seq.find((b) => b.ch === endBar.ch);
  selectBeat(sel, { playhead: FRAME === 2 });
}
function prevNext(a, b) {
  const prev = [...M.bars].reverse().find((x) => x.ch < a);
  const next = M.bars.find((x) => x.ch > b);
  return `${prev ? `<a class="btn ghost sm" href="#/ch/${prev.ch}">‹ bar ${prev.ch}</a>` : ""} ${next ? `<a class="btn ghost sm" href="#/ch/${Math.min(next.ch + (PHONE ? 0 : 2), M.lastBar)}">bar ${next.ch} ›</a>` : `<span class="it" style="color:${E.SOFT};font-size:14px">final barline: your chapter</span>`}`;
}
function selectBeat(b, { playhead = false, pulse = false } = {}) {
  const st = pageState;
  if (!b || !st.seq) return;
  st.sel = b;
  const pg = st.page ?? curPage;
  const ov = pg?.querySelector("#ov");
  const at = st.notes.filter((n) => n.ch === b.ch && n.k === b.k);
  const o = [];
  const i = st.seq.indexOf(b);
  // the thread: the last few facts, subject to subject, in the order they were told
  const thread = st.seq.slice(Math.max(0, i - 5), i + 1).map((x) => st.notes.find((n) => n.ch === x.ch && n.k === x.k && n.own) ?? st.notes.find((n) => n.ch === x.ch && n.k === x.k)).filter(Boolean);
  if (thread.length > 1) o.push(`<polyline points="${thread.map((n) => `${f1(n.x)},${f1(n.y)}`).join(" ")}" fill="none" stroke="${BLUE}" stroke-width="1.3" opacity=".45" filter="url(#pencil)"/>`);
  const col = st.sys.cols.find((c) => c.ch === b.ch);
  const px = E.noteX(col, b.k, M.barOf.get(b.ch).n, st.s, true);
  if (playhead) {
    o.push(`<rect x="${f1(px - st.s * 1.1)}" y="${f1(st.sys.top)}" width="${f1(st.s * 2.2)}" height="${f1(st.sys.bottom - st.sys.top)}" fill="${BLUE}" opacity=".08"/>`);
    o.push(`<line id="ph" x1="${f1(px)}" y1="${f1(st.sys.top - 4)}" x2="${f1(px)}" y2="${f1(st.sys.bottom)}" stroke="${BLUE}" stroke-width="1.4"/>`);
  }
  for (const n of at) E.pencilRing(o, n.x, n.y, st.s * (n.own ? 1.35 : 1.05), pulse && !RM ? "pulse" : "");
  if (ov) ov.innerHTML = o.join("");
  const lyr = pg?.querySelector("#lyr");
  if (!lyr) return;
  const beat = b.beat;
  const bar = M.barOf.get(b.ch);
  const prev = st.seq.slice(Math.max(0, i - 2), i);
  lyr.innerHTML = `${prev.map((x) => `<div class="lyr ghost">${x.beat.subj ? esc(x.beat.subj.name) + " — " : ""}${plain(x.beat.fact.text)}</div>`).join("")}
    <div class="lyr now">${beat.subj ? `<a class="sc nm" style="font-style:normal" href="#/e/${encodeURIComponent(beat.subj.id)}">${esc(beat.subj.name)}</a> — ` : ""}${rich(beat.fact.text)}</div>
    <div class="sc" style="margin-top:8px;font-size:13px;color:${BLUE}">bar ${b.ch} · beat ${b.k + 1} of ${bar.n} · ${at.length} voice${at.length === 1 ? "" : "s"} sounding</div>
    <div class="prog"><div class="sc" style="font-size:12.5px;color:${E.SOFT}">programme note · bar ${b.ch}, ${esc(bar.title)}</div><p>${rich(view.byChapter.get(b.ch).summary)}</p></div>`;
}

// playback: the conductor crosses the bars; each beat's notes sound and its fact becomes the lyric
let playing = null;
function stopPlay() { if (playing) { cancelAnimationFrame(playing.raf); playing = null; A.hush(); } }
function startPlay(withSound) {
  const st = pageState;
  if (!st.seq) return;
  stopPlay();
  const sound = withSound && A.wake() && A.audioReady() !== false;
  const T = 0.5;
  const clock = () => (sound && A.audioReady() ? A.now() : performance.now() / 1000);
  const t0 = clock() + 0.2;
  const pan = new Map();
  st.rows.forEach((r, i) => r.vs.forEach((v) => pan.set(v, -0.7 + (1.4 * i) / Math.max(1, st.rows.length - 1))));
  if (sound) {
    st.seq.forEach((b, i) => {
      const t = t0 + i * T;
      const be = b.beat;
      if (be.subj) A.note(be.subj, (be.others[0] ?? be.subj).home, true, t, pan.get(be.subj) ?? 0);
      for (const v of be.others) A.note(v, (be.subj ?? v).home, false, t + 0.02, pan.get(v) ?? 0);
    });
    const lastB = st.seq[st.seq.length - 1];
    if (lastB.ch === pos) A.cadence([lastB.beat.subj, ...lastB.beat.others].filter(Boolean), t0 + st.seq.length * T);
  }
  const xOf = (b) => E.noteX(st.sys.cols.find((c) => c.ch === b.ch), b.k, M.barOf.get(b.ch).n, st.s, true);
  let shown = -1;
  const step = () => {
    const t = clock() - t0;
    const i = Math.floor(t / T);
    if (i >= st.seq.length) { selectBeat(st.seq[st.seq.length - 1]); playing = null; return; }
    if (i >= 0 && i !== shown) { shown = i; selectBeat(st.seq[i], { playhead: true, pulse: true }); }
    if (i >= 0) {
      const a = st.seq[i], b = st.seq[i + 1];
      const fr = t / T - i;
      const x = b && b.ch === a.ch ? xOf(a) + (xOf(b) - xOf(a)) * fr : xOf(a);
      const ph = st.page?.querySelector("#ph");
      if (ph) { ph.setAttribute("x1", f1(x)); ph.setAttribute("x2", f1(x)); }
    }
    playing.raf = requestAnimationFrame(step);
  };
  playing = { raf: requestAnimationFrame(step) };
}

// ===== a part: one voice's line, its latest notes as lyrics, its story so far as verses =====
function partPage(page, id) {
  const v = M.voices.get(id);
  if (!v || v.first == null) {
    page.innerHTML = `<div class="hd" style="left:${PHONE ? 16 : 56}px;right:16px;top:${PHONE ? 20 : 110}px"><div class="ttl" style="font-size:30px">No such part</div><p style="font-size:18px">There is no part by that name in your score up to bar ${pos}.</p><a class="btn" href="#/index">Parts</a></div>`;
    return;
  }
  const P = partOf(M, v);
  const o = [];
  const lx = PHONE ? 16 : 56, lw = PHONE ? W - 32 : 760;
  const s = PHONE ? 5.6 : 7.2;
  const tailY = PHONE ? 300 : 330;
  E.partLine(o, P.tailItems, v, P.tail, lx, lx + lw, tailY, s);
  // relations: the voices this one sounds with most, by facts that name both
  const withMap = new Map();
  for (const n of v.notes) {
    const b = n.beat;
    for (const w of [b.subj, ...b.others]) if (w && w !== v) withMap.set(w, (withMap.get(w) ?? 0) + 1);
  }
  const concert = [...withMap.entries()].sort((a, b) => b[1] - a[1] || b[0].w - a[0].w).slice(0, PHONE ? 4 : 6);
  const aliases = v.e.aliases.slice(0, 3).map((a) => esc(a.name)).join(", ");
  const head = `<div class="hd" style="left:${lx}px;top:${PHONE ? 12 : 24}px;width:${lw}px">
      <div class="sc" style="font-size:12.5px">Part · ${KIND_ONE[v.kind]} · ${v.clef === "G" ? "treble" : v.clef === "F" ? "bass" : "one-line"} staff</div>
      <div style="display:flex;align-items:baseline;gap:14px"><h1 class="ttl" style="margin:0;font-weight:400;font-size:${PHONE ? 34 : 54}px;line-height:1.05">${esc(v.name)}</h1><div style="font-style:italic;font-weight:700;font-size:${PHONE ? 22 : 30}px">${v.dyn}</div></div>
      ${aliases ? `<div class="it" style="font-size:15px;color:${E.SOFT}">also ${aliases}</div>` : ""}
      <div class="it" style="font-size:15px">enters bar ${v.first} · ${v.own} notes of its own, ${v.cue} cues · last heard bar ${v.last}</div>
      <div class="sc" style="font-size:12px;color:${E.SOFT};margin-top:10px">the whole line, bars ${FIRST}–${pos} · tap a bar</div>
      ${E.lineStrip(v, FIRST, pos, lw, 20, true)}
      <div class="sc" style="font-size:12.5px;margin-top:${PHONE ? 26 : 30}px">the end of the line</div></div>`;
  const lyrics = `<ol class="tail">${P.tail.map((t, i) => `<li><a class="num" href="#/ch/${t.ch}?v=${encodeURIComponent(v.id)}&k=${t.k}">${i + 1}</a>
      <div><div class="sc meta">bar ${t.ch} · ${esc(M.barOf.get(t.ch).title)}</div><div class="lyr">${rich(t.fact.text)}</div></div></li>`).join("")}</ol>`;
  const concertH = concert.length ? `<div class="concert"><div class="sc meta">in concert with · facts that name both</div>${concert.map(([w, n]) => `<a href="#/e/${encodeURIComponent(w.id)}" class="cw"><span>${esc(w.name)}</span><span class="it" style="color:${E.SOFT}">${n}</span></a>`).join("")}</div>` : "";
  const verses = P.verses.map((vs, i) => `<div class="verse"><h4>verse ${i + 1} · bars ${vs.piece.from}–${vs.piece.to}</h4>${E.lineStrip(v, vs.piece.from, vs.piece.to, PHONE ? W - 32 : 500, 14, true)}<p>${rich(vs.piece.text)}</p></div>`).join("");
  const versesH = `<div class="sc" style="font-size:13px;margin:0 0 10px">The story so far, in verses</div>${verses || `<p class="it">No verses are written for this part yet; its notes above are the story so far.</p>`}
    ${P.loose.length && P.verses.length ? `<p class="it" style="color:${E.SOFT};font-size:15px">${P.loose.length} later note${P.loose.length === 1 ? " is" : "s are"} not in a verse yet; the latest are numbered on the line.</p>` : ""}`;
  if (PHONE) {
    page.innerHTML = `<div class="scroll" style="padding-bottom:90px"><div style="position:relative;height:${tailY + 30}px">${head}<svg width="${W}" height="${tailY + 30}" style="position:absolute;left:0;top:0;pointer-events:none">${DEFS}${o.join("")}</svg></div>
      <div style="padding:0 16px">${lyrics}${concertH}${versesH}</div></div>`;
  } else {
    page.innerHTML = `${head}<svg width="${W}" height="${tailY + 30}" style="position:absolute;left:0;top:0;pointer-events:none">${DEFS}${o.join("")}</svg>
      <div style="position:absolute;left:${lx}px;width:${lw}px;top:${tailY + 28}px;bottom:0;overflow:auto">${lyrics}${concertH}</div>
      <div id="verses" style="position:absolute;left:880px;right:56px;top:96px;bottom:0;overflow:auto;padding-bottom:30px">${versesH}</div>`;
  }
  pageState.after = () => {
    const vc = page.querySelector("#verses");
    if (vc) vc.scrollTop = vc.scrollHeight;
  };
}

// ===== the list of parts, with find =====
function partsPage(page, q0 = "") {
  const groups = KINDS.map((kind) => ({ kind, vs: [...M.voices.values()].filter((v) => v.kind === kind && v.first != null).sort((a, b) => b.last - a.last || b.w - a.w) })).filter((g) => g.vs.length);
  const sw = PHONE ? 112 : 300;
  const row = (v) => `<a class="prow" href="#/e/${encodeURIComponent(v.id)}" data-v="${esc(v.id)}" data-n="${esc([v.name, ...v.e.aliases.map((a) => a.name)].join(" | ").toLowerCase())}">
      <div class="pn"><div class="nmx">${esc(v.name)}</div><div class="it meta2">last heard bar ${v.last}</div></div>
      <span class="dyn">${v.dyn}</span>${E.lineStrip(v, FIRST, pos, sw, 16)}</a>`;
  page.innerHTML = `<div class="scroll"><div class="col">
    <div class="sc" style="font-size:12.5px">${esc(man.title)} · to bar ${pos}</div>
    <h1 class="ttl" style="font-weight:400;font-size:32px;margin:2px 0 6px">Parts</h1>
    <input class="find big" id="pfind" placeholder="find a part by name" aria-label="Find a part by name" autocomplete="off" value="${esc(q0)}">
    <div class="it meta2" style="margin:8px 0 2px">most recently heard first · each strip is bars ${FIRST}–${pos}; pale stretches are not written yet</div>
    ${groups.map((g) => `<section data-kind="${g.kind}"><div class="sc ghd">${KIND_MANY[g.kind]} <span style="color:${E.SOFT}">${g.vs.length}</span></div>${g.vs.slice(0, 40).map(row).join("")}${g.vs.length > 40 ? `<div class="more" data-more="${g.kind}">${g.vs.slice(40).map(row).join("")}</div>` : ""}</section>`).join("")}
  </div></div>`;
  const inp = page.querySelector("#pfind");
  const filter = () => {
    const q = inp.value.trim().toLowerCase();
    page.querySelectorAll(".more").forEach((m) => { m.style.display = q ? "block" : "none"; });
    page.querySelectorAll(".prow").forEach((el) => { el.style.display = !q || el.dataset.n.includes(q) ? "" : "none"; });
    page.querySelectorAll("section").forEach((sec) => { sec.style.display = [...sec.querySelectorAll(".prow")].some((el) => el.style.display !== "none") ? "" : "none"; });
  };
  inp.addEventListener("input", filter);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { const f = [...page.querySelectorAll(".prow")].find((el) => el.style.display !== "none"); if (f) location.hash = f.getAttribute("href"); } });
  filter();
  pageState.after = () => { if (!STILL && !PHONE) inp.focus(); };
}

// ===== a reader with no chapter yet =====
function onboarding(page) {
  // a blank full score: one staff for every kind of thing, ruled bars with nothing in them yet, and the final
  // double bar waiting, circled in pencil, for the reader's chapter
  const o = [];
  const x0 = PHONE ? 96 : 250, x1 = W - (PHONE ? 30 : 250);
  const s = PHONE ? 4.2 : 6.2;
  let y = PHONE ? 176 : 196;
  const rows = KINDS.map((kind) => ({ kind, clef: CLEF[kind] }));
  const geo = [];
  for (const r of rows) {
    if (r.clef === "X") { const yl = y + 2.2 * s; geo.push({ ...r, yt: yl - s, yb: yl + s, yl }); y += 4.6 * s; }
    else { const yt = y + 1.6 * s, yb = yt + 4 * s; geo.push({ ...r, yt, yb }); y = yb + 1.6 * s; }
  }
  const nb = PHONE ? 6 : 12;
  const bw = (x1 - x0) / nb;
  for (const g of geo) {
    if (g.clef === "X") { E.line(o, x0 - 2.4 * s, g.yl, x1, g.yl, 0.9); E.clef(o, "X", x0 - 2.4 * s, g.yl, s * 0.8); }
    else { for (let i = 0; i < 5; i++) E.line(o, x0 - 3.6 * s, g.yb - i * s, x1, g.yb - i * s, 0.9); E.clef(o, g.clef, x0 - 3.4 * s, g.yb, s * 0.92); }
    const ym = g.clef === "X" ? g.yl : g.yb - 2 * s;
    E.txt(o, x0 - 3.6 * s - (PHONE ? 14 : 20), ym + 5, `<tspan font-style="italic">${KIND_MANY[g.kind]}</tspan>`, `text-anchor="end" font-size="${PHONE ? 13 : 16}"`);
    for (let b = 1; b < nb; b++) E.line(o, x0 + b * bw, g.yt, x0 + b * bw, g.yb, 0.7, "#9a917d");
  }
  const top = geo[0].yt, bot = geo[geo.length - 1].yb;
  // bracket and the waiting final barline
  o.push(`<rect x="${f1(x0 - (PHONE ? 3.6 : 3.6) * s - (PHONE ? 6 : 8))}" y="${f1(top)}" width="${PHONE ? 3 : 4}" height="${f1(bot - top)}"/>`);
  E.line(o, x1 - s * 0.9, top, x1 - s * 0.9, bot, 0.9, E.INK);
  o.push(`<rect x="${f1(x1 - s * 0.45)}" y="${f1(top)}" width="${f1(s * 0.6)}" height="${f1(bot - top)}"/>`);
  const cy = top - (PHONE ? 26 : 34);
  o.push(`<ellipse cx="${f1(x1 - 4)}" cy="${f1(cy)}" rx="${PHONE ? 22 : 30}" ry="${PHONE ? 16 : 22}" fill="none" stroke="${BLUE}" stroke-width="2" stroke-dasharray="5 5" filter="url(#pencil)"/>`);
  E.txt(o, x1 - 4, cy + (PHONE ? 7 : 9), "?", `text-anchor="middle" font-family="Fraunces" font-style="italic" font-size="${PHONE ? 22 : 28}" fill="${BLUE}"`);
  E.txt(o, x1 - (PHONE ? 34 : 46), cy + 5, "your chapter", `text-anchor="end" font-family="Fraunces" font-style="italic" font-size="${PHONE ? 14 : 17}" fill="${BLUE}"`);
  E.txt(o, x0 + 2, top - 8, "1", `font-size="${PHONE ? 12 : 14}" font-style="italic" fill="#4a443a"`);
  const lx = PHONE ? 16 : 56;
  page.innerHTML = `<svg width="${W}" height="${H}" style="position:absolute;left:0;top:0">${DEFS}${o.join("")}</svg>
    <div class="hd" style="left:${lx}px;right:${PHONE ? 16 : 56}px;top:${PHONE ? 14 : 24}px">
      <div class="sc" style="font-size:13px">Full score · ${esc(man.title)}${PHONE ? "" : ` <span class="it" style="font-variant:normal;letter-spacing:0;color:${E.SOFT}">· ${esc(man.author ?? "")}</span>`}</div>
      <h1 class="ttl" style="font-weight:400;font-size:${PHONE ? 30 : 42}px;margin:2px 0 6px;line-height:1.1">Your score is blank.</h1>
      <p style="font-size:${PHONE ? 16 : 18}px;max-width:44em;margin:0">One bar per chapter, written only as far as you have read: everyone and everything you have met gets a line, every fact a note.${PHONE ? "" : " Nothing after your chapter is downloaded."}</p></div>
    <div class="hd" style="left:${PHONE ? 16 : x0}px;right:${PHONE ? 16 : 250}px;top:${f1(bot + (PHONE ? 22 : 34))}px">${bookmarkForm(1)}</div>`;
}
function bookmarkForm(n) {
  return `<form class="bmf" data-form="bookmark"><label style="font-size:18px">Last chapter you finished <span class="it" style="color:${E.SOFT}">(of ${TOTAL})</span></label>
    <div class="bmrow"><button type="button" class="btn sq" data-step="-1" aria-label="One chapter back">−</button>
    <input name="n" type="number" inputmode="numeric" min="${FIRST}" max="${TOTAL}" value="${n}" class="num-in" aria-label="Chapter">
    <button type="button" class="btn sq" data-step="1" aria-label="One chapter on">+</button>
    <button class="btn dark" type="submit">Engrave to here</button></div>
    <input name="r" type="range" min="${FIRST}" max="${TOTAL}" value="${n}" aria-label="Chapter slider" style="width:100%;margin-top:14px"></form>`;
}
function openBookmark() {
  closeSheet();
  const d = document.createElement("div");
  d.id = "sheet";
  d.innerHTML = `<div class="sheet-in"><div class="sc" style="font-size:13px">Move your bookmark</div><p class="it" style="margin:4px 0 12px;font-size:16px">The score is re-engraved to the chapter you set: forward, the pen writes on; back, the later bars are taken away.</p>${bookmarkForm(pos)}<button class="btn ghost" data-act="close" style="margin-top:12px">Cancel</button></div>`;
  document.body.appendChild(d);
}
function closeSheet() { document.getElementById("sheet")?.remove(); }
async function setPos(n) {
  if (!Number.isInteger(n) || n < FIRST || n > TOTAL) return;
  const old = pos;
  position.set(SID, n);
  closeSheet();
  await load(n);
  renderChrome();
  if (location.hash && location.hash !== "#/" && parse().name !== "score") location.hash = "#/";
  await go({ name: "score", depth: 0 }, { dir: 0, engraveFrom: old == null ? FIRST : n > old ? old : null });
}

// ---------- events ----------
function renderChrome() {
  app.querySelector("#chrome").innerHTML = chrome();
  const f = app.querySelector("#find");
  if (!f) return;
  const box = app.querySelector("#finds");
  const list = () => {
    const q = f.value.trim().toLowerCase();
    if (!q) { box.innerHTML = ""; return []; }
    const hits = [...M.voices.values()].filter((v) => v.first != null && [v.name, ...v.e.aliases.map((a) => a.name)].some((n) => n.toLowerCase().includes(q))).sort((a, b) => b.w - a.w).slice(0, 8);
    box.innerHTML = hits.map((v) => `<a href="#/e/${encodeURIComponent(v.id)}"><span>${esc(v.name)}</span><span class="it" style="color:${E.SOFT}">${KIND_ONE[v.kind]} · bar ${v.last}</span></a>`).join("") || `<div class="it" style="padding:8px 12px;color:${E.SOFT}">no part by that name in your score</div>`;
    return hits;
  };
  f.addEventListener("input", list);
  f.addEventListener("keydown", (e) => { if (e.key === "Enter") { const h = list(); if (h[0]) { location.hash = `#/e/${encodeURIComponent(h[0].id)}`; f.value = ""; box.innerHTML = ""; f.blur(); } } if (e.key === "Escape") { f.value = ""; box.innerHTML = ""; } });
}
document.addEventListener("click", (ev) => {
  const t = ev.target;
  const act = t.closest?.("[data-act]")?.dataset.act;
  if (act === "bookmark") { openBookmark(); return; }
  if (act === "close") { closeSheet(); return; }
  if (act === "play") {
    if (curRoute?.name !== "bars" || !pageState.seq) {
      const after = () => startPlay(true);
      location.hash = `#/ch/${M.lastBar ?? pos}`;
      pendingAfter = after;
      A.wake();
    } else startPlay(true);
    return;
  }
  const step = t.closest?.("[data-step]");
  if (step) { const f = step.closest("form"); const n = Math.max(FIRST, Math.min(TOTAL, Number(f.n.value) + Number(step.dataset.step))); f.n.value = n; f.r.value = n; return; }
  const hit = t.closest?.(".hit");
  if (hit) {
    if (hit.dataset.v) { location.hash = `#/e/${encodeURIComponent(hit.dataset.v)}`; return; }
    if (hit.dataset.k != null && curRoute?.name === "bars") { stopPlay(); const b = pageState.seq.find((x) => x.ch === Number(hit.dataset.ch) && x.k === Number(hit.dataset.k)); selectBeat(b); return; }
    if (hit.dataset.ch) { location.hash = `#/ch/${hit.dataset.ch}${hit.dataset.focus ? `?v=${encodeURIComponent(hit.dataset.focus)}` : ""}`; }
  }
});
document.addEventListener("input", (ev) => {
  const f = ev.target.closest?.("form[data-form=bookmark]");
  if (!f) return;
  if (ev.target.name === "r") f.n.value = ev.target.value;
  if (ev.target.name === "n") f.r.value = ev.target.value;
});
document.addEventListener("submit", (ev) => {
  const f = ev.target.closest?.("form[data-form=bookmark]");
  if (!f) return;
  ev.preventDefault();
  setPos(Number.parseInt(f.n.value, 10));
});
let pendingAfter = null;
let lastDepth = 0;
addEventListener("hashchange", async () => {
  const r = parse();
  const dir = r.depth > lastDepth ? 1 : r.depth < lastDepth ? -1 : 1;
  lastDepth = r.depth;
  await go(r, { dir });
  if (pendingAfter) { const f = pendingAfter; pendingAfter = null; f(); }
});

// ---------- start ----------
app.innerHTML = `<main id="stage"></main><div id="chrome"></div>`;
await document.fonts.ready;
if (pos != null) await load(pos);
renderChrome();
let first = parse();
if (FRAME === 1) first = { name: "score", depth: 0 };
if (FRAME === 2) first = { name: "bars", n: pos, depth: 2 };
if (FRAME === 3 && solo) first = { name: "part", id: solo.id, depth: 2 };
if (FRAME === 4) first = { name: "parts", q: solo ? solo.name.slice(0, 3) : "", depth: 1 };
if (PLAY === "play") first = { name: "bars", n: pos, depth: 2 };
if (PLAY === "engrave" || PLAY === "solo") first = { name: "score", depth: 0 };
lastDepth = first.depth;
await go(first, { engraveFrom: PLAY === "engrave" ? FIRST : null });
if (FRAME === 2) selectBeat(pageState.sel, { playhead: true });
if (FRAME === 4 && solo) {
  const el = curPage.querySelector(`.prow[data-v="${solo.id}"]`);
  el?.classList.add("touched");
}
ready();
if (PLAY === "play" && pos != null) startPlay(false);
if (PLAY === "solo" && solo) {
  const row = curPage.querySelector(`.hit[data-v="${solo.id}"]`);
  if (row && !RM) row.setAttribute("fill", "rgba(31,79,209,.14)");
  setTimeout(() => { location.hash = `#/e/${encodeURIComponent(solo.id)}`; }, 350);
}
