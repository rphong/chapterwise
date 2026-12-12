import { Wiki, position } from "../../core/wiki.js";
import { rangeText, renderRefs, synopsisFor, weight } from "../../core/gate.js";
import { draw, drawPrompt } from "./ink.js";

const wiki = new Wiki("../../data");
const params = new URLSearchParams(location.search);
const sid = params.get("series") === "mini" ? "mini" : "lotm";
const root = document.querySelector("#book");
const $ = selector => root.querySelector(selector);
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"})[c]);
const mobile = matchMedia("(max-width: 959px)");
const press = (action, label, style = "") => `<button type="button" data-go="${action}" class="${style}">${label}</button>`;
const span = p => p.from === p.to ? p.to : p.from+"–"+p.to;
const date = f => f.chapter ?? f.to;
const newer = (a,b) => date(b)-date(a) || (a.from || b.from ? 0 : b.order-a.order);
let manifest, view, edit, state, sequence = 0;

// Resolve unlabelled references with the public name in force on that date.
function wording(text, chapter) {
  return renderRefs(text, view, (e,label) => {
    if (!e.nameSince || e.nameSince <= chapter || label !== e.name) return esc(label);
    const earlier = e.facts.findLast(f => f.slot === "name" && f.alias && f.chapter <= chapter);
    const initial = view.byChapter.get(e.intro).entities.find(item => item.id === e.id);
    return esc(earlier?.alias ?? initial.name);
  }, esc);
}

function readMarks() {
  if (sid !== "lotm") return;
  const subject = view.entities.get("miss-bodyguard");
  const other = view.entities.get("klein-moretti");
  const piece = subject?.pieces.find(p => p.from === 270 && p.to === 279);
  const then = view.facts.get("c0272-07");
  const named = view.facts.get("c0278-01");
  if (!piece || !other || !named || !then) return;
  const alias = subject.aliases.find(a => a.chapter === named.chapter && a.name === named.alias);
  if (!alias || alias.chapter > piece.to) return;
  // The editor's offsets are into the original linked text. Any revision retires this setting.
  let hash = 2166136261;
  for (const c of piece.text) hash = Math.imul(hash ^ c.charCodeAt(0),16777619);
  if (hash !== -166680160) return;
  const forms = { she:[38,146,393,507,602], her:[258,338,351,706], herself:[364], his:[104] };
  const marks = Object.entries(forms).flatMap(([form, offsets]) => offsets.map(at => ({
    form, at, entity:form === "his" ? other : subject, name:form === "his" ? other.name : alias.name
  }))).sort((a,b) => a.at-b.at);
  if (marks.some(m => piece.text.slice(m.at, m.at+m.form.length) !== m.form)) return;
  const count = marks.filter(m => m.entity === subject).length;
  const counts = Object.entries(forms).filter(([word]) => word !== "his")
    .map(([word, offsets]) => `${offsets.length} <em>${word}</em>`).join(" · ");
  return {subject, other, alias, piece, then, named, marks, count, counts,
    names:Object.fromEntries(marks.map(m => [m.at,m.name]))};
}

function setting(mode, selected = 258) {
  const { piece } = edit;
  const narrow = mobile.matches;
  let start = 0, end = piece.text.length;
  if (narrow && (mode === "source" || mode === "entry")) {
    start = piece.text.lastIndexOf(". ", selected) + 2;
    if (start === 1) start = 0;
    end = piece.text.indexOf(". ", selected);
    end = end < 0 ? piece.text.length : end+1;
  }
  const lead = mode === "opening" || (narrow && mode === "all");
  const firstEnd = piece.text.indexOf(". ")+1;
  const prose = (from,to) => {
    const part = (a,b) => wording(piece.text.slice(a,b),piece.to)
      .replace(/\b[\d,]+-[a-z]+\b/g, word => `<span class="together">${word}</span>`);
    return lead && from < firstEnd && firstEnd <= to
      ? part(from,firstEnd) + '</span>' + part(firstEnd,to) : part(from,to);
  };
  let cursor = start, html = lead ? '<span class="lead">' : "";
  for (const {at, form} of edit.marks) {
    if (at < start || at >= end) continue;
    const visible = mode === "all" || (mode === "opening" && at <= 104) ||
      (mode === "source" && (at === selected || !narrow && at <= 104)) ||
      (mode === "entry" && at === selected);
    html += prose(cursor,at);
    const classes = [visible ? "marked" : "", form === "his" ? "down" : "",
      (mode === "source" || mode === "entry") && at === selected ? "chosen" : ""].join(" ");
    html += `<span class="word ${classes}" data-at="${at}"><i></i>${form}</span>`;
    cursor = at+form.length;
  }
  html += prose(cursor,end);
  return `<div class="setting" data-mode="${mode}"><p>${html}</p><div class="ink"></div></div>`;
}

const glass = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="7.5"/><path d="m15 15 7 7"/></svg>';
const pen = '<svg width="40" height="32" viewBox="0 0 40 32" fill="none" stroke="currentColor" stroke-linecap="round"><path stroke-width="1.6" d="M1 24Q4 14 10 10C24 1 24 10 14 17S5 28 10 27C18 26 33 4 29 4S12 29 22 27Q29 26 39 16"/><path stroke-width="2.8" d="M5 17q9-11 14-8 M19 25q-2-5 9-20"/></svg>';
const total = () => manifest.last_chapter.toLocaleString("en-US");
function header() {
  const missing = view ? [...view.missing] : [];
  if (view) for (let i = manifest.extracted_through+1; i <= view.pos; ++i) missing.push(i);
  return `<header><div class="title">${pen}${esc(manifest.title)}</div>
    ${view ? `${press("chapter",`Finished <em>${view.pos}</em> of ${total()} <span>⌄</span>`,"position")}
    <div class="gap">${missing.length ? rangeText(missing)+" not written yet" : ""}</div>
    ${press("find",glass+"Find","find")}` : `<div class="length">${total()} chapters</div>`}
    </header>`;
}

function identity() {
  const {subject,alias,piece} = edit;
  return `<div class="identity"><h1>${esc(subject.name)} <span>· also ${esc(alias.name)} from ${alias.chapter}</span></h1>
    <div>Story ${span(piece)}</div></div>`;
}

function footer(content) {
  return `<footer>${content}<small>Hand-marked names · staged lettering</small></footer>`;
}

const original = () => press("original","Original wording");
const back = () => press("all","Back to <em>she</em>");
function passage() {
  const {alias,other,count,counts} = edit;
  const all = state.kind === "all";
  const thumb = `<div class="thumb">
    ${press("person",`<em>she</em> <span>↝</span> ${esc(alias.name)}`)}
    ${press("other",`<em>his</em> <span>↝</span> ${esc(other.name)}`)}
    </div>`;
  const actions = all ? `<div class="counts">${counts}</div>${press("source","Next form <em>her</em>","primary")}`
    : `${thumb}${press("all",`Show all ${count} for <em>${esc(alias.name)}</em>`,"primary")}`;
  return `<main><article class="reading">${identity()}${setting(state.kind)}</article></main>
    ${footer(`<div class="actions">${actions}</div>`)}`;
}

function factText(f) {
  let s = wording(f.text, f.chapter);
  if (f.corrects) {
    const old = view.facts.get(f.corrects);
    if (old) s += `<small>Corrects chapter ${old.chapter}</small>`;
  }
  if (f.correctedBy) s += `<small>Corrected in ${f.correctedBy.chapter}</small>${factText(f.correctedBy)}`;
  return s;
}
function fact(f, label = "Chapter") {
  return `<section class="fact"><h3>${label} ${f.chapter}</h3><p>${factText(f)}</p></section>`;
}

function source() {
  const {piece, named, then} = edit;
  const narrow = mobile.matches;
  return `<main><article class="proof">${identity()}
    <div class="compare">
      ${narrow ? "" : `<section><h2>Original wording</h2><p>${wording(piece.text,piece.to)}</p></section>`}
      <section>${narrow ? "" : "<h2>With names</h2>"}${setting("source")}</section>
      <aside>${narrow ? "" : fact(then)}${fact(named)}</aside>
    </div></article></main>
    ${footer(`<div class="actions">${original()}${back()}</div>`)}`;
}

function historyFor(e) {
  const {pieces, uncovered} = synopsisFor(e);
  return [...pieces, ...uncovered, ...(!e.facts.length ? e.mentions : [])].sort((a,b) => newer(b,a));
}
function storyLabel(e) {
  const last = historyFor(e).at(-1);
  return last?.from ? "Story "+span(last) : "Story";
}

function latest() {
  const {entity:e, at} = state;
  const mark = at != null && edit.marks.find(m => m.at === at);
  const phone = mobile.matches;
  const facts = e.facts.length ? e.facts : e.mentions;
  const title = `<h1>${esc(e.name)}</h1>${e.nameSince ? `<small>Name from chapter ${e.nameSince}</small>` : ""}`;
  const heading = mark && phone && e === edit.subject ? identity() : title;
  const context = mark ? `<div class="context">${phone ? heading : identity()}${setting("entry",at)}</div>` : "";
  const notes = facts.slice().sort(newer).slice(0,2).map(f => fact(f)).join("");
  const article = `<section class="details">${!phone || !mark ? title : ""}
    <h2>Latest${e.facts.length ? "" : " mentions"}</h2>
    ${notes || `<p>First listed in chapter ${e.intro}.</p>`}</section>`;
  const goBack = mark ? press("return",`Return to <em>${mark.form}</em>`) : press("return","Back");
  return `<main><article class="entry ${mark ? "joined" : ""}">${context}${article}</article></main>
    ${footer(`<div class="actions">${goBack}${press("story",storyLabel(e),"primary")}</div>`)}`;
}

function story() {
  const e = state.entity;
  const items = historyFor(e);
  return `<main><article class="story"><h1>${esc(e.name)}</h1>
    ${!e.facts.length ? "<h2>Mentions</h2>" : ""}
    ${items.map(item => item.from ? `<section class="fact"><h3>Story ${span(item)}</h3><p>${wording(item.text,item.to)}</p></section>` : fact(item)).join("")}
    </article></main>${footer(`<div class="actions">${press("return","Back")}${press("latest","Latest")}</div>`)}`;
}

function listOfNames(input) {
  const query = input.trim().toLowerCase();
  return [...view.entities.values()].filter(e => [e.name, ...e.aliases.map(a => a.name)]
    .some(word => word.toLowerCase().includes(query)))
    .sort((a,b) => b.lastSeen-a.lastSeen || weight(b)-weight(a))
    .map(e => `<button type="button" data-go="pick" data-id="${esc(e.id)}">${esc(e.name)}
      ${e.aliases.length ? `<span>also ${esc(e.aliases.map(a => a.name).join(", "))}</span>` : ""}
      <em>${e.lastSeen}</em></button>`).join("") || "<p>No match in your chapters.</p>";
}

function find() {
  return `<main><article class="index"><h1>Find</h1>
    <input type="search" aria-label="Find by name" placeholder="Name or alias" autocomplete="off">
    <section>${listOfNames("")}</section></article></main>
    ${state.previous ? footer(press("return","Back")) : ""}`;
}

function chapter() {
  return `<main><form><label for="chapter">Which chapter did <span class="you"><i></i>you</span> finish?</label>
    <svg class="ruling" aria-hidden="true"></svg>
    <div class="number"><input id="chapter" type="number" inputmode="numeric" min="${manifest.first_chapter}"
      required max="${manifest.last_chapter}" value="${view ? view.pos : ""}"> of ${total()}</div>
    <button class="primary">${view ? "Set chapter" : "Start here"}</button>
    ${view ? press("return","Cancel") : ""}</form></main>`;
}

function redraw() {
  if ($("form")) drawPrompt($("form"));
  if ($(".setting")) draw($(".setting"),edit.names,mobile.matches);
}

function render() {
  const pages = {opening:passage, all:passage, source, latest, story, find, chapter};
  root.dataset.page = state.kind;
  root.innerHTML = header() + pages[state.kind]();
  redraw();
  if (state.scroll != null) $("main").scrollTop = state.scroll;
  else if (state.kind === "story") {
    const last = $(".story section:last-child");
    if (last) $("main").scrollTop = last.offsetTop - 24;
  }
}

function go(kind, details = {}) {
  const previous = {...state, scroll:$("main").scrollTop};
  state = {kind, previous, ...details};
  render();
  if (kind === "all" && previous.kind === "opening" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const name of root.querySelectorAll(".name")) {
      if (Number(name.dataset.at) > 104) name.animate?.(
        [{clipPath:"inset(-15% 116% -15% -16%)"}, {clipPath:"inset(-15% -25% -15% -16%)"}],
        {duration:420, easing:"ease-out"});
    }
  }
}
function open(at) {
  const mark = edit.marks.find(m => m.at === at);
  go("latest",{at,entity:mark.entity});
}

// The broad name goes to Latest. A pull or tap on the first word opens its siblings.
root.addEventListener("pointerdown", e => {
  const handle = e.target.closest('.hit[data-go="all"]');
  if (!handle) return;
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove = move => {
    if (handle.hasPointerCapture(move.pointerId) && e.clientY-move.clientY > 18) go("all");
  };
});

root.addEventListener("click", event => {
  const b = event.target.closest("[data-go]");
  if (!b) return;
  switch(b.dataset.go) {
    case "chapter": go("chapter"); $("#chapter").select(); break;
    case "find":
      if (state.kind !== "find") go("find");
      else $(".index input").focus();
      break;
    case "pick": go("latest",{entity:view.entities.get(b.dataset.id)}); break;
    case "all": go("all"); break;
    case "source": go("source"); break;
    case "open": open(Number(b.dataset.at)); break;
    case "person": open(38); break;
    case "other": open(104); break;
    case "story": go("story",{entity:state.entity}); break;
    case "original": go("story",{entity:edit.subject}); break;
    case "latest": go("latest",{entity:state.entity}); break;
    case "return":
      if (state.previous) {
        state = state.previous;
        render();
      } else if (edit) go("opening");
      else go("find");
  }
});
root.addEventListener("input", e => {
  if (e.target.type === "search") $(".index section").innerHTML = listOfNames(e.target.value);
});
root.addEventListener("submit", e => {
  e.preventDefault();
  const chapter = $("#chapter").valueAsNumber;
  if (!Number.isInteger(chapter) || chapter < manifest.first_chapter || chapter > manifest.last_chapter) return;
  position.set(sid,chapter);
  load(chapter);
});
window.addEventListener("resize",redraw);
mobile.addEventListener("change",() => { if (state) render(); });
window.addEventListener("storage",e => {
  if (!e.key || e.key === `chapterwise:${sid}:pos`) load(position.get(sid));
});

async function load(pos, frame) {
  const token = ++sequence;
  root.replaceChildren();
  state = edit = view = null;
  delete document.documentElement.dataset.cwReady;
  if (Number.isInteger(pos) && pos >= manifest.first_chapter && pos <= manifest.last_chapter) {
    const current = await wiki.at(pos);
    if (token !== sequence) return;
    view = current;
    edit = readMarks();
    if (edit) {
      state = {kind:"opening"};
      if (frame === "2") state = {kind:"all"};
      if (frame === "3") state = {kind:"source"};
      if (frame === "4") state = {kind:"latest", entity:edit.subject, at:258, previous:{kind:"source"}};
    } else state = {kind:"find"};
  } else state = {kind:"chapter"};
  render();
  await document.fonts.ready;
  if (token !== sequence) return;
  render();
  document.documentElement.dataset.cwReady = "1";
}

async function init() {
  manifest = await wiki.open(sid);
  document.title = manifest.title + " · Longhand";
  await load(position.get(sid),params.get("frame"));
}
init();
