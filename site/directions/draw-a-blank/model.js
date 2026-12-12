import {rangeText} from '../../core/gate.js'

export function parts(numbers) {
  const out = []
  for (const c of numbers) {
    if (out.at(-1)?.at(-1) !== c - 1) out.push([])
    out.at(-1).push(c)
  }
  return out
}

// Only the written sequence has width. Give the spare chapters to the first runs.
export function bank(view, mini) {
  const dates = view.chapters.map(ch => ch.chapter)
  const size = Math.min(mini ? 2 : 4, dates.length)
  let cursor = 0
  const runs = Array.from({length:size}, (_,i) => {
    const start = cursor
    cursor += Math.floor(dates.length / size) + Number(i < dates.length%size)
    const days = dates.slice(start, cursor)
    return {days, label:rangeText(days), max:mini ? 1 : days.length, pieces:parts(days)}
  })
  const rows = [...view.entities.values()].filter(e => e.type === 'character').map(e => {
    const seen = runs.map(r => r.days.filter(c => e.appearances.has(c)))
    return {e, seen, counts:seen.map(days => mini ? Number(days.length > 0) : days.length)}
  })
  return {runs, rows, mini, hand:runs.map(() => null), split:null, sample:false}
}

export const scale = (n, max) => Math.log1p(n) / Math.log1p(max)
export const read = (v, max) => Math.round(Math.expm1(Math.max(0, Math.min(1, v))*Math.log1p(max)))

export function rank(b) {
  const asked = b.hand.some(n => n !== null)
  b.ranked = asked ? b.rows.map(row => {
    let cost = row.counts.reduce((s,n,i) => s + (b.hand[i] === null ? 0 : (b.hand[i] - n)**2), 0)
    if (b.split) {
      const {i, at, count} = b.split
      const early = row.seen[i].filter(d => d <= at).length
      cost += (early-count)**2 + (row.counts[i]-early-(b.hand[i]-count))**2 - (row.counts[i]-b.hand[i])**2
    }
    return {...row, cost}
  }).sort((a,c) => a.cost-c.cost || a.e.name.localeCompare(c.e.name,'en')) : []
  b.best = b.ranked.filter(r => r.cost === b.ranked[0].cost)
  b.next = b.ranked.slice(b.best.length)
  b.offer = !b.mini && b.best.length > 1 && !b.split ? division(b) : null
}

// Prefer a cut with many distinct answers and generous separation in time.
// Use the last date of a useful split, so a stud can be read inclusively.
function division(b) {
  let best = null
  for (let i=b.runs.length-1;i>=0;i--) {
    if (!b.hand[i] || !b.best.every(t => t.counts[i]===b.hand[i])) continue
    const dates = [...new Set(b.best.flatMap(t => t.seen[i]))].sort((a,c) => a-c)
    for (const at of dates.slice(0,-1)) {
      const counts = b.best.map(t => t.seen[i].filter(d => d <= at).length)
      const unique = new Set(counts).size
      if (unique < 2) continue
      const merit = unique*100 + Math.min(...counts) + Math.max(...counts)
      if (!best || merit > best.merit) best = {i,at,counts,merit}
    }
  }
  return best
}

export function record(b, target, missEnds=false) {
  b.sample = true
  b.raw = null
  b.split = null
  b.hand = target.map((count,i) => {
    const n = missEnds && (i===0 || i===target.length-1) ? Math.max(0,count-1) : count
    return read(scale(n,b.runs[i].max),b.runs[i].max)
  })
  rank(b)
}

export function example(b, early=false) {
  if (!b.rows.length) return
  const subject = b.mini ? b.rows.find(r => r.counts.every(Boolean)) :
    b.rows.find(r => r.e.id === (early ? 'gray-eyed-inspector' : 'azik'))
  if (subject) record(b,subject.counts,!early && !b.mini)
  else record(b,b.rows[0].counts)
}

export function tieExample(b) {
  if (b.mini || b.runs.length < 2) return
  const clusters = new Map()
  for (const {counts} of b.rows) {
    if (counts.slice(0,-1).some(Boolean) || counts.at(-1)<2) continue
    const last = counts.at(-1)
    clusters.set(last, (clusters.get(last) ?? 0)+1)
  }
  const tie = [...clusters].filter(([,n])=>n>1)
    .sort(([x],[y])=>Math.abs(x-b.runs.length)-Math.abs(y-b.runs.length))[0]
  if (tie) {
    const v = b.runs.map(()=>0)
    v[0] = Math.min(b.runs[0].max,Math.ceil(tie[0]/2))
    v[v.length-1] = tie[0]
    return v
  }
}
