// Two travelling pressure rails. Each written interval takes exactly
// 12 ms at 24 kHz. Save the history at each boundary to seek either way.
export const rate = 24000;
const step = rate * .012;
export function strikeFor(cut) {
  if (!cut.strike) return null;
  const delay = step * cut.steps.length;
  const samples = Math.min(delay * 3, delay + rate * 1.8) + rate * .45;
  const right = new Float32Array(samples), left = new Float32Array(samples);
  const audio = new Float32Array(samples);
  const decay = Math.exp(-delay/(rate*4));
  let previous = 0;
  for (let i=0;i<samples;i++) {
    const t = i/rate;
    const input = .5*Math.exp(-9*t) * (.5*Math.cos(2*Math.PI*233*t) +
      .29*Math.cos(2*Math.PI*467*t) + .21*Math.cos(2*Math.PI*933.5*t)*Math.exp(-18*t));
    const back = i >= delay ? decay * left[i-delay] : 0;
    right[i] = input - .59*back;
    const far = i >= delay ? decay * right[i-delay] : 0;
    left[i] = .53 * far + .22 * previous;
    previous = far;
    audio[i] = (.75 * right[i] + far) * Math.min(1,(samples-i)/(rate*.18));
  }
  function pressure(sample, offset) {
    const a = sample-offset, b = sample-(delay-offset);
    return (a>=0 && a<samples ? right[a]*Math.exp(-offset/(rate*4)) : 0)
      + (b>=0 && b<samples ? left[b]*Math.exp((offset-delay)/(rate*4)) : 0);
  }
  const dates = [Math.min(...cut.pair.map(t=>t.row.fact.chapter)), ...cut.steps];
  if (dates[0] !== cut.pair[0].row.fact.chapter) dates.reverse();
  return {delay, dates, audio, pressure};
}

export class CutAudio {
  enable() {
    if (!window.AudioContext) return false;
    this.context ??= new AudioContext();
    this.context.resume().catch(() => {});
    return true;
  }
  play(guide, sample, direction) {
    this.stop();
    if (!guide || !this.context) return;
    const data = direction > 0 ? guide.audio.slice(sample) : guide.audio.slice(0,sample+1).reverse();
    if (!data.length) return;
    const ctx = this.context, buffer = ctx.createBuffer(1, data.length, rate);
    buffer.copyToChannel(data,0);
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.connect(ctx.destination);
    this.source.start();
  }
  stop() {
    if (this.source) {
      this.source.stop();
      this.source.disconnect();
      this.source = null;
    }
  }
  dispose() {
    this.stop();
    this.context?.close();
    this.context = null;
  }
}

// Draw pressure at the actual sample, preserving the signed envelope when
// many samples fall inside a pixel. Missing dates have no propagation time.
export function trace(svg, guide, sample) {
  const w = Math.floor(svg.getBoundingClientRect().width), pad = 16;
  const {dates, pressure, delay} = guide;
  const breaks = [];
  dates.forEach((c,i) => { if(i && Math.abs(c-dates[i-1])>1) breaks.push(i); });
  const space = 28;
  const width = w - 2*pad - breaks.length*space;
  if (width <= 0) return;
  const x = d => pad + d/(dates.length-1)*width + space*breaks.filter(i=>d>=i).length;
  const line = (a,b) => `M${a} 26H${b}`;
  let base = "", ticks = "", pulse = "", start = pad, gap = "";
  for (let i=0;i<dates.length;i++) {
    if (breaks.includes(i)) {
      const right = x(i);
      base += line(start, right-space);
      start = right;
      gap += `M${right-21} 32l6 -12m-3 12l6 -12`;
    }
    ticks += `M${x(i)} 23v6`;
  }
  base += line(start,w-pad);
  const stride = Math.max(1,Math.round(delay / (width * 2)));
  for (let a=0;a<=delay;a+=stride) {
    let lo=0, hi=0;
    for (let i=a;i<Math.min(a+stride,delay+1);i++) {
      const p=pressure(sample,i);
      lo=Math.min(lo,p);
      hi=Math.max(hi,p);
    }
    if (hi-lo > .001) pulse += `M${x(a/step)} ${26-lo*46}V${26-hi*46}`;
  }
  const here = x(Math.min(delay,sample)/step);
  svg.setAttribute("viewBox", `0 0 ${w} 52`);
  svg.innerHTML = `<path d="${base}${ticks}" stroke="#a1cce8" opacity=".65"/>
    <path d="${gap}" stroke="#ffbf89" stroke-width="2"/>
    <path d="${pulse}" stroke="#7ef9f4" stroke-width="1.4"/>
    <circle cx="${here}" cy="26" r="10" stroke="#a2ffff" fill="none"/>
    <circle cx="${here}" cy="26" r="4" fill="#fff"/>`;
}
