import { Wiki, position } from "../../core/wiki.js";
import { weight, synopsisFor, rangeText } from "../../core/gate.js";
import { homeHref, parseRoute, seriesFromUrl } from "../../core/routes.js";
import { indexView, opening, escape as esc, dateOrder, keys } from "./matches.js";
import { strikeFor, CutAudio, rate, trace } from "./strike.js";
import { Projection } from "./project.js";
import { light } from "./light.js";

const $ = selector => document.querySelector(selector);
const main = $("main");
const sid = seriesFromUrl(location.search) === "mini" ? "mini" : "lotm";
const frame = new URLSearchParams(location.search).get("frame");
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const icon = (path,size=21) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const back = icon("M16 4l-8 8 8 8",17), down = icon("M5 9l7 7 7-7",15);
const magnify = icon("M16 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0Zm-2 5 7 6");
const soundIcon = enabled => icon("M3 9h4l5-5v16l-5-5H3Z"+(enabled?"M16 8q4 4 0 8M19 5q7 7 0 14":"M16 9l6 6m-6 0 6-6"));
const speaker=new CutAudio();
const clock=rate*.7;
const fonts=Promise.all(["450 24px Newsreader","italic 400 48px Newsreader","550 22px Newsreader"].map(s=>document.fonts.load(s)));
let generation=0, manifest, view, index, people, cut, origin, guide, camera, reading, sample, last, duration;
let raf, resize, drag, sound=false, running=false, direction=1;
const number=n=>n.toLocaleString("en-US");
const through=()=>`All files through ${view.pos}`;
const filename=t=>index.name(t.row.fact.about,t.row.fact.chapter);
const finished=()=>`Finished <b>${view.pos}</b> of ${number(manifest.last_chapter)} ${down}`;
const amount=n=>`${number(n)} ${n===1?"fact":"facts"}`;
const entity=id=>view.entities.get(id);
const action=(id,fn)=>{ const el=$("#"+id); if(el) el.onclick=fn; };
const detail=(e,txt=e.name)=>`<button data-who="${esc(e.id)}">${esc(txt)}</button>`;

function stop() {
  cancelAnimationFrame(raf);
  running=false;
  speaker.stop();
  if ($("#play")) $("#play").innerHTML=playText();
}
function discard() {
  stop();
  speaker.dispose();
  sound=false;
  cancelAnimationFrame(resize);
  camera?.clear();
  view=index=people=origin=cut=guide=reading=camera=drag=null;
  main.className="";
  main.replaceChildren();
  document.getSelection()?.removeAllRanges();
  delete document.documentElement.dataset.cwReady;
  return ++generation;
}
function ready(id) {
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if (generation===id) document.documentElement.dataset.cwReady="1";
  }));
}

async function open(n,record=false,save=false) {
  const id=discard();
  const wiki=new Wiki("../../data");
  if(save) {
    position.set(sid,n);
    history.replaceState(null,"",`?series=${sid}`);
  }
  const m=await wiki.open(sid);
  if (generation!==id) return;
  manifest=m;
  document.title=`${manifest.title} · Match Cut`;
  if (!Number.isInteger(n)||n<m.first_chapter||n>m.last_chapter) {
    entry();
    await fonts;
    if(id===generation) { entryLight(); ready(id); }
    return;
  }
  const [v]=await Promise.all([wiki.at(n),fonts]);
  if(id!==generation) return;
  view=v;
  index=indexView(view,m.first_chapter);
  people=[...view.entities.values()].sort((a,b)=>weight(b)-weight(a)||a.name.localeCompare(b.name));
  const subject=people.find(e=>e.facts.length);
  if (!subject) { entry(n); ready(id); return; }
  origin=opening(index,subject);
  const examples=record && /^[1-4]$/.test(frame) && origin.length===2 && origin.pair.length===2;
  shell();
  const route=parseRoute(location.hash);
  if (examples) {
    setCut(origin);
    if(+frame>=2) seek(clock/2);
    if(+frame>=3) {
      const t=candidate("constables");
      if(t && index.paired.has(t.key)) { catchWord(t,false); seek(guide.delay); }
    }
    if(+frame>=4) {
      const t=candidate("police");
      if(t) { catchWord(t,false); if(cut.all) scope(); }
      read(subject);
    }
  } else {
    setCut(origin);
    if (route.name==="entity" && entity(route.id)) read(entity(route.id));
    else if(route.name==="index") find(route.q);
  }
  ready(id);
}

function entry(n) {
  main.innerHTML=`<div id="entry">
    <canvas id="light"></canvas>
    <form>
      <h1 class="title">${esc(manifest.title)}</h1><div class="length">${number(manifest.last_chapter)} chapters</div>
      <label><span>Last chapter</span>
        <span class="row"><input id="chapter" type="number" inputmode="numeric" required min="${manifest.first_chapter}" max="${manifest.last_chapter}"
          aria-label="Last chapter finished?" value="${n??""}">
          <button type="submit">Set chapter</button></span>
        <span>finished?</span>
      </label>
      ${n?'<button type="button" id="cancel">Cancel</button>':""}
    </form></div>`;
  $("form").onsubmit=e=>{
    e.preventDefault();
    const val=$("#chapter").valueAsNumber;
    if(Number.isInteger(val) && val>=manifest.first_chapter && val<=manifest.last_chapter) open(val,false,true);
  };
  action("cancel",()=>open(n));
  entryLight();
}
function entryLight() {
  const w=main.clientWidth,h=main.clientHeight;
  const target=$("#entry .row").getBoundingClientRect();
  light($("#light"),w,h,target.width/2,Math.max(83,w*.083),.35,false);
}

function shell() {
  main.innerHTML=`
    <header>
      <div class="row"><a class="control" href="${homeHref("../../")}">${back} Library</a>
        <button id="find">${magnify} Find</button></div>
      <h1 class="title">${esc(manifest.title)}</h1>
      <div class="row">
        <button id="sound" aria-pressed="false" aria-label="Sound">${soundIcon(false)}<span>Sound</span></button>
        <button id="finish"><span>${finished()}</span>${index.gap?`<span class="gap">${index.gap} not written yet</span>`:""}</button>
      </div>
    </header>
    <div id="workspace">
      <section id="deck">
        <div class="scope"></div>
        <div id="stage">
          <canvas id="light" aria-hidden="true"></canvas><canvas id="ink" aria-hidden="true"></canvas>
          <div id="hold"></div>
          <div id="preview"></div>
          <label id="scrub">
            <span>Slide between chapters</span>
            <input id="slide" type="range" min="0" step="1" aria-label="Slide between chapters">
          </label>
          <div class="columns" hidden></div>
        </div>
        <div id="track"></div>
        <div class="catches"></div>
      </section>
      <section id="evidence"></section>
    </div>
    <footer id="dock">
      <div id="identity"></div>
      <div class="transport">
        <button id="reverse" title="Reverse cut" aria-label="Reverse cut">${icon("M4 4v6h6M4 10a8 8 0 1 1 1 7",18)}Reverse</button>
        <button id="play"></button>
      </div>
      <div id="flatNav" hidden><button id="prev">Previous use</button><button id="next">Next use</button></div>
      <button id="originals">${icon("M3 4h7v16H3ZM14 4h7v16h-7Z",19)}Originals</button>
    </footer>
    <footer id="readDock" hidden>
      <button id="return"></button><button id="latestButton">Latest</button><button id="storyButton">Story</button>
    </footer>`;
  action("find",()=>find(""));
  action("finish",()=>{ const n=view.pos; discard(); entry(n); ready(generation); });
  action("sound",()=>{
    sound=!sound && speaker.enable();
    $("#sound").setAttribute("aria-pressed",String(sound));
    $("#sound").innerHTML=soundIcon(sound)+"<span>Sound</span>";
    if(!sound) speaker.stop();
    else if(guide) play(1,true);
  });
  $("#slide").onpointerdown=stop;
  $("#slide").oninput=e=>{ stop(); seek(Number(e.target.value)); };
  $("#slide").onkeydown=e=>{
    if (["ArrowLeft","ArrowRight"].includes(e.key)) {
      e.preventDefault();
      stop();
      seek(sample+(e.key==="ArrowLeft"?-1:1)*duration*.1);
    }
  };
  action("reverse",()=>play(-1));
  action("play",()=>running?stop():play(direction));
  action("originals",originals);
  action("prev",()=>step(-1));
  action("next",()=>step(1));
  action("storyButton",()=>focusText(true));
  action("latestButton",()=>focusText(false));
  action("return",()=>{ closeReading(); setCut(origin); });
  const ink=$("#ink");
  camera=new Projection(ink,()=>{ if($("#ink")===ink && cut) { stop(); compose(); } });
  ink.onpointerdown=e=>{
    if (e.button!==0 || drag || !camera.gpu) return;
    stop();
    const r=ink.getBoundingClientRect();
    const token=camera.pick(e.clientX-r.x,e.clientY-r.y);
    drag={id:e.pointerId,token,x:e.clientX,y:e.clientY,sample,moved:false};
    ink.setPointerCapture(e.pointerId);
  };
  ink.onpointermove=e=>{
    if(drag?.id!==e.pointerId) return;
    const dx=e.clientX-drag.x;
    if(Math.abs(dx)>6) drag.moved=true;
    if(drag.moved) seek(drag.sample+dx/ink.clientWidth*duration*1.6);
  };
  ink.onpointerup=e=>{
    if (drag?.id!==e.pointerId) return;
    const current=drag;
    drag=null;
    if(!current.moved && current.token) catchWord(current.token);
    else if(!current.moved) originals();
  };
  ink.onpointercancel=()=>{drag=null;};
}
function examplesInUse() {
  return origin.pair[0].row===cut.pair[0].row && ["constables","police"].includes(cut.pair[0].key);
}
function candidate(value) {
  return cut.pair[0].row.tokens.find(t=>t.key===value);
}
function catchWord(t,animate=true) {
  closeOverlay();
  closeReading();
  const all=cut.all || index.paired.has(t.key);
  setCut(index.cut(t,1,all));
  if (animate && cut.strike) play(1);
}
function scope() {
  setCut(index.cut(cut.pair[0],cut.length,!cut.all,cut.pair[1]));
}
function step(offset) {
  const at=cut.uses.indexOf(cut.pair[0]);
  jump(cut.uses[(at+offset+cut.uses.length)%cut.uses.length]);
}
function jump(t) {
  closeReading();
  setCut(index.cut(t,cut.length,cut.all,cut.pair[0]));
}
function playText() {
  return running?"Pause":`${icon("M7 4l12 8-12 8Z",15)}${sample>0 && sample<duration?"Resume":"Play cut"}`;
}
function setCut(next) {
  stop();
  cut=next;
  guide=strikeFor(cut);
  sample=0;
  direction=1;
  duration=guide?Math.max(clock,guide.delay):clock;
  const who=entity(cut.owner);
  $(".scope").innerHTML=`<button id="scope" aria-label="Change scope">${cut.all?through():esc(who.name)+" only"} ${down}</button><span>${amount(cut.uses.length)}</span>`;
  action("scope",scope);
  $("#slide").max=duration;
  const head=cut.pair[0];
  $("#hold").onpointerdown=stop;
  $("#hold").innerHTML=head.row.tokens.slice(head.i,head.i+cut.length).map((t,i)=>{
    const glue=i?t.row.text.slice(t.row.tokens[t.i-1].end,t.start):"";
    return esc(glue)+`<span data-side-word="0" data-token="${t.i}">${esc(t.value)}</span>`;
  }).join("");
  $("#identity").innerHTML=`<button id="person">${esc(who.name)} <em>Latest</em></button>`;
  action("person",()=>read(who));
  const staging=`<div class="at"><span>${cut===origin || examplesInUse()?"Example words · ":""}simulated camera</span><output></output></div>`;
  if (guide) {
    $("#track").innerHTML=`<div class="reply">
      ${cut.pair.map((t,i)=>`${i?'<svg aria-hidden="true"></svg>':""}<button data-side="${i}" data-who="${esc(t.row.fact.about)}">${esc(filename(t))} ${t.row.fact.chapter}</button>`).join("")}
      </div><div id="timing">${cut.steps.length} written steps &nbsp; // &nbsp; ${rangeText(cut.missing)?rangeText(cut.missing)+" skipped":"no gaps"}</div>${staging}`;
  } else {
    $("#track").innerHTML=`<div class="dates" aria-label="Matching chapters">${cut.uses.map((t,i)=>{
      const side=cut.pair.indexOf(t);
      return `<button data-use="${i}" ${side>=0?`data-side="${side}"`:""} title="${esc(filename(t))}, chapter ${t.row.fact.chapter}, fact ${t.row.fact.order+1}">${t.row.fact.chapter}</button>`;
    }).join("")}</div>${staging}`;
  }
  const ordered=[candidate("constables"),candidate("police"),candidate("ordered"),...cut.pair.flatMap(t=>t.row.tokens)];
  const picks=[];
  for(const t of ordered) {
    if(!t || t.key===cut.pair[0].key || t.key.length<4 || picks.some(u=>u.key===t.key)) continue;
    if(index.matches([t.key]).length>1) picks.push(t);
    if(picks.length===2) break;
  }
  $(".catches").innerHTML=`<em>Catch a word</em>${picks.map((t,i)=>{
    const paired=index.paired.has(t.key);
    return `<button id="catch${i}" title="Chapter ${t.row.fact.chapter}${paired?" · Two facts so far":""}" class="${paired?"two":""}">${paired?"○ ":""}${esc(t.value)}${paired?"<small>Two facts so far</small>":""}</button>`;
  }).join("")}<button id="words">All words ${down}</button>`;
  picks.forEach((t,i)=>action("catch"+i,()=>catchWord(t)));
  action("words",words);
  $("#preview").innerHTML=cut===origin && cut.uses.length===4?cut.uses.filter(t=>!cut.pair.includes(t)).map(t=>
    `<p><strong>Ch. ${t.row.fact.chapter}</strong>${esc(t.row.text)}</p>`).join(""):"";
  compose();
}

function compose() {
  const stage=$("#stage");
  const {clientWidth:w,clientHeight:h}=stage;
  const hold=$("#hold"), brief=reading && innerWidth<750;
  hold.style.fontSize="64px";
  hold.style.width="max-content";
  const desired=Math.min(124,w*(w<750?.155:.091),h*.235);
  let size=Math.min(desired,64*w*.798/hold.offsetWidth);
  const flat=(!camera.gpu || cut.pair.length<2 || size<Math.min(29,w*.063)) && !brief;
  stage.classList.toggle("flat",flat);
  $(".transport").hidden=flat;
  const small=innerWidth<750;
  const scrub=$("#scrub"), host=small ? stage : $(".transport");
  if (scrub.parentElement!==host) host.append(scrub);
  scrub.hidden=flat || Boolean(reading) || (small ? h<455 : w<1050);
  $("#flatNav").hidden=!flat;
  $("#next").disabled=$("#prev").disabled=cut.uses.length<2;
  $("#ink").hidden=flat||brief;
  $("#light").hidden=flat;
  $(".columns").hidden=!flat;
  if (flat) {
    size=Math.max(20,Math.min(48,size));
    hold.style.width="auto";
    hold.style.whiteSpace="normal";
    $(".columns").innerHTML=readBoth();
  } else {
    hold.style.whiteSpace="nowrap";
    $(".columns").innerHTML="";
    if(brief) {
      size=Math.min(50,64*w*.75/hold.offsetWidth);
      if(size<18) {
        hold.style.whiteSpace="normal";
        hold.style.width="85%";
        size=18;
      }
    }
    else camera.prepare(cut,index,w,h,size);
  }
  hold.style.fontSize=`${size}px`;
  last={w,h,half:hold.offsetWidth/2,em:size,flat,brief};
  const dates=$(".dates");
  if(dates) {
    const active=dates.querySelector('[data-side="0"]');
    dates.scrollLeft=active.offsetLeft-dates.offsetLeft-(dates.clientWidth-active.offsetWidth)/2;
    dates.scrollTop=active.offsetTop-dates.offsetTop-dates.clientHeight/2;
  }
  seek(sample);
}
function seek(to) {
  sample=Math.round(Math.max(0,Math.min(duration,to)));
  const p=Math.min(1,sample/clock);
  $("#slide").value=sample;
  $("#slide").setAttribute("aria-valuetext", Math.round(sample*1000/rate)+" ms");
  const {flat,w,h,half,em,brief}=last;
  if(!flat) {
    light($("#light"),w,h,half,em,p,guide && sample>=guide.delay);
    if(!brief) camera.draw(p);
  }
  $("#preview").hidden=flat || p<.28 || p>.72;
  $("#play").innerHTML=playText();
  const ms=n=>number(Math.round(n*1000/rate));
  $("output").textContent=guide ? `${ms(sample)} ms` : (sample?`${ms(sample)} / ${ms(duration)} ms`:"");
  if(guide) trace($(".reply svg"),guide,sample);
}
function play(dir,reset=false) {
  stop();
  direction=dir;
  if(reset || (dir>0?sample===duration:sample===0)) seek(dir>0?0:duration);
  if(sound) speaker.play(guide,sample,dir);
  if(reduce.matches) { seek(dir>0?duration:0); return; }
  const at=sample,start=performance.now();
  running=true;
  function tick(now) {
    if(!running) return;
    seek(at+(now-start)*rate/1000*dir);
    if(dir>0 ? sample<duration : sample>0) raf=requestAnimationFrame(tick);
    else { running=false; $("#play").innerHTML=playText(); }
  }
  raf=requestAnimationFrame(tick);
}

function correction(f) {
  const later=f.correctedBy;
  const earlier=f.corrects && view.facts.get(f.corrects);
  return (earlier?`<p class="correction">Corrects chapter ${earlier.chapter}</p>`:"")+
    (later?`<p class="correction">Correction in chapter ${later.chapter}. ${index.resolve(later.text,later.chapter,true)}</p>`:"");
}
function fact(f,mention=false) {
  return `<article data-fact="${esc(f.id)}"><span class="when">Chapter ${f.chapter}${mention?" · Mention in "+esc(index.name(f.about,f.chapter)):""}</span><p>${index.resolve(f.text,f.chapter,true)}</p>${correction(f)}</article>`;
}
function readBoth() {
  return cut.pair.map((t,i)=>{
    const {tokens,text,fact:f}=t.row;
    let body="",cursor=0;
    for (const u of tokens) {
      body+=esc(text.slice(cursor,u.start));
      if (u===t) body+="<mark>";
      body+=`<span data-side-word="${i}" data-token="${u.i}">${esc(u.value)}</span>`;
      if (u.i===t.i+cut.length-1) body+="</mark>";
      cursor=u.end;
    }
    return `<article data-side="${i}"><h2>Chapter ${f.chapter}</h2>${detail(entity(f.about),filename(t))}<p>${body}${esc(text.slice(cursor))}</p>${correction(f)}</article>`;
  }).join("");
}
function read(e) {
  stop();
  closeOverlay();
  if (e.facts.length && !cut.pair.some(t=>t.row.fact.about===e.id)) {
    const own=opening(index,e);
    if(own) setCut(own);
  }
  reading=e;
  main.className="reading";
  $("#readDock").hidden=false;
  $("#return").innerHTML=back+" "+esc(origin.phrase);
  const mentions=!e.facts.length;
  const latest=(mentions?e.mentions:e.facts).slice().sort(dateOrder).reverse().slice(0,2);
  const {pieces,uncovered}=synopsisFor(e);
  const story=[...pieces,...uncovered].sort((a,b)=>
    (a.from??a.chapter)-(b.from??b.chapter) || (a.order??0)-(b.order??0));
  const parts=story.map(p=>p.to?
    `<article><span class="when">${p.from===p.to?"Chapter "+p.to:"Chapters "+p.from+"–"+p.to}</span>
    <p>${index.resolve(p.text,p.to,true)}</p></article>` :fact(p));
  $("#evidence").innerHTML=`<h1>${esc(e.name)}</h1>
    <div id="copy"><div><h2>Latest</h2><div id="latest">
    ${latest.map(f=>fact(f,mentions)).join("")||"No facts filed yet."}</div></div>
    <div><h2>Story so far</h2><div id="story">${parts.join("") || e.mentions.map(f=>fact(f,true)).join("") || "No story written yet."}</div></div></div>`;
  compose();
  focusText(false);
}
function focusText(story) {
  const copy=$("#copy"), list=$("#story"), current=list.lastElementChild;
  const sideBySide=innerWidth>1050;
  $("#storyButton").setAttribute("aria-pressed",String(story));
  $("#latestButton").setAttribute("aria-pressed",String(!story));
  if (sideBySide) {
    for(const item of list.children) item.hidden=false;
    list.style.paddingBottom=Math.max(8,list.clientHeight-(current?.offsetHeight??0))+"px";
    list.scrollTop=current?current.offsetTop-list.firstElementChild.offsetTop:0;
    if(!story) $("#latest").scrollTop=0;
  } else {
    for (const item of list.children) item.hidden=!story && item!==current;
    list.style.paddingBottom=story?Math.max(12,copy.clientHeight-(current?.offsetHeight??0))+"px":"";
    copy.scrollTop=0;
    if(story && current) copy.scrollTop=current.getBoundingClientRect().top-copy.getBoundingClientRect().top-2;
  }
}
function closeReading() {
  if(!reading) return;
  main.className="";
  reading=null;
  $("#readDock").hidden=true;
  $("#evidence").replaceChildren();
  compose();
}
function closeOverlay() {
  $(".overlay")?.remove();
  main.querySelectorAll('[inert]').forEach(el=>el.inert=false);
}
function overlay(title,body) {
  stop();
  closeOverlay();
  for (const el of main.children) if(el.tagName!=="HEADER") el.inert=true;
  main.insertAdjacentHTML("beforeend",`<div class="overlay">
    <section><div><h1>${title}</h1>${body}</div></section>
    <footer><button id="close">${back} Back</button></footer></div>`);
  action("close",closeOverlay);
}
function find(query) {
  overlay("Find a name",`<input type="search" id="query" placeholder="Name or alias" aria-label="Name or alias"><div id="results"></div>`);
  const input=$("#query");
  input.value=query;
  input.oninput=()=>{
    const terms=input.value.toLowerCase().trim().split(/\s+/);
    $("#results").innerHTML=people.flatMap(e=>{
      const aliases=e.aliases.map(a=>a.name);
      const all=[e.name,...aliases].join(" ").toLowerCase();
      if (!terms.every(t=>all.includes(t))) return [];
      return [`<button data-who="${esc(e.id)}"><strong>${esc(e.name)}</strong><span>${esc(aliases.join(", "))}</span></button>`];
    }).join("")||"No matches so far.";
  };
  input.oninput();
  input.focus();
}
function originals() {
  overlay("Originals",`<div class="columns">${readBoth()}</div>`);
}
function words() {
  overlay("Catch a word",`<div class="columns">${cut.pair.map((t,i)=>{
    const list=t.row.tokens.map(u=>{
      const two=index.paired.has(u.key);
      return `<button data-side-word="${i}" data-token="${u.i}">${two?"<i>○</i>":""}${esc(u.value)}</button>`;
    });
    return `<article><h2 data-side="${i}">${esc(filename(t))} &nbsp; ${t.row.fact.chapter}</h2>
      <div class="choices">${list.join(" ")}</div></article>`;
  }).join("")}</div><p class="note">○ Two facts so far across all files</p>
    <form id="phrase"><input type="search" id="query" aria-label="Match a phrase" placeholder="Find a phrase in these facts" required><button>Match phrase</button><p role="status"></p></form>`);
  $("#phrase").onsubmit=e=>{
    e.preventDefault();
    const seq=keys($("#query").value);
    for (const t of cut.pair) {
      const found=index.matches(seq).find(u=>u.row===t.row);
      if(found) {
        closeOverlay();
        setCut(index.cut(found,seq.length,cut.all||index.matches(seq,found.row.fact.about).length===1));
        return;
      }
    }
    $("#phrase p").textContent="No matching phrase in these facts.";
  };
}
main.onclick=e=>{
  const el=e.target.closest("button, a, [data-token]");
  if(!el) return;
  const {who,use,token,sideWord}=el.dataset;
  if (who) read(entity(who));
  if (use!==undefined) jump(cut.uses[Number(use)]);
  if (token!==undefined && document.getSelection().isCollapsed) {
    const t=cut.pair[Number(sideWord)].row.tokens[Number(token)];
    if (el.closest("#hold") && cut.length===1) stop();
    else catchWord(t);
  }
  if(el.matches('a[href^="#/e/"]')) {
    e.preventDefault();
    read(entity(decodeURIComponent(el.hash.slice(4))));
  }
};
window.addEventListener("keydown",e=>{
  if(!cut) return;
  if(e.key==="Escape") {
    if($(".overlay")) closeOverlay();
    else closeReading();
    return;
  }
  if(e.target.matches("input") || e.ctrlKey || e.altKey || e.metaKey) return;
  if(e.key==="/") { e.preventDefault(); find(""); }
  else if(!reading && !$(".overlay")) {
    if(e.target.matches("button,a") && [" ","Enter"].includes(e.key)) return;
    if(e.key===" ") { e.preventDefault(); running?stop():play(direction); }
    if(e.key==="ArrowLeft") { stop(); seek(sample-duration*.1); }
    if(e.key==="ArrowRight") { stop(); seek(sample+duration*.1); }
    if(e.key==="Enter") originals();
  }
});
window.addEventListener("resize",()=>{
  cancelAnimationFrame(resize);
  resize=requestAnimationFrame(()=>{
    if($("#entry")) entryLight();
    if(cut) {
      compose();
      if(reading) focusText($("#storyButton").getAttribute("aria-pressed")==="true");
    }
  });
});
window.addEventListener("storage",e=>{
  if(!e.key || e.key===`chapterwise:${sid}:pos`) open(position.get(sid));
});
window.addEventListener("pagehide",()=>speaker.stop());
window.addEventListener("pageshow",e=>{if(e.persisted) open(position.get(sid));});
open(frame==="first"?null:position.get(sid),true);
