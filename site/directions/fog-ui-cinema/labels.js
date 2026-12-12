import { escape, clamp } from "./memory.js";

// Names set into the fog. Each follows its light every frame, at a size set by the light's depth (nearer is
// larger) and dimmed by the fog between the lens and the light (the same density the renderer marches), so a
// name behind a bank is as veiled as its light. Each light has a reach: the distance from which its name may show
// (the most mentioned are named from afar, the rest only up close). Where names would collide the more important
// one keeps its place; a shown name that is crowded out disappears at once (it is never covered), and a newcomer
// only fades in where there is room. At rest a name has no caption; forced names (search, the chosen light and
// its ties) carry one.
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
      L = { el, id, alpha: 0, side: 0, text: "", w: 0, h: 0, x: NaN, y: NaN, shown: false, big: false, size: 0 };
      pool.set(id, L);
    }
    return L;
  }
  function content(L, name, caption, big, major, size) {
    const text = name + "|" + caption + "|" + big + "|" + major + "|" + size;
    if (L.text === text) return;
    L.text = text;
    L.el.innerHTML = "<b>" + escape(name) + "</b>" + (caption ? "<i>" + escape(caption) + "</i>" : "");
    L.el.classList.toggle("big", big);
    L.el.classList.toggle("major", major && !big);
    L.el.style.fontSize = size + "px";
    L.el.style.display = "";
    L.w = L.el.offsetWidth; L.h = L.el.offsetHeight;
  }
  function hide(L) {
    if (L.alpha !== 0 || L.el.style.visibility !== "hidden") { L.alpha = 0; L.el.style.opacity = "0"; L.el.style.visibility = "hidden"; }
    L.shown = false;
  }
  function clear() { for (const L of pool.values()) L.el.remove(); pool.clear(); }

  // view: {w, h, project, lights: [{id, p, imp, reach, name, appear}], forced: Map id -> {bonus, caption, big},
  //        obstacles: [[x, y, w, h]], skip: Set, dt, limit, instant, sizes: {name, lead}, through(p) -> 0..1}
  function update(view) {
    const { w, h, dt, limit, instant } = view;
    const cands = [];
    for (const L of view.lights) {
      const f = view.forced.get(L.id);
      if (view.skip.has(L.id) || (view.only && !f)) continue;
      const q = view.project(L.p);
      if (!q) continue;
      const d = q[2];
      if (d < 0.3 || (!f && d > L.reach * 1.12)) continue;
      if (q[0] < -60 || q[0] > w + 60 || q[1] < -40 || q[1] > h + 40) continue;
      const near = f ? 1 : smooth(L.reach * 1.12, L.reach * 0.92, d);
      const fade = smooth(0.3, 0.78, d) * near * (L.appear ?? 1);
      if (fade < 0.02) continue;
      const was = pool.get(L.id)?.shown ? 0.35 : 0;
      const prio = L.imp * (1.2 + clamp(L.reach / d - 1, 0, 2)) + was + (f?.bonus ?? 0);
      cands.push({ L, q, fade, prio, f });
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
    for (const c of cands.slice(0, 96)) {
      if (count >= limit) break;
      const L = element(c.L.id);
      const big = !!c.f?.big, major = c.L.imp >= 0.92;
      // Nearer is larger: a gentle perspective, quantised to whole pixels so the type is not re-laid out each frame.
      const base = big ? view.sizes.lead : view.sizes.name * (major ? 1.18 : 1);
      const size = Math.max(view.sizes.min, Math.round(base * clamp((2.35 / c.q[2]) ** 0.55, 0.8, 1.32)));
      content(L, c.L.name, c.f?.caption ?? "", big, major, size);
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
      // Veiled by the fog in front of the light, never quite to nothing while the light itself shows.
      const veil = c.f ? 1 : 0.42 + 0.58 * clamp(view.through(c.L.p));
      const target = c.fade * veil;
      L.alpha = instant ? target : target > L.alpha ? Math.min(target, L.alpha + dt / 0.35) : Math.max(target, L.alpha - dt / 0.18);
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
