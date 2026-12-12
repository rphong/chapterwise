import { Wiki,position } from "../../core/wiki.js";
import { seriesFromUrl } from "../../core/routes.js";
import { TrafficModel,index } from "./routes.js";
import { camera } from "./basin.js";
import { paint } from "./water.js";
import { Boats } from "./boats.js";
import { button,num,form,header,ink } from "./ink.js";
const $=s=>document.querySelector(s);
const page=$("#page"), sheet=$("#sheet"), query=new URLSearchParams(location.search);
const sid=seriesFromUrl(location.search,"lotm");
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
let generation=0, manifest, fleet, pen, cam, render, paused, solo, mode, reading, fallback;
let raf, then, elapsed=0, frame=query.get("frame"), shown=0;

function clear() {
  generation++;
  cancelAnimationFrame(raf);
  delete document.documentElement.dataset.cwReady;
  page.replaceChildren();
  sheet.close();sheet.replaceChildren();
  render?.dispose();
  render=fleet=pen=reading=cam=manifest=null;
  then=0;elapsed=0;solo=false;paused=true;
}
function ready() {
  const id=generation;
  document.fonts.ready.then(()=>requestAnimationFrame(()=>{
    if (id===generation) document.documentElement.dataset.cwReady="1";
  }));
}
async function open(n) {
  clear();
  const id=generation;
  page.innerHTML='<section class="empty"><div class="dry">Opening the book…</div></section>';
  try {
    const wiki=new Wiki("../../data");
    const m=await wiki.open(sid);
    if (id!==generation) return;
    manifest=m;
    document.title=m.title+" · Round and Round";
    if (!Number.isInteger(n)||n<m.first_chapter||n>m.last_chapter) {
      page.innerHTML=header(m,null,false)+'<section class="empty">'+form(m,null)+'</section>';
      ready(); return;
    }
    const view=await wiki.at(n);
    if (id!==generation) return;
    fleet=new TrafficModel(index(view,m.first_chapter));
    if (!fleet.selected) {
      page.innerHTML=header(m,n,false)+'<section class="empty"><div class="dry">'+fleet.book.gaps+' Not written yet</div></section>';
      ready();return;
    }
    fallback=reduced.matches;
    mode=fleet.demo?"fork":"free";
    const d=fleet.demo;
    // Recorded commands use exactly the same gates and simulation as the buttons.
    if(d && ["2","3","4"].includes(frame)) {
      steer(d.one);
      fleet.run(30/60);
      if (frame!=="2") land();
      if (frame==="4") {
        steer(d.two);fleet.run(11.5);
        reading={id:d.a,tab:"story"};
      }
    }
    paused=!!frame||fallback||mode==="fork";
    if(fallback) fleet.run(60);
    page.innerHTML=header(m,n)+'<div class="tally"></div><div class="deck">'+
      '<div class="pool"><canvas id="water"></canvas><canvas id="boats" aria-label="Boats following wiki links"></canvas>'+
      '<div class="labels"></div></div><div class="banks"></div><div class="reader"></div></div><footer></footer>';
    if(!fallback) {
      try {render=new Boats($("#boats"),lost)} catch {fallback=true;fleet.run(60)}
    }
    const dry=page.classList.contains("lower");
    layout();
    if(dry && !fallback) {
      const lip=document.createElement("div");
      lip.className="lowering";
      page.append(lip);
      lip.animate([{transform:"translateY(0)"},{transform:"translateY(115%)"}],
        {duration:440,easing:"cubic-bezier(.44,0,.82,.61)"}).finished.then(()=>lip.remove());
    }
    page.classList.remove("lower");
    ready();
  } catch (e) {
    if (id!==generation) return;
    clear();
    page.innerHTML='<section class="empty"><div class="dry">Couldn’t open the book.'+button("retry","Retry","hot")+'</div></section>';
    console.warn(e);ready();
  }
}
function lost() {
  if (!fleet||fallback) return;
  fallback=true;paused=true;
  cancelAnimationFrame(raf);
  if(render && !render.gl.isContextLost()) render.dispose();
  render=null;
  fleet.run(60);layout();
}
function lip() {
  $("footer").innerHTML='<div class="stamp">Example turns · guided water</div>'+pen.lip(mode,paused,solo,reading,fallback);
}
function tally() {
  const p=fleet.plan, travel=mode==="stream"||mode==="landing"||mode==="free" || (mode==="pair"&&fleet.count(p.routes.get(fleet.selected).group).moving>0), gaps=fleet.book.gaps;
  $(".tally").innerHTML='<span><b>'+num(p.routes.size)+'</b> boats <em>· one per wiki page</em></span>'+
    '<span><b>'+num(p.loops)+'</b> '+(travel||mode==="fork"?"bound for loops":"circulating")+'</span>'+
    '<span><b>'+num(p.shore)+'</b> '+(travel||mode==="fork"?"for shore":"ashore")+'</span>'+
    (gaps?'<strong>'+gaps+' Not written yet</strong>':"");
}
function layout() {
  if(!fleet || !$(".deck")) return;
  cancelAnimationFrame(raf);then=0;
  pen=ink(fleet);
  const deck=$(".deck"),pool=$(".pool"),reader=$(".reader");
  const phone=innerWidth<800;
  deck.className="deck "+mode+(reading?" reading":"")+(fallback?" still":"");
  page.dataset.mode=mode;
  if (reading) {
    reader.className="reader "+reading.tab+"Open";
    reader.innerHTML=pen.read(reading.id,reading.tab);
  } else reader.replaceChildren();
  $(".banks").innerHTML=mode==="pair"&&!fallback?pen.banks():"";
  lip();tally();
  if (fallback) {
    $(".labels").innerHTML='<div class="flat">'+pen.route()+'</div>';
    pool.scrollTop=0;
    return;
  }
  cam=camera(fleet,mode,pool.clientWidth,pool.clientHeight,phone);
  $(".labels").innerHTML=pen.chart(cam);
  try {
    render.resize(cam,fleet);
    paint($("#water"),cam,fleet);
    draw(0);
  } catch(e) {console.warn(e);lost();return}
  schedule();
}
function draw(dt) {
  render.draw(cam,fleet,solo,dt);
  const current=$("#current");
  if (current && current.textContent!=="circling" && !fleet.count(fleet.plan.routes.get(fleet.selected).group).moving) {
    current.textContent="circling";$(".release")?.remove();tally();
  }
  const left=$("#arrivals");
  if(left) {
    const str=pen.output();
    if (str!==shown) { left.innerHTML=str;shown=str }
  }
  const here=$(".here");
  if (here) {
    const h=fleet.boats.get(fleet.selected);
    const word=fleet.plan.gate.get(h.from);
    if (here.dataset.from!==h.from) {
      here.dataset.from=h.from;
      here.innerHTML=word?button("gate "+h.from,pen.titleWord(word),"sea"):button("route",pen.label(h.from)+" · No exit","sea");
    }
  }
}
function schedule() {
  cancelAnimationFrame(raf);
  if(!paused && !reading && !fallback && !sheet.open) raf=requestAnimationFrame(tick);
}
function tick(now) {
  if(!fleet||paused||reading||fallback||sheet.open) return;
  const dt=then?Math.min((now-then)/1000,.1):0;
  then=now;
  elapsed+=dt;
  while(elapsed>=1/60){fleet.step(1/60);elapsed-=1/60}
  if (mode==="stream"||mode==="landing") {
    const left=fleet.count(fleet.plan.routes.get(fleet.selected).group).moving;
    if (!left) {mode="sand";layout();return}
    if (mode==="stream" && fleet.boats.get(fleet.selected).from===fleet.demo.stop) {
      mode="landing";layout();return;
    }
  }
  draw(dt);schedule();
}
function steer(word) {
  if (mode==="fork" && word===fleet.demo?.one) {
    const h=fleet.boats.get(fleet.selected);
    if(h.from===fleet.demo.start) fleet.run(Math.floor((1-h.u)*h.duration*60)/60);
  }
  if(!fleet.change(word)) return;
  mode="free";
  const d=fleet.demo;
  if (d && fleet.selected===d.start) {
    if (fleet.changes.size===1 && word===d.one) mode="stream";
    if (fleet.changes.size===2 && word===d.two && fleet.changes.get(d.a)===d.one) mode="pair";
  }
  if (fallback) {fleet.run(60); if(mode==="stream") mode="sand"}
}
function land() {
  fleet.run(18);
  if (!fleet.count(fleet.plan.routes.get(fleet.selected).group).moving) mode="sand";
}
function dismiss() {
  sheet.close();sheet.replaceChildren();
  then=0;schedule();
}
function modal(title,content,css="") {
  cancelAnimationFrame(raf);
  sheet.className=css;
  sheet.innerHTML='<div class="top"><b>'+title+'</b>'+button("dismiss","Close ×")+'</div>'+content;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop=0;
}
function route() {
  modal("Route through "+num(fleet.book.view.pos),pen.route()+
    '<div class="sticky">'+button("replay","Replay route","sea")+
    (!fallback?button("solo",solo?"All boats":"Isolate wake"):"")+
    (fleet.changes.size?button("reset","Reset"):"")+'</div>');
}
function act(action) {
  const [cmd,id,i]=action.split(" ");
  if (cmd==="dismiss") return dismiss();
  if (cmd==="retry") return open(position.get(sid));
  if (cmd==="edit") {
    modal("Finished",form(manifest,position.get(sid)),"edit");
    $("#chapter").select();return;
  }
  if (cmd==="find") {
    modal("Find a boat or read a page",'<input id="search" type="search" placeholder="Name or alias" aria-label="Name or alias"><div id="results">'+pen.results("")+"</div>");
    $("#search").focus();return;
  }
  if (!fleet) return;
  if (cmd==="route") return route();
  if (cmd==="follow") {
    const w=fleet.plan.gate.get(fleet.demo.a);
    modal("Follow newest link",'<h3>'+pen.titleWord(w)+'</h3>'+pen.fact(w.f,w)+
      '<div class="row">'+button("sail","Follow "+pen.label(w.to),"sea")+button("gate "+w.from,"Change link")+'</div>');return;
  }
  if (cmd==="gate") {
    modal("Turn here",pen.gate(id)+'<div class="sticky">'+button("route","‹ Route")+button("read "+id,"Read "+pen.label(id),"sea")+'</div>');return;
  }
  dismiss();
  if(cmd==="pause"||cmd==="boat") {
    paused=cmd==="boat"?true:!paused;
    if(cmd==="boat" && mode==="free") return route();
    lip();then=0;schedule();return;
  }
  if(cmd==="read"||cmd==="story"||cmd==="latest"||cmd==="closeRead") {
    if(cmd==="read") reading={id,tab:"latest"};
    else if(cmd==="closeRead") reading=null;
    else reading.tab=cmd;
    paused=true;
  } else {
    reading=null;
    if(cmd==="solo") solo=!solo;
    else {
      paused=fallback;solo=false;
      if (cmd==="sail" && fleet.boats.get(fleet.selected).from!==fleet.demo.start) fleet.replay(fleet.selected);
      if (cmd==="start"||cmd==="replay") {
        fleet.replay(id??fleet.selected);mode="free";
        if(fallback) fleet.run(60);
      }
      if (cmd==="turn") {
        const word=fleet.book.exits.get(id)[Number(i)];
        if (word===fleet.plan.gate.get(id)) return route();
        const fork=mode==="fork" && word===fleet.demo?.one && !fallback?$(".pin.fork"):null;
        steer(word);
        if (fork) {
          const arm=fork.cloneNode(true);
          arm.inert=true;arm.setAttribute("aria-hidden","true");
          layout();
          $(".pool").append(arm);
          arm.animate([{transform:"rotate(0)"},{transform:"rotate(37deg)",offset:.65},
            {transform:"rotate(49deg) translateY(75px)",opacity:0}],
            {duration:310,easing:"ease-out"}).finished.then(()=>arm.remove());
          return;
        }
      }
      if (cmd==="undo"||cmd==="reset") {
        fleet.reverse(cmd==="reset");
        mode="free";
        if(fleet.demo && fleet.selected===fleet.demo.start) {
          if(!fleet.changes.size) mode="fork";
          else if(fleet.changes.size===1 && fleet.changes.get(fleet.demo.a)===fleet.demo.one) mode="stream";
        }
        if(fallback) fleet.run(60);
      }
      if (cmd==="land") land();
    }
  }
  layout();
}
document.addEventListener("click",e=>{
  const hit=e.target.closest("[data-do]");
  if(hit) {
    e.preventDefault();act(hit.dataset.do);
  } else if(e.target===sheet) dismiss();
  else if(e.target.id==="boats"&&render) {
    const b=e.target.getBoundingClientRect();
    const dist=p=>Math.hypot(p.x-e.clientX+b.left,p.y-e.clientY+b.top);
    const hero=render.points.at(-1);
    if(dist(hero)<Math.max(25,hero.size*.62)) {act("boat");return}
    let pick;
    for(const p of render.points) if(!pick||dist(pick)>dist(p)) pick=p;
    if(pick && dist(pick)<22) act("start "+pick.id);
    else act("pause");
  }
});
document.addEventListener("submit",e=>{
  e.preventDefault();
  const n=$("#chapter").valueAsNumber;
  if(!Number.isInteger(n)||n<manifest.first_chapter||n>manifest.last_chapter) return;
  frame=null;
  clear();page.classList.add("lower");position.set(sid,n);open(n);
});
document.addEventListener("input",e=>{
  if(e.target.id==="search") $("#results").innerHTML=pen.results(e.target.value);
});
document.addEventListener("keydown",e=>{
  if(sheet.open||!fleet||e.target.matches("input")) return;
  if(e.key==="/"){ e.preventDefault();act("find") }
  if(e.key==="Escape"&&reading) act("closeRead");
  if(e.key===" "&&e.target===document.body && !reading&&!fallback) {e.preventDefault();act("pause")}
});
sheet.addEventListener("cancel",e=>{e.preventDefault();dismiss()});
addEventListener("resize",()=>{if(fleet&&cam&&!fallback) layout()});
addEventListener("storage",e=>{if(!e.key||e.key==="chapterwise:"+sid+":pos"){frame=null;open(position.get(sid))}});
reduced.addEventListener("change",()=>{if(reduced.matches) lost()});
open(frame==="first"?null:position.get(sid));
