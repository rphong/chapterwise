// Pull to Refresh: each book's title is the weighted hem of a roller blind printed with the story so far.
// Pull the hem down and older material comes in from the top, folded into dated pleats, while the newest
// line stays on the hem. Every word on screen comes from the reader's view (site/core/wiki.js) or is
// interface copy. ?frame=1..4 stages the four key frames; without it the page uses the stored chapters.
import { Wiki, position } from "../../core/wiki.js";
import { synopsisFor, weight, refIds, renderRefs, rangeText } from "../../core/gate.js";

const Q = new URLSearchParams(location.search);
const FRAME = Number.parseInt(Q.get("frame") ?? "", 10) || 0;
const wiki = new Wiki("../../data");
const scene = document.getElementById("scene");
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => Number(n).toLocaleString("en-US");
const span = (a, b) => (a === b ? `${a}` : `${a}–${b}`);
const PHONE = innerWidth < 700;
// Used only if a staged frame is opened with no stored chapter (the capture always stores 279 and 2).
const STAGED_AT = { lotm: 279, mini: 2 };
const STAGED_LABEL = "Staged pull · original passages";
const COUNT = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));

// ---------- cloth: a seeded weave, multiplied into every piece of cloth ----------
function weave(seed) {
  const N = 128, c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d");
  let s = seed >>> 0;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, N, N);
  for (let y = 0; y < N; y += 2) { g.fillStyle = `rgba(95,58,12,${(0.05 + r() * 0.1).toFixed(3)})`; g.fillRect(0, y, N, 1); }
  for (let x = 1; x < N; x += 2) { g.fillStyle = `rgba(95,58,12,${(0.03 + r() * 0.07).toFixed(3)})`; g.fillRect(x, 0, 1, N); }
  for (let i = 0; i < 46; i++) { // slubs, wrapped so the tile repeats cleanly
    const x = Math.floor(r() * N), y = Math.floor(r() * (N / 2)) * 2, L = 3 + Math.floor(r() * 12);
    g.fillStyle = `rgba(80,45,5,${(0.1 + r() * 0.16).toFixed(3)})`;
    g.fillRect(x, y, L, 1);
    if (x + L > N) g.fillRect(x - N, y, L, 1);
  }
  return c.toDataURL("image/png");
}

// ---------- what hangs on each blind, all from the reader's view ----------
const isChar = (v, id) => v.entities.get(id)?.type === "character";
const newestFirst = (fs) => fs.slice().sort((a, b) => b.chapter - a.chapter || b.order - a.order);

// The line on the hem at rest: a name revealed in the reader's chapter, or else the newest fact about the
// most-seen character named in that chapter.
function restLine(v) {
  const rec = v.byChapter.get(v.pos) ?? v.chapters[v.chapters.length - 1];
  const facts = rec.facts.map((f) => v.facts.get(f.id)).filter(Boolean);
  const named = facts.filter((f) => f.slot === "name" && isChar(v, f.about));
  if (named.length) return named[named.length - 1];
  const ids = new Set();
  for (const f of facts) for (const id of [f.about, ...refIds(f.text)]) if (isChar(v, id)) ids.add(id);
  for (const id of refIds(rec.summary)) if (isChar(v, id)) ids.add(id);
  const people = [...ids].map((id) => v.entities.get(id)).filter((e) => e.facts.length).sort((a, b) => weight(b) - weight(a));
  return people.length ? newestFirst(people[0].facts)[0] : facts[facts.length - 1];
}

// The name a page went by at chapter ch (renames only).
function nameAt(e, ch) {
  if (!e.nameSince || ch >= e.nameSince) return e.name;
  return (e.aliases.find((a) => a.chapter === e.intro) ?? { name: e.name }).name;
}

// The pleats: the person's largest story pieces, each holding the shorter pieces inside it; with no pieces,
// their own facts grouped by chapter.
const inside = (q, p) => q !== p && p.from <= q.from && q.to <= p.to && (p.from !== q.from || p.to !== q.to);
function foldsFor(e) {
  const s = synopsisFor(e);
  const folds = s.pieces.map((p) => {
    const inner = e.pieces.filter((q) => inside(q, p));
    const nested = inner.filter((q) => !inner.some((r) => inside(q, r))).sort((a, b) => a.from - b.from);
    return { from: p.from, to: p.to, piece: p, nested };
  });
  const byCh = new Map();
  for (const f of s.uncovered) {
    if (!byCh.has(f.chapter)) byCh.set(f.chapter, []);
    byCh.get(f.chapter).push(f);
  }
  for (const [ch, fs] of byCh) folds.push({ from: ch, to: ch, facts: fs.sort((a, b) => a.order - b.order) });
  return folds.sort((a, b) => a.from - b.from);
}
const missingIn = (v, a, b) => v.missing.filter((c) => c > a && c < b);

function follow(b, e, rest) {
  b.subject = e;
  b.rest = rest ?? newestFirst(e.facts)[0];
  b.folds = foldsFor(e);
  const others = newestFirst(e.facts).filter((f) => f !== b.rest);
  b.latest = b.rest.about === e.id ? [b.rest, others[0]].filter(Boolean) : newestFirst(e.facts).slice(0, 2);
  const n = b.folds.length;
  b.stop1 = n > 1 && b.folds[n - 1].from >= b.pos ? b.folds[n - 2].from : b.folds[n - 1].from;
  b.oldest = b.folds[0].from;
}

function model(s, m, pos, v, k) {
  const b = { id: s.id, k, title: m.title ?? s.title, last: m.last_chapter, pos, v };
  if (pos == null || !v || !v.chapters.length) { b.empty = true; return b; }
  b.chapterTitle = v.byChapter.get(pos)?.title ?? null;
  const rest = restLine(v);
  follow(b, v.entities.get(rest.about), rest);
  return b;
}

// ---------- markup ----------
const link = (ent, label, subj) => `<a class="ref${subj ? " subj" : ""}" href="#${esc(ent.id)}" data-id="${esc(ent.id)}">${esc(label)}</a>`;
function prose(b, text, markSubject = false) {
  let t = String(text);
  const e = b.subject;
  if (markSubject && !refIds(t).includes(e.id)) { // the hem's line always carries its person as a handle
    const i = t.indexOf(e.name);
    if (i >= 0) t = `${t.slice(0, i)}[[${e.id}|${e.name}]]${t.slice(i + e.name.length)}`;
  }
  return renderRefs(t, b.v, (ent, label) => link(ent, label, markSubject && ent.id === e.id), esc);
}
// A fact keeps its chapter: in the selvage, or at the head of the line when it sits in a side column.
const factHTML = (b, f, rest, inline = false) => `<p class="fact${rest ? " rest" : ""}"><span class="d${inline ? " in" : ""}">${f.chapter}</span>${prose(b, f.text, rest)}</p>`;
const gapHTML = (miss) => `<div class="gap"><i class="cord l"></i><i class="cord r"></i><span>${rangeText(miss)} not written yet</span></div>`;

function shutHTML(b, f, i, beforeGap) {
  const e = b.subject, was = nameAt(e, f.from), label = span(f.from, f.to);
  const nest = f.nested?.length
    ? `<span class="edges" aria-hidden="true">${f.nested.map((p) => `<i><b>${span(p.from, p.to)}</b></i>`).join("")}</span>`
      + `<span class="cutlab">${COUNT[f.nested.length] ?? f.nested.length} shorter accounts folded inside this one</span>`
    : "";
  return `<button class="seg fold${nest ? " nest" : ""}${beforeGap ? " before-gap" : ""}" data-from="${f.from}" style="z-index:${60 - i}" aria-expanded="false" aria-label="Open chapters ${label}">`
    + `<span class="lab">${label}</span>${was !== e.name ? `<span class="was">${esc(was)}</span>` : ""}${nest}</button>`;
}

function spreadHTML(b, f, i, beforeGap) {
  const e = b.subject, was = nameAt(e, f.from);
  const body = f.piece ? `<p class="txt">${prose(b, f.piece.text)}</p>` : f.facts.map((x) => `<p class="txt">${prose(b, x.text)}</p>`).join("");
  return `<div class="seg spread${beforeGap ? " before-gap" : ""}" data-from="${f.from}" style="z-index:${60 - i}"><span class="d top">${span(f.from, f.to)}</span>`
    + `${was !== e.name ? `<p class="wash">${esc(was)}</p>` : ""}${body}</div>`;
}

// The open fold, the reading position: the person, the newest stretch of their story, and Latest, read
// upward from the hem so the newest line touches it.
function openHTML(b, f) {
  const story = f.piece
    ? `<div class="story"><span class="d">${span(f.from, f.to)}</span><p class="lbl">Story so far</p><div class="txt">${prose(b, f.piece.text)}</div></div>`
    : "";
  const latest = b.latest.slice().reverse();
  const cols = !PHONE && story;
  const lat = `<div class="latest"><p class="lbl">Latest</p>${latest.map((x, k) => factHTML(b, x, k === latest.length - 1, cols)).join("")}</div>`;
  return `<div class="seg open" data-from="${f.from}"><h2 class="follow">Following ${esc(b.subject.name)}</h2>`
    + (cols ? `<div class="cols">${story}${lat}</div>` : story + lat) + `</div>`;
}

function stackHTML(b, st) {
  if (st.mode === "rest") { // a reader inside an unwritten stretch sees it between the last line and the hem
    const tail = missingIn(b.v, b.rest.chapter, b.pos + 1);
    return `<div class="seg open rest-only">${factHTML(b, b.rest, true)}</div>${tail.length ? gapHTML(tail) : ""}`;
  }
  const { v, folds } = b, n = folds.length, out = [];
  folds.forEach((f, i) => {
    if (i === n - 1) { out.push(openHTML(b, f)); return; }
    const gapNext = missingIn(v, f.to, folds[i + 1].from);
    out.push(st.spread?.has(f.from) ? spreadHTML(b, f, i, gapNext.length) : shutHTML(b, f, i, gapNext.length));
    if (gapNext.length) out.push(gapHTML(gapNext));
  });
  const tail = missingIn(v, folds[n - 1].to, v.pos + 1); // a reader inside an unwritten stretch
  if (tail.length) out.push(gapHTML(tail));
  return out.join("");
}

function hemHTML(b, st) {
  const notch = st.mode === "rest" ? `Pull back to ${b.stop1}` : st.mode === "stop1" ? `Back to ${b.stop1}` : `Back to ${b.oldest}`;
  return `<div class="hem${st.bow ? " bow" : ""}" data-sid="${esc(b.id)}">${st.staged ? `<span class="tag">${STAGED_LABEL}</span>` : ""}`
    + `<div class="face"><div class="tt"><div class="ttl">${esc(b.title)}</div>${b.chapterTitle ? `<div class="ct">${esc(b.chapterTitle)}</div>` : ""}</div>`
    + `<div class="fin"><span>Finished</span><button class="n" data-sid="${esc(b.id)}" aria-label="Change the last chapter you finished">${b.pos}</button><span>of ${fmt(b.last)}</span></div></div>`
    + `<div class="notch" role="button" tabindex="0" data-sid="${esc(b.id)}" aria-label="${esc(notch)} in ${esc(b.title)}">${esc(notch)}</div>`
    + (PHONE ? `<button class="findk" aria-label="Find a name in ${esc(b.title)}">Find</button>` : "")
    + (st.touch ? `<i class="touch"></i>` : "") + `</div>`;
}

function askHTML(b) {
  if (PHONE) {
    return `<p class="q">Which chapter did you finish?</p><div class="askrow">`
      + `<div class="wheel"><span class="w1">2</span><span class="w2">3</span><input type="number" inputmode="numeric" min="1" max="${b.last}" value="1" aria-label="Last chapter you finished in ${esc(b.title)}"></div>`
      + `<div class="askside"><button class="go" data-sid="${esc(b.id)}">Set chapter and pull</button><span class="of">of ${fmt(b.last)}</span></div></div>`;
  }
  return `<p class="q">Which chapter did you finish?</p><div class="askrow">`
    + `<input class="field" type="number" inputmode="numeric" min="1" max="${b.last}" placeholder="chapter" aria-label="Last chapter you finished in ${esc(b.title)}">`
    + `<span class="of">of ${fmt(b.last)}</span><button class="go" data-sid="${esc(b.id)}">Set chapter and pull</button></div>`;
}

function blindHTML(b, st) {
  if (b.empty) {
    const ask = st.selected ? `${askHTML(b)}<div class="notch">Nothing to pull yet</div>`
      : `<div class="minirow"><button class="set" data-sid="${esc(b.id)}">Set chapter</button><span class="of">${fmt(b.last)} chapters</span></div>`;
    return `<div class="roller bare"><i class="br l"></i><i class="br r"></i></div><div class="hem ask"><div class="ttl">${esc(b.title)}</div>${ask}</div>`;
  }
  return `<div class="roller"><i class="end l"></i><i class="end r"></i><i class="br l"></i><i class="br r"></i></div>`
    + `<div class="cloth"><div class="stack">${stackHTML(b, st)}</div></div>${hemHTML(b, st)}`;
}

function rulerHTML(b) {
  const f = b.folds, out = [];
  for (let i = f.length - 1; i >= 0; i--) {
    out.push(`<div class="tk"><span>${f[i].from}</span></div>`);
    const miss = i > 0 ? missingIn(b.v, f[i - 1].to, f[i].from) : [];
    if (miss.length) out.push(`<div class="tk gapk"><span>${rangeText(miss)} not written yet</span></div>`);
  }
  return out.join("");
}

function winHTML(b, st) {
  return `<section class="win c${b.k % 2}" data-sid="${esc(b.id)}" style="--roll:${st.roll}px"><div class="frame"></div>`
    + `<div class="glass">${st.ruler ? `<div class="ruler">${rulerHTML(b)}</div>` : ""}</div>`
    + `<div class="blind" style="--roll:${st.roll}px">${blindHTML(b, st)}</div>`
    + `${st.wrinkles ? `<svg class="wrinkles" aria-hidden="true"></svg>` : ""}</section>`;
}

// ---------- the staged frames ----------
function readerAt(sid, first) {
  const stored = position.get(sid);
  if (FRAME === 4) return null; // first visit
  if (FRAME === 3) return sid === first ? Math.min(12, stored ?? 12) : null; // an early reader, one book
  if (FRAME) return stored ?? STAGED_AT[sid] ?? null;
  return stored;
}

function stateFor(b, k) {
  const big = k === 0;
  const roll = (d, p) => (PHONE ? p : d);
  if (b.empty) return { selected: FRAME === 4 ? big || !PHONE : big, roll: 13 };
  if (FRAME === 2 && big) return { mode: "full", roll: roll(21, 17), bow: true, touch: true, staged: true, wrinkles: true };
  if (FRAME === 3 && big) return { mode: "full", roll: roll(20, 15), staged: true, spread: PHONE ? new Set() : new Set(b.folds.slice(0, -1).map((f) => f.from)) };
  return { mode: "rest", roll: big ? roll(58, 44) : roll(28, 22), ruler: big && b.folds.length > 1 };
}

function rects(n) {
  const W = innerWidth, H = innerHeight;
  if (PHONE) {
    if (FRAME === 2) return [{ x: 8, y: 8, w: W - 16, h: H - 16 }];
    return [{ x: 8, y: 8, w: W - 16, h: 548 }, { x: 8, y: 566, w: W - 16, h: H - 566 - 8 }].slice(0, n);
  }
  const lw = Math.min(1000, Math.round((W - 160) * 0.78));
  const mx = 80 + lw + 32;
  return [{ x: 80, y: 60, w: lw, h: H - 60 - 16 }, { x: mx, y: 60, w: Math.min(252, W - mx - 40), h: H - 60 - 16 }].slice(0, n);
}

const place = (el, r) => Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });

// Size the visible cloth for a mode; at full pull the story is clipped to whole lines so every pleat fits.
function fit(win, st) {
  const cloth = win.querySelector(".cloth");
  if (!cloth) return;
  const stack = cloth.firstElementChild, blind = win.querySelector(".blind");
  const avail = win.clientHeight - blind.offsetTop - win.querySelector(".roller").offsetHeight - win.querySelector(".hem").offsetHeight - 14;
  let h = stack.offsetHeight;
  if (st.mode === "stop1") h = stack.querySelector(".open").offsetHeight;
  const txt = stack.querySelector(".story .txt");
  if (st.mode === "full" && h > avail && txt) {
    // Give up story lines one at a time, only while that actually shortens the cloth.
    const lh = parseFloat(getComputedStyle(txt).lineHeight);
    let lines = Math.round(txt.offsetHeight / lh);
    txt.classList.add("clip");
    while (h > avail && lines > 2) {
      txt.style.maxHeight = `${(lines - 1) * lh}px`;
      const now = stack.offsetHeight;
      if (now >= h) { txt.style.maxHeight = `${lines * lh}px`; break; }
      lines -= 1;
      h = now;
    }
    if (txt.scrollHeight <= txt.clientHeight + 1) { txt.classList.remove("clip"); txt.style.maxHeight = ""; }
    h = stack.offsetHeight;
  }
  cloth.style.height = `${Math.max(0, Math.min(h, avail))}px`;
}

function placeRuler(win) {
  const ruler = win.querySelector(".ruler");
  if (!ruler) return;
  const blind = win.querySelector(".blind");
  ruler.style.top = `${blind.offsetTop + blind.offsetHeight + 16}px`;
  ruler.style.bottom = "22px";
}

// Tension in the cloth: creases running from the top corners of the last panel down to the thumb.
function drawWrinkles(win) {
  const svg = win.querySelector(".wrinkles");
  if (!svg) return;
  const blind = win.querySelector(".blind"), hem = win.querySelector(".hem");
  const W = win.clientWidth, H = win.clientHeight;
  svg.setAttribute("width", W);
  svg.setAttribute("height", H);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const top = blind.offsetTop + hem.offsetTop, x0 = blind.offsetLeft, x1 = x0 + blind.offsetWidth, cx = (x0 + x1) / 2;
  const reach = PHONE ? 112 : 150;
  const lines = [
    [x0 + 2, top - reach, cx - 90, top - reach * 0.25, cx - 22, top + 6],
    [x0 + 2, top - reach * 0.45, cx - 70, top - 12, cx - 14, top + 9],
    [x1 - 2, top - reach, cx + 90, top - reach * 0.25, cx + 22, top + 6],
    [x1 - 2, top - reach * 0.45, cx + 70, top - 12, cx + 14, top + 9],
  ];
  const d = ([ax, ay, bx, by, ex, ey]) => `M${ax},${ay} Q${bx},${by} ${ex},${ey}`;
  svg.innerHTML = `<defs><filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.4"/></filter></defs>`
    + lines.map((l) => `<path d="${d(l)}" fill="none" stroke="rgba(70,35,0,.15)" stroke-width="7" filter="url(#soft)"/>`
      + `<path d="${d(l.map((n, j) => (j % 2 ? n - 4 : n)))}" fill="none" stroke="rgba(255,238,190,.26)" stroke-width="2.5" filter="url(#soft)"/>`).join("");
}

function layoutAll(books, states) {
  const wins = [...scene.querySelectorAll(".win")];
  const rs = rects(wins.length);
  wins.forEach((win, i) => {
    place(win, rs[i]);
    fit(win, states[i]);
    placeRuler(win);
    drawWrinkles(win);
  });
}

// ---------- live: drag the hem between three stops, tap a name to follow it ----------
const ORDER = ["rest", "stop1", "full"];
function wireLive(books, states) {
  document.body.classList.add("live");
  const rerender = (i, next) => {
    const win = scene.querySelectorAll(".win")[i];
    const before = win.querySelector(".cloth")?.offsetHeight ?? 0;
    states[i] = { ...states[i], ...next };
    const rest = states[i].mode === "rest";
    states[i].ruler = rest && i === 0 && books[i].folds.length > 1;
    states[i].roll = rest ? (i === 0 ? (PHONE ? 44 : 58) : (PHONE ? 22 : 28)) : (PHONE ? 17 : 21);
    const fresh = document.createElement("div");
    fresh.innerHTML = winHTML(books[i], states[i]);
    const nw = fresh.firstElementChild;
    win.replaceWith(nw);
    if (PHONE) {
      const H = innerHeight;
      const r0 = { x: 8, y: 8, w: innerWidth - 16, h: states[0].mode === "rest" ? 548 : H - 16 };
      const ws = [...scene.querySelectorAll(".win")];
      place(ws[0], r0);
      if (ws[1]) place(ws[1], { x: 8, y: r0.y + r0.h + 10, w: innerWidth - 16, h: 270 });
      scene.style.height = `${(ws[1] ? r0.y + r0.h + 290 : r0.h + 16)}px`;
    } else place(nw, rects(books.length)[i]);
    fit(nw, states[i]);
    placeRuler(nw);
    const cloth = nw.querySelector(".cloth");
    if (cloth) {
      const after = cloth.style.height;
      cloth.style.height = `${before}px`;
      void cloth.offsetHeight;
      cloth.classList.add("anim");
      cloth.style.height = after;
    }
  };
  let drag = null;
  scene.addEventListener("pointerdown", (ev) => {
    const hem = ev.target.closest(".hem:not(.ask)");
    if (!hem || ev.target.closest("button")) return;
    drag = { i: books.findIndex((b) => b.id === hem.dataset.sid), y: ev.clientY };
  });
  addEventListener("pointerup", (ev) => {
    if (!drag) return;
    const { i, y } = drag, dy = ev.clientY - y;
    drag = null;
    if (Math.abs(dy) < 24) return;
    const at = ORDER.indexOf(states[i].mode);
    const to = ORDER[Math.max(0, Math.min(2, at + (dy > 0 ? 1 : -1)))];
    if (to !== states[i].mode) rerender(i, { mode: to, spread: new Set() });
  });
  scene.addEventListener("click", (ev) => {
    const t = ev.target;
    const i = books.findIndex((b) => b.id === t.closest("[data-sid]")?.dataset.sid);
    const a = t.closest("a.ref");
    if (a) {
      ev.preventDefault();
      const e = books[i]?.v?.entities.get(a.dataset.id);
      if (e?.facts.length) { follow(books[i], e); rerender(i, { mode: "full", spread: new Set() }); }
      return;
    }
    if (t.closest(".notch")) {
      const at = ORDER.indexOf(states[i].mode);
      rerender(i, { mode: at === 2 ? "rest" : ORDER[at + 1], spread: new Set() });
      return;
    }
    const fold = t.closest(".fold, .spread");
    if (fold) {
      const s = new Set(states[i].spread ?? []);
      const from = Number(fold.dataset.from);
      if (s.has(from)) s.delete(from); else s.add(from);
      rerender(i, { mode: "full", spread: s });
      return;
    }
    const go = t.closest(".go");
    if (go) {
      const n = Number.parseInt(go.closest(".hem").querySelector("input")?.value ?? "", 10);
      if (Number.isInteger(n) && n >= 1 && n <= books[i].last) { position.set(go.dataset.sid, n); location.reload(); }
      return;
    }
    const set = t.closest(".set, .fin .n");
    if (set) {
      const win = scene.querySelectorAll(".win")[i];
      const fresh = document.createElement("div");
      fresh.innerHTML = winHTML({ ...books[i], empty: true }, { selected: true, roll: 13 });
      const nw = fresh.firstElementChild;
      win.replaceWith(nw);
      if (PHONE) place(nw, { x: 8, y: win.offsetTop, w: innerWidth - 16, h: win.offsetHeight }); else place(nw, rects(books.length)[i]);
    }
  });
}

// ---------- start ----------
async function main() {
  document.documentElement.style.setProperty("--weave", `url(${weave(1432)})`);
  await Promise.all(["400 16px Newsreader", "italic 400 16px Newsreader", "500 16px Newsreader", "italic 500 16px Newsreader",
    "600 16px Newsreader", "620 40px Fraunces", "600 40px Fraunces"].map((f) => document.fonts.load(f)));
  const index = await wiki.index();
  const first = index.series[0]?.id;
  const books = await Promise.all(index.series.map(async (s, k) => {
    const m = await wiki.manifestOf(s.id);
    const pos = readerAt(s.id, first);
    const v = pos != null ? await wiki.viewOf(s.id, pos) : null;
    return model(s, m, pos, v, k);
  }));
  const shown = PHONE && FRAME === 2 ? books.slice(0, 1) : books;
  const states = shown.map((b, k) => stateFor(b, k));
  if (!FRAME && shown.every((b) => b.empty)) states.forEach((s, k) => { s.selected = k === 0 || !PHONE; });
  const anyRead = shown.some((b) => !b.empty);
  scene.innerHTML = (PHONE ? "" : `<div class="mark" style="left:80px;top:22px">Chapterwise</div>`
    + (anyRead ? `<button class="find" style="right:76px;top:6px;width:250px">Find a name</button>` : ""))
    + shown.map((b, k) => winHTML(b, states[k])).join("");
  layoutAll(shown, states);
  if (!FRAME) wireLive(shown, states);
  ready();
}

main().catch((err) => {
  scene.innerHTML = `<p style="color:#efe6d2;padding:24px;font:17px Newsreader,serif">Could not open the library: ${esc(err.message)}</p>`;
  ready();
});
