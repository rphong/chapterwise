// Drive the live chart. Only the browser's initial reading position is seeded.
import assert from "node:assert/strict";
import { createServer } from "vite";
import { chromium } from "@playwright/test";
import { VIEWPORTS } from "../../../../tools/capture.mjs";
import { leaksIn } from "../../../../tools/gate-requests.mjs";
const server=await createServer({configFile:"vite.config.mjs",server:{port:5596,strictPort:false,hmr:false,watch:null},logLevel:"error"});
await server.listen();
const origin=new URL(server.resolvedUrls.local[0]).origin;
const browser=await chromium.launch({args:["--enable-unsafe-swiftshader"]});

function inspect() {
  const $=sel=>document.querySelector(sel), all=sel=>[...document.querySelectorAll(sel)];
  const rect=el=>el.getBoundingClientRect();
  const wordCount=s=>s.split(/\s+/).filter(w=>/\p{L}/u.test(w)).length;
  const inside=el=>{
    const b=rect(el);
    return b.left>=0 && b.top>=0 && b.right<=innerWidth && b.bottom<=innerHeight && b.height>0 && b.width>0 &&
      el.checkVisibility({visibilityProperty:true,opacityProperty:true});
  };
  const key=new Map(all(".key .mark").map(e=>[e.dataset.kind,e.innerHTML]));
  const marks=all(".name").map(el=>{
    const id=el.dataset.id, b=rect(el), g=rect(el.querySelector(".mark"));
    const x=g.x+g.width/2, y=g.y+g.height/2;
    const q=window.fogExplore.project(id);
    const area=rect($("#scene"));
    if(!q || b.left<area.left || b.right>area.right || b.top<area.top || b.bottom>area.bottom ||
      Math.abs(q[0]+area.x-x)>.1 || Math.abs(q[1]+area.y-y)>.1) throw Error("Root registration");
    const t=el.querySelector(".caption");
    return {id,x,y,c:q[2],name:t?el.getAttribute("aria-label"):null,side:el.dataset.side,
      text:t?t.innerText:"",b:[b.x,b.y,b.right,b.bottom]};
  });
  const state=window.fogExplore.state();
  const unkeyed=all(".mark").filter(g=>inside(g)&&key.get(g.dataset.kind)!==g.innerHTML).length;
  const unexplained=all(".name").filter(g=>!["rgb(33, 29, 25)","rgb(21, 63, 131)"].includes(getComputedStyle(g).color)).length;
  const controls=["#chapter","#measure","#locator","#now"].map(s=>$(s).innerText).concat($("#query").placeholder);
  const words=controls.reduce((n,s)=>n+wordCount(s),0);
  const names=marks.filter(m=>m.name);
  const ends=all("#evidence .thread").filter(el=>el.getClientRects().length).map((path,i)=>{
    const from=$("#evidence span.end"), to=$("#evidence button[data-id='"+path.dataset.to+"']");
    const pathPoint=d=>path.getPointAtLength(d).matrixTransform(path.getScreenCTM());
    const endpoint=(el,pt)=>{
      if(!inside(el) || !inside(el.querySelector("strong")) || !el.querySelector("strong").innerText.trim()) throw Error("Missing end label");
      const b=rect(el.querySelector(".mark"));
      if(Math.hypot(pt.x-b.x-b.width/2,pt.y-b.y-b.height/2)>.1) throw Error("Missed end");
      return el.dataset.id;
    };
    const label=all("#evidence .bend")[i];
    if(!inside(label) || !inside(label.querySelector("i"))) throw Error("Missing reason");
    return [endpoint(from,pathPoint(0)),endpoint(to,pathPoint(path.getTotalLength())),path.dataset.fact,Number(label.querySelector("em").textContent)];
  });
  function readable(el) {
    if(!el||!inside(el)) return null;
    const range=document.createRange();range.selectNodeContents(el);
    const box=rect(el);
    for (const b of range.getClientRects()) {
      if(b.left<0 || b.right>innerWidth || b.top<0 || b.bottom>innerHeight) return null;
      const x=(b.left+b.right)/2, y=(b.top+b.bottom)/2;
      if(!el.contains(document.elementFromPoint(x,y))) return null;
      if(getComputedStyle(el).overflow==="hidden" && y>box.bottom) return null;
    }
    return el.innerText;
  }
  const required= ["#answer h1","#answer .kind","#answer .dates em","#answer .who"];
  return {marks,pose:state.pose,preview:state.preview,chosen:state.entry,chapter:state.chapter,ends,
    names:names.length,dates:names.map(m=>m.c).sort((a,b)=>a-b),kinds:[...key.keys()],unkeyed,unexplained,
    words,total:words+wordCount($("#book").innerText)+wordCount($("#key").innerText)+names.reduce((sum,n)=>sum+wordCount(n.text),0),
    keys:all(".key li").map(li=>wordCount(li.innerText)),ranges:all(".ring").map(el=>el.innerText),
    identity:required.map(s=>readable($(s))),
    alias:$("#answer .alias")?.innerText, ties:$("#ties").innerText};
}

// Compare the dial against the printed ranges and the lens against the hard stop
// on every animation frame, including the frame on which the pointer lets go.
function watch() {
  const frames=[];
  const check=()=>{
    const {pose:p,bound}=window.fogExplore.state();
    const z=p.z, band=Math.min(4,Math.floor(z*5));
    const hi=[279,269.5,249.5,199.5,99.5][band], lo=[269.5,249.5,199.5,99.5,8][band];
    const date=Math.min(Math.floor(hi),Math.round(hi+(lo-hi)*(z*5-band)));
    const at=document.querySelector("#at"),l=document.querySelector("#lens");
    const visible=[at,l,document.querySelector("#now")].every(el=>{
      const r=el.getBoundingClientRect();
      return r.top>=0 && r.left>=0 && r.bottom<=innerHeight && r.right<=innerWidth && r.width>0 && r.height>0;
    });
    const reading=k=>l.hasAttribute(k)?Number(l.getAttribute(k)):NaN;
    const r=reading("r"),x=reading("cx")-19,y=reading("cy")-19;
    const error=Math.abs(bound===0 ? Math.hypot(x,y) : Math.hypot(x-p.x*(17-r)/bound,y-p.y*(17-r)/bound));
    const edge=bound>0 && Math.hypot(p.x,p.y)>=bound-.001;
    const good=visible && Math.hypot(p.x,p.y)<=bound+.001 && error<.001 &&
      (!edge||Math.abs(Math.hypot(x,y)+r-17)<.001) && Number(at.textContent)===date;
    frames.push({good,date,z,edge});
    id=requestAnimationFrame(check);
  };
  let id;
  check();
  window.finish=()=>{cancelAnimationFrame(id);return frames;};
}

function same(a,b) {
  for(const k of ["x","y","z"]) {
    assert(Number.isFinite(a.pose[k])&&Number.isFinite(b.pose[k]));
    assert(Math.abs(a.pose[k]-b.pose[k])<=.01,k+' expected '+a.pose[k]+' got '+b.pose[k]);
  }
  assert.deepEqual(a.marks,b.marks);
  assert(!b.preview && !b.chosen && !b.ends.length);
}
async function drive(vp) {
  const phone=vp.id==="phone", {width:w,height:h}=vp.viewport;
  const context=await browser.newContext({...vp,storageState:{cookies:[],origins:[{origin,localStorage:[
    {name:"chapterwise:series",value:"lotm"},{name:"chapterwise:lotm:pos",value:"279"}]}]}});
  const page=await context.newPage(),errors=[],requests=[];
  let limit=279;
  page.on("request",r=>{if(r.url().includes("/data/")) requests.push([r.url(),limit]);});
  page.on("pageerror",e=>errors.push(e.message));
  const go=async(q="")=>{
    await page.goto(origin+"/directions/fog-atlas-well/index.html?series=lotm"+q);
    await page.waitForSelector("html[data-cw-ready='1']",{state:"attached",timeout:15000});
  };
  const read=()=>page.evaluate(inspect);
  const point=async(x,y)=>phone?page.touchscreen.tap(x,y):page.mouse.click(x,y);
  const press=async(sel)=>phone?page.locator(sel).first().tap():page.locator(sel).first().click();
  const log=(...args)=>console.log(vp.id,...args);
  const cdp=await context.newCDPSession(page);
  async function drag(from,to,y,n){
    for(let i=0;i<=n;i++) {
      const x=from+(to-from)*i/n;
      if(phone) await cdp.send("Input.dispatchTouchEvent",{type:i?"touchMove":"touchStart",touchPoints:[{x,y,id:0,radiusX:3,radiusY:3}]});
      else {await page.mouse.move(x,y);if(!i) await page.mouse.down();}
    }
    if(phone) await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    else await page.mouse.up();
  }
  await go();
  const rest=await read();
  assert.deepEqual([rest.words,rest.total,rest.names],[7,phone?31:44,phone?7:14]);
  assert.deepEqual(rest.ranges,["270–279","250–269","200–249","100–199","8–99"]);
  assert.equal(rest.kinds.length,6);
  assert(rest.keys.every(n=>n===1) && !rest.unkeyed && !rest.unexplained);
  assert.equal(rest.ends.length,0);
  const points=rest.marks;
  for(const a of points) for(const b of points) if(a!==b) {
    assert(a.b[2]<=b.b[0]||b.b[2]<=a.b[0]||a.b[3]<=b.b[1]||b.b[3]<=a.b[1]);
  }
  log("rest",points.length,"roots",rest.names,"labels",rest.kinds.length,"keys",rest.unkeyed,"unkeyed",rest.words,"controls",rest.total,"total words");
  const cluster=points.map(p=>points.filter(o=>Math.hypot(o.x-p.x,o.y-p.y)<(phone?90:130))).sort((a,b)=>b.length-a.length)[0];
  assert(cluster.length>=2);
  let taps=0;
  for(const sequence of [cluster,cluster.toReversed()]) {
    for(const {id,x,y} of sequence) {
      if(phone) await point(x,y); else await page.mouse.move(x,y);
      const st=await read();
      assert.equal(st.preview,id);assert.equal(st.ends.length,0);assert.deepEqual(st.marks,points);
      assert(await page.locator("#preview").isVisible() && await page.locator("#leader").isVisible());
      if(!phone) {await point(x,y);assert.equal((await read()).chosen,id);await press("#close");}
      taps++;
    }
    if(phone) await page.keyboard.press("Escape");
    else {await page.mouse.move(w-1,1);await page.waitForTimeout(250);}
    same(rest,await read());
  }
  log("cluster",cluster.length,"in both orders",taps,"correct");

  const durations=[];
  for(const test of ["dive","fling","pan"]) {
    await page.evaluate(watch);
    const rail=await page.locator("#ruler").boundingBox();
    assert(rail && rail.width>=44 && rail.height>=44);
    if(test==="dive") {
      await drag(rail.x+15,rail.x+rail.width-13,rail.y+20,38);
      const floor=await read();
      assert.deepEqual(floor.dates,[8,8,8,10,19]);
      assert.equal(floor.chapter,8);
      log("floor",floor.dates.join(","));
    } else if(test==="fling") await drag(w*.76,w*.11,h*.48,4);
    else for(let i=0;i<5;i++) await drag(w*.78,w*.18,h*.53,6);
    await page.waitForTimeout(200);
    const frames=await page.evaluate(()=>window.finish());
    assert(frames.length>1 && frames.every(f=>f.good),test+" invalid frames "+JSON.stringify(frames.filter(f=>!f.good).slice(0,2)));
    if(test==="dive") assert(new Set(frames.map(f=>f.date)).size>10);
    else assert(frames.some(f=>f.edge));
    durations.push([test,frames.length]);
    await press("#now");
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
    log(test,"returned",(await read()).pose);
    same(rest,await read());
  }
  log("all frames with correct clock, lens and Now",durations);
  let searches=0;
  const lookup=async(before,keyboard=false)=>{
    let touches=0;
    await press("#query");touches++;
    assert(await page.locator("#query").evaluate(el=>el===document.activeElement));
    if(keyboard) await page.setViewportSize({width:w,height:h-300});
    await page.keyboard.type("gray");touches++;
    const rows=page.locator("#results button");
    assert.equal(await rows.count(),4);
    assert.deepEqual(await rows.evaluateAll(list=>list.slice(0,2).map(el=>[el.dataset.id,el.querySelector(".mark").dataset.kind,el.querySelector("em").textContent])),
      [["gray-eyed-inspector","character","260"],["gray-fog-world","place","279"]]);
    assert.equal((await read()).ends.length,0);
    await press("#results button");touches++;
    const identity=["Dunn Smith","Character","260","High-ranking inspector"];
    const immediate=await read();
    assert.deepEqual(immediate.identity,identity);
    assert.equal(immediate.alias,"Gray-eyed inspector");
    assert.equal(immediate.ties,"108 ties");
    assert.deepEqual(immediate.pose,before.pose);
    assert.equal(immediate.unkeyed,0);
    if(keyboard) {
      assert.equal(immediate.ends.length,0);
      await page.setViewportSize(vp.viewport);
      await page.waitForSelector("#evidence .thread",{timeout:4000});
    }
    const answer=await read();
    assert.deepEqual(answer.identity,identity);
    assert.deepEqual(answer.ends.map(a=>a.slice(2)),[["c0205-09",205],["c0012-01",12]]);
    assert(answer.ends.every(a=>a[0]===answer.chosen));
    if(!searches) log("lookup",touches,"actions",answer.identity.length,"fields",answer.ends.length,"threads",2*answer.ends.length,"labelled ends","keyboard resize",keyboard);
    searches++;
  };
  for(let i=0;i<3;i++) {
    await lookup(rest,phone && i===0);
    await press("#close");
    same(rest,await read());
  }
  log("restored",searches,"successive searches and cards");
  await drag(phone?320:140,phone?42:940,413,5);
  const clipped=await read();
  assert(!clipped.marks.some(m=>m.id==="gray-eyed-inspector"));
  await lookup(clipped);
  await press("#close");same(clipped,await read());
  await press("#now");
  await lookup(rest);
  await press("#now");
  await page.keyboard.press("End");
  const moved=await read();
  await press("#close");
  same(moved,await read());
  await lookup(moved);
  const rewind=async n=>{
    await press("#chapter");
    await page.locator("#num").fill(String(n));
    limit=n;
    await page.keyboard.press("Enter");
    await page.waitForFunction(n=>window.fogExplore.state().limit===n,n);
    return read();
  };
  const early=await rewind(12);
  assert.deepEqual(early.identity,["Dunn Smith","Character","12","The inspector who questioned Klein"]);
  assert.equal(early.kinds.length,5);assert(!early.kinds.includes("event"));
  assert.equal(early.ties,"2 ties");assert.equal(early.ends.length,2);
  const old=await rewind(10);
  assert.equal(old.identity[0],"Gray-eyed inspector");
  assert.equal(old.identity[2],"10");
  assert(!(await page.locator("article").innerText()).includes("Dunn"));
  await press("#query");await page.keyboard.type("Gray-eyed inspector");
  assert(!(await page.locator("#results").innerText()).includes("Dunn"));
  assert.equal(await page.locator("#results button").first().getAttribute("data-id"),"gray-eyed-inspector");
  await page.locator("#query").fill("Dunn Smith");
  assert.equal(await page.locator("#results button").count(),0);
  log("rewind to 12",early.kinds.length,"kinds",early.ties,"then 10, old spelling only");
  limit=279;
  await page.emulateMedia({reducedMotion:"reduce"});
  await go("&flat=1");
  assert(await page.locator("#flat").isVisible());
  same(rest,await read());
  await lookup(rest);
  await press("#close");
  same(rest,await read());
  assert(requests.length>0);assert.deepEqual(errors,[]);
  const leaks=requests.flatMap(([url,n])=>leaksIn([url],{lotm:n}));
  assert.deepEqual(leaks,[]);
  log("flat, reduced motion, clipped lookup and manual navigation passed",leaks.length,"leaks in",requests.length,"data requests");
  await context.close();
}
try {
  for(const vp of VIEWPORTS) if(!process.argv[2]||process.argv[2]===vp.id) await drive(vp);
} finally {
  await browser.close();
  await server.close();
}
