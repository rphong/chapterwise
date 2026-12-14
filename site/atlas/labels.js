import { escape, clamp } from "./memory.js";

// Names that follow their lights every frame. Each light has a reach: the distance from which its name may
// show (the most mentioned are named from afar, the rest only up close). Where names would collide the more
// important one keeps its place; a shown name that is crowded out disappears at once (it is never covered),
// and a newcomer only fades in where there is room. Names fade out as their lights pass behind the lens.
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const overlaps = (a, b, pad) => a[0] < b[0] + b[2] + pad && a[0] + a[2] + pad > b[0] && a[1] < b[1] + b[3] + pad && a[1] + a[3] + pad > b[1];
// Does the segment p-q pass through the box [x, y, w, h]? (Liang-Barsky clipping.)
function crosses([x, y, w, h], p, q) {
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  for (const [d, e] of [[-dx, p[0] - x], [dx, x + w - p[0]], [-dy, p[1] - y], [dy, y + h - p[1]]]) {
    if (!d) { if (e < 0) return false; continue; }
    const r = e / d;
    if (d < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

// Names let pointers through (so a drag that starts on a name still pans); the scene asks at() which name lies
// under the pointer. They stay buttons for the keyboard.
export function makeLabels(root, { pick }) {
  const pool = new Map();
  // keep: a light whose name is hidden while its preview shows still owns the spot where its name was.
  function at(x, y, keep = null) {
    for (const L of pool.values()) {
      if ((!L.shown || L.alpha < 0.3) && L.id !== keep) continue;
      if (!Number.isFinite(L.x)) continue;
      if (x >= L.x - 4 && x <= L.x + L.w + 4 && y >= L.y - 3 && y <= L.y + L.h + 3) return L.id;
    }
    return null;
  }
  // The name under a point among ids, each answering over at least size px each way around its letters; where
  // two answer, the one whose letters are nearer. keep: as for at().
  function near(x, y, ids, keep = null, size = 44) {
    let best = null, gap = Infinity;
    for (const id of ids) {
      const L = pool.get(id);
      if (!L || ((!L.shown || L.alpha < 0.3) && L.id !== keep) || !Number.isFinite(L.x)) continue;
      const px = Math.max(4, (size - L.w) / 2), py = Math.max(3, (size - L.h) / 2);
      if (x < L.x - px || x > L.x + L.w + px || y < L.y - py || y > L.y + L.h + py) continue;
      const d = Math.hypot(Math.max(L.x - x, 0, x - L.x - L.w), Math.max(L.y - y, 0, y - L.y - L.h));
      if (d < gap) { gap = d; best = id; }
    }
    return best;
  }
  function element(id) {
    let L = pool.get(id);
    if (!L) {
      const el = document.createElement("button");
      el.className = "name";
      el.dataset.id = id;
      el.style.opacity = "0";
      el.onclick = () => pick(id);
      root.append(el);
      L = { el, id, alpha: 0, side: 0, text: "", w: 0, h: 0, x: NaN, y: NaN, shown: false, big: false };
      pool.set(id, L);
    }
    return L;
  }
  function content(L, name, caption, big, major) {
    const text = name + "|" + caption + "|" + big + "|" + major;
    if (L.text === text) return;
    L.text = text;
    L.el.innerHTML = "<b>" + escape(name) + "</b>" + (caption ? "<i>" + escape(caption) + "</i>" : "");
    L.el.classList.toggle("big", big);
    L.el.classList.toggle("major", major && !big);
    L.el.style.display = "";
    L.w = L.el.offsetWidth; L.h = L.el.offsetHeight;
  }
  function hide(L) {
    if (L.alpha !== 0 || L.el.style.visibility !== "hidden") { L.alpha = 0; L.el.style.opacity = "0"; L.el.style.visibility = "hidden"; }
    L.shown = false;
  }
  function clear() { for (const L of pool.values()) L.el.remove(); pool.clear(); }

  // view: {cam, w, h, project, lights: [{id, p, imp, reach, name, caption}], forced: Map id -> {bonus, caption, big},
  //        obstacles: [[x, y, w, h]], skip: Set, dt, limit, instant}
  function update(view) {
    const { w, h, dt, limit, instant } = view;
    const cands = [];
    for (const L of view.lights) {
      const f = view.forced.get(L.id);
      if (view.skip.has(L.id)) continue;
      const q = view.project(L.p);
      if (!q) continue;
      const d = q[2];
      if (d < 0.3 || (!f && d > L.reach * 1.12)) continue;
      if (q[0] < -60 || q[0] > w + 60 || q[1] < -40 || q[1] > h + 40) continue;
      const near = f ? 1 : smooth(L.reach * 1.12, L.reach * 0.92, d);
      const fade = smooth(0.3, 0.78, d) * near * (L.appear ?? 1) * Math.pow(f?.alpha ?? 1, .45);
      if (fade < 0.02) continue;
      const was = !f?.cast && pool.get(L.id)?.shown ? 0.35 : 0;
      const prio = L.imp * (1.2 + clamp(L.reach / d - 1, 0, 2)) + was + (f?.bonus ?? 0);
      cands.push({ L, q, fade, prio, f });
    }
    cands.sort((a, b) => b.prio - a.prio || (a.L.id < b.L.id ? -1 : 1));
    const placed = [];
    const taken = new Set();
    // A name never sits on a more important light, so those stay easy to point at; a lesser light may end up
    // under a greater name (the name then answers for it until the eye comes closer).
    const dots = [];
    for (const { f, q } of cands) {
      if (!f?.cast || f.alpha < .12) continue;
      const r = f.big ? (f.phone ? 34 : 52) : (f.phone ? 16 : 24);
      dots.push([q[0] - r, q[1] - r, 2*r, 2*r]);
    }
    const blocked = (r, pad) => r[0] < 6 || r[1] < 6 || r[0] + r[2] > w - 6 || r[1] + r[3] > h - 6 ||
      view.obstacles.some((o) => overlaps(r, o, pad)) || placed.some((o) => overlaps(r, o, pad)) ||
      dots.some((o) => overlaps(r, o, 0));
    // A name in the recap never disappears for want of room. Each name has twenty
    // spots around its star. Another name or a star costs most, then a tie through
    // the letters, then distance from the usual side. Last frame's spot gets a small
    // credit, so names do not flicker while the page scrolls. The lead's name goes
    // first; try its three cheapest spots and keep the arrangement that costs least.
    const lines = view.lines ?? [];
    const gapOf = (f) => f.big ? (f.phone ? 50 : 72) : (f.phone ? 24 : 35);
    function spotsOf(c, L) {
      const [x, y] = c.q, gap = gapOf(c.f), { w: lw, h: lh } = L;
      const top = !c.f.big && y < h * (c.f.phone ? .2 : .38), side = gap * .78, spots = [];
      [0, -.3, .3, -.5, .5].forEach((dx, k) => {
        const sx = clamp(x - lw / 2 + dx * lw, 8, w - lw - 8);
        spots.push([sx, y + gap, k + (top ? 3 : 0)], [sx, y - gap - lh, k + (top ? 0 : 3)]);
      });
      [0, -.7, .7].forEach((dy, k) => {
        spots.push([x + side, y - lh / 2 + dy * lh, 4 + k], [x - side - lw, y - lh / 2 + dy * lh, 4 + k]);
      });
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        spots.push([sx > 0 ? x + side : x - side - lw, sy > 0 ? y + side : y - side - lh, 6]);
      }
      return spots.map(([sx, sy, rank], i) => {
        const r = [sx, sy, lw, lh];
        if (sx < 6 || sy < 6 || sx + lw > w - 6 || sy + lh > h - 6) return null;
        let cost = rank * 3 - (i === L.spot ? 8 : 0);
        if (view.obstacles.some((o) => overlaps(r, o, 4))) cost += 2000;
        for (const o of dots) if (overlaps(r, o, 0)) cost += 400;
        const box = [sx - 3, sy - 2, lw + 6, lh + 4];
        for (const line of lines) {
          for (let j = 1; j < line.length; j++) if (crosses(box, line[j - 1], line[j])) { cost += 60; break; }
        }
        return { r, cost, i };
      }).filter(Boolean);
    }
    function cheapest(options, taken) {
      let best = null;
      for (const o of options) {
        const cost = o.cost + (taken.some((p) => overlaps(o.r, p, 4)) ? 1000 : 0);
        if (!best || cost < best.cost) best = { ...o, cost };
      }
      return best;
    }
    const plan = new Map();
    const cast = cands.filter((c) => c.f?.cast).slice(0, limit);
    if (cast.length) {
      const options = cast.map((c) => {
        const L = element(c.L.id);
        content(L, c.L.name, c.f.caption ?? c.L.caption, !!c.f.big, c.L.imp >= 0.92);
        return spotsOf(c, L);
      });
      let best = null;
      for (const first of [...options[0]].sort((a, b) => a.cost - b.cost).slice(0, 3)) {
        const taken = [first.r], picks = [first];
        let total = first.cost;
        for (const list of options.slice(1)) {
          const pick = cheapest(list, taken);
          picks.push(pick);
          total += pick ? pick.cost : 5000;
          if (pick) taken.push(pick.r);
        }
        if (!best || total < best.total) best = { total, picks };
      }
      cast.forEach((c, k) => {
        const pick = best?.picks[k], L = pool.get(c.L.id);
        if (!pick || (pick.cost >= 1000 && c.f.alpha < .5)) return;
        L.spot = pick.i;
        plan.set(c.L.id, pick.r);
      });
    }
    let count = 0;
    for (const c of cands.slice(0, 96)) {
      if (count >= limit) break;
      const L = element(c.L.id);
      content(L, c.L.name, c.f?.caption ?? c.L.caption, !!c.f?.big, c.L.imp >= 0.92);
      const gap = c.f?.cast ? gapOf(c.f) : 10;
      const [x, y] = c.q;
      let rect = null;
      if (c.f?.cast) rect = plan.get(c.L.id) ?? null;
      else {
        const sides = [
          [x - L.w / 2, y + gap], [x - L.w / 2, y - gap - L.h],
          [x + gap, y - L.h / 2], [x - gap - L.w, y - L.h / 2],
        ];
        const order = [L.side, 0, 1, 2, 3].filter((s, i, a) => a.indexOf(s) === i);
        const pad = L.shown ? 3 : 9;
        for (const s of order) {
          const r = [sides[s][0], sides[s][1], L.w, L.h];
          if (!blocked(r, pad)) { rect = r; L.side = s; break; }
        }
      }
      dots.push([x - 7, y - 7, 14, 14]);
      if (!rect) { if (L.shown) hide(L); continue; }
      placed.push(rect);
      taken.add(L.id);
      count++;
      const target = c.fade;
      L.alpha = instant ? target : target > L.alpha ? Math.min(target, L.alpha + dt / 0.2) : Math.max(target, L.alpha - dt / 0.12);
      L.shown = L.alpha > 0.01;
      const X = Math.round(rect[0] * 2) / 2, Y = Math.round(rect[1] * 2) / 2;
      if (X !== L.x || Y !== L.y) { L.x = X; L.y = Y; L.el.style.transform = `translate3d(${X}px,${Y}px,0)`; }
      L.el.style.visibility = "visible";
      L.el.style.opacity = L.alpha.toFixed(3);
      const hot = view.hot === L.id;
      if (hot !== L.hot) { L.hot = hot; L.el.classList.toggle("hot", hot); }
    }
    for (const L of pool.values()) if (!taken.has(L.id) && (L.shown || L.el.style.visibility !== "hidden")) hide(L);
    return placed;
  }
  return { update, clear, pool, at, near };
}
