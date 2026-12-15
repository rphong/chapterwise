import { href } from "../core/routes.js";
import { date, clamp, mix, ease } from "./memory.js";
import { storyboard } from "./story.js";
import { framing, transition, highlight } from "./chart.js";
import { loadStretch, planRange } from "./range.js";

const $ = id => document.getElementById(id);
const main = document.querySelector("main");
const text = (tag, value) => {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
};

function section(piece, view, waiting = false) {
  const el = document.createElement("section");
  const { from, to, kind } = piece;
  el.className = kind;
  Object.assign(el.dataset, { from, to });
  let p = document.createElement("p");
  el.append(text("h2", date(from, to)), p);
  const anchors = [];
  if (waiting) el.setAttribute("aria-busy", "true");
  const parts = waiting || kind === "gap" ? [{ piece, chapter: from, ids: [], links: [], roles: new Map(),
    mentions: [], text: waiting ? "…" : "No recap yet." }] : storyboard([piece], view);
  for (const part of parts) {
    const span = document.createElement("span");
    span.dataset.anchor = "";
    let offset = 0;
    for (const { start, end, id } of part.mentions) {
      const link = text("a", part.text.slice(start, end));
      link.href = href.entity(id);
      link.dataset.id = id;
      span.append(part.text.slice(offset, start), link);
      offset = end;
    }
    span.append(part.text.slice(offset));
    if (anchors.length && part.paragraphStart) {
      p = document.createElement("p");
      el.append(p);
    } else if (anchors.length) p.append(" ");
    p.append(span);
    anchors.push({ ...part, span });
  }
  return { el, anchors };
}

export function makeFlight({ cam, scene, refresh, preview, choose, invalidate, ready }) {
  let active = null;
  const ranges = $("ranges"), from = $("from"), to = $("to"), passage = $("passage");
  const first = (b, last) => b.dataset.back === "all" ? 1 : Math.max(1, last - Number(b.dataset.back) + 1);
  function open() {
    const last = scene().sky.view.pos;
    preview(null);
    from.min = to.min = 1;
    from.max = to.max = last;
    from.value = active?.lo ?? Math.max(1, last - 49);
    to.value = active?.hi ?? last;
    $("range-error").textContent = "";
    for (const b of ranges.querySelectorAll("[data-back]")) {
      b.querySelector("i").textContent = first(b, last) + "–" + last;
    }
    ranges.showModal();
  }

  function clearSpot() {
    if (!active.spot) return;
    const { positions, world } = scene(), id = active.spot.dataset.id;
    const p = positions.get(id), home = world.lights.get(id).p;
    for (let k = 0; k < 3; k++) p[k] = home[k];
    active.spot.remove();
    active.spot = null;
  }

  function restore() {
    clearSpot();
    if (!active.pair) return;
    const { positions, world } = scene();
    for (const id of active.pair.ids) {
      const p = positions.get(id), home = world.lights.get(id).p;
      for (let k = 0; k < 3; k++) p[k] = home[k];
    }
    active.pair.remove();
    active.pair = null;
  }

  function exit(returnHome = true) {
    if (!active) return;
    active.abort.abort();
    preview(null);
    restore();
    const origin = active.origin;
    active = null;
    delete main.dataset.tour;
    $("flight").hidden = true;
    for (const id of ["paths", "passage", "range", "line", "marks", "decades"]) $(id).replaceChildren();
    cam.stop();
    if (returnHome) cam.set(origin);
    refresh();
    if (returnHome) $("begin").focus({ preventScroll: true });
  }

  // The words determine the distances, including after a reflow. Only
  // measure when the column changes. Scroll uses the cached coordinates.
  function layout() {
    const a = active;
    // The reading line is measured at its own place, without the glide that follow() adds.
    $("line").style.removeProperty("--glide");
    a.down = 0;
    const line = $("line").getBoundingClientRect();
    a.focus = line.top + line.height / 2 - passage.getBoundingClientRect().top;
    a.height = passage.clientHeight;
    const top = passage.firstElementChild.getBoundingClientRect().top;
    a.points = a.slots.flatMap(row => row.sections.flatMap(s => s.anchors));
    for (const point of a.points) {
      const rect = point.span.getBoundingClientRect();
      point.y = rect.top + rect.height / 2 - top;
    }
    const start = a.points[0], end = a.points.at(-1);
    const before = Math.max(28, a.focus - start.y);
    const bottom = passage.lastElementChild.getBoundingClientRect().bottom - top;
    // Padding enough to scroll the last passage up to the reading line would leave most of the column blank
    // at the end. The column ends below the last passage instead, and the reading line goes down to meet it
    // (see glide()), by at most half the scroll so that the first passage still starts at the line.
    const full = Math.max(0, a.height - a.focus - (bottom - end.y)), natural = end.y + before - a.focus;
    passage.style.paddingTop = before + "px";
    passage.style.paddingBottom = full - Math.max(0, Math.min(full, natural / 2)) + "px";
    for (const point of a.points) point.y += before - a.focus;
    for (const row of a.slots) {
      if (row.promise || !row.sections.length) continue;
      const r = row.sections[0].el.getBoundingClientRect();
      row.top = r.top - top + before - a.focus;
      row.bottom = row.top + r.height;
    }
    start.y = 0;
    a.max = passage.scrollHeight - a.height;
    a.glide = Math.max(0, natural - a.max);
    a.ramp = Math.min(a.height, a.max);
    end.y = a.max + a.glide;
    const ticks = [];
    let prev = -Infinity;
    for (const point of a.points) {
      if (point.chapter === ticks.at(-1)?.chapter || point.y - prev < 46) continue;
      const mark = text("i", point.chapter);
      mark.style.top = (point.y + a.focus) + "px";
      ticks.push({ mark, chapter: point.chapter, y: point.y });
      prev = point.y;
    }
    a.ticks = ticks;
    $("marks").replaceChildren(...ticks.map(t => t.mark));
    a.through = $("through").clientWidth - 8;
  }

  // The header line runs from the first chapter of the range to the last.
  function scale(a) {
    const through = $("through");
    through.setAttribute("aria-valuemin", a.lo);
    through.setAttribute("aria-valuemax", a.hi);
    const span = a.hi - a.lo, step = span <= 60 ? 10 : span <= 200 ? 50 : 100, marks = [];
    for (let c = Math.ceil((a.lo + 1) / step) * step; c < a.hi; c += step) {
      const mark = document.createElement("i");
      mark.style.left = (100 * (c - a.lo) / span).toFixed(2) + "%";
      marks.push(mark);
    }
    $("decades").replaceChildren(...marks);
  }
  // The scroll position where the reading line meets a chapter.
  function seek(a, chapter) {
    const i = a.points.findIndex(p => p.chapter >= chapter);
    if (i <= 0) return i ? a.max : 0;
    const p = a.points[i - 1], q = a.points[i];
    return scrollFor(a, mix(p.y, q.y, clamp((chapter - p.chapter) / Math.max(1e-6, q.chapter - p.chapter))));
  }

  // How far below its own place the reading line sits at a scroll position: nothing until the last screen of
  // scrolling, then easing down to meet the last passage at the end of the column. The text under the line
  // is at y + glide(a, y), the position the passages are placed by.
  function glide(a, y) {
    return a.glide > 0 && a.ramp > 0 ? a.glide * ease((y - (a.max - a.ramp)) / a.ramp) : 0;
  }
  // The scroll position that brings the reading line to a passage position y.
  function scrollFor(a, y) {
    if (!(a.glide > 0) || y <= a.max - a.ramp) return y;
    if (y >= a.max + a.glide) return a.max;
    let lo = a.max - a.ramp, hi = a.max;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (m + glide(a, m) < y) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }

  function pose(point) {
    if (point.cast) return point;
    const { sky, world, view } = scene();
    point.age = sky.ages.get(point.chapter);
    return Object.assign(point, framing(point, world, cam, view));
  }

  // The two passages around a position of the reading line and how far it is between them.
  function between(a, y) {
    const right = a.points.findIndex(p => p.y > y);
    const i = right === -1 ? a.points.length - 1 : Math.max(0, right - 1);
    const left = a.points[i], next = a.points[i + 1] ?? left;
    return { left, next, t: left === next ? 0 : clamp((y - left.y) / (next.y - left.y)) };
  }

  // The rail and the header line move with the text exactly. The chart is a
  // function of its own position, which follows the scroll with a damped lag
  // (time constant 25 ms, so under 0.3% is left after 150 ms). A jump of more
  // than a screen is not animated.
  function follow(snap = false) {
    const a = active;
    if (!a) return;
    const scrolled = passage.scrollTop, down = glide(a, scrolled), y = scrolled + down;
    if (down !== a.down) {
      $("line").style.setProperty("--glide", down.toFixed(1) + "px");
      a.down = down;
    }
    const { left, next, t } = between(a, y);
    a.anchor = t < .5 ? left : next;
    const exact = mix(left.chapter, next.chapter, t), chapter = Math.round(exact);
    a.exact = exact;
    if (a.chapter !== chapter) {
      $("line").textContent = chapter;
      $("through").setAttribute("aria-valuenow", chapter);
      a.chapter = chapter;
    }
    const along = a.hi > a.lo ? clamp((exact - a.lo) / (a.hi - a.lo)) : 1;
    $("through").style.setProperty("--x", (along * a.through).toFixed(1) + "px");
    for (const tick of a.ticks) {
      tick.mark.hidden = tick.chapter === chapter || Math.abs(tick.y - y) < 34;
    }
    $("marks").style.transform = `translateY(${-scrolled}px)`;
    // A chart that went on to the nearer passage stays there while the reader scrolls on towards it. Scrolling
    // back hands it to the scroll within 40 px, or within the 30% of the way that a passage holds the chart
    // when the two passages are closer, so the hand-back ends before the other passage.
    const back = Math.max(1, Math.min(40, .3 * (next.y - left.y))), dy = y - (a.goal ?? y);
    if (a.toward ? dy < 0 : dy > 0) a.settle = Math.max(0, a.settle - Math.abs(dy) / back);
    a.goal = y;
    if (snap || a.shown === undefined || Math.abs(y - a.shown) > a.height) {
      a.shown = y;
      render();
    }
  }

  function render() {
    const a = active;
    const span = between(a, a.shown);
    const left = pose(span.left), next = pose(span.next);
    const { positions, view, sky, previewId } = scene();
    const changed = a.pair?.reduced !== cam.reduced || a.pair?.a !== left || a.pair?.b !== next;
    if (changed) {
      restore();
      a.pair = transition($("paths"), left, next, positions, cam, view, sky);
      a.settle = 0;
    }
    clearSpot();
    a.stop = a.pair.show(span.t, previewId, ease(a.settle), a.toward);
    if (previewId) a.spot = highlight($("paths"), previewId, a.stop, positions, cam, view);
    // The names of the passage on the chart are lit in the text too, in step with their stars.
    const lit = new Map([[left.span, left === next ? 1 : a.stop.fade[0]]]);
    if (next !== left) lit.set(next.span, a.stop.fade[1]);
    for (const span of a.lit ?? []) if (!lit.has(span)) span.style.removeProperty("--lit");
    for (const [span, value] of lit) span.style.setProperty("--lit", value.toFixed(3));
    a.lit = [...lit.keys()];
    invalidate(changed);
  }

  function step(dt) {
    const a = active;
    if (!a || a.shown === undefined) return;
    if (a.shown !== a.goal) {
      a.shown += (a.goal - a.shown) * (1 - Math.exp(-dt / .025));
      if (Math.abs(a.goal - a.shown) < .5) a.shown = a.goal;
      a.scrolled = performance.now();
      render();
      return;
    }
    // Left at rest inside a hand-over, the chart goes on to the nearer passage, 250 ms after the scroll stops
    // and over 300 ms (at once with reduced motion), so it never rests empty. Left at rest where one passage
    // holds the chart, it finishes any settling still under way towards that passage. The paper stays put.
    const raw = a.stop?.raw;
    if (raw === undefined || performance.now() - a.scrolled < 250) return;
    if (raw > 0 && raw < 1) {
      if (a.settle >= 1) return;
      if (!a.settle) a.toward = Math.round(raw);
      a.settle = cam.reduced ? 1 : Math.min(1, a.settle + dt / .3);
    } else {
      if (!a.settle) return;
      a.settle = cam.reduced ? 0 : Math.max(0, a.settle - dt / .3);
    }
    render();
  }

  // A small look-ahead, also when the reader grabs the scrollbar. Replacing
  // estimates above the line must leave the same words under it.
  async function load(row) {
    if (row.promise) return row.promise;
    const a = active, { sky, wiki } = scene();
    row.promise = loadStretch(wiki, row.slot, a.abort.signal).then(pieces => {
      if (active !== a) return;
      const anchor = a.anchor;
      const offset = passage.scrollTop - anchor.y;
      const atEnd = passage.scrollTop > 0 && passage.scrollTop >= a.max - 1;
      const sections = pieces.map(piece => section(piece, sky.view));
      row.sections[0].el.replaceWith(...sections.map(s => s.el));
      row.sections = sections;
      layout();
      // After a press on the header line, the chapter pressed stays at the reading line while the stretches
      // around it load, until the reader scrolls.
      if (a.sought !== undefined) { passage.scrollTop = seek(a, a.sought); a.soughtTop = passage.scrollTop; }
      else if (atEnd) passage.scrollTop = a.max;
      else if (anchor.span.isConnected && passage.scrollTop > 0) passage.scrollTop = anchor.y + offset;
      follow(true);
    }).catch(error => {
      if (active !== a) return;
      const el = row.sections[0].el;
      el.removeAttribute("aria-busy");
      el.querySelector("[data-anchor]").textContent = "Recap unavailable.";
      layout();
      follow(true);
      console.error(error);
    });
    return row.promise;
  }

  function ahead() {
    const a = active;
    if (!a) return;
    const y = passage.scrollTop;
    const candidates = a.slots.filter(row => !row.promise && row.sections.length)
      .map(row => ({ row, distance: clamp(y, row.top, row.bottom) - y }))
      .filter(({ distance }) => distance > -a.height * 2 && distance < a.height * 2.5)
      .sort((x, y) => Math.abs(x.distance) - Math.abs(y.distance));
    for (const { row } of candidates) load(row);
  }

  // The reader's place: the passage at the reading line, by its stretch and order, and how far past it.
  function place() {
    const a = active;
    if (!a?.anchor) return null;
    const row = a.slots.findIndex(r => r.sections.some(s => s.anchors.includes(a.anchor)));
    if (row < 0) return null;
    const index = a.slots[row].sections.flatMap(s => s.anchors).indexOf(a.anchor);
    return { lo: a.lo, hi: a.hi, row, index, offset: passage.scrollTop - a.anchor.y, origin: a.origin };
  }

  // at: a place from place(), to open the recap where the reader left it.
  async function start(lo, hi, frame = 0, at = null) {
    const { sky, book } = scene();
    if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo > hi || hi > sky.view.pos || lo < 1) {
      $("range-error").textContent = "Check the chapter range.";
      return;
    }
    if (ranges.open) ranges.close();
    if (active) exit();
    ready();
    preview(null);
    cam.held.clear();
    cam.stop();
    const slots = planRange(book, lo, hi).map(slot => ({
      slot, sections: [section(slot, sky.view, slot.kind !== "gap")],
      promise: slot.kind === "gap" ? Promise.resolve() : null,
    }));
    const a = active = { lo, hi, slots, abort: new AbortController(), origin: at?.origin ?? cam.pose(), settle: 0, toward: 0 };
    $("range").textContent = lo === hi ? lo : lo + "–" + hi;
    main.dataset.tour = "reading";
    $("flight").hidden = false;
    scale(a);
    passage.replaceChildren(...slots.map(r => r.sections[0].el));
    passage.scrollTop = 0;
    layout();
    follow(true);
    refresh();
    passage.focus({ preventScroll: true });
    if (at && slots[at.row]) {
      // The stretches come from the cache, so the column is back in place before the next frame.
      await Promise.all(slots.slice(Math.max(0, at.row - 1), at.row + 2).map(load));
      if (a !== active) return;
      const point = slots[at.row].sections.flatMap(s => s.anchors)[at.index];
      if (point) passage.scrollTop = point.y + at.offset;
      follow(true);
    }
    if (frame >= 3) {
      const n = frame === 5 ? hi : frame === 4 ? Math.round(hi * .75) : Math.round((lo + hi) / 2);
      const index = slots.findIndex(r => r.slot.to >= n);
      await Promise.all(slots.slice(Math.max(0, index - 1), index + 2).map(load));
      if (a !== active) return;
      const points = slots[index].sections.flatMap(s => s.anchors);
      const k = Math.floor(points.length / 2);
      if (frame === 5) passage.scrollTop = a.max;
      else if (points.length) passage.scrollTop = scrollFor(a, frame === 3 && k ? (points[k - 1].y + points[k].y) / 2 : points[k].y);
      follow(true);
    }
    ahead();
    if (frame) await Promise.all(slots.map(r => r.promise));
  }

  function bind() {
    $("begin").onclick = $("change").onclick = open;
    $("cancel-range").onclick = () => ranges.close();
    $("span").onsubmit = e => { e.preventDefault(); start(from.valueAsNumber, to.valueAsNumber); };
    for (const b of ranges.querySelectorAll("[data-back]")) b.onclick = () => {
      const last = scene().sky.view.pos;
      start(first(b, last), last);
    };
    $("leave").onclick = () => exit();
    // Press or drag along the header line to move the reading line to that chapter.
    const through = $("through");
    let held = null;
    const goTo = (a, chapter) => {
      a.sought = chapter;
      passage.scrollTop = seek(a, chapter);
      a.soughtTop = passage.scrollTop;
    };
    const go = e => {
      const r = through.getBoundingClientRect(), a = active;
      if (!a || !r.width) return;
      goTo(a, a.lo + clamp((e.clientX - r.left - 4) / (r.width - 8)) * (a.hi - a.lo));
    };
    through.onpointerdown = e => {
      if (!active) return;
      held = e.pointerId;
      through.setPointerCapture(e.pointerId);
      go(e);
    };
    through.onpointermove = e => { if (held === e.pointerId) go(e); };
    through.onpointerup = through.onpointercancel = e => { if (held === e.pointerId) held = null; };
    // From the keyboard: a chapter per arrow key, ten per page key, and the home and end keys for the ends.
    through.onkeydown = e => {
      const a = active, step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
      if (!a || (!step && e.key !== "Home" && e.key !== "End")) return;
      e.preventDefault();
      if (step) goTo(a, clamp(Math.round(a.exact) + step, a.lo, a.hi));
      else { a.sought = undefined; passage.scrollTop = e.key === "Home" ? 0 : a.max; }
    };
    passage.addEventListener("scroll", () => {
      if (!active) return;
      // A scroll the page did not make itself ends the wait for a chapter pressed on the header line.
      if (active.sought !== undefined && Math.abs(passage.scrollTop - active.soughtTop) > 1) active.sought = undefined;
      active.scrolled = performance.now();
      preview(null);
      follow();
      ahead();
    }, { passive: true });
    let pointer;
    passage.onpointerdown = e => { pointer = e.pointerType; };
    passage.onpointerover = e => {
      const link = e.target.closest("a");
      if (link && e.pointerType === "mouse") preview(link.dataset.id, "mouse");
    };
    passage.onpointerout = e => {
      if (e.pointerType === "mouse" && e.target.closest("a")) preview(null);
    };
    passage.onclick = e => {
      const link = e.target.closest("a");
      if (!link) { if (e.target !== passage) preview(null); return; }
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const id = link.dataset.id;
      if (e.detail && (e.pointerType || pointer) === "touch" && scene().previewId !== id) preview(id, "touch");
      else choose(id);
    };
  }

  // A function giving how strongly the column's paper covers a box [x, y, w, h] on the page where the box comes
  // nearest the column, from 0 (clear) to 1 (opaque), or null. The paper (#flight::before in flight.css) fades
  // out past the column, to the right on wide screens and upwards on the phone, and a name under it reads pale.
  // Read from the gradient as the page computes it, again only when the column or the window changes size.
  let paperKey = "", paperAt = null;
  function paper() {
    const el = $("flight"), r = el.getBoundingClientRect();
    const key = [r.left, r.top, r.width, r.height, innerWidth, innerHeight].join();
    if (key === paperKey) return paperAt;
    paperKey = key;
    paperAt = null;
    const css = getComputedStyle(el, "::before"), px = v => Number.parseFloat(v) || 0;
    const g = css.backgroundImage.match(/^linear-gradient\((?:(\d+)deg|to (\w+)), (.*)\)$/);
    const angle = g && (g[1] !== undefined ? +g[1] : { top: 0, right: 90 }[g[2]]);
    if (angle !== 0 && angle !== 90) return null;
    const stops = g[3].split(/,(?![^(]*\))/).map((s, i) => {
      const m = s.trim().match(/^(rgba?\([^)]*\)|transparent)(?: ([\d.]+)%)?$/);
      if (!m) return [NaN, NaN];
      const alpha = m[1] === "transparent" ? 0 : m[1].startsWith("rgba") ? +m[1].split(",")[3].slice(0, -1) : 1;
      return [m[2] !== undefined ? +m[2] / 100 : i ? 1 : 0, alpha];
    });
    if (!stops.flat().every(Number.isFinite)) return null;
    const x0 = r.left + px(css.left), y0 = r.top + px(css.top), x1 = r.right - px(css.right), y1 = r.bottom - px(css.bottom);
    paperAt = ([x, y, w, h]) => {
      if (x > x1 || x + w < x0 || y > y1 || y + h < y0) return 0;
      // How far the box's nearest edge is from the opaque side: the left on wide screens, the bottom on the phone.
      const p = clamp(angle === 90 ? (x - x0) / (x1 - x0) : (y1 - y - h) / (y1 - y0), 0, 1);
      let a = stops[0][1];
      for (let i = 1; i < stops.length && p > stops[i - 1][0]; i++) {
        const [s, u] = stops[i - 1], [t, v] = stops[i];
        a = p >= t ? v : u + (v - u) * (p - s) / (t - s);
      }
      return a;
    };
    return paperAt;
  }

  return { bind, start, exit, place, paper, get stop() { return active?.stop; },
    // For the tests: each passage's chapter and the scroll position that brings it to the reading line.
    anchors: () => active?.points.map(({ y, chapter }) => ({ y: scrollFor(active, y), chapter })) ?? [],
    get scrolling() { return active && !cam.reduced && performance.now() - active.scrolled < 145; },
    // How far the reading line is through the hand-over, whatever the chart has settled to.
    get fraction() { return active?.stop?.raw; },
    step,
    // Where the camera is going: the framing at the scroll position itself.
    aim() {
      const a = active;
      if (!a?.points || a.goal === undefined || cam.reduced) return null;
      const { left, next, t } = between(a, a.goal), p = pose(left).goal, q = pose(next).goal;
      return { x: mix(p.x, q.x, t), y: mix(p.y, q.y, t), z: mix(p.z, q.z, t) };
    },
    focus() { if (active?.shown !== undefined) render(); },
    resetRange() {
      for (const el of [from, to]) el.min = el.max = el.value = "";
      for (const el of ranges.querySelectorAll("[data-back] i")) el.replaceChildren();
      $("range-error").replaceChildren();
    },
    resize() {
      if (!active) return;
      const anchor = active.anchor;
      restore();
      for (const p of active.points) p.cast = null;
      layout();
      passage.scrollTop = scrollFor(active, anchor.y);
      follow(true);
      ahead();
    } };
}
