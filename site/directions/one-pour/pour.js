import { refIds, renderRefs, synopsisFor, weight } from "../../core/gate.js";

export const esc = s => String(s).replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
})[c]);
export const plural = (n, noun="fact") => n + " " + noun + (n === 1 ? "" : "s");

// Replay only name changes. Every label is resolved at its own source, even
// when several dates share a single paragraph on the screen.
export function catalogue(view) {
  const names = new Map();
  for (const c of view.chapters) {
    for (const e of c.entities) names.set(e.id, [[c.chapter, e.name]]);
    for (const f of c.facts)
      if (f.slot === "name" && f.alias) names.get(f.about)?.push([c.chapter,f.alias]);
  }
  const name = (id, at = view.pos) => names.get(id)?.findLast(([n]) => n <= at)?.[1];
  function words(f, html = true) {
    const at = f.to ?? f.chapter;
    const source = {entities: {get(id) {
      const label = name(id,at);
      return label && {id,name:label};
    }}};
    return renderRefs(f.text, source,
      (e,label) => html ? `<a href="#read" data-read="${esc(e.id)}">${esc(label)}</a>` : label,
      html ? esc : s => s);
  }
  const sorted = [...view.entities.values()].sort((a,b)=>weight(b)-weight(a));
  return {name, words, sorted};
}

// The sole source of volume and ownership. A preview never mutates the stack.
export class Pour {
  constructor(view, from, to) {
    this.view = view;
    this.from = from;
    this.to = to;
    this.rows = [];
    this.index = new Map();
    for (let c=from;c<=to;c++) {
      const chapter = view.byChapter.get(c);
      if (!chapter) throw Error("Cannot pour across unwritten chapters");
      for (const raw of chapter.facts) {
        const f = view.facts.get(raw.id);
        const ports = [...new Set([f.about,...refIds(f.text)])].filter(id=>view.entities.has(id));
        const row = {id:f.id, f, ports, number:this.rows.length+1};
        this.rows.push(row);
        for (const id of ports) {
          if (!this.index.has(id)) this.index.set(id,[]);
          this.index.get(id).push(row);
        }
      }
    }
    this.order = [...this.index.keys()].sort((a,b)=>this.index.get(b).length-this.index.get(a).length);
    this.lead = this.order.filter(id=>view.entities.get(id).type==="character")
      .sort((a,b)=>weight(view.entities.get(b))-weight(view.entities.get(a)))[0] ?? this.order[0];
    this.stack = [];
    this.restore();
    const byLead = this.rows.filter(r=>r.ports.includes(this.lead));
    this.focus = byLead.find(r=>r.ports.length>=3 && r.f.about!==this.lead)
      ?? byLead.find(r=>r.ports.length>=2) ?? this.rows[0];
    this.selected = this.lead;
  }
  restore() {
    const taken = new Set(this.stack.flatMap(group=>group.rows.map(r=>r.id)));
    this.free = this.rows.filter(r=>!taken.has(r.id));
    this.unclaimed = new Set(this.free.map(r=>r.id));
    this.pull(null,0);
  }
  offer(id, own=false, exclude=null) {
    return this.index.get(id).filter(r=>this.unclaimed.has(r.id) &&
      (!own || r.f.about===id) && !exclude?.has(r.id));
  }
  pull(id, depth) {
    this.depth = Math.max(0, Math.min(1, depth));
    this.linked = this.depth >= .76;
    this.aim = id;
    this.preview = id && this.depth>=.29 ? this.offer(id,!this.linked) : [];
    this.held = new Set(this.preview.map(r=>r.id));
    this.left = this.free.filter(r=>!this.held.has(r.id));
  }
  release() {
    if (this.preview.length) this.stack.push({id:this.aim, linked:this.linked, rows:this.preview});
    this.restore();
  }
  undo() {
    if (!this.aim) this.stack.pop();
    this.restore();
  }
  reverse() {
    const steps = this.stack.slice().reverse();
    this.stack = [];
    this.restore();
    for (const s of steps) {
      this.pull(s.id,s.linked?1:.5);
      this.release();
    }
  }
  get stretch() {
    if (!this.lead) return;
    return synopsisFor(this.view.entities.get(this.lead)).pieces.findLast(p=>p.to===this.to &&
      p.from<p.to && !this.view.missing.some(n=>p.from<=n&&n<=p.to));
  }
}

// One loop per printed fact. Raster columns gate the friction noise at a
// fixed gain. A muted loop keeps running so undo preserves its phase.
export class Ink {
  constructor(rows, words) {
    this.rows = rows;
    this.words = words;
    this.parts = new Map();
  }
  start() {
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.ctx.resume();
    const canvas = document.createElement("canvas");
    canvas.width = 2048;
    canvas.height = 24;
    const pen = canvas.getContext("2d",{willReadFrequently:true});
    pen.font = '18px Newsreader';
    for (const r of this.rows) {
      const s = this.words(r.f,false);
      const w = Math.min(canvas.width,Math.ceil(pen.measureText(s).width));
      pen.clearRect(0,0,canvas.width,24);
      pen.fillText(s,0,18,w);
      const rgba = pen.getImageData(0,0,w,24).data;
      const profile = new Float32Array(w);
      for(let i=0;i<w*24;i++) profile[i%w]+=rgba[4*i+3]/3000;
      const period = 7 + r.number % 9;
      const clip = this.ctx.createBuffer(1,w*period,16000);
      const samples = clip.getChannelData(0);
      let seed = r.number*977, low = 0;
      for(let i=0;i<samples.length;i++) {
        seed = (Math.imul(seed,1664525)+1013904223)>>>0;
        const noise = seed/2147483648-1;
        low += .27*(noise-low);
        samples[i] = low*profile[Math.floor(i/period)];
      }
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.buffer = clip;
      src.loop = true;
      src.connect(gain).connect(this.ctx.destination);
      src.start();
      this.parts.set(r.id,{gain:gain.gain,on:false});
    }
  }
  update(live) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for(const [id,p] of this.parts) {
      const on = live.has(id);
      if (on===p.on) continue;
      p.on=on;
      p.gain.cancelScheduledValues(t);
      p.gain.setTargetAtTime(on?.032:0,t,.004);
    }
  }
  stop() {
    this.ctx?.close();
    this.ctx=null;
    this.parts.clear();
  }
}
