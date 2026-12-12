import { Wiki, position } from "../../core/wiki.js";
import { href, parseRoute, seriesFromUrl } from "../../core/routes.js";
import { memory, pairing, reading, escape, ident, words, correction, mix, clamp, ease } from "./memory.js";
import { anchors, field, project } from "./field.js";
import { renderer } from "./optics.js";

const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const series=seriesFromUrl(location.search,position.series() || "lotm");
const frame=Number(query.get("frame")), play=frame?null:query.get("play");
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches || query.get("motion")==="reduce";
const panel=$("panel");
let wiki=new Wiki("../../data"),book,sky,pair={ends:[]},earlier=null,before=null;
let mode="",entry=null,past=0,advance=1,eye=[0,0],turn=0,epoch=0;
let scene,draw,drag,queued=0,lastTime,rects=[],focusLabels=[],busy=false;
let ink={key:"",font:"16px Newsreader",lines:[]};
const timings=[];
const mobile=()=>innerWidth<760;
const now=()=>performance.now();
function note(message=""){
  $("message").textContent=message;
  $("message").hidden=!message;
}
function failure(reason) {
  draw=null;
  $("air").hidden=true;
  $("still").removeAttribute("hidden");
  document.documentElement.dataset.flat="1";
  console.warn("Volume unavailable",reason);
  if(scene) flat(scene);
}
function flat(s) {
  const {points,w,h}=s;
  let markup="";
  for(let i=0;i<points.length;i+=10) {
    if(points[i+9]===1 && i%30!==0) continue;
    const [x,y]=project(points.slice(i,i+3),eye,w,h),r=points[i+6]*h/points[i+2];
    const opacity=clamp(points[i+7]*(points[i+9]===1 ? .45:1));
    if(opacity<.04 || rects.some(([l,t,a,b])=>x>l&&x<l+a&&y>t&&y<t+b)) continue;
    markup+='<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+Math.max(.75,r).toFixed(1)+'" fill="'+(points[i+8]>.5?"#ffda9e":"#bfe9ff")+'" opacity="'+opacity.toFixed(2)+'"/>';
  }
  $("still").innerHTML=markup;
}
function writeLabel(n,style,where,small,action){
  if(!n) return;
  const el=document.createElement("button");
  el.className="name "+style;
  if(n.e.name.length>24) el.classList.add("long");
  el.innerHTML=escape(n.e.name)+"<i>"+escape(small)+"</i>";
  el.onclick=action;
  $("names").append(el);
  focusLabels.push({el,n,where,style});
}
function labels() {
  focusLabels=[];
  $("names").replaceChildren();
  if(!sky || !$("set").hidden) return;
  const pins=anchors(innerWidth,innerHeight),{a,b,ends}=pair;
  if(!a) return;
  if(b) writeLabel(b,"far","above","Last mentioned in "+b.e.lastSeen,()=>openEntry(b));
  if(earlier && past>.65) {
    const then=earlier.byId.get(b.id),other=earlier.byId.get(a.id);
    writeLabel(then,"then","right","Chapter "+earlier.view.pos+" · "+earlier.list.length+" lights",()=>openEntry(b));
    writeLabel(other,"then","left","Chapter "+earlier.view.pos,()=>openEntry(a));
  } else if(past<.36){
    pins.ends.forEach((p,i)=>{
      const n=ends[i];
      if(!n) return;
      const pages=a.links.get(n.id),f=pages.at(-1);
      writeLabel(n,"branch",mobile()?"left":i===0?"above":"below","Linked in "+f.chapter,()=>select(a,n,f));
    });
  }
}
// Rebuild an approximate silhouette from the actual line breaks of the DOM sentence.
// It is only used as a gobo. The visible text stays selectable.
function typeset(){
  const el=$("sentence"),lines=[];
  if(!el?.offsetWidth || panel.open || !$("set").hidden) {
    ink={key:"empty",lines,font:"16px Newsreader"};
    return;
  }
  const css=getComputedStyle(el),key=[epoch,innerWidth,innerHeight,pair.f.id,css.fontSize,$("line").scrollTop].join("/");
  if(ink.key===key) return;
  const text=el.firstChild;
  if(text?.nodeType===3) {
    const range=document.createRange();
    const bounds=$("line").getBoundingClientRect();
    let prev;
    for(let i=0;i<text.length;i++) {
      range.setStart(text,i); range.setEnd(text,i+1);
      const r=range.getBoundingClientRect();
      if(r.top<bounds.top-5 || r.bottom>bounds.bottom+6) continue;
      if(!prev || Math.abs(r.y-prev.y)>1) lines.push(["",r.x,r.y+.81*parseFloat(css.fontSize)]);
      lines.at(-1)[0]+=text.data[i];
      prev=r;
    }
  }
  ink={key,lines,font:css.fontSize+" Newsreader"};
}
function measure(){
  const w=innerWidth,h=innerHeight,phone=mobile(),pins=anchors(w,h);
  const left=phone?21:w*.114;
  const labelHeight=$("near").offsetHeight;
  const y=Math.min(pins.a[1]*h+(phone?22:28),document.querySelector("footer").getBoundingClientRect().top-labelHeight-6);
  $("near").style.left=left+"px";
  $("near").style.top=y+"px";
  const reserve=[];
  const box=(el,pad)=>{
    if(!el || !el.offsetWidth) return;
    const r=el.getBoundingClientRect();
    reserve.push([r.x,r.y,r.width,r.height,pad]);
  };
  box($("mast"),54);box($("bookmark"),35); box($("gap"),30); box($("nav"),32);
  // Reserve the actual lines instead of a solid box around the entire passage.
  const lineBox=el=>{
    if(!el?.offsetWidth) return;
    const range=document.createRange();
    range.selectNodeContents(el);
    const bounds=$("line").getBoundingClientRect();
    for(const r of range.getClientRects()){
      if(r.bottom<bounds.top || r.top>bounds.bottom) continue;
      reserve.push([r.left-3,r.top,r.width+6,r.height,phone?26:47]);
    }
  };
  lineBox($("when")); lineBox($("sentence"));
  for(const id of ["prev","look","next"]) if(!$(id).disabled) box($(id),phone?22:33);
  box($("set"),44);
  const central=$("leaf").getBoundingClientRect();
  box($("anchor"),26);box($("stamp"),30);box($("latest"),34);
  for(const {el,where,style,n} of focusLabels){
    const source=style==="then"?scene.oldPositions:scene.positions;
    const xyz=source.get(n.id);
    if(!xyz){ el.style.visibility="hidden"; continue; }
    const [x,y]=project(xyz,eye,w,h);
    const a=el.offsetWidth,b=el.offsetHeight;
    const l=where==="right"?x+20:where==="left"?x-a-20:x-a/2;
    const t=where==="above"?y-b-19:where==="below"?y+18:y-b/2;
    el.style.left=clamp(l,14,w-a-14)+"px";
    el.style.top=(style==="far"?Math.max(t,document.querySelector("header").getBoundingClientRect().bottom+5):t)+"px";
    el.style.visibility="visible";
    const r=el.getBoundingClientRect();
    const intersects=central.height && r.top<central.bottom && r.bottom>central.top && r.left<central.right && r.right>central.left;
    if(style!=="far" && (intersects || reserve.some(([l,t,a,b])=>r.left<l+a && r.right>l && r.top<t+b && r.bottom>t))){
      el.style.visibility="hidden";
    } else box(el,21);
  }
  rects=panel.open?[]:reserve;
}
function paint(moving=false){
  if(busy && !sky) return;
  const t=now();
  scene=field({sky,pair,earlier,past,w:innerWidth,h:innerHeight,before,advance,intro:!sky,read:panel.open});
  measure();
  typeset();
  scene.ink=ink;
  scene.rects=rects;
  scene.eye=eye;
  scene.delta=t-lastTime;
  lastTime=t;
  if(draw) {
    try {
      const m=draw(scene,moving);
      if(query.has("timing")) timings.push({...m,t,frameMs:now()-t});
    } catch(e) {failure(e);}
  } else flat(scene);
}
function controls(){
  const f=pair.f;
  if(!f) return;
  $("look").hidden=f.chapter===sky.latest;
  $("look").textContent=past>.5?"Back to chapter "+sky.view.pos:"Look into chapter "+f.chapter;
  $("look").classList.toggle("back",past>.5);
}
function compose(){
  const {a,b,f,pages,index}=pair;
  $("bookmark").hidden=!sky || !$("set").hidden;
  $("sky").hidden=!sky || !$("set").hidden;
  document.body.classList.toggle("asking",!$("set").hidden);
  if(!sky) return;
  const pos=sky.view.pos;
  $("bookmark").innerHTML='<span>Read through</span><b>'+pos+'</b>';
  $("lede").innerHTML=sky.list.length+" lights. <span>Older mentions lie deeper.</span>";
  $("gap").textContent=(sky.latest<pos?"Wiki through "+sky.latest+". ":"")+(sky.gap?sky.gap+" not written yet":"");
  $("leaf").hidden=!f;
  $("near").hidden=!a;
  $("ties").hidden=!a?.links.size;
  if(a){
    $("ties").querySelector("span").textContent=a.links.size+(a.links.size===1?" connection":" connections");
    const latest=a.e.facts.at(-1) ?? a.e.mentions.at(-1);
    const dated=latest && latest.chapter!==a.e.lastSeen ? "Chapter "+latest.chapter+" · " : "";
    $("near").innerHTML='<button id="anchor">'+escape(a.e.name)+'</button><p class="stamp" id="stamp">Last mentioned in chapter '+a.e.lastSeen+'</p>'+
      (latest?'<p id="latest">'+dated+words(latest,sky.view)+correction(latest,sky.view)+'</p>':"");
    $("anchor").onclick=()=>openEntry(a);
    $("anchor").classList.toggle("long",a.e.name.length>17);
    if($("latest")) $("latest").hidden=$("latest").offsetHeight>innerHeight*.105;
  }
  if(f){
    const when=index===0?"First linked in chapter "+f.chapter:"Chapter "+f.chapter+" · Fact "+(index+1)+" of "+pages.length;
    $("line").innerHTML='<p id="when">'+when+'</p><p id="sentence">'+words(f,sky.view)+correction(f,sky.view)+'</p>';
    $("sentence").classList.toggle("long",$("sentence").textContent.length>110);
    $("line").scrollTop=0;
    $("line").classList.toggle("scroll",$("line").scrollHeight>$("line").clientHeight+2);
    $("prev").disabled=index===0;
    $("next").disabled=index===pages.length-1;
    controls();
    $("controls").hidden=$("look").hidden && pages.length===1;
  }
  labels();
}
function stop(){
  turn++;
  cancelAnimationFrame(queued);
  queued=0;
  drag=null;before=null;advance=1;
}
function animate(duration,step,end=()=>{}){
  const ticket=++turn,start=now();
  function go(){
    if(ticket!==turn) return;
    const t=reduced?1:clamp((now()-start)/duration);
    step(ease(t));
    if(t<1) requestAnimationFrame(go);
    else end();
  }
  if(reduced) go(); else requestAnimationFrame(go);
}
async function oldSky(){
  if(!pair.f || earlier || pair.f.chapter===sky.latest) return;
  const id=pair.f.id,version=epoch;
  const v=await wiki.at(pair.f.chapter);
  if(epoch===version && pair.f?.id===id) earlier=memory(v,book);
}
function exposure(p){
  const was=past;
  past=clamp(p);
  if((was>.65)!==(past>.65) || (was<.36)!==(past<.36)) labels();
  controls();
}
async function look(to=past>.5?0:1,duration=1850){
  if(!pair.f || busy || pair.f.chapter===sky.latest) return;
  stop();
  const id=turn;
  if(to) await oldSky();
  if(id!==turn || (to && !earlier)) return;
  const x=past;
  animate(duration,t=>{
    exposure(mix(x,to,t));
    paint(t<1);
  });
}
function select(a,b,f){
  stop();
  closePanel(false);
  earlier=null;past=0;eye=[0,0];
  pair=pairing(sky,a,b,f);
  compose();paint();
}
function leaf(dir){
  const f=pair.pages?.[pair.index+dir];
  if(f) select(pair.a,pair.b,f);
}
function chapter(on){
  stop();
  note();
  $("set").hidden=!on;
  $("cancel").hidden=!sky;
  $("explain").hidden=!!sky;
  $("num").value=sky?.view.pos ?? "";
  compose();paint();
  if(on && sky){ $("num").focus(); $("num").select(); }
}
async function load(n,save,fly=true){
  const version=++epoch;
  busy=true;
  stop();
  note();
  closePanel(false);
  const rewind=sky && n<sky.view.pos;
  earlier=null;past=0;eye=[0,0];
  const requested=save && !sky && parseRoute(location.hash).name==="entity";
  if(save){
    if(!requested) history.replaceState(null,"",href.recap());
    position.set(series,n);
  }
  if(rewind) {
    // Throw out the entire higher view synchronously, including hidden search and text.
    sky=null;pair={ends:[]};scene=null;focusLabels=[];
    for(const id of ["line","near","names","content","lede","gap","look","bookmark","still"]) $(id).replaceChildren();
    document.body.style.visibility="hidden";
    wiki=new Wiki("../../data");
    await wiki.open(series);
  }
  const v=await wiki.at(n);
  if(version!==epoch) return;
  const next=memory(v,book);
  const travel=fly && sky && !reduced && next.ages.size>sky.ages.size;
  if(travel){
    before=sky;
    const p=anchors(innerWidth,innerHeight);
    before.pins=new Map([[pair.a?.id,p.a],[pair.b?.id,p.b],...pair.ends.slice(0,p.ends.length).map((n,i)=>[n.id,p.ends[i]])]);
    advance=0;
  }
  // Passing unwritten chapters preserves the chosen tie as well as its depth.
  const unchanged=sky && next.latest===sky.latest && pair.a;
  pair=unchanged ? pairing(next,next.byId.get(pair.a.id),next.byId.get(pair.b?.id),next.view.facts.get(pair.f?.id)) : pairing(next);
  sky=next;busy=false;
  $("set").hidden=true;
  compose();
  if(travel){
    animate(2220,t=>{advance=t;paint(t<1);},()=>{before=null;});
  } else if(fly) paint();
  document.body.style.visibility="";
  if(requested) route();
}
function closePanel(redraw=true){
  if(!panel.open) return;
  panel.close();entry=null;mode="";
  $("content").replaceChildren();
  history.replaceState(null,"",href.recap());
  if(redraw) paint();
}
function showPanel(type,html){
  stop();
  mode=type;
  $("content").innerHTML=html;
  $("content").firstElementChild.id="heading";
  if(entry) $("content").insertAdjacentHTML("afterbegin",'<p class="at">Read through chapter '+sky.view.pos+(sky.gap?" · "+sky.gap+" not written yet":"")+'</p>');
  $("story").hidden=!entry;
  $("linked").hidden=!entry?.links.size;
  $("story").textContent=type==="story"?"Latest facts":"Story so far";
  const open=panel.open;
  if(!open) panel.showModal();
  $("content").scrollTop=0;
  $("content").focus({preventScroll:true});
  if(!open) paint();
}
function openEntry(n,story=false){
  entry=n;
  history.replaceState(null,"",href.entity(n.id));
  showPanel(story?"story":"entry",reading(sky,n,story));
  if(story){
    const target=$("content").querySelector("h3:last-of-type");
    if(target) $("content").scrollTop=target.offsetTop-95;
  }
}
function list(base=null){
  entry=null;
  history.replaceState(null,"",href.recap());
  showPanel(base?"ties":"find",'<h1>'+(base?escape(base.e.name):"Find a name")+'</h1><p class="when">'+
    (base?"Connections through chapter ":"Read through chapter ")+sky.view.pos+
    '</p><input id="q" type="search" aria-label="Name or alias" placeholder="Name or alias" autocomplete="off"><div id="results"></div>');
  const pool=base ? sky.list.filter(n=>base.links.has(n.id)) : [pair.a,...sky.list.filter(n=>n!==pair.a)].filter(Boolean);
  function matches(){
    const text=$("q").value.trim().toLowerCase();
    const found=pool.filter(({e})=>[e.name,...e.aliases.map(a=>a.name)].some(s=>s.toLowerCase().includes(text)));
    $("results").innerHTML=found.map(({id,e})=>{
      const f=base?base.links.get(id).at(-1):ident(e);
      return '<button data-key="'+escape(id)+'">'+escape(e.name)+' <i>'+(base?"Linked in "+f.chapter:"Last in "+e.lastSeen)+'</i>'+
        (f?'<span>'+words(f,sky.view)+correction(f,sky.view)+'</span>':"")+'</button>';
    }).join("") || "<p>No match in these chapters.</p>";
  }
  $("q").oninput=matches;
  $("q").onkeydown=e=>{if(e.key==="Enter") $("results").querySelector("button")?.click();};
  $("results").onclick=e=>{
    const btn=e.target.closest("button");
    if(!btn) return;
    const n=sky.byId.get(btn.dataset.key);
    if(base) select(base,n,base.links.get(n.id).at(-1));
    else openEntry(n);
  };
  matches();
  $("q").focus({preventScroll:true});
}
function route(){
  if(!sky || busy) return;
  const r=parseRoute(location.hash);
  if(r.name==="entity") {
    const n=sky.byId.get(r.id);
    if(n) openEntry(n); else note("No entry for that name at your chapter.");
  } else closePanel();
}


function bind(){
  $("bookmark").onclick=()=>chapter(true);
  $("cancel").onclick=()=>chapter(false);
  $("minus").onclick=()=>{$("num").value=clamp(Number($("num").value)-1,1,book.last_chapter);};
  $("plus").onclick=()=>{$("num").value=clamp(Number($("num").value)+1,1,book.last_chapter);};
  $("num").max=book.last_chapter;
  $("set").onsubmit=e=>{
    e.preventDefault();
    const n=$("num").valueAsNumber;
    if(!busy && Number.isInteger(n) && n>=1 && n<=book.last_chapter) load(n,true).catch(problem);
  };
  $("prev").onclick=()=>leaf(-1);
  $("next").onclick=()=>leaf(1);
  $("look").onclick=()=>look();
  $("line").onscroll=()=>{
    if(queued || !sky || busy || panel.open || !$("line").classList.contains("scroll")) return;
    queued=requestAnimationFrame(()=>{queued=0;paint();});
  };
  $("find").onclick=()=>list();
  $("ties").onclick=()=>list(pair.a);
  $("close").onclick=()=>closePanel();
  $("story").onclick=()=>openEntry(entry,mode!=="story");
  $("linked").onclick=()=>list(entry);
  panel.oncancel=e=>{e.preventDefault(); closePanel();};
  panel.onclick=e=>{ if(e.clientX>panel.getBoundingClientRect().right) closePanel(); };
  addEventListener("hashchange",route);
  addEventListener("keydown",e=>{
    if(panel.open || busy || !sky) return;
    if(e.key==="Escape"){
      if(!$("set").hidden) chapter(false);
      else if(past) look(0);
      else note();
    }
    if(!$("set").hidden) return;
    if(e.key==="/"){e.preventDefault();list();}
    if(e.key==="ArrowLeft") leaf(-1);
    if(e.key==="ArrowRight") leaf(1);
  });
  const main=document.querySelector("main");
  main.onpointerdown=e=>{
    if(!sky || busy || !e.isPrimary || !$("set").hidden || e.target.closest("button, input, .scroll")) return;
    stop();note();
    drag={x:e.clientX,y:e.clientY,p:past,eye,leaf:!!e.target.closest("#leaf"),moved:false};
    main.setPointerCapture(e.pointerId);
    if(drag.leaf) oldSky().catch(problem);
  };
  main.onpointermove=e=>{
    if(!drag || !e.isPrimary) return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)<5 && !drag.moved) return;
    drag.moved=true;
    if(reduced) return;
    if(!drag.leaf || Math.abs(dx)>Math.abs(dy)) {
      eye=[clamp(drag.eye[0]-dx*.00085,-.087,.087),clamp(drag.eye[1]-dy*.00048,-.052,.052)];
    }
    if(drag.leaf && earlier) exposure(drag.p+dy/Math.min(210,innerHeight*.23));
    if(!queued) queued=requestAnimationFrame(()=>{queued=0;paint(true);});
  };
  const end=e=>{
    if(!drag) return;
    const d=drag;
    drag=null;
    cancelAnimationFrame(queued);queued=0;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(d.leaf && !d.moved) return look();
    if(d.leaf && Math.abs(dy)>Math.abs(dx) && (reduced || !earlier)) return look(dy>0?1:0);
    if(d.moved) return paint();
    // Every point has a name. Give the nearest centre a 44 px hit region and
    // expose the same choices in Find where those regions overlap.
    let picked=null,radius=22;
    const lights=past>.5?[scene.oldPositions,scene.positions]:[scene.positions];
    for(const positions of lights) for(const [id,p] of positions){
      const [x,y]=project(p,eye,innerWidth,innerHeight);
      const distance=Math.hypot(x-e.clientX,y-e.clientY);
      if(distance<radius){picked=sky.byId.get(id);radius=distance;}
    }
    if(picked && (radius<9 || picked===pair.a || picked===pair.b)) return openEntry(picked);
    for(const {path,hit} of scene.paths){
      if(path.some(p=>{
        const [x,y]=project(p,eye,innerWidth,innerHeight);
        return Math.hypot(x-e.clientX,y-e.clientY)<22;
      })) {
        if(hit.f) return select(hit.a,hit.b,hit.f);
        if(hit===pair.b) return look();
        return select(pair.a,hit,pair.a.links.get(hit.id).at(-1));
      }
    }
    if(picked) openEntry(picked);
  };
  main.onpointerup=end;
  main.onpointercancel=()=>{if(drag){stop();paint();}};
  addEventListener("resize",()=>{
    if(busy) return;
    cancelAnimationFrame(queued);
    queued=requestAnimationFrame(()=>{queued=0;labels();paint();});
  });
}
async function init(){
  book=await wiki.open(series);
  $("book").textContent=book.title;
  const saved=position.get(series);
  const fonts=Promise.all(["400 32px Newsreader","italic 400 20px Newsreader"].map(t=>document.fonts.load(t)));
  if(saved!==null){
    let start=saved;
    if(play==="advance"){
      const chapters=[...(await wiki.at(saved)).byChapter.keys()];
      start=chapters[Math.max(0,chapters.length-12)] ?? saved;
    }
    await load(start,false,false);
    if(frame===2 || play==="turn" || play==="focus") await oldSky();
    if(frame===2 && earlier) exposure(1);
  } else {
    $("set").hidden=false;$("cancel").hidden=true;
  }
  await fonts;
  compose();
  try {draw=renderer($("air"),failure,query);} catch(err){failure(err);}
  if(!draw && !$("air").hidden) failure("WebGL2 unavailable");
  bind();
  if(query.has("timing")) window.volumeTimings=timings;
  if(frame===3 && pair.a) openEntry(pair.a);
  else if(frame===4 && sky) list();
  else if(!frame && !play) route();
  if(!scene) paint();
  requestAnimationFrame(()=>{
    document.documentElement.dataset.cwReady="1";
    if(saved===null) return;
    if(play==="turn" || play==="focus") look(1,3100);
    if(play==="advance" && sky.view.pos!==saved) {
      const id=turn;
      setTimeout(()=>{if(turn===id) load(saved,false).catch(problem);},reduced?0:360);
    }
    if(play==="parallax" && !reduced) animate(2400,t=>{
      eye=[.086*Math.sin(2*Math.PI*t),.025*Math.sin(Math.PI*t)];
      paint(t<1);
    });
  });
}
function problem(e){
  console.error(e);
  busy=false;
  document.body.style.visibility="";
  note("Unable to open these chapters. Please reload.");
}
init().catch(problem);
