import { renderRefs, rangeText, synopsisFor, weight } from '../../core/gate.js'

export const esc = x => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const addr = f => f.chapter + '/' + (f.order + 1)
export const ends = p => addr(p.old) + ' → ' + addr(p.fix)
const latest = (a, b) => (b.chapter ?? b.to) - (a.chapter ?? a.to) || (b.order ?? -1) - (a.order ?? -1)
export const crosses = (p, c) => p.a <= c && c < p.b
const bySpan = (a, b) => a.length - b.length || b.a - a.a

export class CorrectionReview {
  constructor(view) {
    this.view = view
    this.gaps = []
    this.names = new Map()
    this.pairs = []
    this.marks = new Map()
    this.index = [...view.entities.values()].sort((a,b) => weight(b)-weight(a))
    // Keep the headings as filed, including a rename on the last page of a passage.
    for (let c=1; c<=view.pos; c++) {
      const ch = view.byChapter.get(c)
      if (!ch) { this.gaps.push(c); continue }
      for (const e of ch.entities) this.names.set(e.id, [{ c, name:e.name }])
      for (const f of ch.facts) {
        if (f.slot === 'name' && f.alias) this.names.get(f.about)?.push({ c, name:f.alias })
      }
    }
    this.gapLabel = rangeText(this.gaps)
    for (const f of view.facts.values()) {
      const fix = f.correctedBy
      if (!fix || fix.chapter < f.chapter || this.hasGap(f.chapter,fix.chapter)) continue
      const pair = { id:f.id, old:f, fix, a:f.chapter, b:fix.chapter, length:fix.chapter-f.chapter }
      this.pairs.push(pair)
      this.marks.set(pair.id, new Set())
    }
    this.pinned = view.entities.get('gray-eyed-inspector') ?? this.index.find(e=>e.type==='character') ?? this.index[0]
    const start = this.pairs.find(p=>p.old.about===this.pinned?.id && p.length>0)
    this.break = start ? start.b-1 : view.pos
    this.focus()
    const long=this.taut.at(-1)
    if (long) this.exchange=this.pairs.find(p=>p.a>this.break && p.length===1 && crosses(long,p.b)
      && this.pairs.some(q=>q.a===p.b && q.length>0) && this.at(p.a).length===this.at(p.b).length)
  }
  hasGap(a,b) { return this.gaps.some(x=>a<=x && x<=b) }
  at(c) { return this.pairs.filter(p=>crosses(p,c)).sort(bySpan) }
  focus(id) {
    this.taut = this.at(this.break)
    this.main = this.taut.find(p=>p.id===id) ?? this.taut[0]
    this.adjacent = this.pairs.find(p=>p.a===this.break+1 && p.length>0)
      ?? this.pairs.find(p=>p.b===this.break && p.length>0)
  }
  turn(c) {
    if (!Number.isInteger(c) || c<1 || c>this.view.pos) return
    this.previous = this.break
    this.break = c
    this.lifted = false
    this.focus()
    if (this.previous===c-1) this.adjacent = this.pairs.find(p=>p.b===c) ?? this.adjacent
  }
  lift(id) {
    if (!this.taut.length) return
    this.focus(id ?? this.taut.at(-1).id)
    this.lifted = true
  }
  get unread() { return this.taut.filter(p=>!this.marks.get(p.id).has(this.break)).length }
  get progress() { return this.marks.get(this.main.id).size }
  get front() { return this.main.b - this.progress }
  seek(n) {
    const p=this.main, marks=this.marks.get(p.id)
    if (!Number.isInteger(n) || !this.lifted) return
    n=Math.max(0,Math.min(p.length,n))
    while (marks.size<n) marks.add(p.b-1-marks.size)
    while (marks.size>n) marks.delete(p.b-marks.size)
  }
  tension() {
    const load=this.taut.reduce((s,p)=>s+1/Math.sqrt(p.length),0)
    return this.lifted ? 0 : 1-Math.exp(-1.4*load)
  }
  trial(frame) {
    if (!(frame>=2 && frame<=4) || !this.main) return
    this.lift()
    this.seek(this.main.b-this.break)
    if (frame<3) return
    const exchange=this.exchange
    if (!exchange) return
    this.seek(this.main.length)
    this.turn(exchange.a)
    if (frame===4) this.turn(exchange.b)
  }
  filed(c) {
    return { entities:{ get:id=> {
      const row = this.names.get(id)?.findLast(r=>r.c<=c)
      return row && {id,name:row.name}
    } } }
  }
  name(f) { return this.filed(f.chapter ?? f.to).entities.get(f.about)?.name }
  rich(text,c) {
    return renderRefs(text,this.filed(c),(e,s)=>`<a href="#read" data-read="${esc(e.id)}">${esc(s)}</a>`,esc)
  }
  record(f, label='', related=true) {
    const date = f.to ? 'Chapters '+f.from+'–'+f.to : addr(f)
    const filed = this.name(f)
    const heading = label ? label+' '+esc(filed) : esc(filed)
    let links=''
    if (related) {
      const basis=f.to ? f.basis.map(id=>this.view.facts.get(id)).filter(Boolean) : [f]
      for (const fact of basis) {
        const prior=this.view.facts.get(fact.corrects)
        const source=(text,r)=>`<details><summary>${text} ${addr(r)}</summary>${this.record(r,'',false)}</details>`
        if (prior) links+=source('Corrects',prior)
        if (fact.correctedBy) links+=source('Correction at',fact.correctedBy)
      }
    }
    return `<article><h4>${date} <i>${heading}</i></h4><p>${this.rich(f.text, f.chapter ?? f.to)}</p>${links}</article>`
  }
  story(e) {
    const {pieces,uncovered}=synopsisFor({...e,pieces:e.pieces.filter(p=>!this.hasGap(p.from,p.to))})
    return [...pieces,...uncovered].sort(latest)
  }
  latest(e) { return [...e.facts].sort(latest).slice(0,2) }
}
