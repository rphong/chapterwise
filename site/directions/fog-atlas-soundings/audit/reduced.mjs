// Sweep the crowded level by hand, then compare a fling with motion on and off.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { Wiki } from "../../../core/wiki.js";
import { VIEWPORTS } from "../../../../tools/capture.mjs";
import { blockInfo, leaksIn } from "../../../../tools/gate-requests.mjs";

const args=process.argv, log=console.log;
try {
  process.argv=[...args.slice(0,2),"lotm","279"];
  console.log=()=>{};
  await import("../../../../tools/peek.mjs");
} finally { process.argv=args; console.log=log; }
const wiki=new Wiki("data");
await wiki.open("lotm");
const v=await wiki.at(279);
const wanted=new Map([...v.entities.values()].filter(e=>e.lastSeen===237).map(e=>[e.id,e.name]));
assert.equal(wanted.size,18);

async function verify(browser,base,vp) {
  const page=await browser.newPage({...vp,reducedMotion:"reduce"});
  const errors=[], seen=new Set();
  let limit=null, blocks=0;
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{
    if(blockInfo(r.url())) blocks++;
    errors.push(...leaksIn([r.url()],{lotm:limit}));
  });
  await page.goto(base+"directions/fog-atlas-soundings/index.html?series=lotm");
  await page.waitForFunction(()=>document.documentElement.dataset.cwReady==="1");
  assert(await page.evaluate(()=>["webgl","webgl2"].every(k=>!document.createElement("canvas").getContext(k))));
  await page.fill("#num","279");
  limit=279;
  await page.keyboard.press("Enter");
  await page.waitForSelector("button.name");
  const state=async()=>{
    const s=await page.evaluate(()=>({...window.fogExplore.state(),at:document.querySelector("#at").innerText}));
    assert([s.pose.x,s.pose.y,s.pose.z,s.maxX,s.chapter].every(Number.isFinite));
    assert.equal(s.at,String(Math.round(279-s.pose.z)));
    assert.equal(s.chapter,Number(s.at));
    return s;
  };
  const press=sel=>vp.hasTouch?page.locator(sel).first().tap():page.locator(sel).first().click();
  const home=async()=>{await press("#now");assert.deepEqual((await state()).pose,{x:0,y:0,z:0});};
  const drag=async dx=>{
    const x=dx>0?295:4;
    await page.mouse.move(x,416);await page.mouse.down();
    await page.mouse.move(x-dx,416);await page.mouse.up();
  };
  const coast=[];
  for(const motion of ["no-preference","reduce"]) {
    await page.emulateMedia({reducedMotion:motion});
    assert.equal(await page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches),motion==="reduce");
    await drag(160);
    await page.waitForTimeout(600);
    coast.push((await state()).pose.x-160);
    await home();
  }
  assert(coast[0]>1 && coast[1]===0,JSON.stringify(coast));
  if(vp.hasTouch) {
    const cdp=await page.context().newCDPSession(page);
    const pinch=(type,span)=>cdp.send("Input.dispatchTouchEvent",{type,
      touchPoints:span?[195-span/2,195+span/2].map((x,id)=>({x,y:400,id})):[]});
    await pinch("touchStart",90);
    for(let i=1;i<=6;i++) await pinch("touchMove",90+i*15);
    await pinch("touchEnd",0);
    const s=await state();
    assert(Math.abs(s.pose.z-46.8)<0.01);
    log(vp.id,"pinch 90 to 180 px, depth",s.pose.z.toFixed(1),"chapter",s.chapter);
    await home();
  }
  await press("#query");
  await page.keyboard.type("gray");
  await press("#results button");
  const subject=(await state()).entry;
  assert(subject);
  await page.mouse.move(vp.viewport.width-6,190);
  await page.mouse.wheel(0,420*vp.deviceScaleFactor);
  await page.waitForFunction(()=>window.fogExplore.state().chapter===237,null,{timeout:4000});
  const moved=await state();
  assert.equal(moved.entry,subject);
  await press("#close");
  const closed=await state();
  assert.equal(closed.entry,null);
  assert.deepEqual(closed.pose,moved.pose);
  for(let i=0;i<12&&(await state()).pose.x>-closed.maxX;i++) await drag(-240);
  let s=await state();
  assert.equal(s.pose.x,-closed.maxX);
  while(true) {
    assert.equal(s.chapter,237);
    const marks=await page.locator("button.name:visible").evaluateAll(els=>els.map(el=>({
      id:el.dataset.id,last:el.querySelector("time").innerText,
      text:el.querySelector("b").innerText,hit:[el.querySelector(".mark"),el.querySelector("b")].every(e=>{
        const r=e.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      })
    })));
    assert(marks.length>0);
    for(const m of marks) if(m.last==="237") {
      assert.equal(m.text,wanted.get(m.id));
      assert(m.hit);
      seen.add(m.id);
    }
    if(s.pose.x===s.maxX)break;
    const x=s.pose.x;
    await drag(39);s=await state();
    assert.equal(s.pose.x,Math.min(x+39,s.maxX));
  }
  assert.deepEqual(seen,new Set(wanted.keys()));
  assert(blocks>0);assert.deepEqual(errors,[]);
  log(vp.id,"WebGL off, coast px normal/reduced",coast.map(x=>x.toFixed(2)).join("/"),
    "chapter after close",closed.chapter,"reachable",seen.size+"/"+wanted.size,"blocks",blocks,"errors",errors.length);
  await page.close();
}

const server=await createServer({configFile:false,root:"site",publicDir:false,logLevel:"error",
  server:{port:5493,strictPort:false,hmr:false,watch:null},optimizeDeps:{noDiscovery:true,include:[]}});
await server.listen();
const browser=await chromium.launch({args:["--disable-webgl"]});
try {
  for(const vp of VIEWPORTS)await verify(browser,server.resolvedUrls.local[0],vp);
} finally { await browser.close();await server.close(); }
