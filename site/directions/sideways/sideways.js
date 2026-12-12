import { Wiki, position } from "../../core/wiki.js";
import { weight, synopsisFor, rangeText, renderRefs } from "../../core/gate.js";
import { cutType } from "./type.js";
import { press } from "./press.js";

const $ = selector => document.querySelector(selector);
const html = s => String(s).replace(/[&<>"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const main=$("main"), dialog=$("#chooser");
const sid="lotm", wiki=new Wiki("../../data"), manifest=await wiki.open(sid);
const pos=position.get(sid);
let frame=Number(new URLSearchParams(location.search).get("frame"));
if (![1,2,3,4].includes(frame)) frame=1;
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
let view, oldIndex, currentIndex, selected, old, type, engine;
const byName=(a,b)=>a.label.localeCompare(b.label,"en");
const recent=(a,b)=>b.chapter-a.chapter || b.order-a.order;
const rich=text=>renderRefs(text,view,(_,label)=>html(label),html);
const initial=text=>html(text[0].toUpperCase());
const turnable=()=>Boolean(old);
const gapText=()=>view.missing.length ? `${rangeText(view.missing)} not written yet` : "";
const closeButton='<button data-action="close" aria-label="Close">×</button>';

$(".book").textContent=manifest.title;
$("#chapter").innerHTML=pos==null ? "Set chapter" : `<span>Through chapter</span><b>Ch.</b> ${pos}`;
$("#chapter").onclick=()=>chapterForm(dialog);
$("#find").onclick=find;
document.addEventListener("click", e=>{
  const button=e.target.closest("[data-frame],[data-action],[data-entry]");
  if (!button) return;
  const d=button.dataset;
  if (d.action==="close") dialog.close();
  if (d.entry!=null) {
    dialog.close();
    const isOld=d.index==="old";
    const entry=(isOld?oldIndex:currentIndex)[Number(d.entry)];
    select(entry.entity, isOld ? entry.alias : null);
    show(isOld && turnable()?2:3);
  }
  if (d.frame) show(Number(d.frame));
});

function chapterForm(node) {
  node.innerHTML=`<form class="ask"><h1>${html(manifest.title)}</h1>
    <label>Last chapter finished<input required type="number" min="${manifest.first_chapter}" max="${manifest.last_chapter}" value="${pos??""}"></label>
    <button class="go">Open index</button>${node===dialog?`<button type="button" data-action="close">Cancel</button>`:""}</form>`;
  if (node===dialog) dialog.showModal();
  $(".ask").onsubmit=e=>{
    e.preventDefault();
    position.set(sid,Number($(".ask input").value));
    location.reload();
  };
}
function select(entity, alias) {
  type?.geometry.dispose();
  type=null;
  selected=entity;
  old=alias??entity.aliases.find(a=>a.chapter===entity.intro)??entity.aliases[0];
  if (old && !reduced.matches) {
    engine??=press();
    if (engine) type=cutType(old.name,entity.name);
  }
}
function slot(label) {
  return `<div class="volume" role="img" aria-label="${html(label)}"></div>`;
}
function draw(deg) {
  const el=$(".volume");
  if (el && type) engine.draw(el,type.geometry,deg);
  else if (el) el.textContent=deg<45?old.name:selected.name;
}
function corner() {
  return `<section class="room">
    <div class="wall a"></div><div class="wall b"></div>
    <div class="ground"></div>
    ${[old.name,selected.name].map((label,i)=>`
    <button class="shadow ${i?"b":"a"}" data-frame="${2+i}" aria-label="${html(label)}">
      <span>Chapter ${i?selected.nameSince??selected.intro:old.chapter}</span>
    </button>`).join("")}
    <div class="base"></div>
    ${slot(old.name+" / "+selected.name)}
  </section>`;
}
function selector() {
  const angle=frame===1 ? 43 : frame===2 ? 0 : 90;
  return `<section class="controls" aria-label="Character index">
    <button data-frame="2" aria-pressed="${frame===2}" aria-label="First listing, ${html(old.name)}">
      <strong>${initial(old.name)}</strong><span>${selected.nameSince && old.chapter===selected.intro?"First listing":"Other name"}</span>
    </button>
    <div class="turn">
      <div class="dial"><output>${angle}°</output><span>${frame===1?"Slide to turn":frame===2?"Turn to name":"Turn back"}</span></div>
      <div class="ticks"></div>
      <input type="range" min="0" max="90" value="${angle}" aria-label="Turn between the two indexes">
    </div>
    <button data-frame="3" aria-pressed="${frame===3}" aria-label="Current name, ${html(selected.name)}">
      <span>Current name</span><strong>${initial(selected.name)}</strong>
    </button>
  </section>`;
}
function bindTurn() {
  const input=$(".turn input");
  if (!input) return;
  let start=0,down=false,moved=false;
  const update=()=>{
    const deg=Number(input.value);
    $("output").textContent=deg+"°";
    if (!type) return;
    if (!$(".room")) {
      main.firstElementChild.remove();
      main.insertAdjacentHTML("afterbegin",corner());
      mountShadows();
    }
    draw(deg);
  };
  function finish() {
    down=false;
    const deg=Number(input.value);
    show(!moved && type && Math.abs(deg-45)<10 ? 1 : deg<45 ? 2:3);
  }
  input.onpointerdown=e=>{
    start=e.clientX;
    down=true;
    moved=false;
    input.setPointerCapture(e.pointerId);
  };
  input.onpointermove=e=>{
    if (down && Math.abs(e.clientX-start)>12) moved=true;
  };
  input.oninput=update;
  input.onpointerup=e=>{
    if (moved) input.value=e.clientX>start ? 90:0;
    finish();
  };
  input.onpointercancel=()=>show(frame);
  input.onkeydown=e=>{
    if (["Home","ArrowLeft","ArrowDown","End","ArrowRight","ArrowUp"].includes(e.key)) {
      e.preventDefault();
      input.value=["Home","ArrowLeft","ArrowDown"].includes(e.key)?0:90;
      finish();
      $(".turn input")?.focus();
    }
  };
}
function mountShadows() {
  $(".shadow.a").append(type.masks[0]);
  $(".shadow.b").append(type.masks[1]);
}
function show(next) {
  frame=next;
  if (!turnable() && frame<3) frame=3;
  if (!type && frame===1) frame=2;
  main.className="f"+frame;
  main.innerHTML=(frame===1?corner():frame===2?firstPage():frame===3?latestPage():storyPage())+
    (turnable() && frame!==4 ? selector():"")+
    (frame!==4 && view.missing.length ? `<div class="coverage">${gapText()}</div>`:"");
  if (frame===1) mountShadows();
  if (frame!==4) draw(frame===1?43:frame===2?0:90);
  bindTurn();
  window.scrollTo(0,0);
}
function ready(){
  requestAnimationFrame(()=>document.documentElement.dataset.cwReady="1");
}
if (pos==null) {
  $("#find").hidden=true;
  chapterForm(main);
} else {
  [view]=await Promise.all([wiki.at(pos),document.fonts.load('830 44px "Fraunces"'),document.fonts.ready]);
  const chars=[...view.entities.values()].filter(e=>e.type==="character").sort((a,b)=>weight(b)-weight(a));
  oldIndex=chars.flatMap(entity=>entity.aliases.length ?
    entity.aliases.map(alias=>({entity,alias,label:alias.name})) : [{entity,label:entity.name}]).sort(byName);
  currentIndex=chars.map(entity=>({entity,label:entity.name})).sort(byName);
  if (chars.length) {
    select(chars.find(e=>e.nameSince && e.aliases.length)??chars[0]);
    show(frame);
    window.addEventListener("resize",()=>draw(frame===1?43:frame===2?0:90));
  } else {
    main.textContent="No characters listed through this chapter. "+gapText();
  }
}
ready();

function correction(f) {
  if (f.correctedBy) return `<small>Corrected in chapter ${f.correctedBy.chapter}</small>`;
  if (f.corrects) return `<small>Correction to chapter ${view.facts.get(f.corrects).chapter}</small>`;
  return "";
}
function neighbour(which,step) {
  const entries=which==="old"?oldIndex:currentIndex;
  const index=entries.findIndex(r=>r.entity===selected && (which==="current" || r.alias===old))+step;
  if (!entries[index]) return "<span></span>";
  const name=html(entries[index].label);
  return `<button class="near" data-index="${which}" data-entry="${index}">${step<0?"‹ ":""}${name}${step>0?" ›":""}</button>`;
}
function firstPage() {
  const source=selected.facts.find(f=>f.chapter===old.chapter && f.alias===old.name)
    ??selected.facts.find(f=>f.chapter===old.chapter);
  return `<section class="first">
    <div class="firstType">${slot(old.name)}
      <div class="caption">Chapter ${old.chapter}</div>
    </div>
    ${source?`<p class="opening">${rich(source.text)} ${correction(source)}</p>`:""}
    <div class="adjacent">${neighbour("old",-1)}<em>${initial(old.name)} index</em>${neighbour("old",1)}</div>
  </section>`;
}
function latestPage() {
  const fact=selected.slots.get("name");
  const latest=[...selected.facts].sort(recent).slice(0,2);
  return `<section class="latest">
    <section class="name">
      ${neighbour("current",-1)}
      <div class="face">
        ${slot(selected.name)}
        ${fact?`<p class="source"><span>Ch. ${fact.chapter}</span> ${rich(fact.text)} ${correction(fact)}</p>`:`<p class="source">First listed in chapter ${selected.intro}</p>`}
      </div>
      ${neighbour("current",1)}
    </section>
    <section class="facts">
      <h1>Latest facts</h1>
      ${latest.map(f=>`<article><span class="date">Ch. ${f.chapter}</span>
        <p>${rich(f.text)} ${correction(f)}</p></article>`).join("") || "<p>No facts yet.</p>"}
      <button class="go story" data-frame="4">Story so far <span aria-hidden="true">→</span></button>
    </section>
  </section>`;
}
function storyPage() {
  const {pieces,uncovered}=synopsisFor(selected);
  const rows=[
    ...pieces.map(p=>({chapter:p.to,order:-1,date:p.from===p.to?p.from:p.from+"–"+p.to,record:p})),
    ...uncovered.map(f=>({chapter:f.chapter,order:f.order,date:f.chapter,record:f}))
  ];
  for (const n of view.missing) {
    const last=rows.at(-1);
    if (last?.gap && last.chapter===n-1) last.chapter=n;
    else rows.push({gap:true,from:n,chapter:n,order:-1});
  }
  return `<div class="reader">
    <aside><div>
      ${old?`<button class="return" data-frame="2"><span>↶</span> ${html(old.name)}</button>`:""}
      <button class="return factsReturn" data-frame="3">Latest facts</button>
      </div></aside>
    <section class="prose">
      <em>Story so far</em>
      <h1>${html(selected.name)}</h1>
      ${rows.sort(recent).map(r=>r.gap?
        `<div class="break">${r.from}${r.from===r.chapter?"":"–"+r.chapter} not written yet</div>`:
        `<article><h2>Chapter${r.record.from && r.chapter!==r.record.from?"s":""} ${r.date}</h2>
        <p>${rich(r.record.text)} ${correction(r.record)}</p></article>`).join("")}
    </section>
  </div>`;
}
function find() {
  if (!currentIndex) return;
  dialog.innerHTML=`<div class="search"><div><input type="search" aria-label="Character name or description" placeholder="Name or description" autofocus>${closeButton}</div>
    <section class="matches"></section></div>`;
  dialog.showModal();
  const input=$(".search input");
  const list=()=>{
    const q=input.value.trim().toLowerCase();
    $(".matches").innerHTML=[oldIndex,currentIndex].map((entries,i)=>{
      const results=entries.map((r,n)=>r.label.toLowerCase().includes(q)
        ? `<button data-index="${i?"current":"old"}" data-entry="${n}">${html(r.label)}</button>`:"").join("");
      return `<section><h2>${i?"Current names":"Other listings"}</h2>${results||"No matches"}</section>`;
    }).join("");
    $(".matches").scrollTop=0;
  };
  input.oninput=list;
  list();
}
