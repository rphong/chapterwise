// If We Meet Again (sketch). A home page that hands a reader's own underline back to them when the wiki
// next mentions the person it was under. All story text comes from the gated view (site/core/wiki.js).
// The reader's marks live only in this page's localStorage, never in the wiki's data.
import { Wiki, position } from "../../core/wiki.js";
import { bookHref } from "../../core/routes.js";
import { refIds, renderRefs, synopsisFor, rangeText, weight } from "../../core/gate.js";
import { stagedSamples, cutAt, afterSlip, placeOnRuns, strokeMarkup, INK_DEFS, lineRuns, rangeOf } from "./stroke.js";

const KEY = "chapterwise:if-we-meet-again:marks";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const wiki = new Wiki("../../data");
const frame = Number(new URLSearchParams(location.search).get("frame")) || 0;
const app = document.querySelector("#app");

const plain = (text, view) => renderRefs(text, view, (e, label) => label, (s) => s);
const rich = (text, view, hl) => renderRefs(text, view, (e, label) => `<span class="ref${e.id === hl ? " hl" : ""}">${esc(label)}</span>`, esc);
const seedOf = (s) => [...s].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0), 2166136261);
const nextAfter = (e, c) => [...e.appearances].filter((a) => a > c).sort((a, b) => a - b)[0] ?? null;

// ---------- the reader's marks (local only: series, fact id, chapter marked, offsets, samples) ----------
const loadMarks = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const saveMarks = (m) => localStorage.setItem(KEY, JSON.stringify(m));

// STAGED: no reader made this mark. Rule, applied to the view at the reader's chapter: characters whose own
// facts stop inside the current written stretch, whose next appearance is named in that chapter's summary;
// the longest wait between the last fact and the return wins (then the later return, then weight).
// The mark sits under the first clause of that last fact, after the subject's own name.
function stageMark(sid, view) {
  const stretch = Math.max(0, ...view.missing.filter((c) => c < view.pos)) + 1;
  let best = null;
  for (const e of view.entities.values()) {
    if (e.type !== "character" || !e.facts.length) continue;
    const m = Math.max(...e.facts.map((f) => f.chapter));
    const r = nextAfter(e, m);
    if (m < stretch || r == null) continue;
    if (!refIds(view.byChapter.get(r)?.summary ?? "").includes(e.id)) continue;
    const key = [r - m, r, weight(e)];
    const i = best ? key.findIndex((k, n) => k !== best.key[n]) : -1;
    if (!best || (i >= 0 && key[i] > best.key[i])) best = { e, m, key };
  }
  if (!best) return null;
  const fact = best.e.facts.filter((f) => f.chapter === best.m).sort((a, b) => b.order - a.order)[0];
  const text = plain(fact.text, view);
  const lead = fact.text.match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]\s*/);
  const start = lead && lead[1] === best.e.id ? plain(lead[0], view).length : 0;
  const stop = text.slice(start).search(/[;.]/);
  const end = stop < 0 ? text.length : start + stop;
  return { v: 1, series: sid, fact: fact.id, markedAt: best.m, start, end, staged: true, samples: stagedSamples(seedOf(fact.id)) };
}

// Join a mark back to the gated view. A mark made after the reader's chapter is hidden completely.
function joinMark(mark, view) {
  if (mark.markedAt > view.pos) return null;
  const fact = view.facts.get(mark.fact);
  const e = fact && view.entities.get(fact.about);
  if (!e) return null;
  const r = nextAfter(e, mark.markedAt);
  let back = null;
  if (r != null) {
    const fs = [...view.facts.values()].filter((f) => f.chapter === r).sort((a, b) => a.order - b.order);
    const f = fs.find((x) => x.about === e.id || refIds(x.text).includes(e.id));
    back = f ? { kind: f.about === e.id ? "about" : "mentions", fact: f, chapter: r }
      : { kind: "summary", text: view.byChapter.get(r).summary, chapter: r };
  }
  const gapBetween = r != null && view.missing.some((c) => c > mark.markedAt && c < r);
  return { mark, fact, e, r, back, gapBetween };
}

// ---------- drawing ----------
function layer(host) {
  let svg = host.querySelector(":scope > svg.ink-layer");
  if (!svg) {
    host.insertAdjacentHTML("beforeend", `<svg class="ink-layer" aria-hidden="true">${INK_DEFS}<g filter="url(#felt)"></g></svg>`);
    svg = host.lastElementChild;
  }
  return svg.querySelector("g");
}
const uMaxOf = (mark) => Math.max(...mark.samples.map((s) => s[1]));

function underline(host, el, mark, { tCut = null, range = null, nib = 0.34 } = {}) {
  const runs = lineRuns(range ?? rangeOf(el, mark.start, mark.end), host, 0);
  const em = parseFloat(getComputedStyle(el).fontSize);
  const pts = placeOnRuns(cutAt(mark.samples, tCut), runs, em, null, uMaxOf(mark), { bow: 0.06, rise: 0.05 });
  const g = layer(host);
  g.insertAdjacentHTML("beforeend", strokeMarkup(pts, nib * em));
  if (tCut != null && pts.length) {
    // Where the nib is now: the frame is frozen mid-gesture.
    const tip = pts[pts.length - 1];
    g.parentNode.insertAdjacentHTML("beforeend", `<circle class="nib" cx="${tip.x.toFixed(1)}" cy="${tip.y.toFixed(1)}" r="${(nib * em * 1.3).toFixed(1)}"/>`);
  }
  return { runs, pts, em };
}

function freeStroke(host, mark, x0, x1, base, em, nib = 0.3) {
  const pts = placeOnRuns(mark.samples, [{ left: x0, right: x1, base }], em, null, uMaxOf(mark), { bow: 0.3, rise: 0.22 });
  layer(host).insertAdjacentHTML("beforeend", strokeMarkup(pts, nib * em));
  return pts;
}

const factLine = (f, view, hl) => `<p class="fact"><span class="ch">ch. ${f.chapter}</span> ${rich(f.text, view, hl)}${
  f.correctedBy ? ` <span class="corr">corrected at ch. ${f.correctedBy.chapter}</span>` : ""}</p>`;

// ---------- frames ----------
function splitTitle(t) {
  const w = t.split(" ");
  return w.length < 2 ? [t, ""] : [w.slice(0, -1).join(" "), w[w.length - 1]];
}

function frameHome(books, ret) {
  const rows = books.map((b) => {
    const field = `<label class="field"><span>finished chapter</span><input type="number" inputmode="numeric" value="${b.pos ?? ""}" placeholder="—" aria-label="Finished chapter of ${esc(b.title)}"></label>`;
    if (ret && ret.sid === b.id && ret.j.r != null) {
      const [top, bottom] = splitTitle(b.title);
      const j = ret.j;
      return `<li class="book opened">
        <a class="title" href="${esc(bookHref(b.id, "../../"))}">${esc(top)}</a>
        <div class="wedge" id="wedge">
          <p class="meta from">your underline · chapter ${j.mark.markedAt}</p>
          <a class="who" id="who" href="?frame=3">${esc(j.e.name)}</a>
          <p class="meta to" id="to">${j.gapBetween ? "next written mention" : "back"} · chapter ${j.r}</p>
        </div>
        <div class="row"><a class="title" href="${esc(bookHref(b.id, "../../"))}">${esc(bottom)}</a>${field}</div>
      </li>`;
    }
    return `<li class="book"><div class="row"><a class="title" href="${esc(bookHref(b.id, "../../"))}">${esc(b.title)}</a>${field}</div></li>`;
  }).join("");
  app.innerHTML = `<header class="mast"><span class="brand">Chapterwise</span><span class="sub">your library</span></header><ol class="library">${rows}</ol>`;
  if (!ret) return;
  const wedge = document.querySelector("#wedge"), who = document.querySelector("#who"), to = document.querySelector("#to");
  const W = wedge.getBoundingClientRect(), N = who.getBoundingClientRect(), T = to.getBoundingClientRect();
  const em = parseFloat(getComputedStyle(who).fontSize) * 1.25;
  const base = N.bottom - W.top + em * 0.55;
  const x0 = N.left - W.left - em * 0.2;
  // The span ends where the overshoot, scaled with it, lands under the return chapter.
  const x1 = x0 + (T.right - W.left - x0) / uMaxOf(ret.j.mark);
  freeStroke(wedge, ret.j.mark, x0, Math.max(x0 + 40, x1), base, em, 0.48);
}

function frameClip(view, j) {
  const f = j.fact;
  app.innerHTML = `<section class="clip">
    <p class="kicker"><span class="who-s">${esc(j.e.name)}</span> · chapter ${f.chapter} · underlined when you had finished chapter ${j.mark.markedAt}</p>
    <div class="host" id="host"><p class="quote" id="q">${rich(f.text, view)}</p></div>
    <svg class="trace" id="trace" aria-hidden="true"></svg>
    <p class="clock" id="clock"></p>
  </section>`;
  const host = document.querySelector("#host"), q = document.querySelector("#q");
  const all = j.mark.samples, T = all[all.length - 1][0];
  const tCut = afterSlip(all);
  underline(host, q, j.mark, { tCut });
  const n = all.filter((s) => s[0] <= tCut).length;
  drawTrace(document.querySelector("#trace"), all, tCut);
  document.querySelector("#clock").textContent = `${(tCut / 1000).toFixed(2)} s of ${(T / 1000).toFixed(2)} s · pen sample ${n} of ${all.length} · replayed at the speed it was drawn`;
}

// The recording itself: where along the words the thumb was (it dips at the slip) and how hard it pressed.
function drawTrace(svg, all, tCut) {
  const W = svg.clientWidth, H = svg.clientHeight, T = all[all.length - 1][0];
  const lo = Math.min(...all.map((s) => s[1])), hi = Math.max(...all.map((s) => s[1]));
  const X = (t) => (t / T) * W, Y = (u) => H * 0.92 - ((u - lo) / (hi - lo)) * H * 0.8;
  const cut = cutAt(all, tCut);
  const line = (pts) => pts.map((s, i) => `${i ? "L" : "M"}${X(s[0]).toFixed(1)},${Y(s[1]).toFixed(1)}`).join("");
  const band = (pts) => `${pts.map((s, i) => `${i ? "L" : "M"}${X(s[0]).toFixed(1)},${(H * 0.92 - s[3] * H * 0.3).toFixed(1)}`).join("")}L${X(pts[pts.length - 1][0]).toFixed(1)},${H * 0.92}L0,${H * 0.92}Z`;
  const dots = cut.map((s) => `<circle cx="${X(s[0]).toFixed(1)}" cy="${Y(s[1]).toFixed(1)}" r="2.2"/>`).join("");
  svg.innerHTML = `<path class="p-all" d="${band(all)}"/><path class="p-now" d="${band(cut)}"/>
    <path class="u-all" d="${line(all)}"/><path class="u-now" d="${line(cut)}"/><g class="dots">${dots}</g>
    <line class="now" x1="${X(tCut)}" x2="${X(tCut)}" y1="0" y2="${H}"/>
    <text x="0" y="12">where the thumb was along the words</text><text x="0" y="${H - 2 + 16}">pressure</text>`;
}

function frameReturn(view, j, books) {
  const e = j.e;
  const latest = e.facts.slice().sort((a, b) => b.chapter - a.chapter || b.order - a.order).slice(0, 2);
  const marked = latest.find((f) => f.id === j.fact.id);
  const others = latest.filter((f) => f.id !== j.fact.id);
  const back = j.back;
  const backText = back.kind === "summary" ? back.text : back.fact.text;
  const backLabel = back.kind === "about" ? "about him" : "mentions him";
  app.innerHTML = `<section class="ret" id="ret">
    <header class="ret-head"><a class="lib" href="?frame=1">Library</a><h1 class="name">${esc(e.name)}</h1></header>
    <div class="cols">
      <div class="col then">
        <p class="label"><b>About him</b> · ch. ${j.fact.chapter} · your underline</p>
        <p class="quote mid" id="q">${rich(j.fact.text, view)}</p>
        ${marked ? "" : `<p class="note">Not among his latest facts any more.</p>`}
        ${others.length ? `<p class="label sm">and before it</p>${others.map((f) => factLine(f, view, e.id)).join("")}` : ""}
      </div>
      <div class="col now" id="now">
        <p class="label"><b>${backLabel}</b> · <span class="cite" id="cite">ch. ${j.r}</span>${j.gapBetween ? " · next written mention" : ""}</p>
        <p class="quote back">${rich(backText, view, e.id)}</p>
        <p class="why">Your underline came back because the wiki named him again.</p>
        <a class="story" href="?frame=4">Story · ${esc(e.name)}</a>
      </div>
    </div>
  </section>`;
  const host = document.querySelector("#ret"), q = document.querySelector("#q");
  underline(host, q, j.mark);
  // The same gesture, handed back under his name where the wiki mentions him again.
  const hl = document.querySelector("#now .quote .ref.hl");
  if (hl) {
    const r = document.createRange(); r.selectNodeContents(hl);
    underline(host, hl, j.mark, { range: r });
  }
}

function frameStory(view, j, book) {
  const e = j.e;
  const { pieces, uncovered } = synopsisFor(e);
  const items = [...pieces.map((p) => ({ c: p.from, html: `<article class="piece"><p class="range">chapters ${p.from}–${p.to}</p><p>${rich(p.text, view, e.id)}</p>${
      (p.basis ?? []).includes(j.fact.id) ? `<p class="drew"><svg class="tiny" id="tiny" aria-hidden="true"></svg>this draws on the fact you underlined at chapter ${j.mark.markedAt}</p>` : ""}</article>` })),
    ...uncovered.map((f) => ({ c: f.chapter, html: factLine(f, view, e.id) }))].sort((a, b) => a.c - b.c);
  const gaps = view.missing.length ? `<p class="gap">The wiki: chapters ${esc(rangeText(view.missing))} not written yet.</p>` : "";
  app.innerHTML = `<section class="story-page">
    <header class="bar"><a class="lib" href="?frame=1">Library</a><span>${esc(book.title)} · finished chapter ${view.pos}</span></header>
    <h1 class="name">${esc(e.name)}</h1>
    <p class="label">Story so far</p>
    ${items.map((x) => x.html).join("")}
    ${gaps}
    <div class="pad" id="pad"><p>Underline to keep</p><span class="rule"></span></div>
  </section>`;
  const tiny = document.querySelector("#tiny");
  if (tiny) {
    tiny.innerHTML = `${INK_DEFS}<g></g>`;
    const pts = placeOnRuns(j.mark.samples, [{ left: 4, right: 60, base: 14 }], 14, null, uMaxOf(j.mark));
    tiny.querySelector("g").innerHTML = strokeMarkup(pts, 0.2 * 14);
  }
  livePad(document.querySelector("#pad"));
}

// The empty surface records a real gesture (live mode only; frames stay deterministic).
function livePad(pad) {
  if (frame) return;
  let samples = null, t0 = 0, box = null;
  pad.addEventListener("pointerdown", (ev) => {
    pad.setPointerCapture(ev.pointerId);
    box = pad.getBoundingClientRect(); t0 = ev.timeStamp; samples = [];
    pad.querySelector("svg.ink-layer")?.remove();
  });
  pad.addEventListener("pointermove", (ev) => {
    if (!samples) return;
    for (const p of ev.getCoalescedEvents?.() ?? [ev]) {
      samples.push([Math.round(p.timeStamp - t0), (p.clientX - box.left) / box.width, (p.clientY - box.top - box.height * 0.6) / 40, p.pressure || 0.6]);
    }
    const g = layer(pad);
    g.innerHTML = strokeMarkup(placeOnRuns(samples, [{ left: 0, right: box.width, base: box.height * 0.6 }], 40, null, 1.2), 8);
  });
  pad.addEventListener("pointerup", () => { samples = null; });
}

// ---------- start ----------
async function init() {
  const index = await wiki.index();
  const books = await Promise.all(index.series.map(async (s) => {
    const m = await wiki.manifestOf(s.id);
    return { id: s.id, title: m.title ?? s.title, author: m.author, pos: position.get(s.id) };
  }));
  const views = new Map();
  for (const b of books) if (b.pos != null) views.set(b.id, await wiki.viewOf(b.id, b.pos));

  let marks = loadMarks();
  const active = position.series() ?? books.find((b) => b.pos != null)?.id;
  if (!marks.length && active && views.has(active)) {
    const staged = stageMark(active, views.get(active));
    if (staged) { marks = [staged]; saveMarks(marks); }
  }
  let ret = null;
  for (const mark of marks) {
    const view = views.get(mark.series);
    const j = view && joinMark(mark, view);
    if (j && j.r != null && (!ret || j.r > ret.j.r)) ret = { sid: mark.series, j, view };
  }
  await document.fonts.ready;
  await Promise.all(["400 20px Newsreader", "italic 400 20px Newsreader", "300 20px Fraunces", "italic 400 20px Fraunces"].map((f) => document.fonts.load(f)));

  const f = ret ? frame || 1 : 1;
  document.body.dataset.frame = String(f);
  if (f === 1) frameHome(books, ret);
  else if (f === 2) frameClip(ret.view, ret.j);
  else if (f === 3) frameReturn(ret.view, ret.j, books);
  else frameStory(ret.view, ret.j, books.find((b) => b.id === ret.sid));
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
}

init().catch((err) => {
  app.innerHTML = `<p class="err">${esc(err.message)}</p>`;
  document.documentElement.dataset.cwReady = "1";
});
