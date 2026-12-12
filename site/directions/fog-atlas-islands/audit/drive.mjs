// Run from C:\Code\chapterwise with node C:\Code\chapterwise\site\directions\fog-atlas-islands\audit\drive.mjs
// --viewport desktop|phone limits the run. --flat requests reduced motion and disables WebGL.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { leaksIn } from '../../../../tools/gate-requests.mjs';
import { VIEWPORTS } from '../../../../tools/capture.mjs';
import { statesFor } from '../../../../tools/review-states.mjs';

const slug = 'fog-atlas-islands';
const review = statesFor({kind:'book', series:'lotm', path:'/directions/'+slug+'/index.html'}).find(s=>s.id==='recap');
const flat = process.argv.includes('--flat');
const viewports = VIEWPORTS.filter(v=>!process.argv.includes('--viewport') || process.argv[process.argv.indexOf('--viewport')+1]===v.id);
assert(viewports.length);
assert.equal(review.positions.lotm,279);
assert.equal(leaksIn(['/data/lotm/b1/0280.json'],review.positions).length,1);

// Inspect each animation frame as the gestures run. Read the locator and the
// printed chapter from the DOM and compare them with the measured camera pose.
function install() {
  const one = s=>document.querySelector(s), all = s=>[...document.querySelectorAll(s)];
  function check(ok,msg){ if(!ok) throw Error(msg); }
  const visible = el=>el?.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
    el.getClientRects().length>0 && el.getBoundingClientRect().bottom>0 && el.getBoundingClientRect().top<innerHeight;
  function shown(el){
    if (!visible(el)) return false;
    const r=el.getBoundingClientRect();
    return r.left>=-0.1 && r.top>=-0.1 && r.bottom<=innerHeight+0.1 && r.right<=innerWidth+0.1 && r.width>0 && r.height>0;
  }
  function legible(el){
    if (!shown(el) || !el.innerText?.trim() || el.scrollWidth>el.clientWidth+1 && el.clientWidth>0) return false;
    const range=document.createRange();
    range.selectNodeContents(el);
    return [...range.getClientRects()].every(r=>r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight &&
      (el.closest("button,#ruler") || el).contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)));
  }
  function state(){
    const s=window.fogExplore.state();
    check(s && Number.isInteger(s.ties) && Array.isArray(s.tieEnds) && s.tieEnds.length===s.ties,'missing tie count');
    for(const k of ['x','y','z']) check(Number.isFinite(s.pose[k]) && Number.isFinite(s.bounds[k]),'missing camera axis '+k);
    return s;
  }
  function names(){
    return all('#labels button').filter(visible).map(el=>{
      const {id,side}=el.dataset, q=window.fogExplore.project(id);
      check(id && side && q && q.slice(0,2).every(Number.isFinite),'missing position or side');
      const b=el.querySelector('b');
      const date=(b?el.innerText:el.getAttribute('aria-label')).match(/\d+\s*$/u);
      check(date && (!el.classList.contains('name') || b?.innerText.trim()),'missing date or label');
      const mark=el.querySelector('svg').getBoundingClientRect();
      const x=mark.x+mark.width/2,y=mark.y+mark.height/2;
      check(Math.hypot(x-q[0],y-q[1])<1,'projected position misses mark');
      return {id,side,x,y,name:b ? b.innerText.trim():null,date:Number(date[0])};
    }).sort((a,b)=>a.id.localeCompare(b.id));
  }
  function gauge(){
    const {focus,bounds,pose}=state();
    const expected=Math.round(279-3.4*Math.expm1(pose.z/1.08));
    check(Number.isInteger(focus) && focus===expected,'bad focus '+focus+' at depth '+pose.z+' expected '+expected);
    check(legible(one('#at')) && one('#at').innerText.trim()===String(expected),'missing or wrong chapter');
    check(legible(one('#now')) && shown(one('#view')) && shown(one('#patch')),'missing home or locator');
    check(pose.z>=0 && pose.z<=bounds.z && bounds.z>0,'dive beyond stop');
    const patch=one('#patch');
    for(const [k,field,len] of [['x','width',60],['y','height',24]]){
      check(patch.hasAttribute(k) && patch.hasAttribute(field),'missing patch coordinates');
      const size=+patch.getAttribute(field), origin=+patch.getAttribute(k);
      check(origin>=-0.01 && size>0 && origin+size<=len+0.01,'patch off map');
      check(Math.abs(pose[k])<=bounds[k]+1e-6,'overshoot on '+k);
      const target=bounds[k] ? (len-size)*(1+pose[k]/bounds[k])/2 : 0;
      check(Math.abs(origin-target)<=0.02,'wrong locator '+k+' '+origin+' expected '+target);
      if(!bounds[k]) check(Math.abs(size-len)<=0.02,'partial patch at full extent');
      else check(size<len,'full patch despite free travel');
    }
    return {focus,pose,bounds};
  }
  function answer(){
    const selectors=['h1','.kind','.last','.clue','.alias'];
    return selectors.map(sel=>{
      const el=one('#identity '+sel);
      check(legible(el),'unreadable '+sel+' on answer');
      return el.innerText.trim();
    });
  }
  function lines(){
    const {entry,ties,tieEnds}=state();
    const threads=all('#detail .thread').filter(visible);
    const cuts=all('#detail .span[data-to]').filter(visible);
    check(threads.length===cuts.length,'visible spans vs threads '+cuts.length+' vs '+threads.length);
    if(threads.length) check(shown(one('#subject svg')) && legible(one('#subject b')),'hidden subject');
    for(const path of threads) check(path.getTotalLength()>0 && getComputedStyle(path).stroke!=='none','empty thread');
    check(cuts.length===ties && ties<=(entry ? (innerWidth<760?4:8):0),'line count '+cuts.length+' vs '+ties);
    for(const cut of cuts){
      check(tieEnds.includes(cut.dataset.to),'unexpected endpoint');
      check(shown(cut.querySelector('button svg')) && legible(cut.querySelector('button b')) &&
        legible(cut.querySelector('.reason')),'hidden endpoint or reason');
    }
    let endsVisible=0;
    const gap=(thread,offset,mark)=>{
      const p=thread.getPointAtLength(offset).matrixTransform(thread.getScreenCTM());
      const box=mark.getBoundingClientRect();
      return Math.hypot(p.x-box.x-box.width/2,p.y-box.y-box.height/2);
    };
    for(const cut of cuts){
      const path=cut.querySelector('.thread');
      check(gap(path,0,one('#subject svg'))<1,'thread misses subject');
      endsVisible++;
      check(gap(path,path.getTotalLength(),cut.querySelector('button svg'))<1,'thread misses other end');
      endsVisible++;
    }
    return {entry,ties,endsVisible,ends:cuts.map(el=>el.dataset.to)};
  }
  let sampler;
  window.probe={names,state,gauge,answer,lines,
    begin(kind){
      const samples=[];
      function step(){
        try{
          if(kind==='motion') samples.push(gauge());
          else {
            const l=lines();
            if(kind==='answer' && l.entry) l.identity=answer();
            samples.push(l);
          }
        }catch(error){samples.push({error:error.message});}
        sampler=requestAnimationFrame(step);
      }
      window.probe.samples=samples;
      step();
    },
    end(){ cancelAnimationFrame(sampler);return this.samples; },
    plate(){
      const tally={title:0,keys:0,names:0,other:0};
      const words=s=>[...s.matchAll(/[\p{L}]+(?:[-’'][\p{L}]+)*/gu)].length;
      const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
      for(let t=walk.nextNode();t;t=walk.nextNode()){
        const el=t.parentElement;
        if(!visible(el) || el.closest('script,style,title,desc')) continue;
        const k=el.closest('#book')?'title':el.closest('#key')?'keys':el.closest('.name')?'names':'other';
        tally[k]+=words(t.textContent);
      }
      if(visible(one('#query')) && !one('#query').value) tally.other+=words(one('#query').placeholder);
      const key=all('#key li').filter(visible);
      check(key.length>0 && key.every(li=>words(li.innerText)===1),'key labels');
      const marks=all('#labels button svg').filter(visible);
      const shape=el=>el.innerHTML.replace(/\s+/g,'');
      const ink=new Set(key.map(el=>shape(el.querySelector('svg'))));
      check(ink.size===key.length,'indistinct samples');
      const unknown=marks.filter(el=>!ink.has(shape(el))).length;
      return {tally,keys:key.map(li=>li.innerText.trim()),marks:marks.length,unknown};
    }
  };
}

async function run(browser,base,vp){
  const phone=vp.id==='phone', {width:w,height:h}=vp.viewport;
  const ctx=await browser.newContext({...vp,reducedMotion:flat?'reduce':'no-preference'});
  const page=await ctx.newPage();
  const requests=[],errors=[];
  let allowed=review.positions;
  page.on('request',r=>{ if(r.url().includes('/data/')) requests.push({url:r.url(),allowed}); });
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if(m.type()==='error') errors.push(m.text()); });
  await page.addInitScript(pos=>{
    Storage.prototype.getItem=key=>key==='chapterwise:lotm:pos'?String(pos):key==='chapterwise:series'?'lotm':null;
  },review.positions.lotm);
  await page.goto(base+review.url);
  await page.waitForFunction(()=>document.documentElement.dataset.cwReady==='1');
  await page.evaluate(install);
  if(flat) assert(await page.evaluate(()=>!document.createElement('canvas').getContext('webgl2') && matchMedia('(prefers-reduced-motion: reduce)').matches));
  const tick=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const probe=k=>page.evaluate(k=>window.probe[k](),k);
  const begin=kind=>page.evaluate(kind=>window.probe.begin(kind),kind);
  async function end(){
    await tick();
    const data=await probe('end');
    assert(data.length>=2);
    for(const [i,s] of data.entries()) if(s.error) throw Error('frame '+i+' of '+data.length+' '+s.error);
    return data;
  }
  const tap=async(x,y)=>{
    if(!phone) return page.mouse.click(x,y);
    await touch('touchStart',[[x,y]]);
    await page.waitForTimeout(42);
    await touch('touchEnd',[]);
  };
  const press=async sel=>{
    const box=await page.locator(sel).first().boundingBox();
    assert(box && box.width>=44 && box.height>=44,sel+' '+JSON.stringify(box));
    await tap(box.x+box.width/2,box.y+box.height/2);
    await tick();
  };
  const cdp=await ctx.newCDPSession(page);
  const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
  async function drag(x,y,to,n){
    if(phone) await touch('touchStart',[[x,y]]);
    else {await page.mouse.move(x,y);await page.mouse.down();}
    for(let i=1;i<=n;i++){
      const u=x+(to-x)*i/n;
      if(phone) await touch('touchMove',[[u,y]]);
      else await page.mouse.move(u,y);
      if(n>5) await page.waitForTimeout(18);
    }
    if(n>5) await page.waitForTimeout(160);
    if(phone) await touch('touchEnd',[]);
    else await page.mouse.up();
    await tick();
  }
  const rest=await probe('gauge'), plate=await probe('plate'), before=await probe('names');
  assert.equal(rest.focus,279);
  assert.equal(plate.unknown,0);
  assert.equal(plate.marks,before.length);
  const printed=before.filter(p=>p.name);
  const proof=[
    ['Klein Moretti',279], ['Nighthawks',279], ["Azik's copper whistle",279],
    ['Backlund serial murders',279], ['Tingen City',263], ['Dunn Smith',260], ['Nightmare',212],
    ['Sharron',279], ['Baronet Pound',277], ['Mike Joseph',277], ['Loen Kingdom',267],
    ['Tarot Club',264], ['Leonard Mitchell',211], ['Khoy University',136],
  ].slice(0,phone?7:14);
  assert(await page.locator(flat?'#flat':'#air').isVisible());
  const lines=await probe('lines');
  assert.equal(lines.ties,0);
  console.log(vp.id,flat?'reduced, no WebGL':'normal','plate',plate.tally,'marks',plate.marks,'unkeyed',plate.unknown,'rest lines',lines.ties);
  let maxError=0;
  async function restored(p=rest.pose,labels=before){
    const s=await probe('state');
    assert.equal(s.entry,null);
    const d=Math.max(...['x','y','z'].map(k=>Math.abs(s.pose[k]-p[k])));
    assert(d<=0.01,'camera error '+d);
    maxError=Math.max(d,maxError);
    assert.deepEqual(await probe('names'),labels);
  }
  async function home(){
    await press('#now');
    assert.deepEqual((await probe('state')).pose,rest.pose,'one touch home');
    await restored();
  }
  // Hide one instrument for one reading. A missing reading must trip the test.
  assert(await page.evaluate(()=>{
    const slot=document.querySelector('#at'),saved=slot.style.visibility;
    slot.style.visibility='hidden';
    try{window.probe.gauge();return false;}catch(e){return e.message.includes('chapter');}finally{slot.style.visibility=saved;}
  }));

  // Find the tightest triangle. Exercise each directed edge and every mark.
  const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
  const triangles=[];
  for(const a of before)for(const b of before)for(const c of before){
    if(a.id<b.id && b.id<c.id) triangles.push({a,b,c,d:Math.max(dist(a,b),dist(a,c),dist(b,c))});
  }
  const {a,b,c,d}=triangles.sort((x,y)=>x.d-y.d)[0];
  const arcs=new Set();
  let checked=0,previous;

  if(!phone){
    await page.mouse.move(a.x,a.y);
    await page.waitForFunction(id=>window.fogExplore.state().preview===id,a.id);
    await page.mouse.move(2,2);
    await page.waitForFunction(()=>window.fogExplore.state().preview===null);
    await restored();
  }
  await begin('lines');
  for(const p of [a,b,c,a,c,b,a,...before.filter(p=>![a,b,c].includes(p))]){
    if(![a,b,c].includes(p)) await page.keyboard.press('Escape');
    await tap(p.x,p.y);
    await tick();
    const s=await probe('state');
    assert.equal(s.entry??s.preview,p.id,'tap '+checked+' on '+p.id);
    if(previous && [a,b,c].includes(p)) arcs.add(previous.id+"->"+p.id);
    previous=p;
    checked++;
    if(s.entry) await press('#close');
  }
  const seq=await end();
  assert(seq.every(f=>f.entry || !f.ties));
  if((await probe('state')).preview) {await press('#preview');await press('#close');}
  await restored();
  assert.equal(arcs.size,6);
  console.log('mark taps',checked,'on',before.length,'marks,',arcs.size,'directed edges of tightest triangle, diameter',d.toFixed(2));

  
  const result='#results button';
  async function search(q){
    await press('#query');
    assert(await page.evaluate(()=>document.activeElement.id==='query'));
    await page.keyboard.type(q);
    await tick();
    assert.equal((await probe('lines')).ties,0);
  }
  for(const [i,q] of ['Dun','gray','Klein'].entries()){
    await search(q);
    assert(await page.locator(result).first().isVisible());
    if(i===1) await press('#dismiss');
    else {await press(result);await press('#close');}
    await restored();
  }
  // A real keyboard is absent in headless Chromium. Retain its screen space
  // through the first answer frame, then give the space back in four steps.
  await page.evaluate(()=>{
    window.lookupInputs=[];
    document.addEventListener('pointerdown',e=>{if(e.isTrusted) window.lookupInputs.push('touch');},true);
    document.querySelector('#query').addEventListener('input',e=>{
      if(e.isTrusted && window.lookupInputs.at(-1)!=='typing') window.lookupInputs.push('typing');
    });
  });
  await search('gray');
  const id='gray-eyed-inspector';
  assert.equal(await page.locator(result).count(),4);
  assert.equal(await page.locator(result).first().getAttribute('data-to'),id);
  const row=await page.locator(result).first().innerText();
  assert(/Gray-eyed inspector[\s\S]*Dunn Smith[\s\S]*260/i.test(row),row);
  if(phone){
    await page.setViewportSize({width:w,height:490});
    await tick();
    await probe('gauge');
  }
  await begin('answer');
  await press(result);
  const inputs=await page.evaluate(()=>window.lookupInputs);
  assert.deepEqual(inputs,['touch','typing','touch']);
  const touches=inputs.length;
  const chosen=await probe('state');
  assert.equal(chosen.entry,id);
  assert(await page.evaluate(()=>document.activeElement.id!=='query'));
  if(phone) for(const height of [540,620,720,h]){
    await page.setViewportSize({width:w,height});
    await tick();
    await probe('gauge');
  }
  const answers=(await end()).filter(f=>f.entry);
  assert(answers.length>0 && touches<=3);
  for(const frame of answers){
    const [name,kind,last,clue,alias]=frame.identity;
    assert.equal(name,'Dunn Smith');
    assert.match(kind,/Character/i);
    assert.match(last,/Last\s*260/i);
    assert.match(clue,/High-ranking inspector/i);
    assert.match(alias,/Gray-eyed inspector/i);
  }
  assert.deepEqual(chosen.pose,rest.pose);
  const pairs=await probe('lines');
  assert.deepEqual(pairs.ends,['klein-moretti','nighthawks']);
  const detail=await page.locator('#detail').innerText();
  assert.match(detail,/questioned/i);
  assert.match(detail,/captain of the Tingen Nighthawks/i);
  assert.match(detail,/\b12\b/);
  assert.match(detail,/\b205\b/);
  assert.equal([...detail.matchAll(/\b279\b/g)].length,2);
  const neighbours=async()=>{
    const text=await page.locator('#ties').innerText();
    assert.match(text,/\d+/);
    return Number(text.match(/\d+/)[0]);
  };
  assert.equal(await neighbours(),108);
  assert.deepEqual(await page.locator('#detail .span').evaluateAll(rows=>rows.map(row=>[
    row.querySelector('.reason em').innerText.trim(),row.querySelector('button b').innerText.trim(),row.querySelector('button em').innerText.trim()
  ])),[['12','Klein Moretti','279'],['205','Nighthawks','279']]);
  assert(await page.evaluate(()=>{
    const mark=document.querySelector('#detail .span button svg'),saved=mark.style.visibility;
    mark.style.visibility='hidden';
    try{window.probe.lines();return false;}catch(e){return e.message.includes('endpoint');}finally{mark.style.visibility=saved;}
  }));
  await press('#ties');
  const list=page.locator('#read .tie');
  assert.equal(await list.count(),await neighbours());
  assert.deepEqual(await list.locator('.source i').allInnerTexts(),['Linked in 12','Linked in 205']);
  await press('#facts');
  await begin('lines');
  await press('#detail .span[data-to="nighthawks"] button');
  assert.equal((await probe('state')).entry,'nighthawks');
  await press('#back');
  assert.deepEqual(await probe('lines'),pairs);
  await press('#close');
  const cross=await end();
  await restored();
  // A return to a deliberately changed depth must keep that choice.
  await search('gray');await press(result);
  const track=await page.locator('#track').boundingBox();
  assert(track.width>44);
  await tap(track.x+track.width*.33,track.y+track.height/2);
  await tick();
  const moved=await probe('gauge'), newNames=await probe('names');
  assert(moved.focus<rest.focus && newNames.length>0);
  await press('#close');
  await restored(moved.pose,newNames);
  await search('gray');
  await press(result);
  await press('#close');
  await restored(moved.pose,newNames);
  await home();
  const allFrames=[...seq,...answers,...cross];
  const counts=allFrames.map(f=>f.ties);
  console.log('max pose error',maxError,'touches',touches,'answer frames',answers.length,'lookup lines',pairs.ties,
    'visible named ends',pairs.endsVisible,'max lines',Math.max(...counts),'in',counts.length,'frames');

  await begin('motion');
  await drag(0.79*w,0.49*h,0.18*w,4);
  await page.waitForTimeout(620);
  const fling=await end();
  assert(fling.some(s=>Math.abs(s.pose.x-rest.pose.x)>.01),'fling did not move');
  assert(fling.every(s=>s.focus===rest.focus));
  await home();
  await begin('motion');
  for(let i=0;i<5;i++) await drag(w*0.9,h*0.56,w*0.1,10);
  const pan=await end();
  assert(pan.some(s=>s.pose.x!==rest.pose.x) && pan.every(s=>s.focus===rest.focus));
  const edge=pan.at(-1);
  assert(edge.bounds.x>0 && Math.abs(edge.pose.x-edge.bounds.x)<1e-6,'five drags missed edge '+JSON.stringify(edge));
  await home();

  await begin('motion');
  if(phone){
    await touch('touchStart',[[w/2-48,h/2],[w/2+48,h/2]]);
    for(let j=1;j<=5;j++) await touch('touchMove',[[w/2-48-13*j,h/2],[w/2+48+13*j,h/2]]);
    await touch('touchEnd',[]);
  } else {
    await page.mouse.move(w/2,h/2);
    await page.mouse.wheel(0,160);
  }
  await page.waitForTimeout(250);
  const step=await end();
  assert(step.at(-1).focus<rest.focus,'wheel or pinch did not move');
  await home();
  const r=await page.locator('#ruler').boundingBox();
  assert(r.width>=44 && r.height>=44);
  await begin('motion');
  await drag(r.x+1,r.y+r.height/2,r.x+r.width-1,45);
  const dive=await end();
  const chapters=new Set(dive.map(s=>s.focus));
  const oldest=(await probe('names')).filter(p=>p.name).map(p=>p.date).sort((a,b)=>a-b);
  assert(chapters.size>10);
  assert.equal(dive.at(-1).pose.z,dive.at(-1).bounds.z);
  assert.deepEqual(oldest.slice(0,5),[8,8,8,10,19]);
  await home();
  console.log('checked frames', {fling:fling.length,pan:pan.length,[phone?'pinch':'wheel']:step.length,dive:dive.length},
    'chapters sampled in dive',chapters.size,'edge',edge.pose.x,'oldest',oldest);

  await search('gray');
  await press(result);
  for(const n of [12,10]){
    await press('#chapter');
    await page.locator('#num').fill(String(n));
    allowed={lotm:n};
    await page.keyboard.press('Enter');
    await page.waitForFunction(n=>document.querySelector('#chapter').innerText.match(/\d+/)?.[0]===String(n) &&
      document.querySelector('article').checkVisibility({visibilityProperty:true}),n,{timeout:8000});
    const s=await probe('state');
    assert.equal(s.entry,id);
    await probe('lines');
    const keys=await page.locator('#key li').allInnerTexts();
    assert(!keys.includes('Event'));
    const available=keys.filter(k=>!/^Recurring$/i.test(k.trim()));
    const card=await page.locator('article').innerText();
    assert.match(card,/Gray-eyed inspector/i);
    const total=await neighbours();
    if(n===12){
      assert.equal(available.length,5);
      assert.equal(total,2);
      assert.match(card,/Last\s*12/i);
      assert.match(card,/The inspector who questioned Klein/i);
    } else {
      assert.doesNotMatch(card,/Dunn Smith/i);
      await press('#close');
      await search('Dunn');
      assert.equal(await page.locator(result+'[data-to="'+id+'"]').count(),0);
      await press('#dismiss');
      await search('Gray-eyed inspector');
      assert.equal(await page.locator(result).first().getAttribute('data-to'),id);
      assert.doesNotMatch(await page.locator('#results').innerText(),/Dunn Smith/i);
    }
    console.log('rewind',n,'kinds',available.length,'neighbours',total,'lines',s.ties);
  }
  const leaks=requests.flatMap(r=>leaksIn([r.url],r.allowed));
  assert(requests.length>0);
  assert.deepEqual(leaks,[]);
  assert.deepEqual(errors,[]);
  console.log('leaks',leaks.length,'in',requests.length,'data requests');
  assert.equal(printed.length,phone?7:14);
  assert.deepEqual(plate.tally,{title:4,keys:7,names:phone?14:27,other:7});
  assert.deepEqual(printed.map(p=>[p.name.replaceAll("’","'"),p.date]).sort(),proof.sort());
  await ctx.close();
}
const server=await createServer({server:{port:5440,strictPort:false,hmr:false},logLevel:'error'});
await server.listen();
const browser=await chromium.launch({args:[flat?'--disable-webgl':'--enable-unsafe-swiftshader']});
try {
  for(const vp of viewports) await run(browser,server.resolvedUrls.local[0].replace(/\/$/,''),vp);
} finally {
  await browser.close();
  await server.close();
}
