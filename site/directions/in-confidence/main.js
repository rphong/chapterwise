// In Confidence (sketch). One person's entry, read as You or as someone in the story. Read as someone else, the
// heading's names and the page's lines fold shut like slats until only what the two of them share is left open.
// All story text comes from the reader's gated view (site/core/wiki.js). Who-knows-what is STAGED: see model.js.
import { Wiki, position } from "../../core/wiki.js";
import { synopsisFor } from "../../core/gate.js";
import * as M from "./model.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || "lotm";
const FRAME = Number(qs.get("frame")) || 0;
const wiki = new Wiki("../../data");
const app = document.getElementById("app");
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const REF = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;
const phone = () => innerWidth <= 760;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { const v = clamp(x); return v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2; };
const easeSine = (x) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x));
const lerp = (a, b, t) => a + (b - a) * t;
const HAIR = () => (phone() ? 1.5 : 2);
const YOU_INK = "#15171b";
const FRAME2_T = 0.55;
const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => {
  document.documentElement.dataset.cwReady = "1";
}));

// ---------- text: links and written-out names, with the two people marked ----------
function markup(text, view, marks) {
  const plain = (s) => {
    const hits = [];
    for (const [id, cls] of marks) {
      const e = view.entities.get(id);
      if (!e) continue;
      for (const n of M.namesOf(e)) {
        if (n.length < 3) continue;
        const r = M.nameRe(n);
        for (let m = r.exec(s); m; m = r.exec(s)) hits.push({ a: m.index, b: m.index + m[0].length, cls });
      }
    }
    hits.sort((x, y) => x.a - y.a || y.b - x.b);
    let out = "";
    let p = 0;
    for (const h of hits) {
      if (h.a < p) continue;
      out += `${esc(s.slice(p, h.a))}<span class="${h.cls}">${esc(s.slice(h.a, h.b))}</span>`;
      p = h.b;
    }
    return out + esc(s.slice(p));
  };
  let out = "";
  let last = 0;
  for (const m of String(text).matchAll(REF)) {
    out += plain(text.slice(last, m.index));
    const e = view.entities.get(m[1]);
    const label = m[2] ?? (e ? e.name : m[1].replace(/-/g, " "));
    out += `<span class="${marks.get(m[1]) ?? "ref"}">${esc(label)}</span>`;
    last = m.index + m[0].length;
  }
  return out + plain(String(text).slice(last));
}

const gapBetween = (newer, older, missing) => {
  const gap = missing.filter((c) => c > older && c < newer);
  return gap.length ? `${gap[0]}–${gap[gap.length - 1]}` : null;
};

// ---------- the reader's context ----------
async function context(manifest, pos, subjectId) {
  const view = await wiki.at(pos);
  if (!view.chapters.length) return { manifest, pos, view, empty: true };
  const idx = M.buildIndex(view);
  const S = (subjectId && view.entities.get(subjectId)) || M.heaviest(view);
  const lines = M.linesOf(idx, S).slice()
    .sort((a, b) => b.chapter - a.chapter || (b.about === S.id) - (a.about === S.id) || b.order - a.order);
  const knowers = M.knowersOf(idx, S);
  const F = M.featured(idx, S, knowers);
  const size = 7;
  const pick = knowers.slice(0, size);
  if (F && !pick.includes(F)) pick.splice(size - 1, 1, F);
  const inks = M.inksFor([...pick.map((x) => x.k.id), S.id]);
  const list = pick.map((x) => ({ ...x, names: M.namesFor(idx, S, x.k), ink: inks.get(x.k.id) }));
  return { manifest, pos, view, idx, S, lines, list, F: F && list.find((x) => x.k.id === F.k.id), inks };
}

// A knower as the page needs it: which lines stay open, which names stay standing.
function knowerMode(c, x) {
  if (!x) return null;
  const sharedSet = new Set(M.shared(c.idx, c.S, x.k).map((f) => f.id));
  return { ...x, sharedSet, keep: new Set(x.names.map((r) => r.name)), first: new Map(x.names.map((r) => [r.name, r.chapter])) };
}

// ---------- markup ----------
function topHTML(c, live) {
  return `<header class="top"><span class="book">${esc(c.manifest.title)}</span>
    <span class="at">finished chapter <b>${c.pos}</b></span><span class="sp"></span>
    <button class="btn" type="button" data-act="cast"${live ? "" : " tabindex=\"-1\""}>Cast</button></header>`;
}

function stackHTML(c) {
  const stack = M.stackOf(c.S);
  const by = new Map(stack.map((r) => [r.name, []]));
  for (const x of c.list) for (const r of x.names) by.get(r.name)?.push(x);
  return `<div class="stack">${stack.map((r, i) => {
    const users = by.get(r.name);
    return `<div class="slat nm-slat" data-name="${esc(r.name)}" style="--hl:var(--gut)"><div class="leaf"><div class="front">
      <div class="nm-row"><span class="ch">${r.chapter}<i></i></span><span class="nm${i === 0 ? " first" : ""}">${esc(r.name)}</span>
      ${users.length ? `<span class="by">used by ${users.map((x) => `<b style="color:${x.ink.deep}">${esc(x.k.name)}</b>`).join(", ")}</span>` : ""}</div>
    </div><div class="back"></div></div></div>`;
  }).join("")}</div>`;
}

function switchHTML(c) {
  return `<div class="switch-wrap"><div class="switch-lab">Read as</div>
    <div class="switch" role="radiogroup" aria-label="Read as"><span class="thumb"></span>
      <button class="opt" type="button" role="radio" data-k="you" style="--c:${YOU_INK}"><b>You</b><small>every name, to ${c.pos}</small></button>
      ${c.list.map((x) => `<button class="opt" type="button" role="radio" data-k="${esc(x.k.id)}" style="--c:${x.ink.deep}">
        <b><span class="sw"></span>${esc(x.k.name)}</b><small>${x.names.length ? esc(x.names.map((r) => r.name).join(", ")) : "no name written"}</small></button>`).join("")}
    </div></div>`;
}

function storyHTML(c) {
  const { pieces } = synopsisFor(c.S);
  const last = pieces[pieces.length - 1];
  if (!last) return "";
  const parts = [];
  pieces.slice(0, -1).forEach((p, i, arr) => {
    parts.push(`<button type="button" data-piece="${p.from}">${p.from}–${p.to}</button>`);
    const next = arr[i + 1] ?? last;
    const g = gapBetween(next.from, p.to, c.view.missing);
    if (g) parts.push(`<span>${g} not written yet</span>`);
  });
  return `<div class="slat story-slat"><div class="leaf"><div class="front"><section class="story">
    <h2>The story so far</h2><p class="rng">Chapters ${last.from}–${last.to}</p>
    <p class="body">${markup(last.text, c.view, new Map())}</p>
    ${parts.length ? `<p class="earlier">Chapters: ${parts.join(", ")}, <button type="button" data-piece="${last.from}">${last.from}–${last.to}</button></p>` : ""}
  </section></div><div class="back"></div></div></div>`;
}

function linesHTML(c, K) {
  const runs = new Map();
  if (K) {
    let i = 0;
    while (i < c.lines.length) {
      if (K.sharedSet.has(c.lines[i].id)) { i++; continue; }
      let j = i + 1;
      while (j < c.lines.length && !K.sharedSet.has(c.lines[j].id)
        && !gapBetween(c.lines[j - 1].chapter, c.lines[j].chapter, c.view.missing)) j++;
      const hi = c.lines[i].chapter;
      const lo = c.lines[j - 1].chapter;
      if (j - i >= 6) runs.set(i, { n: j - i, label: hi === lo ? `${hi}` : `${lo}–${hi}` });
      i = j;
    }
  }
  const marks = new Map([[c.S.id, "him"]]);
  if (K) marks.set(K.k.id, "her");
  let html = "";
  c.lines.forEach((f, i) => {
    if (i > 0) {
      const g = gapBetween(c.lines[i - 1].chapter, f.chapter, c.view.missing);
      if (g) html += `<div class="unwritten"><span></span><span>${g} not written yet</span></div>`;
    }
    html += `<div class="slat ln${K?.sharedSet.has(f.id) ? " open-k" : ""}"><div class="leaf"><div class="front"><span class="c">${f.chapter}</span><span class="t">${markup(f.text, c.view, marks)}</span></div><div class="back"></div></div></div>`;
  });
  // chapter labels for long folded runs live in one layer above every slat (each slat is its own 3D context)
  html += `<div class="runs">${[...runs].map(([i, r]) => `<span class="run" data-i="${i}" data-n="${r.n}">${r.label}</span>`).join("")}</div>`;
  return html;
}

function mainHTML(c, K, live) {
  const name = c.S.name;
  const folded = K ? M.stackOf(c.S).filter((r) => !K.keep.has(r.name)).map((r) => r.name) : [];
  const nShared = K ? K.sharedSet.size : 0;
  return `${topHTML(c, live)}
  <div class="grid">
    <section class="head">
      <p class="lead"><span class="l-you">Every name you have read, to chapter ${c.pos}</span>
        <span class="l-k">${K ? (K.names.length ? `The names ${esc(K.k.name)}’s own pages use` : `${esc(K.k.name)}’s own pages never write out a name for ${esc(name)}`) : ""}</span></p>
      ${stackHTML(c)}
      <p class="folded-note">${folded.length ? `Folded: <b>${folded.map(esc).join(", ")}</b>` : ""}</p>
      ${switchHTML(c)}
      <p class="staged"><span class="s-you"><b>Staged.</b> The wiki does not record yet who in the story was shown what. Beside each name: the people whose own pages use it.</span>
        <span class="s-k">${K ? `<b>Staged.</b> Open lines are the ${nShared} pages that name both ${esc(name)} and ${esc(K.k.name)}: shared pages, not yet a record of what ${esc(K.k.name)} was shown.` : ""}</span></p>
    </section>
    <section class="page">
      ${storyHTML(c)}
      <p class="label"><span class="l-you">Latest lines</span>
        <span class="legend">${K ? `<b>${nShared}</b> lines open: pages that name both. <b>${c.lines.length - nShared}</b> folded: lines about ${esc(name)} that never name ${esc(K.k.name)}.` : ""}</span></p>
      <div class="blind">${linesHTML(c, K)}</div>
    </section>
  </div>`;
}

// ---------- slat geometry: one function from progress to every slat ----------
function geom(state, h) {
  if (state === "open") return { a: 0, ht: h, hair: 0, show: true };
  if (state === "shut") return { a: 90, ht: HAIR(), hair: 1, show: false };
  return { a: 90, ht: 0, hair: 0, show: false };
}
function interp(from, to, p, h) {
  if (from === to || p >= 1) return geom(to, h);
  if (p <= 0) return geom(from, h);
  const hair = HAIR();
  const rad = (a) => (Math.min(a, 90) * Math.PI) / 180;
  if (from === "open") {
    const a = 100 * p;
    const floor = to === "shut" ? hair : 0;
    return { a, ht: a >= 90 ? floor : Math.max(floor, h * Math.cos(rad(a))), hair: to === "shut" ? clamp((p - 0.7) / 0.3) : 0, show: true };
  }
  if (to === "open") {
    if (from === "gone" && p < 0.3) return interp("gone", "shut", p / 0.3, h);
    const q = from === "gone" ? (p - 0.3) / 0.7 : p;
    const a = 100 * (1 - q);
    return { a, ht: a >= 90 ? hair : Math.max(hair, h * Math.cos(rad(a))), hair: clamp(1 - q / 0.3), show: true };
  }
  if (from === "gone") return { a: 90, ht: hair * p, hair: p, show: false };
  return { a: 90, ht: hair * (1 - p), hair: 1 - p, show: false };
}
function apply(el, g, h) {
  const leaf = el.querySelector(":scope > .leaf");
  if (g.a === 0 && Math.abs(g.ht - h) < 0.5) {
    el.classList.remove("posed", "hair");
    el.style.height = "";
    leaf.style.cssText = "";
    leaf.firstElementChild.style.filter = "";
    return;
  }
  el.classList.add("posed");
  el.style.height = `${g.ht.toFixed(2)}px`;
  leaf.style.height = `${h}px`;
  leaf.style.marginTop = `${-h / 2}px`;
  leaf.style.transform = `rotateX(${g.a.toFixed(2)}deg)`;
  leaf.style.visibility = g.show ? "visible" : "hidden";
  // a slat turning away from the light: the type darkens a little, the face itself stays clear
  leaf.firstElementChild.style.filter = `brightness(${(1 - 0.45 * Math.sin((Math.min(g.a, 90) * Math.PI) / 180)).toFixed(3)})`;
  el.classList.toggle("hair", g.hair > 0.01);
  el.style.setProperty("--ho", (0.62 * g.hair).toFixed(3));
}

function measure(c) {
  const q = (s) => [...app.querySelectorAll(s)];
  const d = {
    names: q(".nm-slat"), lines: q(".ln"), story: app.querySelector(".story-slat"), gaps: q(".unwritten"), runs: q(".run"),
    bys: q(".by"), opts: q(".opt"), thumb: app.querySelector(".thumb"), sw: app.querySelector(".switch"),
    fade: (sel) => q(sel),
  };
  d.hNames = d.names.map((el) => el.offsetHeight);
  d.names.forEach((el) => { el.style.setProperty("--nw", `${el.querySelector(".nm").offsetWidth}px`); });
  d.hLines = d.lines.map((el) => el.offsetHeight);
  d.hStory = d.story ? d.story.offsetHeight : 0;
  d.rects = d.opts.map((el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }));
  c.dom = d;
}

const nOpenYou = () => (phone() ? 2 : 4);
const nameState = (K, name) => (!K ? "open" : K.keep.has(name) ? "open" : "shut");
const lineState = (K, i, f) => (!K ? (i < nOpenYou() ? "open" : "gone") : K.sharedSet.has(f.id) ? "open" : "shut");

// Pose the whole page between two readers (null = You) at progress t in [0, 1].
function pose(c, A, B, t) {
  const d = c.dom;
  // every stagger below ends by t = 1, and t = 1 is always the finished state
  const p = (delay, dur, fn = ease) => (t >= 1 ? 1 : fn((t - delay) / dur));
  const ps = (delay, dur) => p(delay, dur, easeSine);
  // names fold one after another; standing names take the knower's ink and the knower's chapter
  const stack = M.stackOf(c.S);
  let folding = 0;
  d.names.forEach((el, i) => {
    const from = nameState(A, stack[i].name);
    const to = nameState(B, stack[i].name);
    const rank = from === to ? 0 : folding++;
    apply(el, interp(from, to, ps(0.08 + 0.12 * Math.min(rank, 3), 0.5), d.hNames[i]), d.hNames[i]);
    const nm = el.querySelector(".nm");
    const ch = el.querySelector(".ch");
    const ki = ch.querySelector("i");
    const inkA = A && from === "open" && A.keep.has(stack[i].name) ? A.ink.deep : YOU_INK;
    const inkB = B && to === "open" && B.keep.has(stack[i].name) ? B.ink.deep : YOU_INK;
    const tc = p(0.1, 0.6);
    nm.style.color = `color-mix(in oklab, ${inkA} ${Math.round((1 - tc) * 100)}%, ${inkB})`;
    const kc = B?.first.get(stack[i].name);
    ki.textContent = kc ?? "";
    ki.style.opacity = kc != null ? tc : 0;
    ch.style.color = kc != null ? `color-mix(in oklab, var(--ink3) ${Math.round((1 - tc) * 100)}%, transparent)` : "";
  });
  // the reader's colour gives way to the knower's
  const tint = p(0.1, 0.6);
  const paleA = A ? A.ink.pale : "var(--paper)";
  const paleB = B ? B.ink.pale : "var(--paper)";
  const root = document.documentElement.style;
  root.setProperty("--bg", `color-mix(in oklab, ${paleA} ${Math.round((1 - tint) * 100)}%, ${paleB})`);
  const kA = A ? A.ink.deep : YOU_INK;
  const kB = B ? B.ink.deep : YOU_INK;
  root.setProperty("--k", `color-mix(in oklab, ${kA} ${Math.round((1 - tint) * 100)}%, ${kB})`);
  root.setProperty("--km", `color-mix(in oklab, ${A ? A.ink.mid : "#8a9098"} ${Math.round((1 - tint) * 100)}%, ${B ? B.ink.mid : "#8a9098"})`);
  // labels cross-fade
  const lab = p(0.15, 0.5);
  const xf = (selA, selB) => {
    app.querySelectorAll(selA).forEach((el) => { el.style.opacity = (A ? lab : 1 - lab).toFixed(3); });
    app.querySelectorAll(selB).forEach((el) => { el.style.opacity = (A ? 1 - lab : lab).toFixed(3); });
  };
  const showK = B ? lab >= 0.5 : A ? lab < 0.5 : false;
  app.querySelectorAll(".s-you").forEach((el) => { el.style.display = showK ? "none" : "inline"; });
  app.querySelectorAll(".s-k").forEach((el) => { el.style.display = showK ? "inline" : "none"; });
  if (!A !== !B) {
    xf(".l-you, .s-you", ".l-k, .s-k");
    app.querySelectorAll(".legend").forEach((el) => { el.style.display = "block"; el.style.opacity = (B ? lab : 1 - lab).toFixed(3); });
  } else {
    app.querySelectorAll(".l-you, .s-you").forEach((el) => { el.style.opacity = B ? 0 : 1; });
    app.querySelectorAll(".l-k, .s-k").forEach((el) => { el.style.opacity = B ? 1 : 0; });
    app.querySelectorAll(".legend").forEach((el) => { el.style.display = B ? "block" : "none"; el.style.opacity = 1; });
  }
  app.querySelectorAll(".label .l-you").forEach((el) => { el.style.display = B && lab > 0.98 ? "none" : "block"; });
  const byf = p(0.05, 0.25);
  d.bys.forEach((el) => {
    el.style.opacity = (B ? 1 - byf : A ? byf : 1).toFixed(3);
    el.style.display = B && t >= 1 ? "none" : "";
  });
  app.querySelectorAll(".folded-note").forEach((el) => {
    const o = B ? lab : A ? 1 - lab : 0;
    el.style.opacity = o.toFixed(3);
    el.style.display = o <= 0 ? "none" : "";
  });
  // the story folds away when someone else is reading
  if (d.story) apply(d.story, interp(A ? "gone" : "open", B ? "gone" : "open", ps(0.1, 0.45), d.hStory), d.hStory);
  // lines: the reader's latest close, hairlines gather, the shared pages open
  const nClosing = d.lines.filter((el, i) => lineState(A, i, c.lines[i]) === "open" && lineState(B, i, c.lines[i]) !== "open").length;
  const step = nClosing > 1 ? Math.min(0.16, 0.24 / (nClosing - 1)) : 0;
  let closing = 0;
  let opening = 0;
  d.lines.forEach((el, i) => {
    const f = c.lines[i];
    const from = lineState(A, i, f);
    const to = lineState(B, i, f);
    let delay = 0.26 + 0.0018 * Math.min(i, 220);
    let dur = 0.3;
    if (from === "open" && to !== "open") { delay = 0.14 + step * Math.min(closing++, 7); dur = 0.42; }
    else if (to === "open" && from !== "open") { delay = 0.3 + 0.04 * Math.min(opening++, 6); dur = 0.46; }
    apply(el, interp(from, to, ps(delay, dur), d.hLines[i]), d.hLines[i]);
  });
  const k = p(0.3, 0.4);
  const kOn = B ? k : A ? 1 - k : 0;
  d.gaps.forEach((el) => { el.style.height = `${(34 * kOn).toFixed(1)}px`; el.style.opacity = kOn.toFixed(3); });
  const rk = p(0.78, 0.22);
  if (B && rk > 0) {
    const hair = HAIR();
    const tops = d.runs.map((el) => d.lines[Number(el.dataset.i)].offsetTop);
    d.runs.forEach((el, j) => { el.style.top = `${(tops[j] + (Number(el.dataset.n) * hair) / 2).toFixed(1)}px`; });
  }
  d.runs.forEach((el) => { el.style.opacity = (B ? rk : 0).toFixed(3); });
  // the switch thumb slides from one reader to the other
  const ia = A ? d.opts.findIndex((o) => o.dataset.k === A.k.id) : 0;
  const ib = B ? d.opts.findIndex((o) => o.dataset.k === B.k.id) : 0;
  const ra = d.rects[ia];
  const rb = d.rects[ib];
  const m = p(0, 0.75);
  if (ra && rb) {
    d.thumb.style.left = `${lerp(ra.x, rb.x, m)}px`;
    d.thumb.style.top = `${lerp(ra.y, rb.y, m)}px`;
    d.thumb.style.width = `${lerp(ra.w, rb.w, m)}px`;
    d.thumb.style.height = `${lerp(ra.h, rb.h, m)}px`;
    d.thumb.style.background = `color-mix(in oklab, ${kA} ${Math.round((1 - m) * 100)}%, ${kB})`;
  }
  d.opts.forEach((o, i) => {
    const on = i === (m < 0.5 ? ia : ib);
    o.classList.toggle("on", on);
    o.setAttribute("aria-checked", on ? "true" : "false");
  });
}

// ---------- frame 4: two people, what each one's pages call the other ----------
function pairHTML(c, K) {
  const S = c.S;
  const sInk = c.inks.get(S.id);
  const back = M.namesFor(c.idx, K.k, S);
  const sStack = M.stackOf(S);
  const kStack = M.stackOf(K.k);
  const sh = c.lines.filter((f) => K.sharedSet.has(f.id));
  const show = sh.slice(0, phone() ? 4 : 7);
  const marks = new Map([[S.id, "him"], [K.k.id, "her"]]);
  const side = (cls, reader, inkR, names, person, stack) => `<section class="side ${cls}">
      <p class="who">read as <b style="color:${inkR.deep}">${esc(reader.name)}</b></p>
      <div class="names" style="color:${inkR.deep}">${names.length ? names.map((r) => `<div>${esc(r.name)}<sup>${r.chapter}</sup></div>`).join("")
        : `<div style="font-size:.5em">no name written</div>`}</div>
      <div class="hairs" style="--hc:${inkR.deep};height:${3 * (stack.length - names.length)}px"></div>
      <p class="you">You: <b>${esc(person.name)}</b>, and ${stack.length - 1} other name${stack.length === 2 ? "" : "s"}</p>
    </section>`;
  const say = (f) => {
    const cls = f.about === S.id ? "l" : f.about === K.k.id ? "r" : "m";
    const about = c.view.entities.get(f.about);
    return `<p class="say ${cls}"><span class="c">${f.chapter}${cls === "m" && about ? `, about ${esc(about.name)}` : ""}</span>${markup(f.text, c.view, marks)}</p>`;
  };
  return `${topHTML(c, false)}
    <div class="pair" style="--kl:${K.ink.deep};--kr:${sInk.deep}">
      ${side("l", K.k, K.ink, K.names, S, sStack)}
      <section class="dlg">
        <p class="h"><b>${sh.length}</b> pages name both. ${esc(S.name)}’s pages on the left, ${esc(K.k.name)}’s on the right.</p>
        ${show.map(say).join("")}
      </section>
      ${side("r", S, sInk, back, K.k, kStack)}
    </div>`;
}

// ---------- first visit: the switch itself asks for the chapter ----------
function onboarding(manifest) {
  document.documentElement.style.removeProperty("--bg");
  app.innerHTML = `<header class="top"><span class="book">${esc(manifest.title)}</span><span class="sp"></span></header>
  <section class="onb">
    <p class="switch-lab">Whose page is this? Every entry here can be read as you, or as someone in the story.</p>
    <h1 class="big">Read as</h1>
    <form id="pos-form" autocomplete="off">
      <span class="pill"><span class="sw"></span><b>You</b><label for="pos"><span class="wide">every name, </span>to chapter</label>
        <input id="pos" name="pos" type="number" inputmode="numeric" min="${manifest.first_chapter}" max="${manifest.last_chapter}" placeholder="?" required></span>
      <button class="go" type="submit">Open</button>
    </form>
    <p>Tell this page the last chapter you finished. It shows each person as you know them, every name included. Then read their entry as someone in the story: it folds down to the pages the two of them share, under the names that person uses.</p>
    <p style="font-size:15px">Nothing after your chapter is downloaded. ${manifest.note ? esc(manifest.note) : ""}</p>
  </section>`;
  app.querySelector("#pos-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const n = Number.parseInt(app.querySelector("#pos").value, 10);
    if (!Number.isInteger(n) || n < manifest.first_chapter || n > manifest.last_chapter) return;
    position.set(SID, n);
    run(manifest, n);
  });
  ready();
}

// ---------- live page ----------
let anim = null;
function animate(c, A, B) {
  cancelAnimationFrame(anim);
  const t0 = performance.now();
  const dur = 1500;
  const step = (now) => {
    const t = clamp((now - t0) / dur);
    pose(c, A, B, t);
    if (t < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}

function build(c, K, live) {
  app.innerHTML = mainHTML(c, K, live);
  measure(c);
}

function castPanel(c, manifest) {
  const people = [...c.view.entities.values()].filter((e) => e.type === "character")
    .sort((a, b) => (2 * b.facts.length + b.mentions.length) - (2 * a.facts.length + a.mentions.length)).slice(0, 40);
  const el = document.createElement("div");
  el.className = "cast";
  el.innerHTML = `<div class="cast-in"><p class="switch-lab">Cast, to chapter ${c.pos}</p>${people.map((e) => `<button type="button" data-id="${esc(e.id)}">${esc(e.name)}</button>`).join("")}</div>`;
  el.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-id]");
    el.remove();
    if (b) { location.hash = `#/e/${b.dataset.id}`; run(manifest, c.pos); }
  });
  document.body.append(el);
}

async function run(manifest, pos) {
  const subject = decodeURIComponent((location.hash.match(/^#\/e\/(.+)$/) ?? [])[1] ?? "");
  const c = await context(manifest, pos, subject);
  if (c.empty) {
    app.innerHTML = `${`<header class="top"><span class="book">${esc(manifest.title)}</span></header>`}<section class="onb"><h1 class="big">Nothing yet<br>to chapter ${pos}</h1><p>The wiki is filled in gradually. ${manifest.note ? esc(manifest.note) : ""}</p></section>`;
    ready();
    return;
  }
  const F = knowerMode(c, c.F);
  if (FRAME === 4 && F) {
    document.documentElement.style.setProperty("--bg", "var(--paper)");
    app.innerHTML = pairHTML(c, F);
    ready();
    return;
  }
  if ((FRAME === 2 || FRAME === 3) && F) {
    build(c, F, false);
    pose(c, null, F, FRAME === 2 ? FRAME2_T : 1);
    ready();
    return;
  }
  // frame 1, or the live page: You, and a switch that works
  build(c, null, !FRAME);
  pose(c, null, null, 1);
  ready();
  if (FRAME) return;
  live.c = c;
  live.cur = null;
  live.manifest = manifest;
  if (live.wired) return;
  live.wired = true;
  app.addEventListener("click", (ev) => {
    const lc = live.c;
    if (!lc) return;
    const o = ev.target.closest(".opt");
    if (o) {
      const cur = live.cur;
      const next = o.dataset.k === "you" ? null : knowerMode(lc, lc.list.find((x) => x.k.id === o.dataset.k));
      if ((next?.k.id ?? null) === (cur?.k.id ?? null)) return;
      const y = scrollY;
      build(lc, next ?? cur, true);
      pose(lc, cur, next, 0);
      scrollTo(0, y);
      animate(lc, cur, next);
      live.cur = next;
      return;
    }
    const pb = ev.target.closest("[data-piece]");
    if (pb) {
      // an earlier stretch of the story so far, in place of the latest one
      const piece = synopsisFor(lc.S).pieces.find((x) => String(x.from) === pb.dataset.piece);
      const sec = app.querySelector(".story");
      if (piece && sec) {
        sec.querySelector(".rng").textContent = `Chapters ${piece.from}–${piece.to}`;
        sec.querySelector(".body").innerHTML = markup(piece.text, lc.view, new Map());
        lc.dom.hStory = app.querySelector(".story-slat").offsetHeight;
      }
      return;
    }
    if (ev.target.closest("[data-act=cast]")) castPanel(lc, live.manifest);
  });
}
const live = { c: null, cur: null, manifest: null, wired: false };

async function boot() {
  await Promise.all([
    document.fonts.load('640 60px "Fraunces"'), document.fonts.load('400 16px "Newsreader"'),
    document.fonts.load('italic 400 16px "Newsreader"'), document.fonts.load('600 16px "Newsreader"'),
  ]).catch(() => {});
  const manifest = await wiki.open(SID);
  const pos = position.get(SID);
  if (pos == null) { onboarding(manifest); return; }
  await run(manifest, pos);
}

boot().catch((err) => {
  app.innerHTML = `<p class="staged">Could not draw this page: ${esc(err.message)}</p>`;
  document.documentElement.dataset.cwReady = "1";
  throw err;
});
