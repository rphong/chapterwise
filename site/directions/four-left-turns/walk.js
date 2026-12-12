import { refIds, renderRefs, synopsisFor, weight, rangeText } from "../../core/gate.js";

export const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
export const addr = f => f.chapter + "/" + (f.order + 1);
export const clamp = n => Math.min(1, Math.max(0, n));
export const ease = t => (t = clamp(t), t*t*(3-2*t));
export const opening="c0262-12"; // the starting input, never a displayed address
export const compass = ["west","south","east","north"];
export const date = f => f.to ?? f.chapter;
const normal = s => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Only keep heading changes from the confirmed chapters. A link takes the
// heading in force at the end of its own chapter, even inside an old recap.
export function index(view, first) {
  const rows = [...view.facts.values()], at = new Map(), rooms = new Map();
  const missing = [], names = new Map();
  for (let n = first; n <= view.pos; n++) {
    const c = view.byChapter.get(n);
    if (!c) { missing.push(n); continue; }
    for (const e of c.entities) names.set(e.id, [[n,e.name]]);
    for (const f of c.facts) if (f.alias && f.slot === "name") {
      const history = names.get(f.about);
      if (normal(history.at(-1)[1]) !== normal(f.alias)) history.push([n,f.alias]);
    }
  }
  const name = (f) => names.get(f.about).findLast(([n]) => n <= date(f))[1];
  const rich = (f, mode = "links", target) => {
    const entities = { get: id => {
      const found = names.get(id)?.findLast(([n]) => n <= date(f));
      return found && {id, name:found[1]};
    }};
    return renderRefs(f.text, {entities}, (e,s) => mode === "plain" ? esc(s) :
      '<a href="#read" data-read="'+esc(e.id)+'"'+(target === e.id ? ' class="marked"' : '')+'>'+esc(s)+'</a>', esc);
  };
  rows.forEach((f,i) => {
    const file = view.entities.get(f.about).facts, j = file.indexOf(f);
    const across = k => rows[k]?.chapter === f.chapter ? rows[k] : null;
    const along = k => file[k] ?? null;
    at.set(f.id, i);
    rooms.set(f.id, {f, exits:[across(i-1), along(j-1), across(i+1), along(j+1)]});
  });
  function interval(f, d) {
    const to = rooms.get(f.id).exits[d];
    if (!to) return null;
    const start = at.get(f.id), end = at.get(to.id), delta = Math.sign(end-start);
    const gap = missing.filter(n => n > Math.min(f.chapter,to.chapter) && n < Math.max(f.chapter,to.chapter));
    const strip = [], marks = [];
    if (!gap.length) for (let i = start+delta; i !== end; i+=delta) {
      const row = rows[i];
      strip.push(row);
      if (refIds(row.text).includes(f.about)) marks.push(strip.length);
    }
    return {f, to, d, strip, marks, gap:rangeText(gap), distance:strip.length+1};
  }
  const ranked = [...view.entities.values()].sort((a,b) => weight(b)-weight(a));
  const story = e => {
    const {pieces, uncovered} = synopsisFor(e);
    return [...pieces,...uncovered].sort((a,b) => date(b)-date(a) || b.order - a.order);
  };
  return {view, rows, rooms, name, rich, interval, ranked, story, gap:rangeText(missing)};
}

export class Walk {
  constructor(book, start) {
    this.book = book;
    this.start = this.here = start;
    this.angle = .5;
    this.path = [];
    this.step = null;
    this.fold = 0;
  }
  sides() {
    return Number.isInteger(this.angle) ? [this.angle] : [Math.ceil(this.angle)%4, Math.floor(this.angle)];
  }
  open(d) {
    const link = this.book.interval(this.here, d);
    if (!link) return false;
    this.fold = 0;
    const example = this.start.id===opening && this.path.length===d && this.path.every((s,i)=>s.d===i);
    this.step = {...link, pos:0, from:this.angle, example, after:example && d!==3 ? d+1 : .5};
    return true;
  }
  seek(distance) {
    const s = this.step;
    s.pos = Math.max(0, Math.min(distance,s.distance));
  }
  catch() {
    const s = this.step;
    if (!s.marks.length) return;
    const byDistance = [...s.marks].sort((a,b) => Math.abs(a-s.pos)-Math.abs(b-s.pos));
    this.seek(byDistance[0]);
  }
  land(end) {
    const s = this.step;
    if (end) {
      this.seek(s.distance);
      this.path.push(s);
      this.here = s.to;
      this.angle = s.after;
    } else {
      this.here = s.f;
      this.angle = s.from;
    }
    this.step = null;
  }
  undo() {
    if (!this.path.length) return;
    this.fold = 0;
    this.step = this.path.pop();
    this.here = this.step.f;
  }
  reset() {
    this.here = this.start;
    this.angle = .5;
    this.step = null;
    this.path.length = this.fold = 0;
  }
  // Camera faces west at zero. Turn left one quarter per unit. The strip
  // occupies the throat of a stride, leaving time at each end to turn.
  pose() {
    const s = this.step;
    if (!s) return {at:this.here, angle:this.angle, x:0, z:0, corner:this.angle%1 ? 1:0};
    const lead = .33, tail = 1-lead;
    const t = !s.strip.length ? s.pos :
      s.distance===2 ? s.pos*.5 :
      s.pos < 1 ? s.pos*lead :
      s.pos > s.distance-1 ? 1-(s.distance-s.pos)*lead :
      lead + (s.pos-1)*(tail-lead)/(s.distance-2);
    const wrap = a => a - 4*Math.round(a/4);
    const arrive = ease((t-.76)/.24);
    const depart = 1-ease(t/.19);
    const angle = s.d + wrap(s.from-s.d)*depart + wrap(s.after-s.d)*arrive;
    const along = ease((t-.12)/.72);
    const slide = along*2 - (along>=.5 ? 2 : 0);
    return {at:along>=.5?s.to:s.f, angle, corner:(s.from%1?depart:0)+(s.after%1?arrive:0),
      x:-Math.cos(s.d*Math.PI/2)*slide,z:Math.sin(s.d*Math.PI/2)*slide};
  }
  example(frame) {
    const steps = [0,0,2,4,4][frame] ?? 0;
    for (let d=0;d<steps;d++) {
      if (!this.open(d)) break;
      if (frame===3 && d===3) {this.catch(); return;}
      this.land(true);
    }
    if (frame===4) this.fold = 1;
  }
}
