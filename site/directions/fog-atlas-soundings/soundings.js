import { Wiki,position } from "../../core/wiki.js";
import { parseRoute,seriesFromUrl,href } from "../../core/routes.js";
import { memory,escape,clamp,who,evidence,reading } from "./memory.js";
import { search } from "./search.js";
import { kinds,glyph,kind,lens,compose } from "./section.js";
import { print,arrange,intersects } from "./lettering.js";
import { engraving } from "./engraving.js";
import { demonstrate,keyboard } from "./review.js";

const $=id=>document.getElementById(id);
const main=document.querySelector("main"), card=document.querySelector("article");
const params=new URLSearchParams(location.search), series=seriesFromUrl(location.search,position.series()||"lotm");
const frame=Number(params.get("frame")), play=params.get("play");
const dial=$("ruler"), query=$("query"), note=$("preview"), cut=$("cut");
const press=engraving($("air")), wiki=new Wiki("../../data");
const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches || params.get("motion")==="reduce";
let book,sky,world,L,slots=[],entry,preview,mode,via,lookup=false,ticket=0,snapshot=null;
let phone=false,height=0,mock=false,pending=0,demo;
const current=()=>Math.round(sky.latest-L.z);
const pose=()=>({x:L.x,y:0,z:L.z});
function measure() {
  const v=window.visualViewport;
  const h=Math.round(v?.height ?? innerHeight);
  phone=innerWidth<760;
  const held=phone && (lookup||entry) && h<height && h<660;
  if(!held) height=h;
  const vh=h-(mock?306:0);
  main.style.height=vh+"px";
  main.style.top=(v?.offsetTop ?? 0)+"px";
  main.style.setProperty("--vh",vh/100+"px");
  main.classList.toggle("short",vh<646);
  cut.style.height=height-parseFloat(getComputedStyle(main).getPropertyValue("--foot"))-(phone?112:104)+"px";
}
function resize() {
  const was=phone;
  measure();
  if(!sky)return;
  if(phone!==was) world=compose(sky,phone);
  if(!L||L.w!==cut.clientWidth||L.h!==cut.clientHeight||phone!==was) {
    hideNote(); paint(L?.x??0,L?.z??0);
  }
  if(entry) layoutCard();
  maskPanel();
}
function ticks() {
  const {y,h,phone,z,maxX,maxZ,x}=L;
  const focus=current(), level=L.y(sky.latest-focus);
  const step=maxZ<25?2:10;
  const ticks=[];
  for(let c=sky.latest;c>=sky.latest-maxZ;c--) {
    const top = y(sky.latest-c);
    if(top<62||top>h-17)continue;
    const major = c%step===0;
    if(c!==focus && (Math.abs(top-level)<20||(!major && y(sky.latest-c+1)-top<5)))continue;
    const cls=c===focus?"current":major?"large":"";
    if(cls==="large" && ticks.some(t=>t.label && Math.abs(t.top-top)<26)) continue;
    ticks.push({top,label:!!cls,html:'<i class="'+cls+'" style="top:'+(top-56)+'px">'+(cls?'<time>'+c+'</time>':'')+'</i>'});
  }
  $("levels").innerHTML=ticks.map(t=>t.html).join("");
  const across=maxX?(x+maxX)/(2*maxX):0, deep=maxZ?z/maxZ:0;
  const width=100*L.w/(L.w+2*maxX), span=Math.min(100,100*(L.phone?60:120)/Math.max(maxZ,1));
  $("patch").style.cssText="width:"+width+"%;height:"+span+"%;left:"+across*(100-width)+"%;top:"+deep*(100-span)+"%";
  $("at").textContent=focus;
  $("at").style.left=deep*100+"%";
  dial.setAttribute("aria-valuenow",focus);
  dial.setAttribute("aria-valuemin",sky.latest-maxZ);
  dial.setAttribute("aria-valuemax",sky.latest);
}
function paint(x,z) {
  L=lens(cut.clientWidth,cut.clientHeight,phone,world.maxZ,z,x);
  slots=arrange(world,L);
  press(L,slots);
  print($("labels"),slots);
  ticks();
  highlight();maskPanel();
}
// A column can cut across a line of type during a sideways pan.
// Cover the whole mark and its name together, retaining their exact seats.
function maskPanel() {
  const panel=entry?card:lookup?$("results"):null;
  const area=panel?.getBoundingClientRect();
  const m=cut.getBoundingClientRect();
  const box=area&&{x:area.x-m.x,y:area.y-m.y,w:area.width,h:area.height};
  for(const el of $("labels").children) {
    const a=slots.find(s=>s.n.id===el.dataset.id);
    const blocked=box&&a&&(intersects(a.rect,box,1)||intersects(a.square,box,-6));
    el.style.visibility=blocked?"hidden":"";
  }
}
function highlight() {
  for(const el of $("labels").children) {
    el.classList.toggle("hot",el.dataset.id===preview?.id);
    el.classList.toggle("chosen",el.dataset.id===entry?.id);
  }
}
function hold() {
  if(!snapshot) snapshot={...pose(),names:slots.map(s=>[s.n.id,s.side])};
}
function restore() {
  // Search and reading leave the measuring plane in place. A real
  // navigation drops the snapshot before the next impression.
  if(snapshot && (L.x!==snapshot.x||L.z!==snapshot.z)) paint(snapshot.x,snapshot.z);
  snapshot=null;
}
function steer(x,z) {
  if(!sky)return;
  snapshot=null;hideNote();paint(x,z);
}
function dates(e) {
  return '<span class="dates"><span class="kind">'+glyph(e.type)+kind(e.type)+'</span><span class="last">Last <time>'+e.lastSeen+'</time></span></span>';
}
let dismissTimer;
function hideNote() {
  clearTimeout(dismissTimer);
  preview=null;note.hidden=true;$("leader").setAttribute("hidden","");
  note.removeAttribute("data-id");
  highlight();
}
function annotate(id) {
  if(!sky||entry||lookup||!$("ask").hidden)return;
  clearTimeout(dismissTimer);
  if(preview?.id===id)return;
  const anchor=slots.find(s=>s.n.id===id);
  if(!anchor) return hideNote();
  const {n,px,py}=anchor;
  preview=n;note.dataset.id=id;
  note.innerHTML="<strong>"+escape(n.e.name)+"</strong>"+dates(n.e)+'<span class="who">'+escape(who(sky.view,n.e))+"</span>";
  note.hidden=false;
  const w=note.offsetWidth,h=note.offsetHeight;
  let best;
  for(let y=5;y<=L.h-h-4;y+=10) for(let x=phone?42:85;x<=L.w-w-7;x+=12) {
    const box={x,y,w,h};
    if(slots.some(s=>intersects(s.square,box,5))||intersects(anchor.rect,box,22))continue;
    const covers=slots.filter(s=>intersects(s.rect,box,4)).length;
    const qx=clamp(px,x+28,x+w-28),qy=py<y?y:y+h;
    const score=covers*1000+Math.hypot(qx-px,qy-py)+(py>y?90:0)+Math.abs(qx-px-25)*.2+Math.abs(x+w/2-px)*.24;
    if(!best||score<best.score)best={x,y,qx,qy,score};
  }
  if(!best) {
    const x=L.w-w-12,y=py<L.h/2?L.h-h-3:3;
    best={x,y,qx:x+w/2,qy:y>py?y:y+h};
  }
  note.style.left=best.x+"px";note.style.top=best.y+"px";
  const above=best.qy<py?-1:1;
  const fromX=(anchor.side==="below"&&above===1||anchor.side==="above"&&above===-1)?px+14:px;
  const fromY=fromX===px?py+15*above:py;
  const toX=best.qx,toY=best.qy;
  const side=anchor.rect.x+anchor.rect.w+7;
  const dodge=fromX!==px && side<L.w-4;
  const turn=dodge?" L"+side+" "+py+" V"+(toY-9*above)+" H"+toX:"";
  $("leader").querySelector("path").setAttribute("d","M"+fromX+" "+fromY+turn+" L"+toX+" "+toY);
  const leader=$("leader");
  leader.removeAttribute("hidden");
  // Limit the layer and its shadow to the ink between the star and note.
  const box=leader.querySelector("path").getBBox();
  const bounds=[box.x-3,box.y-3,box.width+6,box.height+6];
  leader.setAttribute("viewBox",bounds.join(" "));
  leader.style.cssText="left:"+bounds[0]+"px;top:"+bounds[1]+"px;width:"+bounds[2]+"px;height:"+bounds[3]+"px";
  highlight();
}
function drawLinks() {
  const root=$("evidence"),svg=root.querySelector("svg"),subject=root.querySelector(".subject");
  if(!svg||!subject)return;
  const frame=svg.getBoundingClientRect();
  const point=el=>{
    const r=el.querySelector(".mark").getBoundingClientRect();
    return [r.x-frame.x+r.width/2,r.y-frame.y+r.height/2];
  };
  const [x,y]=point(subject);
  for(const el of root.querySelectorAll(".end:not(.subject)")) {
    const [u,v]=point(el);
    const path=document.createElementNS("http://www.w3.org/2000/svg","path");
    path.setAttribute("class","link");path.dataset.a=entry.id;path.dataset.b=el.dataset.id;
    path.setAttribute("d","M"+x+" "+y+" V"+(y+v)/2+" H"+u+" V"+v);
    svg.append(path);
    // The arrow is at the receiving end. Leave the ray of the star intact.
    const inward=el.dataset.incoming==="true";
    const targetX=inward?x:u, targetY=inward?y:v;
    const direction=Math.sign((inward?v:y)-targetY);
    const tip=targetY+direction*13, base=tip+direction*8;
    const arrow=document.createElementNS("http://www.w3.org/2000/svg","polygon");
    arrow.setAttribute("points", [targetX,tip,targetX-3.5,base,targetX+3.5,base].join(" "));
    arrow.classList.add("solid");svg.append(arrow);
  }
}
// The first answer keeps a strip of the chart. Borrow more of that strip
// for long clues before asking the reader to scroll the history.
function layoutCard() {
  const answer=$("answer"), identity=$("identity");
  answer.style.flexBasis="";
  identity.style.maxHeight="";
  detail();
  if(phone && identity.scrollHeight>identity.clientHeight+1) {
    const reserve=card.querySelector("nav").offsetHeight+56;
    answer.style.flexBasis=(identity.scrollHeight+reserve+4)+"px";
    identity.style.maxHeight="calc(100% - "+reserve+"px)";
  }
}
function detail() {
  const root=$("evidence");
  const links=evidence(sky,entry);
  root.hidden=!links.length||main.clientHeight<460;
  root.replaceChildren();
  if(root.hidden)return;
  const end=(n,selected=false,incoming=false)=>{
    const tag=selected?"div":"button";
    return '<'+tag+' class="end'+(selected?' subject':'')+'" data-incoming="'+incoming+'" data-id="'+escape(n.id)+'"><time>'+n.e.lastSeen+'</time>'+glyph(n.e.type)+'<span>'+escape(n.e.name)+'</span></'+tag+'>';
  };
  function row(link) {
    const {n,f,verb,incoming}=link;
    // Read the two short actions in either direction. Both names come from the open view.
    const actor=incoming?n.e:entry.e, object=incoming?entry.e:n.e;
    const first=e=>e.name.split(" ")[0];
    const complete=/^(roused|questioned)$/.test(verb) && actor.nameSince && object.type==="character";
    const clause=complete ? [first(actor),verb,first(object)].join(" ")
      : !entry.e.nameSince ? verb : incoming ? verb+" "+first(object) : first(actor)+" "+verb;
    const verbLine='<div class="verb"><span>'+escape(clause)+'</span><small>Linked in <time>'+f.chapter+'</time></small></div>';
    return {end:end(n,false,incoming),verbLine};
  }
  const vertical=links.sort((a,b)=>b.n.e.lastSeen-a.n.e.lastSeen);
  let above="",below="";
  for (const link of vertical) {
    const r=row(link);
    if(!above && (link.n.e.lastSeen>=entry.e.lastSeen||vertical.length===2)) above=r.end+r.verbLine;
    else below=r.verbLine+r.end;
  }
  root.innerHTML='<svg aria-hidden="true"></svg>'+above+end(entry,true)+below;
  if([...root.querySelectorAll(".end,.verb")].some(el=>el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+2)) {
    root.hidden=true;root.replaceChildren();return;
  }
  drawLinks();
}
function read(tab) {
  mode=tab;
  $("read").innerHTML=reading(sky,entry,mode,via);
  for(const el of $("read").querySelectorAll(".tie"))el.querySelector("strong").insertAdjacentHTML("afterbegin",glyph(el.dataset.kind));
  $("read").scrollTop=0;
  for(const el of card.querySelectorAll("nav button"))el.setAttribute("aria-pressed",el.id===mode);
}
function setRoute(hash) {history.replaceState(null,"",location.pathname+location.search+hash);}
function closeIndex() {
  lookup=false;
  $("results").hidden=$("dismiss").hidden=true;
  $("results").replaceChildren();
  document.querySelector("kbd").hidden=false;query.value="";query.blur();
  if(mock) {mock=false;$("keyboard").hidden=true;measure();}
}
function close() {
  entry=null;via=null;card.hidden=true;
  for(const id of ["read","identity","evidence"]) $(id).replaceChildren();
  closeIndex();hideNote();restore();setRoute(href.recap());
  resize();
}
function choose(n,matched="",from=null) {
  if(!sky||sky.byId.get(n?.id)!==n)return;
  hold();entry=n;via=from;
  hideNote();closeIndex();
  const {e}=n;
  const alias=matched && matched!==e.name && e.aliases.some(a=>a.name===matched)?matched:e.aliases.find(a=>a.name!==e.name)?.name;
  $("identity").innerHTML="<h1>"+escape(e.name)+"</h1>"+(alias?'<p class="alias">'+escape(alias)+"</p>":"")+dates(e)+'<p class="who">'+escape(who(sky.view,e))+"</p>";
  $("identity").scrollTop=0;
  $("ties").textContent=n.links.size+" links";$("ties").hidden=!n.links.size;
  card.hidden=false;
  read("latest");layoutCard();highlight();maskPanel();setRoute(href.entity(n.id));
}
function find() {
  if(!sky)return;
  hold();hideNote();
  if(entry){entry=null;card.hidden=true;$("evidence").replaceChildren();highlight();}
  lookup=true;
  $("results").hidden=$("dismiss").hidden=false;document.querySelector("kbd").hidden=true;
  const hits=search(sky.index,query.value);
  $("results").innerHTML=hits.flatMap(({name,pages})=>pages.map(({id,e})=>
    '<button data-id="'+escape(id)+'" data-match="'+escape(name)+'">'+glyph(e.type)+'<span class="entry"><strong>'+escape(name)+'</strong>'+
    (name!==e.name?'<span class="see">'+escape(e.name)+'</span>':'')+'</span><span class="leaders"></span><time>'+e.lastSeen+'</time></button>'
  )).join("")||"<p>No matches</p>";
  $("results").scrollTop=0;maskPanel();
}
function pickResult(el) {
  if(el)choose(sky.byId.get(el.dataset.id),el.dataset.match);
}
function ask(on) {
  $("ask").hidden=!on;
  $("cancel").hidden=!sky;
  if(on) {
    hideNote();closeIndex();
    $("num").min=book.first_chapter;$("num").max=book.last_chapter;
    $("num").value=sky?.view.pos??"";
    $("num").focus();$("num").select();
  } else $("num").blur();
}
async function load(pos,id) {
  const version=++ticket;
  cancelAnimationFrame(pending);
  ask(false);closeIndex();hideNote();
  entry=sky=snapshot=null;
  for(const el of [card,$("edge"),$("gap"),$("scale"),$("lookup"),$("chapter")]) el.hidden=true;
  for(const id of ["key","labels","identity","read","evidence","levels","preview"]) $(id).replaceChildren();
  $("air").hidden=true;
  slots=[];
  const view=await wiki.at(pos);
  if(version!==ticket)return;
  sky=memory(view,book);
  measure();
  world=compose(sky,phone);
  $("air").hidden=false;
  const types=new Set(sky.list.map(n=>n.e.type));
  $("key").innerHTML=Object.keys(kinds).filter(t=>types.has(t)).map(t=>"<li>"+glyph(t)+kind(t)+"</li>").join("");
  $("chapter").querySelector("strong").textContent=pos;
  $("gap").textContent=sky.gap?"Missing "+sky.gap:"";$("gap").hidden=!sky.gap;
  for(const el of [$("edge"),$("scale"),$("lookup"),$("chapter")])el.hidden=false;
  paint(0,0);
  if(id && sky.byId.has(id))choose(sky.byId.get(id));
  else setRoute(href.recap());
}


function bind() {
  const pointers=new Map();
  let drag,zoom,baseZ,panning=false,touchEnd;
  // Chromium can retarget a compatibility click at the newly opened page.
  main.addEventListener("click",e=>{
    if(e.detail>0 && e.sourceCapabilities?.firesTouchEvents && touchEnd &&
      e.timeStamp-touchEnd.timeStamp<550 && Math.hypot(e.clientX-touchEnd.clientX,e.clientY-touchEnd.clientY)<8) {
      e.preventDefault();e.stopImmediatePropagation();touchEnd=null;
    }
  },true);
  main.addEventListener("pointerdown",()=>{touchEnd=null;},true);
  const stop=()=>cancelAnimationFrame(pending);
  function toss(v) {
    if(reduced()||Math.abs(v)<.18)return;
    const start=performance.now(),x=L.x;
    const glide=t=>{
      const elapsed=t-start;
      steer(x+v*118*(1-Math.exp(-elapsed/118)),L.z);
      if(elapsed<530 && Math.abs(L.x)<L.maxX)pending=requestAnimationFrame(glide);
    };
    pending=requestAnimationFrame(glide);
  }
  cut.addEventListener("pointerdown",e=>{
    if(!sky || e.target.closest("#preview") || !$("ask").hidden)return;
    stop();
    if(lookup) {close();return;}
    pointers.set(e.pointerId,e);
    if(e.isTrusted)cut.setPointerCapture(e.pointerId);
    const {clientX:x,clientY:y}=e;
    if(pointers.size===1) {
      panning=false;
      drag={x,y,origin:L.x,z:L.z,id:e.target.closest(".name")?.dataset.id,prev:x,last:e.timeStamp,v:0};
    } else {
      panning=true;zoom=distance();baseZ=L.z;
    }
  });
  function distance() {
    const [a,b]=pointers.values();
    return Math.hypot(b.clientX-a.clientX,b.clientY-a.clientY);
  }
  cut.addEventListener("pointermove",e=>{
    if(!pointers.has(e.pointerId)) {
      if(e.pointerType==="mouse"&&!e.buttons && !e.target.closest("#preview")) {
        const el=e.target.closest(".name");
        if(el)annotate(el.dataset.id);
        else if(preview) {
          clearTimeout(dismissTimer);
          if(e.clientX<10||e.clientX>innerWidth-10)hideNote();
          else dismissTimer=setTimeout(hideNote,210);
        }
      }
      return;
    }
    pointers.set(e.pointerId,e);
    if(pointers.size===2) return steer(L.x,baseZ+(distance()-zoom)*.52);
    if(!drag||zoom)return;
    const x=e.clientX,dx=x-drag.x,dy=e.clientY-drag.y;
    if(!panning&&Math.hypot(dx,dy)<4)return;
    panning=true;
    drag.v=clamp((drag.prev-x)/Math.max(10,e.timeStamp-drag.last),-2.3,2.3);
    drag.prev=x;drag.last=e.timeStamp;
    const along=Math.abs(dx)>1.6*Math.abs(dy);
    steer(drag.origin-dx,drag.z-(along?0:dy*.11));
  });
  function up(e) {
    if(!pointers.delete(e.pointerId)||pointers.size)return;
    if(e.type==="pointerup" && drag) {
      if(e.pointerType==="touch")touchEnd=e;
      const id=drag.id;
      if(panning) {
        if(!zoom && e.isTrusted && e.timeStamp-drag.last<48)toss(drag.v);
      } else if(!id) {
        if(entry)close();else hideNote();
      } else if(e.pointerType==="mouse" || preview?.id===id)choose(sky.byId.get(id));
      else annotate(id);
    }
    drag=zoom=null;panning=false;
  }
  cut.onpointerup=cut.onpointercancel=up;
  cut.onpointerleave=e=>{if(e.pointerType==="mouse"&&!drag)hideNote();};
  note.onpointerenter=()=>clearTimeout(dismissTimer);
  note.onclick=()=>{if(preview)choose(preview);};
  $("labels").onclick=e=>{
    if(e.detail===0) {
      const id=e.target.closest(".name")?.dataset.id;
      if(id)choose(sky.byId.get(id));
    }
  };
  cut.addEventListener("wheel",e=>{
    if(!sky||!$("ask").hidden||lookup)return;
    e.preventDefault();stop();
    const unit=e.deltaMode?16:1;
    steer(L.x+e.deltaX*unit,L.z+e.deltaY*unit*.1);
  },{passive:false});
  function scrub(e) {
    const rect=$("track").getBoundingClientRect();
    steer(L.x,(e.clientX-rect.left)/rect.width*L.maxZ);
  }
  dial.onpointerdown=e=>{stop();dial.setPointerCapture(e.pointerId);scrub(e);};
  dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))scrub(e);};
  $("now").onclick=()=>{stop();if(entry||lookup)close();steer(0,0);};
  $("now").onpointerup=e=>{if(e.pointerType==="touch")$("now").click();};
  $("chapter").onclick=()=>{stop();ask(true);};
  $("ask").onsubmit=e=>{e.preventDefault();load(Number($("num").value),entry?.id).catch(fail);};
  $("minus").onclick=()=>$("num").stepDown();
  $("plus").onclick=()=>$("num").stepUp();
  $("cancel").onclick=()=>ask(false);
  $("close").onclick=$("dismiss").onclick=close;
  for(const button of card.querySelectorAll("nav button"))button.onclick=()=>read(button.id);
  $("read").onclick=e=>{
    const id=e.target.closest("[data-to]")?.dataset.to;
    if(id)choose(sky.byId.get(id),"",entry);
  };
  $("evidence").onclick=e=>{
    const id=e.target.closest("button")?.dataset.id;
    if(id)choose(sky.byId.get(id),"",entry);
  };
  $("bar").onclick=e=>{if(!e.target.closest("button")) query.focus();};
  query.onfocus=()=>{stop();find();};
  query.oninput=find;
  query.onkeydown=e=>{
    const first=$("results").querySelector("button");
    if(e.key==="Enter")pickResult(first);
    if(e.key==="ArrowDown")first?.focus();
  };
  $("results").onpointerdown=e=>{if(e.target.closest("button"))e.preventDefault();};
  $("results").onclick=e=>pickResult(e.target.closest("button"));
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape") {
      if(!$("ask").hidden&&sky)ask(false);
      else if(entry||lookup)close();
      else hideNote();
      return;
    }
    if(!sky||e.target.matches("input")||!$("ask").hidden)return;
    if(e.key==="/"){e.preventDefault();query.focus();return;}
    if(e.target.closest("#read,#results"))return;
    const key=e.key.toLowerCase();
    const moves={arrowright:[70,0],arrowleft:[-70,0],arrowdown:[0,1],arrowup:[0,-1],pagedown:[0,20],pageup:[0,-20],end:[0,L.maxZ]};
    if(e.key==="Home")$("now").click();
    if(Object.hasOwn(moves,key)) {
      const [dx,dz]=moves[key];e.preventDefault();stop();steer(L.x+dx,L.z+dz);
    }
  });
  window.addEventListener("resize",resize);
  window.visualViewport?.addEventListener("resize",resize);
  window.visualViewport?.addEventListener("scroll",resize);
  window.addEventListener("hashchange",()=>{if(sky)route();});
  for(const type of ["wheel","pointerdown","keydown"])document.addEventListener(type,e=>{
    if(e.isTrusted)demo?.abort();
  },true);
}
function route() {
  const r=parseRoute(location.hash);
  if(r.name==="entity"&&sky.byId.has(r.id))choose(sky.byId.get(r.id));
  else if(r.name==="index") {query.value=r.q;query.focus();}
  else if(entry||lookup) close();
}
function fail(e) {
  console.error(e);$("notice").textContent="Chapter unavailable";$("notice").hidden=false;
}
async function init() {
  const hash=location.hash;
  book=await wiki.open(series);
  $("book").innerHTML=escape(book.title).replace(/\b(of the)\b/,"<i>$1</i>");
  await Promise.all(["500 24px 'EB Garamond'","italic 400 19px 'EB Garamond'","400 18px 'Old Standard TT'","700 18px 'Old Standard TT'"].map(f=>document.fonts.load(f)));
  measure();bind();
  const saved=position.get(series);
  if(saved!==null) {
    await load(saved,parseRoute(hash).id);
    if(parseRoute(hash).name==="index") {setRoute(hash);route();}
  } else {
    press(lens(cut.clientWidth,cut.clientHeight,phone,0,0,0),[]);
    ask(true);
  }
  window.fogExplore={
    state:()=>({pose:L?pose():null,entry:entry?.id??null,preview:preview?.id??null,chapter:sky?current():null,
      maxX:L?.maxX,maxZ:L?.maxZ,ties:document.querySelectorAll("path.link").length,
      tieEnds:[...document.querySelectorAll("path.link")].map(el=>el.dataset.b)}),
    project:id=>{const a=slots.find(s=>s.n.id===id);return a&&[a.px,a.py+cut.getBoundingClientRect().top,a.n.e.lastSeen];},
  };
  const sample=sky?.view.pos===279 && series==="lotm" && sky.byId.get("gray-eyed-inspector");
  if(sample && (frame||play)) {
    const spelling=sample.e.aliases[0]?.name.slice(0,4).toLowerCase();
    const keys=()=>{if(phone){keyboard($("keyboard"));mock=true;measure();}};
    if(frame===2)annotate(sample.id);
    if(frame===3) {keys();query.value=spelling;query.focus();}
    if(frame===4)choose(sample,spelling);
    if(!frame&&play) {
      demo=new AbortController();
      demonstrate(play,spelling,keys,()=>L,demo.signal,reduced());
    }
  }
  requestAnimationFrame(()=>{document.documentElement.dataset.cwReady="1";});
}
init().catch(fail);
