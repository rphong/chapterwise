import { hz } from './music.js'

// Render at one source rate on every device. Dynamics specify per-note peak amplitude.
// Even nine voices at the loudest marking would fit. Notes on one stave never overlap.
export const rate = 24000
export const pulse = .30
export const pickup = .09
export const peaks = Object.freeze({p:.064,mp:.092,mf:.11})
export const duration = bar => pickup + bar.n*pulse + .24
export const onset = n => pickup+n.k*pulse+n.roll

// attack (ms), damping, vibrato (fractional), air, spectrum and optional mode ratios.
// Modal strings, odd reed, inharmonic metal, bowed, flute, stopped string, horn, wood.
const stops = [
  [4,3.7,.001,.12,[1,.81,.28,.07,.16,.1,.02,.07]],
  [23,1.4,.004,.20,[1,.07,.75,.06,.40,.04,.16]],
  [2,3.2,0,.04,[1,.47,.36,.17,.09],[1,2.003,3.02,5.41,8.95]],
  [37,1,.006,.33,[.77,.83,.56,.38,.22,.32,.16,.12]],
  [31,1.1,.005,.51,[1,.34,.10,.035]],
  [3,3.7,.001,.23,[1,.32,.85,.22,.05,.11,.09,.06,.08]],
  [42,1.6,.002,.09,[.65,1,.65,.26,.16,.08,.04]],
  [3,5,0,.12,[1,.53,.45,.1],[1,2,4.02,9.3]]
]
const tau = 2*Math.PI
const samples = sec => Math.round(sec*rate)
function tone(note,seconds) {
  const f=hz(note.d)
  const [rise,loss,vibrato,air,shape,ratios]=stops[note.v.instrument]
  const cue=!note.full
  const data=new Float32Array(samples(seconds))
  const attack=rise*.001*(cue?.6:1)
  const release=Math.min(.095,seconds*.29)
  const modes=[]
  for(let h=0;h<shape.length;h++) {
    const r=ratios?.[h] ?? h+1
    if(f*r>Math.min(.43*rate,7600)) break
    modes.push({a:shape[h]*(h===1 && f<280 ? 1.55 : 1),phase:.37*h,
      w:tau*f*r/rate, decay:Math.exp(-(loss*(1+h*.26)+(cue?1.1:0))/rate)})
  }
  // Two short body reflections, a tonguing transient and a slight drift into pitch.
  let seed=(1+note.v.seat)*131+note.k, low=0, top=0, peak=0
  const d1=Math.round(rate/(185+note.v.instrument*16)),d2=Math.round(rate/389)
  for(let i=0;i<data.length;i++) {
    const t=i/rate
    const env=Math.min(1,t/attack)*Math.min(1,(data.length-1-i)/(release*rate))
    const bend = 1 + vibrato*Math.sin(tau*5.3*t)*Math.min(1,t*6) - .009*Math.exp(-95*t)
    let x=0
    for(const m of modes) {
      m.phase+=m.w*bend
      x+=m.a*Math.sin(m.phase)
      m.a*=m.decay
    }
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    low+=.43*(seed/2147483648-1-low)
    top+=.09*(low-top)
    x+=(low-top)*(air+(cue?.72:.14))*(1.6*Math.exp(-55*t)+.09)
    if(i>=d1) x+=.21*data[i-d1]
    if(i>=d2) x-=.11*data[i-d2]
    data[i]=x*env
    peak=Math.max(peak,Math.abs(data[i]))
  }
  // Keep even the final float rounding below the engraved ceiling.
  const amp=peaks[note.dynamic]*(1-1e-6)/peak
  for(let i=0;i<data.length;i++) data[i]*=amp
  return data
}

// Compact buffers for the occupied stretch of each line. Rendering never takes a soloist.
export function render(ctx,bar) {
  return bar.parts.map(part => {
    const begin=samples(onset(part.notes[0]))
    const last=part.notes.at(-1)
    const end=samples(onset(last)+.49)
    const audio=ctx.createBuffer(1,end-begin,rate)
    const track=audio.getChannelData(0)
    part.notes.forEach((n,i)=>{
      const next=part.notes[i+1]
      const room=next ? onset(next)-onset(n)-.012 : .49
      const len=Math.min(room,n.full?.375:.235)
      track.set(tone(n,len),samples(onset(n))-begin)
    })
    return {part,audio,offset:begin/rate}
  })
}

// The two performances use the very same source buffers. The second has no solo input.
function place(ctx,track,at) {
  const src=ctx.createBufferSource()
  src.buffer=track.audio
  src.connect(ctx.destination)
  src.start(at+track.offset)
  return src
}
function mixInto(tracks,data) {
  // Make summation order explicit. Separate sources connected to destination
  // could be summed in a different order as the browser retires the first solo.
  if (!tracks.length) return []
  const length=samples(duration(tracks[0].part.bar))
  const sum=new Float64Array(length)
  for (const {audio,offset} of tracks) {
    const from=samples(offset),x=audio.getChannelData(0)
    for(let j=0;j<x.length;j++) sum[j+from]+=x[j]
  }
  data.set(sum)
}
export function ensemble(ctx,tracks,at) {
  if (!tracks.length) return []
  const audio=ctx.createBuffer(1,samples(duration(tracks[0].part.bar)),rate)
  mixInto(tracks,audio.getChannelData(0))
  return [place(ctx,{audio,offset:0},at)]
}
export function schedule(ctx,tracks,picked,start) {
  const solo=tracks.find(t=>t.part===picked)
  // A single start time also avoids fractional frame interpolation at the join.
  const length=samples(duration(picked.bar))
  const audio=ctx.createBuffer(1,2*length,rate)
  const data=audio.getChannelData(0)
  data.set(solo.audio.getChannelData(0),samples(solo.offset))
  mixInto(tracks,data.subarray(length))
  return [place(ctx,{audio,offset:0},start)]
}

let engine, current=[], ticket=0, cache
export function cut() {
  ticket++
  for (const source of current) source.stop()
  current=[]
  cache=null
}
export async function perform(part) {
  const id=++ticket
  try {
    engine ??= new AudioContext()
    await engine.resume()
    if (engine.state!=='running' || ticket!==id) return
    if (cache?.bar!==part.bar) cache={bar:part.bar,tracks:render(engine,part.bar)}
    const start=engine.currentTime+.045
    current=schedule(engine,cache.tracks,part,start)
    return ()=>engine.currentTime-start
  } catch {
    cut()
    return null
  }
}
