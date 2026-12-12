import { Wiki, position } from "../../core/wiki.js";
import { synopsisFor, rangeText } from "../../core/gate.js";
import { dictionary, newest, tokens } from "./words.js";
import { paint, grain } from "./keys.js";

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, ch =>
  ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[ch]);
const count = (n, noun) => n+" "+noun+(n === 1 ? "" : "s");
const svg = (d, w=24) => '<svg width="'+w+'" height="'+w+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9"/></svg>';
const left = svg("M20 12H3m7-7-7 7 7 7");
const right = svg("M4 12h17m-7-7 7 7-7 7");
const lens = svg("M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6");
const logo = '<svg width="42" height="34" viewBox="0 0 42 34" aria-hidden="true"><path d="M2 5Q11 3 19 12V32Q11 24 2 25ZM22 12Q30 3 39 5V25Q30 24 22 32Z" fill="currentColor"/><path d="M11 2Q16 3 21 8Q26 3 31 2" stroke="currentColor" stroke-width="2.8" fill="none"/></svg>';
const mobile = matchMedia("(max-width: 720px)");
const stage = $("#stage"), dialog = $("#reader");
const wiki = new Wiki("../../data"), sid = "lotm", book = await wiki.open(sid);
const chapter = position.get(sid);
const frame = new URLSearchParams(location.search).get("frame");
let view, dict, states = [], state, person, mode, drag;

function header() {
  const gaps = view?.missing.length ? rangeText(view.missing)+" not written yet" : "";
  $("header").innerHTML = '<div class="brand">'+logo+'Chapterwise</div><div class="title">'+esc(book.title)+'</div>' +
    (view ? '<div class="place"><b>Through chapter '+view.pos+'</b><span>'+gaps+'</span></div>' : "");
}

function flags(f) {
  let label = "";
  if (f.correctedBy) label += " · Corrected in chapter "+f.correctedBy.chapter;
  if (f.corrects && view.facts.has(f.corrects)) label += " · Corrects chapter "+view.facts.get(f.corrects).chapter;
  return label;
}
function cite(f) {
  return "Chapter "+f.chapter+", fact "+(f.order+1)+flags(f);
}
function excerpt(f, lit, underline = []) {
  const text = esc(dict.copy.get(f.id));
  return text.replace(/\p{L}+(?:-\p{L}+)*/gu, s => {
    const t=s.toLowerCase();
    if (lit.includes(t)) return "<mark>"+s+"</mark>";
    return underline.includes(t) ? "<u>"+s+"</u>" : s;
  });
}

function reset() {
  states = [];
  person = null;
  mode = "keys";
  state = {query:[], page:0, held:null, ...dict.bank([])};
}
function back() {
  if (states.length) {
    state = states.pop();
    person = null;
    mode = "keys";
  } else reset();
}
function press(key) {
  states.push(state);
  const query = [...state.query, key.t];
  state = {query, page:0, held:key, ...dict.bank(query)};
  if (state.ids.size === 1) {
    person = view.entities.get([...state.ids][0]);
    mode = "match";
  }
}
function slotWidth(key) {
  return 2.6 + key.t.length;
}
// Place the best next key against the inside edge of the pressed key.
// Reserve the pressed key's actual width even if the new labels differ.
function layout() {
  const cols = mobile.matches ? 2 : 3;
  const {held, keys, page} = state;
  const size = held ? 5 : 6;
  const next = keys.slice(page*size,page*size+size);
  const slots = Array(6).fill(null);
  if (held) {
    const home = held.slot;
    slots[home] = held;
    const distance = i => Math.abs(i%cols-home%cols)+1.25*Math.abs(Math.floor(i/cols)-Math.floor(home/cols));
    const order = [0,1,2,3,4,5].filter(i=>i!==home).sort((a,b)=>distance(a)-distance(b));
    next.forEach((k,i) => slots[order[i]] = {...k, slot:order[i]});
  } else {
    next.forEach((k,i) => {
      const slot = mobile.matches ? [0,1,3,2,4,5][i] : i;
      slots[slot] = {...k,slot};
    });
  }
  const rows=[];
  for (let i=0;i<6;i+=cols) {
    const row=slots.slice(i,i+cols);
    const weights=row.map(k=>k ? slotWidth(k) : 7);
    const sum=weights.reduce((total,n)=>total+n);
    row.forEach((k,j) => {
      if (!k) return;
      k.width = weights[j]/sum;
      if (held && row.includes(held) && held.cols === cols) {
        const spare = held.start;
        const shift = held.slot%cols;
        const prior = weights.slice(0,shift).reduce((total,n)=>total+n,0);
        const after = sum-prior-weights[shift];
        k.width = j<shift ? spare*weights[j]/prior : j===shift ? held.share : (1-held.share-spare)*weights[j]/after;
      }
      k.start = row.slice(0,j).reduce((s,v,a)=>s+(v ? v.width : weights[a]/sum),0);
      k.share = k.width;
      k.cols = cols;
    });
    rows.push(row);
  }
  state.slots=slots;
  state.next=next[0];
  state.pages=Math.ceil(keys.length/size);
  return rows;
}

function cap(label, attrs, tone, small="") {
  return '<button class="cap '+tone+'" '+attrs+'><span class="travel"><canvas aria-hidden="true"></canvas><span class="face">'+
    (small ? '<span class="legend">'+small+'</span>' : '')+
    '<span class="letter">'+esc(label)+'</span></span></span></button>';
}
function keycap(k) {
  if (!k) return '<span></span>';
  const isHeld=state.held===k;
  const suggested = !state.held && k.t===dict.preview;
  const chosen = mode==="match" && states.at(-1).held?.t===k.t;
  const tone = isHeld || chosen ? "lit down" : suggested ? "lit" : "plain";
  const title = count(k.count,"fact")+(isHeld && mode!=="match" ? " about "+count(state.ids.size,"subject") : "");
  return cap(k.t,'data-i="'+k.slot+'" aria-label="'+esc(k.t)+', '+title+(isHeld?", undo":"")+'"',tone,title);
}
const action = (id,html) => '<button data-do="'+id+'">'+html+'</button>';
function foot() {
  const start = action("find",lens+"Start elsewhere");
  const more = state.pages>1 ? action("page","More words"+right) : "";
  if (mode==="found") return '<footer>'+action("back",left+"Back one word")+action("clear","Start again")+'</footer>';
  if (mode==="match") return '<footer>'+action("back",left+"Back one word")+ action("lift","Open latest facts"+right)+'</footer>';
  return '<footer>'+(state.query.length && mobile.matches ? action("find",lens+"Find") : start)+(state.query.length ? action("list","See "+count(state.facts.length,"fact")) :
    '<span class="hint">Tap one key at a time or glide between them</span>')+more+'</footer>';
}

function prompt() {
  const {query, facts, ids} = state;
  if (mode==="match") {
    const f=facts.slice().sort(newest)[0];
    return '<div class="lead"><h1>'+(facts.length===1 ? "One match." : "One subject.")+'</h1><p>'+cite(f)+'</p></div>'+
      '<p class="sample">'+excerpt(f,query)+'</p>';
  }
  if (query.length) {
    return '<div class="lead"><h1>What else?</h1><p>Every key shares a fact with your word. Slide to one, or tap it.</p></div>'+
      '<div class="narrow"><div class="equation">'+query.map(esc).join(' + ')+' + <i>?</i></div>'+
      '<p>'+count(facts.length,"fact")+" about "+count(ids.size,"subject")+'</p></div>';
  }
  const f=dict.source;
  return '<div class="lead"><h1>Who was it?</h1><p>Find a name without typing it. Each word you tap changes the keys.</p></div>'+
    (f ? '<p class="sample">'+excerpt(f,[dict.preview],dict.seed)+'</p>' : "");
}

function keyRow(row, keep) {
  const sizing=row.map(k=>(k ? k.width : 1/row.length)+"fr").join(" ");
  return '<div class="bank" style="grid-template-columns:'+sizing+'">'+row.map(k=>
    keep && !keep.has(k) ? '<span></span>' : keycap(k)).join("")+'</div>';
}

function resultBoard() {
  // Reuse the bank that was under the pointer. The intersection can have
  // no further keys, so rebuilding from the new postings loses both slots.
  const before=states.at(-1), cols=mobile.matches ? 2 : 3;
  const keep=new Set([before.held,state.held].filter(Boolean));
  const rowStart=Math.floor(state.held.slot/cols)*cols;
  const print='<button data-do="lift" class="result"><span>'+esc(person.name)+'</span></button>';
  const hint='<button class="release" data-do="lift">'+svg("M12 16V2m-5 5 5-5 5 5M4 16c0 6 16 6 16 0",30)+'Lift for latest facts</button>';
  const row=keyRow(before.slots.slice(rowStart,rowStart+cols),keep);
  if (mobile.matches) return rowStart===0 ? row+print+hint : rowStart===cols ? print+row+hint : print+hint+row;
  const title='<div class="answer">'+print+hint+'</div>';
  return rowStart===0 ? row+title : title+row;
}
function keyboard() {
  const matched=mode==="match";
  const keys=matched ? resultBoard() : layout().map(row=>keyRow(row)).join("");
  return '<div class="top">'+prompt()+'</div><div class="well '+(matched ? "revealed" : "")+'">'+keys+'</div>'+foot();
}
function passage(f) {
  return '<article><b>Chapter '+f.chapter+flags(f)+'</b><p>'+esc(dict.copy.get(f.id))+'</p></article>';
}
function found() {
  return '<div class="latest"><div class="identity"><h1>'+esc(person.name)+'</h1><p>Latest facts</p></div>'+
    '<div class="facts">'+person.facts.slice().sort(newest).slice(0,2).map(passage).join("")+'</div></div>'+
    '<div class="well final"><div class="bank">'+state.query.slice(-2).map(t=>
      cap(t,'data-do="back" aria-label="Back one word"',"plain")).join("")+
      cap("Story", 'data-do="story"', "lit story")+'</div></div>'+foot();
}
function render() {
  stage.className=mode + (state.query.length ? " narrowed" : " opening");
  stage.innerHTML=mode==="found" ? found() : keyboard();
  finish();
}

function fit(el) {
  let size = parseFloat(getComputedStyle(el).fontSize);
  const limit=el.parentElement.clientWidth;
  if (el.scrollWidth>limit) {
    el.style.fontSize=(size*limit/el.scrollWidth*.98)+"px";
  }
}

function finish() {
  stage.querySelectorAll("canvas").forEach(paint);
  stage.querySelectorAll(".letter,.result span,.lead h1,.legend").forEach(el=>fit(el));
  draw();
}

function draw() {
  const layer=$("#trace");
  layer.innerHTML="";
  if (mode==="found") return;
  const page=$("#case").getBoundingClientRect();
  const small=mobile.matches, w=page.width, h=page.height;
  layer.setAttribute("viewBox","0 0 "+w+" "+h);
  const box=el=>{
    const r=el.getBoundingClientRect();
    return { x:r.x-page.x, y:r.y-page.y, w:r.width, h:r.height,
      cx:r.x-page.x+r.width*.5, cy:r.y-page.y+r.height*.5 };
  };
  const path=(d,color,width,cls="")=>'<path class="'+cls+'" fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round" d="'+d+'"/>';
  const yellow="#fff034", red="#bc2813";
  const unit=small ? .58 : 1;
  const mark = $(".sample mark");
  const hot = $('.cap.lit');
  if (!hot) return;
  if (!state.query.length && mark) {
    const a=box(mark), b=box(hot);
    const x=a.x+a.w+4,y=a.y+a.h-2, end=b.cx+b.w*.24, bottom=b.y+14*unit;
    const edge=w-(small ? 8 : 24);
    const bend=small ? 21 : 66;
    let d='M'+(a.x-2)+' '+y+' Q'+a.cx+' '+(y-5)+' '+x+' '+y;
    d+=' C'+(x+25*unit)+' '+(y+2)+' '+edge+' '+(y-10)+' '+edge+' '+(y+bend);
    d+=' C'+edge+' '+(bottom-8)+' '+(end+21*unit)+' '+(bottom-85*unit)+' '+end+' '+bottom;
    layer.innerHTML=path(d,yellow,5*unit)+path('M'+(end-12*unit)+' '+(bottom-23*unit)+' L'+end+' '+bottom+' l'+(24*unit)+' '+(-14*unit),yellow,5*unit);
    return;
  }
  const matched=mode==="match";
  const lead=matched ? states.at(-1).held : state.held;
  const target=matched ? state.held : state.slots.find(k=>k && k.t===state.next?.t);
  const button=k=>k && $('[data-i="'+k.slot+'"]');
  if (!button(lead) || !button(target)) return;
  const a=box(button(lead)), b=box(button(target));
  const dir=Math.sign(b.cx-a.cx), x1=a.cx+dir*a.w*.32, x2=b.cx-dir*b.w*.285;
  const y1=a.y+a.h*.178,y2=b.y+b.h*(matched ? .18 : .155);
  const arch=small ? 61 : 119;
  const curve='M'+x1+' '+y1+' C'+(x1+dir*15*unit)+' '+(y1-arch)+' '+(x2-dir*40*unit)+' '+(y2-arch)+' '+x2+' '+y2;
  const dot=(x,y)=>'<circle cx="'+x+'" cy="'+y+'" r="'+(11*unit)+'" fill="'+red+'"/><circle cx="'+x+'" cy="'+y+'" r="'+(19*unit)+'" stroke="'+red+'" stroke-width="'+(2*unit)+'" fill="none"/>';
  layer.innerHTML=path(curve,yellow,13*unit)+path(curve,red,5*unit,"sweep")+dot(x1,y1)+
    (matched?dot(x2,y2):path('M'+(x2-18*unit*dir)+' '+(y2-18*unit)+' L'+x2+' '+y2+' l'+(7*unit*dir)+' '+(-24*unit),red,5*unit));
}

function openReader(title, content) {
  dialog.innerHTML = '<div class="bar"><h2 id="dialog-title">'+esc(title)+'</h2>'+action("close","Close")+
    '</div><div class="body">'+content+'</div>';
  dialog.showModal();
  dialog.scrollTop=0;
}
function story() {
  const {pieces,uncovered}=synopsisFor(person);
  const items=uncovered.map(f=>({end:f.chapter, order:f.order, html:passage(f)}));
  for (const p of pieces) {
    const label=p.from===p.to ? "Chapter "+p.to : "Chapters "+p.from+"–"+p.to;
    items.push({end:p.to, order:0, html:'<article><b>'+label+'</b><p>'+esc(dict.copy.get(p))+'</p></article>'});
  }
  for (const n of view.missing) {
    const prior=items.at(-1);
    if (prior?.gap && prior.end===n-1) prior.end=n;
    else items.push({gap:true,end:n,start:n,order:0});
  }
  const text=items.sort((a,b)=>b.end-a.end || b.order-a.order).map(it=>it.gap ?
    '<p class="gap">'+it.start+(it.end===it.start ? "" : "–"+it.end)+' not written yet</p>' : it.html).join("");
  openReader(person.name,"<h3>Story so far</h3>"+text);
}
function find(listOnly=false) {
  openReader(listOnly ? "Matching facts" : "Start elsewhere",
    (listOnly?"":'<input type="search" aria-label="Name or clue" placeholder="Type a name or a word">')+'<div id="options"></div>');
  const update = value => {
    const needle=value.trim().toLowerCase();
    const names=dict.subjects.filter(e=>e.facts.length && [e.name,...e.aliases.map(a=>a.name)].some(s=>s.toLowerCase().includes(needle)));
    const words=needle ? [...dict.postings.keys()].filter(t=>t.startsWith(needle)).sort((a,b)=>a.length-b.length || a.localeCompare(b)).slice(0,12) : [];
    $("#options").innerHTML=listOnly ? state.facts.slice().sort(newest).map(f=>
      '<button data-about="'+esc(f.about)+'">'+esc(view.entities.get(f.about).name)+passage(f)+'</button>').join("") :
      words.map(t=>'<button data-word="'+esc(t)+'">'+esc(t)+' <small>'+count(dict.postings.get(t).size,"fact")+'</small></button>').join("")+
      names.map(e=>'<button data-about="'+esc(e.id)+'">'+esc(e.name)+'</button>').join("") ||
      "<p>No match through chapter "+view.pos+".</p>";
  };
  update("");
  const input=dialog.querySelector("input");
  if (input) { input.addEventListener("input",()=>update(input.value)); input.focus(); }
}
function settle() {
  if (mode==="match") mode="found";
  render();
  if (mode==="keys" && state.query.length && !state.keys.length) find(true);
}
function retrace() {
  back();
  if (mode==="match") mode="keys";
  render();
}
function animateKeys() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const el of document.querySelectorAll(".cap:not(.down) .travel")) {
    el.animate([{transform:"translateY(17%) scale(.96)",filter:"brightness(.66)"},{transform:"none",filter:"none"}],
      {duration:235, easing:"cubic-bezier(.25,.68,.24,1)"});
  }
}

document.addEventListener("click",e=>{
  const b=e.target.closest("button");
  if (!b) return;
  const {about,word,i}=b.dataset;
  if (about) {
    dialog.close();
    person=view.entities.get(about);
    mode="found";
    render();
    return;
  }
  if (word) {
    dialog.close();
    reset();
    press({t:word,count:dict.postings.get(word).size,slot:mobile.matches ? 3 : 2});
    settle();
    return;
  }
  if (i!==undefined && e.detail===0) {
    if (mode==="match") settle();
    else if (state.held===state.slots[i]) retrace();
    else { press(state.slots[i]); settle(); }
    (stage.querySelector(".cap:not(.down)") ?? stage.querySelector("button"))?.focus();
    return;
  }
  switch (b.dataset.do) {
    case "find": find(); break;
    case "list": find(true); break;
    case "back": retrace(); break;
    case "clear": reset(); render(); break;
    case "story": story(); break;
    case "lift": settle(); break;
    case "close": dialog.close(); break;
    case "page": state.page=(state.page+1)%state.pages; render(); animateKeys(); break;
  }
});

stage.addEventListener("pointerdown",e=>{
  const key=e.target.closest("[data-i]");
  if (!key || e.button!==0 || drag) return;
  e.preventDefault();
  stage.setPointerCapture(e.pointerId);
  const slot=Number(key.dataset.i);
  const k=mode==="match" ? states.at(-1).slots[slot] : state.slots[slot];
  drag={id:e.pointerId, x:e.clientX,y:e.clientY,slot,depth:states.length,undo:k===state.held && mode==="keys"};
  if (!drag.undo && mode==="keys") {
    press(k);
    render();
    if (mode==="keys") animateKeys();
  }
});
stage.addEventListener("pointermove",e=>{
  if (drag?.id!==e.pointerId || Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<14) return;
  const target=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-i]");
  if (!target) return;
  const i=Number(target.dataset.i);
  if (i===drag.slot) return;
  const prior=states.at(-1)?.held;
  if (prior && prior.slot===i && states.length>drag.depth) {
    back();
  } else if (mode==="keys") press(state.slots[i]);
  else return;
  drag.slot=i;
  drag.undo=false;
  drag.x=e.clientX;
  drag.y=e.clientY;
  render();
});
stage.addEventListener("pointerup",e=>{
  if (drag?.id!==e.pointerId) return;
  if (drag.undo) back();
  drag=null;
  settle();
});
stage.addEventListener("pointercancel",e=>{
  if (drag?.id!==e.pointerId) return;
  while (states.length>drag.depth) back();
  drag=null;
  render();
});

function setFrame() {
  reset();
  if (["2","3","4"].includes(frame) && dict.preview) {
    layout();
    press(state.slots.find(k=>k?.t===dict.preview));
    if (frame!=="2" && mode==="keys") {
      layout();
      if (state.next) press(state.slots.find(k=>k?.t===state.next.t));
    }
    if (frame==="4" && mode==="match") mode="found";
  }
  render();
}

grain();
if (!Number.isInteger(chapter) || chapter<book.first_chapter || chapter>book.last_chapter) {
  header();
  stage.innerHTML='<form><label>Last chapter finished<input type="number" required min="'+book.first_chapter+'" max="'+book.last_chapter+'"></label><button>Open</button></form>';
  stage.querySelector("form").onsubmit=e=>{
    e.preventDefault();
    position.set(sid,stage.querySelector("input").valueAsNumber);
    location.reload();
  };
} else {
  view=await wiki.at(chapter);
  header();
  dict=dictionary(view);
  setFrame();
  window.addEventListener("resize",render);
}
await document.fonts.ready;
if (view) render();
await new Promise(resolve=>requestAnimationFrame(resolve));
document.documentElement.dataset.cwReady="1";
