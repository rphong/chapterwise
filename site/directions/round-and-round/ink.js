import { REF, weight } from "../../core/gate.js";
import { date, newest } from "./routes.js";
export const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const num=n=>n.toLocaleString("en-US");
export const button=(doThis,text,css="")=>'<button class="'+css+'" data-do="'+esc(doThis)+'">'+text+'</button>';
const lens='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l7 7"/></svg>';

export function header(m,n,ready=true) {
  return '<header><a href="../../index.html">‹ Library</a><strong>'+esc(m.title)+'</strong>'+
    (n ? button("edit",'Finished <b>'+num(n)+'</b> of '+num(m.last_chapter)+' ⌄',"finished") :
    '<span class="length">'+num(m.last_chapter)+' chapters</span>')+
    (ready?button("find",lens+" Find","find"):"")+'</header>';
}
export function form(m,n) {
  return '<form class="dry"><label for="chapter">Last chapter finished?</label>'+
    '<div><input required type="number" inputmode="numeric" min="'+m.first_chapter+'" max="'+m.last_chapter+'" id="chapter" value="'+(n??"")+'">'+
    '<span>of '+num(m.last_chapter)+'</span></div><button type="submit" class="hot">Set chapter</button></form>';
}
export function ink(fleet) {
  const {book,plan,selected,demo:d}=fleet, {view,name}=book;
  const own=plan.routes.get(selected), dest=own.group;
  const label=id=>esc(name(id));
  const link=(id,txt)=>'<a href="#read" data-do="read '+esc(id)+'">'+esc(txt)+'</a>';
  function rich(f,chosen,interactive=false) {
    let body="",last=0;
    const end=f.to??f.chapter;
    for (const m of f.text.matchAll(REF)) {
      const id=m[1], earlier=name(id,end), title=m[2]??earlier;
      const w=book.links.get(f.id)?.find(s=>s.start===m.index);
      body+=esc(f.text.slice(last,m.index));
      if (!earlier) body+=esc(m[2]??"");
      else if (interactive && w?.i!==undefined)
        body+='<a href="#turn" class="'+(w===chosen?'down':'exit')+'" data-do="turn '+esc(w.from)+' '+w.i+'">'+esc(title)+'</a>';
      else {
        const l=link(id,title);
        body+=w && w===chosen?'<mark>'+l+'</mark>':l;
      }
      last=m.index+m[0].length;
    }
    return body+esc(f.text.slice(last));
  }
  function corrections(f) {
    const out=[];
    if (f.corrects && view.facts.has(f.corrects)) {
      const prior=view.facts.get(f.corrects);
      out.push('Corrects '+date(prior)+' — '+rich(prior));
    }
    if (f.correctedBy) out.push('Corrected at '+date(f.correctedBy)+' — '+rich(f.correctedBy));
    if (f.basis) {
      for (const id of f.basis) {
        const fact=view.facts.get(id);
        if(fact?.correctedBy) out.push(date(fact)+' corrected at '+date(fact.correctedBy)+' — '+rich(fact.correctedBy));
      }
    }
    return out.map(text=>'<p class="correction">'+text+'</p>').join("");
  }
  function fact(f,chosen,interactive=false) {
    return f?'<p>'+rich(f,chosen,interactive)+'</p>'+corrections(f):"";
  }
  const addr=(f,id)=>'<div class="addr">'+(f.to?'Chapters '+f.from+'–'+f.to:
    'Ch. '+f.chapter+' / Fact '+(f.order+1)+(id && id!==f.about?' · Mention under '+esc(name(f.about,f.chapter)):""))+'</div>';
  function read(id,tab) {
    const e=view.entities.get(id);
    const latest=[...e.facts].sort(newest).slice(0,2);
    const recent=latest.map(f=>addr(f,id)+fact(f)).join("") || '<p>No facts filed here yet.</p>';
    const incoming=[...e.mentions].sort(newest);
    const mentions=incoming.length?'<details><summary>Incoming mentions ('+num(incoming.length)+')</summary>'+
      incoming.map(f=>addr(f,id)+fact(f)).join("")+'</details>':"";
    const story=book.story(e).map(f=>addr(f,id)+fact(f)).join("");
    return '<div class="title"><h1>'+label(id)+'</h1>'+button("closeRead","Close ×")+'</div>'+
      '<nav>'+button("latest","Latest "+latest.map(date).join("　"),tab==="latest"?"active":"")+
      button("story","Story so far",tab==="story"?"active":"")+'</nav>'+
      '<div class="prose" tabindex="0"><section class="latest"><h2>Latest</h2>'+recent+'</section>'+
      '<section class="story"><h2>Story so far</h2>'+(story||'<p>No story filed here yet.</p>')+'</section>'+
      mentions+button("start "+id,"Follow this boat","hot")+'</div>';
  }
  function address(w) {return date(w.f)}
  const turn=w=>"turn "+w.from+" "+w.i;
  const runButton=(w,txt,css)=>button(turn(w),txt,css);
  const turnTitle=(w,verb)=>'<small>'+verb+'</small><strong>'+esc(w.label)+'</strong> <span>'+address(w)+'</span>';
  function output() {
    const stats=fleet.count(dest);
    return '<span>Arrived <b>'+num(stats.arrived)+'</b></span> <span>On the way <b>'+num(stats.moving)+'</b></span>';
  }
  function route() {
    const path=own.path.map(id=>{
      const w=plan.gate.get(id), e=view.entities.get(id);
      const chosen=w?'<b>'+address(w)+'</b>　'+esc(name(id,w.f.chapter))+' → '+esc(w.label):
        label(id)+' · No onward link';
      const end=e.facts.at(-1);
      return '<article><h3>'+chosen+'</h3>'+(w?fact(w.f,w):end?addr(end)+fact(end):"")+
        '<div class="row">'+(w?button("gate "+id,"Change link","sea"):"")+
        button("read "+id,"Read "+label(id))+'</div></article>';
    }).join("");
    return '<h2>'+label(selected)+'</h2><p>Each page sends every boat along the first link to another page in its newest usable fact. Turn a link to change that rule for everyone. Dates show the chapter and fact number. The route connects pages in browsing order.</p>'+
      '<div class="count">'+num(dest.ids.length)+' '+(dest.cycle.length?'bound for this loop':'bound for this stop')+'</div>'+
      '<div class="status">'+output()+'</div>'+path+
      (own.entry<0?'<h3>End of route</h3>':'<h3>↻ Back to '+label(own.path[own.entry])+'</h3>');
  }
  function gate(id) {
    const current=plan.gate.get(id);
    const texts=new Map();
    for (const w of book.exits.get(id)) {
      if (!texts.has(w.f)) texts.set(w.f,[]);
      texts.get(w.f).push(w);
    }
    return '<h2>'+label(id)+'</h2><p>Choose a marked phrase for every boat reaching this page. Dates give the chapter and fact number.</p>'+
      [...texts].map(([f,words])=>'<article><div class="addr">'+date(f)+'　'+esc(name(id,f.chapter))+'</div>'+fact(f,current,true)+
        '<div class="row">'+words.map(w=>runButton(w,(w===current?'✓ ':w.i===0?'Newest · ':'Turn to ')+esc(w.label),w===current?"sea":"line")).join("")+'</div></article>').join("");
  }
  function results(q) {
    const query=q.trim().toLocaleLowerCase();
    const matches=[...view.entities.values()].filter(e=>[e.name,...e.aliases.map(a=>a.name)].some(t=>t.toLocaleLowerCase().includes(query)))
      .sort((a,b)=>weight(b)-weight(a));
    return (query?"":'<h3>Loops</h3>'+plan.rings.map(g=>button("start "+g.cycle[0],
      num(g.ids.length)+' boats · '+g.cycle.map(label).join(" → "),"list")).join("")+'<h3>All pages</h3>')+
      (matches.map(e=>'<div class="result">'+button("start "+e.id,label(e.id)+(e.aliases.length?'<small>'+e.aliases.map(a=>esc(a.name)).join(", ")+'</small>':""),"pick")+
      button("read "+e.id,"Read")+'</div>').join("") || '<p>No match through chapter '+view.pos+'.</p>');
  }
  function chart(cam) {
    const {fork,pair,sand,close,main,phone,free}=cam;
    const fixed=(x,y,content,css)=>'<div class="pin '+css+'" style="left:'+x+'px;top:'+y+'px">'+content+'</div>';
    const at=(id,content,css)=>fixed(...cam.nodes.get(id),content,css);
    const center=content=>fixed(main.cx,main.cy,content,"island");
    const stats='<div class="status" id="arrivals">'+output()+'</div>';
    if (free) {
      return '<div class="guide"><h2>'+button("route",label(selected)+"　›")+'</h2>'+
        num(dest.ids.length)+' '+(dest.cycle.length?'bound for this loop':'bound for this stop')+stats+'</div>'+
        '<div class="here"></div>';
    }
    const home=plan.gate.get(d.a), exit=plan.gate.get(d.b), entrance=plan.gate.get(d.start);
    const beach=view.entities.get(d.stop).facts.at(-1);
    const title=(id,w)=>'<strong>'+esc(name(id,w.f.chapter))+'</strong>　'+address(w);
    const bow=button("boat",title(d.start,entrance),"bow");
    const folder=(id,w)=>'<span>'+title(id,w)+'</span>'+fact(w.f,w);
    let html="";
    if (fork) {
      for (const o of cam.ellipses.slice(1)) {
        const current=plan.routes.get(o.group.cycle[0]).group;
        if(current.cycle.length && o.cx>0) html+=fixed(o.cx,o.cy,button("start "+current.cycle[0],num(current.ids.length)),"minor");
      }
      if (cam.mode==="fork") {
        html+=center('<strong class="total">'+num(dest.ids.length)+'</strong><span>starting pages<br>reach this loop</span>');
        if (!phone) {
          for(const id of d.home.cycle) {
            if(id===d.a) continue;
            const a=cam.arcs.get(id);
            html+=fixed(...main.at(a.phase),button("gate "+id,address(plan.gate.get(id)),"tag"),"date");
          }
          html+='<div class="bank source">'+folder(d.start,entrance)+'</div>';
        }
        html+=at(d.a,'<div class="pivot"><b>'+label(d.a)+'</b>'+
          button("follow",turnTitle(home,"↶ Follow newest link"),"blade left")+
          runButton(d.one,turnTitle(d.one,"Turn here ↗"),"blade right")+'<i></i></div>',"fork");
        html+=bow;
      } else {
        html+=center('<div class="entrance">'+folder(d.start,entrance)+'</div>');
        html+=at(d.a,button("gate "+d.a,title(d.a,home)+' ↗',"hot"),"open");
      }
    }
    if (close || (fork && cam.mode==="stream")) {
      html+='<div class="bank offer"><span>'+title(d.a,home)+'</span>'+fact(home.f,home,true)+
        '<div class="options">'+book.links.get(home.f.id).filter(w=>w.i!==undefined).map(w=>
          runButton(w,esc(w.label),w===home?"hot":"sea")).join("")+'</div></div>'+
        '<div class="ahead">Next　'+title(d.b,exit)+'</div>'+ (phone?bow:'')+
        '<div class="bound">'+num(dest.ids.length)+' bound for '+label(d.stop)+stats+'</div>';
    }
    if (sand) {
      const old=d.beach.ids, arrivals=dest.ids.filter(id=>!old.includes(id));
      html+='<div class="coast"><h1>'+label(d.stop)+'</h1>'+
        (cam.mode==="landing"?stats:'<b>'+num(dest.ids.length)+' boats ashore</b>'+
        (!phone?'<p>'+num(arrivals.length)+' new arrivals</p>':''))+'</div>'+
        '<div class="bank end"><span>'+date(beach)+'　Self-link only</span>'+fact(beach)+'</div>'+
        (!phone?'<div class="bank old"><span>'+num(old.length)+' already here</span><p>'+old.map(label).join(", ")+'</p>'+
          '<span>'+title(d.b,exit)+'</span>'+fact(exit.f,exit)+'</div>':'')+
        '<div class="via">'+label(d.start)+' via '+title(d.b,exit)+'</div>';
    }
    if (pair) {
      html+=center('<strong class="total">'+num(dest.ids.length)+'</strong> <span id="current">'+(fleet.count(dest).moving?"bound for this loop":"circling")+'</span>');
      if (fleet.count(dest).moving && cam.H>300)
        html+='<div class="release">'+stats+'</div>';
      html+='<div class="lone">'+num(plan.routes.get(d.stop).group.ids.length)+' ashore · '+label(d.stop)+'</div>'+
        '<div class="pairdate first">'+button("gate "+d.a,address(home)+" → "+esc(home.label))+'</div>'+
        '<div class="pairdate second">'+button("gate "+d.b,address(exit)+" → "+esc(exit.label))+'</div>';
    }
    return html;
  }
  function banks() {
    return [d.a,d.b].map(id=>{
      const w=plan.gate.get(id);
      return '<article><div class="addr">'+titleWord(w)+'</div>'+fact(w.f,w,true)+'</article>';
    }).join("");
  }
  function titleWord(w) {return address(w)+'　'+esc(name(w.from,w.f.chapter))+' → '+esc(w.label)}
  function lip(mode,paused,solo,reading,fallback) {
    const undo=(fleet.undo.length?button("undo","↶ Undo"):"")+
      (fleet.changes.size && fleet.undo.length>1?button("reset","Reset"):"");
    if(reading) return '<div class="actions">'+button("closeRead","‹ Back to boats")+
      button(reading.tab==="latest"?"story":"latest",reading.tab==="latest"?"Story so far":"Latest","sea")+'</div>';
    const target=mode==="free"||!d?selected:d.a;
    const short=mode==="sand"?runButton(d.two,'Turn '+label(d.b)+' to <strong>'+esc(d.two.label)+'</strong>　'+address(d.two),"hot"):
      (mode==="stream"||mode==="landing")?button("land","Follow to "+label(d.stop)+" →","hot"):"";
    return (short?'<div class="choice">'+short+'</div>':'')+
      '<div class="actions">'+(fallback||mode==="sand"?"":button("pause",paused?"▶ Run":"Ⅱ Stop"))+
      button("route","Route")+undo+
      (!fallback && (mode==="free"||solo)?button("solo",solo?"All boats":"Isolate"):"")+
      button("read "+target,"Read "+label(target),"sea read")+'</div>';
  }
  return {chart,banks,read,lip,output,route,gate,results,label,titleWord,fact};
}
