import { renderRefs, rangeText, synopsisFor, weight } from "./core/gate.js";
import { Wiki, position } from "./core/wiki.js";

const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const TYPES = [
  ["character", "Characters"], ["group", "Groups"], ["place", "Places"],
  ["item", "Items"], ["concept", "Concepts"], ["event", "Events"],
];
const TYPE_ONE = { character: "Character", group: "Group", place: "Place", item: "Item", concept: "Concept", event: "Event" };
const SLOTS = [["status", "Status"], ["location", "Location"], ["sequence", "Sequence"], ["role", "Role"], ["affiliation", "Affiliation"]];

const wiki = new Wiki("data");
const state = { index: null, manifest: null, sid: null, pos: null, view: null };

const link = (e, label) => `<a href="#/e/${esc(e.id)}">${esc(label ?? e.name)}</a>`;
const rich = (text) => renderRefs(text, state.view, link, esc);
const chLink = (n) => {
  const c = state.view?.byChapter.get(n);
  return `<a href="#/ch/${n}">Ch ${n}</a>${c ? ` <span class="muted">${esc(c.title)}</span>` : ""}`;
};

async function selectSeries(sid) {
  state.sid = sid;
  position.setSeries(sid);
  state.manifest = await wiki.open(sid);
  const m = state.manifest;
  const input = $("#pos");
  input.min = m.first_chapter;
  input.max = m.last_chapter;
  state.pos = position.get(sid);
  input.value = state.pos ?? "";
  document.title = `${m.title} · Chapterwise`;
  await loadPosition();
}

async function loadPosition() {
  state.view = state.pos == null ? null : await wiki.at(state.pos);
}

async function setPosition(n) {
  const m = state.manifest;
  if (!Number.isInteger(n) || n < 1 || n > m.last_chapter) return;
  state.pos = n;
  $("#pos").value = n;
  position.set(state.sid, n);
  $("#main").innerHTML = `<p class="muted">Loading&hellip;</p>`;
  await loadPosition();
  render();
}

function banner() {
  const m = state.manifest;
  const notes = [];
  if (state.view?.missing.length) {
    notes.push(`Chapters ${rangeText(state.view.missing)} aren't in the wiki yet, so what you read there is missing here.`);
  }
  if (state.pos > m.extracted_through) {
    notes.push(`Nothing after chapter ${m.extracted_through} is in the wiki yet.`);
  }
  return notes.length ? `<p class="note">${notes.join(" ")}</p>` : "";
}

function viewOnboarding() {
  const m = state.manifest;
  return `<section class="hero">
    <p class="eyebrow">${esc(m.title)}${m.author ? ` · ${esc(m.author)}` : ""}</p>
    <h1>Where are you in the story?</h1>
    <p>Enter the last chapter you finished, above. This wiki shows only what you've read by then: characters you
    haven't met don't exist yet, and nothing after your chapter is downloaded.</p>
    ${m.note ? `<p class="muted">${esc(m.note)}</p>` : ""}
  </section>`;
}

function viewBeforeFirst() {
  const m = state.manifest;
  const covered = (m.covered ?? []).map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ");
  return `<section class="hero"><h1>Nothing yet up to chapter ${state.pos}</h1>
    <p>The wiki is filled in gradually. So far it has facts for chapters ${covered || "none"}.</p>
    ${m.note ? `<p class="muted">${esc(m.note)}</p>` : ""}</section>`;
}

function latestFact(e) {
  return e.facts[e.facts.length - 1];
}

function viewRecap() {
  const v = state.view;
  const last = v.chapters[v.chapters.length - 1];
  const recent = v.chapters.slice(-5).reverse();
  const horizon = last.chapter - 9;
  const active = [...v.entities.values()]
    .filter((e) => e.lastSeen >= horizon && e.facts.length)
    .sort((a, b) => b.lastSeen - a.lastSeen || b.facts.length - a.facts.length)
    .slice(0, 12);
  const here = v.byChapter.get(state.pos);
  return `${banner()}
  <section class="hero">
    <p class="eyebrow">You've finished</p>
    <h1>Chapter ${state.pos}${here ? `: ${esc(here.title)}` : ""}</h1>
    ${here ? "" : `<p class="muted">The latest chapter in the wiki at your position is ${last.chapter}: ${esc(last.title)}.</p>`}
  </section>
  <h2>Previously</h2>
  ${recent.map((c) => `<article class="recap">
      <h3><a href="#/ch/${c.chapter}">Ch ${c.chapter} · ${esc(c.title)}</a></h3>
      <p>${rich(c.summary)}</p>
    </article>`).join("")}
  <h2>Recently active</h2>
  <div class="cards">
    ${active.map((e) => {
      const f = latestFact(e);
      return `<article class="card">
        <p class="eyebrow">${TYPE_ONE[e.type] ?? esc(e.type)} · last seen ch ${e.lastSeen}</p>
        <h3>${link(e)}</h3>
        <p>${rich(f.text)}</p>
      </article>`;
    }).join("")}
  </div>`;
}

function matches(e, q) {
  if (!q) return true;
  const hay = [e.name, ...e.aliases.map((a) => a.name)].join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

// What a reader most needs about an entity in one line: its latest status, role or location, else its
// latest fact.
function brief(e) {
  for (const k of ["status", "role", "location", "affiliation", "sequence"]) if (e.slots.has(k)) return e.slots.get(k);
  return latestFact(e);
}

const MAJOR = 6; // weight(): own facts count 2, mentions 1. 6 = e.g. three facts about it.

function entityCard(e) {
  const f = brief(e);
  return `<article class="card">
    <p class="eyebrow">${TYPE_ONE[e.type] ?? esc(e.type)} · ch ${e.intro}${e.lastSeen > e.intro ? `–${e.lastSeen}` : ""}</p>
    <h3>${link(e)}</h3>
    ${f ? `<p>${rich(f.text)}</p>` : ""}
  </article>`;
}

function entityRow(e) {
  return `<li>${link(e)}${e.aliases.length ? ` <span class="muted">aka ${e.aliases.map((a) => esc(a.name)).join(", ")}</span>` : ""}
    <span class="meta">ch ${e.intro}${e.lastSeen > e.intro ? `–${e.lastSeen}` : ""} · ${e.facts.length} fact${e.facts.length === 1 ? "" : "s"}</span></li>`;
}

function viewIndex(q, type) {
  const v = state.view;
  const through = v.chapters[v.chapters.length - 1].chapter;
  const all = [...v.entities.values()].filter((e) => matches(e, q) && (!type || e.type === type))
    .sort((a, b) => weight(b) - weight(a) || a.name.localeCompare(b.name));
  const label = type ? (TYPES.find(([t]) => t === type)?.[1] ?? type) : "Everything so far";
  if (q) {
    return `${banner()}<h1>${esc(label)} <span class="muted">matching "${esc(q)}"</span></h1>
      ${all.length ? `<ul class="index">${all.map(entityRow).join("")}</ul>` : "<p>Nothing matches.</p>"}`;
  }
  const groups = TYPES.filter(([t]) => !type || t === type)
    .map(([t, l]) => [l, all.filter((e) => e.type === t)]).filter(([, es]) => es.length);
  return `${banner()}
  <h1>${esc(label)} <span class="muted">through ch ${through}</span></h1>
  ${groups.map(([l, es]) => {
    const major = es.filter((e) => weight(e) >= MAJOR);
    const minor = es.filter((e) => weight(e) < MAJOR);
    return `<section class="group">${type ? "" : `<h2>${l} <span class="muted">${es.length}</span></h2>`}
      ${major.length ? `<div class="cards">${major.map(entityCard).join("")}</div>` : ""}
      ${minor.length ? `<details class="minor" ${major.length ? "" : "open"}><summary>${major.length ? `${minor.length} more, mentioned briefly` : `${minor.length} mentioned briefly`}</summary>
        <ul class="index">${minor.map(entityRow).join("")}</ul></details>` : ""}
    </section>`;
  }).join("") || `<p>Nothing here yet.</p>`}`;
}

function factItem(f) {
  return `<li class="${f.correctedBy ? "corrected" : ""}"><span class="fact">${rich(f.text)}</span>${f.correctedBy
    ? `<span class="corr">Later contradicted (ch ${f.correctedBy.chapter}): ${rich(f.correctedBy.text)}</span>` : ""}</li>`;
}

// The story so far: synopsis pieces written once per stretch of chapters, then the facts since.
function viewStory(e) {
  const { pieces, uncovered, through } = synopsisFor(e);
  if (!pieces.length) return "";
  const span = (p) => (p.from === p.to ? `Ch ${p.from}` : `Ch ${p.from}–${p.to}`);
  return `<section class="story"><h2>The story so far</h2>
    ${pieces.map((p) => `<div class="piece"><p class="when">${span(p)}</p><p>${rich(p.text)}</p></div>`).join("")}
    ${uncovered.length ? `<div class="piece since"><p class="when">${uncovered.some((f) => f.chapter < through) ? "Not yet summarised" : `Since ch ${through}`}</p>
      <ul>${uncovered.map((f) => `<li>${rich(f.text)} <span class="muted">ch ${f.chapter}</span></li>`).join("")}</ul></div>` : ""}
  </section>`;
}

function viewEntity(id) {
  const v = state.view;
  const e = v.entities.get(id);
  if (!e) {
    return `<section class="hero"><h1>Nothing here at your chapter</h1>
      <p>Either this hasn't come up by chapter ${state.pos}, or it doesn't exist. This wiki can't tell you which.</p></section>`;
  }
  const slots = SLOTS.filter(([k]) => e.slots.has(k)).concat(
    [...e.slots.keys()].filter((k) => k !== "name" && !SLOTS.some(([s]) => s === k)).map((k) => [k, k]));
  const syn = synopsisFor(e);
  const byCh = new Map();
  for (const f of e.facts) {
    if (!byCh.has(f.chapter)) byCh.set(f.chapter, []);
    byCh.get(f.chapter).push(f);
  }
  return `${banner()}
  <p class="eyebrow">${TYPE_ONE[e.type] ?? esc(e.type)} · first appears ch ${e.intro} · last seen ch ${e.lastSeen}</p>
  <h1>${esc(e.name)}</h1>
  ${e.aliases.length ? `<p class="aka">Also known as ${e.aliases.map((a) => `<strong>${esc(a.name)}</strong> <span class="muted">(ch ${a.chapter})</span>`).join(", ")}</p>` : ""}
  ${e.sameAs.map((s) => {
    const o = v.entities.get(s.id);
    return `<p class="reveal">Revealed to be the same as ${o ? link(o) : esc(s.id)} in ch ${s.chapter}.</p>`;
  }).join("")}
  ${slots.length ? `<h2 class="sr">At a glance</h2><dl class="slots">${slots.map(([k, label]) => {
    const f = e.slots.get(k);
    return `<div><dt>${esc(label)}</dt><dd>${rich(f.text)} <span class="muted">ch ${f.chapter}</span></dd></div>`;
  }).join("")}</dl>` : ""}
  ${viewStory(e)}
  <details class="all-facts" ${syn.pieces.length ? "" : "open"}><summary><h2>Every fact, by chapter <span class="muted">${e.facts.length}</span></h2></summary>
  <ol class="timeline">${[...byCh.entries()].map(([ch, fs]) => `
    <li><div class="when">${chLink(ch)}</div><ul>${fs.map(factItem).join("")}
    </ul></li>`).join("")}
  </ol></details>
  ${e.mentions.length ? `<h2>Mentioned in</h2><ul class="mentions">${e.mentions.map((f) => {
    const about = v.entities.get(f.about);
    return `<li><span class="muted">Ch ${f.chapter} · ${about ? link(about) : ""}</span> ${rich(f.text)}</li>`;
  }).join("")}</ul>` : ""}`;
}

function viewChapter(n) {
  const v = state.view;
  const c = v.byChapter.get(n);
  if (!c) {
    const why = n > state.pos ? "is after your position" : "isn't in the wiki yet";
    return `<section class="hero"><h1>Not available</h1><p>Chapter ${n} ${why}.</p></section>`;
  }
  const prev = v.byChapter.has(n - 1) ? `<a href="#/ch/${n - 1}">&larr; Ch ${n - 1}</a>` : "<span></span>";
  const next = v.byChapter.has(n + 1) ? `<a href="#/ch/${n + 1}">Ch ${n + 1} &rarr;</a>` : "<span></span>";
  return `<p class="eyebrow">Chapter ${n}</p><h1>${esc(c.title)}</h1>
  <p class="lead">${rich(c.summary)}</p>
  ${c.entities.length ? `<p class="muted">First appearances: ${c.entities.map((e) => link(v.entities.get(e.id) ?? e)).join(", ")}</p>` : ""}
  <h2>Facts from this chapter</h2>
  <ul class="facts">${c.facts.map((f) => {
    const about = v.entities.get(f.about);
    return `<li><span class="muted">${about ? link(about) : ""}</span> ${rich(f.text)}</li>`;
  }).join("")}</ul>
  <nav class="pager">${prev}${next}</nav>`;
}

function render() {
  const main = $("#main");
  const hash = location.hash.replace(/^#/, "") || "/";
  const [path, query] = hash.split("?");
  const parts = path.split("/").filter(Boolean);
  const route = parts[0] ?? "recap";
  const tab = route === "index" ? (new URLSearchParams(query ?? "").get("type") || "index") : route === "recap" ? "recap" : "";
  document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.route === tab));
  let html;
  if (state.pos == null) html = viewOnboarding();
  else if (!state.view || !state.view.chapters.length) html = viewBeforeFirst();
  else if (route === "index") {
    const qs = new URLSearchParams(query ?? "");
    html = viewIndex(qs.get("q") ?? "", qs.get("type") ?? "");
  }
  else if (route === "e") html = viewEntity(decodeURIComponent(parts[1] ?? ""));
  else if (route === "ch") html = viewChapter(Number.parseInt(parts[1] ?? "", 10));
  else html = viewRecap();
  main.innerHTML = html;
  if (route !== "index") window.scrollTo(0, 0);
  // Design contract: tell the capture tool this route is drawn (see design/README.md).
  document.documentElement.dataset.cwReady = "1";
}

async function init() {
  try {
    state.index = await wiki.index();
  } catch (err) {
    $("#main").innerHTML = `<p class="note">No data built yet. Run <code>python -m chapterwise build</code>. (${esc(err.message)})</p>`;
    return;
  }
  const sel = $("#series");
  if (state.index.series.length > 1) {
    sel.hidden = false;
    sel.innerHTML = state.index.series.map((s) => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join("");
    sel.addEventListener("change", async () => { await selectSeries(sel.value); render(); });
  }
  const saved = position.series();
  const sid = state.index.series.some((s) => s.id === saved) ? saved : state.index.series[0].id;
  sel.value = sid;
  await selectSeries(sid);

  $("#pos-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    setPosition(Number.parseInt($("#pos").value, 10));
  });
  $("#pos-prev").addEventListener("click", () => state.pos != null && setPosition(state.pos - 1));
  $("#pos-next").addEventListener("click", () => setPosition(state.pos == null ? state.manifest.first_chapter : state.pos + 1));
  $("#search").addEventListener("input", (ev) => {
    const q = ev.target.value.trim();
    const type = new URLSearchParams(location.hash.split("?")[1] ?? "").get("type");
    const qs = new URLSearchParams({ ...(type ? { type } : {}), ...(q ? { q } : {}) }).toString();
    const target = qs ? `#/index?${qs}` : "#/index";
    if (location.hash !== target) history.replaceState(null, "", target);
    render();
  });
  window.addEventListener("hashchange", render);
  render();
}

init();
