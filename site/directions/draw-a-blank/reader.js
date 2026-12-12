import {renderRefs, synopsisFor, rangeText} from '../../core/gate.js'

export const esc = s => String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))

// Use just the gated records already in memory. Only a name-slot alias changes
// the default label of an unlabelled reference, and only from that chapter on.
export function namesAt(view) {
  const names = new Map()
  for (const ch of view.chapters) {
    for (const e of ch.entities) names.set(e.id,[{n:ch.chapter,name:e.name}])
    for (const f of ch.facts) if (f.slot==='name' && f.alias) names.get(f.about)?.push({n:ch.chapter,name:f.alias})
  }
  return (id,n) => names.get(id)?.findLast(row=>row.n<=n)?.name
}
function rich(book,item) {
  const n=item.to ?? item.chapter
  const entities={get(id) {
    const name=book.name(id,n)
    if (name) return {id,name}
  }}
  return renderRefs(item.text,{entities},(e,s)=>`<a href="#read" data-id="${esc(e.id)}">${esc(s)}</a>`,esc)
}

const recent = e => (e.facts.length ? e.facts : e.mentions).slice(-2).reverse()
const refLabel = (book,f,e) => f.about===e.id ? '' : ' · Mention under '+esc(book.name(f.about,f.chapter))
export function entry(book,f,e,heading='') {
  const n=f.to ? String(f.from)+ (f.from===f.to?'':'–'+f.to) : f.chapter
  const revised=f.correctedBy
  const corrects=book.v.facts.get(f.corrects)
  return `<article data-ch="${n}"><h4>${heading || 'Ch. '+n}${f.to ? '' : refLabel(book,f,e)}</h4>
    <p>${rich(book,f)}</p>
    ${corrects?`<small>Corrects chapter ${corrects.chapter}</small>`:''}
    ${revised?`<h4>Corrected in chapter ${revised.chapter}</h4><p>${rich(book,revised)}</p>`:''}</article>`
}

export function preview(book,winner) {
  const e=winner.e, f=recent(e)[0]
  if(!f) return ''
  if(book.b.mini) return `<p class="brief"><b>Ch. ${f.chapter}</b> ${rich(book,f)}</p>`
  const old=e.facts[0]
  const stud=n=>`<button class="stud" data-day="${n}" data-person="${esc(e.id)}">${n}</button>`
  return `<div class="studs">${old && old.chapter!==f.chapter ?
    `<div>${entry(book,old,e,`${stud(old.chapter)} ${esc(book.name(e.id,old.chapter))}`)}</div>`:''}
    <div>${entry(book,f,e,`<span class="older">${old && old.chapter!==f.chapter ? stud(old.chapter) : ''}</span>${stud(f.chapter)} ${esc(book.name(e.id,f.chapter))}`)}</div></div>`
}

function story(book,e) {
  const {pieces,uncovered}=synopsisFor(e)
  const items=[...pieces,...uncovered]
  if(!items.length) items.push(...e.mentions)
  const sorted=items.sort((a,b)=>(a.from??a.chapter)-(b.from??b.chapter))
  const last=sorted.at(-1)
  const rows=[...sorted,...book.gaps.map(g=>({gap:g,chapter:g[0]}))]
    .sort((a,b)=>(a.from??a.chapter)-(b.from??b.chapter))
  return rows.map(f=> f.gap ? `<div class="break">${rangeText(f.gap)} not written yet</div>` :
    `<section ${f===last?'class="newest"':''}>${entry(book,f,e)}</section>`).join('')
}

export function dates(row,full=false) {
  return row.seen.map((days,i)=>{
    if(!days.length) return ''
    return `<div class="dateRow ${i===0?'firstRun':''} ${i===row.seen.length-1?'lastRun':''}">
      <b>${row.counts[i]}</b><span>${days.map(d=>`<button data-day="${d}" data-person="${esc(row.e.id)}">${d}</button>`).join('')}</span></div>`
  }).filter((x,i)=>full || i===0 || i===row.seen.length-1).join('')
}

export function reading(book,e,storyOpen,pick) {
  const latest=recent(e)
  const alias=e.aliases.length ? '<p class="also">Also '+e.aliases.map(a=>esc(a.name)).join(', ')+'</p>' : ''
  const tab=(text,i)=>`<button data-action="date" data-pick="${i}" aria-pressed="${i===pick}">${text}</button>`
  const name=esc(e.name)
  return `<section class="reader ${storyOpen?'both':''} ${!alias && e.name.length<=12?'compact':''}" data-sid="${book.sid}">
    <div class="readerName"><h2>${name}</h2>${alias}</div>
    <div class="pages">
    <div class="latest">
      <header>Latest ${latest.map((f,i)=>tab(f.chapter,i)).join('')}</header>
      <div class="copy">${latest.map((f,i)=>`<div class="${i===pick?'picked':''}">${entry(book,f,e)}</div>`).join('') || '<p>No facts filed yet.</p>'}</div>
    </div>
    ${storyOpen ? `<div class="story"><header>Story so far <button data-action="start">From start</button></header><div class="copy">${story(book,e)}</div></div>` :
      `<div class="continue"><button data-action="story">Story so far</button></div>`}
    </div>
    </section>`
}

// Keep the preceding entry in sight for a short final paragraph. A long
// closing stretch starts at its first line, even if later pages follow it.
export function seek() {
  const newest=document.querySelector('.newest')
  if (!newest) return
  const copy=newest.parentNode
  copy.style.paddingBottom=''
  copy.scrollTop=0
  const top=copy.getBoundingClientRect().top
  copy.scrollTop=newest.getBoundingClientRect().top-top
  // If the browser clamped the scroll at the end, skip the clipped fragment
  // at the top. Add just enough breathing room for a complete dated entry.
  const first=[...copy.children].find(s=>s.getBoundingClientRect().top>=top-1)
  if(first && first!==newest.nextElementSibling){
    const spare=first.getBoundingClientRect().top-top
    if(spare>1) {
      copy.style.paddingBottom=Math.ceil(spare+1)+'px'
      copy.scrollTop+=spare
    }
  }
}
