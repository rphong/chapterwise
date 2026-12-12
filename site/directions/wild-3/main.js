// Fine Print: a concept sketch. Everything the reader knows fills exactly one screen, set as fine as it has
// to be; the print grows wherever the thumb is. All data comes through core/wiki.js. No clock, no randomness.
import { weight, synopsisFor, renderRefs, rangeText, REF } from "../../core/gate.js";
import { Wiki, position } from "../../core/wiki.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || "lotm";
const FRAME = qs.has("frame") ? Number.parseInt(qs.get("frame"), 10) || 1 : 0;
const W = innerWidth, H = innerHeight, PHONE = W < 600;
const PAD = PHONE ? 12 : 30, TOP = PHONE ? 10 : 22, FOOT = PHONE ? 26 : 32;
const THUMB = PHONE ? [70, 100] : [84, 120];
const stage = document.getElementById("stage");
document.documentElement.style.setProperty("--pad", `${PAD}px`);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plain = (t, v) => String(t).replace(REF, (m, id, lab) => lab ?? v.entities.get(id)?.name ?? id.replace(/-/g, " "));
const el = (tag, cls, html) => { const d = document.createElement(tag); if (cls) d.className = cls; if (html != null) d.innerHTML = html; return d; };

// Optical-size steps: each name is measured once per step, at 100 px; width scales with size inside a step.
const OPSZ = [9, 14, 24, 40, 72, 144];
const opszFor = (s) => OPSZ.reduce((a, b) => (Math.abs(Math.log(b / s)) < Math.abs(Math.log(a / s)) ? b : a));
const fv = (o, wg) => `font-variation-settings:"opsz" ${o},"wght" ${wg};font-weight:${Math.round(wg)}`;

function measure(items) {
  const box = el("div");
  box.style.cssText = "position:absolute;left:-99999px;top:0;visibility:hidden";
  const spans = [];
  for (const it of items) {
    it.w = {};
    for (const o of OPSZ) {
      const sp = el("span", "n");
      sp.style.cssText = `font-size:100px;${fv(o, it.wg)}`;
      sp.textContent = it.name;
      box.appendChild(sp);
      spans.push([it, o, sp]);
    }
  }
  stage.appendChild(box);
  for (const [it, o, sp] of spans) it.w[o] = sp.getBoundingClientRect().width / 100;
  box.remove();
}

// Where the baseline sits inside a line-height:1 box, as a fraction of the font size.
function baselineFrac() {
  const d = el("div", null, 'Hg<span style="display:inline-block;width:1px;height:0;vertical-align:baseline"></span>');
  d.style.cssText = 'position:absolute;visibility:hidden;font:100px/1 "Fraunces",serif';
  stage.appendChild(d);
  const f = (d.lastChild.getBoundingClientRect().top - d.getBoundingClientRect().top) / 100;
  d.remove();
  return f;
}
let BF = 0.8;

// People met, alphabetical, weight of type = how much the reader knows.
function people(view) {
  const list = [...view.entities.values()].filter((e) => e.type === "character")
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const max = Math.max(...list.map(weight));
  const items = list.map((e) => ({ e, name: e.name, wg: 240 + 660 * (Math.log1p(weight(e)) / Math.log1p(max)) }));
  measure(items);
  return items;
}

// The swell: size grows toward the selected entry, by distance in reading order.
const SWELL = 2.3, SIGMA = PHONE ? 3.6 : 6, GAP = 0.34, LH = 0.96;
const sizeOf = (i, sel, b) => (sel < 0 ? b : b * (1 + SWELL * Math.exp(-(((i - sel) / SIGMA) ** 2))));

function flow(items, sel, b, availW) {
  const lines = [];
  let cur = [], x = 0;
  const push = () => { if (cur.length) lines.push(cur); cur = []; x = 0; };
  items.forEach((it, i) => {
    if (i === sel) { push(); lines.push("band"); return; }
    // a name never runs past the edge: one that would is set finer, alone
    let s = sizeOf(i, sel, b), o = opszFor(s);
    if (it.w[o] * s > availW) { s = availW / it.w[o] * 0.995; o = opszFor(s); }
    const w = it.w[o] * s, gap = GAP * s;
    if (cur.length && x + gap + w > availW) push();
    x += (cur.length ? gap : 0) + w;
    cur.push({ it, i, s, o, w, gap });
  });
  push();
  return lines;
}
const heightOf = (lines, bandH) => lines.reduce((h, l) => h + (l === "band" ? bandH : Math.max(...l.map((t) => t.s)) * LH), 0);

// The one line on who someone is: the role (else first fact), to its first clause.
function whoLine(e, view) {
  const f = e.slots.get("role") ?? e.slots.get("status") ?? e.facts[0];
  let t = plain(f?.text ?? "", view).split(/;\s|\s—\s/)[0].replace(/\.$/, "");
  if (t.length > 120) t = `${t.slice(0, 117).replace(/\s\S*$/, "")}…`;
  return t;
}

function band(it, view) {
  const e = it.e;
  const S = Math.min(PHONE ? 64 : 132, ((W - 2 * PAD - THUMB[0] * 0.7) / it.w[144]) * 0.98);
  const b = el("div", "band");
  b.innerHTML = `<div class="nm n" style="position:static;font-size:${S}px;${fv(144, Math.max(640, it.wg))};line-height:.98;letter-spacing:-.015em">${esc(e.name)}</div>
    <div class="who" style="font-size:${PHONE ? 15 : 22}px">${esc(whoLine(e, view))}.</div>
    <div class="meta" style="font-size:${PHONE ? 9 : 11}px">met in chapter ${e.intro} &middot; last in the story chapter ${e.lastSeen} &middot; lift to open</div>`;
  b.style.cssText = `padding:${PHONE ? 10 : 16}px ${PAD + THUMB[0] * 0.75}px ${PHONE ? 10 : 16}px ${PAD}px;visibility:hidden`;
  for (const c of b.children) c.style.position = "static";
  b.querySelector(".who").style.margin = `${PHONE ? 4 : 6}px 0 ${PHONE ? 6 : 8}px`;
  stage.appendChild(b);
  return { node: b, h: b.getBoundingClientRect().height, S };
}

function footer(left, right) {
  const f = el("div", "foot", `<span>${left}</span><span>${right}</span>`);
  f.style.height = `${FOOT}px`;
  f.style.alignItems = "center";
  f.style.borderTop = "2px solid var(--ink)";
  stage.appendChild(f);
}

function thumb(x, y, cls, label) {
  const t = el("div", `thumb ${cls}`, label ? `<i>${label}</i>` : "");
  t.style.cssText = `width:${THUMB[0]}px;height:${THUMB[1]}px;left:${x - THUMB[0] / 2}px;top:${y - THUMB[1] / 2}px`;
  stage.appendChild(t);
  return t;
}

// Set the wall: one base size by bisection so the wall ends exactly at the bottom edge.
function wall(items, sel, view) {
  const availW = W - 2 * PAD, availH = H - TOP - FOOT - (PHONE ? 6 : 10);
  const bd = sel >= 0 ? band(items[sel], view) : { h: 0 };
  let lo = 2, hi = 400;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    if (heightOf(flow(items, sel, mid, availW), bd.h) <= availH) lo = mid; else hi = mid;
  }
  const b = lo, lines = flow(items, sel, b, availW);
  const slack = (availH - heightOf(lines, bd.h)) / Math.max(1, lines.length - 1);
  let y = TOP, bandY = 0;
  lines.forEach((l, li) => {
    if (l === "band") {
      bd.node.style.top = `${y}px`;
      bd.node.style.visibility = "visible";
      bandY = y;
      y += bd.h + slack;
      return;
    }
    const maxS = Math.max(...l.map((t) => t.s)), base = y + BF * maxS;
    const natural = l.reduce((a, t, j) => a + t.w + (j ? t.gap : 0), 0);
    const last = li === lines.length - 1 || lines[li + 1] === "band";
    let extra = l.length > 1 ? (availW - natural) / (l.length - 1) : 0;
    if (last || extra > 1.2 * maxS) extra = l.length > 1 && !last ? Math.min(extra, 1.2 * maxS) : 0;
    let x = PAD;
    l.forEach((t, j) => {
      if (j) {
        const g = t.gap + extra, d = Math.max(2, 0.12 * Math.min(t.s, l[j - 1].s));
        const dot = el("div", "dot");
        dot.style.cssText = `width:${d}px;height:${d}px;left:${x + g / 2 - d / 2}px;top:${base - 0.3 * Math.min(t.s, l[j - 1].s) - d / 2}px`;
        stage.appendChild(dot);
        x += g;
      }
      const sp = el("span", "n");
      sp.textContent = t.it.name;
      sp.dataset.i = t.i;
      sp.style.cssText = `left:${x}px;top:${base - BF * t.s}px;font-size:${t.s}px;${fv(t.o, t.it.wg)}`;
      stage.appendChild(sp);
      x += t.w;
    });
    y += maxS * LH + slack;
  });
  return { b, bandY, bandH: bd.h, S: bd.S };
}

// The slab: one person fills the screen; newest stretch largest, older stretches finer. Fitted on one unit.
function stretchesOf(e, view) {
  const { pieces, uncovered } = synopsisFor(e);
  const rows = pieces.map((p) => ({ from: p.from, to: p.to, text: p.text }));
  if (uncovered.length) {
    const chs = uncovered.map((f) => f.chapter);
    rows.push({ from: Math.min(...chs), to: Math.max(...chs), text: uncovered.map((f) => f.text).join(" "), facts: true });
  }
  rows.sort((a, b) => a.from - b.from);
  // Unwritten stretches of the wiki that fall after this person was met, stated plainly.
  const gaps = rangeText(view.missing.filter((c) => c > e.intro)).split(", ").filter(Boolean);
  return { rows, gaps };
}
const link = (e, label) => `<a href="#${esc(e.id)}">${esc(label)}</a>`;
const rich = (t, view) => renderRefs(t, view, link, esc);

function fit(node, availH, lo = 4, hi = 200) {
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    node.style.fontSize = `${mid}px`;
    if (node.getBoundingClientRect().height <= availH) lo = mid; else hi = mid;
  }
  node.style.fontSize = `${lo}px`;
  return lo;
}

function slab(it, view) {
  const e = it.e;
  const { rows, gaps } = stretchesOf(e, view);
  const standing = ["role", "status", "location", "affiliation", "sequence"].map((k) => [k, e.slots.get(k)]).filter(([, f]) => f);
  const n = rows.length;
  const s = el("div");
  s.id = "slab";
  let html = `<h1>${esc(e.name)}</h1>`;
  html += `<div class="stand" style="font-size:.86em">${standing.map(([k, f]) => `<span>${k}</span>${rich(f.text, view)}`).join(" ")}</div><div class="rule"></div>`;
  const gapRow = (g) => `<div class="gap">Chapters ${g}: not written yet</div>`;
  const gapStart = (g) => Number.parseInt(g, 10);
  let gi = 0;
  rows.forEach((r, j) => {
    while (gi < gaps.length && gapStart(gaps[gi]) < r.from) html += gapRow(gaps[gi++]);
    const k = 0.8 ** (n - 1 - j);
    html += `<div class="st${j === n - 1 ? " new" : ""}" style="font-size:${k}em" data-j="${j}"><div class="ch">${r.from === r.to ? r.from : `${r.from}–${r.to}`}</div><p>${rich(r.text, view)}</p></div>`;
  });
  while (gi < gaps.length) html += gapRow(gaps[gi++]);
  s.innerHTML = html;
  s.style.top = `${TOP}px`;
  stage.appendChild(s);
  const h1 = s.querySelector("h1");
  const availH = H - TOP - FOOT - (PHONE ? 6 : 10);
  // the name is capped to the width; everything else is fitted on one unit
  h1.style.cssText = `font-size:3.2em;${fv(144, 800)}`;
  const u = fit(s, availH);
  const cap = (W - 2 * PAD - (PHONE ? THUMB[0] * 0.4 : 0)) / (it.w[144] * 1.1);
  if (u * 3.2 > cap) { h1.style.fontSize = `${cap}px`; fit(s, availH); }
  return { s, rows };
}

function one(e, r, view) {
  const d = el("div");
  d.id = "one";
  d.innerHTML = `<div class="hd" style="font-size:.42em"><span>${esc(e.name)}</span><span>chapters ${r.from}–${r.to}</span></div><p>${rich(r.text, view)}</p>`;
  d.style.top = `${TOP}px`;
  stage.appendChild(d);
  fit(d, H - TOP - FOOT - (PHONE ? 6 : 10), 4, 160);
  return d;
}

// ---- frames ----
const wiki = new Wiki("../../data");
async function main() {
  await wiki.open(SID);
  const m = wiki.manifest;
  const pos = position.get(SID) ?? m.extracted_through;
  await Promise.all(['700 40px "Fraunces"', '400 20px "Newsreader"', 'italic 400 20px "Newsreader"'].map((f) => document.fonts.load(f)));
  BF = baselineFrac();
  const view = await wiki.at(pos);
  const items = people(view);
  // The person named by rule: the one the reader knows most about among those the wiki has not mentioned
  // for 100 chapters.
  const quiet = items.filter((it) => pos - it.e.lastSeen >= 100).sort((a, b) => weight(b.e) - weight(a.e));
  const pick = quiet[0] ?? items[0];
  const sel = items.indexOf(pick);
  const title = esc(m.title);
  const foot = (n, at) => footer(
    PHONE ? `<b>${n}</b>&nbsp;people &middot; ch.&nbsp;${at}` : `${title} &middot; <b>${n}</b> people met by chapter ${at} of ${m.last_chapter}`,
    `<b>people</b>&nbsp;&middot; places &middot; things`);
  const thumbX = W - THUMB[0] * 0.28;

  const frame = FRAME || 1;
  if (frame === 1) {
    const w = wall(items, sel, view);
    foot(items.length, pos);
    thumb(thumbX, w.bandY + w.S * 0.62 + (PHONE ? 10 : 16), "on-ink", "thumb");
  } else if (frame === 2) {
    slab(pick, view);
    foot(items.length, pos);
    thumb(thumbX, H * 0.55, "lifted", "lifted");
  } else if (frame === 3) {
    const { rows } = stretchesOf(pick.e, view);
    const r = rows[0];
    one(pick.e, r, view);
    foot(items.length, pos);
    thumb(thumbX, H * 0.3, "", "thumb");
  } else if (frame === 4) {
    const v12 = await wiki.at(Math.min(12, pos));
    const it12 = people(v12);
    wall(it12, -1, v12);
    foot(it12.length, v12.pos);
  }
  if (!FRAME) live(items, view, pos, foot, thumbX);
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
}

// Live (no ?frame): the thumb picks by height on the wall; lift opens the slab; a stretch fills the screen.
function live(items, view, pos, foot, thumbX) {
  let state = "wall", cur = -1;
  const clear = () => { stage.innerHTML = ""; };
  const atY = (y) => Math.max(0, Math.min(items.length - 1, Math.round(((y - TOP) / (H - TOP - FOOT)) * (items.length - 1))));
  const drawWall = (i) => { clear(); const w = wall(items, i, view); foot(items.length, pos); thumb(thumbX, w.bandY + w.S * 0.62, "on-ink", ""); };
  addEventListener("pointermove", (ev) => {
    if (state !== "wall" || (ev.pointerType === "touch" && !ev.buttons) ) return;
    const i = atY(ev.clientY);
    if (i !== cur) { cur = i; drawWall(i); }
  });
  addEventListener("pointerup", (ev) => {
    if (state === "wall" && cur >= 0) { state = "slab"; clear(); slab(items[cur], view); foot(items.length, pos); return; }
    if (state === "slab") {
      const st = ev.target.closest?.(".st");
      if (st) { state = "one"; clear(); one(items[cur].e, stretchesOf(items[cur].e, view).rows[+st.dataset.j], view); foot(items.length, pos); }
      else { state = "wall"; drawWall(cur); }
      return;
    }
    if (state === "one") { state = "slab"; clear(); slab(items[cur], view); foot(items.length, pos); }
  });
  addEventListener("click", (ev) => { if (ev.target.closest?.("a")) ev.preventDefault(); });
}

main().catch((err) => {
  stage.textContent = String(err);
  document.documentElement.dataset.cwReady = "1";
});
