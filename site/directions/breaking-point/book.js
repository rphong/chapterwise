import { Wiki, position } from "../../core/wiki.js";
import { rangeText, synopsisFor, weight } from "../../core/gate.js";
import { esc, indexLinks } from "./links.js";
import { sculpture, cluster, field, uncut, pigment, faces, bookEdge } from "./stone.js";

const root=document.querySelector("main");
const small=matchMedia("(max-width: 760px)");
const params=new URLSearchParams(location.search);
const sid=params.get("series")==="mini"?"mini":"lotm";
const wiki=new Wiki("../../data");
const book=await wiki.open(sid);
document.title=book.title+" · Breaking Point";
const count=n=>n.toLocaleString("en-US");
const total=count(book.last_chapter);
let view, links, all, state, gap, featured, selected, partner, hub, wings, date, lastScreen, session=0;
const homeId="klein-moretti", focusId="gray-eyed-inspector";
const get=id=>view.entities.get(id);
const name=id=>esc(get(id).name);
const latest=e=>e.facts.at(-1);
const label="Staged fracture · real chapter counts";
const icon=path=>`<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const glass=icon("M16 16l6 6 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0");
const pencil=icon("M4 16L17 3l4 4-13 13-5 1zM14 6l4 4");
const bend=icon("M3 3v3q0 11 17 11M14 11l6 6-6 6");
const back=icon("M10 5l-7 7 7 7M3 12h18");
const btn=(action,content,style="")=>`<button class="${style}" data-action="${esc(action)}">${content}</button>`;
const find=()=>btn("find",glass+"Find","find");
const coverage=()=>gap?`<span class="gap">${gap}</span>`:"";
function header() {
  return `<header><span class="book"><i></i>${esc(book.title)}</span>${view?`
    ${coverage()}${btn("edit",`Finished <b>${count(view.pos)}</b> of ${total} ${pencil}`,"edit")}
    ${find()}`:""}</header>`;
}
function casting() {
  return `<section class="cast">${uncut(small.matches)}
    <form><label for="chapter">Last chapter finished?</label>
      <div class="number"><input id="chapter" type="number" inputmode="numeric" required min="${book.first_chapter}" max="${book.last_chapter}" value="${view?view.pos:book.first_chapter}"> of ${total}</div>
      <button class="action">Cast my book</button>
      ${view?btn("close","Cancel","cancel"):""}
    </form></section>`;
}
function setLine(title,hint) {
  return `<div class="intro"><div><h1>${title}</h1><p>${hint}</p></div></div>`;
}
function catchTray(group,open) {
  const singles=all.parts.filter(p=>p.length===1).length;
  const released=view.entities.size-group.length;
  const others=released-singles-(open?1:0);
  return `<footer class="catch">
    <div class="tray">${field(others,small.matches?53:105)}
      <strong>${group.length} of ${view.entities.size} together</strong>${open?btn("whole","Bring back","return"):"<span>"+released+" in the catch</span>"}
    </div>
    <div class="alone">${field(singles,small.matches?7:14)}
      <span>${singles} <b>No links in the written chapters</b></span>
    </div>
    ${find()}
    <small>${label}</small>
  </footer>`;
}
function slab(open) {
  const phone=small.matches;
  const pair=links.pair(hub,focusId);
  const min=pair.dates.size+(open?1:0);
  const group=links.groups(min).parts.find(p=>p.includes(hub));
  const counts=wings.map(id=>links.pair(hub,id).dates.size);
  const strongest=links.pair(hub,wings[0]);
  const hit=(id,style)=>{
    const sub=open && id===focusId?`<small>Latest ${latest(get(id)).chapter}</small>`:"";
    return btn("person:"+id,name(id)+sub,style+" hit");
  };
  const nums=counts.map((n,i)=>`<span class="num n${i}">${n}</span>`).join("");
  const dates=[...pair.dates];
  const breakAt=dates.findIndex((d,i)=>i>0&&view.missing.some(n=>dates[i-1]<n&&n<d));
  const lip=dates.map(n=>`<span>${n}</span>`).join("");
  const sample=pair.facts.find(f=>f.id==="c0012-01")??pair.facts[0];
  const list=links.wording(sample,hub);
  const evidence=phone?list.split(" ").slice(0,17).join(" ")+"…":list;
  const grip=open?
    `<div class="upper jaw">${lip}</div>${breakAt>0?`<div class="fault">${coverage()}</div>`:""}
     <div class="lower jaw">${lip}</div>
     <div class="loose">Just released</div>${btn("join",`Read the join<small>Last link ${dates.at(-1)}</small>`,"action press")}`:
    `<div class="peek"><b>Ch. ${sample.chapter}</b> ${evidence}</div>
     ${btn("bend",bend+" Bend to "+(min+1),"action press")}`;
  const hint=open?"Match the chapter dates across the break. Read the join or tap a name.":
    `Each tooth is a chapter linking two names. Bend to open ${name(focusId)}’s piece and read inside.`;
  return setLine(`Linked in at least ${min} chapters`,hint)+
    `<section class="slab ${open?"open":"closed"}">
    ${sculpture(phone,open,counts,breakAt)}
    ${nums}
    ${hit(hub,"core")}${hit(wings[0],"north")}${hit(wings[1],"east")}${hit(wings[2],"west")}
    <div class="detail">${strongest.facts.length} facts in ${strongest.dates.size} chapters</div>
    ${grip}${hit(focusId,"front")}
    </section>`+catchTray(group,open);
}


function fact(f,mark) {
  let text=links.wording(f,mark);
  if(f.correctedBy) text+=`<span class="correction">Correction · ${f.correctedBy.chapter}<br>${fact(f.correctedBy,mark)}</span>`;
  return text;
}
function row(ch,text,cls="") {
  return `<div class="record ${cls}"><b>${ch}</b><p>${text}</p></div>`;
}
function source(f,mark) {
  return row(f.chapter,fact(f,mark));
}
function join() {
  const e=get(selected), pair=links.pair(selected,partner);
  const first=pair.facts[0], dates=[...pair.dates], last=dates.at(-1);
  const newName=e.facts.find(f=>f.slot==="name"&&f.chapter>first.chapter);
  const rename=newName?`<aside><b>Name given · ${newName.chapter}</b><p>${fact(newName)}</p></aside>`:"";
  const otherName=partner===homeId?name(partner).split(" ")[0]:name(partner);
  const chapter=dates.map(d=>btn("date:"+d,d,d===date?"chosen":"")).join("");
  const show=pair.facts.filter(f=>f.chapter===date);
  const mark=f=>f.about===partner?selected:partner;
  const turn=btn("person:"+selected,name(selected)+(latest(e)?" · Latest "+latest(e).chapter:" · Mentions"),"toPerson action");
  return `<section class="join">
    <div class="tools">${btn("back",back+" Back")}<h1>${name(partner)} <i>&amp;</i> ${name(selected)}</h1>${find()}</div>
    <div class="faces">
      ${faces(small.matches,dates.length)}
      <article class="old"><h2>First link · ${first.chapter}</h2>
        <p>${fact(first,mark(first))}</p>${rename}
      </article>
      <article class="new">
        <h2>${date===last?"Last link":date===dates[0]?"First link":"Link"} to ${otherName} · ${date}</h2>
        <div class="evidence">${show.map(f=>`<p>${fact(f,mark(f))}</p>`).join("")}
        ${newName&&date<newName.chapter?rename:""}</div>
        <nav class="dates" aria-label="Linked chapters">${chapter}</nav>
        ${turn}
      </article>
    </div><div class="stamp">${label}</div></section>`;
}

function overview(id) {
  const group=all.parts.find(p=>p.includes(id)), direct=all.adj.get(id);
  const other=all.parts.filter(p=>p!==group&&p.length>1),singles=all.parts.filter(p=>p.length===1);
  const main=all.parts[0];
  const unique=main.includes(id);
  const mini=p=>`<span class="set">${field(p.length,Math.ceil(Math.sqrt(p.length*1.4)),true,p.indexOf(id))}</span>`;
  const pair=links.pair(id,hub);
  const read=pair?btn("pair:"+hub,`Read the join · ${name(hub)} · ${[...pair.dates].at(-1)}`,"linkTo"):"";
  return `<div class="overview">
    <h2>At least 1 chapter</h2>
    ${btn("person:"+id,name(id),"heroName")}
    <div class="stat">${direct.size?btn("direct",`<b>${direct.size}</b> direct ${direct.size===1?"link":"links"}`):"No direct links"}<i></i><b>${group.length}</b> in this group</div>
    <div class="island">${cluster(main,id,direct)}</div>
    <div class="rest">
      <div>${unique?"":main.length+" together"}${all.parts.filter(p=>p.length>1&&p!==main).map(mini).join("")}
      ${other.length&&unique?other.length+" other "+(other.every(p=>p.length===2)?(other.length===1?"pair":"pairs"):(other.length===1?"group":"groups")):""}</div>
      ${singles.length?`<div>${field(singles.length,7,false,singles.findIndex(p=>p[0]===id))}${singles.length} singles</div>`:""}
    </div>
    <p class="explain">${unique?'<i></i> Selected　<i></i> Direct links　':''}Groups can include indirect links.</p>
    ${read}<div class="stamp">${label}</div></div>`;
}
function storyRecords(e,latestFacts) {
  const {pieces,uncovered}=synopsisFor(e);
  const rows=[...pieces,...uncovered.filter(f=>!latestFacts.includes(f))];
  rows.sort((a,b)=>(b.to??b.chapter)-(a.to??a.chapter)||(b.order-a.order));
  if(!e.facts.length) rows.push(...e.mentions.slice().reverse().filter(f=>!latestFacts.includes(f)));
  return rows.map(f=>f.to?row(f.from===f.to?f.from:f.from+"–"+f.to,fact(f),"passage"):source(f)).join("");
}
function entry() {
  const e=get(selected);
  const mentions=!e.facts.length;
  const two=(mentions?e.mentions:e.facts).slice(-2).reverse();
  const story=storyRecords(e,two);
  const neighbours=[...all.adj.get(selected)].sort((a,b)=>links.pair(selected,b).dates.size-links.pair(selected,a).dates.size);
  const linksList=neighbours.map(id=>btn("pair:"+id,name(id)+"<b>"+links.pair(selected,id).dates.size+"</b>")).join("");
  return `<section class="entry">
    ${overview(selected)}
    <section class="page">${bookEdge()}
      <div class="scroll" tabindex="0">
        <h2>${mentions?"Mentions":"Latest"}${two.length?" · "+two[0].chapter:""}</h2>
        ${two.map(f=>source(f)).join("")}
        ${!two.length?row(e.intro,"First listed. No facts filed yet."):""}
        ${gap?`<div class="missing">${coverage()}</div>`:""}
        ${story?`<h2 id="story">${mentions?"Earlier mentions":"Story"}</h2>${story}`:""}
        ${linksList?`<h2 id="direct">Direct links</h2><p>Number of written chapters with a link</p><div class="links">${linksList}</div>`:""}
      </div>
    </section>
    <div class="tools">${featured?btn("home",back+" Slab"):""}${btn("latest",mentions?"Mentions":"Latest")}${story?btn("story",mentions?"Earlier":"Story","action"):""}${find()}</div>
  </section>`;
}
function results(q="") {
  const query=q.toLowerCase().trim();
  return [...view.entities.values()].filter(e=>[e,...e.aliases].some(v=>v.name.toLowerCase().includes(query)))
    .sort((a,b)=>weight(b)-weight(a)).map(e=>btn("person:"+e.id,`<span>${esc(e.name)}</span>
      <em>${latest(e)?"Latest "+latest(e).chapter:e.mentions.length?"Mention "+e.mentions.at(-1).chapter:"Listed "+e.intro}</em>`)).join("")||"<p>No match through this chapter.</p>";
}
function search() {
  return `<div class="search"><div class="tools">${btn("close",back+" Back")}<label for="query">Find a name</label></div>
    <input id="query" type="search" placeholder="Name or alias" autocomplete="off"><div class="results">${results()}</div></div>`;
}

function show(screen) {
  state=screen;
  root.className=screen;
  const content=screen==="cast"||screen==="edit"?casting():screen==="find"?search():
    screen==="join"?join():screen==="entry"?entry():slab(screen==="bend");
  root.innerHTML=header()+content;
  window.scrollTo(0,0);
  if(screen==="edit") root.querySelector("input").select();
}
function readPair(id,other) {
  selected=id;
  partner=other;
  date=[...links.pair(id,other).dates].at(-1);
  show("join");
}
function goHome() {
  if(featured) return show("whole");
  selected=hub;
  show("entry");
}
async function load(pos,frame) {
  const turn=++session;
  document.documentElement.removeAttribute("data-cw-ready");
  root.replaceChildren();
  view=links=all=selected=partner=hub=wings=date=gap=featured=lastScreen=null;
  if(!Number.isInteger(pos)||pos<book.first_chapter||pos>book.last_chapter) {
    show("cast");
  } else {
    const next=await wiki.at(pos);
    if(turn!==session)return;
    view=next;
    const missing=[...view.missing];
    for(let n=book.extracted_through+1;n<=pos;n++) missing.push(n);
    gap=missing.length?rangeText(missing)+" not written yet":"";
    links=indexLinks(view);
    all=links.groups(1);
    hub=get(homeId)?homeId:all.parts[0][0];
    const size=id=>links.pair(hub,id).dates.size;
    wings=[...all.adj.get(hub)].sort((a,b)=>size(b)-size(a)).slice(0,4);
    featured=wings.length===4&&wings[3]===focusId&&size(focusId)<size(wings[2])
      &&links.groups(size(focusId)).parts.find(p=>p.includes(hub)).length===5;
    selected=featured?focusId:hub;
    if(!featured||frame===4)show("entry");
    else if(frame===3)readPair(focusId,hub);
    else show(frame===2?"bend":"whole");
  }
  await document.fonts.ready;
  if(turn===session) document.documentElement.dataset.cwReady="1";
}

root.addEventListener("submit",event=>{
  event.preventDefault();
  const n=root.querySelector("#chapter").valueAsNumber;
  position.set(sid,n);
  load(n,1);
});
root.addEventListener("input",event=>{
  if(event.target.id==="query")root.querySelector(".results").innerHTML=results(event.target.value);
});
root.addEventListener("click",event=>{
  const button=event.target.closest("button[data-action]");
  if(!button)return;
  event.preventDefault();
  const [op,arg]=button.dataset.action.split(":");
  if(op==="find"||op==="edit"){
    if(!["find","edit"].includes(state))lastScreen=state;
    return show(op);
  }
  if(op==="person"){selected=arg;return show("entry")}
  if(op==="close")return show(lastScreen);
  if(op==="join")return readPair(focusId,hub);
  if(op==="date"){date=Number(arg);return show("join")}
  if(op==="back")return show(featured&&selected===focusId&&partner===hub?"bend":"entry");
  if(op==="whole"||op==="bend")return show(op);
  if(op==="home")return goHome();
  if(op==="pair")return readPair(selected,arg);
  if(op==="latest"||op==="story"||op==="direct"){
    const list=root.querySelector(".scroll");
    list.scrollTop=op==="latest"?0:root.querySelector("#"+op).offsetTop-10;
  }
});
small.addEventListener("change",()=>{if(view||state==="cast")show(state)});
await load(position.get(sid),Number(params.get("frame")));
try { pigment() } catch { /* The flat drawing and typography stand alone. */ }
