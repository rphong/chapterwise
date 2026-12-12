import {Wiki, position} from "../../core/wiki.js";
import {rangeText, synopsisFor, refIds} from "../../core/gate.js";
import {catalogue, esc, Ink, Pour, plural} from "./pour.js";
import {Sheet, layout} from "./sheet.js";

const $=selector=>document.querySelector(selector);
const root=$("main"), picker=$("#picker");
const query=new URLSearchParams(location.search);
const sid=query.get("series")==="mini"?"mini":"lotm";
const fmt=n=>n.toLocaleString("en-US");
const btn=(key,text,cls="")=>`<button class="${cls}" data-do="${key}">${text}</button>`;
const read=(id,text,cls="")=>`<button class="${cls}" data-read="${esc(id)}">${text}</button>`;
const icon=path=>`<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const sound=icon("M3 10v4h4l5 4V6l-5 4H3 M16 9q3 3 0 6 M19 6q6 6 0 12");
const undo=icon("M10 5 4 11l6 6 M5 11h9q6 0 6 5v2");
const find=icon("M16 16l5 5 M18 10a8 8 0 1 0-16 0 8 8 0 0 0 16 0");
const tick=icon("M7 10l5 5 5-5");
const number=(r,cls="")=>`<b class="num ${cls}">${r.number}</b>`;
let wiki, book, view, cat, p, ink, sheet, pane, drag, mouths, generation=0, heldFrame=false;
let rim, topRow, under, proof, grips, drawing, selection, manual=false;
const name=id=>esc(cat.name(id));
const short=id=>esc(cat.name(id).split(" ")[0]);
const limits=()=> p.from===p.to ? p.to : p.from+"–"+p.to;
function gap(v) {
  const missing=[];
  for(let n=book.first_chapter;n<=v.pos;n++)if(!v.byChapter.has(n))missing.push(n);
  return missing.length ? rangeText(missing)+" not written yet" : "";
}
function header() {
  return `<header><a class="library" href="../../index.html">${icon("M10 6l-6 6 6 6 M4 12h16")}Library</a>
    <h1>${esc(book.title)}</h1>
    ${view?`<div class="bookmark">${btn("edit",`Finished ${fmt(view.pos)} of ${fmt(book.last_chapter)} ${tick}`)}
      <span>${gap(view)}</span></div>${btn("find",find+"Find","find")}`:""}</header>`;
}
function form(){
  return `<form id="chapter"><label for="last">Last chapter finished?</label>
    <div><input required type="number" inputmode="numeric" id="last" min="${book.first_chapter}" max="${book.last_chapter}" value="${view?.pos??""}">
    <span>of ${fmt(book.last_chapter)}</span></div><button>Set chapter</button></form>`;
}
function clear(){
  ink?.stop();
  picker.close();
  picker.replaceChildren();
  root.replaceChildren();
  sheet?.dispose();
  ink=sheet=cat=p=view=wiki=pane=drag=mouths=selection=null;
  rim=topRow=under=proof=grips=drawing=null;
  heldFrame=false;
  delete document.documentElement.dataset.cwReady;
}
async function boot(stop, frame) {
  const run=++generation;
  clear();
  const loader=new Wiki("../../data");
  const manifest=await loader.open(sid);
  if(run!==generation)return;
  book=manifest;
  wiki=loader;
  document.title=book.title+" | One Pour";
  if(!Number.isInteger(stop)||stop<book.first_chapter||stop>book.last_chapter) {
    root.className="new";
    root.innerHTML=header()+`<section class="scene welcome"><canvas></canvas><div class="glass">${form()}</div></section>`;
    drawing=$(".scene");
    sheet=new Sheet($("canvas"));
    redraw(true);
  } else {
    const current=await loader.at(stop);
    if(run!==generation)return;
    view=current;
    cat=catalogue(view);
    const last=view.chapters.findLast(c=>c.facts.length);
    root.className="book";
    root.innerHTML=header()+`<section class="work">
      <div id="top"></div>
      <div class="scene"><canvas aria-hidden="true"></canvas><div id="rim"></div></div>
      <div id="under"></div></section>
      <section id="proof"></section><nav></nav>`;
    drawing=$(".scene");rim=$("#rim");topRow=$("#top");under=$("#under");proof=$("#proof");grips=$("nav");
    if (last) {
      choose(last.chapter,last.chapter,frame);
      const hash=location.hash.match(/^#\/e\/([\w-]+)/);
      if(hash && view.entities.has(hash[1]))openName(hash[1]);
      sheet=new Sheet($("canvas"));
      const recover=ev=>{if(p&&ev.target.isConnected)redraw(true);};
      $("canvas").addEventListener("webglcontextlost",recover);
      $("canvas").addEventListener("webglcontextrestored",recover);
      redraw(true);
    } else {
      $(".work").innerHTML="<h2>No written facts through this chapter.</h2>";
    }
  }
  await document.fonts.ready;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(run===generation)document.documentElement.dataset.cwReady="1";
  }));
}

function choose(from,to,frame) {
  ink?.stop();
  p=new Pour(view,from,to);
  const stretch=p.stretch;
  pane=null;drag=null;manual=false;
  heldFrame=!!frame;
  // The first linked character of the lead's newest recap is the other reader.
  if(frame==="4" && stretch) {
    p=new Pour(view,stretch.from,to);
    const guest=refIds(stretch.text).find(id=>id!==p.lead && p.index.has(id) && view.entities.get(id)?.type==="character");
    if(guest) {
      for(const id of [guest,p.lead]) {p.pull(id,1);p.release();}
      pane={type:"pair",id:guest};
    }
  }
  if((frame==="2"||frame==="3") && p.focus.ports.length>=3){
    const id=p.focus.ports.find(id=>id!==p.lead&&id!==p.focus.f.about);
    if(id) {
      p.pull(id,.5);
      p.pull(id,1);
      if(frame==="3"){
        p.release();
        p.pull(p.lead,.5);
        p.pull(p.lead,1);
        p.release();
      }
    }
  }
  ink=new Ink(p.rows,cat.words);
  selection=p.focus;
  render(true);
}
function vessels() {
  const filed=[...new Set(p.stack.map(s=>s.id))];
  const f=p.focus;
  let ids;
  if(manual)ids=[...new Set([p.selected,...f.ports,...p.order])].slice(0,3);
  else if(filed.length>=2 && filed.every(id=>!p.offer(id).length))ids=filed.slice(-3);
  else {
    const list=[p.lead,f.f.about,...f.ports,...filed,...p.order];
    ids=[...new Set(list)].slice(0,3);
  }
  if(!ids.includes(p.selected) && p.offer(p.selected).length) ids[ids.length-1]=p.selected;
  if(ids.length===1)return [{id:ids[0],width:.78,x:.5}];
  if(ids.length===2) {
    const first=p.stack.filter(s=>s.id===ids[0]).flatMap(s=>s.rows).length;
    const both=p.stack.flatMap(s=>s.rows).length;
    const split=both?Math.max(.32,Math.min(.68,first/both)):.5;
    return [{id:ids[0],x:split/2,width:split-.045},{id:ids[1],x:.5+split/2,width:.955-split}];
  }
  return ids.map((id,i)=>({id,x:[.182,.517,.835][i],width:[.336,.278,.299][i]}));
}
function render(instant=false) {
  const pair=pane?.type==="pair";
  root.classList.toggle("pair",pair);
  root.classList.toggle("reading",!!pane && !pair);
  root.classList.toggle("still",heldFrame);
  root.classList.toggle("drained",p.stack.length>=2);
  const active=!!ink.ctx;
  topRow.innerHTML=btn("scope",`<strong>${p.from===p.to?"Chapter":"Chapters"} ${limits()}</strong>${tick}`,"scope")+
    `<span class="facts">${plural(p.rows.length)}</span>`+
    btn("audio",sound+(active?"On":"Off"),active?"loud":"")+
    btn("undo",undo+"Undo","undo");
  $("button.undo").disabled=!p.stack.length&&!p.aim;
  mouths=vessels();
  bottom();
  evidence();
  redraw(instant);
}
function bottom(){
  const person=pane?.id;
  grips.innerHTML=pane ?
    btn("back","Back to pour")+(person ?
      read(person,"Latest",pane.type==="latest"?"on":"")+btn("story","Story",pane.type==="story"?"on":"") :
      read(p.lead,"Read "+short(p.lead))) :
    read(p.lead,"Read "+short(p.lead),"on")+btn("remaining","Read remaining")+btn("outlets","Outlets");
}
function prompt(L) {
  const {focus,fan}=L;
  const target=p.aim;
  if (target) return [p.preview.length?"Let go to file.":"Pull down",
    `${p.linked?"Including links":"About only"} · ${p.left.length} left`];
  if(pane?.type==="pair")return [plural(p.free.length)+" left","Reverse the order to compare."];
  if(p.free.length===1 && p.stack.length)return [plural(p.free.length)+" left","Read what stayed behind."];
  if(p.stack.length)return [plural(p.free.length)+" left", p.free.length&&L.few?"Tap a number to read.":"Filed here"];
  return ["Pour each fact once.",fan?"Drag the drop to a name.":"Pull down to a name."];
}
function excerpt(r) {
  const a=cat.words(r.f,false);
  // Take a short clause containing a marked name from this line.
  const parts=a.split(/[,.;]/).map(x=>x.trim()).filter(x=>x.length);
  const labels=r.ports.filter(k=>k!==r.f.about).map(k=>cat.name(k,r.f.chapter));
  const clause=parts.find(x=>x.length<=26 && labels.some(y=>x.includes(y)));
  return esc(clause ?? a.split(" ").slice(0,3).join(" ")+"…");
}
function glass(m) {
  const id=m.id, has=p.stack.filter(s=>s.id===id).flatMap(s=>s.rows);
  const chosen=p.aim===id && p.depth>=.29, count=p.offer(id).length, after=p.offer(id,false,p.held).length;
  const hit=p.focus.ports.includes(id) && p.unclaimed.has(p.focus.id);
  const lost=hit && p.held.has(p.focus.id) && !chosen;
  const badge=hit?number(p.focus,lost?"lost":"hot"):"";
  const filed=has.length>0 && !count;
  const value=chosen ? p.preview.length : filed?has.length : after===count?count:`${count} → ${after}`;
  const status=chosen?"on release":filed?"Filed here":"";
  const label=`<span class="vname">${name(id)}</span><strong>${value}</strong><span class="status">${status}</span>`;
  const range=rangeText(has.map(r=>r.number));
  const stamp=filed && p.from===p.to && range.length<=5 ?
    `<span class="stamp">${range}</span>`:"";
  return `<div class="cup${chosen?" aim":""}${filed?" filled":""}" style="left:${m.x*100}%;width:${m.width*100}%">
    <div class="glass"><i></i></div>${badge}${stamp}
    ${filed?read(id,name(id),"fileName")+btn("file-"+id,`<strong>${value}</strong><span class="status">${status}</span>`,"contents"):read(id,label,"contents")}</div>`;
}
function redraw(instant=false) {
  if(!drawing)return;
  const w=drawing.clientWidth, h=drawing.clientHeight;
  if(!w||!h)return;
  const L=layout(p,w,h,mouths);
  if(!p){sheet?.show(null,L,true);return;}
  const [title,hint]=prompt(L);
  const focus=p.focus;
  const forming=L.fan && p.held.has(focus.id);
  const labels=L.few ? p.free.map(r=>{
    const a=L.slots.get(r.id);
    const x=a.hero?L.cx:a.x, y=a.hero?L.cy:a.y;
    if(p.held.has(r.id)&&!a.hero)return "";
    return `<span style="left:${100*x/w}%;top:${100*y/h}%" class="mark ${a.hero?"hero":""}" data-number="${r.number}">${r.number}</span>`;
  }).join(""):"";
  const shared=p.stack.length===2 ? p.rows.filter(r=>p.stack.every(s=>r.ports.includes(s.id) && (s.linked||r.f.about===s.id))) : [];
  const highlight=p.free.length===1 && !L.fan ? p.free[0] : L.fan?focus:null;
  const clause=highlight===focus?excerpt(focus):highlight?esc(cat.words(highlight.f,false).split(" ").slice(0,4).join(" "))+"…":"";
  const callout=highlight?`<span class="quote ${forming?"forming":""} ${highlight!==focus?"last":""}" style="left:50%">${clause}</span>`:
    shared.length?`<span class="change">${plural(shared.length,"shared fact")} went to ${short(p.stack[0].id)} first.</span>`:"";
  const sparse=p.free.length<=1 && p.stack.length>0;
  drawing.classList.toggle("fragment",p.free.length>1 && p.free.length<p.rows.length && L.few);
  drawing.classList.toggle("partial",p.stack.length>0 && p.stack.length<2);
  drawing.classList.toggle("sweeping",p.held.size>=2);
  rim.innerHTML=`<div class="legend ${sparse?"empty":""}"><h2>${title}</h2>
    <div>${hint}</div></div>
    ${labels}${callout}${mouths.map(glass).join("")}
    <div class="touch" aria-hidden="true"></div>`;
  if(drawing.classList.contains("flat")){
    const list=document.createElement("div");
    list.className="lines";
    list.innerHTML=p.left.map(row=>btn("line-"+row.number,number(row)+
      "<span>"+esc(cat.words(row.f,false))+"</span>")).join("");
    rim.append(list);
  }
  for(const choice of proof.querySelectorAll("[data-choose]")) {
    const id=choice.dataset.choose;
    for(const badge of choice.querySelectorAll(".num")){
      const r=p.rows[Number(badge.textContent)-1];
      const lost=p.held.has(r.id)&&p.aim!==id;
      badge.classList.toggle("lost",lost);
      badge.classList.toggle("hot",!lost&&r===focus);
    }
  }
  drawing.classList.toggle("spare",sparse);
  $("button.undo").disabled=!p.stack.length&&!p.aim;
  const id=p.aim??p.selected;
  const counts=p.stack.map(s=>s.rows.length);
  const equation=[...counts,p.free.length+" left"].join(" + ")+" = "+p.rows.length;
  const act=p.stack.length>=2&&!p.aim&&!manual?
    `<div class="action outcome"><strong>${equation}</strong>${btn("reverse","Reverse order")}</div>` :
    `<div class="action">${btn("outlets","To "+short(id)+tick,"pick")}${btn("own","About only <b>"+p.offer(id,true).length+"</b>",p.aim&&!p.linked?"picked":"")}${btn("all","Include links <b>"+p.offer(id).length+"</b>",p.linked?"picked":"")}</div>`;
  under.innerHTML=`<div class="etch">Example pours · lettering on glass</div>${act}`;
  if(under.querySelector("[data-do=own]")){
    under.querySelector("[data-do=own]").disabled=!p.offer(id,true).length;
    under.querySelector("[data-do=all]").disabled=!p.offer(id).length;
  }
  ink.update(new Set(p.left.map(r=>r.id)));
  sheet?.show(p,L,instant);
}

function correction(f){
  const next=f.correctedBy;
  const old=f.corrects && view.facts.get(f.corrects);
  return (old?`<p class="correction">Corrects chapter ${old.chapter}</p>`:"")+
    (next?`<p class="correction">Corrected in chapter ${next.chapter}. ${cat.words(next)}</p>`:"");
}
function textOf(f,mention=false){
  return `<article data-fact="${esc(f.id)}"><div class="date">Chapter ${f.chapter}${mention?" · Mention under "+esc(cat.name(f.about,f.chapter)):""}</div>
    <p>${cat.words(f)}</p>${correction(f)}</article>`;
}
function latest(e) {
  const own=e.facts.length>0;
  const facts=(own?e.facts:e.mentions).slice().sort((a,b)=>b.chapter-a.chapter||b.order-a.order);
  return facts.slice(0,2).map(f=>textOf(f,!own)).join("") || "<p>No facts filed here.</p>";
}
function story(e) {
  const {pieces,uncovered}=synopsisFor(e);
  const list=[...pieces,...uncovered].sort((a,b)=>(a.from??a.chapter)-(b.from??b.chapter));
  if(!list.length)return latest(e);
  const latestDate=list.at(-1).from??list.at(-1).chapter;
  return list.map(f=>`<div ${(f.from??f.chapter)===latestDate?'class="newest"':""}>`+
    (f.from===undefined?textOf(f):`<article><div class="date">Chapters ${f.from}–${f.to}</div><p>${cat.words(f)}</p></article>`)+"</div>").join("");
}
function citation(r) {
  const basis=synopsisFor(view.entities.get(p.lead)).pieces.some(q=>q.basis.includes(r.id));
  return basis ? btn("cite","Also cited in "+short(p.lead)+"’s Story","citation") : "";
}
function record(r, full=true) {
  const f=r.f;
  const alive=p.unclaimed.has(r.id) && !p.held.has(r.id);
  return `<article data-fact="${esc(r.id)}" class="record ${alive?"live":""}">
    <div class="topic">${number(r)}${read(f.about,esc(cat.name(f.about,f.chapter)))}<span>Ch. ${f.chapter}</span></div>
    <p>${cat.words(f)}</p>${correction(f)}${full?citation(r):""}</article>`;
}
function indexList() {
  return p.order.map(id=>{
    const offer=p.offer(id);
    const numbers=offer.map(r=>number(r,(p.held.has(r.id)&&p.aim!==id)?"lost":r===p.focus?"hot":"")).join("");
    return `<div class="choice">
      ${read(id,name(id))}
      <button data-choose="${esc(id)}" aria-label="Pour to ${name(id)}" ${offer.length?"":"disabled"}>
        ${p.rows.length<=18?numbers:offer.length}${!offer.length && p.rows.length<=18?"—":""}</button></div>`;
  }).join("");
}
function evidence() {
  if(!p)return;
  const first=p.rows[0], r=selection;
  let html;
  if(pane?.id) {
    const e=view.entities.get(pane.id);
    const pair=pane.type==="pair", historical=pane.type==="story";
    html=`<h2>${esc(e.name)}</h2>
      ${!historical?`<h3>Latest</h3>${latest(e)}`:""}
      ${historical||pair?`<h3>Story so far</h3>${story(e)}`:""}`;
  }else if(pane?.rows) {
    html=`<h2>${pane.title}</h2>`+(pane.rows.map(row=>record(row)).join("")||"<p>Every fact has been filed.</p>");
  }else{
    const pinned=p.free.includes(first)&&first!==r;
    const filed=p.stack.length>0;
    const showLast=p.free.length===1 && filed;
    const pin=pinned && !showLast ?
      `<button class="pin" data-do="pin">${number(first)}<span>${esc(cat.words(first.f,false))}</span></button>`:"";
    const main=showLast?record(p.free[0]):filed && !p.free.includes(r) ?
      p.free.filter(row=>!pinned||row!==first).map(row=>record(row)).join("") :
      record(r,false);
    const choices=p.free.reduce((sum,row)=>sum+row.ports.length,0);
    const index=`<section class="directory"><h3>${plural(choices,"filing choice")}</h3>${indexList()}</section>`;
    const groups=[...new Set(p.stack.map(s=>s.id))].map(id=>btn("file-"+id,"Filed here · "+name(id)+" ("+p.stack.filter(s=>s.id===id).flatMap(s=>s.rows).length+")","receipt")).join("");
    html=pin+main+groups+index;
  }
  proof.innerHTML=`<div class="scroll">${html}</div>`;
  const scroll=proof.firstElementChild;
  if(pane?.type==="story") {
    const latest=scroll.querySelector(".newest");
    if(latest){
      const at=latest.offsetTop-18;
      const pad=Math.max(0,scroll.clientHeight-(scroll.scrollHeight-at));
      scroll.style.paddingBottom=(pad+parseFloat(getComputedStyle(scroll).paddingBottom))+"px";
      scroll.scrollTop=at;
    }
  }
}
function openName(id,type="latest") {
  if(!view.entities.has(id))return;
  pane={type,id};
  render(true);
}
function openRows(title,rows) {
  pane={title,rows,type:"rows"};
  render(true);
}
function dialog(html){
  picker.innerHTML=`<div class="bar">${btn("close","Close")}</div>${html}`;
  picker.showModal();
}
function search() {
  dialog(`<h2>Find a name</h2><input type="search" id="term" placeholder="Name or alias" autocomplete="off"><div id="matches"></div>`);
  const term=$("#term");
  const clean=s=>s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  term.oninput=()=>{
    const q=clean(term.value);
    const matches=cat.sorted.filter(e=>[e,...e.aliases].some(a=>clean(a.name).includes(q)));
    $("#matches").innerHTML=matches.map(e=>{
      const extra=q && e.aliases.find(a=>clean(a.name).includes(q));
      return read(e.id,esc(e.name)+(extra?"<em>"+esc(extra.name)+"</em>":""));
    }).join("")||"<p>No match through your chapter.</p>";
  };
  term.oninput();term.focus();
}
function scopes() {
  const stretch=p.stretch;
  dialog(`<h2>Pour from</h2><p>Changing the reading list clears these pours. Your bookmark stays put.</p>
    ${stretch?btn("span","Chapters "+stretch.from+"–"+stretch.to,"receipt"):""}
    <div class="ranges">${view.chapters.filter(c=>c.facts.length).reverse().map(c=>
      btn("range-"+c.chapter,c.chapter+" &nbsp; "+esc(c.title))).join("")}</div>`);
}
function take(id,depth) {
  p.pull(id,depth);
  manual=false;
  p.release();
  p.selected=p.order.find(key=>p.offer(key).length)??p.lead;
  pane=null;
  render();
}
document.addEventListener("submit",ev=>{
  if(ev.target.id!=="chapter")return;
  ev.preventDefault();
  const n=$("#last").valueAsNumber;
  if(!Number.isInteger(n)||n<book.first_chapter||n>book.last_chapter)return;
  position.set(sid,n);
  history.replaceState(null,"",location.pathname+"?series="+sid);
  boot(n);
});
document.addEventListener("click",ev=>{
  const el=ev.target.closest("[data-do],[data-read],[data-choose]");
  if(!el)return;
  ev.preventDefault();
  const {do:key,read:id,choose:out}=el.dataset;
  if(!view)return;
  picker.close();
  if(id)return openName(id);
  if(out){
    p.pull(null,0);
    manual=true;
    p.selected=out;
    const candidates=p.offer(out);
    if(candidates.length) {
      p.focus=candidates.find(r=>r.ports.length>=2)??candidates[0];
      selection=p.focus;
    }
    pane=null;
    return render();
  }
  switch(key){
    case "close":return;
    case "edit":dialog(form());$("#last").select();return;
    case "find":return search();
    case "back":pane=null;return render(true);
    case "story":return openName(pane.id,"story");
    case "cite":return openName(p.lead,"story");
    case "pin":return openRows("Fact "+p.rows[0].number,[p.rows[0]]);
    case "scope":return scopes();
    case "span":return choose(p.stretch.from,p.stretch.to);
    case "outlets":return dialog(`<h2>Choose an outlet</h2><p>Read a name or tap its numbers to select a pour. Only headings and marked links count.</p>${[...new Set(p.stack.map(s=>s.id))].map(id=>btn("file-"+id,"Filed here · "+name(id),"receipt")).join("")}${indexList()}`);
    case "remaining":return openRows("Remaining",p.left);
    case "audio":
      if(ink.ctx)ink.stop();else ink.start();
      return render(true);
    case "own":case "all":return take(p.aim??p.selected,key==="own"?.5:1);
    case "undo":
      pane=null;
      manual=false;
      p.undo();
      p.selected=p.lead;
      return render();
    case "reverse":
      manual=false;
      p.reverse();
      return render();
  }
  if(key.startsWith("line-")){
    const row=p.rows[Number(key.slice(5))-1];
    return openRows("Fact "+row.number,[row]);
  }
  if(key.startsWith("file-")){
    const who=key.slice(5);
    return openRows("Filed here · "+name(who),p.rows.filter(r=>p.stack.some(s=>s.id===who&&s.rows.includes(r))));
  }
  if(key.startsWith("range-")){
    const n=Number(key.slice(6));
    choose(n,n);
  }
});

function nearest(x) {
  return mouths.reduce((best,m)=> Math.abs(x-m.x)<Math.abs(x-best.x)?m:best).id;
}
root.addEventListener("pointerdown",e=>{
  if(!e.target.closest(".touch")||!p||drag||e.button!==0)return;
  const box=drawing.getBoundingClientRect();
  const x=(e.clientX-box.left)/box.width, y=(e.clientY-box.top)/box.height;
  const mark=[...rim.querySelectorAll(".mark")].find(node=>{
    const b=node.getBoundingClientRect();
    return Math.abs(e.clientX-b.left-b.width/2)<Math.max(14,b.width/2)&&Math.abs(e.clientY-b.top-b.height/2)<24;
  });
  drag={box,x,y,depth:p.depth,pointer:e.pointerId,moved:false,hit:mark?.dataset.number};
  drawing.setPointerCapture(e.pointerId);
  heldFrame=false;root.classList.remove("still");
});
function move(e){
  if(!drag||drag.pointer!==e.pointerId)return;
  const {box,x,y,depth}=drag;
  const u=(e.clientX-box.left)/box.width,v=(e.clientY-box.top)/box.height;
  if(!drag.moved && Math.hypot((x-u)*box.width,(y-v)*box.height)<4)return;
  drag.moved=true;
  const lever=Math.max(.23,Math.min(.45,.66-y));
  p.pull(nearest(u),depth+(v-y)/lever);
  redraw();
  for(const line of proof.querySelectorAll("[data-fact]"))
    line.classList.toggle("live",p.unclaimed.has(line.dataset.fact)&&!p.held.has(line.dataset.fact));
}
root.addEventListener("pointermove",move);
root.addEventListener("pointerup",e=>{
  if(!drag||drag.pointer!==e.pointerId)return;
  move(e);
  const {moved,hit}=drag;
  drag=null;
  if(moved)return take(p.aim,p.depth);
  if(hit){
    const r=p.rows.find(r=>r.number===Number(hit));
    openRows("Fact "+r.number,[r]);
  }
});
function cancel(){
  drag=null;
  if(p){p.pull(null,0);render();}
}
root.addEventListener("pointercancel",cancel);
document.addEventListener("keydown",e=>{
  if(picker.open||!p)return;
  if(e.key==="Escape"){pane=null;cancel();}
  else if(e.key==="/"){e.preventDefault();search();}
  else if(!pane && ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)){
    e.preventDefault();
    let i=mouths.findIndex(m=>m.id===(p.aim??p.selected));
    if(e.key==="ArrowLeft")i--;
    if(e.key==="ArrowRight")i++;
    const d=p.depth+(e.key==="ArrowUp"?-.5:e.key==="ArrowDown"?.5:0);
    p.pull(mouths[(i+mouths.length)%mouths.length].id,d);
    redraw();
  }else if(p.aim&&e.key==="Enter"&&!e.target.closest("button,a")){
    e.preventDefault();take(p.aim,p.depth);
  }
});
window.addEventListener("resize",()=>redraw(true));
window.addEventListener("storage",e=>{
  if(e.key===null||e.key==="chapterwise:"+sid+":pos")boot(position.get(sid));
});
const frame=query.get("frame");
boot(frame==="first"?null:position.get(sid),frame);

