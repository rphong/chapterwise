import {Wiki,position} from "../../core/wiki.js";
import {parseRoute,seriesFromUrl} from "../../core/routes.js";
import {memory,escape,reading,clamp,ease,depth} from "./memory.js";
import {search} from "./search.js";
import {clue,evidence} from "./clauses.js";
import {chart,plan,typeset,limits,glyph,kind,key} from "./atlas.js";
import {printer} from "./water.js";

const $=s=>document.getElementById(s), main=document.querySelector("main"), card=document.querySelector("article");
const sea=$("sea"),query=$("query"),results=$("results"),params=new URLSearchParams(location.search);
const series=seriesFromUrl(location.search,position.series()||"lotm");
const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches||params.get("motion")==="reduce";
const press=printer($("air"),$("flat"),params.get("gl")==="0",()=>paint());
const home=()=>({x:0,y:0,z:0});
let C,sky,book,pose=home(),focus,marks=[],held,preview,source,entry,links=[],mode,trail=[],hits,version=0,play=0;
let w=0,h=0,phone=false;
const markAt=id=>marks.find(m=>m.n.id===id);
const state=()=>({entry:entry?.id??null,preview:preview?.id??null,hits:hits?.length??null,pose:{...pose},focus,
  bounds:limits(C,pose.z),ties:$("detail").offsetHeight?links.length:0,tieEnds:$("detail").offsetHeight?links.map(r=>r.n.id):[]});
const project=id=>{
  const m=markAt(id),box=sea.getBoundingClientRect();
  return m && [box.left+m.x,box.top+m.y,m.d];
};

function resize(){
  const v=visualViewport;
  if(v && v.scale===1) {main.style.top=v.offsetTop+"px";main.style.height=v.height+"px";}
  const small=innerWidth<760;
  if(!C || phone!==small || sea.clientWidth!==w || sea.clientHeight!==h){
    phone=small;
    w=sea.clientWidth;h=sea.clientHeight;
    if(sky){
      if(!C || C.phone!==small) install();
      paint();
      if(entry) {links=evidence(sky,entry);detail();}
    }
  }
}
function install(){
  C=chart(sky,phone);
  $("key").innerHTML=key(sky);
  $("chapter").hidden=false;
  $("chapter").querySelector("strong").textContent=sky.view.pos;
  $("gap").hidden=!sky.missing.length;
  $("gap").textContent=sky.missing.length?"Wiki through "+sky.latest:"";
  document.querySelector("footer").hidden=false;
  const dots=[];
  const bounds=limits(C,0);
  for(const p of C.homes.values()){
    const x=60*(p.x+bounds.x)/(1+2*bounds.x),y=24*(p.y+bounds.y)/(1+2*bounds.y);
    dots.push('<circle cx="'+x.toFixed(2)+'" cy="'+y.toFixed(2)+'" r=".36"/>');
  }
  $("view").querySelector("g").innerHTML=dots.join("");
}
function gauge(){
  focus=Math.round(sky.view.pos-3.4*Math.expm1(pose.z/1.08));
  const L=limits(C,pose.z);
  const patch=$("patch");
  for(const [p,s,b] of [["x","width",60],["y","height",24]]){
    const u=b/(1+2*L[p]);
    patch.setAttribute(s,u);
    patch.setAttribute(p,(pose[p]+L[p])*u);
  }
  $("at").textContent=focus;
  $("ruler").setAttribute("aria-valuenow",focus);
  $("ruler").setAttribute("aria-valuemax",sky.view.pos);
  $("ruler").setAttribute("aria-valuemin",Math.round(sky.view.pos-3.4*Math.expm1(C.zmax/1.08)));
  $("track").style.setProperty("--position",(C.zmax?pose.z/C.zmax:0)*100+"%");
}
function paint(){
  if(!C||!h||!w) return;
  gauge();
  marks=plan(C,w,h,pose);
  press(w,h,marks,pose.x*w,pose.y*h+pose.z*45,pose.z);
  $("labels").innerHTML=marks.map(typeset).join("");
  if(preview) note(markAt(preview.id),source);
  tint();
}
function move(p){
  if(!C)return;
  const z=clamp(p.z,0,C.zmax),L=limits(C,z);
  pose={x:clamp(p.x,-L.x,L.x),y:clamp(p.y,-L.y,L.y),z};
  held=null;note();paint();
}
function snapshot(){
  if(!held) held={pose:{...pose},slots:marks.map(m=>[m.n.id,m.side])};
}
function restore(){
  if(!held)return;
  const memo=held;held=null;
  if(["x","y","z"].some(k=>pose[k]!==memo.pose[k])){pose=memo.pose;paint();}
}
function tint(){
  for(const el of $("labels").children) el.classList.toggle("chosen",el.dataset.id===entry?.id);
}

// A leader may turn beside the printed name. Test every segment against
// the other marks before deciding which side gets the slip.
function crossing(ax,ay,bx,by,r){
  const dx=bx-ax,dy=by-ay;
  const x0=r.x-2,y0=r.y-2,x1=r.x+r.w+2,y1=r.y+r.h+2;
  if(Math.min(ax,bx)>x1 || Math.max(ax,bx)<x0 || Math.min(ay,by)>y1 || Math.max(ay,by)<y0)return false;
  if(!dx || !dy)return true;
  const a=(x0-ax)/dx,b=(x1-ax)/dx,c=(y0-ay)/dy,d=(y1-ay)/dy;
  return Math.max(0,Math.min(a,b),Math.min(c,d))<=Math.min(1,Math.max(a,b),Math.max(c,d));
}
let endTimer;
function note(m,by){
  clearTimeout(endTimer);
  const el=$("preview"),line=$("leader");
  if(!m || !results.hidden || entry || !$("ask").hidden){
    preview=null;source=null;el.hidden=true;line.setAttribute("hidden","");
    el.replaceChildren();return;
  }
  preview=m.n;source=by;
  el.classList.toggle("short",clue(sky,m.n).length<25 && m.n.e.name.length<12);
  const {e}=m.n;
  el.innerHTML=glyph(e.type)+'<b>'+escape(e.name)+'</b><em>'+e.lastSeen+'</em><i>'+escape(clue(sky,m.n))+'</i>';
  el.hidden=false;line.removeAttribute("hidden");
  const {x,y}=m,W=el.offsetWidth,H=el.offsetHeight;
  let best;
  const partner=marks.find(a=>a.n===m.n.mate);
  for(let top=8;top<=h-H-7;top+=8) for(let left=8;left<=w-W-7;left+=12){
    const tx=clamp(x,left,left+W),ty=clamp(y,top,top+H);
    const len=Math.hypot(x-tx,y-ty);
    if(len<30)continue;
    let score=len+Math.abs(len-84)*1.4;
    if(ty>=y && tx>=m.box.x && tx<=m.box.x+m.box.w && !m.hero)score+=560;
    for(const a of marks){
      const b=a.box;
      if(a.x>=left-12&&a.x<=left+W+12&&a.y>=top-12&&a.y<=top+H+12)score+=100000;
      if(b.x+b.w>left-4&&b.x<left+W+4&&b.y+b.h>top-4&&b.y<top+H+4)
        score+=a===m || a===partner?3000:a.print?720:220;
    }
    if(partner && (partner.x-x)*(tx-x)+(partner.y-y)*(ty-y)>0) score+=200;
    if(ty>y && tx===x) score+=90;
    if(best && score>=best.score)continue;
    const around=m.print && (m.side?ty<y:ty>y);
    const turns=around?[m.box.x+3,m.box.x+m.box.w-3]:[x];
    for(const side of turns){
      const toX=clamp(side,left,left+W);
      let total=score+Math.abs(side-toX)*.45+Math.abs(x-side)*.28;
      for(const a of marks){
        if(a===m)continue;
        if(crossing(x,y,side,y,a.box) || crossing(side,y,toX,ty,a.box)) total+=1600;
      }
      if(!best || total<best.score)best={left,top,tx:toX,ty,side,score:total};
    }
  }
  if(!best)best={left:0,top:0,tx:W/2,ty:H,side:x};
  el.style.left=best.left+"px";el.style.top=best.top+"px";
  const aim=best.side===x?"":" H"+best.side;
  line.firstElementChild.setAttribute("d","M"+x+" "+y+aim+" L"+best.tx+" "+best.ty);
}
function pick(m,by){
  if(!m)return;
  if(entry || (preview===m.n && source==="tap")) choose(m.n);
  else note(m,"tap");
}

function dismiss(returning=true){
  results.hidden=$("dismiss").hidden=true;
  query.value="";query.blur();results.replaceChildren();hits=null;
  if(returning && !entry) restore();
}
function lookup(){
  if(!sky)return;
  if(entry) close(false);
  note();snapshot();
  hits=search(sky.index,query.value);
  results.innerHTML=hits.flatMap(r=>r.pages.map(n=>{
    const alias=r.name!==n.e.name?'<i class="see"> / '+escape(n.e.name)+'</i>':"";
    return '<button data-to="'+escape(n.id)+'">'+glyph(n.e.type)+'<span class="entry"><strong>'+escape(r.name)+'</strong>'+
      alias+'</span><span class="dots"></span><em>'+n.e.lastSeen+'</em></button>';
  })).join("")||"<p>No matches</p>";
  results.hidden=$("dismiss").hidden=false;
  results.scrollTop=0;
}
function read(to){
  mode=to;
  $("read").innerHTML=reading(sky,entry,mode,links);
  $("read").scrollTop=0;
  for(const id of ["facts","story","ties"]) $(id).setAttribute("aria-pressed",id===mode);
}
function close(revert=true){
  entry=null;links=[];trail=[];card.hidden=true;
  for(const id of ["read","identity","detail","ties"]) $(id).replaceChildren();
  tint();if(revert)restore();
}
function choose(n,follow=false){
  if(!n)return;
  snapshot();note();dismiss(false);
  if(!follow)trail=[];
  entry=n;
  const e=n.e;
  const alias=e.aliases.filter(a=>a.name!==e.name);
  const identity='<h1>'+escape(e.name)+'</h1>'+
    (alias.length?'<div class="alias">'+escape(alias[0].name)+'</div>':"")+
    '<span class="kind">'+glyph(e.type)+kind(e.type)+'</span><span class="last">Last <em>'+e.lastSeen+
    '</em></span><div class="clue">'+escape(clue(sky,n))+'</div>';
  $("identity").innerHTML=identity;
  $("identity").scrollTop=0;
  $("back").hidden=!trail.length;
  $("ties").textContent=n.links.size+(n.links.size===1?" tie":" ties");
  $("ties").disabled=!n.links.size;
  card.hidden=false;
  links=evidence(sky,n);
  read("facts");
  detail();
  tint();
}
function follow(id){
  const n=sky.byId.get(id);
  if(n && entry.links.has(id)){trail.push(entry);choose(n,true);}
}
function detail(){
  const label=n=>glyph(n.e.type)+'<b>'+escape(n.e.name)+'</b> <em>'+n.e.lastSeen+'</em>';
  const d=$("detail");
  if(!links.length){d.innerHTML="";return;}
  d.innerHTML='<canvas id="cut"></canvas><div id="subject">'+label(entry)+'</div>'+links.map(r=>
    '<div class="span" data-to="'+escape(r.n.id)+'"><svg class="bridge" aria-hidden="true"><path class="thread"/><path class="arrow"/></svg>'+
    '<div class="reason"><i>'+escape((r.reverse?r.n.e.name+" ":"")+r.reason)+'</i><small>Linked in <em>'+r.f.chapter+'</em></small></div>'+
    '<button data-to="'+escape(r.n.id)+'">'+label(r.n)+'</button></div>').join("");
  // A line and its words enter together. Leave long extracts in the list.
  const rows=[...d.querySelectorAll(".span")];
  const keep=rows.map(el=>el.offsetHeight<=126 && el.scrollWidth<=d.clientWidth);
  if(d.offsetHeight && (d.scrollHeight>d.clientHeight || keep.some(ok=>!ok))){
    const available=links.filter((r,i)=>keep[i]);
    links=available.length<links.length?available:links.slice(0,-1);
    detail();
  } else bridge();
}
function bridge(){
  const d=$("detail");
  if(!links.length || !d.offsetHeight)return;
  const paper=$("cut"), W=d.clientWidth,H=d.clientHeight;
  const bounds=d.getBoundingClientRect(), mid=el=>{
    const b=el.getBoundingClientRect();
    return [b.x-bounds.x+b.width/2,b.y-bounds.y+b.height/2];
  };
  const [x,y]=mid($("subject").querySelector("svg"));
  const plates=[];
  for(const [i,row] of [...d.querySelectorAll(".span")].entries()){
    const r=links[i],[u,v]=mid(row.querySelector("button svg"));
    const top=row.offsetTop;
    const a=i?x-16:x+W*.15;
    const bend=i?v-1:(y+v)/2;
    const path=row.querySelector(".thread");
    path.setAttribute("d","M"+x+" "+(y-top)+" C"+a+" "+(bend-top)+" "+(i?x+5:u-35)+" "+(v-top)+" "+u+" "+(v-top));
    const l=path.getTotalLength(), k=r.reverse?20:l-17;
    const p=path.getPointAtLength(k),q=path.getPointAtLength(k+(r.reverse?-2:2));
    const arrow=row.querySelector(".arrow");
    arrow.setAttribute("d","M-7 -4L0 0 -7 4");
    arrow.setAttribute("transform","translate("+p.x+" "+p.y+") rotate("+(Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI)+")");
    plates.push([u,v]);
  }
  paper.width=W*2;paper.height=H*2;
  const ctx=paper.getContext("2d");ctx.scale(2,2);
  ctx.fillStyle="#e4dfd2";ctx.fillRect(0,0,W,H);
  ctx.lineWidth=1.15;ctx.strokeStyle="#505351";
  for(let j=-W*.4;j<H+W;j+=3.3){
    ctx.beginPath();
    ctx.moveTo(0,j);ctx.bezierCurveTo(W*.28,j+22,W*.42,j-W*.37,W,j-W*.26);ctx.stroke();
  }
  ctx.fillStyle="#f6efde";ctx.strokeStyle="#f6efde";
  ctx.shadowBlur=12;ctx.shadowColor="#f6efde";
  function open(cx,cy,a,b,theta){
    ctx.beginPath();ctx.ellipse(cx,cy,a,b,theta,0,Math.PI*2);ctx.fill();
  }
  open(W*.25,y,W*.41,44,.08);
  for(const [i,[u,v]] of plates.entries()){
    open(W*.73,v-6,W*.41,42,-.09);
    if(links[i].n===entry.mate)open(W*.39,(y+v)/2,W*.42,49,.55);
  }
}

function ask(on){
  $("ask").hidden=!on;
  if(!on)return;
  dismiss();note();
  $("num").max=book.last_chapter;
  $("num").value=sky?.view.pos??"";
  $("cancel").hidden=!sky;
  $("num").focus();$("num").select();
}
async function load(chapter,initial=false){
  const v=++version,id=entry?.id;
  play++;held=null;
  close();dismiss();note();ask(false);
  main.style.visibility="hidden";
  const wiki=new Wiki("../../data");
  const manifest=await wiki.open(series);
  const data=await wiki.at(chapter);
  if(v!==version)return;
  sky=memory(data,manifest);pose=home();C=null;
  resize();
  const route=initial?parseRoute(location.hash):null;
  const target=route?.name==="entity"?route.id:id;
  if(target)choose(sky.byId.get(target));
  main.style.visibility="";
}
function error(e){
  console.error(e);
  main.style.visibility="";
  $("notice").hidden=false;
  $("notice").textContent="Chapter unavailable";
}
function start(){
  play++;drift++;
}
let drift=0;
const fingers=new Map();
let drag;
function pinch(){
  const [a,b]=fingers.values();
  return b?Math.hypot(a.x-b.x,a.y-b.y):0;
}
function dragTo(e){
  if(!fingers.has(e.pointerId))return;
  const p=fingers.get(e.pointerId),dx=e.clientX-p.x,dy=e.clientY-p.y;
  const old=pinch();p.x=e.clientX;p.y=e.clientY;
  drag.dist+=Math.hypot(dx,dy);
  if(drag.dist<=4)return;
  if(fingers.size>1) move({...pose,z:pose.z+Math.log(Math.max(pinch(),8)/Math.max(old,8))*1.85});
  else {
    const dt=Math.max(10,e.timeStamp-drag.time);
    drag.vx=dx/dt;drag.vy=dy/dt;drag.time=e.timeStamp;
    move({...pose,x:pose.x-dx/w,y:pose.y-dy/h});
  }
}
function release(e){
  if(!fingers.delete(e.pointerId)||fingers.size)return;
  if(e.type==="pointerup" && drag.dist<=4){
    const m=markAt(drag.id);
    if(m)pick(m,e.pointerType);
    else {note();dismiss();}
  } else if(!reduced() && e.timeStamp-drag.time<55 && Math.hypot(drag.vx,drag.vy)>.48){
    const ticket=++drift,{vx,vy}=drag;
    const t0=performance.now(),from={...pose};
    function step(t){
      if(ticket!==drift)return;
      const f=clamp((t-t0)/300),k=(1-(1-f)**3)*100;
      move({...from,x:from.x-vx*k/w,y:from.y-vy*k/h});
      if(f<1)requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
}
function bind(){
  window.addEventListener("resize",resize);
  visualViewport?.addEventListener("resize",resize);
  visualViewport?.addEventListener("scroll",resize);
  main.addEventListener("pointerdown",start,true);
  sea.onpointerdown=e=>{
    if(!C||e.target.closest("#preview")||e.button!==0||!$("ask").hidden)return;
    const target=e.target.closest("button");
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    sea.setPointerCapture(e.pointerId);
    drag={dist:fingers.size>1?10:0,id:target?.dataset.id,vx:0,vy:0,time:e.timeStamp};
  };
  sea.onpointermove=e=>{
    if(fingers.size)return dragTo(e);
    if(e.pointerType!=="mouse" || source==="tap" || e.target.closest("#preview"))return;
    const id=e.target.closest("button")?.dataset.id;
    clearTimeout(endTimer);
    if(id && preview?.id!==id)note(markAt(id),"hover");
    if(!id)endTimer=setTimeout(()=>{if(source==="hover")note();},170);
  };
  sea.onpointerleave=()=>{if(source==="hover")note();};
  sea.onpointerup=sea.onpointercancel=release;
  sea.onwheel=e=>{
    if(!C)return;e.preventDefault();start();
    move({...pose,z:pose.z+e.deltaY*(e.deltaMode?.055:.0019)});
  };
  $("labels").onclick=e=>{if(!e.detail)pick(markAt(e.target.closest("button").dataset.id),"keyboard");};
  $("preview").onclick=()=>choose(preview);
  $("chapter").onclick=()=>ask(true);
  $("cancel").onclick=()=>ask(false);
  $("minus").onclick=()=>$("num").stepDown();
  $("plus").onclick=()=>$("num").stepUp();
  $("ask").onsubmit=e=>{e.preventDefault();$("num").blur();load($("num").valueAsNumber).catch(error);};
  $("now").onclick=()=>{close();dismiss();move(home());};
  $("now").onpointerup=e=>{if(e.pointerType==="touch")$("now").click();};
  const slider=$("ruler");
  function scrub(e){
    const r=$("track").getBoundingClientRect();
    move({...pose,z:C.zmax*clamp((e.clientX-r.left)/r.width)});
  }
  slider.onpointerdown=e=>{slider.setPointerCapture(e.pointerId);scrub(e);};
  slider.onpointermove=e=>{if(slider.hasPointerCapture(e.pointerId))scrub(e);};
  query.oninput=query.onfocus=lookup;
  query.onkeydown=e=>{
    if(e.key==="Enter") results.querySelector("button")?.click();
    if(e.key==="ArrowDown"){e.preventDefault();results.querySelector("button")?.focus();}
  };
  $("dismiss").onclick=()=>dismiss();
  results.onclick=e=>choose(sky.byId.get(e.target.closest("button")?.dataset.to));
  $("close").onclick=()=>close();
  $("back").onclick=()=>choose(trail.pop(),true);
  for(const id of ["story","facts","ties"]) $(id).onclick=()=>read(id);
  card.onclick=e=>{const id=e.target.closest("button")?.dataset.to;if(id)follow(id);};
  window.addEventListener("keydown",e=>{
    start();
    if(e.key==="Escape"){
      if(!$("ask").hidden && sky)ask(false);
      else if(!results.hidden)dismiss();
      else if(entry)close();
      else note();
      return;
    }
    if(!C||e.target.matches("input")||!$("ask").hidden)return;
    if(e.key==="/"){e.preventDefault();query.focus();}
    if(e.key==="Home")$("now").click();
    if(e.key==="End")move({...pose,z:C.zmax});
    if(e.target===slider && e.key.startsWith("Arrow")){
      const dir=["ArrowLeft","ArrowUp"].includes(e.key)?-1:1;
      move({...pose,z:depth(Math.max(0,sky.view.pos-focus+dir))-depth(0)});
    } else if(e.key==="ArrowLeft"||e.key==="ArrowRight") move({...pose,x:pose.x+(e.key==="ArrowLeft"?-1:1)*80/w});
    else if(e.key==="ArrowUp"||e.key==="ArrowDown") move({...pose,y:pose.y+(e.key==="ArrowUp"?-1:1)*80/h});
  });
}

function review(){
  const frame=Number(params.get("frame")),action=params.get("play"),n=sky.byId.get("gray-eyed-inspector");
  if(!n || sky.view.pos!==279)return;
  const spelling=n.e.aliases[0]?.name;
  if(!spelling)return;
  const prefix=spelling.slice(0,4).toLowerCase();
  const type=q=>{query.value=q;lookup();};
  if(frame===2)note(markAt(n.id),"tap");
  if(frame===3)type(prefix);
  if(frame===4)choose(n);
  if(!action||frame)return;
  const t=play;
  const at=(ms,fn)=>setTimeout(()=>{if(t===play)fn();},reduced()?0:ms);
  if(action==="lookup"){
    at(185,()=>query.focus());
    at(335,()=>type(prefix.slice(0,2)));
    at(535,()=>type(prefix));
    at(1070,()=>results.querySelector("button")?.click());
    at(2450,()=>{if(links.length>1)follow(links[1].n.id);});
    at(3270,()=>$("back").click());
    at(4000,()=>$("close").click());
  }
  if(action==="explore"){
    const slide=(ms,d,f)=>{
      if(reduced())return at(ms,()=>f(1));
      at(ms,()=>{
        const start=performance.now();
        function step(now){
          if(t!==play)return;
          const u=clamp((now-start)/d);
          f(ease(u));
          if(u<1)requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      });
    };
    slide(120,430,u=>move({x:u*.085,y:-.03*u,z:0}));
    slide(635,800,u=>move({x:.085,y:-.03,z:u*(n.z-depth(0))}));
    at(1570,()=>note(markAt(n.id),"tap"));
    at(2260,()=>note());
    slide(2330,745,u=>move({...pose,x:.085+(1.13-.085)*u}));
    at(3860,()=>$("now").click());
  }
}

async function init(){
  const wiki=new Wiki("../../data");
  book=await wiki.open(series);
  $("book").textContent=book.title;
  document.title=book.title+" · Islands of Ink";
  await Promise.all(["500 22px 'EB Garamond'","italic 18px 'EB Garamond'","400 20px 'Old Standard TT'"].map(f=>document.fonts.load(f)));
  resize();bind();
  const saved=position.get(series);
  if(saved===null){press(w,h,[],0,0,0);ask(true);}
  else {await load(saved,true);if(params.has("frame"))review();}
  window.fogExplore={state,project};
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    document.documentElement.dataset.cwReady="1";
    if(sky&&params.has("play"))review();
  }));
}
init().catch(error);
