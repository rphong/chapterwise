// Measure every phone identity in the live card. The input driver separately
// counts taps and measures the first frame of the keyboard transition.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { VIEWPORTS } from "../../../../tools/capture.mjs";
import { leaksIn, blockInfo } from "../../../../tools/gate-requests.mjs";

function inspect(batch) {
  const one=s=>document.querySelector(s);
  const rows=[];
  for (const {name,id} of batch) {
    const query=one("#query");
    query.value=name;
    query.dispatchEvent(new Event("input"));
    const hit=[...document.querySelectorAll("#results button")].find(b=>b.dataset.id===id);
    if(!hit || hit.dataset.match!==name) throw Error("Missing exact match");
    hit.click();
    const root=one("#identity");
    if (window.fogExplore.state().entry!==id || root.scrollTop!==0 ||
        !root.checkVisibility({visibilityProperty:true,opacityProperty:true})) throw Error("Wrong card");
    const box=root.getBoundingClientRect();
    const inside=r=>r.top>=Math.max(0,box.top)-.5 && r.bottom<=Math.min(innerHeight,box.bottom)+.5 &&
      r.left>=Math.max(0,box.left)-.5 && r.right<=Math.min(innerWidth,box.right)+.5;
    function lines(sel) {
      const el=root.querySelector(sel);
      if (!el?.innerText.trim() || !el.checkVisibility()) throw Error("Missing "+sel);
      const range=document.createRange();
      range.selectNodeContents(el);
      const rects=[...range.getClientRects()].filter(r=>r.width && r.height);
      if (!rects.length) throw Error("No text boxes");
      return rects;
    }
    const clue=lines(".who"), head=[...lines("h1"),...lines(".dates")];
    if (root.querySelector(".alias")) head.push(...lines(".alias"));
    const header=head.every(inside);
    const first=header && inside(clue[0]);
    const full=header && clue.every(inside);
    rows.push({id,first,full,over:Math.ceil(clue.at(-1).bottom-box.bottom)});
  }
  return rows;
}

const phone=VIEWPORTS.find(v=>v.id==="phone");
assert.equal(phone.viewport.width,390);
const server=await createServer({configFile:false,root:"site",publicDir:false,logLevel:"error",
  optimizeDeps:{noDiscovery:true,include:[]},server:{port:5485,hmr:false,watch:null}});
await server.listen();
const browser=await chromium.launch({args:["--disable-webgl"]});
try {
  const page=await browser.newPage({...phone,reducedMotion:"reduce"});
  const errors=[],urls=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>urls.push(r.url()));
  await page.goto(server.resolvedUrls.local[0]+"directions/fog-atlas-soundings/index.html?series=lotm");
  await page.waitForFunction(()=>document.documentElement.dataset.cwReady==="1");
  await page.fill("#num","279");
  await page.keyboard.press("Enter");
  await page.waitForSelector("button.name");
  await page.locator("#query").tap();
  const index=await page.locator("#results button").evaluateAll(list=>list.map(b=>({id:b.dataset.id,name:b.dataset.match})));
  assert.equal(index.length,852);
  assert.equal(new Set(index.map(r=>r.id)).size,index.length);
  assert(index.every(r=>r.id && r.name));
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  const control=await page.addStyleTag({content:"#identity {max-height:10px!important}"});
  assert.equal((await page.evaluate(inspect,index.slice(0,1)))[0].first,false);
  await control.evaluate(el=>el.remove());
  for (const height of [844,525]) {
    await page.setViewportSize({width:phone.viewport.width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
    const rows=[];
    for (let i=0;i<index.length;i+=40) rows.push(...await page.evaluate(inspect,index.slice(i,i+40)));
    assert.deepEqual(rows.map(r=>r.id),index.map(r=>r.id));
    assert(rows.every(r=>Number.isFinite(r.over) && typeof r.first==="boolean" && typeof r.full==="boolean"));
    const first=rows.filter(r=>r.first).length, full=rows.filter(r=>r.full).length;
    console.log("phone",height+"px","first line",first+"/"+rows.length,"full clue",full+"/"+rows.length,"largest overrun",Math.max(...rows.map(r=>r.over))+"px");
    if(first!==rows.length) process.exitCode=1;
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(leaksIn(urls,{lotm:279}),[]);
  assert(urls.some(url=>blockInfo(url)?.end===279));
} finally {
  await browser.close();
  await server.close();
}
