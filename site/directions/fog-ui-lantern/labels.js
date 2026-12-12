import { escape, clamp } from "./memory.js";

// Names that follow their lights every frame. Each light has a reach: the distance from which its name may
// show (the most mentioned are named from afar, the rest only up close). Where names would collide the more
// important one keeps its place; a shown name that is crowded out disappears at once (it is never covered),
// and a newcomer only fades in where there is room. Names fade out as their lights pass behind the lens.
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const overlaps = (a, b, pad) => a[0] < b[0] + b[2] + pad && a[0] + a[2] + pad > b[0] && a[1] < b[1] + b[3] + pad && a[1] + a[3] + pad > b[1];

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
  function content(L, name, caption, big, major, lit) {
    // The caption is always laid out (so a name does not jump when the lamp reaches it); CSS shows it only lit.
    if (lit !== L.lit) { L.lit = lit; L.el.classList.toggle("lit", lit); }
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
  //        obstacles: [[x, y, w, h]], skip: Set, dt, limit, instant, lamp: {x, y, r} | null}
  // Inside the lamp's pool every light is named, however small or deep, and its name is lit; outside it only
  // the lights whose reach covers the distance are named, unlit.
  function update(view) {
    const { w, h, dt, instant, lamp } = view;
    const limit = view.limit + (lamp ? 6 : 0);
    const cands = [];
    for (const L of view.lights) {
      const f = view.forced.get(L.id);
      if (view.skip.has(L.id)) continue;
      const q = view.project(L.p);
      if (!q) continue;
      const d = q[2];
      const glow = lamp ? smooth(lamp.r, lamp.r * 0.6, Math.hypot(q[0] - lamp.x, q[1] - lamp.y)) : 0;
      if (d < 0.3 || (!f && d > L.reach * 1.12 && glow < 0.02)) continue;
      if (q[0] < -60 || q[0] > w + 60 || q[1] < -40 || q[1] > h + 40) continue;
      const near = f ? 1 : Math.max(glow, smooth(L.reach * 1.12, L.reach * 0.92, d));
      const fade = smooth(0.3, 0.78, d) * near * (L.appear ?? 1);
      if (fade < 0.02) continue;
      const was = pool.get(L.id)?.shown ? 0.35 : 0;
      const prio = L.imp * (1.2 + clamp(L.reach / d - 1, 0, 2)) + was + (f?.bonus ?? 0) + 2.2 * glow;
      cands.push({ L, q, fade, prio, f, lit: !!f || glow > 0.3, pooled: glow > 0.02 && !f });
    }
    cands.sort((a, b) => b.prio - a.prio || (a.L.id < b.L.id ? -1 : 1));
    const placed = [];
    const taken = new Set();
    // A name never sits on a more important light, so those stay easy to point at; a lesser light may end up
    // under a greater name (the name then answers for it until the eye comes closer).
    const dots = [];
    const blocked = (r, pad) => r[0] < 6 || r[1] < 6 || r[0] + r[2] > w - 6 || r[1] + r[3] > h - 6 ||
      view.obstacles.some((o) => overlaps(r, o, pad)) || placed.some((o) => overlaps(r, o, pad)) ||
      dots.some((o) => overlaps(r, o, 0));
    let count = 0;
    // The pool can hold a crowd of deep lights near the vanishing point; it gets its own share of tries, so it
    // never starves the names outside it.
    const tries = { pool: 40, rest: 96 };
    for (const c of cands) {
      if (count >= limit) break;
      const share = c.pooled ? "pool" : "rest";
      if (tries[share] <= 0) continue;
      tries[share]--;
      const L = element(c.L.id);
      content(L, c.L.name, c.f?.caption ?? c.L.caption, !!c.f?.big, c.L.imp >= 0.92, c.lit);
      const gap = L.big ? 14 : 10;
      const [x, y] = c.q;
      const sides = [
        [x - L.w / 2, y + gap], [x - L.w / 2, y - gap - L.h],
        [x + gap, y - L.h / 2], [x - gap - L.w, y - L.h / 2],
      ];
      const order = [L.side, 0, 1, 2, 3].filter((s, i, a) => a.indexOf(s) === i);
      const pad = L.shown ? 3 : 9;
      let rect = null;
      for (const s of order) {
        const r = [sides[s][0], sides[s][1], L.w, L.h];
        if (!blocked(r, pad)) { rect = r; L.side = s; break; }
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
  return { update, clear, pool, at };
}
