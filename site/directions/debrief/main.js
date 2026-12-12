// The Debrief: a wiki entry that shows when and why you came to believe it.
// All story text arrives from the wiki data at run time; nothing about the story is written here.
import { buildView, renderRefs, synopsisFor, weight, rangeText } from "../../core/gate.js";
import { homeHref } from "../../core/routes.js";
import { Wiki, position } from "../../core/wiki.js";
import { Reel, span, spans, clauseDiff, firstSentence, reduced, BLUE, INK, INK2 } from "./engine.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || position.series() || "lotm";
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 0;
const PLAY = qs.get("play");
// This page's own memory: the bookmark before the last move forward, for "since chapter X".
const SINCE_KEY = `chapterwise-debrief:${SID}:since`;

const $ = (s, r = document) => r.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const SLOTS = [["status", "Status"], ["location", "Where"], ["role", "Role"], ["affiliation", "Belongs to"], ["sequence", "Sequence"]];
const TYPE_ONE = { character: "Character", group: "Group", place: "Place", item: "Item", concept: "Concept", event: "Event" };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const words = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const STAGE = 1300; // one identity change, ms

const S = {
  m: null, wiki: new Wiki("../../data"), mark: null, at: null, full: null, raw: null, views: new Map(),
  route: { name: "book" }, q: "", live: null, since: null,
};

// ---------- views ----------
const EMPTY = (n) => ({ pos: n, chapters: [], missing: [], byChapter: new Map(), entities: new Map(), facts: new Map() });
// Any chapter at or below the bookmark is rebuilt from chapters already fetched for the bookmark.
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
  S.full = null;
  S.raw = null;
  if (n == null) return;
  S.full = await S.wiki.viewOf(SID, n);
  S.raw = [...S.full.chapters, ...S.full.missing.map((c) => ({ chapter: c, missing: true }))];
}

const plain = (text, view) => renderRefs(text, view, (e, label) => label, (s) => s);
const rich = (text, view) => renderRefs(text, view, (e, label) => `<a href="#/e/${esc(e.id)}">${esc(label)}</a>`, esc);
const wght = (e) => Math.round(clamp(260 + 92 * Math.log2(1 + weight(e)), 260, 720));
const sizeClass = (e) => (weight(e) >= 60 ? "big" : weight(e) >= 14 ? "mid" : "");

function notes(view) {
  const out = [];
  if (view.missing?.length) out.push(`Chapters ${rangeText(view.missing)} are not written in this wiki yet. What you read there is not here.`);
  if (view.pos > S.m.extracted_through) out.push(`Nothing after chapter ${S.m.extracted_through} is written yet.`);
  return out.map((t) => `<p class="note">${esc(t)}</p>`).join("");
}

// ---------- identity: two reserved baselines ----------
function prevName(e) {
  if (!e?.nameSince) return null;
  const before = viewAt(e.nameSince - 1).entities.get(e.id);
  if (before && before.name !== e.name) return before.name;
  return e.aliases.length ? e.aliases[e.aliases.length - 1].name : null;
}
const kindLine = (e) => `${TYPE_ONE[e.type] ?? e.type}, first met in chapter ${e.intro}`;
function identState(e, view) {
  if (!e) return { title: "", l2: `Not met yet at chapter ${view.pos}` };
  const p = prevName(e);
  return p ? { title: e.name, alias: p, sfx: `, until chapter ${e.nameSince}` } : { title: e.name, l2: kindLine(e) };
}
const identKey = (st) => `${st.title}|${st.alias ?? ""}|${st.sfx ?? st.l2 ?? ""}`;
function identHTML(st) {
  const l2 = st.alias ? `<span class="alias">${esc(st.alias)}</span><span class="sfx">${esc(st.sfx)}</span>` : `<span class="kindl">${esc(st.l2 ?? "")}</span>`;
  return `<span class="l1"><span class="title">${esc(st.title)}</span></span><span class="l2">${l2}</span>`;
}
function fitTitle(root) {
  const l1 = $(".l1", root), t = $(".title", root);
  if (!l1 || !t) return;
  t.style.fontSize = "";
  const base = parseFloat(getComputedStyle(t).fontSize);
  const w = t.getBoundingClientRect().width, avail = l1.clientWidth;
  if (w > avail && w > 0) t.style.fontSize = `${Math.floor(base * (avail / w) * 0.98)}px`;
}
function paintIdent(root, st) {
  root.innerHTML = identHTML(st);
  fitTitle(root);
}
const same = (a, b) => String(a ?? "").toLowerCase().trim() === String(b ?? "").toLowerCase().trim();

// Stages low -> high inside root. The intact old title travels to line 2 when it becomes the alias;
// one advancing edge of blue reveals the new title. Played reversed, it is the same motion backwards.
function stageIdent(change, root, low, high) {
  paintIdent(root, low);
  const rr = root.getBoundingClientRect();
  const lowT = $(".title", root), lowRect = lowT.getBoundingClientRect();
  const lowSize = parseFloat(getComputedStyle(lowT).fontSize);
  const lowL2 = $(".l2", root), lowL2Rect = lowL2.getBoundingClientRect(), lowL2Html = lowL2.innerHTML;
  paintIdent(root, high);
  const hiT = $(".title", root), hiRect = hiT.getBoundingClientRect();
  const alias = $(".alias", root);
  const travels = !!(high.alias && low.title && same(high.alias, low.title));
  const ease = "cubic-bezier(.55,0,.25,1)";
  if (low.title && !same(low.title, high.title)) {
    const g = document.createElement("span");
    g.className = "ghost";
    g.textContent = low.title;
    g.style.cssText = `left:${lowRect.left - rr.left}px;top:${lowRect.top - rr.top}px;font-size:${lowSize}px`;
    root.append(g);
    if (travels) {
      const ar = alias.getBoundingClientRect();
      const s = parseFloat(getComputedStyle(alias).fontSize) / lowSize;
      change.track(g, spans({
        transform: ["translate(0px,0px) scale(1)", `translate(${ar.left - lowRect.left}px,${ar.top - lowRect.top}px) scale(${s})`],
        color: [INK, INK2],
      }, 0, 0.42, ease));
      change.track(g, [{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.97 }, { opacity: 0, offset: 1 }]);
      change.track(alias, [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.97 }, { opacity: 1, offset: 1 }]);
    } else {
      change.track(g, span("opacity", 1, 0, 0.04, 0.32));
    }
  }
  if (lowL2Html !== $(".l2", root).innerHTML) {
    // What line 2 said before fades out in place; what it says after fades in, except the travelling phrase.
    const g2 = document.createElement("span");
    g2.className = "ghost2";
    g2.innerHTML = lowL2Html;
    g2.style.cssText = `left:${lowL2Rect.left - rr.left}px;top:${lowL2Rect.top - rr.top}px;width:${lowL2Rect.width}px`;
    g2.querySelector(".alias")?.style.setProperty("visibility", same(low.alias, high.alias) ? "visible" : "hidden");
    root.append(g2);
    change.track(g2, span("opacity", 1, 0, 0, 0.28));
    const sfx = $(".sfx", root), kind = $(".kindl", root);
    if (sfx) change.track(sfx, span("opacity", 0, 1, 0.72, 0.95));
    if (kind) change.track(kind, span("opacity", 0, 1, 0.6, 0.9));
    if (alias && !travels) change.track(alias, span("opacity", 0, 1, 0.5, 0.8));
  }
  if (high.title && !same(low.title, high.title)) {
    const clip = (r) => `inset(-25% ${r}% -25% 0%)`;
    change.track(hiT, [
      { clipPath: clip(100), color: BLUE, offset: 0 },
      { clipPath: clip(100), color: BLUE, offset: 0.3, easing: ease },
      { clipPath: clip(0), color: BLUE, offset: 0.82 },
      { clipPath: clip(0), color: INK, offset: 1 },
    ]);
    const edge = document.createElement("span");
    edge.className = "edge";
    edge.style.cssText = `left:${hiRect.left - rr.left}px;top:${hiRect.top - rr.top}px;height:${hiRect.height}px`;
    root.append(edge);
    change.track(edge, [
      { transform: "translateX(0px)", opacity: 0, offset: 0 },
      { transform: "translateX(0px)", opacity: 1, offset: 0.3, easing: ease },
      { transform: `translateX(${hiRect.width}px)`, opacity: 1, offset: 0.82 },
      { transform: `translateX(${hiRect.width}px)`, opacity: 0, offset: 0.9 },
      { transform: `translateX(${hiRect.width}px)`, opacity: 0, offset: 1 },
    ]);
  }
}

// ---------- what changed: the card ----------
const slotHistory = (e, slot) => e.facts.filter((f) => f.slot === slot);
function latestChange(e) {
  if (!e) return null;
  const c = [];
  if (e.nameSince) c.push({ kind: "rename", chapter: e.nameSince, rank: 3, fact: e.slots.get("name") ?? e.facts.find((f) => f.chapter === e.nameSince) });
  for (const [slot, label] of SLOTS) {
    const h = slotHistory(e, slot);
    if (h.length >= 2) c.push({ kind: "correction", slot, label, chapter: h[h.length - 1].chapter, rank: slot === "status" ? 2 : 1, before: h[h.length - 2], after: h[h.length - 1] });
  }
  if (e.facts[0]) c.push({ kind: "met", chapter: e.intro, rank: 0, fact: e.facts[0] });
  c.sort((a, b) => b.chapter - a.chapter || b.rank - a.rank);
  return c[0] ?? null;
}
function runsHTML(list, flag, cls, tag) {
  let out = "", buf = [], on = null;
  const flush = () => {
    if (!buf.length) return;
    const t = esc(buf.join(" "));
    out += (out ? " " : "") + (on ? `<${tag} class="${cls}">${t}</${tag}>` : t);
    buf = [];
  };
  for (const w of list) {
    if (on !== w[flag]) { flush(); on = w[flag]; }
    buf.push(w.t);
  }
  flush();
  return out;
}
// A correction: the earlier wording with only the superseded clause struck through its middle, and the
// replacement directly below it, new words in blue.
function corrHTML(before, after, view, open = true) {
  const d = clauseDiff(plain(before.text, view), plain(after.text, view));
  return `<div class="corr${open ? " open" : ""}">
    <p class="was"><span class="wl">Chapter ${before.chapter} said</span> ${runsHTML(d.old, "d", "del", "s")}</p>
    <p class="now"><span class="wl">Chapter ${after.chapter} says</span> ${runsHTML(d.new, "i", "ins", "span")}</p>
    <button class="tog" type="button" aria-expanded="${open}">${open ? "Hide" : "Show"} the earlier wording</button>
  </div>`;
}
function cardHTML(chg, view) {
  if (!chg) return "";
  if (chg.kind === "correction") return `<p class="when">${esc(chg.label)} changed in chapter ${chg.after.chapter}</p>${corrHTML(chg.before, chg.after, view, true)}`;
  const head = chg.kind === "rename" ? `Named in chapter ${chg.chapter}` : `First met in chapter ${chg.chapter}`;
  return `<p class="when">${head}</p>${chg.fact ? `<p class="said">${rich(firstSentence(chg.fact.text), view)}</p>` : ""}`;
}

// ---------- the entry ----------
function storyGroups(e, view) {
  const { pieces, uncovered } = synopsisFor(e);
  const items = [
    ...pieces.map((p) => ({ key: `p${p.from}-${p.to}`, at: p.from, label: p.from === p.to ? `Chapter ${p.from}` : `Chapters ${p.from}–${p.to}`, text: p.text })),
    ...uncovered.map((f) => ({ key: `f${f.id}`, at: f.chapter, label: `Chapter ${f.chapter}`, text: f.text })),
  ].sort((a, b) => a.at - b.at);
  const groups = [];
  for (const it of items) {
    const g = groups[groups.length - 1];
    if (g && g.label === it.label) g.items.push(it); else groups.push({ label: it.label, items: [it] });
  }
  return groups;
}
function restHTML(e, view) {
  const shownAlias = prevName(e);
  const others = e.aliases.map((a) => a.name).filter((n) => !same(n, shownAlias));
  const slots = SLOTS.filter(([k]) => e.slots.has(k));
  const groups = storyGroups(e, view);
  return `${others.length ? `<p class="aka">Also called ${esc(others.join(", "))}</p>` : ""}
    ${slots.length ? `<section class="nowsec"><h2>Now</h2><dl class="slots">${slots.map(([k, label]) => {
      const h = slotHistory(e, k);
      const f = e.slots.get(k);
      const prev = h.length >= 2 ? h[h.length - 2] : null;
      return `<div data-slot="${k}"><dt>${label}</dt><dd>${prev ? corrHTML(prev, f, view, false) : ""}<p class="cur">${rich(f.text, view)}</p></dd></div>`;
    }).join("")}</dl></section>` : ""}
    ${groups.length ? `<section class="story"><h2>Story so far</h2>${groups.map((g) => `<section class="grp" data-key="${esc(g.label)}"><h3>${esc(g.label)}</h3>${g.items.map((it) => `<p data-key="${esc(it.key)}">${rich(it.text, view)}</p>`).join("")}</section>`).join("")}</section>` : ""}`;
}
function entryHTML(id, view) {
  const e = view.entities.get(id);
  const atMark = S.full?.entities.get(id);
  if (!atMark) {
    return `<article class="entry"><a class="backlink" href="#/">The cast</a>
      <h1 class="plainh">Nothing here</h1><p class="said">Nothing by that link is in the wiki up to chapter ${S.mark ?? 0}.</p></article>`;
  }
  return `<article class="entry" data-id="${esc(id)}">
    <a class="backlink" href="#/">The cast</a>
    <h1 class="ident" id="ident">${identHTML(identState(e, view))}</h1>
    <section class="card" id="card">${e ? cardHTML(latestChange(e), view) : `<p class="when">You first meet this entry in chapter ${atMark.intro}.</p>`}</section>
    <div class="notes">${notes(view)}</div>
    <div id="rest">${e ? restHTML(e, view) : ""}</div>
  </article>`;
}

function updateEntry(prev, next, animate) {
  const sec = $(".entry[data-id]");
  if (!sec) return render();
  const id = sec.dataset.id;
  const a = prev.entities.get(id), b = next.entities.get(id);
  const sa = identState(a, prev), sb = identState(b, next);
  const ca = a ? cardHTML(latestChange(a), prev) : `<p class="when">You first meet this entry in chapter ${S.full.entities.get(id).intro}.</p>`;
  const cb = b ? cardHTML(latestChange(b), next) : `<p class="when">You first meet this entry in chapter ${S.full.entities.get(id).intro}.</p>`;
  const root = $("#ident"), card = $("#card");
  const oldKeys = new Set([...sec.querySelectorAll("#rest [data-key]")].map((n) => n.dataset.key));
  $(".notes", sec).innerHTML = notes(next);
  $("#rest").innerHTML = b ? restHTML(b, next) : "";
  const identChanged = identKey(sa) !== identKey(sb), cardChanged = ca !== cb;
  if (cardChanged) {
    const was = parseFloat(card.style.minHeight) || 0;
    card.style.minHeight = "0px";
    let h = was;
    for (const html of [ca, cb]) { card.innerHTML = html; h = Math.max(h, card.offsetHeight); }
    card.innerHTML = ca;
    card.style.minHeight = `${h}px`;
  }
  if (!animate || (!identChanged && !cardChanged)) {
    if (identChanged) paintIdent(root, sb);
    if (cardChanged) card.innerHTML = cb;
    return;
  }
  const forward = next.pos > prev.pos;
  const change = new Reel(STAGE);
  if (identChanged) stageIdent(change, root, forward ? sa : sb, forward ? sb : sa);
  if (cardChanged) stageCard(change, card, forward ? ca : cb, forward ? cb : ca);
  change.onDone(() => { paintIdent(root, sb); card.innerHTML = cb; });
  // New story lines are new knowledge: they arrive blue and settle to ink.
  if (forward) for (const n of $("#rest").querySelectorAll("[data-key]")) {
    if (!oldKeys.has(n.dataset.key)) n.animate([{ color: BLUE, opacity: 0 }, { color: BLUE, opacity: 1, offset: 0.3 }, { color: INK, opacity: 1 }], { duration: 1400, easing: "linear" });
  }
  S.live = change;
  change.play(!forward);
}
// The card swaps by the same edge: the old text gives way, the new one is revealed left to right.
function stageCard(change, card, lowHTML, highHTML) {
  card.innerHTML = `<div class="cv lo">${lowHTML}</div><div class="cv hi">${highHTML}</div>`;
  // Whole sentences only: the old one fades out, then the new one fades in; never a clipped word.
  change.track($(".lo", card), span("opacity", 1, 0, 0.04, 0.3));
  const hi = $(".hi", card), corr = $(".corr.open", hi);
  if (!corr) { change.track(hi, span("opacity", 0, 1, 0.4, 0.7)); return; }
  // A correction: the earlier wording arrives whole, the superseded clause is struck through its middle,
  // then the replacement appears directly below.
  change.track(hi, span("opacity", 0, 1, 0.3, 0.45));
  for (const s of corr.querySelectorAll(".was .del")) change.track(s, span("backgroundSize", "0% 2px", "100% 2px", 0.45, 0.7));
  change.track($(".now", corr), span("opacity", 0, 1, 0.72, 0.92));
  change.track($(".tog", corr), span("opacity", 0, 1, 0.72, 0.92));
}
// The card keeps the tallest height of its nearby states, so the first line below it never moves.
function reserveCard(id) {
  const card = $("#card");
  const e = S.full?.entities.get(id);
  if (!card || !e) return;
  const chs = [...new Set([e.intro, ...e.facts.map((f) => f.chapter)])].filter((c) => c <= S.mark).sort((a, b) => a - b);
  const i = chs.findIndex((c) => c > S.at);
  const near = chs.slice(Math.max(0, (i < 0 ? chs.length : i) - 3), (i < 0 ? chs.length : i) + 3);
  const keep = card.innerHTML;
  let h = 0;
  card.style.minHeight = "0px";
  for (const c of [...near, S.at]) {
    const v = viewAt(c), x = v.entities.get(id);
    card.innerHTML = x ? cardHTML(latestChange(x), v) : `<p class="when">You first meet this entry in chapter ${e.intro}.</p>`;
    h = Math.max(h, card.offsetHeight);
  }
  card.innerHTML = keep;
  card.style.minHeight = `${h}px`;
}

// ---------- the book ----------
function changesBetween(A, B) {
  const list = [];
  for (const e of B.entities.values()) {
    const a = A.entities.get(e.id);
    if (!a) { list.push({ kind: "arrival", e, chapter: e.intro, rank: 1, score: weight(e) }); continue; }
    if (a.name !== e.name) list.push({ kind: "rename", e, from: a.name, chapter: e.nameSince ?? B.pos, rank: 4, score: weight(e) });
    for (const [slot, label] of SLOTS) {
      const fa = a.slots.get(slot), fb = e.slots.get(slot);
      if (fa && fb && fa.id !== fb.id) list.push({ kind: "correction", e, slot, label, before: fa, after: fb, chapter: fb.chapter, rank: slot === "status" ? 3 : 2, score: weight(e) });
    }
  }
  return list.sort((x, y) => y.rank - x.rank || y.score - x.score);
}
function topFour(list) {
  const out = [], seen = new Set();
  for (const c of list) { if (out.length >= 4) break; if (seen.has(c.e.id)) continue; seen.add(c.e.id); out.push(c); }
  return out;
}
function sinceFrom() {
  return S.since != null && S.since < S.mark ? S.since : Math.max(0, S.mark - 1);
}
function sinceData() {
  const from = sinceFrom();
  const to = S.sinceTo ?? S.mark;
  const A = from >= S.m.first_chapter ? viewAt(from) : EMPTY(0), B = viewAt(to);
  const list = changesBetween(A, B);
  return { from, to, A, B, list, top: topFour(list), unwritten: (B.missing ?? []).filter((c) => c > from) };
}
function sinceItemHTML(c, i, A, B) {
  const name = `<a href="#/e/${esc(c.e.id)}">${esc(c.e.name)}</a>`;
  if (c.kind === "correction") {
    return `<li class="si" data-i="${i}"><p class="si-h">Chapter ${c.chapter}: ${name}, ${esc(c.label.toLowerCase())} changed</p>
      <div class="si-body">${corrHTML({ ...c.before, text: firstSentence(c.before.text) }, { ...c.after, text: firstSentence(c.after.text) }, B, true).replace('class="corr open"', 'class="corr open si-corr"')}</div>
      <button class="replay" type="button" data-i="${i}">Replay this change</button></li>`;
  }
  const head = c.kind === "rename" ? `Chapter ${c.chapter}: name learned` : `Chapter ${c.chapter}: first met`;
  const f = c.kind === "rename" ? (c.e.slots.get("name") ?? c.e.facts[c.e.facts.length - 1]) : c.e.facts[0];
  return `<li class="si" data-i="${i}"><p class="si-h">${head}</p>
    <a class="ident mini" href="#/e/${esc(c.e.id)}">${identHTML(identState(c.e, B))}</a>
    ${f ? `<p class="si-said">${rich(firstSentence(f.text), B)}</p>` : ""}
    <button class="replay" type="button" data-i="${i}">Replay this change</button></li>`;
}
function sinceHTML() {
  const { from, to, A, B, list, top, unwritten } = sinceData();
  const fromText = to !== S.mark ? `From chapter ${from} to ${to}` : from >= S.m.first_chapter ? `Since chapter ${from}` : "Since the start";
  const gap = unwritten.length ? ` Chapters ${rangeText(unwritten)} are not written yet.` : "";
  if (!list.length) {
    return `<section class="since"><p class="since-h">${unwritten.length
      ? `Nothing new since chapter ${from}: the chapters since then are not written in this wiki yet.`
      : `${fromText}, nothing recorded changed.`}</p></section>`;
  }
  const rest = list.filter((c) => !top.includes(c));
  const restIds = [...new Map(rest.map((c) => [c.e.id, c])).values()];
  return `<section class="since" id="since">
    <p class="since-h">${fromText}: <b>${words(list.length, "change", "changes")}</b> to what you know.${esc(gap)}</p>
    <ol class="since-list">${top.map((c, i) => sinceItemHTML(c, i, A, B)).join("")}</ol>
    ${restIds.length ? `<p class="since-rest">Also: ${restIds.slice(0, 14).map((c) => `<a href="#/e/${esc(c.e.id)}">${esc(c.e.name)}</a> (${c.chapter})`).join(", ")}${restIds.length > 14 ? `, and ${restIds.length - 14} more` : ""}.</p>` : ""}
  </section>`;
}
function replayItem(i) {
  const li = $(`.si[data-i="${i}"]`);
  if (!li || reduced()) return;
  const { top, B } = sinceData();
  const c = top[i];
  if (!c) return;
  if (S.live) S.live.finish();
  const change = new Reel(STAGE);
  if (c.kind === "correction") {
    const corr = $(".corr", li);
    for (const s of corr.querySelectorAll(".was .del")) change.track(s, span("backgroundSize", "0% 2px", "100% 2px", 0.08, 0.5));
    change.track($(".now", corr), span("opacity", 0, 1, 0.55, 0.85));
    for (const s of corr.querySelectorAll(".now .ins")) change.track(s, span("color", INK, BLUE, 0.6, 0.95));
  } else {
    const root = $(".ident", li);
    const high = identState(c.e, B);
    const low = c.kind === "rename" ? { title: c.from, l2: kindLine(c.e) } : { title: "", l2: "" };
    stageIdent(change, root, low, high);
    change.onDone(() => paintIdent(root, high));
  }
  S.live = change;
  change.play(false);
}

function nameEl(e) {
  return `<a class="nm t-${esc(e.type)} ${sizeClass(e)}" data-id="${esc(e.id)}" href="#/e/${esc(e.id)}" style="font-weight:${wght(e)}">${esc(e.name)}</a>`;
}
function bookHTML(view) {
  const list = [...view.entities.values()];
  const atMark = S.at === S.mark;
  return `<section class="book">
    <header class="bookhead">
      <h1 class="btitle">${esc(S.m.title)}</h1>
      <div class="find"><input id="q" type="search" placeholder="Find a name" autocomplete="off" aria-label="Find a name" value="${esc(S.q)}"><ol class="hits" id="hits"></ol></div>
    </header>
    ${atMark ? sinceHTML() : `<p class="looking">Looking back at chapter ${view.pos}. Your place is still chapter ${S.mark}.</p>`}
    <div class="notes">${notes(view)}</div>
    ${list.length ? `<h2 class="casth">Everyone met by chapter ${view.pos}, in order of meeting</h2>
    <p class="cast" id="cast">${list.map(nameEl).join(" ")}</p>` : `<p class="said">No one is met yet by chapter ${view.pos}.</p>`}
  </section>`;
}
function updateBook(prev, next, animate) {
  const old = new Set(prev.entities.keys());
  render();
  if (!animate) return;
  for (const n of document.querySelectorAll("#cast .nm")) {
    if (!old.has(n.dataset.id)) n.animate([{ color: BLUE, opacity: 0 }, { color: BLUE, opacity: 1, offset: 0.35 }, { color: INK, opacity: 1 }], { duration: 900, easing: "linear" });
  }
}

function onboardHTML() {
  return `<section class="onboard">
    <p class="kicker">${esc(S.m.title)}${S.m.author ? `, by ${esc(S.m.author)}` : ""}</p>
    <h1>Where are you in the story?</h1>
    <p class="said">Tell it the last chapter you finished. Each entry then shows what you know by that chapter, and which chapter told you. Nothing after your chapter is shown or downloaded.</p>
    <form id="onb" class="setrow"><input id="onbn" type="number" inputmode="numeric" min="1" max="${S.m.last_chapter}" placeholder="Chapter" aria-label="Last chapter you finished"><button>Start here</button></form>
    <p class="small">${esc(S.m.title)} has ${S.m.last_chapter} chapters.${S.m.note ? ` ${esc(S.m.note)}` : ""}</p>
  </section>`;
}

function render() {
  if (S.live) { S.live.finish(); S.live = null; }
  const st = $("#stage");
  if (S.mark == null) {
    st.innerHTML = onboardHTML();
    $("#onb").onsubmit = (ev) => { ev.preventDefault(); commit(Number($("#onbn").value)); };
  } else if (S.route.name === "entity") {
    st.innerHTML = entryHTML(S.route.id, viewAt(S.at));
    if ($("#ident")) { fitTitle($("#ident")); reserveCard(S.route.id); }
  } else {
    st.innerHTML = bookHTML(viewAt(S.at));
    st.querySelectorAll(".ident.mini").forEach(fitTitle);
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
  const ws = S.q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = $("#hits"), cast = $("#cast");
  if (!hits) return;
  if (!ws.length) { hits.innerHTML = ""; cast?.classList.remove("filtering"); return; }
  const found = [...view.entities.values()].filter((e) => {
    const hay = [e.name, ...e.aliases.map((a) => a.name)].join(" ").toLowerCase();
    return ws.every((w) => hay.includes(w));
  });
  const ids = new Set(found.map((e) => e.id));
  cast?.classList.add("filtering");
  cast?.querySelectorAll(".nm").forEach((n) => n.classList.toggle("hit", ids.has(n.dataset.id)));
  hits.innerHTML = found.sort((a, b) => weight(b) - weight(a)).slice(0, 6).map((e) =>
    `<li><a href="#/e/${esc(e.id)}"><span>${esc(e.name)}</span><small>${TYPE_ONE[e.type] ?? esc(e.type)}, from chapter ${e.intro}</small></a></li>`).join("")
    || `<li class="none">No name like that by chapter ${view.pos}.</li>`;
}

// ---------- the bar: viewing vs finished ----------
function barHTML() {
  return `<div class="row pos">
      <span class="viewing">Viewing <b id="vn"></b></span>
      <button id="fin" class="fin" type="button" aria-label="Change the last chapter you finished">Finished <b id="fn"></b> <span class="ed">Edit</span></button>
    </div>
    <div class="row">
      <button id="prev" class="step" type="button" aria-label="View the previous chapter">&lsaquo;</button>
      <div id="track" class="track" role="slider" tabindex="0" aria-label="Viewing chapter">
        <div class="rail"></div><div class="fill"></div><div class="gaps"></div><div class="thumb"></div>
      </div>
      <button id="next" class="step" type="button" aria-label="View the next chapter">&rsaquo;</button>
    </div>`;
}
function paintBar() {
  const bar = $("#bar");
  bar.hidden = S.mark == null;
  if (S.mark == null) return;
  const lo = S.m.first_chapter, hi = Math.max(S.mark, lo + 1);
  const pct = (n) => `${((clamp(n, lo, hi) - lo) / (hi - lo)) * 100}%`;
  $("#vn").textContent = S.at;
  $("#fn").textContent = S.mark;
  bar.classList.toggle("back", S.at < S.mark);
  $("#prev").disabled = S.at <= lo;
  $("#next").disabled = S.at >= S.mark;
  $(".fill", bar).style.width = pct(S.at);
  $(".thumb", bar).style.left = pct(S.at);
  const t = $("#track");
  t.setAttribute("aria-valuemin", lo);
  t.setAttribute("aria-valuemax", S.mark);
  t.setAttribute("aria-valuenow", S.at);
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
    return Math.round(S.m.first_chapter + clamp((x - r.left) / r.width, 0, 1) * (S.mark - S.m.first_chapter));
  };
  // A drag snaps to complete states: each new chapter finishes the change before it at once, and only the
  // last step is left to play out.
  let drag = null, raf = 0, want = null;
  const go = (n) => {
    want = n;
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (want !== S.at) setAt(want); });
  };
  t.addEventListener("pointerdown", (e) => {
    drag = { id: e.pointerId };
    try { t.setPointerCapture(e.pointerId); } catch { /* not an active pointer */ }
    t.classList.add("drag");
    go(fromX(e.clientX));
  });
  addEventListener("pointermove", (e) => { if (drag && drag.id === e.pointerId) { e.preventDefault(); go(fromX(e.clientX)); } }, { passive: false });
  const end = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    drag = null;
    t.classList.remove("drag");
    cancelAnimationFrame(raf);
    raf = 0;
    if (want != null && want !== S.at) setAt(want);
  };
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
  t.addEventListener("keydown", (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key];
    if (d) { e.preventDefault(); setAt(S.at + d); }
  });
  $("#prev").onclick = () => setAt(S.at - 1);
  $("#next").onclick = () => setAt(S.at + 1);
  $("#fin").onclick = openSet;
}

function setAt(n, { instant = false } = {}) {
  if (S.mark == null) return;
  n = clamp(n, S.m.first_chapter, S.mark);
  if (n === S.at) return;
  const prev = viewAt(S.at), next = viewAt(n);
  if (S.live) { S.live.finish(); S.live = null; }
  S.sinceTo = null;
  const crossesMark = (S.at === S.mark) !== (n === S.mark);
  S.at = n;
  const animate = !instant && !reduced();
  if (S.route.name === "entity") updateEntry(prev, next, animate);
  else if (crossesMark) render();
  else updateBook(prev, next, animate);
  paintBar();
}

// ---------- editing the bookmark: a separate act ----------
function openSet() {
  $("#setn").value = S.mark ?? "";
  $("#setn").max = S.m.last_chapter;
  $("#setmax").textContent = S.m.last_chapter;
  $("#set").showModal();
  $("#setn").focus();
}
async function commit(n) {
  if (!Number.isInteger(n) || n < S.m.first_chapter || n > S.m.last_chapter) return;
  const from = S.mark;
  S.sinceTo = null;
  if (n === from) return;
  const was = from != null ? viewAt(S.at) : EMPTY(0);
  position.set(SID, n);
  if (from != null && n < from) {
    // Lowered: later chapters leave at once, with every view and fetched file this page held.
    S.wiki = new Wiki("../../data");
    S.since = null;
    localStorage.removeItem(SINCE_KEY);
  } else {
    S.since = from ?? 0;
    localStorage.setItem(SINCE_KEY, String(S.since));
  }
  if (S.live) { S.live.finish(); S.live = null; }
  await loadMark(n);
  const forward = from != null && n > from;
  S.at = n;
  if (forward && S.route.name === "entity" && !reduced()) {
    render();
    const now = viewAt(n);
    updateEntryFrom(was, now);
  } else {
    render();
    if (forward && !reduced()) replayItem(0);
  }
}
// After a forward commit on an entry: stage from what the reader was looking at to the new chapter.
function updateEntryFrom(was, now) {
  const sec = $(".entry[data-id]");
  if (!sec) return;
  const id = sec.dataset.id;
  const a = was.entities.get(id);
  $("#ident").innerHTML = identHTML(identState(a, was));
  fitTitle($("#ident"));
  $("#card").innerHTML = a ? cardHTML(latestChange(a), was) : `<p class="when">You first meet this entry in chapter ${S.full.entities.get(id).intro}.</p>`;
  updateEntry(was, now, true);
}

// ---------- boot ----------
function route() {
  const m = location.hash.replace(/^#/, "").match(/^\/e\/([^/?]+)/);
  S.route = m ? { name: "entity", id: decodeURIComponent(m[1]) } : { name: "book" };
}
function ready() {
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
}
function goEntry(id) {
  history.replaceState(null, "", `#/e/${encodeURIComponent(id)}`);
  route();
}
// The strongest change of each kind between two chapters, found from the data.
function pick(kind, a, b) {
  return changesBetween(viewAt(a), viewAt(b)).find((c) => c.kind === kind && (kind !== "correction" || c.slot === "status"))
    ?? changesBetween(viewAt(a), viewAt(b)).find((c) => c.kind === kind);
}

async function main() {
  S.m = await S.wiki.open(SID);
  document.title = `${S.m.title} · The Debrief`;
  $("#top").innerHTML = `<a class="home" href="${homeHref("../../")}">Chapterwise</a>`;
  $("#bar").innerHTML = barHTML();
  wireBar();
  $("#setform").onsubmit = (ev) => { if (ev.submitter?.value === "cancel") return; commit(Number($("#setn").value)); };
  await loadMark(position.get(SID));
  const s = Number.parseInt(localStorage.getItem(SINCE_KEY) ?? "", 10);
  S.since = Number.isInteger(s) && S.mark != null && s < S.mark ? s : null;
  S.at = S.mark;
  route();
  await document.fonts.ready;
  addEventListener("hashchange", () => { route(); render(); scrollTo(0, 0); });
  addEventListener("resize", () => document.querySelectorAll(".ident").forEach(fitTitle));
  $("#stage").addEventListener("click", (e) => {
    const tog = e.target.closest(".tog");
    if (tog) {
      const c = tog.closest(".corr");
      const open = !c.classList.contains("open");
      c.classList.toggle("open", open);
      tog.setAttribute("aria-expanded", open);
      tog.textContent = `${open ? "Hide" : "Show"} the earlier wording`;
      return;
    }
    const rp = e.target.closest(".replay");
    if (rp) replayItem(Number(rp.dataset.i));
  });
  addEventListener("keydown", (e) => {
    if (e.target.closest("input, dialog, [role=slider]") || S.mark == null) return;
    if (e.key === "/") { const q = $("#q"); if (q) { e.preventDefault(); q.focus(); } }
    if (e.key === "ArrowLeft") setAt(S.at - (e.shiftKey ? 10 : 1));
    if (e.key === "ArrowRight") setAt(S.at + (e.shiftKey ? 10 : 1));
  });

  if (FRAME && S.mark != null && S.mark >= 12) {
    // Four staged moments of the real page, for a reader whose bookmark is past chapter 12.
    if (FRAME === 1) { S.since = 260; render(); ready(); return; }
    const rn = pick("rename", 10, 12), co = pick("correction", 10, 12);
    if (FRAME === 2 && rn) {
      goEntry(rn.e.id);
      S.at = rn.chapter - 1;
      render();
      S.at = rn.chapter;
      const change = new Reel(STAGE);
      const prev = viewAt(rn.chapter - 1), next = viewAt(rn.chapter);
      stageIdent(change, $("#ident"), identState(prev.entities.get(rn.e.id), prev), identState(next.entities.get(rn.e.id), next));
      stageCard(change, $("#card"), cardHTML(latestChange(prev.entities.get(rn.e.id)), prev), cardHTML(latestChange(next.entities.get(rn.e.id)), next));
      $("#rest").innerHTML = restHTML(next.entities.get(rn.e.id), next);
      paintBar();
      change.seek(STAGE * 0.5);
    }
    if (FRAME === 3 && co) { goEntry(co.e.id); S.at = co.chapter; render(); }
    if (FRAME === 4 && rn) { goEntry(rn.e.id); S.at = rn.chapter; render(); }
    ready();
    return;
  }
  render();
  ready();
  if (PLAY && S.mark != null) setTimeout(() => play(PLAY), 80);
}

function play(name) {
  const top = S.mark;
  if ((name === "rename" || name === "correction") && top >= 12) {
    const c = pick(name, 10, 12);
    if (!c) return;
    if (S.route.name !== "entity" || S.route.id !== c.e.id) { goEntry(c.e.id); }
    S.at = c.chapter - 1;
    render();
    setTimeout(() => setAt(c.chapter), 300);
    setTimeout(() => setAt(c.chapter - 1), 2100);
  }
  if (name === "since") replayItem(0);
  // The named demos of the concept brief: advance (10 to 12, the rename, in its entry) and jump (60 to 90,
  // summarised as the four strongest changes, the first replayed in place).
  if (name === "advance" && top >= 12) {
    const c = pick("rename", 10, 12);
    if (!c) return;
    goEntry(c.e.id);
    S.at = 10;
    render();
    setTimeout(() => setAt(12), 300);
  }
  if (name === "jump" && top >= 90) {
    location.hash = "#/";
    route();
    S.since = 60;
    S.sinceTo = 90;
    render();
    setTimeout(() => replayItem(0), 300);
  }
  if (name === "scrub") {
    location.hash = "#/";
    route();
    S.at = Math.min(1, top);
    render();
    let n = 1;
    const iv = setInterval(() => { n++; if (n > Math.min(32, top)) return clearInterval(iv); setAt(n, { instant: n < Math.min(32, top) }); }, 75);
  }
}

window.__debrief = {
  setAt: (n) => setAt(n), jump: (n) => setAt(n, { instant: true }), commit: (n) => commit(n), replay: (i) => replayItem(i),
  open: (kind, a, b) => { const c = pick(kind, a, b); if (c) { goEntry(c.e.id); S.at = c.chapter; render(); } return c?.chapter; },
  state: S,
};
main().catch((err) => {
  $("#stage").innerHTML = `<p class="note">Could not load the wiki: ${esc(err.message)}</p>`;
  throw err;
});
