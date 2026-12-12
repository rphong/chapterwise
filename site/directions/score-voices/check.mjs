// Local interaction and frame-interval checks. Start from the first-visit UI.
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { VIEWPORTS } from '../../../tools/capture.mjs'
import assert from 'node:assert/strict'
import { line } from './engrave.js'
import { midi } from './music.js'

// Use real output coordinates, including the space between ledger and stave.
for (const [degree,pitch,spaces] of [[28,60,3],[30,64,2],[32,67,1],[34,71,0],[22,50,0],[24,53,-1]]) {
  const note={d:degree,k:0,full:true,roll:0}
  const part={notes:[note],bar:{n:1},v:{notes:[note]}}
  note.part=part
  const m=line(part,300,100,{big:true})
  const {x,y}=m.coords[0]
  assert.equal(midi(degree),pitch)
  assert.ok(Math.abs((y-m.mid(x))/m.scale-spaces)<1e-6)
}

const server=await createServer({root:'site',configFile:false,logLevel:'error',
  optimizeDeps:{noDiscovery:true},server:{port:5261,strictPort:false,hmr:false}})
await server.listen()
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const url=server.resolvedUrls.local[0]+'directions/score-voices/index.html'
const errors=[]
try {
  for(const vp of VIEWPORTS) {
    const p=await browser.newPage(vp)
    p.setDefaultTimeout(10000)
    p.on('pageerror',e=>errors.push(e.message))
    const press=s=>vp.isMobile?p.tap(s):p.click(s)
    const marks=[]
    const inspect=async()=>marks.push(await p.evaluate(metrics))
    const wait=s=>p.waitForSelector(s,{state:'visible'})
    const ready=()=>wait('[data-cw-ready="1"]')
    async function set(n){
      await p.fill('#number',String(n))
      await press('form button.solid')
      await wait('.feature')
      assert.match(await p.innerText('.set'),new RegExp(' '+n+'\\b'))
    }
    await p.goto(url)
    await ready()
    await inspect()
    await set(279)
    await p.waitForTimeout(1100)
    await inspect()
    const expected=await p.innerText('.head h2')
    const printed=await p.innerText('.reading p')
    await p.evaluate(()=>{
      window.samples=[]
      window.endMeasure=false
      let prev
      function tick(time) {
        if(document.querySelector('.playing')) {
          if(prev!=null) window.samples.push(time-prev)
          prev=time
        } else if(prev!=null) {window.endMeasure=true;return}
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await press('.ears')
    await wait('.alone')
    await wait('.together')
    assert.equal(await p.innerText('.notice'),'','unexpected silent fallback')
    assert.equal(await p.innerText('.reading p'),printed)
    await p.waitForFunction(()=>window.endMeasure)
    const values=await p.evaluate(()=>window.samples)
    assert.ok(values.length>0 && values.every(x=>Number.isFinite(x)&&x>0))
    values.sort((a,b)=>a-b)
    const percentile=q=>values[Math.ceil(q*values.length)-1]
    console.log(vp.id,{intervals:values.length,median:percentile(.5),p95:percentile(.95),worst:values.at(-1)})
    await press('[data-act="find"]:visible')
    await inspect()
    const hits=await p.locator('#hits a').count()
    assert.ok(hits>0)
    // Find > first result > Story. Count only actual taps or clicks.
    await press('#hits a')
    await wait('#latest article')
    assert.equal(await p.innerText('.reader h1'),expected)
    await inspect()
    await press('button.story')
    await wait('#story article')
    await inspect()
    await press('#story summary')
    await press('#story details [data-fact]')
    await wait('.feature')
    await inspect()
    await press('[data-act="find"]:visible')
    await p.fill('.results input',expected)
    assert.ok(await p.locator('#hits a').count()>0)
    await press('[data-act="close"]')
    if(vp.isMobile)console.log(await p.evaluate(sweep))
    await press('.set')
    await set(12)
    assert.equal(await p.locator('#hits').count(),0)
    await press('.set')
    await set(1)
    await inspect()
    await p.emulateMedia({reducedMotion:'reduce'})
    await press('.set')
    await set(100)
    await wait('.archive p')
    assert.equal(await p.evaluate(()=>document.getAnimations().length),0)
    await p.goto(url+'?series=mini')
    await ready()
    await set(2)
    await inspect()
    await press('.marks button:enabled')
    await press('.story')
    await wait('#story')
    await inspect()
    await press('[data-act="return"]')
    await wait('.feature')
    await p.keyboard.press('Tab')
    await p.focus('.feature')
    await p.keyboard.press('End')
    const endpoint=await p.getAttribute('.feature','aria-valuemax')
    assert.match(endpoint,/^[1-9]\d*$/)
    assert.equal(await p.getAttribute('.feature','aria-valuenow'),endpoint)
    console.log(vp.id,{hits,states:marks.length,minFont:Math.min(...marks.map(m=>m.size)),
      minTarget:Math.min(...marks.map(m=>m.min)),contrast:Math.min(...marks.map(m=>m.ratio))})
    await p.close()
  }
  assert.deepEqual(errors,[])
} finally {await browser.close();await server.close()}

function sweep(){
  function menu(selector,entries){
    document.querySelector(selector).click()
    const list=[...document.querySelectorAll(entries)].map(a=>a.hash)
    document.querySelector('dialog [data-act=close]').click()
    if(!list.length)throw Error('empty menu')
    return list
  }
  const names=menu('.tools .lookup','#hits a')
  const chapters=menu('.barNav .btn','.results a')
  let below=0,most=0,earliest=Infinity,cited=0,opened=0,other=0
  for(const hash of [...names,...chapters]){
    history.replaceState(null,'',hash)
    dispatchEvent(new HashChangeEvent('hashchange'))
    const selectors=hash.startsWith('#/e/')?['.reader h1','#latest article p','#story article p']:['.head h2','.reading p']
    for(const q of selectors){
      if(!document.querySelector(q)?.innerText.trim())throw Error('empty '+q)
    }
    if(document.documentElement.scrollWidth>innerWidth)throw Error('overflow '+hash)
    if(hash.startsWith('#/ch/')){
      const bottom=document.querySelector('.reading p').getBoundingClientRect().bottom
      const clearance=document.querySelector('.tools').getBoundingClientRect().top-bottom
      if(!Number.isFinite(clearance))throw Error('missing geometry')
      if(clearance<0)below++
      earliest=Math.min(earliest,clearance)
    }
    most=Math.max(most,document.querySelectorAll('#book *').length)
    for(const d of document.querySelectorAll('#story details')){
      const n=Number.parseInt(d.querySelector('summary').textContent,10)
      if(!Number.isInteger(n)||n<1)throw Error('missing evidence count')
      d.open=true
      d.dispatchEvent(new Event('toggle'))
      const rows=d.querySelectorAll('article')
      if(n!==rows.length)throw Error('missing citation')
      for(const a of rows){
        if(!a.querySelector('button[data-fact]').dataset.fact||!a.querySelector('p').textContent.trim())
          throw Error('empty evidence')
        if(a.querySelector('.sourceName'))other++
      }
      opened+=rows.length
      cited+=n
    }
  }
  if(!opened||!other)throw Error('missing control for citations on another line')
  return {entries:names.length,chapters:chapters.length,below,minimumClearance:earliest,most,cited,opened,other}
}

function metrics() {
  const root=document.querySelector('dialog[open]')??document.querySelector('#book')
  function light(col){
    const vals=col.match(/[\d.]+/g).map(Number)
    if(vals.length!==3)throw Error('check colour '+col)
    const [r,g,b]=vals.map(x=>x/255).map(z=>z<=.04045?z/12.92:((z+.055)/1.055)**2.4)
    return .2126*r+.7152*g+.0722*b
  }
  function contrast(a,b){
    const x=light(a),y=light(b)
    return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)
  }
  if(contrast('rgb(0,0,0)','rgb(255,255,255)')!==21) throw Error('bad control')
  const sizes=[],ratios=[],controls=[]
  for(const el of root.querySelectorAll('*:not(svg,svg *)')) {
    const r=el.getBoundingClientRect()
    if(!r.height||!r.width||r.top>=innerHeight||r.bottom<=0||el.closest(':disabled,[aria-hidden=true]'))continue
    if(el.matches('button, input, [role=slider], a, summary')) {
      if(Math.min(r.height,r.width)<44)throw Error('small '+[el.tagName,el.className,r.height,r.width].join(' '))
      controls.push(Math.min(r.height,r.width))
    }
    if(!Array.from(el.childNodes).some(n=>n.nodeType===3&&n.textContent.trim()))continue
    const css=getComputedStyle(el)
    const font=parseFloat(css.fontSize)
    sizes.push(font)
    let current=el
    while(current&&getComputedStyle(current).backgroundColor==='rgba(0, 0, 0, 0)') current=current.parentElement
    if(!current) throw Error('missing paper')
    const ratio=contrast(css.color,getComputedStyle(current).backgroundColor)
    ratios.push(ratio)
    if(font<16||ratio<4.5)throw Error([el.tagName,el.className,font,ratio].join(' '))
  }
  const result={size:Math.min(...sizes),ratio:Math.min(...ratios),min:Math.min(...controls)}
  if(document.documentElement.scrollWidth>innerWidth||result.min<44||!Object.values(result).every(Number.isFinite))
    throw Error(location.hash+JSON.stringify(result)+' width '+document.documentElement.scrollWidth)
  return result
}
