// From the project root run node site/directions/score-voices/proof.mjs
// Offline Chromium audit. No application state is seeded or saved.
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'

const server=await createServer({configFile:false,root:'site',logLevel:'error',
  optimizeDeps:{noDiscovery:true},server:{port:5232,strictPort:false,hmr:false}})
await server.listen()
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage()
  page.on('pageerror',error=>console.error(error))
  await page.route('**/instrument.html',route=>route.fulfill({contentType:'text/html',body:`
    <script type="module">
    import {Wiki} from '../../core/wiki.js'
    import {compose,midi,hz,colours} from './music.js'
    import * as sound from './sound.js'
    window.lab={Wiki,compose,midi,hz,colours,sound}
    </script>`}))
  await page.goto(server.resolvedUrls.local[0]+'directions/score-voices/instrument.html')
  await page.waitForFunction(()=>window.lab)
  const result=await page.evaluate(audit)
  writeFileSync(new URL('audio-results.json',import.meta.url),JSON.stringify(result,null,2)+'\n')
  const {bars,misses,...summary}=result
  console.log(summary,bars.at(-1))
} finally { await browser.close(); await server.close() }

async function audit() {
  const {Wiki,compose,midi,hz,colours,sound}=window.lab
  const {rate,render,ensemble,schedule,duration,onset,peaks}=sound
  function require(ok,why) { if (!ok) throw new Error(why) }
  const wiki=new Wiki('../../data')
  await wiki.open('lotm')
  const view=await wiki.at(279)
  const music=compose(view)
  const before=compose(await wiki.at(view.pos-1))
  const fingerprint=b=>b.chords.flat().map(n=>[n.k,n.v.seat,n.d,n.dynamic,n.v.instrument,n.roll])
  require(before.bars.length>0,'no prefix')
  before.bars.forEach((bar,i)=>require(JSON.stringify(fingerprint(bar))===JSON.stringify(fingerprint(music.bars[i])),'prefix changed'))
  // A limited passband as a stress test, not a model of a specific loudspeaker.
  function band(x) {
    let data=x.slice()
    for(const fc of [320,320,4200,4200]) {
      const w=2*Math.PI*fc/rate, c=Math.cos(w), a=Math.sin(w)/Math.SQRT2
      const s=fc<1000 ? -1 : 1, b=(1-s*c)/2
      let p=0,q=0,u=0,v=0
      for(let i=0;i<x.length;i++) {
        const z=data[i]
        const y=(b*(z+2*s*p+q)+2*c*u-(1-a)*v)/(1+a)
        q=p;p=z;v=u;u=y;data[i]=y
      }
    }
    return data
  }
  const N=4096
  const win=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N))
  const re=new Float64Array(N),im=new Float64Array(N)
  const twiddle=Array.from({length:N/2},(_,k)=>[Math.cos(2*Math.PI*k/N),-Math.sin(2*Math.PI*k/N)])
  function spectrum(x,i0) {
    require(i0+N<=x.length,'short analysis window')
    im.fill(0)
    for(let i=0,j=0;i<N;i++) {
      re[j]=x[i0+i]*win[i]
      let bit=N>>1
      while(j & bit) {j^=bit;bit>>=1}
      j^=bit
    }
    for(let size=2;size<=N;size*=2) {
      for(let i=0;i<N;i+=size) for(let j=0;j<size/2;j++) {
        const l=i+j,r=l+size/2,[c,s]=twiddle[j*N/size]
        const a=c*re[r]-s*im[r],b=c*im[r]+s*re[r]
        re[r]=re[l]-a;im[r]=im[l]-b;re[l]+=a;im[l]+=b
      }
    }
    const bins=new Float64Array(720)
    let top=0
    for(let k=54;k<bins.length;k++) {
      bins[k]=Math.hypot(re[k],im[k])
      if(bins[k]>bins[top]) top=k
    }
    require(Number.isFinite(bins[top]),'nonfinite spectrum')
    return {bins,top}
  }
  // Pick the strongest surviving solo peak without consulting the written pitch.
  // The other signal must have a local maximum within one bin, at least 2/5 of
  // solo amplitude and 1/7 of the strongest maximum in that window.
  function recovered(s,x) {
    const power=s.bins[s.top]
    require(power>.001,'silent solo')
    for(let k=s.top-1;k<=s.top+1;k++) {
      const y=x.bins[k]
      if(y>=.4*power && y*7>=x.bins[x.top] && y>=x.bins[k-1] && (k===x.bins.length-1||y>=x.bins[k+1])) return 1
    }
    return 0
  }
  // Independent check on the waveform. Least-squares coefficient of the aligned
  // filtered solo in the test window. The same gate is applied to muted controls.
  function match(s,x,a) {
    let xx=0,xy=0,yy=0
    for(let i=a;i<a+N;i++) {
      xx+=s[i]*s[i]; xy+=s[i]*x[i]; yy+=x[i]*x[i]
    }
    require(xx>0 && Number.isFinite(xy) && Number.isFinite(yy),'missing signal')
    return xy/xx>=.5 && xy/xx<=1.5 && xy>.12*Math.sqrt(xx*yy) ? 1 : 0
  }
  function compare(a,b) {
    require(a.length===b.length && a.length>0,'unequal lengths')
    let changed=0,max=0
    for(let i=0;i<a.length;i++) {
      const d=Math.abs(a[i]-b[i])
      if(d!==0) {changed++;max=Math.max(max,d)}
    }
    require(Number.isFinite(max),'invalid PCM')
    return {changed,max}
  }
  const played=new Set(),hits=new Set(),perfect=new Set(),cueOnly=new Set(),cueHit=new Set()
  function meteredPeak(x,a,z) {
    require(a>=0 && z<=x.length && z>a,'invalid metering window')
    let peak=0
    for(let i=a;i<z;i++)peak=Math.max(peak,Math.abs(x[i]))
    require(Number.isFinite(peak) && peak>0,'unmeasurable attack')
    return peak
  }
  const stats=()=>({attacks:0,found:0,absent:0,matched:0,falseMatch:0,joint:0,falseJoint:0})
  const bars=[],misses=[]
  // Estimate timbre separability using only rendered attacks. Use the performed
  // pitch to locate harmonics but omit pitch and register from the features.
  const library=[]
  function describe(x,a,spec,n){
    const energy=(lo,hi)=>{
      let sum=0
      for(let k=lo;k<hi;k++)sum+=x[a+k]**2
      return Math.sqrt(sum/(hi-lo))
    }
    const amps=[]
    for(let i=1;i<=5;i++){
      const k=Math.round(N*i*hz(n.d)/rate)
      if(k>=spec.bins.length-1)break
      amps.push(Math.max(spec.bins[k-1],spec.bins[k],spec.bins[k+1]))
    }
    const shape=[energy(0,240),energy(240,840),energy(840,1920),energy(1920,3600)]
    const normalized=y=>y.map(value=>value/Math.hypot(...y))
    const vector=[...normalized(shape),...normalized(amps)]
    require(vector.every(Number.isFinite),'bad timbre features')
    library.push({owner:n.v.seat,label:n.v.instrument,full:n.full,vector})
  }
  function classify(){
    const table=colours.map(label=>({label,heard:0,correct:0}))
    for(const q of library){
      // Nearest attack in another player's isolated recording of the same articulation.
      let best=Infinity,label
      for(const t of library){
        if(q.owner===t.owner||q.full!==t.full||t.vector.length!==q.vector.length)continue
        let d=0
        for(let i=0;i<q.vector.length;i++)d+=(q.vector[i]-t.vector[i])**2
        if(d<best){best=d;label=t.label}
      }
      require(label!=null,'missing timbre control')
      table[q.label].heard++
      if(q.label===label)table[q.label].correct++
    }
    require(table.every(t=>t.heard>0),'empty timbre class')
    return {tested:library.length,correct:table.reduce((a,t)=>a+t.correct,0),table}
  }
  let positive=0,negative=0,meterControl=0
  const renderTimes=[]
  for(const bar of music.bars) {
    const count=Math.round(duration(bar)*rate)
    const off=length=>new OfflineAudioContext(1,length,rate)
    const record=async ctx=>(await ctx.startRendering()).getChannelData(0)
    const base=off(count)
    const start=performance.now()
    const tracks=render(base,bar)
    renderTimes.push(performance.now()-start)
    ensemble(base,tracks,0)
    const mix=await record(base)
    const heard=band(mix)
    const row={ch:bar.ch,lifts:0,full:stats(),cue:stats(),perfect:0,changed:0,compared:0,
      peak:0,maxNull:0,maxPeakError:0,maxGain:0,over:0,smallestSpacing:null,bytes:0}
    for(const x of mix) row.peak=Math.max(row.peak,Math.abs(x))
    require(row.peak>0 && row.peak<1,'clipped or missing ensemble')
    for(const chord of bar.chords) for(const a of chord) for(const b of chord) if(a!==b) {
      const diff=Math.abs(midi(a.d)-midi(b.d))
      row.smallestSpacing=row.smallestSpacing==null ? diff : Math.min(diff,row.smallestSpacing)
    }
    for(const track of tracks) {
      const {part}=track, v=part.v
      row.bytes+=track.audio.length*4
      const duo=off(count*2),mute=off(count)
      schedule(duo,tracks,part,0)
      ensemble(mute,tracks.filter(t=>t!==track),0)
      const [both,without]=await Promise.all([record(duo),record(mute)])
      const solo=both.subarray(0,count),all=both.subarray(count)
      const diff=compare(all,mix)
      row.compared+=all.length; row.changed+=diff.changed
      row.lifts++
      const contribution=new Float32Array(count)
      for(let i=0;i<count;i++) contribution[i]=all[i]-without[i]
      row.maxNull=Math.max(row.maxNull,compare(solo,contribution).max)
      const s=band(solo), w=band(without)
      let found=0
      for(let j=0;j<part.notes.length;j++) {
        const n=part.notes[j]
        const a=Math.round(onset(n)*rate)
        const z=j+1<part.notes.length ? Math.round(onset(part.notes[j+1])*rate) : count
        const written=peaks[n.dynamic]
        const peak=meteredPeak(contribution,a,z),own=meteredPeak(solo,a,z)
        require(typeof written==='number' && written>0 && own>0 && peak>0,'missing dynamic or attack')
        row.maxPeakError=Math.max(row.maxPeakError,Math.abs(peak-written),Math.abs(own-written))
        row.maxGain=Math.max(row.maxGain,peak/written)
        if(peak>written) row.over++
        const spec=spectrum(s,a), m=spectrum(heard,a), missing=spectrum(w,a)
        describe(s,a,spec,n)
        const got=recovered(spec,m)
        const type=n.full?row.full:row.cue
        type.attacks++;type.found+=got;type.absent+=recovered(spec,missing)
        const ok=match(s,heard,a), no=match(s,w,a)
        type.matched+=ok;type.falseMatch+=no
        type.joint+=ok*got;type.falseJoint+=no*recovered(spec,missing)
        if(!ok||!got) misses.push([bar.ch,n.k,part.v.e.facts.length===0,ok,got,spec.top,n.d,n.v.instrument,bar.chords[n.k].map(m=>[m.d,m.v.instrument])])
        found+=ok*got
        if(!positive) {
          positive=recovered(spec,spec)*match(s,s,a)
          negative=compare(all,without).changed
          const doubled=off(count)
          ensemble(doubled,[...tracks,track],0)
          const test=await record(doubled)
          for(let i=0;i<test.length;i++)test[i]-=without[i]
          meterControl=meteredPeak(test,a,z)/written
          require(positive && negative && meterControl>1.99,'control failed')
        }
      }
      played.add(v.id)
      if(found) hits.add(v.id)
      if(!v.e.facts.length) {cueOnly.add(v.id);if(found)cueHit.add(v.id)}
      if(found===part.notes.length) {row.perfect++;perfect.add(v.id)}
    }
    require(row.lifts===bar.parts.length && row.lifts>0 && row.changed===0,'mix changed '+JSON.stringify(row))
    require(row.over===0 && row.maxNull<=3e-7 && row.maxPeakError<=3e-7,'dynamics at '+bar.ch)
    bars.push(row)
  }
  const sum=f=>bars.reduce((s,b)=>s+f(b),0)
  const max=key=>Math.max(...bars.map(b=>b[key]))
  const combined=k=>Object.fromEntries(Object.keys(stats()).map(x=>[x,sum(b=>b[k][x])]))
  const spacing=bars.map(b=>b.smallestSpacing).filter(x=>x!=null)
  require(spacing.length>0 && played.size===view.entities.size && sum(b=>b.full.attacks)===view.facts.size,'coverage')
  require(sum(b=>b.cue.attacks)===[...view.entities.values()].reduce((n,e)=>n+e.mentions.length,0),'missing cue')
  renderTimes.sort((a,b)=>a-b)
  return {misses,timbre:classify(),through:view.pos,rate,checkedPrefix:before.bars.length,barCount:bars.length,
    positive,removedChangedSamples:negative,meterControl,voices:played.size,atLeastOne:hits.size,
    atLeastOneComplete:perfect.size,cueOnly:cueOnly.size,cueHit:cueHit.size,full:combined('full'),cue:combined('cue'),
    lifts:sum(b=>b.lifts),perfect:sum(b=>b.perfect),changed:sum(b=>b.changed),compared:sum(b=>b.compared),
    over:sum(b=>b.over),maxPeakError:max('maxPeakError'),maxGain:max('maxGain'),maxNull:max('maxNull'),
    minSemitones:Math.min(...spacing),peak:max('peak'),maxBytes:max('bytes'),
    synthesisMs:{median:renderTimes[Math.floor(renderTimes.length/2)],max:renderTimes.at(-1)},bars}
}
