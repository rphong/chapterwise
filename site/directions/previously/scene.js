// The set: the wiki's page as a floor, the names it mentions standing on it, one orbit camera.
// DOM 3D transforms. World: floor is y = 0, up is -y, far is -z. Later chapters are nearer the lens.
const FW = 4800;
const FADE = [1, 0.78, 0.6, 0.46, 0.36, 0.28, 0.22];
const fade = (k) => FADE[k] ?? 0.2;

export function drawScene({ view, film, shot, rich, esc }) {
  const pic = document.querySelector("#pic");
  const cam = document.querySelector("#cam");
  const world = document.querySelector("#world");
  const W = pic.clientWidth, H = pic.clientHeight, phone = W < 700;
  const P = phone ? 760 : 900;
  const ncols = phone ? 12 : 6;
  cam.style.setProperty("--p", `${P}px`);
  world.innerHTML = "";
  world.style.transform = "none";

  // The page: one band per chapter up to the shot's chapter, oldest farthest. Nothing later is laid.
  const n = shot.st.c.chapter;
  const bands = view.chapters.filter((c) => c.chapter <= n).slice(-7);
  const floor = document.createElement("div");
  floor.id = "floor";
  if (phone) floor.className = "ph";
  floor.style.setProperty("--cols", ncols);
  floor.innerHTML = bands.map((c, i) => {
    const k = bands.length - 1 - i;
    const st = film.staged.get(c.chapter);
    const rest = [...(st ? st.ss.filter((s) => s !== st.hero).map((s) => s.text) : [c.summary]), ...c.facts.map((f) => f.text)];
    const a = Math.ceil(rest.length / 3);
    return `<section class="band" style="opacity:${fade(k)}${k ? `;filter:blur(${(k * 1.3).toFixed(1)}px)` : ""}">`
      + `<h2><i>${c.chapter}</i>${esc(c.title)}</h2><div class="cols"><div>${rich(rest.slice(0, a).join(" "))}</div>`
      + `<div class="hb">${st ? `<mark>${rich(st.hero.text)}</mark> ` : ""}${rich(rest.slice(a).join(" "))}</div></div></section>`;
  }).join("") + (shot.kind === "here" ? `<div class="here"><i>${n}</i><span>You are here</span></div>` : "");
  world.append(floor);

  // Measure while the page is still flat, then lay it down.
  const fr = floor.getBoundingClientRect();
  const D = fr.height;
  const zOf = (y) => -(D - (y - fr.top));
  const els = [...floor.querySelectorAll(".band")];
  const info = els.map((el) => {
    const mark = el.querySelector("mark");
    const rs = mark ? [...mark.getClientRects()] : [];
    const cols = el.querySelector(".cols");
    const colW = (cols.clientWidth - (ncols - 1) * 72) / ncols;
    const left = rs.length ? rs[0].left - fr.left : 60;
    el.querySelector("h2").style.paddingLeft = `${Math.max(0, left - 60)}px`;
    return { top: zOf(el.getBoundingClientRect().top), colW, left, x: left - FW / 2,
      z: rs.length ? zOf((rs[0].top + Math.max(...rs.filter((r) => Math.abs(r.left - rs[0].left) < colW).map((r) => r.bottom))) / 2) : 0 };
  });
  const hereEl = floor.querySelector(".here");
  const hereZ = hereEl ? zOf(hereEl.getBoundingClientRect().top + hereEl.getBoundingClientRect().height * 0.5) : 0;
  floor.style.transform = "rotateX(90deg) translate(-50%,-100%)";

  // A name stands on the page as a slab of type, with a long shadow toward the lens.
  const GHOST = shot.kind === "here" ? 0.85 : 0.5;
  const make = (text, target, k) => {
    const words = String(text).toUpperCase().split(/\s+/);
    const maxLen = Math.max(9, ...words.map((w) => w.length));
    const lines = [];
    for (const w of words) {
      const curr = lines[lines.length - 1];
      if (curr !== undefined && `${curr} ${w}`.length <= maxLen) lines[lines.length - 1] = `${curr} ${w}`;
      else lines.push(w);
    }
    const el = document.createElement("div");
    el.className = "name";
    el.innerHTML = lines.map(esc).join("<br>");
    world.append(el);
    el.style.fontSize = `${Math.min(470, (300 * target) / el.offsetWidth).toFixed(1)}px`;
    const sh = el.cloneNode(true);
    sh.className = "name shadow";
    world.insertBefore(sh, el);
    if (k) { // names of earlier chapters recede: fainter and out of focus, so they never fight the shot's own name
      el.style.opacity = fade(k) * GHOST;
      el.style.filter = `blur(${(k * 2.2).toFixed(1)}px)`;
      sh.style.opacity = fade(k) * GHOST * 0.8;
    }
    const o = { el, w: el.offsetWidth, h: el.offsetHeight, x: 0, z: 0 };
    o.put = (x, z, rotY = 0, skew = 0, y = 0) => {
      el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotateY(${rotY}deg) translate(-50%,-100%)`;
      sh.style.transform = `translate3d(${x.toFixed(1)}px,-2px,${z.toFixed(1)}px) rotateY(${rotY}deg) rotateX(-90deg) scaleY(2.4) skewX(${skew}deg) translate(-50%,-100%)`;
      if (y) sh.style.display = "none";
      o.x = x; o.z = z;
      return o;
    };
    return o;
  };

  const GAP = 170;
  const SIDE = shot.kind === "name" ? 1600 : 1150;
  let hero = null, gate = null;
  els.forEach((el, i) => {
    const k = els.length - 1 - i;
    const st = film.staged.get(bands[i].chapter);
    if (!st) return;
    const z = info[i].top - 30;
    if (k === 0 && shot.kind === "pair") {
      const L = make(st.pair[0].name, phone ? 1500 : 1300, 0), R = make(st.pair[1].name, phone ? 1500 : 1300, 0);
      if (phone) { R.put(0, z); L.put(0, z, 0, 0, -R.h); } // narrow frame: one name stands on the other
      else { L.put(-GAP - L.w / 2, z); R.put(GAP + R.w / 2, z); } // wide frame: a gate, the light between them
      gate = { L, R, z };
    } else if (k === 0 && shot.kind === "name") {
      hero = make(st.newcomer.name, 1700, 0).put(info[i].x + 500, z, 0, 18);
    } else {
      const cast = st.pair ? (st.newcomer ? [st.newcomer, st.pair.find((e) => e !== st.newcomer)] : st.pair) : st.newcomer ? [st.newcomer] : [];
      if (k === 0 && shot.kind === "beat") {
        if (cast[0]) { const m = make(cast[0].name, 1300, 0); m.put(info[i].x - 160 - m.w / 2, z); }
        return;
      }
      const side = bands[i].chapter % 2 ? -1 : 1;
      cast.slice(0, 2).forEach((e, j) => make(e.name, 1200, k).put((cast.length > 1 ? (j ? 1 : -1) : side) * SIDE, z));
    }
  });

  // One orbit camera: the target sits at the perspective origin; pitch, yaw, then distance.
  const setCam = (tx, ty, tz, pitch, yaw, objW, fill, oy, sx, sy) => {
    const s = (fill * W) / objW, zoom = P * (1 - 1 / s);
    world.style.transform = `translateZ(${zoom.toFixed(1)}px) rotateX(${-pitch}deg) rotateY(${yaw}deg) translate3d(${(-tx).toFixed(1)}px,${(-ty).toFixed(1)}px,${(-tz).toFixed(1)}px)`;
    const hz = oy - ((P * Math.tan((pitch * Math.PI) / 180)) / H) * 100;
    pic.style.setProperty("--oy", `${oy}%`);
    pic.style.setProperty("--hz", `${hz.toFixed(1)}%`);
    pic.style.setProperty("--sx", `${sx}%`);
    pic.style.setProperty("--sy", `${(sy ?? hz - 9).toFixed(1)}%`);
  };
  const me = info[info.length - 1];
  if (shot.kind === "name" && hero) {
    setCam(hero.x, -0.36 * hero.h, hero.z, 5, 16, hero.w, phone ? 0.8 : 0.52, 56, phone ? 88 : 84);
  } else if (shot.kind === "pair" && gate) {
    const { L, R } = gate;
    if (phone) setCam(0, -0.5 * (L.h + R.h), gate.z, 5, 14, Math.max(L.w, R.w), 0.84, 60, 86);
    else setCam((R.w - L.w) / 2, -0.3 * Math.max(L.h, R.h), gate.z, 5, 12, L.w + R.w + 2 * GAP, 0.8, 58, 50);
  } else if (shot.kind === "here") {
    setCam(0, 0, hereZ, 15, 0, phone ? 1900 : 4200, 1, phone ? 46 : 56, 55);
  } else {
    setCam(me.x + me.colW / 2 + (phone ? 0 : 200), 0, me.z - (phone ? 70 : 120), 44, 8, me.colW, phone ? 0.86 : 0.5, 50, 72, -6);
  }
}
