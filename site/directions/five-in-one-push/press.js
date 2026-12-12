import { synopsisFor, buildView, rangeText } from "../../core/gate.js";

export const addr = f => f.chapter + "/" + (f.order + 1);
export const span = p => p.from === p.to ? String(p.to) : p.from + "–" + p.to;
export const byDate = (a,b) => a.chapter - b.chapter || a.order - b.order;
export const key = (id,p) => [id,p.about,p.from,p.to].join(":");
const covers = (r,set) => r.days.every(d => set.has(d));
const changed = (set,d) => {
  const out = new Set(set);
  if (!out.delete(d)) out.add(d);
  return out;
};
const firstBest = (items,score) => items.reduce((a,b) => score(b)>score(a) ? b : a,items[0]);

// Keep historical headings small. All facts and links still come from the gated book.
export function libraryEntry(manifest,view) {
  const b = {m:manifest,id:manifest.id,v:view,headers:new Map()};
  if (!view) return b;
  b.at = n => {
    if (n === view.pos) return view;
    if (!b.headers.has(n)) {
      const old = buildView(view.chapters,n);
      b.headers.set(n,{entities:new Map([...old.entities].map(([id,e])=>[id,{id,name:e.name}]))});
    }
    return b.headers.get(n);
  };
  let missing = [];
  for(let n=manifest.first_chapter;n<=view.pos;n++) if(!view.byChapter.has(n)) missing.push(n);
  b.gaps = rangeText(missing);
  b.rows = [];
  b.lookup = new Map();
  b.incomplete = [];
  const groups = new Map();
  for(const e of view.entities.values()) {
    for(const p of synopsisFor(e).pieces) {
      const facts = p.basis?.map(id=>view.facts.get(id));
      if(!facts?.length || facts.some(f=>!f || !Number.isInteger(f.chapter) || !Number.isInteger(f.order)) ||
         missing.some(n=>n>=p.from && n<=p.to)) {
        b.incomplete.push(p);
        continue;
      }
      const sources = new Map();
      for(const f of facts.sort(byDate)) {
        if(!sources.has(f.chapter)) sources.set(f.chapter,[]);
        sources.get(f.chapter).push(f);
      }
      const r = {p,e,key:key(b.id,p),facts,sources,days:[...sources.keys()],i:b.rows.length};
      b.rows.push(r);
      b.lookup.set(r.key,r);
      if(!groups.has(span(p))) groups.set(span(p),{from:p.from,to:p.to,rows:[]});
      groups.get(span(p)).rows.push(r);
    }
  }
  b.groups = [...groups.values()].sort((a,b)=>b.to-a.to || b.rows.length-a.rows.length);
  b.press = new Press(b);
  return b;
}

const dt = 1/120;
export class Press {
  constructor(book) {
    this.book=book;
    this.rows=book.rows;
    this.group=book.groups[0];
    this.ticks=new Set();
    this.example=true;
    this.reset(this.group);
  }
  reset(group, ticks, example = true) {
    this.group=group;
    this.example=example;
    this.window=group?.rows ?? [];
    this.dates=group ? this.book.v.chapters.filter(c=>c.chapter>=group.from && c.chapter<=group.to).map(c=>c.chapter) : [];
    const begin=this.dates.slice(0, this.book.groups.length>1 ? Math.min(7,this.dates.length-1) : -1);
    this.ticks=new Set(ticks ?? begin);
    this.move=null;
    this.lastMove=null;
    this.history=[];
    this.past=[];
    for(const r of this.rows) {
      r.up=covers(r,this.ticks);
      r.z=r.up?1:-1;
      r.speed=0;
      r.print=r.up?Math.max(...r.days):null;
      r.yield=0;
    }
    this.before=new Set(this.window.filter(r=>r.up));
    this.history.push(this.count());
    this.choose();
  }
  choose(d) {
    const keys=this.dates.filter(c=>!this.ticks.has(c));
    this.focus=d ?? firstBest(keys,c=>this.preview(c).length) ?? this.dates.at(-1);
    this.fold=this.focus ? this.preview(this.focus) : [];
    if(!this.fold.length) this.fold=this.window.filter(r=>r.sources.has(this.focus));
    const priority=["mike-joseph","baronet-pound","klein-moretti"];
    const rank=r=>priority.includes(r.e.id)?priority.indexOf(r.e.id):priority.length;
    this.fold.sort((a,b)=>rank(a)-rank(b));
    this.hero=this.fold[0] ?? this.window[0];
    this.edge=[...this.book.v.entities.values()].filter(e=>e.type==="character" && !e.pieces.length && e.facts.length)
      .sort((a,b)=>b.facts.at(-1).chapter-a.facts.at(-1).chapter || b.facts.at(-1).order-a.facts.at(-1).order)[0];
  }
  preview(d,scope=this.window) {
    const next=changed(this.ticks,d);
    return scope.filter(r=>covers(r,next)!==covers(r,this.ticks));
  }
  takeBack() {
    if(!this.hero || !this.ticks.has(this.focus)) return;
    return firstBest(this.hero.days.filter(d=>d!==this.focus&&this.ticks.has(d)),d=>this.preview(d).length);
  }
  count() {return this.window.filter(r=>r.up).length}
  // Distance orders contacts. Close neighbours need time to clear the unstable point.
  start(d,origin,undo=false) {
    if(!this.book.v.byChapter.has(d)) return;
    const next=changed(this.ticks,d);
    const at=r=>r.point ?? [0,0];
    const hits=this.rows.filter(r=>r.sources.has(d)).map(r=>({
      r,dist:Math.hypot(at(r)[0]-origin[0],at(r)[1]-origin[1]),
      invert:r.up!==covers(r,next),was:r.up,lip:r.print
    })).sort((a,b)=>a.dist-b.dist || a.r.i-b.r.i);
    let last=-1;
    for(const h of hits) {
      h.time=h.dist/1250;
      if(h.invert) {
        h.time=Math.max(h.time,last+.114);
        last=h.time;
      }
    }
    this.move={d,origin,next,hits,undo,step:0,last,finish:Math.ceil((Math.max(0,...hits.map(h=>h.time))+.43)/dt)};
    return this.move;
  }
  seek(step, strike) {
    const m=this.move;
    const end=Math.max(0,Math.min(m.finish,step));
    const reverse=end<m.step;
    const old=m.hits.map(h=>h.r.up);
    if(reverse) {
      m.step=0;
      for(const {r,was,lip} of m.hits) {
        r.z=was?1:-1;
        r.up=was;
        r.print=lip;
        r.speed=r.yield=0;
      }
    }
    while(m.step<end) {
      const clock=++m.step*dt;
      for(const h of m.hits) {
        const t=clock-h.time;
        const r=h.r;
        r.yield=Math.max(0,Math.min(1,(t+.01)*12));
        if(t<0) continue;
        const sign=h.was?-1:1;
        // Two stable wells at +/-1. A short push carries the surface over zero.
        const force=sign*(h.invert?1450:108)*Math.max(0,1-t/.073);
        r.speed+=dt*(force+520*r.z*(1-r.z*r.z)-23*r.speed);
        r.z+=dt*r.speed;
        if(h.invert && r.up===h.was && sign*r.z>0) {
          r.up=!h.was;
          r.print=m.d;
          if(!reverse) strike?.(r);
        }
      }
    }
    if(reverse) m.hits.forEach((h,i)=>{if(h.r.up!==old[i]) strike?.(h.r)});
  }
  land(rebound=false) {
    const m=this.move;
    if(!rebound) this.seek(m.finish);
    this.ticks=m.next;
    for(const {r} of m.hits) {
      if(r.up!==covers(r,this.ticks)) throw new Error("Incomplete inversion");
      if(!rebound) r.z=r.up?1:-1;
      r.speed=r.yield=0;
    }
    if(m.undo) this.past.pop(); else this.past.push(m.d);
    this.history.push(this.count());
    this.lastMove=m;
    this.move=null;
  }
  // Run the same integrator as a gesture and stop on the last crossing.
  record(d,origin,rebound=false) {
    const m=this.start(d,origin);
    if(rebound) {
      while(m.step<m.finish && m.hits.some(h=>h.invert && h.was===h.r.up)) this.seek(m.step+1);
      this.seek(m.step+5);
    }
    this.land(rebound);
  }
}
