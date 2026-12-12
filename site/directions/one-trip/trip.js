import { Wiki, position } from "../../core/wiki.js";
import { buildView, rangeText, renderRefs, synopsisFor, weight } from "../../core/gate.js";
import { thread } from "./cover.js";
import { loom, blank, place, tighten } from "./loom.js";

const app = document.querySelector("#app");
const drawer = document.querySelector("#drawer");
const params = new URLSearchParams(location.search);
const sid = params.get("series") === "mini" ? "mini" : "lotm";
const wiki = new Wiki("../../data");
const manifest = await wiki.open(sid);
const title = manifest.title;
const total = manifest.last_chapter.toLocaleString("en-US");
const esc = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const sample = ["klein-moretti", "miss-bodyguard", "baronet-pound"];
const fourth = "jurgen-cooper";
const words = ["zero","one","two","three","four"];
const lead = s => s.charAt(0).toUpperCase()+s.slice(1);
const magnify = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 7 7"/></svg>';
const edit = '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m3 13 10-10 4 4L7 17l-5 1zM11 5l4 4"/></svg>';
const mark = '<svg width="35" height="36" viewBox="0 0 40 40" fill="none"><path d="M6 3v33M19 3v29M32 3v35" stroke="#ff862e" stroke-width="9"/><path d="M6 19q6-11 13 0t13 0" stroke="#fff5dd" stroke-width="3.6" stroke-linecap="round"/></svg>';
let view, people, pulled, entry, story, previous, pending=0, changing;
let views = new Map();
let w, wide;
document.title = title+" · One Trip";

function labelsAt(chapter) {
  if (!views.has(chapter)) views.set(chapter,buildView(view.chapters,chapter));
  return views.get(chapter);
}
function wording(record) {
  return renderRefs(record.text,labelsAt(record.chapter ?? record.to),(_,label)=>esc(label),esc);
}
function correction(f) {
  return f.correctedBy ? `<span class="correction">Correction in ${f.correctedBy.chapter} — ${wording(f.correctedBy)}${correction(f.correctedBy)}</span>` : "";
}
function source(f, label="Chapter") {
  return `<p class="source"><b>${label} ${f.chapter}</b> ${wording(f)}${correction(f)}</p>`;
}

function header(n) {
  const unwritten=view ? [...view.missing] : [];
  if(view) for(let i=manifest.extracted_through+1; i<=n; i++) unwritten.push(i);
  return `<header>
    <div class="book">${mark}${esc(title)}</div>
    ${n ? `<button class="finished" data-edit>Finished <b>${n}</b> of ${total} ${edit}</button>
     <div class="gap">${unwritten.length ? rangeText(unwritten)+" not written yet" : ""}</div>
     <button class="find" data-find>${magnify} Find</button>` : `<div class="total">${total} chapters</div>`}
  </header>`;
}
function question(n) {
  return `<form class="eye" data-chapter>
    <i></i><i></i><label for="chapter">Last chapter finished?</label>
    <div><input id="chapter" name="chapter" type="number" required min="${manifest.first_chapter}" max="${manifest.last_chapter}" inputmode="numeric" value="${n ?? ""}" autocomplete="off">
    <span>of ${total}</span></div><button class="primary">Set chapter</button>
  </form>`;
}
function firstVisit() {
  const {drawing,y,side}=blank(w,wide);
  app.innerHTML=header()+`<main class="first">${drawing}
    <section ${place(w/2,y,side*2,232)}>${question()}</section></main>`;
}

function plan(frame) {
  const candidates=[...view.entities.values()].filter(e=>e.type==="character" && e.facts.length);
  candidates.sort((a,b)=>weight(b)-weight(a));
  const ready=sample.every(id=>view.entities.get(id)?.facts.length);
  people=ready ? sample.map(id=>view.entities.get(id)) : candidates.slice(0,3);
  if(!people.length) people=[...view.entities.values()].filter(e=>e.facts.length).slice(0,3);
  if(frame>=3 && ready && view.entities.get(fourth)?.facts.length) people.splice(2,0,view.entities.get(fourth));
  pulled=frame>=2;
  entry=frame===4 && ready ? view.entities.get(sample[2]) : null;
  story=!!entry;
  previous=null;
}

function heading(text,action="",note="") {
  return `<div class="headline"><div><h1>${text}</h1>${note ? `<p>${note}</p>` : ""}</div>${action}</div>`;
}

function actionButton(tapes) {
  const add=view.entities.get(fourth);
  if(tapes.length===3 && add?.facts.length && sample.every(id=>people.some(e=>e.id===id))) {
    return `<button class="primary" data-add><span>+</span> Add ${esc(add.name)}</button>`;
  }
  if(tapes.length<4 && [...view.entities.values()].some(e=>e.type==="character" && e.facts.length && !people.includes(e))) {
    return '<button class="primary" data-change="'+tapes.length+'">+ Add a person</button>';
  }
  return '<button class="plain" data-reset>Start over</button>';
}

function makeScene() {
  const {tapes,stops}=thread(people);
  const loose=!entry && !pulled && stops.length===1;
  const width=wide ? Math.round(w*(loose ? .64 : entry ? .385 : 1)) : w;
  const old = stops.length>1 && tapes.length===4 && people.some(e=>e.id===fourth) ?
    thread(people.filter(e=>e.id!==fourth)).stops[0] : null;
  const chapters=view.chapters.map(c=>c.chapter);
  let start=Math.max(0,chapters.length-30);
  for(let i=start+1;i<chapters.length;i++) if(chapters[i]>chapters[i-1]+1) start=i;
  const rows=chapters.slice(start);
  const earlier=chapters.slice(0,start);
  const fold=earlier.length ? rangeText(earlier) : "";
  for(const ch of [...stops,old]) if(ch && !rows.includes(ch)) rows.push(ch);
  rows.sort((a,b)=>a-b);
  const {html,h,oldY}=loom({w:width,wide,loose,reading:!!entry,tapes,stops,rows,old,esc,fold,fullWidth:w});
  const figure=`<div class="loom" style="width:${width}px;height:${h}px">${html}</div>`;
  const count=words[tapes.length];
  const tip=tapes.find(t=>t.person.id===(stops.length===1 ? sample[2] : fourth)) ?? tapes.at(-1);
  if (entry) return read(figure,oldY);
  if(loose) {
    const prompt = tapes.length===1 ? "Where to catch up?" : `One chapter for ${tapes.length===2 ? "both" : "all "+count}?`;
    const leadText=wording(tip.fact);
    const limit=wide ? 253 : 68;
    const excerpt = leadText.length>limit ? leadText.slice(0,limit).replace(/ [^ ]*$/,"")+"…" : leadText+correction(tip.fact);
    return `<main class="slack">
      ${heading(prompt,"",wide ? "Each hole marks a chapter with a fact about that person." : "A hole marks a fact about that person.")}
      ${figure}
      <div class="lip"><b>Chapter ${tip.stop}</b> ${excerpt}</div></main>`;
  }
  const allLatest=tapes.every(t=>t.stop===t.latest);
  const result=stops.length===1 ? `One chapter${tapes.length===1 ? "" : tapes.length===2 ? " for both" : " for all "+count}` :
    `${lead(words[stops.length])} chapters needed.${allLatest ? " All "+count+" at their latest." : ""}`;
  const more=actionButton(tapes);
  const below=wide ? tapes : [tip,...tapes.filter(t=>t!==tip)];
  const facts=below.map(t=>{
    const nameAt=labelsAt(t.stop).entities.get(t.person.id).name;
    const name=nameAt!==t.person.name || !wide ? `<h3>${esc(nameAt)}</h3>` : "";
    return `<section>${name}${source(t.fact)}</section>`;
  });
  if(!wide) facts.splice(1,0,more);
  return `<main class="gathered">
    ${heading(result,wide ? more : "")}${figure}
    <div class="sources" style="--n:${tapes.length}">${facts.join("")}</div>
  </main>`;
}

function read(figure,oldY) {
  const e=entry, own=!!e.facts.length;
  const last=own ? e.facts : e.mentions;
  const facts=[...last].reverse().slice(0,2).map(f=>source(f,own?"Chapter":"Mention in")).join("");
  const {pieces,uncovered}=synopsisFor(e);
  const entries=own ? [...pieces,...uncovered] : e.mentions;
  const items=[...entries].sort((a,b)=>(b.to ?? b.chapter)-(a.to ?? a.chapter) || (a.chapter && b.chapter ? b.order-a.order : 0));
  const section=f=>f.from ?
    `<div class="passage"><h3>${f.from}–${f.to}</h3><p>${wording(f)}</p></div>` : source(f,own?"Chapter":"Mention in");
  const old=wide && people.includes(e) && e.id===sample[2] && people.some(p=>p.id===fourth)
    ? uncovered.find(f=>f.chapter===thread(people.filter(p=>p.id!==fourth)).stops[0]) : null;
  const latest=`<section class="latest"><h2>${own ? "Latest" : "Latest mentions"}</h2>${facts || "No facts filed yet."}</section>`;
  const passages=items.filter(f=>f!==old).map(section);
  const body=`<section class="story"><button class="storyBtn" data-story aria-expanded="${story}">Story <i></i></button>
    ${story ? passages.join("") : ""}</section>`;
  return `<main class="reading">
    ${heading(esc(e.name),'<button class="plain" data-back>Back to tapes</button>')}
    ${figure}
    <article style="--y:${oldY}px">
      ${old ? `<div class="earlier">${source(old)}</div>` : ""}
      <div class="pair">${latest}${body}</div>
    </article>
  </main>`;
}

function draw() {
  w=app.clientWidth;
  wide=w>=1024;
  if(!view) return firstVisit();
  app.innerHTML=header(view.pos)+(people.length ? makeScene() :
    '<p class="empty">No facts written yet.</p>');
}
async function load(n,frame) {
  const token=++pending;
  document.documentElement.removeAttribute("data-cw-ready");
  drawer.close();
  drawer.replaceChildren();
  view=entry=people=previous=null;
  views.clear();
  app.replaceChildren();
  scrollTo(0,0);
  if (Number.isInteger(n) && n>=manifest.first_chapter && n<=manifest.last_chapter) {
    const lower=await wiki.at(n);
    if(token!==pending) return;
    view=lower;
    plan(frame);
  }
  draw();
  await document.fonts.ready;
  if(token===pending) document.documentElement.dataset.cwReady="1";
}

function modal(content) {
  drawer.innerHTML='<button class="close" aria-label="Close" data-close>×</button>'+content;
  drawer.showModal();
}
function list(q) {
  const query=q.trim().toLowerCase();
  const rows=[...view.entities.values()].filter(e=>
    (changing==null || (e.facts.length && e.type==="character" && !people.includes(e))) &&
    [e.name,...e.aliases.map(a=>a.name)].some(s=>s.toLowerCase().includes(query)));
  rows.sort((a,b)=>Number(b.type==="character")-Number(a.type==="character") || weight(b)-weight(a));
  drawer.querySelector("ul").innerHTML=rows.map(e=>{
    const f=e.facts.at(-1) ?? e.mentions.at(-1);
    return `<li><button data-pick="${esc(e.id)}"><b>${esc(e.name)}</b><small>${f ? (e.facts.length ? "Latest " : "Mention ")+f.chapter : "First listed "+e.intro}</small></button></li>`;
  }).join("") || "<li>No names found</li>";
}
function find(at) {
  changing=at;
  const current=people[at];
  modal(`<h2>${at==null ? "Find" : current ? "Change "+esc(current.name) : "Add a person"}</h2>
    <input type="search" autofocus placeholder="Type a name" aria-label="Name">
    ${current && people.length>1 ? '<button data-remove>Remove this tape</button>' : ""}
    <ul></ul>`);
  list("");
  drawer.querySelector("input").oninput=e=>list(e.target.value);
}
function unfold() {
  const labels=people.map(p=>`<th>${esc(p.name)}</th>`).join("");
  const rows=view.chapters.map(c=>`<tr><td>${c.chapter}</td>${people.map(p=>
    `<td>${p.facts.some(f=>f.chapter===c.chapter)?"●":""}</td>`).join("")}</tr>`).join("");
  modal(`<h2>Written chapters</h2><p>One mark per chapter with a fact.</p><table><thead><tr><th></th>${labels}</tr></thead><tbody>${rows}</tbody></table>`);
}

document.addEventListener("submit",e=>{
  if(!e.target.matches("[data-chapter]")) return;
  e.preventDefault();
  const n=e.target.elements.chapter.valueAsNumber;
  if(!Number.isInteger(n) || n<manifest.first_chapter || n>manifest.last_chapter) return;
  position.set(sid,n);
  load(n,1);
});
document.addEventListener("click", e=>{
  const button=e.target.closest("button");
  if(!button || button.form) return;
  const d=button.dataset;
  if("close" in d) return drawer.close();
  if("edit" in d) return modal(question(view.pos));
  if("find" in d) return find(null);
  if("change" in d) return find(Number(d.change));
  if("fold" in d) return unfold();
  if("story" in d) {
    story=!story;
    draw();
    if(story) document.querySelector(".story").scrollIntoView({block:"start"});
    return;
  }
  if("read" in d || ("pick" in d && changing==null)) {
    previous={pulled,top:scrollY};
    entry=view.entities.get(d.read ?? d.pick);
    story=false;
  } else if("pick" in d || "remove" in d) {
    if(d.pick) people[changing]=view.entities.get(d.pick);
    else people.splice(changing,1);
    people=thread(people).tapes.sort((a,b)=>b.stop-a.stop).map(t=>t.person);
    entry=null;
    pulled=true;
  } else if("back" in d) {
    entry=null;
    if(previous) pulled=previous.pulled;
  } else if("reset" in d) plan(1);
  else if("pull" in d) pulled=true;
  else if("add" in d) people.splice(2,0,view.entities.get(fourth));
  else return;
  const before="pull" in d && app.querySelector(".slack");
  drawer.close();
  drawer.replaceChildren();
  draw();
  if(before) tighten(before,app.querySelector(".gathered"));
  scrollTo(0,"back" in d && previous ? previous.top : 0);
});

window.addEventListener("resize",()=>{if(app.clientWidth!==w && app.childElementCount) draw()});
window.addEventListener("storage",e=>{
  if(e.key===null || e.key==="chapterwise:"+sid+":pos") load(position.get(sid),1);
});
await load(position.get(sid),Number(params.get("frame")));
