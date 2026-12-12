// The Debrief: a book page where everything is a function of the chapter.
// All story text arrives from the wiki data at run time; nothing about the story is written here.
import { buildView, renderRefs, synopsisFor, weight, rangeText } from "../../core/gate.js";
import { homeHref } from "../../core/routes.js";
import { Wiki, position } from "../../core/wiki.js";
import { Reel, fitOneLine, letterMorph, wordDiff, writeIn, writeOut, reduced, BLUE, INK, EASE, OUT } from "./engine.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || position.series() || "lotm";
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 0;
const PLAY = qs.get("play");
const wiki = new Wiki("../../data");

const $ = (s, r = document) => r.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const SLOTS = [["status", "Status"], ["location", "Where"], ["role", "Role"], ["affiliation", "Belongs to"], ["sequence", "Sequence"]];
const TYPE_ONE = { character: "Character", group: "Group", place: "Place", item: "Item", concept: "Concept", event: "Event" };
const KIND = { rename: "Name learned", standing: "Changed", arrival: "First met" };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const S = {
  m: null, mark: null, at: null, full: null, raw: null, views: new Map(),
  route: { name: "book" }, live: null, lastStep: 0, debrief: null, q: "",
};

// ---------- views ----------
const EMPTY = (n) => ({ pos: n, chapters: [], missing: [], byChapter: new Map(), entities: new Map(), facts: new Map() });
// Any chapter at or below the bookmark is derived from chapters already fetched for the bookmark.
function viewAt(n) {
  if (n == null || n < S.m.first_chapter || !S.full) return EMPTY(n ?? 0);
  if (n >= S.mark) return S.full;
  if (!S.views.has(n)) {
    if (S.views.size > 48) S.views.delete(S.views.keys().next().value);
    S.views.set(n, buildView(S.raw, n));
  }
  return S.views.get(n);
}
async function loadMark(n) {
  S.mark = n;
  S.views.clear();
  if (n == null) { S.full = null; S.raw = null; return; }
  S.full = await wiki.at(n);
  S.raw = [...S.full.chapters, ...S.full.missing.map((c) => ({ chapter: c, missing: true }))];
}

const plain = (text, view) => renderRefs(text, view, (e, label) => label, (s) => s);
const rich = (text, view) => renderRefs(text, view, (e, label) => `<a href="#/e/${esc(e.id)}">${esc(label)}</a>`, esc);
const wght = (e) => Math.round(clamp(260 + 92 * Math.log2(1 + weight(e)), 260, 720));
const sizeClass = (e) => (weight(e) >= 60 ? "big" : weight(e) >= 14 ? "mid" : "");

// ---------- the chapter bar ----------
function barHTML() {
  return `<div class="row">
      <button id="prev" class="step" aria-label="Previous chapter">&lsaquo;</button>
      <button id="num" class="num" aria-label="Set the chapter you have read up to"><span class="n"></span><span class="cap"></span></button>
      <button id="next" class="step" aria-label="Next chapter">&rsaquo;</button>
    </div>
    <div id="track" class="track" role="slider" tabindex="0" aria-label="Chapter">
      <div class="rail"></div><div class="gaps"></div><div class="fill"></div><div class="flag" title="Your bookmark"></div><div class="thumb"></div>
    </div>`;
}
function paintBar() {
  const bar = $("#bar");
  bar.hidden = S.mark == null;
  if (S.mark == null) return;
  const lo = S.m.first_chapter, hi = Math.max(S.mark, lo + 1);
  const pct = (n) => `${((clamp(n, lo, hi) - lo) / (hi - lo)) * 100}%`;
  $(".n", bar).textContent = S.at;
  const looking = S.at < S.mark;
  $(".cap", bar).innerHTML = looking
    ? `looking back from ${S.mark}`
    : `your bookmark <span>of ${S.m.last_chapter}</span>`;
  bar.classList.toggle("back", looking);
  const next = $("#next");
  const atMark = S.at >= S.mark && S.mark < S.m.last_chapter;
  next.classList.toggle("onward", atMark);
  next.innerHTML = atMark ? "+1" : "&rsaquo;";
  next.setAttribute("aria-label", atMark ? `I have read chapter ${S.mark + 1}: move my bookmark` : "Next chapter");
  $("#prev").disabled = S.at <= lo;
  $(".fill", bar).style.width = pct(S.at);
  $(".thumb", bar).style.left = pct(S.at);
  const t = $("#track");
  t.setAttribute("aria-valuemin", lo);
  t.setAttribute("aria-valuemax", S.mark);
  t.setAttribute("aria-valuenow", S.at);
  // Unwritten stretches inside what the reader has read, shown as such.
  const runs = [];
  for (const c of S.full?.missing ?? []) {
    const r = runs[runs.length - 1];
    if (r && c === r[1] + 1) r[1] = c; else runs.push([c, c]);
  }
  $(".gaps", bar).innerHTML = runs.map(([a, b]) =>
    `<i class="${(b - a + 1) / (hi - lo) < 0.3 ? "narrow" : ""}" style="left:${pct(a - 0.5)};width:calc(${pct(b + 0.5)} - ${pct(a - 0.5)})"><b>not written yet</b></i>`).join("");
}
function wireBar() {
  const t = $("#track");
  const fromX = (x) => {
    const r = t.getBoundingClientRect();
    const lo = S.m.first_chapter;
    return Math.round(lo + clamp((x - r.left) / r.width, 0, 1) * (S.mark - lo));
  };
  let raf = 0, want = null;
  const go = (n) => { want = n; if (!raf) raf = requestAnimationFrame(() => { raf = 0; setAt(want); }); };
  // The drag is tracked by pointer id on the window, so a finger that slides off the 44 px track keeps
  // scrubbing; capture is a bonus where the browser grants it.
  let drag = null;
  t.addEventListener("pointerdown", (e) => {
    if (S.debrief) return;
    drag = e.pointerId;
    try { t.setPointerCapture(e.pointerId); } catch { /* not an active pointer */ }
    t.classList.add("drag");
    go(fromX(e.clientX));
  });
  addEventListener("pointermove", (e) => { if (drag === e.pointerId) { e.preventDefault(); go(fromX(e.clientX)); } }, { passive: false });
  const end = (e) => { if (drag === e.pointerId) { drag = null; t.classList.remove("drag"); } };
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
  t.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key];
    if (d) { e.preventDefault(); setAt(clamp(S.at + d, S.m.first_chapter, S.mark)); }
  });
  $("#prev").onclick = () => setAt(S.at - 1);
  $("#next").onclick = () => (S.at >= S.mark ? commit(S.mark + 1) : setAt(S.at + 1));
  $("#num").onclick = openSet;
}

// ---------- setting the bookmark ----------
function openSet() {
  const d = $("#set");
  $("#setn").value = S.mark ?? "";
  $("#setn").max = S.m.last_chapter;
  $("#setmax").textContent = S.m.last_chapter;
  d.showModal();
  $("#setn").focus();
}
async function commit(n) {
  if (!Number.isInteger(n) || n < 0 || n > S.m.last_chapter) return;
  const from = S.mark;
  position.set(SID, n);
  await loadMark(n);
  if (from != null && n > from) return debrief(from, n, {});
  if (from == null && n >= S.m.first_chapter) return debrief(0, n, {});
  S.at = n;
  render();
}

// ---------- pages ----------
function notes(view) {
  const out = [];
  const miss = view.missing ?? [];
  if (miss.length) out.push(`Chapters ${rangeText(miss)} are not written in this wiki yet. What you read there is not here.`);
  if (view.pos > S.m.extracted_through) out.push(`Nothing after chapter ${S.m.extracted_through} is written yet.`);
  return out.map((t) => `<p class="note">${esc(t)}</p>`).join("");
}

function castOrder(view) {
  return [...view.entities.values()];
}
function nameEl(e) {
  return `<a class="nm t-${esc(e.type)} ${sizeClass(e)}" data-id="${esc(e.id)}" href="#/e/${esc(e.id)}" style="font-weight:${wght(e)}">${esc(e.name)}</a>`;
}
function bookHTML(view) {
  const list = castOrder(view);
  return `<section class="book"><div class="side">
    <p class="kicker">${esc(S.m.title)}</p>
    <h1 class="at">The cast ${view.pos >= S.m.first_chapter ? "at" : "before"} chapter <span class="atn">${Math.max(view.pos, S.m.first_chapter)}</span></h1>
    <p class="lede">Everyone you have met, in the order you met them. The heavier the name, the more you know. Upright names are people; slanted ones are places, groups and things.</p>
    <div class="notes">${notes(view)}</div>
    <div class="find"><input id="q" type="search" placeholder="Find a name" autocomplete="off" aria-label="Find a name" value="${esc(S.q)}"><ol class="hits" id="hits"></ol></div>
    </div><div class="main">
    <p class="cast" id="cast">${list.map(nameEl).join(" ")}</p>
    ${list.length ? "" : `<p class="empty">No one yet at chapter ${view.pos}.</p>`}
  </div></section>`;
}

function storyItems(e, view) {
  const { pieces, uncovered } = synopsisFor(e);
  const items = [
    ...pieces.map((p) => ({ key: `p${p.from}-${p.to}`, at: p.from, label: p.from === p.to ? `Chapter ${p.from}` : `Chapters ${p.from}–${p.to}`, text: p.text })),
    ...uncovered.map((f) => ({ key: `f${f.id}`, at: f.chapter, label: `Chapter ${f.chapter}`, text: f.text })),
  ];
  return items.sort((a, b) => a.at - b.at);
}
function itemHTML(it, view) {
  return `<li data-key="${esc(it.key)}"><span class="ch">${esc(it.label)}</span><p>${rich(it.text, view)}</p></li>`;
}
const hasSlots = (e) => SLOTS.some(([k]) => e.slots.has(k));
function akaText(e) {
  return e.aliases.length ? `Also called ${e.aliases.map((a) => a.name).join(", ")}` : "";
}
function entryHTML(id, view) {
  const e = view.entities.get(id);
  const atMark = S.full?.entities.get(id);
  if (!atMark) {
    return `<section class="entry"><a class="backlink" href="#/">The cast</a>
      <h1 class="name">Nothing here</h1><p class="lede">Nothing by that link is in the wiki up to chapter ${S.mark ?? 0}.</p></section>`;
  }
  return `<section class="entry" data-id="${esc(id)}"><div class="side">
    <a class="backlink" href="#/">The cast</a>
    <p class="kind">${e ? `${TYPE_ONE[e.type] ?? esc(e.type)}, first met in chapter ${e.intro}` : `Not met yet at chapter ${view.pos}. You first meet them in chapter ${atMark.intro}.`}</p>
    <h1 class="name" id="name">${e ? esc(e.name) : ""}</h1>
    <p class="aka" id="aka">${e ? esc(akaText(e)) : ""}</p>
    <div class="notes">${notes(view)}</div>
    </div><div class="main">
    <h2>Standing at chapter <span class="atn">${view.pos}</span></h2>
    <dl class="slots" id="slots">${SLOTS.map(([k, label]) => {
      const f = e?.slots.get(k);
      return `<div data-slot="${k}" ${f ? "" : "hidden"}><dt>${label}</dt><dd>${f ? rich(f.text, view) : ""}</dd></div>`;
    }).join("")}</dl>
    <p class="noslots" ${e && hasSlots(e) ? "hidden" : ""}>Nothing recorded yet.</p>
    <h2>Story so far</h2>
    <ol class="story" id="story">${e ? storyItems(e, view).map((it) => itemHTML(it, view)).join("") : ""}</ol>
  </div></section>`;
}

function onboardHTML() {
  return `<section class="onboard">
    <p class="kicker">${esc(S.m.title)}${S.m.author ? `, by ${esc(S.m.author)}` : ""}</p>
    <h1>Where are you in the story?</h1>
    <p class="lede">Tell it the last chapter you finished. It debriefs you on what you know by then, the few changes that matter most first, and shows nothing after your chapter.</p>
    <form id="onb" class="setrow"><input id="onbn" type="number" inputmode="numeric" min="0" max="${S.m.last_chapter}" placeholder="Chapter" aria-label="Last chapter you finished"><button>Debrief me</button></form>
    <p class="small">${esc(S.m.title)} has ${S.m.last_chapter} chapters.${S.m.note ? ` ${esc(S.m.note)}` : ""}</p>
  </section>`;
}

function render() {
  if (S.live) { S.live.finish(); S.live = null; }
  const st = $("#stage");
  const view = viewAt(S.at);
  if (S.mark == null) {
    st.innerHTML = onboardHTML();
    $("#onb").onsubmit = (ev) => { ev.preventDefault(); commit(Number($("#onbn").value)); };
  } else if (S.route.name === "entity") {
    st.innerHTML = entryHTML(S.route.id, view);
  } else {
    st.innerHTML = bookHTML(view);
    wireFind();
  }
  paintBar();
}

// ---------- find ----------
function wireFind() {
  const q = $("#q");
  if (!q) return;
  q.oninput = () => { S.q = q.value; paintFind(); };
  q.onkeydown = (e) => { if (e.key === "Enter") { const a = $("#hits a"); if (a) location.hash = a.getAttribute("href"); } };
  paintFind();
}
function paintFind() {
  const view = viewAt(S.at);
  const words = S.q.toLowerCase().split(/\s+/).filter(Boolean);
  const cast = $("#cast");
  const hits = $("#hits");
  if (!cast || !hits) return;
  if (!words.length) { cast.classList.remove("filtering"); hits.innerHTML = ""; cast.querySelectorAll(".hit").forEach((n) => n.classList.remove("hit")); return; }
  const found = [...view.entities.values()].filter((e) => {
    const hay = [e.name, ...e.aliases.map((a) => a.name)].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const ids = new Set(found.map((e) => e.id));
  cast.classList.add("filtering");
  cast.querySelectorAll(".nm").forEach((n) => n.classList.toggle("hit", ids.has(n.dataset.id)));
  hits.innerHTML = found.sort((a, b) => weight(b) - weight(a)).slice(0, 6).map((e) =>
    `<li><a href="#/e/${esc(e.id)}"><span>${esc(e.name)}</span><small>${TYPE_ONE[e.type] ?? esc(e.type)}, from chapter ${e.intro}</small></a></li>`).join("")
    || `<li class="none">No name like that at chapter ${view.pos}.</li>`;
}

// ---------- changing in place ----------
function setAt(n) {
  if (S.mark == null) return;
  n = clamp(n, S.m.first_chapter, S.mark);
  if (n === S.at) return;
  const prev = viewAt(S.at), next = viewAt(n);
  S.at = n;
  const now = performance.now();
  const fast = now - S.lastStep < 320;
  S.lastStep = now;
  if (S.live) S.live.finish();
  const show = new Reel();
  const k = reduced() ? 0 : fast ? 0.45 : 1;
  if (S.route.name === "entity") updateEntry(show, prev, next, k);
  else updateBook(show, prev, next, k);
  paintBar();
  S.live = show;
  if (k === 0) show.finish(); else show.start();
}

function updateBook(show, prev, next, k) {
  const cast = $("#cast");
  if (!cast) return render();
  $(".atn").textContent = next.pos;
  $(".notes").innerHTML = notes(next);
  const empty = $(".book .empty");
  if (empty) empty.remove();
  const nodes = new Map([...cast.querySelectorAll(".nm")].map((n) => [n.dataset.id, n]));
  const order = castOrder(next);
  const keep = new Set(order.map((e) => e.id));
  const leaving = [...nodes.keys()].filter((id) => !keep.has(id));
  const arriving = order.filter((e) => !nodes.has(e.id));
  const big = leaving.length + arriving.length > 60;
  for (const id of leaving) {
    const n = nodes.get(id);
    nodes.delete(id);
    if (big || !k) { n.remove(); continue; }
    const w = n.getBoundingClientRect().width;
    show.anim(n, [{ width: `${w}px`, opacity: 1 }, { width: "0px", opacity: 0, marginRight: "0px" }], 0, 420 * k, EASE);
    show.onDone(() => n.remove());
  }
  let before = null;
  for (const e of order) {
    let n = nodes.get(e.id);
    if (!n) {
      const t = document.createElement("template");
      t.innerHTML = nameEl(e);
      n = t.content.firstChild;
      if (before) before.after(n, document.createTextNode(" ")); else cast.prepend(n, document.createTextNode(" "));
      if (k) {
        if (big) show.anim(n, [{ opacity: 0, color: BLUE }, { opacity: 1, color: BLUE, offset: 0.5 }, { opacity: 1, color: INK }], 0, 700 * k, "linear");
        else {
          const w = n.getBoundingClientRect().width;
          show.anim(n, [
            { width: "0px", color: BLUE, clipPath: "inset(0 100% 0 0)" },
            { width: `${w}px`, color: BLUE, clipPath: "inset(0 0% 0 0)", offset: 0.55 },
            { width: `${w}px`, color: INK, clipPath: "inset(0 0% 0 0)" },
          ], 0, 900 * k, OUT);
        }
      }
    } else {
      const w0 = Number(n.style.fontWeight), w1 = wght(e);
      if (n.textContent !== e.name) {
        const from = n.textContent;
        n.textContent = e.name;
        if (k && !big) {
          show.anim(n, [{ color: BLUE }, { color: INK }], 0, 900 * k, "linear");
        }
        n.title = from;
      }
      if (w0 !== w1) {
        n.style.fontWeight = w1;
        if (k && !big) show.anim(n, [{ fontWeight: w0 }, { fontWeight: w1 }], 0, 500 * k, EASE);
      }
      n.className = `nm t-${e.type} ${sizeClass(e)}`;
    }
    before = n;
  }
  paintFind();
}

function updateEntry(show, prev, next, k) {
  const sec = $(".entry[data-id]");
  if (!sec) return render();
  const id = sec.dataset.id;
  const a = prev.entities.get(id), b = next.entities.get(id);
  if (!a || !b) { // crossing the first meeting: rebuild, and write the name in
    render();
    if (b && k) {
      const s = new Reel(), host = $("#name");
      letterMorph(s, host, "", b.name, 0, 900 * k);
      s.onDone(() => (host.textContent = b.name));
      S.live = s;
      s.start();
    }
    return;
  }
  sec.querySelectorAll(".atn").forEach((n) => (n.textContent = next.pos));
  $(".notes", sec).innerHTML = notes(next);
  if (a.name !== b.name) {
    const host = $("#name");
    if (k) { letterMorph(show, host, a.name, b.name, 0, 1300 * k); show.onDone(() => (host.textContent = b.name)); }
    else host.textContent = b.name;
  }
  $("#aka").textContent = akaText(b);
  for (const [slot] of SLOTS) {
    const row = $(`[data-slot="${slot}"]`, sec);
    const dd = $("dd", row);
    const fa = a.slots.get(slot), fb = b.slots.get(slot);
    if (fa?.id === fb?.id) continue;
    if (fa && fb) {
      if (k) { wordDiff(show, dd, plain(fa.text, prev), plain(fb.text, next), 0, 1500 * k); show.onDone(() => (dd.innerHTML = rich(fb.text, next))); }
      else dd.innerHTML = rich(fb.text, next);
    } else if (fb) {
      row.hidden = false;
      dd.innerHTML = rich(fb.text, next);
      if (k) writeIn(show, row, 0, 900 * k);
    } else {
      if (k) { writeOut(show, row, 0, 500 * k); show.onDone(() => { row.hidden = true; dd.innerHTML = ""; }); }
      else { row.hidden = true; dd.innerHTML = ""; }
    }
  }
  $(".noslots", sec).hidden = hasSlots(b);
  const story = $("#story");
  const want = storyItems(b, next);
  const keys = new Set(want.map((it) => it.key));
  const have = new Map([...story.children].map((li) => [li.dataset.key, li]));
  for (const [key, li] of have) {
    if (keys.has(key)) continue;
    have.delete(key);
    if (k) { writeOut(show, li, 0, 450 * k); show.onDone(() => li.remove()); } else li.remove();
  }
  let before = null;
  want.forEach((it, i) => {
    let li = have.get(it.key);
    if (!li) {
      const t = document.createElement("template");
      t.innerHTML = itemHTML(it, next);
      li = t.content.firstChild;
      if (before) before.after(li); else story.prepend(li);
      if (k) writeIn(show, li, 120 * k + Math.min(i, 6) * 40, 1000 * k);
    }
    before = li;
  });
}

// ---------- the debrief ----------
function diffViews(A, B) {
  const renames = [], standing = [], arrivals = [], grew = [];
  for (const e of B.entities.values()) {
    const a = A.entities.get(e.id);
    const w = weight(e);
    if (!a) { arrivals.push({ kind: "arrival", e, w, score: w }); continue; }
    if (a.name !== e.name) renames.push({ kind: "rename", e, w, from: a.name, score: w * 3 + 20 });
    let best = null;
    for (const [slot, label] of SLOTS) {
      const fa = a.slots.get(slot), fb = e.slots.get(slot);
      if (fb && fa && fa.id !== fb.id) {
        const c = { kind: "standing", e, w, slot, label, fa, fb, score: w * 1.5 + (slot === "status" ? 10 : 0) };
        if (!best || c.score > best.score) best = c;
      }
    }
    if (best) standing.push(best);
    if (e.facts.length > a.facts.length) grew.push({ e, n: e.facts.length - a.facts.length });
  }
  const byScore = (x, y) => y.score - x.score;
  const pool = [...renames, ...standing, ...arrivals].sort(byScore);
  const acts = [], used = new Set();
  for (const c of pool) {
    if (acts.length >= 4) break;
    if (used.has(c.e.id)) continue;
    used.add(c.e.id);
    acts.push(c);
  }
  return { acts, renames, standing: standing.sort(byScore), arrivals: arrivals.sort(byScore), grew };
}

const words = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function countLine(d, unwritten) {
  const parts = [
    d.renames.length && words(d.renames.length, "name learned", "names learned"),
    d.standing.length && words(d.standing.length, "standing changed", "standings changed"),
    d.arrivals.length && words(d.arrivals.length, "new name", "new names"),
    d.grew.length && words(d.grew.length, "story grew", "stories grew"),
  ].filter(Boolean);
  let line = parts.length ? parts.join(", ") : "nothing recorded changed";
  if (unwritten.length) line += `. Chapters ${rangeText(unwritten)} are not written yet`;
  return line[0].toUpperCase() + line.slice(1) + ".";
}
const actLabel = (c) => (c.kind === "standing" ? `${c.label} changed` : c.kind === "rename" ? "Name learned" : "First met");
const BEAT = 2600;

let glideId = 0;
function glide(to, ms) {
  const id = ++glideId, from = scrollY, t0 = performance.now();
  if (!ms || Math.abs(to - from) < 2) { scrollTo(0, to); return; }
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const step = (now) => {
    if (id !== glideId) return;
    const x = Math.min(1, (now - t0) / ms);
    scrollTo(0, from + (to - from) * ease(x));
    if (x < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function measureText(el, text) {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
  probe.textContent = text;
  el.append(probe);
  const w = probe.getBoundingClientRect().width;
  probe.remove();
  return w;
}

// The cast page as the stage: every change plays where it lives in the paragraph. Non-held changes fill
// in as one sweep in reading order; the top-ranked few then get a beat each, in place.
function castBeats(reel, A, B, d, ctx) {
  const cast = $("#cast");
  $(".book .empty")?.remove();
  const held = new Map(d.acts.map((c) => [c.e.id, c]));
  const nodes = new Map([...cast.querySelectorAll(".nm")].map((n) => [n.dataset.id, n]));
  const order = castOrder(B);
  // 1. Structure at B: arriving names inserted at their own place in the paragraph.
  let before = null;
  const arrivals = [];
  for (const e of order) {
    let n = nodes.get(e.id);
    if (!n) {
      const t = document.createElement("template");
      t.innerHTML = nameEl(e);
      n = t.content.firstChild;
      if (before) before.after(n, document.createTextNode(" ")); else cast.prepend(n, document.createTextNode(" "));
      nodes.set(e.id, n);
      arrivals.push(e);
    }
    before = n;
  }
  // 2. Held changes: build their morphs and notes while the paragraph is at its natural layout.
  const heldEls = [];
  const plans = [];
  for (const c of d.acts) {
    const n = nodes.get(c.e.id);
    n.classList.add("held");
    if (c.kind === "rename") {
      n.textContent = c.from;
      const w0 = n.getBoundingClientRect().width;
      plans.push({ c, n, w0 });
    } else if (c.kind === "arrival") plans.push({ c, n });
    else {
      const note = document.createElement("span");
      note.className = "pnote";
      note.innerHTML = `<span class="pk">${esc(c.label)}</span><span class="pt"></span>`;
      n.after(note);
      plans.push({ c, n, note });
    }
  }
  // 3. The sweep list, in reading order.
  const A_ = (id) => A.entities.get(id);
  const sweep = [];
  for (const e of order) {
    if (held.has(e.id)) continue;
    const a = A_(e.id);
    if (!a) sweep.push({ kind: "arrival", e });
    else {
      if (a.name !== e.name) sweep.push({ kind: "rename", e, from: a.name });
      if (wght(a) !== wght(e)) sweep.push({ kind: "weight", e, w0: wght(a) });
    }
  }
  const heavy = arrivals.length > 60;
  const SW = sweep.length ? clamp(600 + sweep.length * 18, 900, 2200) : 0;
  const S0 = 500;
  ctx.TB = S0 + SW + (SW ? 300 : 0);
  // Widths for write-ins, measured before any animation holds them shut.
  const width = new Map();
  for (const e of arrivals) width.set(e.id, nodes.get(e.id).getBoundingClientRect().width);
  plans.forEach((p, i) => {
    const tb = ctx.TB + i * BEAT;
    p.tb = tb;
    const { c, n } = p;
    const fs = parseFloat(getComputedStyle(n).fontSize);
    const em = (px) => `${(px / fs).toFixed(3)}em`;
    if (c.kind !== "standing") {
      // The name swells where it sits (the paragraph makes room), changes, and settles back to size.
      const room = cast.getBoundingClientRect().width * 0.9;
      const widest = Math.max(p.w0 ?? 0, measureText(n, c.e.name), measureText(n, c.from ?? ""));
      const up = clamp(room / Math.max(1, widest), 1, 2.3);
      reel.anim(n, [
        { fontSize: `${fs}px` }, { fontSize: `${fs * up}px`, offset: 400 / BEAT },
        { fontSize: `${fs * up}px`, offset: (BEAT - 500) / BEAT }, { fontSize: `${fs}px` },
      ], tb, BEAT, EASE);
    }
    if (c.kind === "rename") {
      letterMorph(reel, n, c.from, c.e.name, tb + 550, 1500);
      const w1 = n.getBoundingClientRect().width;
      reel.anim(n, [{ width: em(p.w0) }, { width: em(w1) }], tb + 750, 1100, EASE);
    } else if (c.kind === "arrival") {
      letterMorph(reel, n, "", c.e.name, tb + 500, 1300);
      const w = n.getBoundingClientRect().width;
      reel.anim(n, [{ width: "0em", marginRight: "0px" }, { width: em(w) }], tb + 150, 450, OUT);
    } else {
      wordDiff(reel, $(".pt", p.note), plain(c.fa.text, A), plain(c.fb.text, B), tb + 650, 1500);
      const h = p.note.getBoundingClientRect().height;
      reel.anim(p.note, [
        { height: "0px", opacity: 0 },
        { height: `${h}px`, opacity: 1, offset: 300 / (BEAT - 100) },
        { height: `${h}px`, opacity: 1, offset: (BEAT - 500) / (BEAT - 100) },
        { height: "0px", opacity: 0 },
      ], tb + 100, BEAT - 100, EASE);
    }
    // The proof mark: the name is underlined in blue for its beat.
    reel.anim(n, [
      { boxShadow: "inset 0 -3px 0 rgba(35,70,214,0)" },
      { boxShadow: `inset 0 -3px 0 ${BLUE}`, offset: 0.12 },
      { boxShadow: `inset 0 -3px 0 ${BLUE}`, offset: 0.85 },
      { boxShadow: "inset 0 -3px 0 rgba(35,70,214,0)" },
    ], tb, BEAT, "linear");
    heldEls.push({ c, el: n, tb });
  });
  // 4. The sweep.
  const many = sweep.filter((x) => x.kind === "weight").length > 150;
  sweep.forEach((x, i) => {
    const at = S0 + (i / Math.max(1, sweep.length)) * Math.max(0, SW - 600);
    const n = nodes.get(x.e.id);
    if (x.kind === "arrival") {
      if (heavy) reel.anim(n, [{ opacity: 0, color: BLUE }, { opacity: 1, color: BLUE, offset: 0.4 }, { opacity: 1, color: INK }], at, 700, "linear");
      else {
        const w = width.get(x.e.id);
        reel.anim(n, [
          { width: "0px", marginRight: "0px", color: BLUE, clipPath: "inset(0 100% 0 0)" },
          { width: `${w}px`, color: BLUE, clipPath: "inset(0 0% 0 0)", offset: 0.5 },
          { width: `${w}px`, color: INK, clipPath: "inset(0 0% 0 0)" },
        ], at, 750, OUT);
      }
    } else if (x.kind === "rename") {
      n.textContent = x.from;
      reel.at(at, () => { n.textContent = x.e.name; });
      reel.anim(n, [{ color: INK }, { color: BLUE, offset: 0.2 }, { color: INK }], at, 900, "linear");
    } else if (!many) {
      reel.anim(n, [{ fontWeight: x.w0 }, { fontWeight: wght(x.e) }], at, 600, EASE);
    }
  });
  const first = arrivals.find((e) => !held.has(e.id));
  return {
    sweep: SW ? { t: S0 - 200, el: first ? nodes.get(first.id) : null, label: `Filling in ${words(sweep.length, "change", "changes")} in reading order` } : null,
    beats: heldEls.map(({ c, el, tb }) => ({ t: tb, el, kind: c.kind, id: c.e.id, label: `${actLabel(c)}: ${c.e.name}` })),
    end: ctx.TB + plans.length * BEAT,
  };
}

// An entry page as the stage: this entry's own lines change, one beat each.
function entryBeats(reel, A, B, id, d) {
  const sec = $(".entry[data-id]");
  if (!sec) return { beats: [], end: 1600, none: true };
  const a = A.entities.get(id), b = B.entities.get(id);
  if (!b) return { beats: [], end: 1600, none: true };
  const beats = [];
  let tb = 500;
  const push = (el, label, len = BEAT) => { beats.push({ t: tb, el, label, kind: "entry" }); const t = tb; tb += len; return t; };
  if (!a) {
    // First met inside the stretch: the whole entry arrives.
    $("#stage").innerHTML = entryHTML(id, B);
    const host = $("#name");
    const t1 = push(host, `First met: ${b.name}`, 2000);
    letterMorph(reel, host, "", b.name, t1 + 300, 1200);
    const rows = [...$("#slots").children].filter((r) => !r.hidden);
    if (rows.length) { const t2 = push(rows[0], "Standing", 1800); rows.forEach((r, i) => writeIn(reel, r, t2 + 200 + i * 150, 900)); }
    const lis = [...$("#story").children];
    if (lis.length) { const t3 = push(lis[0], "Story so far", 2200); lis.forEach((li, i) => writeIn(reel, li, t3 + 200 + Math.min(i, 8) * 140, 1000)); }
    return { beats, end: tb };
  }
  sec.querySelectorAll(".atn").forEach((n) => reel.at(400, () => (n.textContent = B.pos)));
  reel.at(400, () => { $(".notes", sec).innerHTML = notes(B); });
  if (a.name !== b.name) {
    const host = $("#name");
    const t = push(host, `Name learned: ${b.name}`);
    letterMorph(reel, host, a.name, b.name, t + 400, 1600);
    reel.at(t + 2000, () => { $("#aka").textContent = akaText(b); });
  }
  for (const [slot, label] of SLOTS) {
    const row = $(`[data-slot="${slot}"]`, sec);
    const dd = $("dd", row);
    const fa = a.slots.get(slot), fb = b.slots.get(slot);
    if (fa?.id === fb?.id) continue;
    if (fa && fb) {
      const t = push(row, `${label} changed`);
      wordDiff(reel, dd, plain(fa.text, A), plain(fb.text, B), t + 350, 2000);
    } else if (fb) {
      row.hidden = false;
      dd.innerHTML = rich(fb.text, B);
      $(".noslots", sec).hidden = true;
      const t = push(row, `${label} recorded`, 1800);
      writeIn(reel, row, t + 250, 1100);
    } else {
      const t = push(row, `${label} no longer recorded`, 1400);
      writeOut(reel, row, t + 250, 800);
    }
  }
  const story = $("#story");
  const want = storyItems(b, B);
  const keys = new Set(want.map((it) => it.key));
  const have = new Map([...story.children].map((li) => [li.dataset.key, li]));
  const added = [], removed = [];
  for (const [key, li] of have) if (!keys.has(key)) removed.push(li);
  let before = null;
  for (const it of want) {
    let li = have.get(it.key);
    if (!li) {
      const t = document.createElement("template");
      t.innerHTML = itemHTML(it, B);
      li = t.content.firstChild;
      if (before) before.after(li); else story.prepend(li);
      added.push(li);
    }
    before = li;
  }
  if (added.length || removed.length) {
    const t = push(added[0] ?? removed[0], `Story so far: ${words(added.length, "new line", "new lines")}`, 1400 + Math.min(added.length, 8) * 160);
    removed.forEach((li) => writeOut(reel, li, t + 200, 700));
    added.forEach((li, i) => writeIn(reel, li, t + 300 + Math.min(i, 8) * 160, 1000));
  }
  return { beats, end: tb, none: !beats.length };
}

// Plays a debrief from one chapter to another on the page the reader is on. The page starts at `from`
// and ends exactly on the settled page at `to`, whether it plays out, is skipped or is seeked.
function debrief(from, to, opts = {}) {
  if (S.debrief) S.debrief.show.finish();
  if (S.live) { S.live.finish(); S.live = null; }
  const A = from > 0 ? viewAt(from) : EMPTY(0), B = viewAt(to);
  const d = diffViews(A, B);
  const unwritten = (B.missing ?? []).filter((c) => c > from);
  const span = from > 0 ? (to - from === 1 ? `chapter ${to}` : `chapters ${from + 1} to ${to}`) : `chapters 1 to ${to}`;
  const cap = $("#debrief");
  const y0 = scrollY;
  cap.hidden = false;
  cap.innerHTML = `<div class="cap-row">
      <p class="cap-what"><b>${opts.replay ? "Replay" : "Debrief"}</b> <span>${from > 0 ? esc(span) : `what you know by chapter ${to}`}</span></p>
      <button id="skip" class="skip">Skip</button>
    </div>
    <p class="cap-step" id="capstep" aria-live="polite"></p>
    <p class="cap-counts">${esc(countLine(d, unwritten))}</p>
    <div class="prog"><i></i></div>`;
  document.body.classList.add("debriefing");
  const settle = () => {
    cap.hidden = true;
    cap.innerHTML = "";
    S.debrief = null;
    document.body.classList.remove("debriefing");
    S.at = to;
    render();
    glideId++;
    scrollTo(0, y0);
  };
  if (reduced() && !opts.hold) {
    // Reduced motion: no travel. The settled page at once, the changed names marked in blue,
    // and the caption listing what changed until the reader closes it.
    S.at = to;
    render();
    for (const c of d.acts) $(`#cast .nm[data-id="${CSS.escape(c.e.id)}"]`)?.classList.add("marked");
    $("#capstep").textContent = d.acts.map((c) => `${actLabel(c)}: ${c.e.name}`).join("; ");
    $("#skip").textContent = "Close";
    const run = { show: { finish: settle }, timeline: { beats: [], T: 0 }, d, reducedPath: true };
    $("#skip").onclick = settle;
    S.debrief = run;
    return run;
  }
  S.at = from;
  render();
  S.at = to;
  paintBar();
  const reel = new Reel();
  const ctx = {};
  const plan = S.route.name === "entity" ? entryBeats(reel, A, B, S.route.id, d) : castBeats(reel, A, B, d, ctx);
  if (S.route.name !== "entity") {
    const atn = $(".atn");
    if (atn) reel.at((ctx.TB ?? 500) - 150, () => { atn.parentNode.firstChild.textContent = "The cast at chapter "; atn.textContent = to; $(".book .notes").innerHTML = notes(B); });
  }
  const T = plan.end + 500;
  const step = (text) => () => { const el = $("#capstep"); if (el) el.textContent = text; };
  // The page glides to each change: one eased scroll of 650 ms, frame by frame, so the caption and the
  // bar never lag; a seek or a skip jumps there at once.
  const go = (el) => () => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const capH = $("#debrief").getBoundingClientRect().height, barH = $("#bar").getBoundingClientRect().height;
    const mid = capH + (innerHeight - capH - barH) / 2;
    const max = document.documentElement.scrollHeight - innerHeight;
    const to = clamp(Math.round(scrollY + r.top + r.height / 2 - mid), 0, Math.max(0, max));
    glide(to, reel.seeking || reduced() ? 0 : 650);
  };
  const n = plan.beats.length;
  if (plan.sweep) { reel.at(plan.sweep.t, step(plan.sweep.label)); reel.at(plan.sweep.t, go(plan.sweep.el)); }
  else if (!n) reel.at(0, step(plan.none ? `Nothing changed for this entry by chapter ${to}.` : "Nothing to play."));
  plan.beats.forEach((bt, i) => {
    reel.at(bt.t, step(`${i + 1} of ${n}. ${bt.label}`));
    reel.at(bt.t, go(bt.el));
  });
  reel.at(T - 400, step(`Settled at chapter ${to}.`));
  reel.anim($(".prog i", cap), [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 0, T - 400, "linear");
  const run = { show: reel, timeline: { beats: plan.beats, T, TB: ctx.TB ?? 500 }, d };
  S.debrief = run;
  $("#skip").onclick = () => reel.finish();
  if (opts.hold) return run;
  reel.onDone(settle);
  reel.start();
  return run;
}

// ---------- boot ----------
function route() {
  const h = location.hash.replace(/^#/, "");
  const m = h.match(/^\/e\/([^/?]+)/);
  S.route = m ? { name: "entity", id: decodeURIComponent(m[1]) } : { name: "book" };
}

function ready() {
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
}

async function main() {
  S.m = await wiki.open(SID);
  document.title = `${S.m.title} · The Debrief`;
  $("#top").innerHTML = `<a class="home" href="${homeHref("../../")}">Chapterwise</a><span class="book-t">${esc(S.m.title)}</span>`;
  $("#bar").innerHTML = barHTML();
  wireBar();
  $("#setmax").textContent = S.m.last_chapter;
  $("#setform").onsubmit = (ev) => {
    if (ev.submitter?.value === "cancel") return;
    commit(Number($("#setn").value));
  };
  await loadMark(position.get(SID));
  S.at = S.mark;
  route();
  await document.fonts.ready;
  addEventListener("hashchange", () => { route(); render(); scrollTo(0, 0); });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && S.debrief) { S.debrief.show.finish(); return; }
    if (e.target.closest("input, dialog, [role=slider]") || S.mark == null) return;
    if (e.key === "/") { const q = $("#q"); if (q) { e.preventDefault(); q.focus(); } }
    if (e.key === "ArrowLeft") setAt(S.at - (e.shiftKey ? 10 : 1));
    if (e.key === "ArrowRight") setAt(S.at + (e.shiftKey ? 10 : 1));
  });

  if (FRAME && S.mark != null && S.mark >= 12) {
    // Four staged moments of the real page, all a replay of chapters 10 to 12 for a reader at the bookmark.
    const d = diffViews(viewAt(10), viewAt(12));
    const goEntry = (id) => { history.replaceState(null, "", `#/e/${encodeURIComponent(id)}`); route(); };
    if (FRAME === 3) { const st = d.standing[0] ?? d.acts[0]; if (st) goEntry(st.e.id); }
    if (FRAME === 4) {
      const a0 = d.acts[0];
      if (a0) goEntry(a0.e.id);
      S.at = 12;
      render();
      ready();
      return;
    }
    const run = debrief(10, 12, { replay: true, hold: true });
    const { beats, TB } = run.timeline;
    if (FRAME === 1) run.show.seek(Math.round(TB * 0.62));
    if (FRAME === 2) run.show.seek(beats[0] ? beats[0].t + 500 + 800 : TB);
    if (FRAME === 3) {
      const bt = beats.find((x) => / changed$/.test(x.label)) ?? beats[0];
      run.show.seek(bt ? bt.t + 350 + 700 : 600);
    }
    ready();
    return;
  }
  render();
  ready();
  if (PLAY && S.mark != null) setTimeout(() => play(PLAY), 60);
}

function play(name) {
  const top = S.mark;
  if (name === "advance" && top >= 12) debrief(10, 12, { replay: true });
  if (name === "jump" && top >= 90) debrief(60, 90, { replay: true });
  if (name === "whole") debrief(0, top, { replay: true });
  if (name === "scrub") {
    location.hash = "#/";
    route();
    S.at = Math.min(1, top);
    render();
    let n = 1;
    const iv = setInterval(() => { n++; if (n > Math.min(32, top)) return clearInterval(iv); setAt(n); }, 75);
  }
}

window.__debrief = { setAt: (n) => setAt(n), commit: (n) => commit(n), debrief: (a, b) => debrief(a, b, { replay: true }), state: S };
main().catch((err) => {
  $("#stage").innerHTML = `<p class="note">Could not load the wiki: ${esc(err.message)}</p>`;
  throw err;
});
