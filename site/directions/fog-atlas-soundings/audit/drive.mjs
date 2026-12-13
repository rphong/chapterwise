// Real input at both review sizes. Keep the observations in memory until the run passes.
// A shorter viewport stands in for the phone keyboard. No changes to the page's camera or data.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { leaksIn, blockInfo } from "../../../../tools/gate-requests.mjs";
import { VIEWPORTS } from "../../../../tools/capture.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const slug = "fog-atlas-soundings";
const viewports = VIEWPORTS.filter(v => !process.argv.includes("--viewport") ||
  v.id === process.argv[process.argv.indexOf("--viewport") + 1]);
assert(viewports.length > 0);
const selected = "gray-eyed-inspector";
const near = (a,b,eps=0.01) => {
  assert(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<=eps, a+" vs "+b);
};

// Read the marks from the drawing. A camera report alone cannot show that the control is on screen.
function installMeter() {
  const one = s => document.querySelector(s);
  const all = s => [...document.querySelectorAll(s)];
  const box = el => el.getBoundingClientRect();
  const visible = el => el && el.checkVisibility({opacityProperty:true,visibilityProperty:true});
  function inside(r,el) {
    const fits = (x,y,u,v) => r.left>=x-0.5 && r.top>=y-0.5 && r.right<=u+0.5 && r.bottom<=v+0.5;
    if (!fits(0,0,innerWidth,innerHeight)) return false;
    for(let e=el.parentElement;e && e!==document.body;e=e.parentElement) {
      if (!/(auto|hidden|scroll|clip)/.test(getComputedStyle(e).overflow)) continue;
      const b=box(e);
      if (!fits(b.left,b.top,b.right,b.bottom)) return false;
    }
    return true;
  }
  const on = el => !!visible(el) && box(el).width>0 && box(el).height>0 && inside(box(el),el);
  const clean = el => el.innerText.replace(/\s+/g," ").trim();
  function read(s) {
    const el=one(s);
    if(!on(el)) return null;
    const range=document.createRange();
    range.selectNodeContents(el);
    return [...range.getClientRects()].every(r=>inside(r,el)) ? clean(el) : null;
  }
  function lights() {
    return all(".name").filter(visible).map(n=>{
      const mark=n.querySelector("svg.mark"), r=box(mark);
      const [x,y,last]=window.fogExplore.project(n.dataset.id);
      return {id:n.dataset.id, side:n.dataset.side, x,y,last, text:clean(n),
        shown:on(mark), offset:Math.hypot(x-r.x-r.width/2,y-r.y-r.height/2)};
    });
  }
  function words() {
    const regions={title:[],key:[],names:[],other:[]};
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    for(let t;(t=walker.nextNode());) {
      const e=t.parentElement;
      if(!t.data.trim() || !visible(e) || e.closest("script,style,svg")) continue;
      const group=e.closest("#book")?"title":e.closest("#key")?"key":e.closest(".name")?"names":"other";
      regions[group].push(t.data.trim());
    }
    const search=one("#query");
    if(on(search) && !search.value) regions.other.push(search.placeholder);
    return Object.fromEntries(Object.entries(regions).map(([k,list])=>[k,
      [...list.join(" ").matchAll(/\p{L}+(?:[-’']\p{L}+)*/gu)].map(m=>m[0])]));
  }
  function marks() {
    const key=all("#key li").map(el=>[clean(el).toLowerCase(),el.querySelector("svg.mark").innerHTML]);
    const shapes=new Map(key);
    const marks=all("svg.mark").filter(on);
    const bad=marks.filter(el=>shapes.get(el.dataset.kind)!==el.innerHTML);
    return {key:key.length,unique:new Set(shapes.values()).size,marks:marks.length,bad:bad.length};
  }
  function links() {
    const ends=all("#evidence .end").filter(on);
    const paths=all("path.link").filter(visible);
    const verbs=all("#evidence .verb").filter(on).map(clean);
    let labelled=0;
    for (const path of paths) {
      const edge=[path.dataset.a,path.dataset.b];
      const points=[0,path.getTotalLength()].map(d=>path.getPointAtLength(d).matrixTransform(path.getScreenCTM()));
      if (edge[0]===edge[1] || !inside(box(path),path)) continue;
      for (const id of edge) {
        const e=ends.find(el=>el.dataset.id===id);
        const mark=e?.querySelector("svg.mark");
        if (!on(mark) || !/\p{L}/u.test(clean(e))) continue;
        const r=box(mark);
        if (points.some(p=>Math.hypot(p.x-r.x-r.width/2,p.y-r.y-r.height/2) <= Math.max(r.width,r.height)/2+2))
          labelled++;
      }
    }
    return {lines:paths.length,labelled,verbs};
  }
  function sample() {
    const s=window.fogExplore.state();
    const mini=one("#mini"), patch=one("#patch"), now=one("#now");
    const r=box(mini), p=box(patch), n=box(now);
    const at=read("#at");
    const row={pose:s.pose,maxX:s.maxX,maxZ:s.maxZ,chapter:s.chapter,at,
      view:on(one("#view")) && on(mini) && on(patch),
      scale:[p.x-r.x,r.width-p.width,p.y-r.y,r.height-p.height],
      now:on(now) && now.contains(document.elementFromPoint(n.x+n.width/2,n.y+n.height/2)),
      entry:s.entry, preview:s.preview, ties:s.ties, ...links()};
    if(s.entry) {
      row.answer=[read("article h1"), read("article .alias"), read("article .dates"), read("article .who")];
      row.close=on(one("#close"));
    }
    return row;
  }
  let raf, frames;
  const tick=()=>{frames.push(sample()); raf=requestAnimationFrame(tick);};
  window.meter={sample,lights,words,marks,
    start(){frames=[];raf=requestAnimationFrame(tick);},
    stop(){cancelAnimationFrame(raf);return frames;}
  };
}

function checkFrame(s) {
  const {pose:{x,y,z},maxX,maxZ,chapter,at,scale:[dx,w,dy,h]}=s;
  assert([x,y,z,maxX,maxZ,chapter,dx,w,dy,h].every(Number.isFinite));
  assert(Math.abs(x)<=maxX && z>=0 && z<=maxZ && w>=0 && h>0);
  assert(Number.isInteger(chapter) && s.view && s.now,JSON.stringify(s));
  assert(typeof at==="string" && /^\d+$/.test(at));
  near(Number(at), chapter, 0);
  near(Number(at), 279-z, 0.50001);
  near(dx,maxX===0 ? 0 : (x+maxX)/(2*maxX)*w,0.06);
  if(maxX===0) near(w,0,0.06);
  near(dy,z/maxZ*h,0.06);
  assert.equal(s.ties,s.lines);
  assert.equal(s.labelled,s.lines*2);
  assert.equal(s.verbs.length,s.lines);
  if(!s.entry) assert.equal(s.lines,0);
  else assert(s.close);
}
function checkAnswer(s) {
  assert.equal(s.entry,selected);
  assert.equal(s.answer[0],"Dunn Smith");
  assert.equal(s.answer[1],"Gray-eyed inspector");
  assert.match(s.answer[2],/Character\s*Last\s*260/i);
  assert.equal(s.answer[3],"High-ranking inspector");
  assert.equal(s.lines,2);
  assert.match(s.verbs[0],/Dunn roused Klein\s*Linked in\s*250/i);
  assert.match(s.verbs[1],/defers to Dunn\s*Linked in\s*10/i);
}

async function run(browser,base,vp) {
  const phone=vp.id==="phone", {width:W,height:H}=vp.viewport;
  const ctx=await browser.newContext({...vp,colorScheme:"light",reducedMotion:"no-preference"});
  const page=await ctx.newPage();
  page.setDefaultTimeout(6000);
  const out=join(here,"frames",vp.id);
  mkdirSync(out,{recursive:true});
  let limit=null,blocks=0;
  const errors=[],log=[],shots=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error") errors.push(m.text());});
  page.on("request",r=>{
    if(blockInfo(r.url())) blocks++;
    errors.push(...leaksIn([r.url()],{lotm:limit}));
  });
  await page.goto(base+"/directions/"+slug+"/index.html?series=lotm");
  await page.waitForFunction(()=>document.documentElement.dataset.cwReady==="1");
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const state=()=>page.evaluate(()=>window.meter.sample());
  const lights=()=>page.evaluate(()=>window.meter.lights());
  const press=s=>phone ? page.locator(s).first().tap() : page.locator(s).first().click();
  async function chapter(n) {
    if(limit!==null) await press("#chapter");
    await page.locator("#num").fill(String(n));
    limit=n;
    await page.keyboard.press("Enter");
    await page.waitForFunction(n=>window.fogExplore.state().chapter===n && document.querySelector(".name"),n);
    await settle();
    assert.deepEqual(errors,[]);
  }
  await chapter(279);
  await page.evaluate(installMeter);
  const rest=await state(), first=await lights();
  checkFrame(rest);
  assert.equal(rest.maxZ,271);
  assert(rest.maxX>0);
  const words=await page.evaluate(()=>window.meter.words());
  const counts=Object.fromEntries(Object.entries(words).map(([k,v])=>[k,v.length]));
  console.log(vp.id,counts,words.other.join(" "));
  assert.deepEqual(counts,{title:4,key:6,names:phone?14:27,other:7});
  const surface=first.filter(n=>n.last===279).sort((a,b)=>a.x-b.x);
  assert.equal(surface.length,phone?4:5);
  if(phone) surface.forEach((n,i)=>near(n.x,16+44+90*i));
  function inspect(list) {
    assert(list.length>0);
    for(const mark of list) {
      assert(mark.id && typeof mark.side==="string" && mark.side.length);
      assert(mark.shown && Number.isInteger(mark.last) && mark.text.includes(String(mark.last)),JSON.stringify(mark));
      near(mark.offset,0,1);
      for(const other of list) {
        if(mark.last===other.last) near(mark.y,other.y);
        if(mark.last<other.last) assert(mark.y>other.y);
      }
    }
  }
  inspect(first);
  async function shot(key) {
    const s=await state();
    const ink=await page.evaluate(()=>window.meter.marks());
    assert.equal(ink.key,limit===279 ? 6 : 5);
    assert.equal(ink.key,ink.unique);
    assert.equal(ink.bad,0);
    if(key==="explore-0") assert.equal(ink.marks,first.length+ink.key);
    await page.screenshot({path:join(out,key+".jpg"),quality:84,scale:"css"});
    shots.push({key,ink,pose:s.pose,chapter:s.chapter,lines:s.lines,ends:s.labelled});
  }
  const poses=[];
  async function unchanged(before,old) {
    const after=await state(), list=await lights();
    const sides=rows=>rows.map(n=>[n.id,n.text,n.side,n.x,n.y]).sort();
    assert.deepEqual(sides(list),sides(old));
    assert(!after.entry && !after.preview && !after.lines);
    assert.equal(await page.locator(".name.chosen, .name.hot, article:visible, #preview:visible").count(),0);
    const errors=["x","y","z"].map(k=>Math.abs(after.pose[k]-before.pose[k]));
    errors.forEach(e=>near(e,0));
    poses.push(Math.max(...errors));
  }
  async function watch(label,fn) {
    await page.evaluate(()=>window.meter.start());
    await fn();
    await settle();
    const rows=await page.evaluate(()=>window.meter.stop());
    assert(rows.length>2);
    for(const [i,s] of rows.entries()) {
      try {checkFrame(s);} catch(error) {
        console.error(label,"frame",i,s);
        throw error;
      }
    }
    log.push({label,frames:rows.map(({pose,chapter,scale,lines,labelled})=>({pose,chapter,scale,lines,labelled}))});
    return rows;
  }
  async function roll(delta) {
    const before=await state();
    await page.mouse.move(W-6,H*0.55);
    await page.mouse.wheel(0,10*delta*vp.deviceScaleFactor);
    await page.waitForFunction(z=>window.fogExplore.state().pose.z!==z,before.pose.z);
    await settle();
  }
  const cdp=phone ? await ctx.newCDPSession(page) : null;
  async function drag(steps=12,hold=90,reverse=false) {
    const y=H*0.49;
    const touch=(type,x)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:x===null?[]:[{x,y,id:0}]});
    for(let i=0;i<=steps;i++) {
      const x=W*(reverse ? 0.12+0.76*i/steps : 0.88-0.76*i/steps);
      if(phone) await touch(i?"touchMove":"touchStart",x);
      else {
        await page.mouse.move(x,y);
        if(!i) await page.mouse.down();
      }
    }
    if(hold) await page.waitForTimeout(hold);
    if(phone) await touch("touchEnd",null);
    else await page.mouse.up();
    await settle();
  }
  async function home() {
    await press("#now");
    await settle();
    await unchanged(rest,first);
  }

  async function point(n) {
    if(phone) await page.touchscreen.tap(n.x,n.y);
    else await page.mouse.move(n.x,n.y);
    await settle();
    const s=await state();
    assert.equal(s.preview,n.id,"neighbour "+n.id+" answered "+s.preview);
    assert(!s.entry && s.lines===0);
    assert.equal(await page.locator("#preview").getAttribute("data-id"),n.id);
    assert((await page.locator("#preview").innerText()).includes(String(n.last)));
  }
  async function clear() {
    if(phone) await page.touchscreen.tap(4,H*0.46);
    else await page.mouse.move(4,H*0.46);
    await page.waitForFunction(()=>window.fogExplore.state().preview===null);
    await settle();
  }
  function densest(list) {
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const sets=list.map(mark=>{
      const group=list.filter(n=>dist(n,mark)<=(phone?120:160));
      return {group,radius:Math.max(...group.map(n=>dist(n,mark)))};
    });
    return sets.sort((a,b)=>b.group.length-a.group.length || a.radius-b.radius)[0].group;
  }
  async function pairs(group) {
    assert(group.length>=2);
    const before=await state(), old=await lights();
    let n=0;
    for(const a of group) for(const b of group) if(a!==b) {
      await point(a);
      await point(b);
      await clear();
      await unchanged(before,old);
      n++;
    }
    return n;
  }
  const motion=[];
  await shot("explore-0");
  motion.push(await watch("pan",async()=>{
    for(let i=1;i<=5;i++) {
      await drag();
      if(i===5) await shot("explore-1");
    }
  }));
  const edge=await state();
  near(edge.pose.x,edge.maxX);
  assert(motion[0].some(r=>r.pose.x>0 && r.pose.x<r.maxX));
  motion.push(await watch("dive",async()=>{
    for(const target of [260,237,125,8]) {
      while((await state()).chapter>target) await roll(Math.min(5,(await state()).chapter-target));
      assert.equal((await state()).chapter,target);
      await shot("explore-"+[260,237,125,8].indexOf(target)+"-dive");
    }
  }));
  near((await state()).pose.z,rest.maxZ);
  const bottom=await lights();
  inspect(bottom);
  assert.deepEqual(bottom.map(n=>n.last).sort((a,b)=>a-b),[8,8,8,10,19]);
  await home();
  await shot("explore-6");
  motion.push(await watch("fling",async()=>{
    await drag(4,0);
    await page.waitForTimeout(900);
  }));
  assert(motion[2].some(s=>s.pose.x>0));
  await home();
  motion.push(await watch("other edge",async()=>{
    for(let i=1;i<=5;i++) await drag(8,60,true);
    const left=await state();
    near(left.pose.x,-left.maxX);
  }));
  await home();
  console.log(vp.id,"motion",...motion.map(a=>a.length),"frames, bottom",bottom.map(n=>n.last));
  const coast=await pairs(surface);
  const across=await pairs(first.filter(n=>n.last===263||n.last===260));
  const extra=await pairs(densest(first));
  const subject=first.find(n=>n.id===selected);
  await point(subject);
  await shot("preview");
  if(phone) await page.touchscreen.tap(subject.x,subject.y);
  else await page.mouse.click(subject.x,subject.y);
  await settle();
  assert.equal((await state()).entry,selected);
  await press("#close");
  await settle();
  await unchanged(rest,first);
  console.log(vp.id,"ordered pairs, surface",coast,"near 260",across,"tightest at rest",extra);

  const touches=[];
  const answers=[];
  async function lookup(label,close=true) {
    const before=await state(), old=await lights();
    let actions=0;
    const save=async step=>{if(label==="home" || label==="panned") await shot("lookup-"+label+"-"+step);};
    await save("0");
    const frames=await watch(label,async()=>{
      await press("#query"); actions++;
      assert(await page.locator("#query").evaluate(e=>e===document.activeElement));
      if(phone) await page.setViewportSize({width:W,height:525});
      await settle();
      await save("1");
      await page.keyboard.type("gr"); actions++;
      await save("2");
      await page.keyboard.type("ay");
      await settle();
      const results=page.locator("#results button");
      assert.equal(await results.count(),4);
      assert.equal(await results.first().getAttribute("data-id"),selected);
      const rows=await results.allInnerTexts();
      assert.match(rows[0],/Gray-eyed inspector[\s\S]*Dunn Smith[\s\S]*260/i);
      assert.match(rows[1],/Gray fog world[\s\S]*Space above the gray fog[\s\S]*279/i);
      await save("3");
      await press("#results button"); actions++;
      await settle();
      checkAnswer(await state());
      await save("4");
      if(phone) await page.setViewportSize(vp.viewport);
      await settle();
      const answer=await state();
      checkAnswer(answer);
      assert.equal(await page.locator("#ties").innerText().then(s=>Number(s.match(/\d+/)[0])),108);
      await save("5");
      if(close) {
        await press("#close");
        await settle();
        await unchanged(before,old);
        await save("6");
      }
    });
    for(const frame of frames) {
      if(frame.entry) checkAnswer(frame);
      for(const k of ["x","y","z"]) near(frame.pose[k],before.pose[k]);
    }
    checkAnswer(frames.find(f=>f.entry));
    touches.push(actions);
    answers.push(...frames.filter(f=>f.entry));
  }
  await lookup("home");
  await lookup("repeat");
  await lookup("third");
  await unchanged(rest,first);
  await roll(42);
  await drag();
  const panned=await state(), packed=await lights();
  assert.equal(panned.chapter,237);
  assert(panned.pose.x>0);
  inspect(packed);
  const cluster=densest(packed);
  const neighbours=await pairs(cluster);
  await lookup("panned");
  await lookup("rewind",false);
  assert(Math.max(...touches)<=3);
  console.log(vp.id,"cluster",cluster.length,"ordered pairs",neighbours,
    "lookups",touches,"pose error",Math.max(...poses),"lines",Math.max(...answers.map(s=>s.lines)),
    "labelled ends",answers.reduce((n,s)=>n+s.labelled,0),"of",answers.reduce((n,s)=>n+s.lines*2,0));

  const rewinds=[];
  for(const n of [12,10]) {
    await chapter(n);
    const s=await state();
    assert.equal(s.entry,selected);
    const key=await page.locator("#key li").allInnerTexts();
    assert.equal(key.length,5);
    assert(!key.includes("Event"));
    const card=page.locator("article");
    assert.match(s.answer[2],new RegExp("Last\\s*"+n));
    if(n===12) {
      assert.equal(s.answer[3],"The inspector who questioned Klein");
      assert.equal(s.answer[0],"Dunn Smith");
      assert.equal(s.lines,2);
    } else {
      assert.equal(s.answer[0],"Gray-eyed inspector");
      assert.equal(s.lines,1);
      assert.match(s.verbs[0],/defers to\s*Linked in\s*10/i);
      assert.doesNotMatch(await card.innerText(),/Dunn/i);
    }
    assert.equal(s.labelled,s.lines*2);
    await shot("rewind-"+n);
    await press("#ties");
    const count=await card.locator(".tie").count();
    if(n===12) assert.equal(count,2);
    rewinds.push({chapter:n,kinds:key.length,lines:s.lines,ends:s.labelled,neighbours:count});
  }
  await press("#close");
  await press("#query");
  await page.keyboard.type("gray");
  assert.equal(await page.locator('#results button[data-id="'+selected+'"]').count(),1);
  assert.doesNotMatch(await page.locator("#results").innerText(),/Dunn/i);
  await page.keyboard.type("-eyed inspector");
  assert.equal(await page.locator("#results button").first().getAttribute("data-id"),selected);
  await page.locator("#query").fill("Dunn Smith");
  assert.equal(await page.locator("#results button").count(),0);
  assert(blocks>0);
  assert.deepEqual(errors,[]);
  console.log(vp.id,"SVG outlines checked",shots.reduce((n,s)=>n+s.ink.marks,0),rewinds,"requests",blocks,"errors",errors.length);
  writeFileSync(join(out,"drive.json"),JSON.stringify({counts,coast,across,extra,neighbours,touches,poses,rewinds,blocks,shots,log}));
  await ctx.close();
}

const server=await createServer({configFile:false,root:join(here,"../../.."),publicDir:false,server:{port:5454,strictPort:false,hmr:false},
  optimizeDeps:{noDiscovery:true,include:[]},logLevel:"error"});
await server.listen();
const browser=await chromium.launch();
try {
  for(const vp of viewports) {
    try {await run(browser,server.resolvedUrls.local[0].replace(/\/$/,""),vp);}
    catch(error) {process.exitCode=1;console.error(vp.id,error);}
  }
} finally {
  await browser.close();
  await server.close();
}
