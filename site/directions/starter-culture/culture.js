import { Wiki, position } from '../../core/wiki.js';
import { buildView, renderRefs, rangeText, synopsisFor, weight } from '../../core/gate.js';
import { grow, example, startsFor, solver, ancestry, end, steps, clamp, ease } from './growth.js';
import { surface } from './membrane.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const main = $('main');
const query = new URLSearchParams(location.search);
const sid = query.get('series') === 'mini' ? 'mini' : 'lotm';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 940px)');
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num = n => n.toLocaleString('en-US');
const link = (id, label, cls = '') => `<a draggable="false" class="${cls}" href="#entry" data-read="${esc(id)}">${esc(label)}</a>`;
const icon = d => `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const arrow = icon('M9 5l7 7-7 7');
const replayIcon = icon('M3 10a9 9 0 1 1 2 8 M3 4v6h6');
const playIcon = icon('M6 4l13 8-13 8z');
const findIcon = icon('M17 10a7 7 0 1 0-14 0 7 7 0 0 0 14 0 M15 15l6 6');
let session, epoch = 0;

function chapterForm(m, value = '') {
  return `<div class="gate">
    <div class="glass empty"></div><div class="glass empty"></div>
    <form id="chapter">
      <h2>${esc(m.title)}</h2>
      <label for="stop">Last chapter finished?</label>
      <div><input id="stop" required inputmode="numeric" type="number" min="${m.first_chapter}" max="${m.last_chapter}" value="${value}"> of ${num(m.last_chapter)}</div>
      <button class="solid" type="submit">Set chapter</button>
      ${value ? '<button type="button" data-act="back">Cancel</button>' : '<a href="../../index.html">Library</a>'}
    </form></div>`;
}

async function open(first = false, set = null) {
  const token = ++epoch;
  delete document.documentElement.dataset.cwReady;
  session?.destroy();
  session = null;
  main.replaceChildren();
  if (set !== null) position.set(sid, set);
  const wiki = new Wiki('../../data');
  const m = await wiki.open(sid);
  if (epoch !== token) return;
  document.title = m.title + ' · Starter Culture';
  const pos = first ? null : position.get(sid);
  if (!Number.isInteger(pos) || pos < m.first_chapter || pos > m.last_chapter) {
    main.innerHTML = chapterForm(m);
  } else {
    const view = await wiki.at(pos);
    if (epoch !== token) return;
    session = book(m,view);
    session.start(set === null ? query.get('frame') : null);
  }
  await document.fonts.ready;
  if (epoch !== token) return;
  session?.render();
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (epoch === token) document.documentElement.dataset.cwReady = '1';
  }));
}

function book(m,v) {
  const missing = [];
  for (let n = m.first_chapter; n <= v.pos; n++) if (!v.byChapter.has(n)) missing.push(n);
  const gap = missing.length ? rangeText(missing)+' not written yet' : '';
  const who = id => v.entities.get(id).name;
  const dates = new Map();
  // Resolve even an unlabelled reference against the name in force on its filing date.
  function source(ch) {
    if (ch === v.pos) return v;
    if (!dates.has(ch)) {
      const cut = buildView(v.chapters,ch);
      dates.set(ch, { entities:new Map([...cut.entities].map(([id,e]) => [id,{ id, name:e.name }])) });
    }
    return dates.get(ch);
  }
  const rich = (f, mark) => {
    let hit = false;
    return renderRefs(f.text, source(f.chapter ?? f.to), (e,label) => {
      const picked = !hit && e.id === mark;
      if (picked) hit = true;
      return link(e.id,label,picked ? 'marked' : '');
    },esc);
  };
  function corrections(f) {
    const old = f.corrects && v.facts.get(f.corrects);
    return (old ? `<small>Corrects chapter ${old.chapter}, fact ${old.order + 1}</small>` : '') +
      (f.correctedBy ? `<small>Corrected in chapter ${f.correctedBy.chapter}, fact ${f.correctedBy.order + 1}</small>` : '');
  }
  const factLabel = f => `${f.chapter} · Fact ${f.order+1}`;
  const subjects = [...v.entities.values()].sort((a,b) => weight(b)-weight(a) || a.name.localeCompare(b.name));
  let seed, starts, runs, options, sim = [], choice, sampleAt, pair, proofs = [], selected, mode, rerouted;
  let screen = 'compare', paint, ani, route, gesture, previous, disposed = false;
  const stage = () => $('#stage');
  const first = () => Math.min(...starts);
  const last = () => Math.max(...runs.map(r => r.stop));
  const initial = () => runs[0].cells[1] || runs[1].cells[1];
  const header = `<header>
    <a class="library" href="../../index.html">${icon('M3 4v16m5-16v16m5-15 5 15m-7-12 5-2')}Library</a>
    <div class="book">${esc(m.title)}</div>
    <button data-act="edit">Finished ${num(v.pos)} of ${num(m.last_chapter)} ${icon('M6 9l6 6 6-6')}</button>
    <span class="gap">${esc(gap)}</span>
    <button data-act="find">${findIcon} Find</button>
  </header>`;

  function arrange() {
    runs = starts.map(n => grow(v,seed,n));
    rerouted = null;
    sim = [];
    options = startsFor(v,seed);
    choice = initial();
    sampleAt = end(last());
    pair = false;
    mode = 'compare';
  }
  function plant(id) {
    stop();
    seed = id;
    options = startsFor(v,seed);
    const at = Math.max(0,options.indexOf(starts[0]));
    starts = [options[at],options[Math.min(options.length-1,at+1)]];
    arrange();
    compare();
  }
  function adjust(i, start) {
    if (!options.includes(start)) return;
    stop();
    const missed = choice;
    const before = runs[i].index;
    starts[i] = start;
    arrange();
    if (missed && starts.every(s=>s >= missed.chapter) && !runs.some(r=>r.index.has(missed.id))) {
      // Keep the missed source and find any surviving citation with a new parent.
      if (starts[0]===starts[1]) rerouted = runs[i].cells.find(c=>{
        const old = before.get(c.id);
        return c.fact && old?.fact?.id===c.fact.id && old.parent.id!==c.parent.id;
      });
      choice = { id:missed.id, chapter:missed.chapter, fact:missed.fact, parent:{id:missed.parent.id} };
    }
    compare();
  }
  function which(c) { return c ? runs.findIndex(r => r.cells[c.index] === c) : -1; }
  function nameAt(c) { return source(c.chapter).entities.get(c.id).name; }
  function proof(c) {
    const f = c.fact;
    return `<article><div class="date">${factLabel(f)}<span>${link(c.id,nameAt(c))}</span></div>
      <p>${rich(f,c.parent.id)}</p>${corrections(f)}</article>`;
  }
  function bowl(r,i) {
    const idx = options.indexOf(r.start);
    return `<section class="dish d${i}" data-side="${i}">
      <div class="measure">
        <div class="step">
          <button aria-label="Start dish ${i+1} earlier" data-delta="-1" ${idx===0?'disabled':''}>−</button>
          <label>After ${r.start}<select aria-label="Dish ${i+1} starts after">${options.map(n=>`<option ${n===r.start?'selected':''}>${n}</option>`).join('')}</select></label>
          <button aria-label="Start dish ${i+1} later" data-delta="1" ${idx===options.length-1?'disabled':''}>+</button>
        </div>
        <button class="amount" data-act="entries" title="Compare entry lists"></button>
      </div>
      <div class="glass" data-dish="${i}"><div class="labels"></div></div>
      <div class="reason"></div>
      <div class="ledger"></div>
    </section>`;
  }
  function compare() {
    screen = 'compare';
    selected = null;
    $('#overlay').replaceChildren();
    $('#overlay').hidden = true;
    $('#compare').hidden = false;
    $('#compare').innerHTML = `<div class="headline">
      <h1>Follow ${link(seed,who(seed))} through ${last()}</h1>
      <div class="explain">Following wiki links<span class="wide">. When a fact links to a cell, its entry joins the dish.</span><span class="hint">Drag a cell back.</span></div>
    </div>
    <div id="stage">${bowl(runs[0],0)}
      <section id="fork"></section>${bowl(runs[1],1)}
      <svg id="thread" aria-hidden="true"></svg>
    </div>
    <footer id="controls"></footer>`;
    previous = null;
    render();
  }
  function buttons() {
    const clock = Math.ceil(sampleAt/steps);
    const target = choice?.id || seed;
    const replayAt = choice?.chapter || last();
    const playing = !!route;
    return `<button data-act="replay" ${choice && which(choice)>=0?'':'disabled'}>${replayIcon}<span>Replay</span> ${replayAt}</button>
      <button data-act="play">${playing ? 'Ⅱ Pause' : playIcon+' Play'}</button>
      <div class="track"><button data-act="earlier" aria-label="Previous chapter">−</button>
        <label>Ch. ${clock}<input type="range" aria-label="Replay chapter" min="${end(first())}" max="${end(last())}" value="${sampleAt}"></label>
        <button data-act="later" aria-label="Next chapter">+</button>
      </div>
      <button data-act="entries" class="wide">All entries</button>
      ${link(target,who(target),'solid read').replace('</a>',arrow+'</a>')}`;
  }

  function evidence() {
    const c = choice, i = which(c);
    const missed = i === -1 && !!c;
    const matches = c ? runs[i]?.cells.filter(x => x.chapter === c.chapter) : [];
    const more = pair && matches?.length > 1;
    proofs = more ? [matches[0], c] : c ? [c, ...ancestry(c).slice(1,2)] : [];
    const earlier = c?.parent?.parent;
    const title = missed ? 'Both miss the first split for' : mode==='roll' ? 'Rolling back' : pair ? 'Also adds' : 'This link adds';
    $('#stage').className = (proofs.length>1?'double ':'')+(missed?'missed ':'')+(pair?'pair ':'')+(mode==='roll'?'roll ':'');
    $('#fork').innerHTML = `<div class="stage-note">${missed ? (starts[0]===starts[1] ? 'Same starts' : 'Both start later') : 'Example starts · enlarged split'}</div>
      ${c ? `<div class="zoom-row">
        ${missed?'':'<div class="zoom" data-zoom></div>'}
        <div class="bud"><span>${title}</span>${link(c.id,nameAt(c))}</div>
      </div>
      <div class="proofs">${proofs.map(proof).join('')}</div>
      ${earlier ? `<button class="older" data-act="prev">${replayIcon} Next stop ${c.parent.chapter} · ${esc(source(c.parent.chapter).entities.get(c.parent.parent.id).name)}</button>` : ''}
      ${missed ? `<button data-act="catch">Include this fact</button>
        ${rerouted ? `<div class="switch">Both add ${link(rerouted.id,nameAt(rerouted))} via
          ${link(rerouted.parent.id,source(rerouted.chapter).entities.get(rerouted.parent.id).name)} in ${rerouted.chapter}.</div>` : ''}` : ''}`
      : '<p>Only the starter so far. Try an earlier start or follow another entry.</p>'}`;
    for (const [j,r] of runs.entries()) {
      const el = $('.d'+j+' .reason');
      const got = c && r.index.get(c.id);
      el.innerHTML = !c ? 'Starter only' : r.start >= c.chapter ? 'Starts after this fact'
        : r.stop < c.chapter ? 'Stops at the gap'
        : got?.fact?.id === c.fact.id && got.parent.id !== c.parent.id ? 'Follows '+esc(source(got.chapter).entities.get(got.parent.id).name)+' instead'
        : got?.fact?.id === c.fact.id ? 'Follows the link in chapter '+c.chapter
        : got ? 'Joined in chapter '+got.chapter : 'No matching link here';
      if (r.stop < v.pos) el.innerHTML += `<span> · Stopped at ${r.stop}</span>`;
    }
  }
  function ledger(i,full = false) {
    const r = runs[i];
    return r.cells.filter(c => full || !c.parent || c.begin <= sampleAt).map(c=>`
      <div><span>${c.chapter} ${link(c.id,nameAt(c))}${full && c.parent ? '<small>Via '+esc(source(c.chapter).entities.get(c.parent.id).name)+'</small>' : ''}</span>
      ${c.parent ? `<button data-proof="${i},${c.index}">Previous source</button>`:'Starter'}</div>`).join('');
  }
  function update() {
    const clock = Math.ceil(sampleAt/steps);
    const key = [choice?.fact?.id,mode,pair,clock,!!route,reduced.matches].join('/');
    if (key !== previous) {
      previous = key;
      evidence();
      const active = document.activeElement;
      if (active?.type !== 'range') $('#controls').innerHTML = buttons();
      else {
        const copy = document.createElement('footer');
        copy.innerHTML = buttons();
        $('.track label').firstChild.data = $('.track label',copy).firstChild.data;
        for (const target of ['.read','[data-act=replay]','[data-act=play]'])
          $(target,$('#controls')).replaceWith($(target,copy));
      }
    }
    const range = $('.track input');
    if (range && document.activeElement !== range) range.value = sampleAt;
    for (const [i,r] of runs.entries()) {
      const count = r.cells.filter(c=> !c.parent || c.begin <= sampleAt).length;
      const before = r.cells.filter(c=>c.chapter < clock).length;
      const transition = (mode!=='compare' && before && count!==before) ? before+' → ' : '';
      const pending = clock < r.start;
      const label = pending ? 'Waiting' : `<b>${transition}${count}</b> ${count === 1?'entry':'entries'}`;
      const el = $('.d'+i+' .amount');
      if (el.innerHTML !== label) el.innerHTML = label;
      if (reduced.matches) $('.d'+i+' .ledger').innerHTML = pending ? '' : ledger(i);
    }
  }

  let hits = [];
  function drawDishes(list, box) {
    hits = [];
    for (const [i,run] of runs.entries()) {
      const dish = $('[data-dish="'+i+'"]'), rect = dish.getBoundingClientRect();
      const w = rect.width/2 - (narrow.matches ? 10 : 18);
      const h = rect.height/2 - (narrow.matches ? 10 : 18);
      const aspect = h/w;
      if (!sim[i] || Math.abs(sim[i].aspect-aspect) > .0001) sim[i] = solver(run,aspect);
      const points = Math.ceil(sampleAt/steps) < run.start ? [] : sim[i].sample(sampleAt);
      const group = points.map(p => ({ ...p, x:rect.left-box.left+rect.width/2+p.x*w,
        y:rect.top-box.top+rect.height/2+p.y*w, r:p.r*w }));
      for (const p of group) {
        p.other = group[p.cell.parent?.index];
        list.push(p);
      }
      hits.push(group);
      const names = $('.labels',dish);
      const ranked = [...group].sort((a,b) => {
        const rank = p => p.cell===choice ? -4 : p.cell===choice?.parent ? -3 :
          p.cell.id===choice?.id ? -2 : p.cell.id==='jurgen-cooper' ? -1 : p.cell.index;
        return rank(a)-rank(b);
      });
      const used = [];
      let labels = '';
      for (const p of ranked) {
        if (p.r<4 || used.length >= (narrow.matches ? (group.length>4?2:3) : 6)) continue;
        const name = source(Math.min(run.stop,Math.ceil(sampleAt/steps))).entities.get(p.cell.id)?.name;
        if (!name || name.length>19) continue;
        const width = 10+name.length*(narrow.matches ? 7.7 : 9);
        const sparse = narrow.matches && group.length <= 3;
        const cx = p.x+box.left-rect.left;
        const separating = group.length===3 && group.some(b=>b.k>0);
        const spread = sparse && p.cell.index && group.length===3 ? Math.sign(cx-rect.width/2)*34
          : !narrow.matches && separating && !p.cell.index ? 57 : 0;
        const x = Math.min(rect.width-width/2, Math.max(width/2, cx+spread));
        const y = p.y+box.top-rect.top;
        const sign = sparse ? (p.cell.index ? -1 : 1) : p.y < rect.top-box.top+rect.height/2 ? -1 : 1;
        const focus = p.cell===choice;
        const offset = group.length<=3 ? (narrow.matches ? 33 : p.r+13) : Math.max(19,p.r*.71);
        for (const dy of [sign*offset,-sign*offset,0]) {
          const ry = Math.min(rect.height-17,Math.max(17,y+dy));
          if (used.some(q => Math.abs(q.y-ry)<29 && Math.abs(q.x-x)<(q.w+width)/2+3)) continue;
          used.push({x,y:ry,w:width});
          const s = 'left:'+x+'px;top:'+ry+'px;--lead:'+Math.hypot(cx-x,y-ry)+'px;--tilt:'+Math.atan2(x-cx,y-ry)+'rad';
          labels += `<span class="tag ${focus?'focus':''}" style="${s}">${link(p.cell.id,name)}</span>`;
          break;
        }
      }
      if (names.innerHTML !== labels) names.innerHTML = labels;
    }
  }
  function lens(list,box,c,at) {
    const el = $('[data-zoom]',screen==='read' ? $('#overlay') : stage()), i = which(c);
    if (!el || i<0 || !el.clientWidth || !sim[i]) return;
    const rect = el.getBoundingClientRect();
    const scene = sim[i].sample(Math.min(c.begin+21,Math.max(c.begin+6,at)));
    const a = scene[c.index], b = scene[c.parent.index];
    if (!a || !b) return;
    const d = Math.hypot(a.x-b.x,a.y-b.y);
    const angle = narrow.matches ? .32 : -.22;
    const scale = Math.min(rect.width/(d+a.r+b.r),rect.height/(2*Math.max(a.r,b.r)+.29*d))*.965;
    const cx = rect.left-box.left+rect.width/2, cy = rect.top-box.top+rect.height/2;
    const project = (p,t) => ({ ...p, x:cx+Math.cos(angle)*t*scale, y:cy+Math.sin(angle)*t*scale, r:p.r*scale });
    const parent = project(b,(d+a.r-b.r)/2);
    parent.k=0;
    const child = project(a,-(d+b.r-a.r)/2);
    child.other = parent;
    list.push(parent,child);
    return { child, parent };
  }
  function connect(view,box) {
    const reading = screen==='read';
    const svg = reading ? $('#read-thread') : $('#thread');
    if (!svg || !view) return;
    const origin = svg.getBoundingClientRect();
    const {child,parent} = view;
    const x = b => b.x+box.left-origin.left, y = b => b.y+box.top-origin.top;
    const edge = $(reading ? '.reader aside' : '#fork').getBoundingClientRect();
    const stop = !reading && hits[which(choice)]?.[choice.index];
    const left = which(choice)===0;
    let lines = '';
    if (stop) {
      const sx=x(stop), sy=y(stop), tx=x(child), ty=y(child);
      const path = narrow.matches
        ? `M${sx} ${sy} C${sx} ${(sy+ty)/2} ${tx} ${(sy+ty)/2} ${tx} ${ty}`
        : `M${sx} ${sy} C${sx} ${ty} ${tx+(left?-90:90)} ${ty} ${tx} ${ty}`;
      lines += `<path class="tether" d="${path}"/><circle cx="${sx}" cy="${sy}" r="5"/>`;
    }
    const matches = $$(reading ? '.reader aside .marked' : '.proofs .marked').filter(a=>a.clientHeight||a.getClientRects().length);
    const marked = pair ? matches.at(-1) : matches[0];
    if (marked) {
      const r = marked.getBoundingClientRect();
      const sx = r.right-origin.left, sy = r.bottom-origin.top;
      const tx = x(parent)+parent.r*.66, ty = y(parent)+parent.r*.66;
      const gutter = edge.right-origin.left+(reading ? 14 : narrow.matches ? -8 : -1);
      // Exit beneath the line of type and follow the outside of the source.
      lines += `<path class="ink" d="M${sx} ${sy} H${gutter-6} Q${gutter} ${sy} ${gutter} ${sy-6}
        V${ty+20} Q${gutter} ${ty+10} ${gutter-10} ${ty+10} H${tx+16} Q${tx+5} ${ty+10} ${tx} ${ty}"/>`;
    }
    svg.innerHTML = lines;
  }
  function render() {
    if (disposed || !runs || !$('#compare')) return;
    const reading = screen==='read';
    if (!reading && screen !== 'compare') return;
    if (!reading) update();
    if (reduced.matches) { $('#art').hidden=true; return; }
    $('#art').hidden=false;
    const box = $('#art').getBoundingClientRect(), list = [];
    if (!reading) drawDishes(list,box);
    if (choice) {
      const at = mode==='compare' || reading ? choice.split : sampleAt;
      const zoom = lens(list,box,choice,at);
      connect(zoom,box);
    }
    if (!paint) paint = surface($('#art'),render);
    paint.paint(box.width,box.height,list);
  }

  function hold(cell, at, kind) {
    sampleAt = Math.round(at);
    mode = kind;
    if (cell) choice = cell;
    pair = mode==='replay' && choice && choice.index>1 && choice.chapter===initial()?.chapter;
  }
  function stop() {
    cancelAnimationFrame(ani);
    route = null;
    gesture = null;
  }
  function runPath(duration, step) {
    stop();
    if (reduced.matches) { step(1); render(); return; }
    route = { duration, step };
    const t = performance.now();
    function frame(now) {
      if (!route || disposed) return;
      const p = clamp((now-t)/duration);
      step(p);
      if (p>=1) route=null;
      else ani = requestAnimationFrame(frame);
      render();
    }
    ani = requestAnimationFrame(frame);
  }
  function seek(at) {
    const tick = Math.max(end(first()),Math.min(end(last()),Math.round(at)));
    const winners = runs.flatMap(r=>r.cells.slice(1)).filter(c=>c.begin <= tick)
      .sort((a,b)=>b.begin-a.begin);
    hold(winners[0] || initial(),tick,'replay');
    if (tick===end(last())) { mode='compare'; pair=false; }
  }
  function replay() {
    const c = choice;
    if (which(c)<0) return;
    const from = end(c.chapter-1);
    const siblings = runs[which(c)].cells.filter(s=>s.chapter===c.chapter);
    const isFork = c.chapter===initial()?.chapter && siblings.length>1;
    const final = isFork ? siblings[1] : c;
    const to = final.split + (isFork ? 1 : 0);
    runPath(1180,p=>{
      const at = Math.round(from+(to-from)*p);
      if (at<final.begin) seek(at);
      else hold(final,at,isFork?'replay':'roll');
    });
  }
  function play() {
    if (route) { stop(); render(); return; }
    const from = sampleAt===end(last()) ? end(first()) : sampleAt;
    const distance = end(last()) - from;
    runPath(Math.min(36000, distance*24),p=>seek(from+p*distance));
  }

  // One unit per citation with a dwell at the neck. The pointer retains its original ID.
  function roll(path,progress,from) {
    const j = Math.max(0,Math.min(path.length-1,Math.ceil(progress-.09)-1));
    const child = path[j];
    const t = ease((progress-j-.09)/.73);
    const begin = j ? path[j-1].split : from;
    hold(child,begin+(child.split-begin)*t,'roll');
  }
  function press(e) {
    if (screen!=='compare' || !e.isPrimary || e.button!==0 || reduced.matches) return;
    const el = e.target.closest('[data-dish],[data-zoom]');
    if (!el) return;
    const box = $('#art').getBoundingClientRect();
    const x = e.clientX-box.left, y=e.clientY-box.top;
    const tag = e.target.closest('[data-read]');
    const p = hits[Number(el.dataset.dish)]?.find(b => tag ? b.cell.id===tag.dataset.read :
      Math.hypot(x-b.x,y-b.y) <= Math.max(b.r,14));
    const c = el.hasAttribute('data-zoom') ? choice : p?.cell;
    if (!c) return;
    e.preventDefault();
    stop();
    gesture = { path:ancestry(c), id:c.id, x:e.clientX, y:e.clientY, start:sampleAt, pointer:e.pointerId, progress:0 };
    main.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (!gesture || gesture.pointer!==e.pointerId || !gesture.path.length) return;
    const g = gesture, dx = e.clientX-g.x, dy=e.clientY-g.y;
    const dist=Math.hypot(dx,dy);
    if (dist<6 && !g.progress) return;
    g.progress = Math.min(g.path.length,dist/(narrow.matches ? 74 : 112));
    roll(g.path,g.progress,g.start);
    render();
  }
  function release(e) {
    if (!gesture || gesture.pointer!==e.pointerId) return;
    const g = gesture;
    gesture=null;
    if (!g.progress) { if (e.type==='pointerup') read(g.id); return; }
    runPath(1050*g.progress,p=>{
      roll(g.path,g.progress*(1-p),g.start);
      if (p===1) hold(g.path[0],g.start,g.start===end(last())?'compare':'roll');
    });
  }

  function show(next,html) {
    stop();
    screen=next;
    $('#compare').hidden=true;
    $('#art').hidden=true;
    const el=$('#overlay');
    el.hidden=false;
    el.innerHTML=html;
    el.scrollTop=0;
  }
  const back = '<button data-act="back">‹ Dishes</button>';
  function results() {
    const parts = $('#search').value.toLowerCase().trim().split(/[^a-z0-9]+/);
    const rows = subjects.filter(e => {
      const words = [e.name,...e.aliases.map(a=>a.name)].join(' ').toLowerCase();
      return parts.every(p=>words.includes(p));
    });
    $('#results').innerHTML = rows.map(e => `<div>
      ${link(e.id,e.name)} ${esc(e.aliases.map(a=>a.name).join(', '))}
      <button data-plant="${esc(e.id)}">Follow</button></div>`).join('') || 'No match yet';
  }
  function find() {
    show('find',`<div class="panel">${back}<h2>Find an entry</h2>
      <input id="search" type="search" placeholder="Name or alias" aria-label="Name or alias" autocomplete="off">
      <div id="results"></div></div>`);
    results();
    $('#search').focus();
  }
  function entries() {
    show('entries',`<div class="panel">${back}<h2>Following wiki links</h2>
      <p>Each entry joins through its first link to a name already present before that chapter.
      Touching cells have no effect. Links show citation order only.</p>
      ${runs.map((r,i)=>`<h3>After ${r.start} through ${r.stop}</h3>${ledger(i,true)}`).join('')}</div>`);
  }
  function read(id,story=false) {
    const e = v.entities.get(id);
    if (!e) return;
    selected = id;
    const own = e.facts.length>0;
    const latest = (own ? e.facts : e.mentions).slice(-2).reverse();
    const { pieces,uncovered } = synopsisFor(e);
    const history = [...pieces,...uncovered].sort((a,b)=>(a.from??a.chapter)-(b.from??b.chapter));
    if (!history.length) history.push(...e.mentions);
    const stamp = f => own ? factLabel(f) : f.chapter+' · Mention under '+esc(source(f.chapter).entities.get(f.about).name);
    const summary = own && latest.length===2 && latest[0].chapter===latest[1].chapter ?
      latest[0].chapter+', facts '+latest.map(f=>f.order+1).join(' and ') : latest.map(f=>stamp(f)).join(' / ');
    const passage = f => `<section><h4>${f.from ? 'Chapters '+f.from+'–'+f.to : stamp(f)}</h4>
      <p>${rich(f,seed)}</p>${corrections(f)}</section>`;
    const empty = `<p>Listed in chapter ${e.intro}. No facts filed yet.</p>`;
    const related = choice && [choice.id,choice.parent.id].includes(id) && which(choice)>=0;
    show('read',`<div class="reader ${story?'story':'latest'} ${related?'linked':''}">
      <div class="read-head"><h1>${esc(e.name)}</h1>
        <button class="pin" data-act="latest">Latest ${summary?' · '+summary:''}</button></div>
      <div class="columns">
        ${related?`<aside><svg id="read-thread" aria-hidden="true"></svg><div class="zoom" data-zoom></div>${proof(choice)}</aside>`:''}
        <div class="recent"><h2>Latest</h2>${latest.map(passage).join('')||empty}
          <button data-plant="${esc(id)}">Follow this entry</button></div>
        <div class="history"><div>${(story?history:history.slice(-1)).map(passage).join('')||empty}</div></div>
      </div>
      <footer>${back}<span>After ${starts[0]} / ${starts[1]}</span>
        <button class="solid" data-act="${story?'latest':'story'}">${story?'Latest':'Story'} ${arrow}</button></footer></div>`);
    if (story) {
      const scroller = $('.history'), latestPiece = $('.history section:last-child');
      if (latestPiece) {
        scroller.scrollTop = latestPiece.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      }
    }
    render();
  }
  function backToDishes() { if (runs) compare(); }
  function tap(e) {
    const a = e.target.closest('[data-read],[data-act],[data-plant],[data-proof],[data-delta]');
    if (!a) return;
    e.preventDefault();
    const { read:id,act,plant:seedId,proof:idx,delta } = a.dataset;
    if (id) { read(id); return; }
    if (seedId) { plant(seedId); return; }
    if (idx) {
      const [i,k]=idx.split(',').map(Number), c=runs[i].cells[k];
      stop();
      hold(c,c.split,'roll');
      compare();
      return;
    }
    if (delta) {
      const i = Number(a.closest('[data-side]').dataset.side);
      adjust(i,options[options.indexOf(starts[i])+Number(delta)]);
      return;
    }
    switch (act) {
      case 'edit': show('edit',chapterForm(m,v.pos)); break;
      case 'find': find(); break;
      case 'back': backToDishes(); break;
      case 'latest': read(selected); break;
      case 'story': read(selected,true); break;
      case 'entries': entries(); break;
      case 'replay': replay(); break;
      case 'play': play(); break;
      case 'catch': adjust(0,choice.chapter-1); break;
      case 'earlier': case 'later':
        stop(); seek(end(Math.ceil(sampleAt/steps)+(act==='later'?1:-1))); render(); break;
      case 'prev':
        stop(); hold(choice.parent,choice.parent.split,'roll'); render(); break;
    }
  }
  function input(e) {
    if (e.target.id==='search') results();
    if (e.target.type==='range') { stop(); seek(Number(e.target.value)); render(); }
    if (e.target.tagName==='SELECT') adjust(Number(e.target.closest('[data-side]').dataset.side), Number(e.target.value));
  }
  function key(e) {
    if (e.key==='Escape') { stop(); backToDishes(); return; }
    if (e.target.matches('select,input')) return;
    if (e.key==='/') { e.preventDefault(); find(); }
    if (screen!=='compare') return;
    if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
      stop(); seek(end(Math.ceil(sampleAt/steps)+(e.key==='ArrowLeft'?-1:1))); render();
    }
  }
  function start(frame) {
    const ex = example(v);
    seed=ex.seed;
    starts=ex.starts;
    arrange();
    main.innerHTML = header+'<div id="compare"></div><div id="overlay" hidden></div><div id="art" aria-hidden="true"></div>';
    if (frame==='2' && initial()) {
      const c = runs[which(initial())].cells.filter(x=>x.chapter===initial().chapter).at(-1);
      seek(c.split+1);
    } else if (frame==='3') {
      const late = runs[0].cells.find(c=>c.id==='jurgen-cooper' && c.parent);
      if (late) roll(ancestry(late),1,sampleAt);
    }
    compare();
    if (frame==='4' && choice) { read(choice.id); read(selected,true); }
    else if (location.hash.startsWith('#/e/')) read(decodeURIComponent(location.hash.slice(4)));
    main.onclick=tap;
    main.oninput=input;
    main.onpointerdown=press;
    main.onpointermove=move;
    main.onpointerup=main.onpointercancel=release;
    window.addEventListener('keydown',key);
    window.addEventListener('resize',render);
    reduced.addEventListener('change',motion);
  }
  function motion() { stop(); if (screen==='read') read(selected,$('.reader').classList.contains('story')); else compare(); }
  function destroy() {
    disposed=true;
    stop();
    paint?.dispose();
    main.onclick=main.oninput=main.onpointerdown=main.onpointermove=main.onpointerup=main.onpointercancel=null;
    window.removeEventListener('keydown',key);
    window.removeEventListener('resize',render);
    reduced.removeEventListener('change',motion);
  }
  return { start, render, destroy };
}

main.addEventListener('submit',e=>{
  e.preventDefault();
  const value=$('#stop').valueAsNumber;
  if (Number.isInteger(value) && e.target.checkValidity()) open(false,value);
});
window.addEventListener('storage',e=>{
  if (!e.key || e.key==='chapterwise:'+sid+':pos') open();
});
open(query.get('frame')==='first');
