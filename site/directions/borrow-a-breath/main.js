// Borrow a Breath (sketch). The recap is read as one narrated sentence. Pull the comma after a name and the pause
// grows into a white gap where a second voice says who that is; let go and the first voice resumes at the next word.
// All story text comes through site/core/wiki.js. Frames (?frame=1..4) are silent stills: the voices are staged.
import { Wiki, position } from "../../core/wiki.js";
import { seriesFromUrl } from "../../core/routes.js";
import { synopsisFor, weight, renderRefs, rangeText, REF } from "../../core/gate.js";

const qs = new URLSearchParams(location.search);
const FRAME = [1, 2, 3, 4].includes(Number(qs.get("frame"))) ? Number(qs.get("frame")) : 0;
const sid = seriesFromUrl(location.search, "lotm");
const wiki = new Wiki("../../data");
const BLUE = "#1f45ff";
const WPS = 2.5; // assumed narration pace: 150 words a minute
const ink = document.querySelector("#ink");
const layer = document.querySelector("#type");
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const fmt = (n) => n.toLocaleString("en-US");
const px = (n) => `${Math.round(n * 100) / 100}px`;

// stop: 0 silent, 1 short pull, 2 pulled to Latest, 3 Story. Frame k shows stop k-1.
const S = { m: null, pos: null, view: null, scene: null, aside: null, stop: FRAME ? FRAME - 1 : 0, asking: false, draft: "" };

// ---------- the view's words ----------
const plain = (t) => renderRefs(t, S.view, (e, label) => label, (s) => s);
const rich = (t) => renderRefs(t, S.view, (e, label) => `<a class="nm" data-id="${esc(e.id)}">${esc(label)}</a>`, esc);
const words = (t) => plain(t).trim().split(/\s+/).filter(Boolean);
const ABBR = /\b(Mr|Mrs|Ms|Dr|St|Jr|Sr|No)$/;
function sentenceEnds(text) {
  const out = [];
  const re = /[.!?](?=\s+[A-Z"'(\[]|$)/g;
  let m;
  while ((m = re.exec(text))) {
    if (!ABBR.test(text.slice(Math.max(0, m.index - 4), m.index))) out.push(m.index + 1);
  }
  return out;
}

// Lead with the highest-weight character whose newest story piece is the newest in the view, and the first
// person that piece links to (other than its subject). The pause handle is the punctuation right after that link.
function pickScene(view) {
  const chars = [...view.entities.values()].filter((e) => e.type === "character" && e.pieces.length);
  if (!chars.length) return null;
  const newestTo = (e) => Math.max(...e.pieces.map((p) => p.to));
  const top = Math.max(...chars.map(newestTo));
  const fresh = chars.filter((e) => newestTo(e) === top).sort((a, b) => weight(b) - weight(a) || a.id.localeCompare(b.id));
  for (const subject of [...fresh, ...chars.filter((e) => !fresh.includes(e)).sort((a, b) => weight(b) - weight(a))]) {
    const { pieces } = synopsisFor(subject);
    const piece = pieces[pieces.length - 1];
    for (const m of piece.text.matchAll(REF)) {
      const name = view.entities.get(m[1]);
      if (!name || name.id === subject.id || name.type !== "character" || !name.facts.length) continue;
      const end = m.index + m[0].length;
      const punct = /^[,;:]/.test(piece.text.slice(end)) ? piece.text[end] : "";
      const ends = sentenceEnds(piece.text);
      const start = [0, ...ends].filter((i) => i <= m.index).pop();
      const after = punct ? end + 1 : end;
      const stop = ends.find((i) => i > after) ?? piece.text.length;
      return {
        subject, piece, name, punct,
        opening: piece.text.slice(start, end).trim(),
        cont: piece.text.slice(after, stop).trim(),
        more: piece.text.slice(stop).trim(),
      };
    }
  }
  return null;
}

function asideOf(sc) {
  const e = sc.name;
  const newest = [...e.facts].sort((a, b) => b.chapter - a.chapter || b.order - a.order);
  const story = synopsisFor(e);
  return { e, newest, latest: newest.slice(0, 2), lastFact: newest[0]?.chapter, lastSeen: e.lastSeen, story };
}

function asideWords(stop) {
  const A = S.aside;
  if (stop === 1) return words(A.newest[0].text);
  if (stop === 2) return A.latest.flatMap((f) => words(f.text));
  if (stop === 3) return [...A.story.pieces.flatMap((p) => words(p.text)), ...A.story.uncovered.flatMap((f) => words(f.text))];
  return [];
}

// ---------- geometry ----------
// Centripetal Catmull-Rom through waypoints: no cusps, no overshoot at the tight corners.
function spline(P, n = 26) {
  const pts = [P[0], ...P, P[P.length - 1]];
  const out = [];
  const lerp = (a, b, ta, tb, t) => {
    const k = tb - ta || 1e-6;
    return [((tb - t) * a[0] + (t - ta) * b[0]) / k, ((tb - t) * a[1] + (t - ta) * b[1]) / k];
  };
  const dt = (a, b) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  for (let i = 1; i < pts.length - 2; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1], pts[i], pts[i + 1], pts[i + 2]];
    const t0 = 0, t1 = t0 + dt(p0, p1), t2 = t1 + dt(p1, p2), t3 = t2 + dt(p2, p3);
    for (let k = 0; k < n; k++) {
      const t = t1 + ((t2 - t1) * k) / n;
      const a1 = lerp(p0, p1, t0, t1, t), a2 = lerp(p1, p2, t1, t2, t), a3 = lerp(p2, p3, t2, t3, t);
      const b1 = lerp(a1, a2, t0, t2, t), b2 = lerp(a2, a3, t1, t3, t);
      out.push(lerp(b1, b2, t1, t2, t));
    }
  }
  out.push(P[P.length - 1]);
  return out;
}
// Straight runs and quarter turns, sampled every few pixels, so a long edge of the thread stays straight.
function seg(out, a, b, step = 3) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
  for (let i = 1; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
}
function arc(out, cx, cy, R, a0, a1, step = 3) {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * R) / step));
  for (let i = 1; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]);
  }
}
// The comma's tail run out into a thread around the aside: down from the head through the band edge, over to the
// right side, round the bottom, up the left side, and a last hook along the top.
function loopLine(g, x0, x1, top, yb) {
  const { hx, hy, r, edge } = g;
  const xr = x1 + 6, xl = x0 - 6;
  const R = Math.min(48, (yb - top) / 3, (xr - xl) / 3);
  const B = [hx + 0.3 * r, edge];
  const pts = [[hx + 0.5 * r, hy + 0.3 * r]];
  seg(pts, pts[0], B);
  const bez = (P0, P1, P2, P3) => {
    for (let i = 1; i <= 60; i++) {
      const t = i / 60, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t;
      pts.push([a * P0[0] + b * P1[0] + c * P2[0] + e * P3[0], a * P0[1] + b * P1[1] + c * P2[1] + e * P3[1]]);
    }
  };
  if (xr - hx > 2.5 * (top - edge + R)) {
    // far from the right side: drop from the neck, run along the top of the aside, round the corner
    const C = [xr - R, top - 2];
    bez(B, [B[0], B[1] + 0.6 * (C[1] - B[1])], [C[0] - 0.5 * (C[0] - B[0]), C[1]], C);
    arc(pts, xr - R, top - 2 + R, R, -Math.PI / 2, 0);
    seg(pts, [xr, top - 2 + R], [xr, yb - R]);
  } else {
    // close to it: one S-curve that leaves the neck and meets the right side, both heading straight down
    const C = [xr, top + R + 26];
    const d = 0.55 * (C[1] - B[1]);
    bez(B, [B[0], B[1] + d], [C[0], C[1] - d], C);
    seg(pts, C, [xr, yb - R]);
  }
  arc(pts, xr - R, yb - R, R, 0, Math.PI / 2);
  seg(pts, [xr - R, yb], [xl + R, yb]);
  arc(pts, xl + R, yb - R, R, Math.PI / 2, Math.PI);
  seg(pts, [xl, yb - R], [xl, top + R]);
  arc(pts, xl + R, top + R, R, Math.PI, Math.PI * 1.5);
  seg(pts, [xl + R, top], [xl + R + 22, top + 1]);
  return pts;
}
const smooth = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
// Width along the tail: a full comma inside the band (thick at the head, narrowing to a neck at the band edge),
// then either a hanging drop with a belly (frame 1) or a fine thread (frames 2 to 4), tapering to a point.
function tailWidth(r, th, drop) {
  return (s, T, se) => {
    if (s < se) return r * (1.85 - 1.35 * smooth(s / se));
    if (drop) {
      const u = (s - se) / Math.max(1, T - se);
      return (0.5 * r + 0.9 * r * Math.sin(Math.PI * Math.min(1, u / 0.86))) * Math.min(1, (1 - u) / 0.2);
    }
    let w = Math.max(th, 0.5 * r * Math.exp(-(s - se) / 26));
    if (T - s < 60) w *= (T - s) / 60;
    return w;
  };
}
// A variable-width ink stroke along a centre line, as one closed outline.
function ribbon(pts, wfn, edge) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const T = L[L.length - 1];
  const cross = pts.findIndex((p) => p[1] >= edge);
  const se = cross > 0 ? L[cross] : 0;
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const m = Math.hypot(tx, ty) || 1;
    tx /= m; ty /= m;
    const w = Math.max(0, wfn(L[i], T, se)) / 2;
    left.push([pts[i][0] - ty * w, pts[i][1] + tx * w]);
    right.push([pts[i][0] + ty * w, pts[i][1] - tx * w]);
  }
  const f = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  return `M${left.map(f).join("L")}L${right.reverse().map(f).join("L")}Z`;
}
const circleD = (x, y, r) => `M${x - r},${y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0Z`;

// The ink layer: blue Story fields above and below the pause, merged with the comma by a blur-threshold filter
// so the tail leaves the band with a liquid neck; the part of the comma inside the band is drawn white.
function drawInk(v, g) {
  const { W, H } = v;
  ink.setAttribute("width", W);
  ink.setAttribute("height", H);
  ink.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const body = ribbon(g.pts, g.wfn, g.edge);
  const head = circleD(g.hx, g.hy, g.r);
  ink.innerHTML = `<defs>
    <filter id="liquid" filterUnits="userSpaceOnUse" x="-80" y="-80" width="${W + 160}" height="${H + 160}" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="${g.blur}"/>
      <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -11"/>
    </filter>
    <clipPath id="inband"><rect x="-10" y="-10" width="${W + 20}" height="${g.edge + 10}"/></clipPath>
    <clipPath id="outband"><rect x="-10" y="${g.edge}" width="${W + 20}" height="${H + 20}"/></clipPath>
  </defs>
  <g filter="url(#liquid)" fill="${BLUE}">
    <rect x="-70" y="-70" width="${W + 140}" height="${g.edge + 70}"/>
    <rect x="-70" y="${g.lipTop}" width="${W + 140}" height="${H - g.lipTop + 70}"/>
    <path d="${head}"/><path d="${body}"/>
  </g>
  <path d="${body}" fill="${BLUE}" clip-path="url(#outband)"/>
  <g fill="#fff" clip-path="url(#inband)"><path d="${head}"/><path d="${body}"/></g>
  ${g.extra ?? ""}`;
}

// ---------- DOM helpers ----------
function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  layer.append(e);
  return e;
}
function put(e, x, y, w) {
  e.style.left = px(x);
  e.style.top = px(y);
  if (w != null) e.style.width = px(w);
  return e;
}
const rect = (e) => e.getBoundingClientRect();
function act(e, name) {
  e.dataset.act = name;
  return e;
}

function header(v) {
  const { W, phone } = v;
  const pad = phone ? 20 : 64;
  const m = S.m;
  if (S.pos == null || S.asking) {
    put(el("div", "title", esc(m.title)), pad, phone ? 26 : 34);
    const n = el("div", "gapnote", `${fmt(m.last_chapter)} chapters`);
    put(n, W - pad - rect(n).width, phone ? 27 : 35);
    return phone ? 62 : 78;
  }
  const gap = S.view.missing.length ? `<b>${rangeText(S.view.missing)}</b> not written yet` : "";
  const pos = act(el("button", "pos", `Finished <b>${S.pos}</b> of ${fmt(m.last_chapter)}<i></i>`), "pos");
  if (phone) {
    put(el("div", "title", esc(m.title)), pad, 18);
    if (gap) {
      const g = el("div", "gapnote", gap);
      put(g, W - pad - rect(g).width, 19);
    }
    put(pos, pad - 2, 46);
    return 90;
  }
  put(pos, W - pad - rect(pos).width, 22);
  put(el("div", "title", esc(m.title)), pad, 34);
  if (gap) {
    const g = el("div", "gapnote", gap);
    put(g, W - pad - rect(pos).width - 22 - rect(g).width, 35);
  }
  return 66;
}

// Desktop sets the opening on one line ending near the right edge; the aside hangs under the name, and the
// suspended sentence keeps the left-hand side.
function desktopSize(v, pad, html) {
  const t = el("div", "opening", html);
  t.style.fontSize = "100px";
  t.style.whiteSpace = "nowrap";
  const w = rect(t).width;
  t.remove();
  return Math.max(30, Math.min(64, (100 * (v.W * 0.86 - pad)) / w));
}

// ---------- the voice strip: a silent picture of the narration ----------
function stripSVG(w, h, stop, color = "#fff") {
  const sc = S.scene;
  const before = words(sc.opening);
  const after = words(`${sc.cont} ${sc.more}`);
  const aside = asideWords(stop);
  const lab = 46, bw = w - lab;
  const units = (ws) => ws.reduce((n, x) => n + x.length + 1, 0);
  const ub = units(before), ua = stop ? units(aside) : 5;
  const k = stop ? Math.min((bw * 0.8) / (ub + ua), (bw * 0.42) / ub) : (bw * 0.42) / ub;
  const y1 = h * 0.27, y2 = h * 0.77, pitch = 2.7, bar = 1.6;
  const height = (wd, i) => 3 + ((wd.charCodeAt(i % wd.length) * 7 + i * 13) % 8);
  let out = "";
  const bars = (ws, x, yc, limit, slant, alpha) => {
    for (const wd of ws) {
      const span = (wd.length + 1) * k;
      const n = Math.max(1, Math.floor((span - 2) / pitch));
      for (let i = 0; i < n; i++) {
        const bx = x + i * pitch;
        if (bx > limit) return x;
        const hh = height(wd, i) * (h / 34);
        out += slant
          ? `<path d="M${(bx + hh * 0.18).toFixed(2)},${(yc - hh / 2).toFixed(2)}h${bar}l${(-hh * 0.36).toFixed(2)},${hh.toFixed(2)}h${-bar}Z" fill="${color}" fill-opacity="${alpha}"/>`
          : `<rect x="${bx.toFixed(2)}" y="${(yc - hh / 2).toFixed(2)}" width="${bar}" height="${hh.toFixed(2)}" rx="0.8" fill="${color}" fill-opacity="${alpha}"/>`;
      }
      x += span;
    }
    return x;
  };
  const xs = bars(before, lab, y1, w, false, 1);
  const pause = ua * k;
  out += `<line x1="${xs + 2}" x2="${xs + pause - 2}" y1="${y1}" y2="${y1}" stroke="${color}" stroke-width="1.2" stroke-dasharray="2 3"/>`;
  if (stop) bars(aside, xs + 4, y2, xs + pause - 4, true, 1);
  else out += `<line x1="${xs + 2}" x2="${Math.min(w, xs + bw * 0.3)}" y1="${y2}" y2="${y2}" stroke="${color}" stroke-opacity="0.55" stroke-width="1.2" stroke-dasharray="1 4"/>`;
  bars(after, xs + pause + 2, y1, w - 2, false, 0.55);
  out += `<line x1="${xs + 0.5}" x2="${xs + 0.5}" y1="0" y2="${h}" stroke="${color}" stroke-width="1.5"/><circle cx="${xs + 0.5}" cy="1.5" r="3" fill="${color}"/>`;
  const label = (t, y) => `<text x="0" y="${(y + 4.2).toFixed(1)}" font-family="Newsreader, serif" font-size="12" font-weight="600" fill="${color}">${t}</text>`;
  return `<svg class="strip" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Narration: the Story voice pauses at the comma; the Aside voice fills the pause">${label("Story", y1)}${label("Aside", y2)}${out}</svg>`;
}
const readout = (stop) => (stop ? `+${Math.max(1, Math.round(asideWords(stop).length / WPS))} s borrowed` : "a comma’s pause");

function controls(stop) {
  const row = el("div", "controls");
  row.innerHTML = `<button class="btn play" data-act="play"><i></i>Play</button>
    <button class="btn${stop === 2 ? " on" : ""}" data-act="latest">Latest</button>
    <button class="btn${stop === 3 ? " on" : ""}" data-act="story">Story</button>
    <button class="btn" data-act="find">Find</button>`;
  return row;
}

function contHTML(sc) {
  const m = sc.cont.match(/^([^\s[]+)([\s\S]*)$/);
  const lead = m ? `<span class="who">${esc(m[1])}</span>${rich(m[2])}` : rich(sc.cont);
  return `${lead}${sc.more ? ` <span class="rest">${rich(sc.more)}</span>` : ""}`;
}

// ---------- the aside, inside the comma's thread ----------
function factHTML(f) {
  const corr = f.correctedBy ? `<span class="corr">Corrected in ${f.correctedBy.chapter}: ${esc(plain(f.correctedBy.text))}</span>` : "";
  return `<div class="fact"><span class="ch">${f.chapter}</span><p>${esc(plain(f.text))}${corr}</p></div>`;
}
function asideHTML(v, stop) {
  const A = S.aside, nm = S.scene.name;
  const q = `<p class="q">Who’s <a class="nm" data-id="${esc(nm.id)}">${esc(nm.name)}</a>?</p>`;
  if (stop === 1) {
    return `<div class="voice aside"><span class="tag">Aside</span><span>newest fact</span></div>${q}${factHTML(A.newest[0])}`;
  }
  if (stop === 2) {
    return `<div class="voice aside"><span class="tag">Aside</span><span>Latest</span></div>${q}${A.latest.map(factHTML).join("")}
      <div class="meta"><span>Latest fact <b>${A.lastFact}</b></span><span>Last mentioned <b>${A.lastSeen}</b></span></div>`;
  }
  const { pieces, uncovered } = A.story;
  const range = pieces.length ? `${pieces[0].from}–${pieces[pieces.length - 1].to}` : "";
  const text = [
    ...pieces.map((p) => `<p class="storytext">${esc(plain(p.text))}</p>`),
    ...uncovered.map(factHTML),
  ].join("");
  const head = `<div class="voice aside"><span class="tag">Aside</span><span>${esc(nm.name)}’s story so far${range ? `, ${range}` : ""}</span></div>`;
  if (v.phone) return `${head}<div class="scroller">${text}</div>`;
  const last = pieces[pieces.length - 1];
  const basis = (last?.basis ?? []).map((id) => S.view.facts.get(id)).filter(Boolean);
  const lo = last?.from ?? 1, hi = Math.max(last?.to ?? 1, lo + 1);
  const at = (c) => (100 * (c - lo)) / (hi - lo);
  const dots = [...new Set(basis.map((f) => f.chapter))].map((c) => `<span style="left:${at(c)}%"></span>`).join("");
  const src = basis.length ? `<aside class="sources"><h3>Built from ${basis.length} facts</h3>
      <div class="scale">${dots}<em style="left:0%">${lo}</em><em style="left:100%">${hi}</em></div>
      <ol>${basis.map((f) => `<li><b>${f.chapter}</b><span>${esc(S.view.entities.get(f.about)?.name ?? "")}</span></li>`).join("")}</ol></aside>` : "";
  return `${head}<div style="display:grid;grid-template-columns:minmax(0,640px) 280px;column-gap:72px;align-items:start">
    <div class="scroller">${text}</div>${src}</div>`;
}

// ---------- the scene ----------
function renderScene(v) {
  const { W, H, phone } = v;
  const sc = S.scene, stop = S.stop;
  const pad = phone ? 20 : 64;
  const hb = header(v);
  // On a phone the page scrolls to give the aside its height from Latest on; the reader's line stays whole, smaller.
  const compact = phone && stop >= 2;
  const html = `${rich(sc.opening)}<span class="cm">${esc(sc.punct || ",")}</span><i class="bl"></i>`;
  const size = phone ? (compact ? 23 : 38) : desktopSize(v, pad, html);
  const labY = phone ? hb + 8 : Math.round(H * 0.12);
  put(el("div", "voice story", `<span class="tag">Story</span><span>${esc(sc.subject.name)}, ${sc.piece.from}–${sc.piece.to}</span>`), pad, labY);
  const open = el("div", "opening", html);
  open.style.fontSize = px(size);
  open.style.lineHeight = phone ? "1.1" : "1.15";
  if (phone) open.style.width = px(W - 2 * pad);
  else open.style.whiteSpace = "nowrap";
  put(open, pad, labY + (phone ? 32 : 40));
  const cmR = rect(open.querySelector(".cm"));
  const base = rect(open.querySelector(".bl")).top;
  const r = size * (phone ? 0.25 : 0.29);
  const hx = cmR.left + Math.max(cmR.width * 0.42, r * 0.8), hy = base - size * 0.06;
  const edge = base + size * 0.74; // low enough that the whole white comma sits inside the band
  const g = { hx, hy, r, edge, size, blur: phone ? 4 : 5 };
  const th = phone ? 2.6 : 3;
  let stripAt = null; // desktop: the strip sits in the white pause, left of the aside

  if (stop === 0) {
    g.lipTop = edge + Math.round(H * (phone ? 0.32 : 0.3));
    const L = g.lipTop - hy - (phone ? 62 : 70);
    const tip = [hx - 0.21 * L, hy + L];
    g.pts = spline([
      [hx + 0.5 * r, hy + 0.3 * r], [hx + 0.3 * r, edge],
      [hx + 0.7 * r + 0.07 * L, hy + 0.48 * L], [hx + 0.2 * r - 0.03 * L, hy + 0.84 * L], tip,
    ], 30);
    g.wfn = tailWidth(r, th, true);
    // the question sits in the curve of the tail
    const roomL = hx - 18 - pad;
    const cw = phone ? Math.min(roomL, 250) : Math.min(roomL, 520);
    const cue = el("div", "cue", `<p class="q">Who’s <a class="nm" data-id="${esc(sc.name.id)}">${esc(sc.name.name)}</a>?</p><p class="how">Pull the comma for a longer answer.</p>`);
    if (!phone) cue.querySelector(".q").style.fontSize = px(Math.round(size * 0.9));
    if (cw >= 170) {
      put(cue, hx - 18 - cw, edge + (phone ? 26 : 34), cw);
      cue.style.textAlign = "right";
      cue.style.textWrap = "balance";
    } else {
      put(cue, hx + 2.4 * r + 0.15 * L, edge + 30, W - pad - (hx + 2.4 * r + 0.15 * L));
    }
    // the grip at the tip: where a thumb takes hold
    g.extra = `<circle cx="${tip[0]}" cy="${tip[1]}" r="21" fill="none" stroke="${BLUE}" stroke-width="1.4" stroke-dasharray="3 4"/>
      <path d="M${tip[0] - 6},${tip[1] + 29}l6,7l6,-7" fill="none" stroke="${BLUE}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    const grip = act(el("button", "grip", ""), "grip");
    grip.setAttribute("aria-label", "Pull the comma");
    put(grip, tip[0] - 24, tip[1] - 24);
    const ph = el("div", "pullhint", "Pull");
    put(ph, tip[0] - 30 - rect(ph).width, tip[1] - 6);
    if (!phone) stripAt = { x: pad, w: Math.min(600, hx - 18 - cw - 64 - pad), y: edge + 44 };
  } else {
    let x0, x1;
    if (phone) { x0 = pad + 10; x1 = W - pad - 10; }
    else if (stop === 3) { x0 = pad + 4; x1 = Math.max(hx + 60, W - pad - 4); }
    else { x0 = hx - (stop === 1 ? 500 : 700); x1 = Math.min(W - pad + 8, hx + 60); }
    const top = edge + (phone ? 22 : 40);
    const ins = phone ? 16 : 30;
    const box = el("div", phone ? "aside ph" : "aside", asideHTML(v, stop));
    put(box, x0 + ins, top + ins - 8, x1 - x0 - 2 * ins);
    const lipMin = phone ? (stop === 3 ? 238 : 186) : (stop === 3 ? 196 : 250);
    const rimRoom = stop === 2 ? 30 : 0;
    const maxBottom = H - lipMin - (phone ? 30 : 44) - rimRoom;
    let bottom = top + rect(box).height + 2 * ins - 16 + (stop === 2 ? 14 : 0);
    const scroller = box.querySelector(".scroller");
    if (stop === 3 || bottom > maxBottom) {
      bottom = maxBottom;
      if (scroller) {
        const sTop = rect(scroller).top;
        const want = bottom - ins + 4 - sTop;
        if (scroller.scrollHeight > want + 2) {
          scroller.style.height = px(want);
          scroller.classList.add("fade");
          const track = document.createElement("div");
          track.className = "scrolltrack";
          track.style.top = px(sTop - rect(box).top);
          track.style.height = px(want);
          track.innerHTML = `<i style="height:${px((want * want) / scroller.scrollHeight)}"></i>`;
          box.append(track);
          if (!phone) track.style.right = px(280 + 72 - 18);
        }
      }
    }
    g.lipTop = stop === 3 ? H - lipMin : bottom + rimRoom + (phone ? 34 : 52);
    const yb = bottom + 8;
    g.pts = loopLine(g, x0, x1, top, yb);
    g.wfn = tailWidth(r, th, false);
    if (stop === 2) {
      const rim = act(el("button", "rim", `${esc(sc.name.name)} <span>·</span> Story`), "story");
      put(rim, (x0 + x1) / 2 - rect(rim).width / 2, yb - 22);
    }
    if (!phone && stop < 3) stripAt = { x: pad, w: Math.min(600, x0 - 6 - 72 - pad), y: top + 10 };
  }
  if (stripAt && stripAt.w > 220) {
    const ro = el("div", "readout", readout(stop));
    ro.style.color = BLUE;
    put(ro, stripAt.x + stripAt.w - rect(ro).width, stripAt.y);
    const cap = el("div", "staged", "The narration, drawn: Story pauses at the comma; Aside speaks in the pause.");
    cap.style.color = BLUE;
    cap.style.whiteSpace = "normal";
    put(cap, stripAt.x, stripAt.y + 86, stripAt.w);
    put(el("div", "", stripSVG(stripAt.w, 54, stop, BLUE)), stripAt.x, stripAt.y + 24);
  }
  lip(v, g, pad);
  drawInk(v, g);
}

function lip(v, g, pad) {
  const { W, H, phone } = v;
  const stop = S.stop, sc = S.scene;
  const html = contHTML(sc);
  if (phone) {
    const ctrlY = H - 14 - 48;
    put(controls(stop), pad, ctrlY, W - 2 * pad);
    const labY = ctrlY - 8 - 16;
    put(el("div", "staged", "Staged voices · silent preview"), pad, labY);
    const ro = el("div", "readout", readout(stop));
    put(ro, W - pad - rect(ro).width, labY);
    const stY = labY - 7 - 26;
    put(el("div", "", stripSVG(W - 2 * pad, 26, stop)), pad, stY);
    let y = g.lipTop + 14;
    if (stop === 3) {
      put(act(el("button", "btn resume", `Resume after ${esc(sc.name.name)}`), "resume"), pad, y, W - 2 * pad);
      y += 48 + 10;
    }
    const fs = stop === 3 ? 26 : 30;
    const cont = el("div", "cont", html);
    cont.style.fontSize = px(fs);
    cont.style.lineHeight = "1.16";
    put(cont, pad, y, W - 2 * pad);
    const room = stY - 10 - y;
    const line = fs * 1.16;
    cont.style.height = px(Math.max(line, Math.floor(room / line) * line));
    if (cont.scrollHeight > room + 1) cont.classList.add("fade");
    return;
  }
  // Play, with the staging said beside it, then the other three; right-aligned on the lip.
  const playRow = (y) => {
    const nav = controls(stop);
    put(nav, W - pad - rect(nav).width, y);
    const st = el("div", "staged", `Staged voices · silent preview<br>${readout(stop)}`);
    st.style.textAlign = "right";
    put(st, rect(nav).left - 16 - rect(st).width, y + 7);
  };
  if (stop === 3) {
    const y = g.lipTop + 26;
    put(act(el("button", "btn resume", `Resume after ${esc(sc.name.name)}`), "resume"), pad, y);
    playRow(y);
    const fs = Math.min(g.size, 36);
    const cont = el("div", "cont", html);
    cont.style.fontSize = px(fs);
    cont.style.lineHeight = "1.2";
    put(cont, pad, y + 48 + 20, W - 2 * pad);
    cont.style.height = px(fs * 1.2 * 2);
    cont.classList.add("fade");
    return;
  }
  // left: the suspended sentence, waiting at its next word; right: the voices and the controls
  const cy = g.lipTop + 34;
  const cont = el("div", "cont", html);
  cont.style.fontSize = px(g.size);
  cont.style.lineHeight = "1.2";
  put(cont, pad, cy, W * 0.6 - pad);
  const line = g.size * 1.2;
  const room = H - 40 - cy;
  cont.style.height = px(Math.max(line, Math.floor(room / line) * line));
  if (cont.scrollHeight > room + 1) cont.classList.add("fade");
  playRow(H - 40 - 48);
}

// ---------- first visit: the question is the same sentence, split at the same comma ----------
function renderAsk(v) {
  const { W, H, phone } = v;
  const pad = phone ? 20 : 64;
  const hb = header(v);
  const cur = S.draft;
  const html = `With chapter <span class="blank">${esc(cur || " ")}</span> finished<span class="cm">,</span><i class="bl"></i>`;
  const size = phone ? 38 : Math.round(Math.min(66, W * 0.044));
  const open = el("div", "opening", html);
  open.style.fontSize = px(size);
  open.style.lineHeight = "1.1";
  if (phone) open.style.width = px(W - 2 * pad);
  else open.style.whiteSpace = "nowrap";
  put(open, pad, phone ? hb + 34 : Math.round(H * 0.17));
  const cmR = rect(open.querySelector(".cm"));
  const base = rect(open.querySelector(".bl")).top;
  const r = size * 0.25;
  const hx = cmR.left + cmR.width * 0.42, hy = base - size * 0.06;
  const edge = base + size * 0.74;
  const g = { hx, hy, r, edge, size, blur: phone ? 4 : 5 };
  const x0 = phone ? pad + 10 : Math.max(pad + 4, hx - 560), x1 = phone ? W - pad - 10 : Math.min(W - pad + 8, hx + 60);
  const top = edge + (phone ? 28 : 40);
  const ins = phone ? 16 : 30;
  const n = Number.parseInt(cur, 10);
  const ghost = (k) => (Number.isInteger(n) && k >= 1 && k <= S.m.last_chapter ? k : "");
  const box = el("div", "ask", `<label for="chapter">Last finished chapter</label>
    <div class="wheel"><button class="step" data-act="dec" aria-label="One less">−</button>
      <div class="col"><span class="ghost">${ghost(n - 1)}</span>
        <input id="chapter" type="number" inputmode="numeric" min="1" max="${S.m.last_chapter}" value="${esc(cur)}" placeholder="–">
        <span class="ghost">${ghost(n + 1)}</span></div>
      <button class="step" data-act="inc" aria-label="One more">+</button></div>
    <p class="of">of ${fmt(S.m.last_chapter)}. Nothing after it is shown, or downloaded.</p>
    <button class="start" data-act="start">Start</button>`);
  put(box, x0 + ins, top + ins - 8, x1 - x0 - 2 * ins);
  const bottom = top + rect(box).height + 2 * ins - 16;
  g.lipTop = bottom + (phone ? 40 : 56);
  g.pts = loopLine(g, x0, x1, top, bottom + 8);
  g.wfn = tailWidth(r, phone ? 2.6 : 3, false);
  const rest = el("div", "opening", "where did I leave off?");
  rest.style.fontSize = px(size);
  rest.style.lineHeight = "1.1";
  put(rest, pad, g.lipTop + (phone ? 22 : 30), W - 2 * pad);
  drawInk(v, g);
  const input = box.querySelector("input");
  input.addEventListener("input", () => {
    S.draft = input.value.replace(/\D/g, "").slice(0, 5);
    const k = Number.parseInt(S.draft, 10);
    open.querySelector(".blank").textContent = S.draft || " ";
    const gs = box.querySelectorAll(".ghost");
    gs[0].textContent = Number.isInteger(k) && k > 1 ? k - 1 : "";
    gs[1].textContent = Number.isInteger(k) && k < S.m.last_chapter ? k + 1 : "";
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") start(); });
}

function renderEmpty(v) {
  const { phone } = v;
  header(v);
  const p = el("div", "opening", `Nothing in the wiki yet up to chapter ${S.pos}.`);
  p.style.fontSize = phone ? "30px" : "44px";
  put(p, phone ? 20 : 64, 140, v.W - (phone ? 40 : 128));
  ink.setAttribute("width", v.W);
  ink.setAttribute("height", v.H);
  ink.innerHTML = `<rect width="${v.W}" height="${v.H}" fill="${BLUE}"/>`;
}

function render() {
  speech.stop();
  layer.innerHTML = "";
  const v = { W: innerWidth, H: innerHeight, phone: innerWidth < 760 };
  if (S.pos == null || S.asking) renderAsk(v);
  else if (!S.scene) renderEmpty(v);
  else renderScene(v);
}

// ---------- live use (no ?frame) ----------
function setStop(k) {
  if (FRAME) return;
  S.stop = k;
  render();
}
async function setChapter(n) {
  speech.stop();
  position.set(sid, n);
  S.pos = n;
  S.asking = false;
  S.stop = 0;
  S.view = await wiki.at(n);
  S.scene = pickScene(S.view);
  S.aside = S.scene ? asideOf(S.scene) : null;
  render();
}
function start() {
  const n = Number.parseInt(S.draft, 10);
  if (!Number.isInteger(n) || n < S.m.first_chapter || n > S.m.last_chapter) {
    layer.querySelector("#chapter")?.focus();
    return;
  }
  setChapter(n);
}
function toast(msg) {
  const t = el("div", "toast", esc(msg));
  put(t, 20, 20);
  setTimeout(() => t.remove(), 2600);
}

// Optional sound, live only: the view's own words spoken by a voice that runs on this device. Never autoplays,
// never in a frame, never a voice that sends text away (only voices marked local).
const speech = {
  stop() {
    try { window.speechSynthesis?.cancel(); } catch { /* no speech here */ }
  },
  play() {
    const synth = window.speechSynthesis;
    const local = (synth?.getVoices() ?? []).filter((x) => x.localService);
    if (!synth || !local.length) return toast("No on-device voice here: the sketch stays silent.");
    this.stop();
    const en = local.filter((x) => /^en/i.test(x.lang));
    const pool = en.length ? en : local;
    const story = pool[0], aside = pool.find((x) => x !== story) ?? story;
    const say = (text, voice, pitch = 1) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.pitch = pitch;
      synth.speak(u);
    };
    say(`${plain(S.scene.opening)}${S.scene.punct}`, story);
    if (S.stop) say(asideWords(S.stop).join(" "), aside, aside === story ? 0.8 : 1);
    say(plain(S.scene.cont), story);
  },
};

function wire() {
  layer.addEventListener("click", (e) => {
    const a = e.target.closest("[data-act], a.nm");
    if (!a) return;
    if (a.matches("a.nm")) {
      if (!FRAME && a.dataset.id === S.scene?.name.id) setStop(2);
      return;
    }
    if (FRAME) return;
    const k = a.dataset.act;
    if (k === "latest") setStop(2);
    else if (k === "story") setStop(3);
    else if (k === "resume") setStop(0);
    else if (k === "find") toast("Find is not drawn in this sketch.");
    else if (k === "play") speech.play();
    else if (k === "pos") { S.asking = true; S.draft = String(S.pos ?? ""); render(); }
    else if (k === "start") start();
    else if (k === "inc" || k === "dec") {
      const cur = Number.parseInt(S.draft, 10);
      const next = Number.isInteger(cur) ? cur + (k === "inc" ? 1 : -1) : 1;
      S.draft = String(Math.max(S.m.first_chapter, Math.min(S.m.last_chapter, next)));
      render();
    }
  });
  // Pull the comma: three stops, by how far the thumb has travelled.
  layer.addEventListener("pointerdown", (e) => {
    if (FRAME || !e.target.closest("[data-act=grip]")) return;
    e.preventDefault();
    const y0 = e.clientY;
    const move = (m) => {
      const dy = m.clientY - y0;
      const k = dy > 240 ? 3 : dy > 120 ? 2 : dy > 30 ? 1 : 0;
      if (k > S.stop) setStop(k);
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  });
  let t = 0;
  addEventListener("resize", () => {
    if (FRAME) return;
    clearTimeout(t);
    t = setTimeout(render, 120);
  });
  addEventListener("pagehide", () => speech.stop());
}

async function boot() {
  S.m = await wiki.open(sid);
  S.pos = position.get(sid);
  await Promise.all([
    '400 40px "Libre Caslon Text"', 'italic 400 26px "Libre Caslon Text"', '700 40px "Libre Caslon Text"',
    '500 15px "Newsreader"', '600 15px "Newsreader"', '700 15px "Newsreader"',
  ].map((f) => document.fonts.load(f)));
  await document.fonts.ready;
  if (S.pos != null) {
    S.view = await wiki.at(S.pos);
    S.scene = pickScene(S.view);
    S.aside = S.scene ? asideOf(S.scene) : null;
  }
  render();
  wire();
  requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));
}
boot();
