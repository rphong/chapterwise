import { Wiki, position } from "../../core/wiki.js";
import { Walk, index, clamp, ease, compass, addr, esc, opening } from "./walk.js";
import { graphics } from "./room.js";
import { print, roll, folded } from "./paper.js";

const $=s=>document.querySelector(s);
const header=$("header"), room=$("#room"), reading=$("#reading"), foot=$("footer"), dialog=$("dialog");
const params=new URLSearchParams(location.search);
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
const small=matchMedia("(max-width: 800px)");
const sid="lotm";

let book, manifest, walk, entry, tab, draw, renderer, generation=0, job, drag, pending, first, saved;
const count=n=>n.toLocaleString("en-US");
const btn=(action,text,css="",other="")=>`<button class="${css}" data-action="${action}" ${other}>${text}</button>`;
const read=(id,text,css="")=>`<button class="${css}" data-read="${esc(id)}">${text}</button>`;
const go=(f,text)=>`<button data-go="${esc(f.id)}">${text}</button>`;
const bookIcon='<svg viewBox="0 0 28 24" width="25" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.6" d="M14 6Q8 2 2 4v15q6-2 12 2Q20 17 26 19V4Q20 2 14 6v15"/></svg>';
const title=f=>esc(book.name(f));
const example=()=>walk?.start?.id===opening;
function correction(f) {
  const later=f.correctedBy, before=book.view.facts.get(f.corrects);
  return (later?'<p><b>Corrected at '+addr(later)+'</b> '+book.rich(later)+'</p>':'')+
    (before?'<p><b>Corrects '+addr(before)+'</b></p>':'');
}
function passage(f) {
  return '<article><b>'+(f.to ? f.from+'–'+f.to : addr(f))+'</b><p>'+book.rich(f)+'</p>'+correction(f)+'</article>';
}
function head() {
  header.innerHTML=`<a class="library" href="../../index.html">‹ Library</a>
    <i>${esc(manifest.title)}</i>
    ${saved ? btn("edit",'Finished <strong>'+count(saved)+'</strong> of '+count(manifest.last_chapter)+' ⌄',"finished") :
    '<span class="finished">'+count(manifest.last_chapter)+' chapters</span>'}
    ${saved?btn("find",'<svg height="19" width="19" viewBox="0 0 22 22" aria-hidden="true"><g stroke="currentColor" fill="none" stroke-width="2"><circle cx="9" cy="9" r="7"/><path d="M14 14l7 7"/></g></svg> Find',"find"):''}
    ${book?.gap?'<span class="gap">Not written yet '+book.gap+'</span>':''}`;
}
function setup() {
  const canvas=$("canvas");
  if(renderer===canvas) return;
  renderer=canvas;
  const fallback=()=>{
    if (renderer!==canvas) return;
    draw=null;
    document.body.classList.add("flat");
    if(walk?.step) pause();
    paint();
  };
  try { draw=graphics(canvas,fallback); } catch (error) { console.warn(error);draw=null; }
}
function render() {
  if(draw&&!reduced.matches)draw(walk,small.matches);
}
function stop() {
  room.style.removeProperty("--reveal");
  cancelAnimationFrame(job);
  pending=job=drag=null;
}
function pause() {stop();paint();}
async function load(n,frame,commit=false) {
  const token=++generation;
  stop();
  entry=tab=walk=book=draw=renderer=null;
  document.documentElement.removeAttribute("data-cw-ready");
  dialog.close();
  dialog.replaceChildren();
  for(const el of [room,reading,header,foot])el.replaceChildren();
  reading.hidden=true;
  $("canvas").replaceWith(document.createElement("canvas"));
  $("canvas").setAttribute("aria-hidden","true");
  document.body.className="";
  if(commit)position.set(sid,n);
  saved=n;
  first=!n;
  const wiki=new Wiki("../../data");
  const m=await wiki.open(sid);
  if(token!==generation)return;
  manifest=m;
  head();
  if(n) {
    const v=await wiki.at(n);
    if(token!==generation)return;
    book=index(v,m.first_chapter);
    const f=v.facts.get(opening) ?? book.ranked.find(e=>e.facts.length)?.facts.at(-1);
    if(f) {
      walk=new Walk(book,f);
      if(example() && frame) {
        walk.example(Number(frame));
        if(walk.fold) {entry=v.entities.get(f.about);tab="story";}
      }
    }
    head();
  }
  paint();
  setup();
  paint();
  await document.fonts.ready;
  if(token!==generation)return;
  requestAnimationFrame(()=>{ if(token===generation)document.documentElement.dataset.cwReady="1"; });
}

function wheel() {
  return `<form id="chapter"><h1><span>Last chapter</span> <span>finished?</span></h1>
    <div class="disc">
    <button type="button" data-action="less" aria-label="Previous chapter">−</button>
    <input aria-label="Last chapter finished" type="number" name="chapter" autocomplete="off" inputmode="numeric" min="${manifest.first_chapter}" max="${manifest.last_chapter}" required value="${saved??""}">
    <button type="button" data-action="more" aria-label="Next chapter">+</button>
    </div>
    <button class="primary">Set chapter</button>
    ${first?"":btn("close","Cancel","","type=button")}
  </form>`;
}
function find(q) {
  const key=q.trim().toLowerCase();
  const hits=book.ranked.filter(e=>[e.name,...e.aliases.map(a=>a.name)].some(s=>s.toLowerCase().includes(key)));
  $("#results").innerHTML=hits.map(e=>{
    const f=e.facts.at(-1);
    const alias=key&&e.aliases.find(a=>a.name.toLowerCase().includes(key));
    return '<div>'+read(e.id,esc(e.name)+(alias?'<small>'+esc(alias.name)+'</small>':''))+
      (f?go(f,"Enter "+addr(f)):"")+'</div>';
  }).join("") || "No match";
}
function reader() {
  reading.hidden=!entry;
  if(!entry) {reading.replaceChildren();return;}
  const latest=entry.facts.slice(-2).reverse();
  const other=latest.length ? "" : "<h3>Incoming mentions</h3>"+entry.mentions.slice(-2).reverse().map(passage).join("");
  const story=tab==="story";
  reading.innerHTML=`<div class="readHead"><h2>${esc(entry.name)}</h2>
    ${story?btn("latest","Latest &nbsp; "+latest.map(addr).join(" &nbsp; "),"dates"):'<b>Latest</b>'}
    ${btn("exit","Close")}</div>
    <div class="columns">
      <div class="latest"><h3>Latest</h3>${latest.map(passage).join("")}${other}</div>
      ${story?'<div class="story"><h3>Story so far</h3>'+book.story(entry).map(passage).join("")+other+'</div>':""}
    </div>`;
}
function current(f) {
  let line=book.rich(f);
  if(f.id===opening) line=line.replace(/(\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+)(?= [a-z]+\.$)/u,"<u>$1</u>");
  return `<div class="current"><h1>${title(f)} <b>${addr(f)}</b></h1><p>${line}</p>${correction(f)}</div>`;
}
function preview(d,lane) {
  const f=walk.here, edge=book.interval(f,d);
  if(!edge)return '<div class="solid '+lane+'">'+(d%2?'No '+(d===1?'earlier':'later')+' fact on file':(d===0?'First':'Last')+' fact in '+f.chapter)+'</div>';
  const {to,strip,gap}=edge;
  const dir=(d<2?"Previous":"Next")+(d%2?" about":" in "+f.chapter);
  const who=d%2?title(f):title(to);
  return `<div class="door ${lane} ${d%2?"file":"across"}">
    <button data-door="${d}" aria-label="${dir} ${who}, ${addr(to)}. Walk ${compass[d]}">
      <span class="address">${addr(to)}</span>
      <span class="sign">${dir}<strong>${who}</strong></span>
      <span class="excerpt">${book.rich(to,"plain")}</span>
      <span class="enter">${lane==="left"?"↖":lane==="right"?"↗":"↑"} Walk ${compass[d]}</span>
    </button>
    ${gap?'<small>Not written yet '+gap+'</small>':strip.length?btn("inspect",strip.length+(strip.length===1?' fact between':' facts between'),"between",'data-d="'+d+'"'):""}
    </div>`;
}
function route() {
  if(!walk.path.length) return "";
  const last=walk.path.at(-1);
  if(!last.strip.length)return "";
  const end=last.strip.at(-1);
  return `<div class="trail"><div>Passed on the strip</div>
    ${last.strip.slice(-2).map(f=>go(f,addr(f)+(f===end?" "+title(f):""))).join("")}
    </div>`;
}
function resting() {
  const f=walk.here;
  const start=f===walk.start;
  const corner=walk.angle%1!==0;
  let html=current(f);
  if(start&&example())html+='<span class="example">Example walk</span>';
  html+=walk.sides().map((d,i)=>preview(d,corner?i?"right":"left":"centre")).join("");
  if(corner&&start&&walk.angle===.5&&(!draw||reduced.matches))html+='<div class="ink">'+print(f)+'</div>';
  if(!corner)html+=route();
  if(walk.fold) {
    const diff=f.chapter-walk.start.chapter;
    html=current(f)+folded(walk)+`<div class="foldLabel">Folded view back</div><div class="homeLabel">${title(walk.start)} <b>${addr(walk.start)}</b></div>
      <div class="difference">${Math.abs(diff)} chapters ${diff>=0?"later":"earlier"}</div>`;
  }
  room.innerHTML=html;
}
function flank(f,side) {
  return '<div class="flank '+side+'"><b>'+addr(f)+'</b><h2>'+title(f)+'</h2><p>'+book.rich(f)+'</p>'+correction(f)+'</div>';
}
function crossing() {
  const s=walk.step;
  if(!s.strip.length) {
    const same=book.rooms.get(s.f.id).exits.filter(f=>f===s.to).length>1;
    const t=ease(s.pos);
    const twin=same?['left','right'].map((side,i)=>'<div class="movingTile '+side+'" style="--t:'+t+'">'+addr(s.to)+'</div>').join(""):"";
    room.innerHTML='<div class="moving">'+(s.gap?"Not written yet "+s.gap:compass[s.d])+' &nbsp; '+addr(s.f)+' → '+addr(s.to)+'</div>'+twin;
    return;
  }
  const at=Math.max(1,Math.min(s.strip.length,Math.round(s.pos)));
  document.body.classList.toggle("settled",at===s.pos);
  const f=s.strip[at-1], marked=s.marks.includes(at);
  const label=marked?"Marked mention":"On the strip";
  room.innerHTML=flank(s.f,"left")+flank(s.to,"right")+`
    <div class="band">
    ${roll(s)}
    <div class="distance"><strong>${s.strip.length} ${s.strip.length===1?"fact":"facts"} between</strong>
    <span>${addr(s.f)} → ${addr(s.to)}</span></div>
    <div class="catch"><b>${label} &nbsp; / &nbsp; fact ${at}</b>
      <h2>${title(f)} <span>${addr(f)}</span></h2>
      <p>${book.rich(f,"links",s.f.about)}</p>${correction(f)}</div>
    <div class="leftover">${s.strip.length-at} still to pass</div></div>`;
}
function stripControls() {
  const s=walk.step;
  return `<div class="travel">${btn("rewind","Reverse")}
    <input aria-label="Stride" type="range" step="${s.strip.length?1:'any'}" value="${s.pos}" min="0" max="${s.distance}">
    ${s.marks.length?btn("catch","Catch mention"):""}
    ${btn("list","Records","",s.strip.length?"":"hidden")}
    ${job?btn("pause","Pause"):btn("finish","Release","primary")}</div>`;
}
function actions() {
  if(entry) {
    const f=entry.facts.at(-1);
    return `<div class="commands">${btn("exit","Back")}${f?go(f,"Enter "+addr(f)):""}
      ${tab==="story"?btn("latest","Latest","primary"):btn("story","Story so far","primary")}</div>`;
  }
  const f=walk.fold?walk.start:walk.here;
  const label=read(f.about,bookIcon+" Read "+title(f)+" through "+count(saved),"primary read");
  if(walk.step)return stripControls()+label;
  const along=walk.path.length;
  const d=along%4;
  const next=example()&&along<4&&walk.path.every((s,i)=>s.d===i)&&walk.sides().includes(d);
  const turns=walk.fold?btn("closeFold","Back to room"):
    btn("turn",walk.angle===.5?"Next doors ↻":"Previous doors ↻")+
    (next?btn("example","Walk "+compass[d],"suggest"):"");
  return `<div class="commands">${along?btn("undo","↶ Undo"):""}${turns}
    ${along?walk.fold||document.body.classList.contains("flat")?btn("start","Back to start"):btn("fold","Show my start"):""}</div>${label}`;
}
function paint() {
  const flat=!draw||reduced.matches;
  document.body.className=[flat?"flat":"",first?"first":"",walk?.step?"crossing":"",walk?.step?.strip.length?"rolling":"",
    walk?.fold?"fold":"",walk&&walk.angle%1===0?"single":"",entry?"reading":"",tab==="story"?"showStory":""].join(" ");
  if(!walk) {
    room.innerHTML=first?wheel():'<h1>Not written yet</h1>';
    foot.innerHTML="";
  } else {
    if(walk.step)crossing();else resting();
    reader();
    foot.innerHTML=actions();
  }
  render();
}

function tick(ms,update,end) {
  stop();
  if(!draw||reduced.matches){update(1);end();return;}
  const start=performance.now();
  const steps=Math.ceil(ms/(1000/60));
  function frame(now) {
    const t=clamp(Math.floor((now-start)*.06)/steps);
    update(t);
    if(t===1){job=null;end();}else job=requestAnimationFrame(frame);
  }
  job=requestAnimationFrame(frame);
}
// Reserve real time for both turns, even when hundreds of folds pass.
function motion(s,p) {
  if(!s.strip.length||s.distance<=2)return p/s.distance;
  if(p<1)return .22*p;
  if(p>s.distance-1)return 1-.22*(s.distance-p);
  return .22+.56*(p-1)/(s.distance-2);
}
function unroll(s,t) {
  if(!s.strip.length||s.distance<=2)return t*s.distance;
  if(t<.22)return t/.22;
  if(t>.78)return s.distance-(1-t)/.22;
  return 1+(t-.22)*(s.distance-2)/.56;
}
function travel(end,allowCatch=false) {
  const s=walk.step;
  const from=s.pos, to=end?s.distance:0;
  const brake=allowCatch && s.marks.length;
  const dest=brake?s.marks[0]:to;
  const duration=s.strip.length?Math.min(4300,950+24*Math.abs(dest-from)):930;
  tick(duration,t=>{
    walk.seek(unroll(s,motion(s,from)+(motion(s,dest)-motion(s,from))*ease(t)));
    crossing();
    const slider=$(".travel input");
    if(slider)slider.value=s.pos;
    const open=Math.min(s.pos,s.distance-s.pos);
    room.style.setProperty("--reveal",s.strip.length?ease((open-.35)*1.55):1);
    render();
  },()=>{
    room.style.removeProperty("--reveal");
    if(!brake)walk.land(end);
    paint();
  });
  paint();
}
function enter(d,inspect=false) {
  if(walk.step||!walk.open(d))return;
  if(inspect || ((!draw||reduced.matches)&&walk.step.strip.length)) {
    walk.seek(1);
    paint();
    return;
  }
  travel(true,walk.step.example && d===3);
}
function hinge() {
  stop();
  tick(600,t=>{
    walk.fold=ease(t);
    if(walk.fold)resting();
  },()=>{walk.fold=1; paint();});
}
function select(id) {
  dialog.close();
  stop();
  entry=book.view.entities.get(id);
  tab="latest";
  paint();
}
function jump(id) {
  dialog.close();
  stop();
  entry=tab=null;
  walk=new Walk(book,book.view.facts.get(id));
  paint();
}
function perform(action,el) {
  switch(action) {
    case "find":
      pause();
      dialog.innerHTML='<div class="search"><input type="search" autocomplete="off" aria-label="Find a name or alias" placeholder="Name or alias">'+btn("close","Close")+'</div><div id="results"></div>';
      find("");
      dialog.showModal();
      dialog.querySelector("input").focus();
      break;
    case "edit":
      pause();
      dialog.innerHTML=wheel();
      dialog.showModal();
      dialog.querySelector("input").select();
      break;
    case "more":case "less": {
      const input=$("#chapter input");
      if(!input.value)input.value=input.min;
      else if(action==="more")input.stepUp();else input.stepDown();
      break;
    }
    case "close":dialog.close();break;
    case "inspect":enter(+el.dataset.d,true);break;
    case "example":enter(walk.path.length);break;
    case "turn":walk.angle=walk.angle===.5?2.5:.5;paint();break;
    case "fold":hinge();break;
    case "closeFold":walk.fold=0;paint();break;
    case "start":stop();walk.reset();paint();break;
    case "undo":walk.undo();travel(false);break;
    case "finish":travel(true);break;
    case "rewind":travel(false);break;
    case "pause":pause();break;
    case "catch":stop();walk.catch();paint();break;
    case "list":
      pause();
      dialog.innerHTML='<div class="search">In crossing order '+btn("close","Close")+'</div><div class="records">'+walk.step.strip.map((f,i)=>
        btn("seek",addr(f)+" &nbsp; "+title(f)+(walk.step.marks.includes(i+1)?" · Marked mention":""),"",'data-index="'+(i+1)+'"')).join("")+'</div>';
      dialog.showModal();break;
    case "seek":walk.seek(+el.dataset.index);dialog.close();paint();break;
    case "latest":case "story":tab=action;paint();break;
    case "exit":entry=tab=null;paint();break;
  }
}
document.addEventListener("click",e=>{
  const el=e.target.closest("button,a");
  if(!el)return;
  const {action,read,door,go}=el.dataset;
  if(read){e.preventDefault();select(read);}
  else if(go)jump(go);
  else if(door!=null)enter(+door);
  else if(action)perform(action,el);
});
document.addEventListener("submit",e=>{
  e.preventDefault();
  const n=$("#chapter input").valueAsNumber;
  if(Number.isInteger(n)&&n>=manifest.first_chapter&&n<=manifest.last_chapter)load(n,null,true);
});
document.addEventListener("input",e=>{
  if(e.target.type==="search")find(e.target.value);
  if(e.target.type==="range") {
    stop();
    walk.seek(walk.step.strip.length?Math.round(e.target.valueAsNumber):e.target.valueAsNumber);
    room.style.removeProperty("--reveal");
    crossing();render();
    const btn=$('[data-action="pause"]');
    if(btn){btn.dataset.action="finish";btn.textContent="Release";}
  }
});
document.addEventListener("keydown",e=>{
  if(dialog.open||!walk||e.target.closest("input"))return;
  if(e.key==="Escape") {
    if(entry) perform("exit");
    else if(job)pause();
    else if(walk.step)travel(false);
    else if(walk.fold)perform("closeFold");
    return;
  }
  if(e.key==="/"){e.preventDefault();perform("find");return;}
  if(entry)return;
  if(walk.step){
    if(e.key==="ArrowDown")travel(false);
    if(e.key==="ArrowUp")travel(true);
    return;
  }
  const dir=["ArrowLeft","ArrowDown","ArrowRight","ArrowUp"].indexOf(e.key);
  if(dir>=0)enter(dir);
});
// Capture on the stationary scene. Neither the door element nor its room
// has to survive a frame for the same pointer to wind the lining back.
room.addEventListener("pointerdown",e=>{
  const door=e.target.closest("[data-door]");
  if(!walk||entry||reduced.matches||!draw||e.button!==0||(!door&&!e.target.closest(".roll")))return;
  const d=door?Number(door.dataset.door):walk.step.d;
  if(job&&walk.step)pause();
  pending={id:e.pointerId,d,y:e.clientY,from:walk.step?motion(walk.step,walk.step.pos):0};
});
room.addEventListener("pointermove",e=>{
  if(!pending||e.pointerId!==pending.id)return;
  const dy=pending.y-e.clientY;
  if(!drag&&Math.abs(dy)<6)return;
  if(!drag){
    if(!walk.step&&!walk.open(pending.d))return;
    drag=true;
    room.setPointerCapture(e.pointerId);
    paint();
  }
  const s=walk.step;
  walk.seek(unroll(s,clamp(pending.from+dy/Math.min(340,room.clientHeight*.51))));
  crossing();render();
  const open=Math.min(s.pos,s.distance-s.pos);
  room.style.setProperty("--reveal",s.strip.length?ease((open-.35)*1.55):1);
  $(".travel input").value=s.pos;
});
function release(e){
  if(e.pointerId!==pending?.id)return;
  if(drag) {
    const s=walk.step;
    room.style.removeProperty("--reveal");
    if(s.pos===0||s.pos===s.distance)walk.land(s.pos!==0);
    else if(s.strip.length)walk.seek(Math.max(1,Math.min(s.strip.length,Math.round(s.pos))));
    paint();
  }
  drag=pending=null;
}
window.addEventListener("pointerup",release);
window.addEventListener("pointercancel",release);
reduced.addEventListener("change",pause);
small.addEventListener("change",()=>{if(manifest)paint();});
new ResizeObserver(render).observe($("#scene"));
window.addEventListener("storage",e=>{
  if(!e.key||e.key==="chapterwise:"+sid+":pos")load(position.get(sid));
});
const frame=params.get("frame");
load(frame==="first"?null:position.get(sid),frame);
