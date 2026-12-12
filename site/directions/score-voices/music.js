// Natural notes, indexed in diatonic steps from C0. No pitch is derived from a name.
export const midi = d => 12 + Math.floor(d / 7) * 12 + [0,2,4,5,7,9,11][d % 7]
export const hz = d => 440 * 2 ** ((midi(d) - 69) / 12)
export const colours = ['Harp','Reed','Celesta','Viola','Flute','Lute','Horn','Marimba']
const centres = [32,27,36,30,34,29,26,31]
const figures = [[3,-1,-2],[-2,1,1],[1,2,-3],[-1,-1,2],[2,-3,1],[-3,2,1],[1,-2,1],[2,-1,-1]]
const ground = [1,5,3,0,4,2,5,0] // D, A, F, C, G, E, A, C
const gamut = Array.from({length:22}, (_,i) => i + 22)
const sq = x => x*x
const sign = Math.sign
const interval = (a,b) => Math.abs(midi(a) - midi(b))
const tension = (d,root) => [0,1.9,0,0.95,0,0.7,1.3][(d-root+7)%7]
const best = options => options.reduce((a,b) => a.cost <= b.cost ? a : b)

function entrance(v, i, present) {
  // Favour a fresh colour among players sharing this entrance.
  const palette = colours.map((_,k) => (k+i)%colours.length)
  v.instrument = palette.find(k => !present.has(k)) ?? palette[0]
  v.home = centres[v.instrument] + Math.floor(i/8)%3 - 1
  v.shape = figures[(i + Math.floor(i/8)*3) % figures.length]
  v.seat = i
}

// Find a route through the whole phrase. Each state keeps the cheapest way to arrive
// at this pitch. The three-note question is a perfect fourth followed by a second.
function phrase(part, root, lead) {
  const {v, notes} = part
  const events = notes.filter(n => n.full)
  const line = events.length ? events : notes
  const trio = lead && events.length === 3
  let paths = [{last:v.last, cost:0, line:[]}]
  line.forEach((event,i) => {
    const step = trio ? [0,3,-1][i] : v.shape[(v.cursor+i-1+3)%3]
    paths = gamut.filter(d => Math.abs(d-v.home)<=6).map(d => {
      const pitchCost = .18*sq(d-v.home) + tension(d, root(event.k))
      const {path,cost} = best(paths.map(path => {
        const prev = path.last
        const motion = prev == null ? 0 : i
          ? 4*sq(d-prev-step) + .14*sq(d-prev) + (trio && i===1 && interval(d,prev)!==5 ? 12 : 0)
          : .30*sq(d-prev) + (trio ? 0 : 1.85*sq(d-v.anchor-step))
        return {path,cost:path.cost+motion+pitchCost}
      }))
      return {cost,last:d,line:[...path.line,d]}
    })
  })
  const phraseLine=best(paths).line
  phraseLine.forEach((d,i) => { line[i].target=d })
  // Keep the contour across the bar line, even for one-note appearances.
  v.anchor=phraseLine.at(-1)
  // Weave the shorter touches between the structural notes.
  notes.forEach((n,i) => {
    if (n.target == null) {
      const near = events.reduce((a,b) => Math.abs(a.k-n.k)<Math.abs(b.k-n.k) ? a : b)
      n.target = near.target + Math.sign(v.shape[(i+v.cursor)%3])
    }
  })
  v.cursor = (v.cursor + line.length) % 3
}

// Seat the references around the subject's fixed line. Ban unisons, leave room
// for separate attacks and avoid parallel perfect fifths and octaves.
function mask(a,b) {
  const low=Math.min(hz(a),hz(b)), high=Math.max(hz(a),hz(b))
  // Keep the first three partials from piling up in the telephone band.
  // A low fundamental is costly to lose, as is its octave.
  let cost=0
  for(let i=1;i<=4;i++) for(let j=1;j<=i;j++) {
    const diff=Math.abs(low*i-high*j)
    if(diff<30) cost+= (1-diff/30)*115/(i*j)
  }
  return cost
}
function harmonize(chord, root, sustained) {
  const placed = []
  const dense = chord.length >= 5
  function fit(n,neighbours) {
    const {v,target} = n
    return best(gamut.filter(d=>!neighbours.some(p=>p.d===d)).map(d => {
      let cost = (d<24?55:0) + 2.1*sq(d-target) + .23*sq(d-v.home) + tension(d,root)
      // An exposed entrance gets a clearer register, never a gain change.
      if(n.part.notes.length===1)cost+=3*sq(Math.max(0,30-d))
      if (v.last!=null) cost += .4*sq(d-v.last)
      for(const p of sustained) if(p.v!==v) cost+=.22*mask(d,p.d)
      for (const p of neighbours) {
        cost+=mask(d,p.d)
        const gap = interval(p.d,d)
        cost += (dense ? 36 : 65)*sq(Math.max(0,(dense?3:4)-gap))
        cost += [100,15,5,0,0,1,11,1,0,0,4,14][gap%12]
        // On a telephone the audible octave of a bass note can completely
        // swallow the fundamental of the next line. Prefer a double octave.
        if(gap===12 || gap<2)cost+=550
        if(gap===19)cost+=160
        if (v.last!=null && p.before!=null && sign(d-v.last)===sign(p.d-p.before) && d!==v.last) {
          cost += [0,7].includes(gap%12) && gap===interval(p.before,v.last) ? 18 : 2
        }
      }
      return {d,cost}
    })).d
  }
  for(const n of chord){
    n.before=n.v.last
    n.d=n.full?n.target:fit(n,placed)
    placed.push(n)
    n.dynamic = n.full ? (n.k%4===0 ? 'mf' : 'mp') : 'p'
    n.roll = (placed.length-1)*(dense?.014:.006)
  }
  // A second sweep gives the first countervoice a chance to respond to the last.
  if(chord.length>=3) for(const n of chord.slice(1))
    n.d=fit(n,chord.filter(other=>other!==n))
  for(const n of chord)n.v.last=n.d
}

export function compose(view) {
  const voices = new Map(Array.from(view.entities, ([id,e]) => [id,{id,e,notes:[],cursor:0}]))
  const refs = new Map()
  for (const v of voices.values()) for (const f of v.e.mentions) {
    if (!refs.has(f.id)) refs.set(f.id,[])
    refs.get(f.id).push(v)
  }
  let entered=0
  const bars = view.chapters.map((ch,index) => {
    const bar={ch:ch.chapter,title:ch.title, parts:[], n:ch.facts.length}
    const parts=new Map()
    const present=new Set()
    const byId = id => voices.get(id)
    bar.chords = ch.facts.map(({id},k) => {
      const fact=view.facts.get(id)
      return [byId(fact.about),...(refs.get(id) ?? [])].map((v,j) => {
        if (v.seat==null) entrance(v,entered++,present)
        present.add(v.instrument)
        if (!parts.has(v)) parts.set(v,{v,notes:[],count:0,bar})
        const part=parts.get(v)
        const note={part,v,k,fact,full:j===0}
        part.notes.push(note)
        v.notes.push(note)
        if (note.full) part.count++
        return note
      })
    })
    const rank = (a,b) => b.count-a.count || b.notes.length-a.notes.length || a.v.seat-b.v.seat
    bar.parts=[...parts.values()].sort(rank)
    bar.lead=bar.parts.find(p=>p.count && p.v.e.type==='character') ?? bar.parts[0]
    const root=k=>ground[(index*3+Math.floor(k/4))%ground.length]
    for (const p of bar.parts) phrase(p,root,p===bar.lead)
    bar.chords.forEach((notes,k) => harmonize(notes,root(k),k?[bar.chords[k-1][0]]:[]))
    return bar
  })
  return {bars,voices,view}
}
