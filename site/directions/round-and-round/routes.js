import { REF, synopsisFor, rangeText } from "../../core/gate.js";

export const date = f => f.chapter + "/" + (f.order + 1);
export const newest = (a,b) => b.chapter-a.chapter || b.order-a.order;
const normalize = s => s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();

// Replay just the name changes in the confirmed view, at chapter granularity.
export function index(view, first) {
  const names = new Map(), missing = [];
  for (let c=first; c<=view.pos; c++) {
    const ch = view.byChapter.get(c);
    if (!ch) { missing.push(c); continue; }
    for (const e of ch.entities) names.set(e.id, [[c,e.name]]);
    for (const f of ch.facts) {
      const log = names.get(f.about);
      if (log && f.slot==="name" && f.alias && normalize(f.alias)!==normalize(log.at(-1)[1]))
        log.push([c,f.alias]);
    }
  }
  const name = (id,c=view.pos) => names.get(id)?.findLast(([n])=>n<=c)?.[1];
  const links = new Map(), exits = new Map();
  for (const e of view.entities.values()) {
    const choices = [];
    for (const f of [...e.facts].sort(newest)) {
      const words = [];
      for (const m of f.text.matchAll(REF)) {
        const to=m[1], at=name(to,f.chapter);
        const word = {from:e.id, to, label:m[2]??at, f, start:m.index, end:m.index+m[0].length};
        if (to!==e.id && at && view.entities.has(to)) {
          word.i=choices.length;
          choices.push(word);
        }
        words.push(word);
      }
      links.set(f.id,words);
    }
    exits.set(e.id,choices);
  }
  function story(e) {
    const keep = e.pieces.filter(p=>!missing.some(c=>p.from<=c && c<=p.to));
    const {pieces,uncovered}=synopsisFor({...e,pieces:keep});
    return [...pieces,...uncovered].sort((a,b)=>(b.to??b.chapter)-(a.to??a.chapter) || (b.order??-1)-(a.order??-1));
  }
  return {view, name, links, exits, story, gaps:rangeText(missing)};
}

export function trace(book, changes) {
  const routes=new Map(), groups=new Map(), gate=new Map();
  for (const [id,list] of book.exits) gate.set(id,changes.get(id)??list[0]);
  let loops=0;
  for (const start of gate.keys()) {
    const path=[];
    let id=start;
    while (id && !path.includes(id)) {
      path.push(id);
      id=gate.get(id)?.to;
    }
    const entry=id ? path.indexOf(id) : -1;
    const cycle=id ? path.slice(entry) : [];
    const key=id ? [...cycle].sort().join("|") : path.at(-1);
    if (!groups.has(key)) groups.set(key,{key,cycle,ids:[]});
    const group=groups.get(key);
    routes.set(start,{path,entry,group});
    group.ids.push(start);
    if (id) loops++;
  }
  return {routes,gate,groups,loops,shore:routes.size-loops,
    rings:[...groups.values()].filter(g=>g.cycle.length).sort((a,b)=>b.ids.length-a.ids.length)};
}

export function example(book, plan) {
  const start="gray-eyed-inspector", a="klein-moretti", b="mike-joseph", stop="golden-rose";
  const one=book.exits.get(a)?.find(w=>w.to===b && book.links.get(w.f.id).some(x=>x.to===stop));
  const two=book.exits.get(b)?.find(w=>w.to===a && book.links.get(w.f.id).some(x=>x.to===stop));
  if (!one || !two || plan.gate.get(start)?.to!==a || plan.gate.get(b)?.to!==stop ||
      plan.gate.get(stop) || !plan.routes.get(a).group.cycle.includes(a)) return null;
  return {start,a,b,stop,one,two,home:plan.routes.get(start).group,beach:plan.routes.get(stop).group};
}

// Distribute starts across lanes, compensating for different entry gates.
export function lanes(n) { return Math.max(1,Math.round(Math.sqrt(n/9))) }
function phase(group,id,entry) {
  const row=group.ids.indexOf(id), n=group.ids.length, width=lanes(n);
  const lane=row%width, columns=Math.ceil((n-lane)/width);
  const shift=group.cycle.indexOf(entry)/group.cycle.length;
  return ((Math.floor(row/width)+.14*Math.sin(row*17.32))/columns+.382*lane-shift+1)%1;
}
function boat(id) {
  return {id, from:id, trail:[], u:0, back:null, wait:0, docked:false};
}
export class TrafficModel {
  constructor(book) {
    this.book=book;
    this.changes=new Map();
    this.undo=[];
    this.base=this.plan=trace(book,this.changes);
    this.demo=example(book,this.base);
    this.boats=new Map();
    this.selected=this.demo?.start ?? this.plan.rings[0]?.cycle[0] ??
      [...this.plan.routes].sort((a,b)=>b[1].path.length-a[1].path.length)[0]?.[0];
    // Start at the files and sail the approach with staggered launch times.
    for (const [id,r] of this.plan.routes) {
      const h=boat(id);
      this.boats.set(id,h);
      this.depart(h);
      let dt=0;
      if (r.entry<0) dt=2*(r.path.length+1);
      else {
        const offset=phase(r.group,id,r.path[r.entry]);
        dt=r.entry*1.25 + (1+offset)*this.period(r.group);
        if (id===this.demo?.start) dt=1.25*.78;
      }
      this.advance(h,dt);
    }
  }
  period(g) {return Math.max(4,Math.min(10,g.ids.length/50),g.cycle.length*1.3)}
  depart(h) {
    const g=this.plan.routes.get(h.from).group;
    h.to=this.plan.gate.get(h.from)?.to;
    h.duration=h.to ? g.cycle.includes(h.from) ? this.period(g)/g.cycle.length : 1.25 : .95;
    h.u=0;
    h.docked=false;
  }
  advance(h,dt) {
    if (h.wait) {
      const pause=Math.min(dt,h.wait);
      dt-=pause; h.wait-=pause;
    }
    while (dt>1e-8 && !h.docked) {
      if (h.back!==null) {
        const duration=h.duration*.48;
        const d=Math.min(dt,h.u*duration);
        h.u-=d/duration;
        dt-=d;
        if (h.u>1e-8) break;
        if (h.from===h.back) {
          h.back=null;
          this.depart(h);
        } else {
          h.to=h.from;
          h.from=h.trail.pop();
          h.u=1;
          h.duration=1.25;
        }
      } else {
        const d=Math.min(dt,(1-h.u)*h.duration);
        h.u+=d/h.duration;
        dt-=d;
        if (h.u<1-1e-8) break;
        h.u=1;
        if (!h.to) {h.docked=true; break;}
        h.trail.push(h.from);
        h.from=h.to;
        // Trim complete revolutions, keeping an actual path back to the start.
        const seen=h.trail.indexOf(h.from);
        if (seen>=0) h.trail.length=seen;
        this.depart(h);
      }
    }
  }
  step(dt) {for (const h of this.boats.values()) this.advance(h,dt)}
  run(seconds) {
    for(let i=0;i<Math.round(seconds*60);i++) this.step(1/60);
  }
  replay(id) {
    this.selected=id;
    const h=boat(id);
    this.boats.set(id,h);
    this.depart(h);
  }
  change(word) {
    if (!word || this.plan.gate.get(word.from)===word) return false;
    this.undo.push(new Map(this.changes));
    if (word.i===0) this.changes.delete(word.from);
    else this.changes.set(word.from,word);
    this.replan(false);
    return true;
  }
  reverse(all=false) {
    if (all) {this.changes=new Map(); this.undo=[]}
    else if (this.undo.length) this.changes=this.undo.pop();
    else return;
    this.replan(true);
  }
  replan(reverse) {
    const old=this.plan;
    this.plan=trace(this.book,this.changes);
    for (const [id,h] of this.boats) {
      const r=this.plan.routes.get(id), prior=old.routes.get(id);
      let gate;
      for (const step of prior.path) {
        if (old.gate.get(step)?.to!==this.plan.gate.get(step)?.to) {gate=step; break}
      }
      if (!gate && !h.back) continue;
      // A closed stream drains forwards to the newly opened gate. Undo and
      // downstream boats retrace the path they actually sailed, stern first.
      if (!reverse && !h.back && prior.group.cycle.includes(gate)) {
        if (h.from===gate && h.u<1e-7) this.depart(h);
        continue;
      }
      const history=[...h.trail,h.from];
      const target=history.find((node,j)=>this.plan.gate.get(node)?.to!==
        (j<h.trail.length ? history[j+1] : h.to));
      h.back=target??null;
      h.wait=0;
      if (target) {
        if (h.docked || prior.group.cycle.length) {
          const rank=r.group.ids.indexOf(id);
          const p=r.entry>=0 ? 1-phase(r.group,id,target) : (rank*.61803398875)%1;
          h.wait=id===this.selected ? 0 : p*(r.entry>=0?this.period(r.group):1.6);
        }
        h.docked=false;
      }
    }
  }
  arrived(h) {
    const g=this.plan.routes.get(h.id).group;
    return !h.back && (g.cycle.length ? g.cycle.includes(h.from) &&
      this.plan.gate.get(h.from)?.to===h.to : h.docked && h.from===g.key);
  }
  count(group) {
    let arrived=0;
    for (const id of group.ids) if (this.arrived(this.boats.get(id))) arrived++;
    return {arrived, moving:group.ids.length-arrived};
  }
}
