import {Wiki,position} from "../../core/wiki.js";
import {esc,date,key,library} from "./file.js";
import {makePrinter,sample,canvas} from "./ink.js";

const $ = selector=>document.querySelector(selector);
const main = $("main"), modal = $("dialog"), head = $("header");
const phone = matchMedia("(max-width: 949px)");
const sid = "lotm";
const frame = new URLSearchParams(location.search).get("frame");
const number = n=>n.toLocaleString("en-US");
const factCount = n=>number(n)+(n===1?" fact":" facts");
const srcCount = n=>number(n)+(n===1?" source":" sources");
const icon = d=>`<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="${d}"/></svg>`;
const findIcon = icon("M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15l7 7");
const libraryIcon = icon("M3 3v18M8 3v18M13 3l6 18");
const down = icon("M6 9l6 6 6-6");
const eye = icon("M1 12Q12-4 23 12Q12 28 1 12ZM16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0");
const button = (cmd,label,extra="")=>`<button type="button" data-act="${esc(cmd)}" ${extra}>${label}</button>`;
const toggle = (cmd,label,on)=>button(cmd,label,`aria-pressed="${on}"`);
const linkHome = `<a href="../../index.html">${libraryIcon}Library</a>`;
let epoch=0, book, view, db, state, proof, printer, question, failed=false;
let queued = 0;
const fonts = Promise.all(['900 160px Fraunces','italic 600 44px Fraunces','440 19px Newsreader','750 17px Newsreader']
  .map(s=>document.fonts.load(s))).catch(()=>{ failed=true; });

function header() {
  head.innerHTML = linkHome + `<em>${esc(book.title)}</em>`+(view
    ? button("edit",`Finished <b>${number(view.pos)}</b> of ${number(book.last_chapter)}${down}`) + button("find",findIcon+"Find")
    : `<span>${number(book.last_chapter)} chapters</span>`);
  if (db?.missing) head.insertAdjacentHTML("beforeend",`<div class="gap">Not written yet · ${db.missing}</div>`);
}
function input(edit) {
  return `<form><div class="number"><input id="chapter" name="chapter" inputmode="numeric" type="number" min="${book.first_chapter}" max="${book.last_chapter}" required aria-label="Last chapter finished?" value="${edit?view.pos:""}"><span>of ${number(book.last_chapter)}</span></div>
    <button class="submit">Set chapter</button></form>`;
}
function first() {
  const typed=$(".ask input[name=chapter]")?.value;
  const stop=$(".start-rail input")?.value ?? "50";
  main.className="first";
  main.innerHTML=`<section class="intro"><div class="corners"><h1>Last<br>chapter<br><i>finished?</i></h1></div></section>
    <section class="ask"><div class="start-rail">
    <input type="range" aria-label="Reduce the question" value="${stop}"></div>
    <div class="mini-question"></div>${input(false)}</section>`;
  if (typed) $("#chapter").value=typed;
  const title=$(".intro h1"), bounds=title.getBoundingClientRect();
  const w=bounds.width,h=bounds.height;
  const art=canvas(w*2,h*2), ctx=art.getContext("2d");
  ctx.scale(2,2);
  ctx.fillStyle="#fff0f6";ctx.fillRect(0,0,w,h);
  const css=getComputedStyle(title);
  ctx.fillStyle="#45133e";
  ctx.letterSpacing=css.letterSpacing;
  ctx.textAlign="center";
  ["Last","chapter","finished?"].forEach((line,i)=>{
    ctx.font=(i===2?"italic 600 ":"750 ")+css.fontSize+" Fraunces";
    ctx.fillText(line,w/2,(i+.813)*parseFloat(css.lineHeight),w);
  });
  question=art;
  title.append(art);
  title.classList.add("printed");
  reduceQuestion();
}
function reduceQuestion() {
  const width=(phone.matches?110:164)*(1.25-$(".start-rail input").valueAsNumber*.006);
  $(".mini-question").replaceChildren(sample(question,width,width*question.height/question.width));
  $(".mini-question").style.width=width+"px";
  rays($(".intro .corners"),$(".mini-question"));
}

async function open(n,pose,save=false) {
  const token=++epoch;
  // Invalidate the print, the search index and every reading choice before saving.
  modal.close();
  modal.replaceChildren();
  cancelAnimationFrame(queued);
  main.replaceChildren();
  head.replaceChildren();
  proof=state=view=db=book=printer=question=touch=null;
  delete document.documentElement.dataset.cwReady;
  if (save) position.set(sid,n);
  const wiki = new Wiki("../../data");
  const manifest = await wiki.open(sid);
  if (token!==epoch) return;
  book=manifest;
  if (n!=null && n>=book.first_chapter && n<=book.last_chapter) {
    const current = await wiki.at(n);
    if (token!==epoch) return;
    view=current;
    db=library(view,book);
    select(db.items[0]);
    if (pose==="2") act("recent");
    if (pose==="3" || pose==="4") {
      act("far");
      if (pose==="4" && state.leader) {
        act("sources");
        act("read");
        act("story");
      }
    }
  }
  header();
  if (view) layout();
  await fonts;
  if (token!==epoch) return;
  await document.fonts.ready;
  if (token!==epoch) return;
  if (!view) first();
  else solve();
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if (token===epoch) document.documentElement.dataset.cwReady="1";
  }));
}

function select(file) {
  state={file,recent:false,plain:false,slide:50,reading:null,story:false,sources:false,index:0};
  if (file) chooseScope(false);
}
function chooseScope(recent) {
  const start=Math.max(book.first_chapter,view.pos-3);
  const result=db.tally(state.file,recent?start:book.first_chapter);
  Object.assign(state,{recent,start,...result,leader:result.tied[0],index:0,sources:false,reading:null,story:false});
}
function sources() {return state.links.get(state.leader.id);}
function act(cmd) {
  const s=state;
  switch(cmd) {
    case "whole": case "recent": chooseScope(cmd==="recent");break;
    case "near": s.slide=50;break;
    case "far": s.slide=100;break;
    case "switch": s.slide=far()?50:100;break;
    case "plain": s.plain=!s.plain;break;
    case "sources": s.sources=true;s.index=0;break;
    case "read": s.reading=s.leader;s.story=false;break;
    case "latest": s.story=false;break;
    case "story": s.reading ||= s.file;s.story=true;break;
    case "back":
      if (s.reading) {s.reading=null;s.story=false;}
      else s.sources=false;
      break;
    case "print": select(s.reading);break;
    default: {
      const [action,value]=cmd.split(":");
      if (action==="pick") {select(view.entities.get(value));state.reading=state.file;}
      if (action==="tie") s.leader=view.entities.get(value);
      if (action==="source") {s.index=Number(value);s.sources=true;}
    }
  }
}
const far=()=>state.slide>=78;

function article(f,mark,caption="") {
  const label=f.to ? `Chapters ${f.from}–${f.to}` : `${date(f)}${db.correction(f)}`;
  return `<article><strong>${caption}${label}</strong><p>${db.prose(f,mark)}</p></article>`;
}
function latest(e) {
  const {facts,own}=db.latest(e);
  return (own?"":"<b>Incoming mentions</b>")+(facts.length?facts.map(f=>article(f)).join(""):"<p>No facts filed yet.</p>");
}
function story(e) {
  const parts=db.story(e);
  return parts.length?parts.map(f=>article(f)).join(""):latest(e);
}
function shortPrint() {
  const {facts,own}=db.latest(state.file);
  if (!facts.length) return "<p>No facts filed yet.</p>";
  return (own?"":"<b>Incoming mentions</b>")+`<div class="corners"><div class="copy">${facts.map(f=>
    `<p><b></b><span class="stamp">${date(f)}${db.correction(f)}</span> <span>${db.prose(f)}</span></p>`).join("")}</div></div>`;
}
function buttons() {
  return `<nav class="scope"><span>Count links in</span>
    ${toggle("whole","Whole file through "+view.pos,!state.recent)}
    ${state.start>book.first_chapter?toggle("recent",state.start+"–"+view.pos,state.recent):""}</nav>`;
}
function ties() {
  const s=state;
  if (s.tied.length<2) return "";
  return `<div class="ties">Tied for most${s.tied.map(e=>toggle("tie:"+e.id,esc(e.name),e===s.leader)).join("")}</div>`;
}
function lever() {
  return `<div class="lever">
    ${button("switch","Two distances · switch prints",'class="switch"')}
    <div class="track"><div class="marks"></div>
    <input type="range" aria-label="Reduction" min="0" max="100" value="${state.slide}">
    <div class="grip"><i></i>Most linked <b>${number(sources().length)} of ${factCount(state.total)}</b></div></div>
    </div>`;
}
function reduction() {
  const e=state.leader;
  return button("read","<span>"+esc(e.name)+"</span>",`class="small" aria-label="Read ${esc(e.name)}" title="Read ${esc(e.name)}"`);
}
function evidenceTabs() {
  const rows=sources();
  return `<nav class="evidence">${rows.length<=3?rows.map((f,i)=>button("source:"+i,date(f))).join(""):button("sources","Read "+srcCount(rows.length))}</nav>`;
}
function recentSources() {
  const rows=sources();
  return `<div class="passages">${rows.map((f,i)=>`<div>${button("source:"+i,date(f)+db.correction(f))}<p>${db.prose(f,state.leader.id)}</p></div>`).join("")}</div>`;
}
function scene() {
  const s=state;
  const recent=s.recent && s.leader;
  const label=s.plain?"Show print":"Plain text";
  return `<section class="near">
    <div class="subject"><h1>${esc(s.file.name)}</h1>${!failed && s.leader?button("plain",eye+label):""}</div>
    <div class="now"><em>Latest</em>${button("story","Story so far")}</div>
    ${shortPrint()}${buttons()}</section>
    <section class="far">
    ${s.leader?`<div class="instruction"><span>Shrink the lines to read the most linked name.</span><b>Most linked name</b></div>
    <div class="optics"><div class="lens"></div>${reduction()}${lever()}</div>
    ${ties()}
    <div class="actions">${button("read","Read name")}${evidenceTabs()}</div>
    ${recent?recentSources():""}`:`<div class="empty">No links to another entry in ${factCount(s.total)}.</div>`}
    </section>`;
}

function endpoints() {
  const s=state, rows=sources(), end=rows.length-1;
  const chosen=rows[s.index];
  return `<div class="ends"><h2>${esc(s.file.name)}</h2>
    ${button("list",srcCount(rows.length)+down)}</div>
    <div class="dates">${toggle("source:0","First "+date(rows[0]),s.index===0)}
    ${s.index>0 && s.index<end?`<b>${date(chosen)}</b>`:""}
    ${end?toggle("source:"+end,"Last "+date(rows[end]),s.index===end):""}</div>
    <div class="held">${article(chosen,s.leader.id)}
    ${end?article(rows[s.index===end?0:end],s.leader.id):""}</div>`;
}
function reading() {
  const s=state, e=s.reading;
  const withSources=s.sources;
  const title=e||s.leader;
  const stamps=db.latest(title).facts.map(f=>date(f)).join(" and ");
  return `${withSources?`<section class="evident">
    <div class="compact">${reduction()}${lever()}</div>${endpoints()}</section>`:""}
    <section class="reader">
    <div class="readHead"><h1>${esc(title.name)}</h1>
      ${!e?button("read","Read "+esc(title.name)):button("print","Print this file")}</div>
    ${!e?`<div class="all">${listRows()}</div>`:`
    <div class="panes ${s.story?"story":"latest"}">
    <div class="last"><h2>Latest</h2>${latest(e)}</div>
    <div class="recap"><h2>Story so far <small>through ${view.pos}</small></h2>
      <div class="pinned">Latest &nbsp; ${stamps}</div>${story(e)}</div>
    </div>`}
    </section>
    <nav class="bottom">${button("back",e&&withSources?"Sources":"Back to print")}
      ${e?toggle("latest","Latest",!s.story)+toggle("story","Story so far",s.story):button("read","Read "+esc(title.name))}</nav>`;
}
function listRows() {
  return sources().map((f,i)=>button("source:"+i,`<strong>${date(f)}${db.correction(f)}</strong> ${db.prose(f,state.leader.id)}`)).join("");
}

function layout() {
  proof=null;
  const s=state;
  const readingNow=s.reading||s.sources;
  main.className=[readingNow?"reading":"scene",s.sources?"showSources":"",far()?"distant":"",
    s.recent?"recent":"",failed||s.plain||!s.leader?"plain":""].join(" ");
  if (!s.file) {main.innerHTML="";return;}
  main.innerHTML=readingNow?reading():scene();
  if (s.sources && !phone.matches) {
    const spare=document.createElement("div");
    spare.className="spare";
    spare.innerHTML=shortPrint();
    main.append(spare);
  }
  if (s.sources && phone.matches) main.style.setProperty("--held",$(".evident").offsetHeight+"px");
  document.documentElement.scrollTop=0;
}

function noInk() {
  failed=true;
  proof=null;
  printer=null;
  main.classList.add("plain");
  $('[data-act="plain"]')?.remove();
  main.querySelectorAll(".ink,.beam,.point,.small canvas,.lens canvas").forEach(c=>c.remove());
}
function solve() {
  if (!state?.leader || !$(".copy") || state.plain || failed) return;
  try {
    printer ||= makePrinter(noInk);
    const box=$(".copy");
    proof=printer(box,state.leader.name,far());
    if (!proof) {noInk();return;}
    proof.ink.className="ink";
    proof.ink.setAttribute("aria-hidden","true");
    box.parentNode.append(proof.ink);
    main.classList.add("solved");
    scale();
  } catch (error) {
    console.warn("Plain reading",error);
    noInk();
  }
}

function scale() {
  const small=$(".small"), box=$(".copy");
  if (!small || !proof) return;
  const {ink,point}=proof;
  const {width:w,height:h}=box.getBoundingClientRect();
  const area=$(".optics")||$(".compact");
  const rect=area.getBoundingClientRect();
  const compact=state.sources || state.recent&&!phone.matches;
  const baseWidth=rect.width*(compact?.37:phone.matches?.448:.482);
  const maxWidth=rect.width*(compact?.39:phone.matches?.48:.57);
  const factor=state.slide<50 ? 1+(50-state.slide)*.002 : 1-(state.slide-50)*.0064;
  const ratio=Math.min(maxWidth/w,baseWidth*factor/w,rect.height*(compact?.88:phone.matches?.86:.61)/h);
  const width=Math.round(w*ratio),height=Math.round(h*ratio);
  main.style.setProperty("--stop",state.slide+"%");
  small.style.width=width+"px";
  small.style.height=height+"px";
  small.querySelector("canvas")?.remove();
  small.append(sample(ink,width,height,true));
  if (state.sources) return;
  $(".point")?.remove();
  if (!state.recent && (!phone.matches || far())) {
    const dot=document.createElement("i");
    dot.className="point";
    dot.style.left=100*point.x+"%";
    dot.style.top=100*point.y+"%";
    (far()?small:box.parentNode).append(dot);
    if (!phone.matches || far()) {
      const lens=$(".lens");
      const size=lens.offsetWidth;
      const crop=canvas(size*2,size*2);
      const g=crop.getContext("2d");
      const side=size*2/(phone.matches?2.7:far()?6.5:3.6);
      g.fillStyle="#fff0f6";
      g.fillRect(0,0,crop.width,crop.height);
      g.drawImage(ink,point.x*ink.width-side/2,point.y*ink.height-side/2,side,side,0,0,crop.width,crop.height);
      lens.replaceChildren(crop);
    }
  }
  if (!state.recent || phone.matches) rays(box.parentNode,small);
}

// A tap reads the name. A hold or a drag keeps the spot under the lens.
// Only the sampled print is touched. The chapter and scope do not change.
let touch;
function pressPoint(x,y) {
  proof.point={x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))};
  scale();
}
main.addEventListener("pointerdown",event=>{
  const target=event.target.closest(".optics>.small");
  if (!target || !proof || !far() || state.recent) return;
  // A drag can end without a click if the sampled canvas was replaced.
  delete target.dataset.held;
  touch={target,start:event.timeStamp,x:event.clientX,y:event.clientY};
  target.setPointerCapture(event.pointerId);
});
function inspect(event) {
  if (!touch || !touch.target.isConnected || !proof) return;
  const t=touch;
  if (event.timeStamp-t.start>320 || Math.hypot(event.clientX-t.x,event.clientY-t.y)>5) {
    const rect=t.target.getBoundingClientRect();
    pressPoint((event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height);
    t.target.dataset.held="1";
  }
}
main.addEventListener("pointermove",inspect);
main.addEventListener("pointerup",event=>{inspect(event);touch=null;});
main.addEventListener("pointercancel",()=>{touch=null;});
main.addEventListener("keydown",event=>{
  if (!proof || !event.target.matches(".optics>.small") || !far() || state.recent) return;
  const move={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if (!move) return;
  event.preventDefault();
  pressPoint(proof.point.x+move[0]*.025,proof.point.y+move[1]*.025);
});
function rays(origin,end) {
  $(".beam")?.remove();
  const bounds=main.getBoundingClientRect();
  const rect=el=>{
    const r=el.getBoundingClientRect();
    return {x:r.left-bounds.left,y:r.top-bounds.top,w:r.width,h:r.height};
  };
  const mobile=phone.matches, a=rect(origin), b=rect(end);
  const x=mobile ? a.x : a.x+a.w;
  const y=mobile ? a.y+a.h : a.y;
  let lines="";
  const line=(x1,y1,x2,y2,alpha,color)=>`<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${color}" opacity="${alpha}"/>`;
  for(let j=0;j<=44;j++) {
    const t=j/44;
    const alpha=j%11===0?.78:.27;
    lines+=mobile?line(x+a.w*t,y,b.x+b.w*t,b.y,alpha,"#ff6ead"):line(x,y+a.h*t,b.x,b.y+b.h*t,alpha,"#ff6ead");
  }
  const dot=$(".point"), lens=$(".lens");
  if (dot && lens && lens.offsetWidth) {
    const p=rect(dot),l=rect(lens);
    lines+=line(p.x+p.w/2,p.y+p.h/2,l.x+l.w/2,l.y+l.h/2,1,far()?"#e9ff7b":"#ff3986");
    if (!far()) lines+=line(l.x+l.w/2,l.y+l.h/2,b.x+b.w*proof.point.x,b.y+b.h*proof.point.y,1,"#ff3986");
  }
  main.insertAdjacentHTML("beforeend",`<svg class="beam" width="100%" height="100%" aria-hidden="true">${lines}</svg>`);
}

function dialog(title,body) {
  modal.innerHTML=`<div class="dialogTop"><h2 id="dialog-title">${title}</h2>${button("close","Close")}</div>${body}`;
  modal.showModal();
  modal.scrollTop=0;
  modal.querySelector("input")?.focus();
}
function search(value) {
  const q=key(value);
  $(".results").innerHTML=db.items.filter(e=>[e.name,...e.aliases.map(a=>a.name)].some(n=>key(n).includes(q)))
    .map(e=>button("pick:"+e.id,esc(e.name)+(e.aliases.length?`<small>${esc(e.aliases.map(a=>a.name).join(", "))}</small>`:""))).join("")||"No matches";
}

document.addEventListener("click",event=>{
  const held=event.target.closest("[data-held]");
  if (held) {delete held.dataset.held;if (event.detail>0) return;}
  const cmd=event.target.closest("[data-act]")?.dataset.act;
  if (!cmd) return;
  if (cmd==="close") return modal.close();
  if (cmd==="edit") return dialog("Last chapter finished?",input(true));
  if (cmd==="list") return dialog(srcCount(sources().length),`<div class="all">${listRows()}</div>`);
  if (cmd==="find") {
    dialog("Find",'<input type="search" placeholder="Name or alias" aria-label="Name or alias"><div class="results"></div>');
    search("");
    return;
  }
  if (modal.open) modal.close();
  act(cmd);
  layout();
  solve();
});
document.addEventListener("submit",event=>{
  event.preventDefault();
  const n=event.target.elements.chapter.valueAsNumber;
  if (Number.isInteger(n)&&n>=book.first_chapter&&n<=book.last_chapter) open(n,null,true);
});
document.addEventListener("input",event=>{
  if (event.target.type==="search") search(event.target.value);
  if (event.target.type!=="range") return;
  if (!view) return reduceQuestion();
  const wasFar=far();
  state.slide=event.target.valueAsNumber;
  if (wasFar!==far()) {
    main.classList.toggle("distant",far());
    $(".ink")?.remove();
    proof=null;
    solve();
  } else scale();
});
let viewportWidth=innerWidth;
window.addEventListener("resize",()=>{
  const widthChanged=innerWidth!==viewportWidth;
  viewportWidth=innerWidth;
  if (!widthChanged && (modal.open || document.activeElement?.type==="number")) return;
  cancelAnimationFrame(queued);
  queued=requestAnimationFrame(()=>{
    if (!book) return;
    if (!view) first();
    else {layout();solve();}
  });
});
document.addEventListener("keydown",event=>{
  if (!view || modal.open) return;
  if (event.key==="/") {event.preventDefault();$('[data-act="find"]')?.click();}
  if (event.key==="Escape") $('[data-act="back"]')?.click();
});
open(frame==="first"?null:position.get(sid),frame);
