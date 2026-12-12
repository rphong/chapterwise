import { REF } from "../../core/gate.js";
import { Wiki, position } from "../../core/wiki.js";
import { esc, count, indexBook, examples, matches, source, record, latest, story } from "./book.js";
import { light } from "./hoops.js";

const main = document.querySelector("main"), modal = document.querySelector("dialog");
const frame = new URLSearchParams(location.search).get("frame");
const wiki = new Wiki("../../data");
const books = await Promise.all(["lotm","mini"].map(async sid => {
  const manifest = await wiki.manifestOf(sid);
  return { sid, manifest, title: esc(manifest.title), length: count(manifest.last_chapter) };
}));
let focus = 0;
const icon = (d, size=20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const pencil = icon("M4 20l5-1L21 7l-4-4L5 15l-1 5M14 6l4 4",16);
const magnifier = icon("M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l6 6");
const arrow = icon("M4 12h16m-7-7 7 7-7 7");
const cross = icon("M6 6l12 12M18 6L6 18");
const brand = `<div class="brand"><i></i>Chapterwise</div>`;
const button = (action, copy, cls="", value="") => `<button type="button" data-action="${action}" value="${esc(value)}" class="${cls}">${copy}</button>`;
const bookIndex = b => books.indexOf(b);
const name = (b,id) => esc(b.v.entities.get(id).name);
const chapter = b => `<form data-book="${bookIndex(b)}">
  <label>Last chapter finished?
    <span class="number"><input id="${b.sid}-chapter" type="number" min="${b.manifest.first_chapter}" max="${b.manifest.last_chapter}" step="1" inputmode="numeric" value="${b.v?.pos ?? ""}" required autocomplete="off" aria-label="Last chapter finished for ${b.title}"> of ${b.length}</span>
  </label>
  <button class="submit">${b.v ? "Set chapter" : "Open this book"}</button></form>`;

function header(b, small=false) {
  const heading = b.v ? button("book", b.title, "book-title", bookIndex(b)) : `<label class="book-title" for="${b.sid}-chapter">${b.title}</label>`;
  if (!b.v) return `<div class="book-head vacant">${heading}<span>${b.length} chapters</span></div>`;
  const gap = b.v.gaps ? `<span class="gap">${b.v.gaps} not written yet</span>` : "";
  const edit = button("edit", `Finished ${count(b.v.pos)} of ${b.length} ${pencil}`, "edit", bookIndex(b));
  return `<div class="book-head">
    <div class="book-name">${heading}${b.example ? "<span>Example clues</span>" : ""}</div>
    <div class="progress">${edit}${gap}</div>
    ${small ? "" : button("find",magnifier+" Find","find")}
  </div>`;
}

function rim(b, i, small) {
  const id = b.pair[i], v = b.v, n = id ? v.edges.get(id).size : 0;
  const clue = id ? name(b,id) : "Choose a clue";
  const act = bookIndex(b) + "-" + i;
  const alt = b.early && !small ? [...v.edges.get(id).keys()].find(x => !b.answers.some(e=>e.id===x)) : null;
  const otherLabel = alt && [...v.facts.values()].flatMap(f => [...f.text.matchAll(REF)])
    .find(m => m[1]===alt && m[2] && v.entities.get(alt).name.startsWith(m[2]))?.[2];
  const titleFact = id && v.entities.get(id).slots.get("name");
  const alias = id && v.entities.get(id).aliases[0];
  const filing = b.early && titleFact && alias ? `<aside class="naming">
    <div class="filed"><span>Ch. ${alias.chapter}</span> ${esc(alias.name)}</div>
    ${record(v,titleFact)}</aside>` : "";
  return `<div class="side s${i}">
    <span class="rim-label" data-total="${n}">${clue}</span>
    ${id ? `<button type="button" data-action="neighbours" value="${act}" class="total" aria-label="${clue}, ${n} linked entries">
      <strong>${n}</strong> linked ${n===1 ? "entry" : "entries"}</button>` : ""}
    ${!small && id ? `<button type="button" class="rim-tap" aria-label="See entries linked to ${clue}" data-action="neighbours" value="${act}"></button>` : ""}
    ${alt ? button("entry", otherLabel ? esc(otherLabel) : name(b,alt),"alt",alt) : ""}${filing}
    ${small ? "" : button("change",`<i></i>Change`,"change",act)}
    ${!i && b.bent ? '<span class="bend">Staged bend</span>' : ""}
  </div>`;
}

function proof(b, e, i) {
  const id = b.pair[i];
  if (!id) return "";
  const fact = source(b.v, id, e.id);
  return record(b.v, fact, [id,e.id], "proof ink"+i);
}
function answer(b, e, small=false) {
  return button("entry", `${esc(e.name)}${small ? "" : arrow}`, "answer", bookIndex(b)+"-"+e.id);
}

function overlap(b, small) {
  const list = b.answers, n = list.length;
  const title = `${n} ${b.pair.includes(null) ? "linked entries" : n===1 ? "match" : "matches"}`;
  if (small) return list.length ? `<div class="center"><span class="tally">${title}</span>${answer(b, list[0], true)}</div>` : "";
  if (!n) return `<div class="center"><h2>No matches</h2><p>Change either clue to try again.</p></div>`;
  if (b.single) {
    const e = list[0];
    return `<div class="center single">
      ${proof(b,e,0)}
      <div class="result"><span class="tally">${title}</span>${answer(b,e)}</div>
      ${proof(b,e,1)}
    </div>`;
  }
  if (b.double) return `<div class="twins"><span class="tally">${title}</span>${list.map(e => `
    <div class="twin">${proof(b,e,0)}
      <div class="pick">${answer(b,e)}${button("proof", `<span class="link-pair">${b.pair.map((id,i)=>`<span class="link${i}">Ch. ${source(b.v,id,e.id).chapter}</span>`).join("")}</span> See both links`, "show-proof",e.id)}</div>
      ${proof(b,e,1)}</div>`).join("")}</div>`;
  return `<div class="center many"><h2>${title}</h2>${list.map(e =>
    `<div>${answer(b,e)}${button("proof", "See links","show-proof",e.id)}</div>`).join("")}</div>`;
}

function hoops(b, small=false) {
  const kind = !b.v ? "empty" : b.double ? "pair" : b.early ? "early" : "";
  return `<section aria-label="${b.title}" data-key="${b.sid}" class="hoops ${small?"small":"large"} ${kind} ${b.bent?"turned":""}">
    <div class="drawing"></div>
    ${b.v ? rim(b,0,small)+rim(b,1,small)+overlap(b,small) : chapter(b)}
  </section>`;
}
function other(b) {
  if (!b.v) return `<section class="other waiting"><div class="book-head vacant">${button("edit",b.title,"book-title",bookIndex(b))}<span>${b.length} chapters</span></div>${button("edit","Set chapter","edit",bookIndex(b))}</section>`;
  return `<section class="other">${header(b,true)}${hoops(b,true)}
    ${b.single ? `<div class="little-facts">${proof(b,b.answers[0],0)}${proof(b,b.answers[0],1)}</div>` : ""}
  </section>`;
}

function entryText(b, e, open) {
  return `<div class="latest"><h3>Latest</h3>${latest(b.v,e)}</div>
    ${open ? `<div class="story"><h3>Story</h3>${story(b.v,e)}</div>` : ""}`;
}
function reading(b) {
  const e = b.v.entities.get(b.reading);
  return `<section class="reading" aria-label="${esc(e.name)}">
    ${button("close-entry",cross,"close")}
    <h2>${esc(e.name)}</h2>${entryText(b,e,true)}
  </section>`;
}
function render(animate=false) {
  const b = books[focus], second = books[1-focus];
  const start = !b.v;
  main.className = start ? "first" : b.reading ? "reading-open" : "";
  if (start) {
    main.innerHTML = `<header>${brand}<p>Your spoiler-free wiki, up to the chapter you finished.</p></header>
      ${[b,second].map(x => x.v ? other(x) : `<section class="start">${header(x)}${hoops(x)}</section>`).join("")}`;
  } else {
    main.innerHTML = `${brand}${header(b)}
      <section class="intro"><h1>Who fits?</h1><div><p>Pick two clues. See who links to both.</p>
        <p>Use a match as your next clue.</p></div></section>
      ${hoops(b)}${b.reading ? reading(b) : ""}${other(second)}`;
  }
  main.querySelector(".close")?.setAttribute("aria-label","Close entry");
  light(animate);
}
function select(b, pair, example, bent=false) {
  b.pair = pair;
  b.answers = matches(b.v,pair);
  b.example = example;
  b.bent = bent;
  b.reading = bent ? pair[0] : null;
  const simple = b.answers.length > 0 && b.answers.length <= 2 && pair.every(Boolean) &&
    b.answers.every(e => e.name.length <= 16 && pair.every(id => {
      const f = source(b.v,id,e.id);
      return !f.correctedBy && !f.corrects && f.text.length < 210;
    }));
  b.single = simple && b.answers.length === 1;
  b.double = simple && b.answers.length === 2;
  b.early = b.single && pair[0] === "khoy-university" && pair[1] === "gray-eyed-inspector" && b.v.pos === 12;
}
async function setChapter(b, n, next=false) {
  if (!Number.isInteger(n) || n < b.manifest.first_chapter || n > b.manifest.last_chapter) return;
  b.v = indexBook(await wiki.viewOf(b.sid,n),b.manifest);
  const pair = examples(b.v,b.sid,next);
  select(b,pair,true,next && pair[0]==="mike-joseph");
}

function sheet(title, html, footer="") {
  modal.innerHTML = `<header><h2 id="dialog-title">${title}</h2>${button("close",cross,"close")}</header>
    <section class="scroll">${html}</section>${footer ? `<footer>${footer}</footer>` : ""}`;
  modal.querySelector(".close").setAttribute("aria-label","Close");
  if (!modal.open) modal.showModal();
  modal.querySelector(".scroll").scrollTop = 0;
}
function closeSheet() {
  modal.close();
  modal.replaceChildren();
}
function listOf(b, title, entries, side, id) {
  const change = side !== null;
  const actions = change && b.pair[side] && b.pair[1-side] ?
    button("remove","Use just "+name(b,b.pair[1-side]),"submit",side) : "";
  const find = '<input class="search" type="search" aria-label="Search by name" placeholder="Search by name" autocomplete="off">';
  sheet(title, '<div class="list"></div>',find+actions);
  const filter = modal.querySelector(".search");
  const update = () => {
    const q = filter.value.trim().toLowerCase();
    const items = entries.filter(e=>[e,...e.aliases].some(a=>a.name.toLowerCase().includes(q)));
    modal.querySelector(".list").innerHTML = items.map(e => {
      const fact = id ? record(b.v,source(b.v,id,e.id)) : "";
      const value = change ? side+"-"+e.id : focus+"-"+e.id;
      return button(change ? "choose":"entry",`<span>${esc(e.name)}</span><small>${esc(e.type)}</small>`,"item",value) + fact;
    }).join("") || "<p>No entries found.</p>";
    modal.querySelector(".scroll").scrollTop = 0;
  };
  filter.oninput = update;
  update();
}
function details(b, id, open) {
  const e = b.v.entities.get(id);
  const side = 0;
  const short = e => e.type === "character" ? esc(e.name.split(" ")[0]) : esc(e.name);
  const swap = b.pair[side] ? "Replace "+short(b.v.entities.get(b.pair[side]))+" with "+short(e) : "Use "+short(e);
  const footer = !open ? button("story","Story "+arrow,"submit",id) :
    !b.pair.includes(id) ? button("swap",swap,"submit",id) : "";
  sheet(esc(e.name),entryText(b,e,open),footer);
  if (open) modal.querySelector(".story").scrollIntoView({block:"start"});
}
function applyChoice(b, i, id, bent=false) {
  const pair = b.pair.slice();
  pair[i] = id;
  select(b,pair,false,bent);
  closeSheet();
  render(bent);
  window.scrollTo(0,0);
}

document.addEventListener("click", event => {
  const el = event.target.closest("[data-action]");
  if (!el) return;
  const value = el.value, key = Number(value[0]), rest = value.slice(2);
  const b = books[focus];
  switch (el.dataset.action) {
    case "book": {
      if (key!==focus) {
        focus = key;
        render();
        window.scrollTo(0,0);
      } else if (b.v) listOf(b,b.title,b.v.sorted,null);
      else main.querySelector(".start input").focus();
      break;
    }
    case "close": closeSheet(); break;
    case "close-entry": b.reading=null; b.bent=false; render(); break;
    case "edit": {
      const target = books[key];
      sheet(target.title,chapter(target));
      modal.querySelector("input").select();
      break;
    }
    case "find": listOf(b,"Find",b.v.sorted,null); break;
    case "change": {
      const i=Number(rest);
      listOf(b,"Change clue",b.v.sorted.filter(e=>e.id!==b.pair[1-i]),i);
      break;
    }
    case "choose": applyChoice(b,key,rest); break;
    case "remove": applyChoice(b,key,null); break;
    case "neighbours": {
      const book=books[key], id=book.pair[Number(rest)];
      listOf(book,name(book,id),book.v.sorted.filter(e=>book.v.edges.get(id).has(e.id)),null,id);
      break;
    }
    case "entry": {
      if (Number.isInteger(key) && key!==focus) {
        focus=key;
        render();
        window.scrollTo(0,0);
      }
      details(books[focus],Number.isInteger(key) ? rest : value,false);
      break;
    }
    case "proof": {
      const e = b.v.entities.get(value);
      sheet(esc(e.name),proof(b,e,0)+proof(b,e,1),button("entry","Latest","submit",focus+"-"+value));
      break;
    }
    case "story": details(b,value,true); break;
    case "swap": applyChoice(b,0,value,true); break;
  }
});
document.addEventListener("submit", async event => {
  event.preventDefault();
  const index = Number(event.target.dataset.book), b = books[index];
  const n = event.target.querySelector("input").valueAsNumber;
  if (!event.target.checkValidity()) return;
  closeSheet();
  main.replaceChildren();
  Object.assign(b,{ v:null, reading:null, answers:null, pair:null, bent:false });
  position.set(b.sid,n);
  focus = index;
  window.scrollTo(0,0);
  await setChapter(b,n);
  render();
});

await Promise.all(books.map(async (b,k) => {
  const pos = position.get(b.sid);
  if (!pos || frame==="4" || (frame==="3" && k===1)) return;
  const limit = frame==="3" ? 12 : frame==="1" || frame==="2" ? [279,2][k] : pos;
  await setChapter(b, Math.min(pos,limit), frame==="2" && k===0);
}));
if (!books[0].v && books[1].v) focus = 1;
render();
await document.fonts.ready;
document.documentElement.dataset.cwReady = "1";
