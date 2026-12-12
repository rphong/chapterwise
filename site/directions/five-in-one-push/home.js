import {Wiki,position} from "../../core/wiki.js";
import {rangeText} from "../../core/gate.js";
import {bookHref} from "../../core/routes.js";
import {libraryEntry,span,addr} from "./press.js";
import {arrange,esc,phone,plural} from "./fold.js";
import {surface,Sound} from "./resin.js";
import {paragraph,sourceKey,readPanel} from "./read.js";

const $=s=>document.querySelector(s),main=$("main"),dialog=$("dialog");
const sound=new Sound(),reduced=matchMedia("(prefers-reduced-motion: reduce)");
let still=new URLSearchParams(location.search).get("frame");
let books=[],reading=null,serial=0,flat=reduced.matches,playing=null,raf,drag=null,slow=false;
const savedKey=b=>"one-push:"+b.id;
const primary=b=>b===books[0];
const getBook=el=>books.find(b=>b.id===el.closest("[data-book]")?.dataset.book);
function button(action,label,cls="") {return `<button class="${cls}" data-act="${action}">${label}</button>`}
function tools() {
  $("#tools").innerHTML=books.some(b=>b.v)?
    button("sound",sound.ctx?"Sound on":"Sound off")+button("find",'<i class="glass"></i> Find'):"";
}
function number(b) {
  return `<form data-book="${b.id}"><label>Last chapter finished?
    <input type="number" required inputmode="numeric" aria-label="Last chapter finished?" min="${b.m.first_chapter}" max="${b.m.last_chapter}" value="${b.v?.pos??""}"></label>
    <button type="submit" class="primary">Set chapter</button></form>`;
}
function title(b) {
  const total=(b.m.last_chapter-b.m.first_chapter+1).toLocaleString("en-US");
  return `<div class="title"><a href="${esc(bookHref(b.id,"../../"))}">${esc(b.m.title)} <i>↗</i></a>`+
    (b.v?button("chapter",`Finished <b>${b.v.pos}</b> of ${total} ﹀`):`<span>${total} chapters</span>`)+"</div>";
}
function gaps(b) {
  return (b.gaps?`<div class="note">${b.gaps} · Not written yet</div>`:"")+
    (b.incomplete.length?`<div class="note">Incomplete sources · ${b.incomplete.map(span).join(", ")}</div>`:"");
}
function trial(p) {return p.example?"Example reread · nothing saved":"My rereads · saved here"}
function count(p) {
  const history=p.history.slice(-3);
  if(p.move&&history.at(-1)!==p.count()) history.push(p.count());
  return `<b>${history.join(" → ")} of ${p.window.length}</b> recap${p.window.length===1?"":"s"} up`;
}
function rim(p) {
  return `<div class="rim"><button data-act="choose">Ch. ${span(p.group)} ﹀</button>
    <div class="count" aria-live="polite">${count(p)}</div>
    ${button("choose",p.ticks.size?"Chapters reread &nbsp; "+rangeText(p.ticks):"Choose chapters","reread")}
    <small class="legend">${trial(p)}<span>Enlarged fold</span></small></div>`;
}
function shelf(b) {
  const p=b.press,m=primary(b),open=reading?.b===b,short=reading&&!open;
  const id=`data-book="${b.id}"`;
  const head=title(b);
  if(!b.v) return `<section ${id} class="book blank ${short?"short":""}">${head}
    <div class="unformed">${number(b)}</div></section>`;
  if(!p.group) return `<section ${id} class="book bare">${head}${gaps(b)}
    <div class="unformed"><div><h2>No recaps yet</h2>${button("find","Find a name","primary")}</div></div></section>`;
  const single=p.window.length===1;
  const who=p.hero.e;
  const mode=single?"single":open?(reading.early?"early":"read"):"fold";
  b.mode=mode;
  const sub=single?`<div class="hint">${paragraphEnd(b,p.hero)}</div>`:"";
  const tickKey=p.past.length?button("undo","Undo"):button("choose","Chapters");
  const back=p.example && p.takeBack();
  const option=back ? button("return","Push "+back+" back") : flat?button("choose","Settings"):button("slow",slow?"Normal speed":"Slow push");
  return `<section ${id} class="book ${m?"major":"minor"} ${single?"one":""} ${short?"short":""} ${open?"held":""}">
    ${head}${gaps(b)}
    <div class="strip">${button("go","Read "+esc(who.name))}<span>${count(p)}</span></div>
    ${rim(p)}
    <div class="stage">
      <div class="bed"><div class="labels"></div></div>
      <small class="mould">${single||open&&reading.early?"":open?"First set outlined":"Enlarged fold"}</small>
      ${sub}
      ${single?`<button class="singleKey primary"></button>`:""}
    </div>
    <div class="base"><div class="imprint"><span>${trial(p)}</span>${p.example?button("clear","Clear trial"):button("demo","Example trial")}</div>
    <div class="actions">${tickKey}${option}
    ${button("go","Read "+esc(who.name),"primary")}</div></div>
    <div class="plain"></div></section>`;
}
function paragraphEnd(b,r) {
  const f=r.facts.at(-1);
  return `<b>${addr(f)}</b> `+paragraph(b,{p:{text:f.text,to:f.chapter},facts:[f]});
}
function draw(b) {
  const a=b.arr,p=b.press;
  if(!a) return;
  const balls=a.update();
  const counter=b.el.querySelector(".count");
  if(counter.innerHTML!==count(p)) counter.innerHTML=count(p);
  const key=b.el.querySelector(".singleKey");
  if(key) key.textContent=(p.ticks.has(p.focus)?"Undo ":"Try ")+p.focus+" · "+(p.ticks.has(p.focus)?"Lower ":"Finish ")+plural(p.preview(p.focus).length,"recap");
  if(!flat) b.gpu.draw(a.w,a.h,balls);
}
function fallback() {
  if(flat) return;
  flat=true;
  finish();
  render();
}
function render() {
  tools();
  const live=books.some(b=>b.v);
  main.className=[reading?"open":"",!live?"new":"",flat?"flat":"",reading?.early?"initial":""].join(" ");
  main.innerHTML=books.map(shelf).join("")+(reading?readPanel(reading):"");
  for(const b of books) {
    b.el=main.querySelector('section[data-book="'+b.id+'"]');
    b.arr=null;
    const scene=b.el.querySelector(".bed");
    if(!scene) continue;
    if(flat) {
      b.el.querySelector(".plain").innerHTML=table(b);
      continue;
    }
    if(!scene.clientWidth) continue;
    if(!b.gpu) {
      try {
        b.canvas=document.createElement("canvas");
        b.gpu=surface(b.canvas,()=>{if(books.includes(b)) fallback()});
      } catch { fallback();return }
    }
    scene.insertBefore(b.canvas,scene.firstChild);
    b.arr=arrange(b,scene,b.mode);
    draw(b);
  }
}
function read(b,e,tab="latest",row=null,early=false,selected=null) {
  pause();
  dialog.close();
  reading={b,e,tab,row:row??b.rows.filter(r=>r.e===e).sort((a,c)=>c.p.to-a.p.to)[0],early,selected};
  render();
  scrollTo(0,0);
}
function table(b) {
  const p=b.press;
  return `<div class="days">${p.dates.map(d=>{
    const marked=p.ticks.has(d);
    return `<button data-try="${d}" class="${marked?"on":""}">${marked?"Undo":"Try"} ${d}<br>${marked?"↓":"↑"} ${plural(p.preview(d).length,"recap")}</button>`;
  }).join("")}</div>
  <table><caption>Required chapters by recap</caption><tbody>${p.window.map(r=>
    `<tr><td><button class="text" data-row="${r.i}">${esc(b.at(r.p.to).entities.get(r.e.id).name)}</button>
     <b>${r.up?"Up":"Needs "+rangeText(r.days.filter(d=>!p.ticks.has(d)))}</b>
     <div>Chapters ${rangeText(r.days)}</div>${paragraph(b,r)}</td></tr>`).join("")}</tbody></table>`;
}
function popup(body,b) {
  pause();
  dialog.innerHTML=`<div ${b?`data-book="${b.id}"`:""}><div class="bar">${button("close","Close ×")}</div>${body}</div>`;
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
function chooser(b) {
  const p=b.press;
  popup(`<h2>${esc(b.m.title)}</h2><div class="options">${button("demo","Example reread",p.example?"primary":"")}${button("mine","My rereads",p.example?"":"primary")}</div>
    <p>${trial(p)}. A recap pops when you’ve marked every chapter it cites. Tap a chapter here, or hold the centre to slow the wave. Drag down and back to reverse.</p>
    ${p.example?button("clear","Clear trial","text"):""}
    ${p.past.length?button("undo","Undo last press","text"):""}
    <label>Enlarged fold <select>${b.groups.map((g,i)=>`<option value="${i}" ${g===p.group?"selected":""}>${span(g)} (${plural(g.rows.length,"recap")})</option>`).join("")}</select></label>
    <p>Reread chapters &nbsp; ${p.ticks.size?rangeText(p.ticks):"None"}</p>
    ${table(b)}`,b);
}
function find() {
  popup('<h2>Find a name</h2><input type="search" placeholder="Name or alias" aria-label="Name or alias"><div id="results"></div>');
  const input=dialog.querySelector("input");
  input.oninput=()=>{
    const words=input.value.toLowerCase().trim().split(/\s+/);
    $("#results").innerHTML=books.filter(b=>b.v).map(b=>`<section data-book="${b.id}"><h3>${esc(b.m.title)}</h3>`+
      [...b.v.entities.values()].filter(e=>words.every(w=>[e.name,...e.aliases.map(a=>a.name)].join(" ").toLowerCase().includes(w)))
      .sort((a,c)=>c.facts.length-a.facts.length).map(e=>
        `<button data-name="${esc(e.id)}">${esc(e.name)} <small>${esc(e.aliases.map(a=>a.name).join(", "))}</small></button>`).join("")+"</section>").join("");
  };
  input.oninput();
  input.focus();
}
function pause() {
  if(playing) playing.time=null;
  cancelAnimationFrame(raf);
}
function finish() {
  pause();
  if(!playing) return;
  const {b}=playing,p=b.press;
  p.seek(p.move.finish,r=>sound.strike(r,p.move.hits.filter(h=>h.invert).findIndex(h=>h.r===r)*2));
  p.land();
  if(!p.example) localStorage.setItem(savedKey(b),JSON.stringify([...p.ticks]));
  playing=null;
  drag=null;
}
function step(to) {
  const {b}=playing,p=b.press;
  const m=p.move;
  p.seek(to,r=>sound.strike(r,m.hits.filter(h=>h.invert).findIndex(h=>h.r===r)*2));
  draw(b);
}
function loop(now) {
  if(!playing||dialog.open||reading) return;
  const p=playing.b.press,m=p.move;
  if(!drag?.manual) {
    const elapsed=playing.time===null?0:Math.min(80,now-playing.time);
    playing.phase+=elapsed*.12*(drag||slow ? .24 : 1);
    step(Math.floor(playing.phase));
  }
  playing.time=now;
  if(!drag && m.step===m.finish) {
    const compare=playing.compare,b=playing.b;
    finish();
    if(compare) read(b,b.press.hero.e,"story",b.press.hero);
    else render();
  } else raf=requestAnimationFrame(loop);
}
function resume() { if(playing&&!dialog.open&&!reading) {pause();raf=requestAnimationFrame(loop)} }
function start(b,d,origin,undo=false,compare=false) {
  finish();
  const p=b.press;
  if(!d||reading) return;
  const key=b.arr?.push;
  const xy=origin??(key?[key.x,key.y]:p.hero.point??[0,0]);
  const m=p.start(d,xy,undo);
  if(!m) return;
  playing={b,time:null,phase:0,compare};
  if(flat) {finish();if(compare) read(b,p.hero.e,"story",p.hero);else render();return}
  resume();
}
function hit(el) {return el.closest(".push,.singleKey")}
function dent(b,r,d) {
  const at=b.arr?.dents.find(q=>q.row===r && q.day===d);
  return at?[at.x,at.y]:[0,0];
}
function pressDent(b,r,d) {
  const p=b.press;
  const compare=p.example && r===p.hero && d===p.takeBack() && p.past.at(-1)===p.focus;
  start(b,d,dent(b,r,d),false,compare);
}
main.addEventListener("pointerdown",e=>{
  const press=hit(e.target);
  if(!press || e.button!==0 || !e.isPrimary) return;
  e.preventDefault();
  const b=getBook(press);
  const rect=b.el.querySelector(".bed").getBoundingClientRect();
  if(playing?.b!==b) start(b,b.press.focus,[e.clientX-rect.left,e.clientY-rect.top]);
  if(!playing) return;
  drag={y:e.clientY,at:b.press.move.step,manual:false,id:e.pointerId};
  press.setPointerCapture(e.pointerId);
});
main.addEventListener("pointermove",e=>{
  if(!drag||drag.id!==e.pointerId) return;
  const dy=e.clientY-drag.y;
  if(Math.abs(dy)>5) drag.manual=true;
  if(!drag.manual) return;
  const m=playing.b.press.move;
  const v=drag.at+Math.round(dy*m.finish/160);
  step(v);
  playing.phase=m.step;
});
function release(e) {
  if(!drag||drag.id!==e.pointerId) return;
  if(drag.manual && playing.b.press.move.step===0) {
    playing.b.press.move=null;
    playing=null;
    pause();
    render();
  }
  drag=null;
}
main.addEventListener("pointerup",release);
main.addEventListener("pointercancel",release);
dialog.addEventListener("close",()=>{dialog.innerHTML="";resume()});
dialog.addEventListener("change",e=>{
  if(!e.target.matches("select")) return;
  const b=getBook(e.target),p=b.press;
  finish();
  p.reset(b.groups[+e.target.value],p.example?undefined:p.ticks,p.example);
  render();
  chooser(b);
});
function saved(b) {
  const raw=localStorage.getItem(savedKey(b));
  if(!raw) return [];
  return JSON.parse(raw).filter(n=>b.v.byChapter.has(n));
}
document.addEventListener("click",e=>{
  const el=e.target.closest("button,a[data-name]");
  const b=getBook(e.target),p=b?.press;
  if(!el) {
    const bed=e.target.closest(".bed");
    if(bed&&b.arr) {
      const box=bed.getBoundingClientRect();
      const cell=b.arr.cells.find(c=>Math.hypot(c.x+box.left-e.clientX,c.y+box.top-e.clientY)<c.r*1.06);
      if(cell) read(b,cell.row.e,"recap",cell.row);
    }
    return;
  }
  if(el.type==="submit"&&el.form) return;
  if(hit(el)) {if(!e.detail) start(b,p.focus);return}
  e.preventDefault();
  const data=el.dataset;
  if(data.dent) return pressDent(b,p.rows[+data.i],+data.dent);
  if(data.name) return read(b,b.v.entities.get(data.name));
  if(data.row!==undefined) {
    const r=b.rows[+data.row];
    return read(b,r.e,"recap",r);
  }
  if(data.source) {
    const f=b.v.facts.get(data.source);
    const section=el.closest(".sources");
    section.outerHTML=sourceKey(b,reading.row,[f]);
    return;
  }
  if(data.try) {
    dialog.close();
    const d=+data.try;
    finish();
    if(p.focus!==d) {p.choose(d);render()}
    start(b,d);
    return;
  }
  switch(data.act) {
    case "find": find(); break;
    case "slow":slow=!slow;render();break;
    case "return":pressDent(b,p.hero,p.takeBack());break;
    case "clear": case "demo": case "mine":
      dialog.close();
      finish();
      p.reset(p.group,data.act==="mine"?saved(b):data.act==="clear"?[]:undefined,data.act!=="mine");
      render();
      break;
    case "sound":
      if(sound.ctx) sound.stop();
      else try {sound.enable()} catch {el.textContent="Silent";return}
      tools(); break;
    case "choose": chooser(b);break;
    case "chapter":popup(number(b),b);break;
    case "close":dialog.close();break;
    case "go":read(b,p.hero.e);break;
    case "key":popup(sourceKey(b,reading.row,[reading.row.facts.at(-1)]),b);break;
    case "story":case "latest":case "mentions":read(b,reading.e,data.act);break;
    case "back":reading=null;render();resume();break;
    case "undo":
      dialog.close();finish();start(b,p.past.at(-1),null,true);break;
    case "retry":load();break;
  }
});
document.addEventListener("keydown",e=>{
  if(dialog.open) return;
  if(e.key==="/" && !e.target.matches("input")) {e.preventDefault();find()}
  if(e.key==="Escape"&&reading) {reading=null;render();resume()}
});
document.addEventListener("submit",e=>{
  e.preventDefault();
  const b=getBook(e.target),n=e.target.querySelector("input").valueAsNumber;
  if(!Number.isInteger(n)||n<b.m.first_chapter||n>b.m.last_chapter) return;
  const id=b.id;
  const keep=b.v?saved(b).filter(d=>d<=n):[];
  blank();
  if(localStorage.getItem(savedKey(b))) localStorage.setItem(savedKey(b),JSON.stringify(keep));
  position.set(id,n);
  still=null;
  load();
});
function blank() {
  serial++;
  pause();playing=drag=reading=null;
  main.replaceChildren();
  $("#tools").replaceChildren();
  dialog.close();dialog.replaceChildren();
  sound.stop();
  const old=books;
  books=[];
  for(const b of old) b.gpu?.dispose();
  delete document.documentElement.dataset.cwReady;
}
function pose() {
  const b=books[0],p=b?.press;
  if(!p?.hero) return;
  const row=p.hero;
  const xy=b.arr?.push;
  const origin=xy?[xy.x,xy.y]:[0,0];
  if(still==="1" && xy && !flat) {
    const m=p.start(p.focus,origin);
    const first=m.hits.find(h=>h.invert);
    if(first) {
      p.seek(Math.floor(first.time*120)+3);
      draw(b);
      p.seek(0);
    }
    p.move=null;
  } else if(still==="2" && row.days.length>1 && p.fold.includes(row)) {
    p.record(p.focus,origin);
    const d=p.takeBack();
    if(!d) return;
    p.record(d,dent(b,row,d),true);
    read(b,row.e,"story",row);
  } else if(still==="3") {
    p.record(p.focus,origin,true);
    const quotes=[row.facts[2],row.sources.get(p.focus)?.find(f=>f.order===7)].filter(Boolean);
    read(b,row.e,"recap",row,true,quotes);
  }
}
async function load() {
  blank();
  const epoch=serial;
  main.innerHTML='<div class="loading">Opening your library…</div>';
  try {
    const wiki=new Wiki("../../data");
    const {series}=await wiki.index();
    const ready=await Promise.all(series.map(async ({id},i)=>{
      const manifest=await wiki.manifestOf(id);
      const n=position.get(id);
      const pos=still==="4"||still==="first"||!n?null:still==="3"?(i?null:Math.min(n,12)):n;
      const view=pos&&pos>=manifest.first_chapter&&pos<=manifest.last_chapter?await wiki.viewOf(id,pos):null;
      return libraryEntry(manifest,view);
    }));
    if(epoch!==serial) return;
    books=ready;
    render();
    pose();
    await document.fonts.ready;
    requestAnimationFrame(()=>{if(epoch===serial) document.documentElement.dataset.cwReady="1"});
  } catch(err) {
    if(epoch!==serial) return;
    console.warn(err);
    main.innerHTML='<div class="loading">Couldn’t open the library. '+button("retry","Retry","primary")+'</div>';
  }
}
addEventListener("resize",()=>{if(books.length) render()});
reduced.addEventListener("change",()=>{flat=reduced.matches;finish();render()});
addEventListener("storage",e=>{if(e.key?.endsWith(":pos")) load()});
load();
