import { Wiki,position } from "../../core/wiki.js";
import { href,parseRoute,seriesFromUrl } from "../../core/routes.js";
import { memory,escape,reading,clamp,ease,related } from "./memory.js";
import { search } from "./search.js";
import { layout,field,project } from "./field.js";
import { renderer } from "./optics.js";

const $=id=>document.getElementById(id);
const main=document.querySelector("main"),card=document.querySelector("article"),input=$("query");
const params=new URLSearchParams(location.search),frame=Number(params.get("frame")),play=frame?null:params.get("play");
const series=seriesFromUrl(location.search,position.series() || "lotm");
const motion=matchMedia("(prefers-reduced-motion: reduce)");
const reduced=()=>motion.matches || params.get("motion")==="reduce";
const samples=[],timing=params.has("timing");
let wiki=new Wiki("../../data"),book,sky=null,entry=null,via=null,mode="facts",asking=false,busy=false;
let hits=null,results=[],plan,scene,draw,lastTime,raf,demo=0,drag,eye=[0,0],labels=[];
let featured=null,pendingScroll,flight;
const now=()=>performance.now();
const notice=(s="")=>{ $("notice").textContent=s;$("notice").hidden=!s; };
const flat=()=>{
  if(!scene)return;
  const {w,h,positions,paths}=scene;
  const xy=p=>project(p,eye,w,h);
  let svg=paths.map(({path})=>'<polyline points="'+path.map(p=>xy(p).join(",")).join(" ")+'" stroke="#fcbc69" opacity=".72"/>').join("");
  for(const [id,p] of positions){
    const [x,y]=xy(p),node=plan.nodes.get(id);
    svg+='<circle cx="'+x+'" cy="'+y+'" r="'+clamp(node.size*h/p[2],1,9)+'" fill="'+(node.warm>.5?'#ffd598':'#bcecff')+'" opacity="'+clamp(node.power*.57)+'"/>';
  }
  if(asking){
    // The chapter question still sits inside the aperture without a GPU.
    // Project only the two continuous rims. No story nodes on a first visit.
    for(const rim of scene.rims){
      const line=rim.map(p=>xy(p).join(",")).join(" ");
      svg+='<polyline points="'+line+'" stroke="#ffdc9f" opacity=".81"/>';
    }
    svg='<defs><filter id="airNoise"><feTurbulence type="fractalNoise" baseFrequency=".006 .012" numOctaves="4"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .77  0 0 0 0 .87  1.1 0 0 0 -.39"/></filter></defs><rect width="100%" height="100%" filter="url(#airNoise)"/>'+svg;
  }
  $("flat").innerHTML=svg;
};
function fail(reason) {
  draw=null;
  $("air").hidden=true;
  $("flat").removeAttribute("hidden");
  document.documentElement.dataset.flat="1";
  console.warn("Volume unavailable",String(reason));
  flat();
}
function placeLabels(){
  const {w,h,phone}=plan;
  const ox=main.getBoundingClientRect().left,oy=main.getBoundingClientRect().top;
  const rects=[];
  function cover(el,pad) {
    if(!el.offsetWidth)return;
    const r=el.getBoundingClientRect();
    rects.push([r.x-ox,r.y-oy,r.width,r.height,pad]);
  }
  cover($("title"),phone?27:48);cover($("chapter"),28);cover($("gap"),20);cover($("ask"),24);
  cover($("lookup"),0);
  if(!card.hidden)cover(card,0);
  for(const {el,n,side,index} of labels){
    const point=scene.positions.get(n.id);
    if(!point){el.style.visibility="hidden";continue;}
    const [x,y]=project(point,eye,w,h);
    const a=el.offsetWidth,b=el.offsetHeight;
    let dx=clamp(x-a/2,12,w-a-12),dy=y-b/2;
    const space=phone?15:21;
    if(side==="above")dy=y-b-space;
    if(side==="below")dy=y+space;
    if(side==="left")dx=x-a-space;
    if(side==="right")dx=x+space;
    if(dx<5 || dx+a>w-5 || dy<5 || dy+b>h-5 ||
       rects.some(([l,t,width,height])=>dx<l+width+2&&dx+a>l-2&&dy<t+height+2&&dy+b>t-2)){
      el.style.visibility="hidden";continue;
    }
    el.style.visibility="visible";
    el.style.transform="translate("+dx.toFixed(1)+"px,"+dy.toFixed(1)+"px)";
    rects.push([dx,dy,a,b,phone?13:index===0?28:19]);
  }
  return rects;
}
function paint(moving=false,from=null,t=1,reveal=1){
  if(busy||!plan)return;
  const start=now();
  scene=field(plan,{from,t,reveal,eye,moving});
  scene.rects=placeLabels();
  scene.delta=start-lastTime;
  lastTime=start;
  if(draw) {
    try {
      const m=draw(scene,moving);
      if(timing)samples.push({...m,frameMs:now()-start});
    } catch(e){fail(e);}
  } else flat();
}

function arrange() {
  const w=main.clientWidth,h=main.clientHeight;
  plan=layout(sky,w,h,{entry:hits?null:entry,via:featured ?? via,matches:hits,asking});
  labels=[];
  $("labels").replaceChildren();
  for(const {n,side,index} of plan.labels) {
    if(plan.phone && plan.entry && !index)continue;
    const el=document.createElement("button");
    el.className="name "+side+(!index?" primary":"")+(n.e.name.length>18?" long":"");
    const tie=entry && !hits && entry.links.get(n.id)?.at(-1);
    const spelling=hits && results.find(r=>r.pages.includes(n))?.name;
    const caption=spelling && spelling!==n.e.name ? spelling :
      tie?"Linked in "+tie.chapter:(index===0?"Last mentioned in ":"Last in ")+n.e.lastSeen;
    el.innerHTML=escape(n.e.name)+"<i>"+caption+"</i>";
    el.onclick=()=>choose(n);
    $("labels").append(el);
    labels.push({n,el,side,index});
  }
}

function read(){
  featured=null;
  const n=entry;
  card.hidden=!n || asking || !!hits;
  if(card.hidden){$("read").replaceChildren();return;}
  const {e}=n;
  const alias=e.aliases.length?'<p class="alias">'+(e.nameSince && e.aliases.length===1?"First known as ":"Also known as ")+e.aliases.map(a=>escape(a.name)).join(", ")+'</p>':"";
  const title='<h1>'+escape(e.name)+'</h1>'+alias+
    '<div class="dates"><span>First in chapter <em>'+e.intro+'</em></span><span>Last in chapter <em>'+e.lastSeen+'</em></span></div>';
  const heading=mode==="facts"?"":'<h2>'+(mode==="ties"?"Connections":"Story so far")+'</h2>';
  $("read").dataset.mode=mode;
  $("read").innerHTML=title+heading+reading(sky,n,mode,via);
  $("read").scrollTop=0;
  if(mode==="ties")featured=sky.byId.get($("read").querySelector(".tie")?.dataset.to);
  $("story").textContent=mode==="story"?"Latest facts":"Story so far";
  $("ties").hidden=!n.links.size;
  $("ties").textContent=mode==="ties"?"Latest facts":n.links.size+(n.links.size===1?" tie":" ties");
}
function compose() {
  document.body.classList.toggle("selected",!!entry && !hits && !asking);
  document.body.classList.toggle("finding",!!hits);
  document.body.classList.toggle("asking",asking);
  $("ask").hidden=!asking;
  $("cancel").hidden=!sky;
  $("chapter").hidden=asking;
  $("lookup").hidden=asking;
  $("results").hidden=$("dismiss").hidden=!hits;
  $("gap").hidden=asking || !sky?.gap;
  if(sky){
    $("chapter").querySelector("strong").textContent=sky.view.pos;
    $("guide").textContent=sky.list.length+" lights. Older mentions lie deeper. Tap a light to read.";
    $("gap").textContent=(sky.latest<sky.view.pos?"Wiki through "+sky.latest+". ":"")+sky.gap+" not written yet";
  }
  read();arrange();
}
function stop(){
  cancelAnimationFrame(raf);flight=null;
  drag=null;
}
function travel(from,duration,delay=0) {
  stop();
  if(reduced() || !duration || !draw){paint();return;}
  const start=now();
  const go=()=>{
    const u=clamp((now()-start)/duration);
    if(u===1||reduced()){flight=null;paint();return;}
    paint(true,from,ease(u*1.23),clamp((u-delay)/(1-delay)));
    raf=requestAnimationFrame(go);
  };
  flight=go;
  go();
}
function leaveSearch(){
  hits=null;results=[];input.value="";input.blur();
  $("results").replaceChildren();
  resizeViewport();
}
function choose(n,duration=760,previous=entry) {
  if(busy || !sky)return;
  const old=plan;
  via=n && n!==previous && n.links.has(previous?.id) && !hits?previous:null;
  entry=n; mode="facts";
  eye=[0,0];notice();
  leaveSearch();
  history.replaceState(null,"",entry?href.entity(entry.id):href.recap());
  compose();
  travel(old,duration,.24);
}
function displayResults(){
  const text=input.value.trim();
  results=search(sky.index,text);
  hits=text?results.flatMap(r=>r.pages):[];
  $("results").innerHTML=results.map(({name,pages})=>
    '<section>'+(pages.length>1?'<p>'+escape(name)+' appears on '+pages.length+' pages</p>':"")+
    pages.map(({e,id})=>'<button data-id="'+escape(id)+'"><em>Ch. '+e.lastSeen+'</em><strong>'+escape(e.name)+'</strong>'+
      (e.name!==name?'<small>'+escape(name)+'</small>':pages.length>1?'<small>'+escape(e.type)+', first in chapter '+e.intro+'</small>':"")+'</button>').join("")+'</section>'
  ).join("")||"<p>No match through chapter "+sky.view.pos+".</p>";
  $("results").scrollTop=0;
}
function lookup(quick=true) {
  if(busy||!sky||asking)return;
  stop();eye=[0,0];notice();
  displayResults();compose();
  paint(quick);
  if(quick){
    const start=now();
    function settle(){if(now()-start>165)paint();else raf=requestAnimationFrame(settle);}
    raf=requestAnimationFrame(settle);
  }
}
function dismiss(){
  stop();leaveSearch();compose();paint();
}
function ask(on) {
  stop();notice();leaveSearch();
  asking=on;eye=[0,0];$("num").value=sky?.view.pos ?? "";
  compose();paint();
  if(on && sky){$("num").focus({preventScroll:true});$("num").select();}
}
function showMode(to,duration=1250){
  if(!entry || busy)return;
  mode=mode===to?"facts":to;
  read();
  arrange();
  if(mode==="ties")travel(null,duration);
  else {stop();paint();}
}
// Keep the end of a long connection list in the scene as it is read.
// Touching its text always goes straight to the other page.
function feature(button){
  if(mode!=="ties"||busy||hits||asking||!button||!entry)return;
  const next=sky.byId.get(button.dataset.to);
  if(!next || next===featured || !entry.links.has(next.id))return;
  const from=plan;
  featured=next;
  arrange();travel(from,330);
}
function seeTie(){
  clearTimeout(pendingScroll);
  pendingScroll=setTimeout(()=>{
    if(mode!=="ties"||busy||hits||asking)return;
    const r=$("read").getBoundingClientRect();
    const el=document.elementFromPoint(r.left+r.width*.5,r.top+r.height*.34);
    feature(el?.closest(".tie"));
  },100);
}
function route(){
  if(!sky || busy)return;
  const r=parseRoute(location.hash);
  if(r.name==="entity"){
    const n=sky.byId.get(r.id);
    if(n)choose(n,0,null);
    else {choose(null,0);notice("No entry for that name at this chapter.");}
  } else choose(null,0);
}
function clearView(){
  // A rewind synchronously removes text, hit targets and the higher framebuffer.
  main.style.visibility="hidden";
  for(const id of ["read","labels","results","guide","gap","ties","flat","chapter"]){
    if(id==="chapter") $(id).querySelector("strong").textContent="";
    else $(id).replaceChildren();
  }
  plan=scene=sky=entry=via=featured=null;
  labels=[];
  $("air").width=$("air").width;
  history.replaceState(null,"",href.recap());
}
async function load(n,save,duration=1290){
  if(busy)return;
  busy=true;
  stop();notice();leaveSearch();
  $("num").blur();
  const first=!sky, rewind=sky && n<sky.view.pos;
  const selected=entry?.id, last=via?.id;
  const prior=sky && new Map([...plan.nodes].map(([id,{point,power,size,warm,kind}])=>[id,{point,power,size,warm,kind}]));
  const old=sky && {camera:plan.camera,phase:plan.phase,entry:!!entry};
  if(rewind)clearView();
  if(save)position.set(series,n);
  if(rewind) {
    wiki=new Wiki("../../data");
    await wiki.open(series);
  }
  sky=memory(await wiki.at(n),book);
  entry=sky.byId.get(selected) ?? null;
  via=entry?.links.has(last)?sky.byId.get(last):null;
  if(!entry || mode==="ties"&&!entry.links.size)mode="facts";
  asking=false;eye=[0,0];busy=false;
  compose();
  if(first) route();
  else {
    history.replaceState(null,"",entry?href.entity(entry.id):href.recap());
    old.nodes=new Map([...prior].filter(([id])=>sky.byId.has(id)));
    travel(old,duration);
  }
  main.style.visibility="";
}

function resizeViewport(){
  const v=window.visualViewport;
  if(v && v.scale===1){
    main.style.top=v.offsetTop+"px";
    main.style.height=v.height+"px";
    $("results").style.maxHeight=(v.height*(innerWidth<760?(v.height<590?.45:.385):.63))+"px";
  }
}
function resize(){
  if(busy)return;
  const h=main.clientHeight,w=main.clientWidth;
  resizeViewport();
  if(!plan || (plan.w===w && plan.h===main.clientHeight && h===main.clientHeight))return;
  if(flight)arrange();
  else {stop();arrange();paint();}
}
function bind(){
  $("chapter").onclick=()=>ask(true);
  $("cancel").onclick=()=>ask(false);
  $("num").max=book.last_chapter;
  for(const [id,by] of [["minus",-1],["plus",1]])$(id).onclick=()=>{
    $("num").value=clamp(Number($("num").value)+by,1,book.last_chapter);
  };
  $("ask").onsubmit=e=>{
    e.preventDefault();
    const n=$("num").valueAsNumber;
    if(Number.isInteger(n)&&n>=1&&n<=book.last_chapter)load(n,true).catch(problem);
  };
  $("story").onclick=()=>showMode("story");
  $("ties").onclick=()=>showMode("ties");
  $("close").onclick=()=>choose(null);
  $("read").onscroll=seeTie;
  $("read").onfocusin=e=>feature(e.target.closest(".tie"));
  $("read").onpointerover=e=>{if(e.pointerType==="mouse")feature(e.target.closest(".tie"));};
  $("read").onclick=e=>{
    const button=e.target.closest("button[data-to]");
    if(button)choose(sky.byId.get(button.dataset.to));
  };
  $("bar").onclick=e=>{if(!e.target.closest("button"))input.focus({preventScroll:true});};
  input.onfocus=()=>{if(!hits)lookup();};
  input.oninput=()=>lookup();
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==="Enter" && results[0]?.pages.length===1)choose(results[0].pages[0]);
    else if(e.key==="ArrowDown" || e.key==="Enter")$("results").querySelector("button")?.focus();
  };
  $("results").onclick=e=>{
    const button=e.target.closest("button[data-id]");
    if(button)choose(sky.byId.get(button.dataset.id));
  };
  $("results").onkeydown=e=>{
    if(!["ArrowDown","ArrowUp"].includes(e.key))return;
    e.preventDefault();
    const list=[...$("results").querySelectorAll("button")];
    const i=list.indexOf(e.target)+(e.key==="ArrowDown"?1:-1);
    if(i<0)input.focus();else list[i]?.focus();
  };
  $("dismiss").onclick=dismiss;
  main.onpointerdown=e=>{
    if(busy||!sky||!e.isPrimary||asking||e.target.closest("button,input,article,aside,form"))return;
    stop();drag={x:e.clientX,y:e.clientY,eye,moved:false};
    main.setPointerCapture(e.pointerId);
  };
  main.onpointermove=e=>{
    if(!drag||!e.isPrimary)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)<6 && !drag.moved)return;
    drag.moved=true;
    if(reduced())return;
    eye=[clamp(drag.eye[0]-dx*.00083,-.094,.094),clamp(drag.eye[1]-dy*.00054,-.059,.059)];
    cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>paint(true));
  };
  main.onpointerup=e=>{
    if(!drag||!e.isPrimary)return;
    const moved=drag.moved;stop();
    if(moved){paint();return;}
    const {x,y}=main.getBoundingClientRect();
    const dist=p=>{
      const [a,b]=project(p,eye,scene.w,scene.h);
      return Math.hypot(e.clientX-x-a,e.clientY-y-b);
    };
    let nearest=null,radius=22;
    // Reserve the full hit disc around a labelled star, even in a dense field.
    for(const {n} of plan.labels){
      const p=scene.positions.get(n.id);
      if(p && dist(p)<=radius){radius=dist(p);nearest=n;}
    }
    if(nearest)return choose(nearest);
    for(const [id,p] of scene.positions){
      if(hits && !hits.includes(sky.byId.get(id))) continue;
      const d=dist(p);
      if(d<=radius){radius=d;nearest=sky.byId.get(id);}
    }
    if(nearest)return choose(nearest);
    if(hits)return dismiss();
    for(const {path,b} of scene.paths)if(path.some(p=>dist(p)<=22))return choose(b);
    paint();
  };
  main.onpointercancel=()=>{if(drag){stop();paint();}};
  addEventListener("resize",resize);
  window.visualViewport?.addEventListener("resize",resize);
  window.visualViewport?.addEventListener("scroll",resize);
  addEventListener("hashchange",route);
  addEventListener("keydown",e=>{
    if(!sky||busy)return;
    if(e.key==="Escape"){
      if(asking)ask(false);
      else if(hits)dismiss();
      else if(entry)choose(null);
      else notice();
    }
    if(e.key==="/" && !asking && e.target!==input && !e.ctrlKey && !e.metaKey){
      e.preventDefault();input.focus({preventScroll:true});
    }
  });
  for(const name of ["pointerdown","keydown","input"])addEventListener(name,()=>demo++,true);
}

function example(){
  // Earliest renamed character. Both the query and the destination come from the view.
  return [...sky.byId.values()].find(n=>n.e.type==="character" && n.e.nameSince && n.e.aliases.length) ?? sky.first;
}
function stage(n){
  if(!n)return;
  if(frame===2){ input.value=(n.e.aliases[0]?.name ?? n.e.name).slice(0,4);displayResults(); }
  if(frame>=3||play==="ties")entry=n;
  if(frame===4){
    const next=related(sky,n).find(r=>r.n.e.type==="character")?.n;
    if(next){via=n;entry=next;}
  }
}
function run(n){
  const ticket=demo;
  const after=(ms,f)=>setTimeout(()=>{if(ticket===demo)f();},reduced()?0:ms);
  if(play==="lookup"){
    const alias=n.e.aliases[0]?.name ?? n.e.name;
    for(const [i,ms] of [160,345,555].entries()){
      after(ms,()=>{input.value=alias.slice(0,[2,4,Math.min(9,alias.length)][i]);lookup();});
    }
    after(960,()=>choose(n,1200));
  }
  if(play==="ties")showMode("ties",2060);
  if(play==="rewind")after(295,()=>load(Math.min(12,sky.view.pos),false,1740).catch(problem));
}
async function init(){
  const fonts=Promise.all(["400 32px Newsreader","italic 400 19px Newsreader"].map(f=>document.fonts.load(f)));
  book=await wiki.open(series);
  $("book").textContent=book.title;
  const saved=position.get(series);
  if(saved!==null)sky=memory(await wiki.at(saved),book);
  else asking=true;
  await fonts;
  resizeViewport();bind();
  if(timing)window.fogTimings=samples;
  try {draw=renderer($("air"),fail,params);}catch(e){fail(e);}
  if(!draw && !$("air").hidden)fail("WebGL2 unavailable");
  const n=sky && example();
  stage(n);
  if(!frame&&!play&&sky)route();
  else {compose();paint();}
  requestAnimationFrame(()=>{
    document.documentElement.dataset.cwReady="1";
    if(play&&n)run(n);
  });
}
function problem(e){
  console.error(e);busy=false;main.style.visibility="";
  notice("Could not open these chapters. Please reload.");
}
init().catch(problem);
