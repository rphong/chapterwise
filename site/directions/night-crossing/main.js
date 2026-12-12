// Night Crossing (sketch). The wiki's unwritten stretch is a river; names written on both banks carry you over.
// Everything below is computed from the reader's view through core/wiki.js: the stretch, the ten written
// chapters on each bank, who is written on both, and the two passages each crossing joins.
import { Wiki, position } from "../../core/wiki.js";
import { renderRefs, synopsisFor, weight, REF } from "../../core/gate.js";
import { makeScene, paintHarbour, letter, project } from "./scene.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || "lotm";
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 2;
const MIRROR = qs.get("mirror") === "1";
const W = innerWidth, H = innerHeight, PHONE = W < 700;
const DPR = Math.min(devicePixelRatio || 1, 2);
const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const span = (a, b) => (a === b ? `${a}` : `${a}–${b}`);

const wiki = new Wiki("../../data");
const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));

// ---------- the view's facts ----------
function runsOf(text, view, sel) {
  // [{text, hl, id}] with [[id|label]] resolved; the crossing name is marked wherever it is written
  const names = sel ? [sel.name, ...sel.aliases.map((a) => a.name)].filter((n) => n.length > 3).sort((a, b) => b.length - a.length) : [];
  const out = [];
  const plainRuns = (s) => {
    if (!names.length) { out.push({ text: s }); return; }
    const re = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
    s.split(re).forEach((part, i) => { if (part) out.push({ text: part, hl: i % 2 === 1 }); });
  };
  let last = 0;
  for (const m of String(text).matchAll(REF)) {
    plainRuns(text.slice(last, m.index));
    const e = view.entities.get(m[1]);
    out.push({ text: m[2] ?? (e ? e.name : m[1].replace(/-/g, " ")), id: e ? e.id : null, hl: sel && m[1] === sel.id });
    last = m.index + m[0].length;
  }
  plainRuns(String(text).slice(last));
  return out;
}
const htmlOf = (runs) => runs.map((r) => {
  const t = esc(r.text);
  if (r.id) return `<a class="ref${r.hl ? " nm" : ""}" href="#/e/${esc(r.id)}">${t}</a>`;
  return r.hl ? `<span class="nm">${t}</span>` : t;
}).join("");
const rich = (t, view) => renderRefs(t, view, (x, label) => `<a class="ref" href="#/e/${esc(x.id)}">${esc(label ?? x.name)}</a>`, esc);

// The largest unwritten stretch with written chapters on both sides.
function holeOf(view) {
  const runs = [];
  for (const c of view.missing) {
    const r = runs[runs.length - 1];
    if (r && c === r[1] + 1) r[1] = c; else runs.push([c, c]);
  }
  const written = [...view.byChapter.keys()];
  const inner = runs.filter(([a, b]) => written.some((c) => c < a) && written.some((c) => c > b));
  return inner.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))[0] ?? null;
}

// One end of a crossing: the passage in that chapter that names the person, as the wiki wrote it.
function passage(view, e, ch, end) {
  const own = e.facts.filter((f) => f.chapter === ch);
  const men = e.mentions.filter((f) => f.chapter === ch);
  const rec = view.byChapter.get(ch);
  const pick = (l) => (end === "last" ? l[l.length - 1] : l[0]);
  if (own.length) return { ch, title: rec.title, kind: "fact", text: pick(own).text, id: pick(own).id };
  if (men.length) return { ch, title: rec.title, kind: "mention", text: pick(men).text, id: pick(men).id };
  return { ch, title: rec.title, kind: "summary", text: rec.summary, id: `summary ${ch}` };
}

function crossingsOf(view, hole) {
  const written = [...view.byChapter.keys()].sort((a, b) => a - b);
  const early = written.filter((c) => c < hole[0]).slice(-10);
  const late = written.filter((c) => c > hole[1]).slice(0, 10);
  const chars = [...view.entities.values()].filter((e) => e.type === "character");
  const on = (e, bank) => bank.some((c) => e.appearances.has(c));
  const E = chars.filter((e) => on(e, early)), L = chars.filter((e) => on(e, late));
  const both = E.filter((e) => on(e, late)).sort((a, b) => weight(b) - weight(a)).map((e) => {
    const ap = [...e.appearances];
    const a = Math.max(...ap.filter((c) => c < hole[0])), b = Math.min(...ap.filter((c) => c > hole[1]));
    return { e, early: passage(view, e, a, "last"), late: passage(view, e, b, "first") };
  });
  return { early, late, nEarly: E.length, nLate: L.length, both };
}

// ---------- drawing helpers ----------
function rangeCanvas(lines, dpr) {
  // centred lines [{text, size, font, color}] in lamplight with a dark halo (the frame 1 reflection)
  const m = document.createElement("canvas").getContext("2d");
  const pad = 16;
  let w = 0, h = pad;
  for (const l of lines) { m.font = `${l.font.replace("{s}", l.size)}`; w = Math.max(w, m.measureText(l.text).width); h += l.size * 1.25; }
  w += pad * 2; h += pad;
  const c = document.createElement("canvas"); c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr);
  const g = c.getContext("2d"); g.scale(dpr, dpr); g.textAlign = "center";
  for (const pass of [0, 0, 1]) {
    let y = pad;
    for (const l of lines) {
      g.font = l.font.replace("{s}", l.size);
      if (pass === 0) { g.shadowColor = "rgba(6,6,8,.95)"; g.shadowBlur = 12; g.fillStyle = "rgba(6,6,8,.85)"; } else { g.shadowBlur = 0; g.fillStyle = l.color; }
      g.fillText(l.text, w / 2, y + l.size * 0.95);
      y += l.size * 1.25;
    }
  }
  return { canvas: c, w, h, pad };
}

function tag(text, x, y, cls = "") {
  const t = document.createElement("div");
  t.className = `tag ${cls}`; t.textContent = text;
  t.style.left = `${Math.round(x)}px`; t.style.top = `${Math.round(y)}px`;
  $("#stage").append(t);
  return t;
}

// Facing one bank head-on (no pitch, no yaw but 0 or PI): the wall projects to an exact rectangle, so the DOM
// lettering sits precisely where the shader leaves the blind wall, and the reflection band mirrors it.
function facing({ f, cx, cy, yw, D, bank, wallEl, wallW, refl, gapPx, yL, seed, masts }) {
  const k = f / D, hc = (yw - cy) / k;
  const h = wallEl.offsetHeight;
  const x0 = Math.round(cx - wallW / 2), bottom = yw - gapPx;
  wallEl.style.left = `${x0}px`; wallEl.style.top = `${Math.round(bottom - h)}px`;
  const dRect = [(x0 - cx) / k, (x0 + wallW - cx) / k, gapPx / k, (gapPx + h) / k];
  const rRect = [-(refl.w / 2) / k, (refl.w / 2) / k, (gapPx - refl.pad) / k, (gapPx - refl.pad + refl.h) / k];
  if (refl.left) { rRect[0] = (x0 - refl.pad - cx) / k; rRect[1] = rRect[0] + refl.w / k; }
  const panel = { u0: Math.min(dRect[0], rRect[0]), u1: Math.max(dRect[1], rRect[1]), y0: dRect[2], y1: Math.max(dRect[3], rRect[3]) };
  const U = Math.ceil(Math.max(cx, W - cx) / k + 4);
  const Hs = Math.ceil(Math.max(yw / k + 3, panel.y1 + 9));
  const set = paintHarbour({ seed, U, Hs, panel, masts });
  const hl = hc * 0.45, Ld = (f * (hc - hl)) / (yL - cy);
  const sgn = bank === "L" ? 1 : -1; // wall L at z=-D (u = x); wall E at z=+D (u = -x)
  const p = {
    f, cx, cy, cam: [0, hc, 0], yaw: bank === "L" ? 0 : Math.PI, pitch: 0, D, U, Hs, hl, Ld, mirror: MIRROR,
    amp: 0.0034, fog: 0.0025,
    on: [0, 0, bank === "L" ? 1 : 0, bank === "E" ? 1 : 0],
  };
  p[bank === "L" ? "SetL" : "SetE"] = set.canvas;
  p[bank === "L" ? "TRL" : "TRE"] = refl.canvas;
  p[bank === "L" ? "RRL" : "RRE"] = rRect;
  p.lamps = set.lamps.map((L) => {
    const X = [sgn * L.u, L.y, -sgn * (D - 0.3)];
    const d = project(p, X), r = project(p, [X[0], -X[1], X[2]]);
    return d && r ? { d, r, s: k * 0.2 * L.s } : null;
  }).filter(Boolean);
  return { p, k, reflTop: yw + gapPx - refl.pad, reflBottom: yw + gapPx - refl.pad + refl.h, x0, wallTop: bottom - h };
}

// ---------- page ----------
async function main() {
  const m = await wiki.open(SID);
  $("#bk").textContent = m.title;
  const pos = position.get(SID);
  if (pos == null) {
    $("#pos").innerHTML = "";
    const n = $("#note");
    n.innerHTML = `<p>${esc(m.title)}</p><label>Last chapter you finished <input id="ci" type="number" min="1" max="${m.last_chapter}" inputmode="numeric"></label> <button class="btn" id="cg" type="button">Go</button>`;
    n.hidden = false;
    $("#cg").onclick = () => { const v = Number($("#ci").value); if (v >= 1) { position.set(SID, v); location.reload(); } };
    ready(); return;
  }
  $("#pos").innerHTML = `Finished <b>${pos}</b> <span>of ${m.last_chapter}</span>`;
  await Promise.all([document.fonts.load('400 24px "Old Standard TT"'), document.fonts.load('400 18px "IM Fell English SC"'), document.fonts.load('italic 400 18px "Newsreader"'), document.fonts.load('400 18px "IM Fell English"')]);
  const view = await wiki.at(pos);
  const hole = holeOf(view);
  if (!hole) { $("#stage").innerHTML = `<p class="gap" style="left:50%;top:50%">No unwritten stretch to cross at chapter ${pos}.</p>`; ready(); return; }
  const X = crossingsOf(view, hole);
  const pick = X.both.find((c) => c.e.id === (qs.get("e") || "gray-eyed-inspector")) ?? X.both[1] ?? X.both[0];
  const sel = pick.e;
  const then = await wiki.viewOf(SID, pick.early.ch);
  const nameThen = then.entities.get(sel.id)?.name ?? sel.name;
  window.__crossing = { hole, early: span(X.early[0], X.early.at(-1)), late: span(X.late[0], X.late.at(-1)), nEarly: X.nEarly, nLate: X.nLate, both: X.both.map((c) => `${c.e.name} ${c.early.ch}(${c.early.kind})->${c.late.ch}(${c.late.kind}) w${weight(c.e)}`) };

  const canvas = $("#river");
  const sc = makeScene(canvas, DPR);
  const stage = $("#stage");
  const holeText = `${span(hole[0], hole[1])} not written yet`;

  // the landing
  const land = $("#landing");
  const nameList = (on, only) => `<ul class="names">${X.both.filter((c) => !only || c === on).map((c) => `<li><button type="button" class="${c === on ? "on" : ""}"><span class="n">${esc(c.e.name)}</span><span class="c">${c.early.ch} · ${c.late.ch}</span></button></li>`).join("")}</ul>`;
  const latest = [...sel.facts].sort((a, b) => b.chapter - a.chapter || b.order - a.order).slice(0, 2);
  const factLine = (f, note) => `<p class="f"><b>Chapter ${f.chapter}${f.correctedBy ? ` <span class="corr">corrected in ${f.correctedBy.chapter}</span>` : ""}${note ? ` · ${note}` : ""}</b><span class="clip">${rich(f.text, view)}</span></p>`;

  const wall = document.createElement("div");
  wall.className = "wall";
  stage.append(wall);
  const gapPx = PHONE ? 10 : 14;
  let p, L;

  if (FRAME === 1 || FRAME === 2) {
    land.innerHTML = FRAME === 1
      ? `<p class="lbl">Written on both banks <span>${X.both.length} of ${X.nLate} characters in ${span(X.late[0], X.late.at(-1))} were also written in ${span(X.early[0], X.early.at(-1))}</span></p>${nameList(null)}`
      : (PHONE
        ? `<p class="lbl">Written on both banks</p>${nameList(pick, true)}<div class="sel"><div class="facts">${latest.map((f) => factLine(f, f.id === pick.late.id ? "on the wall above" : "")).join("")}</div><button class="btn" type="button">Story</button></div>`
        : `<p class="lbl">Written on both banks</p>${nameList(pick)}<div class="sel"><div class="facts">${latest.map((f) => factLine(f, f.id === pick.late.id ? "on the wall above" : "")).join("")}</div><button class="btn" type="button">Story</button></div>`);
  }

  if (FRAME === 1) {
    wall.classList.add("range");
    wall.innerHTML = `<span class="k">Chapters</span><span class="big">${span(X.late[0], X.late.at(-1))}</span><span class="sub">${X.nLate} characters written on this bank</span>`;
    const wallW = PHONE ? 300 : 460;
    wall.style.width = `${wallW}px`;
    const big = PHONE ? 42 : 64, sm = PHONE ? 14 : 17;
    const refl = rangeCanvas([
      { text: "Chapters", size: sm + 1, font: '400 {s}px "IM Fell English SC"', color: "#d8b98a" },
      { text: span(X.early[0], X.early.at(-1)), size: big, font: '400 {s}px "Old Standard TT"', color: "#fff1d6" },
      { text: `${X.nEarly} characters written on that bank`, size: sm, font: 'italic 400 {s}px "Newsreader"', color: "#e8d8b8" },
    ], DPR);
    const landH = land.offsetHeight;
    const yL = H - landH + 8;
    const L1 = PHONE ? { f: 640, cx: W / 2, cy: 200, yw: 268, D: 60 } : { f: 965, cx: W / 2, cy: 300, yw: 352, D: 64 };
    L = facing({ ...L1, bank: "L", wallEl: wall, wallW, refl, gapPx, yL, seed: 250 });
    p = L.p;
    tag("this bank", L.x0 - (PHONE ? 0 : 120), L.wallTop + (PHONE ? -18 : 6));
    tag("in the water: the other bank", L.x0 + (PHONE ? 0 : -120 - 90), L.reflBottom + 4, "water");
    const g = document.createElement("div");
    g.className = "gap";
    g.innerHTML = `<span class="r">Chapters ${span(hole[0], hole[1])}</span><span class="n">not written yet</span>`;
    g.style.left = `${W / 2}px`; g.style.top = `${Math.round((L.reflBottom + yL) / 2 + (PHONE ? 4 : 10))}px`;
    stage.append(g);
  }

  if (FRAME === 2 || FRAME === 4) {
    const near = FRAME === 2 ? pick.late : pick.early; // lettered on the wall (DOM)
    const far = FRAME === 2 ? pick.early : pick.late; // in the water (canvas, sampled by reflected rays)
    const head = (q) => `Chapter ${q.ch} · ${q.title}`;
    const storyW = FRAME === 4 && !PHONE ? 460 : 0;
    const sceneW = W - storyW;
    const wallW = PHONE ? W - 36 : Math.min(FRAME === 4 ? 740 : 1040, sceneW - 240);
    const size = PHONE ? 16 : (FRAME === 4 ? 21 : 24);
    wall.style.width = `${wallW}px`;
    wall.innerHTML = `${FRAME === 4 ? `<span class="hd">${esc(nameThen)} · the name in chapter ${near.ch}</span>` : ""}<span class="hd">${esc(head(near))}</span><p style="font-size:${size}px;line-height:1.36">${htmlOf(runsOf(near.text, view, sel))}</p>`;
    // the passage in the water: the whole of it on desktop; on the phone, the sentences that name the person
    let farText = far.text;
    if (PHONE && far.kind === "summary") {
      const sent = far.text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [far.text];
      const keep = sent.filter((s) => s.includes(`[[${sel.id}`));
      farText = (keep.length ? keep.join(" ") : sent[0]).trim() + (keep.length < sent.length ? " …" : "");
    }
    const rsize = PHONE ? 17 : (FRAME === 4 ? 23 : 21);
    const refl = letter(runsOf(farText, view, sel), { width: wallW, size: rsize, head: head(far), dpr: DPR * 1.25 });
    refl.left = true;
    if (FRAME === 4) {
      const st = $("#story");
      st.hidden = false;
      st.innerHTML = storyHTML(view, sel, hole, pick, latest, nameThen);
    }
    const landH = FRAME === 4 && PHONE ? 0 : land.offsetHeight;
    if (FRAME === 4) land.hidden = true;
    const yL = FRAME === 4 ? H + 40 : H - landH + 8;
    const cx = sceneW / 2;
    let geo;
    if (FRAME === 2) geo = PHONE ? { f: 650, cx, cy: 250, yw: 300, D: 40 } : { f: 965, cx, cy: 330, yw: 410, D: 40 };
    else geo = PHONE ? { f: 650, cx, cy: 290, yw: 372, D: 40 } : { f: 965, cx, cy: 380, yw: 470, D: 40 };
    L = facing({ ...geo, bank: FRAME === 2 ? "L" : "E", wallEl: wall, wallW, refl, gapPx, yL, seed: FRAME === 2 ? 250 : 89, masts: FRAME === 4 });
    p = L.p;
    if (FRAME === 4) p.Ld = 0;
    const wl = document.createElement("div");
    wl.className = "wl";
    wl.style.left = `${L.x0}px`; wl.style.width = `${wallW}px`; wl.style.top = `${geo.yw}px`;
    stage.append(wl);
    if (FRAME === 2) {
      const gr = document.createElement("div");
      gr.className = "grip";
      gr.innerHTML = PHONE ? `<i>⇣</i> Pull to cross to ${far.ch}` : `<i>⇣</i> Pull the waterline to cross to chapter ${far.ch}`;
      stage.append(gr);
      gr.style.left = `${Math.round(PHONE ? W - gr.offsetWidth - 10 : L.x0 + wallW - gr.offsetWidth + 40)}px`;
      gr.style.top = `${Math.round(PHONE ? L.reflBottom + 4 : geo.yw - 22)}px`;
      if (!PHONE) {
        tag(`this bank · chapter ${near.ch}`, L.x0 - 150, geo.yw - 24);
        tag(`the other bank · chapter ${far.ch}`, L.x0 - 150, geo.yw + 8, "water");
      }
    }
  }

  if (FRAME === 3) {
    // halfway: looking down the river, the bank left behind on the left, the bank ahead on the right
    land.innerHTML = `<p class="lbl">Crossing on ${esc(sel.name)} <span>from chapter ${pick.late.ch} to chapter ${pick.early.ch}</span></p>`;
    land.style.textAlign = "center";
    const tw = PHONE ? 300 : 560;
    const tA = letter(runsOf(pick.late.text, view, sel), { width: tw, size: 22, head: `Chapter ${pick.late.ch} · ${pick.late.title}`, dpr: 1.5 });
    const tB = letter(runsOf(pick.early.text, view, sel), { width: tw * 1.3, size: 22, head: `Chapter ${pick.early.ch} · ${pick.early.title}`, dpr: 1.5 });
    const D = PHONE ? 9 : 12, wU = 26;
    const rect = (t, u0) => [u0, u0 + wU, 0.45, 0.45 + (wU * t.h) / t.w];
    const rA = rect(tA, -14), rB = rect(tB, -12);
    const panelOf = (r) => ({ u0: r[0], u1: r[1], y0: r[2], y1: r[3] });
    const Hs = Math.ceil(Math.max(rA[3], rB[3]) + 10);
    const setL2 = paintHarbour({ seed: 250, U: 60, Hs, panel: panelOf(rA) });
    const setE2 = paintHarbour({ seed: 89, U: 60, Hs, panel: panelOf(rB), masts: true });
    p = {
      f: PHONE ? 330 : 760, cx: W / 2, cy: PHONE ? H * 0.34 : H * 0.36, cam: [-30, PHONE ? 2.2 : 2.6, 0], yaw: -Math.PI / 2, pitch: -0.1,
      D, U: 60, Hs, hl: 0, Ld: 0, mirror: MIRROR, amp: 0.006, fog: 0.012,
      on: [1, 1, 1, 1], SetL: setL2.canvas, SetE: setE2.canvas, TDL: tA.canvas, RDL: rA, TRL: tB.canvas, RRL: [rA[0], rA[0] + wU * 1.0, 0.45, 0.45 + (wU * tB.h) / tB.w],
      TDE: tB.canvas, RDE: rB, TRE: tA.canvas, RRE: [rB[0], rB[0] + wU, 0.45, 0.45 + (wU * tA.h) / tA.w],
    };
    const lamps = [];
    for (const [set, sgn] of [[setL2, 1], [setE2, -1]]) {
      for (const Lp of set.lamps) {
        const Xw = [sgn * Lp.u, Lp.y, -sgn * (D - 0.3)];
        if (Xw[0] < p.cam[0] + 2) continue;
        const d = project(p, Xw), r = project(p, [Xw[0], -Xw[1], Xw[2]]);
        if (d && r) lamps.push({ d, r, s: (p.f / (Xw[0] - p.cam[0])) * 0.22 * Lp.s, z: Xw[0] });
      }
    }
    p.lamps = lamps.sort((a, b) => a.z - b.z).slice(0, 16);
    const g = document.createElement("div");
    g.className = "gap";
    g.innerHTML = `<span class="r">Chapters ${span(hole[0], hole[1])}</span><span class="n">not written yet</span>`;
    g.style.left = `${W / 2}px`; g.style.top = `${Math.round(PHONE ? H * 0.56 : H * 0.6)}px`;
    stage.append(g);
    const ty = H - land.offsetHeight - (PHONE ? 26 : 30);
    tag(`left behind · chapter ${pick.late.ch}`, PHONE ? 10 : 24, ty);
    const t2 = tag(`ahead · chapter ${pick.early.ch}`, 0, ty);
    t2.style.left = `${W - t2.offsetWidth - (PHONE ? 10 : 24)}px`;
  }

  if (sc) {
    sc.set(p);
    sc.draw();
    sc.gl.finish();
  }
  ready();
}

function storyHTML(view, e, hole, pick, latest, nameThen) {
  const { pieces, uncovered } = synopsisFor(e);
  const items = [
    ...pieces.map((q) => ({ at: q.to, html: `<p><span class="d">${span(q.from, q.to)}</span>${rich(q.text, view)}</p>`, here: q.from <= pick.early.ch && pick.early.ch <= q.to })),
    ...uncovered.filter((f) => !latest.includes(f)).map((f) => ({ at: f.chapter, html: `<p><span class="d">${f.chapter}</span>${rich(f.text, view)}</p>`, here: false })),
  ].sort((a, b) => b.at - a.at);
  let out = `<h1>${esc(e.name)}</h1><p class="as">Story so far, to chapter ${view.pos}. You landed in chapter ${pick.early.ch}, under the name used there: ${esc(nameThen)}.</p>`;
  out += `<h2>Latest</h2>${latest.map((f) => `<p><span class="d">${f.chapter}</span>${rich(f.text, view)}</p>`).join("")}`;
  out += `<h2>Before that, newest first</h2>`;
  let holed = false;
  for (const it of items) {
    if (!holed && it.at < hole[0]) { out += `<p class="hole">Chapters ${span(hole[0], hole[1])} not written yet.</p>`; holed = true; }
    out += it.here ? it.html.replace("<p>", '<p class="here">') : it.html;
  }
  return out;
}

main().catch((err) => {
  console.error(err);
  $("#stage").innerHTML = `<p class="gap" style="left:50%;top:50%">${esc(err.message)}</p>`;
  document.documentElement.dataset.cwReady = "1";
});
