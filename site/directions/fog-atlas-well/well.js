import { Wiki, position } from "../../core/wiki.js";
import { parseRoute, href, seriesFromUrl } from "../../core/routes.js";
import { memory, reading, who, escape, clamp, ease } from "./memory.js";
import { search } from "./search.js";
import { glyph, kinds, kind } from "./marks.js";
import { plate, geometry, depthOf, stop } from "./projection.js";
import { arrange, typeset } from "./lettering.js";
import { press, fallback } from "./engrave.js";
import { section } from "./evidence.js";

const $=id=>document.getElementById(id);
const main=document.querySelector("main"), card=document.querySelector("article");
const input=$("query"), form=$("ask"), scene=$("scene");
const params=new URLSearchParams(location.search);
const series=seriesFromUrl(location.search,position.series()||"lotm");
const frame=Number(params.get("frame")), play=!frame && params.get("play");
const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches || params.get("motion")==="reduce";
const phone=()=>innerWidth<760;
const home=()=>({x:0,y:0,z:0});
let book,sky,P,v,layout,printer,selected=null,mode="facts",preview=null,matched="",via=null;
let queryOpen=false,pose=home(),saved=null,epoch=0,reviewKeys=false,lockedHeight=0;
let targets=new Map(), ticket=0, hoverEnd=0, busy=false;
const set=(el,attr,value)=>el.setAttribute(attr,String(value));
function gauge() {
  const bar=$("ruler"), at=$("at"), block=$("lens");
  const x=15+(bar.clientWidth-30)*pose.z;
  at.style.left=$("mark").style.left=x+"px";
  const edge=(pose.z<.5?"right":"left");
  $("measure").style.left=$("measure").style.right="auto";
  $("measure").style[edge]="15px";
  at.textContent=v.chapter;
  set(bar,"aria-valuemin",P.first);set(bar,"aria-valuemax",P.last);set(bar,"aria-valuenow",v.chapter);
  const r=12-9*pose.z, norm=Math.hypot(pose.x,pose.y);
  const k=v.bound>0?(17-r)/v.bound:0;
  set(block,"r",r);set(block,"cx",19+pose.x*k);set(block,"cy",19+pose.y*k);
  $("locator").dataset.edge=String(!v.bound || norm>=v.bound-.001);
}
function draw() {
  if (!P) return;
  const w=innerWidth,h=lockedHeight||innerHeight;
  scene.style.height=h+"px";
  pose.z=clamp(pose.z,0,stop(P));
  v=geometry(w,h,pose,P);
  const m=Math.hypot(pose.x,pose.y);
  if(m>v.bound) {
    pose.x*=v.bound/m;pose.y*=v.bound/m;
    v=geometry(w,h,pose,P);
  }
  printer.print(v,P);
  layout=arrange(P,v);
  typeset(layout,v.phone);
  targets=new Map(layout.placed.map(l=>[l.n.id,l]));
  gauge();highlight();
}
function highlight() {
  for(const el of $("labels").children) {
    el.classList.toggle("chosen",!card.hidden && selected?.id===el.dataset.id);
    el.classList.toggle("over",el.dataset.id===preview);
  }
}
function navigate(change) {
  annotate(null);saved=null;
  pose={...pose,...change};draw();
}
function hold() {
  if(!saved) saved={pose:{...pose},layout};
}
function restore() {
  if(saved && saved.layout!==layout) {
    pose=saved.pose;draw();
  }
  saved=null;
}
const meta=e=>'<span class="dates">'+glyph(e.type)+'<span class="kind">'+kind(e.type)+'</span><span class="last">Last</span><em>'+e.lastSeen+'</em></span>';
function annotate(id) {
  clearTimeout(hoverEnd);
  if(id===preview) return;
  const note=$("preview"), leader=$("leader");
  preview=null;note.hidden=true;leader.toggleAttribute('hidden',true);
  note.replaceChildren();note.removeAttribute("data-id");
  if(!id || !targets.has(id) || selected || queryOpen || !form.hidden) {highlight();return;}
  const {x,y,n,side}=targets.get(id), e=n.e;
  preview=id;note.dataset.id=id;
  note.innerHTML=(side?"":"<strong>"+escape(e.name)+"</strong>")+meta(e)+'<span class="who">'+escape(who(sky.view,e))+'</span>';
  note.hidden=false;leader.toggleAttribute('hidden',false);
  const h=note.offsetHeight,w=note.offsetWidth;
  let left,top,d;
  if(v.phone) {
    const above=y<v.cy-v.R*.79 && y>h+151 && layout.placed.every(l=>l.box.y>124+h+2);
    left=16;top=above?124:v.h-122-h;
    const ex=above ? clamp(x+(x<190?-116:116),24,v.w-24) : clamp(x+(x<190?-65:65),24,v.w-24);
    const ey=above?top+h:top;
    d="M"+x+" "+y+" L"+ex+" "+(above ? y-16 : ey-14)+" V"+ey;
  } else {
    left=innerWidth*.04;
    top=clamp(y-h-70,157,v.h-h-120);
    for(const t of [top,y+40,155,274,393,512,631]) {
      if(t<146 || t+h>v.h-120) continue;
      if(layout.placed.every(({box:b})=>b.x>left+w+12 || b.y+b.h<t-10 || b.y>t+h+10)) {top=t;break;}
    }
    const end=left+w,ey=top+h/2;
    d="M"+x+" "+y+" L"+(end+36)+" "+ey+" H"+end;
  }
  note.style.left=left+"px";note.style.top=top+"px";
  set(leader.firstElementChild,"d",d);highlight();
}
function historyText() {
  if(!selected) return;
  $("read").innerHTML=reading(sky,selected,mode,via);
  $("read").scrollTop=0;
  $("story").textContent=mode==="story"?"Latest facts":"Story so far";
  $("ties").hidden=!selected.links.size;
  $("ties").textContent=mode==="ties"?"Latest facts":selected.links.size+(selected.links.size===1?" tie":" ties");
}
function showCard() {
  $("answer").replaceChildren();$("evidence").replaceChildren();$("read").replaceChildren();
  card.hidden=!selected || queryOpen || !form.hidden;
  if(!card.hidden) {
    const {e}=selected;
    const alias=e.aliases.find(a=>a.name===matched) ?? e.aliases[0];
    $("answer").innerHTML='<h1>'+escape(e.name)+'</h1>'+(alias?'<p class="alias">'+escape(alias.name)+'</p>':"")+
      meta(e)+'<p class="who">'+escape(who(sky.view,e))+'</p>';
    $("evidence").innerHTML=section(sky,selected);
    historyText();
  }
  highlight();
}
function choose(n,spelling="") {
  if(busy) return;
  if(n) hold();
  via=selected && n && !queryOpen && n.links.has(selected.id)?selected:null;
  selected=n;matched=spelling;mode="facts";
  annotate(null);resetSearch();
  history.replaceState(null,"",n?href.entity(n.id):href.recap());
  showCard();
  if(!n) restore();
}
function openSearch(){
  if(!sky||busy||!form.hidden) return;
  if(!queryOpen) {
    hold();annotate(null);queryOpen=true;lockedHeight=v.h;
    document.body.classList.add("finding");
    $("results").hidden=$("dismiss").hidden=false;showCard();
  }
  const rows=search(sky.index,input.value);
  $("results").innerHTML=rows.map(({name,pages})=>pages.map(({id,e})=>
    '<button data-id="'+escape(id)+'">'+glyph(e.type)+'<span><strong>'+escape(name)+'</strong>'+
    (name!==e.name?'<span class="see">'+escape(e.name)+'</span>':pages.length>1?'<span class="see">'+kind(e.type)+' '+e.intro+'</span>':"")+
    '</span><span class="leaders" aria-hidden="true"></span><em>'+e.lastSeen+'</em></button>').join("")).join("")||"<p>No match</p>";
  $("results").scrollTop=0;
  viewport();
}
function resetSearch(){
  queryOpen=reviewKeys=false;
  $("results").hidden=$("dismiss").hidden=true;
  $("results").replaceChildren();input.value="";input.blur();
  document.body.classList.remove("finding");
  viewport();
}
function dismiss(){
  resetSearch();showCard();
  if(!selected) restore();
}
function viewport() {
  const vv=window.visualViewport, h=vv?.height ?? innerHeight;
  const keys=phone() && reviewKeys && queryOpen;
  const visible=keys?h-236:h;
  const short=phone() && visible<800;
  const lost=Math.max(0,(lockedHeight||innerHeight)-visible);
  document.body.classList.toggle("short",short);
  document.body.classList.toggle("typing",phone() && lost>50);
  $("keyboard").hidden=!keys;
  main.style.top=(vv?.offsetTop??0)+"px";
  main.style.height=(lockedHeight||innerHeight)+"px";
  main.style.setProperty("--visible",visible+"px");
  main.style.setProperty("--lost",lost+"px");
  main.style.setProperty("--vtop",(vv?.offsetTop??0)+"px");
  if(!queryOpen && lost<1) lockedHeight=0;
}
function ask(on){
  annotate(null);resetSearch();
  form.hidden=!on;
  document.body.classList.toggle("asking",on);
  for(const id of ["chapter","scale","lookup"]) $(id).hidden=on;
  $("cancel").hidden=!sky;
  $("num").value=sky?.view.pos??"";
  showCard();
  if(on && sky) { $("num").focus({preventScroll:true});$("num").select(); }
}
function route(){
  if(!sky || busy) return;
  const route=parseRoute(location.hash);
  choose(route.name==="entity"?sky.byId.get(route.id)??null:null);
}
async function load(pos,initial=false) {
  const stamp=++epoch, id=selected?.id;
  busy=true;ticket++;saved=null;via=selected=null;matched="";mode="facts";
  ask(true);
  for(const key of ["key","labels","rings","gap","ties","at","read","answer","evidence","cuts"]) $(key).replaceChildren();
  $("chapter").querySelector("strong").textContent="";
  if(!initial) history.replaceState(null,"",href.recap());
  P=sky=null;targets.clear();
  const wiki=new Wiki("../../data");
  book=await wiki.open(series);
  const data=await wiki.at(pos);
  if(stamp!==epoch) return;
  sky=memory(data,book); P=plate(sky,phone());
  pose=home();busy=false;
  $("chapter").querySelector("strong").textContent=pos;
  $("gap").hidden=!sky.gap;$("gap").textContent=sky.gap?"Wiki through "+sky.latest:"";
  $("key").innerHTML=kinds.filter(t=>sky.list.some(n=>n.e.type===t)).map(t=>"<li>"+glyph(t)+kind(t)+"</li>").join("");
  $("line").innerHTML=P.bands.map((b,i)=>'<b style="left:'+i*100/P.bands.length+'%;width:'+100/P.bands.length+'%"></b>').join("");
  ask(false);draw();
  if(initial && !frame && !play) route();
  else if(id) choose(sky.byId.get(id)??null);
}
function bind() {
  $("chapter").onclick=()=>ask(true);$("cancel").onclick=()=>ask(false);
  $("num").max=book.last_chapter;
  for(const [name,dir] of [["minus",-1],["plus",1]]) $(name).onclick=()=>{
    $("num").value=clamp(Number($("num").value)+dir,1,book.last_chapter);
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const n=$("num").valueAsNumber;
    if(Number.isInteger(n) && n>=1 && n<=book.last_chapter) load(n).catch(problem);
  };
  $("preview").onclick=()=>choose(sky.byId.get(preview));
  $("preview").onpointerenter=()=>clearTimeout(hoverEnd);
  $("preview").onpointerleave=e=>{if(e.pointerType==="mouse") delayEnd();};
  $("close").onclick=()=>choose(null);
  for(const key of ["ties","story"]) $(key).onclick=()=>{mode=mode===key?"facts":key;historyText();};
  card.onclick=e=>{
    const btn=e.target.closest("button[data-to]");
    if(btn) choose(sky.byId.get(btn.dataset.to));
  };
  $("bar").onclick=e=>{if(!e.target.closest("button")) input.focus({preventScroll:true});};
  input.onfocus=input.oninput=openSearch;
  input.onkeydown=e=>{
    if(e.isComposing) return;
    const first=$("results").querySelector("button");
    if(e.key==="Enter") first?.click();
    if(e.key==="ArrowDown") {e.preventDefault();first?.focus();}
  };
  $("results").onkeydown=e=>{
    if(e.key==="ArrowDown") {e.preventDefault();e.target.nextElementSibling?.focus();}
    if(e.key==="ArrowUp") {e.preventDefault();(e.target.previousElementSibling??input).focus();}
  };
  $("results").onclick=e=>{
    const btn=e.target.closest("button");
    if(btn) choose(sky.byId.get(btn.dataset.id),btn.querySelector("strong").textContent);
  };
  $("dismiss").onclick=dismiss;
  const reset=()=>{if(preview || pose.x || pose.y || pose.z) navigate(home());};
  $("now").onpointerup=e=>{if(e.pointerType==="touch" && document.elementFromPoint(e.clientX,e.clientY)?.closest("#now")) reset();};
  $("now").onclick=reset;
  const slider=$("ruler");
  const scrub=e=>{
    const r=slider.getBoundingClientRect();
    navigate({z:(e.clientX-r.left-15)/(r.width-30)});
  };
  slider.onpointerdown=e=>{slider.setPointerCapture(e.pointerId);scrub(e);};
  slider.onpointermove=e=>{if(slider.hasPointerCapture(e.pointerId)) scrub(e);};
  const fingers=new Map();
  const delayEnd=()=>{clearTimeout(hoverEnd);hoverEnd=setTimeout(()=>annotate(null),180);};
  let distance=0,dragging=false;
  const span=()=>{
    const [a,b]=[...fingers.values()];
    return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
  };
  scene.onpointerdown=e=>{
    if(!sky || !form.hidden || e.button!==0) return;
    const id=e.target.closest(".name")?.dataset.id;
    if(!fingers.size) dragging=false;
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,id});
    scene.setPointerCapture(e.pointerId);
    if(fingers.size===2) {distance=span();dragging=true;}
  };
  scene.onpointermove=e=>{
    const p=fingers.get(e.pointerId);
    if(!p) {
      if(e.pointerType!=="mouse" || fingers.size || queryOpen || selected) return;
      const id=e.target.closest(".name")?.dataset.id;
      if(id) annotate(id);else if(preview) delayEnd();
      return;
    }
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(!dragging && Math.hypot(dx,dy)<4) return;
    p.x=e.clientX;p.y=e.clientY;dragging=true;
    if(fingers.size===2) {
      const n=span();
      navigate({z:pose.z+Math.log(n/distance)*.33});
      distance=n;
    } else navigate({x:pose.x-dx,y:pose.y-dy});
  };
  scene.onpointerleave=e=>{if(e.pointerType==="mouse") delayEnd();};
  scene.onpointerup=e=>{
    const p=fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if(!p||dragging) return;
    if(queryOpen) {dismiss();return;}
    if(!p.id) {annotate(null);return;}
    if(e.pointerType==="mouse" || preview===p.id || selected) choose(sky.byId.get(p.id));
    else annotate(p.id);
  };
  scene.onpointercancel=e=>fingers.delete(e.pointerId);
  scene.onclick=e=>{
    const button=e.target.closest(".name");
    if(button && e.detail===0) choose(sky.byId.get(button.dataset.id));
  };
  scene.onwheel=e=>{
    if(!sky || !form.hidden) return;
    e.preventDefault();
    const k=e.deltaMode===1 ? 16 : e.deltaMode===2 ? 500 : 1;
    navigate({x:pose.x+e.deltaX*k,z:pose.z+e.deltaY*k*(e.ctrlKey?-.0035:.00044)});
  };
  addEventListener("keydown",e=>{
    if(e.key==="Escape") {
      if(!form.hidden && sky) ask(false);
      else if(queryOpen) dismiss();
      else if(preview) annotate(null);
      else if(selected) choose(null);
      return;
    }
    if(!sky || !form.hidden || e.target.closest("input,article,#results") || e.altKey || e.metaKey || e.ctrlKey) return;
    if(e.key==="/") {e.preventDefault();input.focus({preventScroll:true});return;}
    if(e.key==="Home") return navigate(home());
    if(e.key==="End") return navigate({z:1});
    const dir=({ArrowRight:1,ArrowLeft:-1,ArrowDown:1,ArrowUp:-1})[e.key];
    if(dir) {
      e.preventDefault();
      if(e.target===slider) navigate({z:depthOf(P,clamp(v.chapter-dir,P.first,P.last))});
      else if(e.key==="ArrowRight" || e.key==="ArrowLeft") navigate({x:pose.x+dir*40});
      else navigate({z:pose.z+dir*.04});
    }
    const step=({"+":1,"=":1,"-":-1,PageDown:1,PageUp:-1})[e.key];
    if(step) navigate({z:pose.z+step/P.bands.length});
  });
  for(const action of ["pointerdown","keydown","input","wheel"]) addEventListener(action,()=>ticket++,true);
  addEventListener("hashchange",route);
  window.visualViewport?.addEventListener("resize",viewport);
  window.visualViewport?.addEventListener("scroll",viewport);
  addEventListener("resize",()=>{
    if(!P) return;
    if(v.w!==innerWidth || !lockedHeight) {
      lockedHeight=0;saved=null;annotate(null);P=plate(sky,phone());draw();showCard();
    }
    viewport();
  });
}

// The review sequence uses the same projection, search and tap handlers.
function review() {
  if(!sky || sky.view.pos!==279) return;
  const example=sky.byId.get("gray-eyed-inspector");
  if(!example) return;
  const word=example.e.aliases[0]?.name.slice(0,4).toLowerCase();
  if(!word) return;
  const type=s=>{
    reviewKeys=phone();
    input.value=s;input.focus({preventScroll:true});openSearch();
  };
  if(frame===2) annotate(sky.first.id);
  if(frame===3) type(word);
  if(frame===4) choose(example,example.e.aliases[0].name);
  const id=ticket;
  function after(t,fn){ setTimeout(()=>{if(ticket===id) fn();},t); }
  function glide(t,duration,goal) {
    after(t,()=>{
      const start=performance.now(),from={...pose};
      const tick=()=>{
        if(ticket!==id) return;
        const u=reduced()?1:ease((performance.now()-start)/duration);
        navigate(Object.fromEntries(Object.entries(goal).map(([k,n])=>[k,from[k]+(n-from[k])*u])));
        if(u<1) requestAnimationFrame(tick);
      };
      tick();
    });
  }
  if(play==="lookup") {
    const lookup=t=>{
      after(t,()=>type(word.slice(0,2)));
      after(t+230,()=>type(word));
      after(t+570,()=>$("results").querySelector("button")?.click());
      after(t+1630,()=>$("close").click());
    };
    lookup(180);glide(1930,325,{x:(phone()?1:-1)*v.bound});
    lookup(2480);
  }
  if(play==="explore") {
    glide(160,360,{x:v.bound*.64});
    glide(620,660,{x:phone()?12:v.bound*.64,z:depthOf(P,260)});
    glide(1690,820,{z:depthOf(P,274)});
    glide(2720,785,{z:1});
    after(3750,()=>navigate({x:180}));
    after(4130,()=>$("now").click());
  }
}
async function init(){
  book=await new Wiki("../../data").open(series);
  $("book").textContent=book.title;
  await Promise.all(["550 24px 'EB Garamond'","italic 18px 'EB Garamond'","18px 'Old Standard TT'"].map(f=>document.fonts.load(f)));
  try {printer=press($("air"),$("flat"),params.has("flat")||params.has("glbreak"));}
  catch(e){console.warn(String(e));printer=fallback($("air"),$("flat"));}
  const pos=position.get(series);
  bind();
  if(pos!==null) await load(pos,true);
  else {
    ask(true);
    printer.print({w:innerWidth,h:innerHeight,cx:innerWidth*.5,cy:innerHeight*.5,R:Math.min(innerWidth*.53,innerHeight*.48),focus:1,curl:0,zoom:1,project:r=>r*innerHeight*.48},{bands:Array.from({length:5},(_,i)=>({outer:1-i*.184,inner:1-(i+1)*.184}))});
  }
  $("keyboard").innerHTML=[..."qwertyuiop asdfghjkl ⇧zxcvbnm⌫".split(" ").map(s=>[...s]),["123","space","return"]].map(row=>"<div>"+row.map(k=>"<span>"+k+"</span>").join("")+"</div>").join("");
  window.fogExplore={
    project:id=>{const L=targets.get(id);return L?[L.x,L.y,L.c]:null;},
    state:()=>{
      const ends=[...document.querySelectorAll("#evidence .thread")].filter(el=>el.getClientRects().length>0);
      return {pose:{...pose},entry:selected?.id??null,preview,chapter:v?.chapter,limit:sky?.view.pos,bound:v?.bound,
        ties:ends.length,tieEnds:ends.map(el=>el.dataset.to),hits:queryOpen?$("results").childElementCount:null};
    }
  };
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    review();document.documentElement.dataset.cwReady="1";
  }));
}
function problem(e){
  busy=false;console.error(e);$("notice").textContent="Chapter unavailable";$("notice").hidden=false;
}
init().catch(problem);
