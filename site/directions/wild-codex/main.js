// Lines of Force: a concept sketch. Names are poles; every sentence the reader has read is a line of
// force between the names it mentions. All data comes through core/wiki.js.
import { refIds, rangeText, REF } from "../../core/gate.js";
import { Wiki, position } from "../../core/wiki.js";

const qs = new URLSearchParams(location.search);
const SID = qs.get("series") || "lotm";
const FRAME = Number.parseInt(qs.get("frame") ?? "1", 10) || 1;
const W = innerWidth, H = innerHeight, PHONE = W < 600;
const INK = "#e6f0f7", AMBER = "#ffc46b", BG = "#0d2e52";
const SERIF = '"Old Standard TT", serif', DISPLAY = '"Playfair Display", serif';
const $ = (id) => document.getElementById(id);

const cv = $("plate");
const dpr = Math.min(devicePixelRatio || 1, 2);
cv.width = W * dpr; cv.height = H * dpr;
const ctx = cv.getContext("2d");
ctx.scale(dpr, dpr);

// Seeded randomness, so every frame is the same on every load.
let seed = 20261210;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

const widths = new Map();
function cw(ch) {
  const k = ctx.font + ch;
  if (!widths.has(k)) widths.set(k, ctx.measureText(ch).width);
  return widths.get(k);
}
const tw = (s) => { let w = 0; for (const ch of s) w += cw(ch); return w; };

let view = null;
const plain = (t, v = view) => String(t).replace(REF, (m, id, lab) => lab ?? (v.entities.get(id)?.name ?? id.replace(/-/g, " ")));
const named = (f) => new Set([f.about, ...refIds(f.text)]);
const between = (v, a, b) => [...v.facts.values()].filter((f) => { const s = named(f); return s.has(a) && s.has(b); });

// One line of force: a circular arc through A and B whose apex is h px above the chord (negative: below),
// with text set along it, glyph by glyph, centred on the apex. The exact field line of a 2D dipole.
function arcLine(A, B, h, text, o = {}) {
  let [ax, ay, bx, by] = [A.x, A.y, B.x, B.y];
  if (bx < ax) [ax, ay, bx, by] = [bx, by, ax, ay];
  const a = Math.hypot(bx - ax, by - ay) / 2;
  const Hh = Math.max(Math.abs(h), 0.6), sg = h >= 0 ? -1 : 1;
  const R = (a * a + Hh * Hh) / (2 * Hh), d = R - Hh, cy = -sg * d;
  const fmax = Math.atan2(a, d), sMax = R * fmax;
  const pt = (f) => [R * Math.sin(f), cy + sg * R * Math.cos(f)];
  ctx.save();
  ctx.translate((ax + bx) / 2, (ay + by) / 2);
  ctx.rotate(Math.atan2(by - ay, bx - ax));
  ctx.font = `${o.italic ? "italic " : ""}${o.size ?? 10}px ${SERIF}`;
  let s = text ?? "";
  const room = Math.min(o.room ?? Infinity, 2 * sMax * (o.fill ?? 0.72));
  if (s && tw(s) > room) {
    const words = s.split(" ");
    while (words.length > 1 && tw(`${words.join(" ")}…`) > room) words.pop();
    s = `${words.join(" ")}…`;
  }
  const w = s ? tw(s) : 0, gap = s ? w / 2 + 7 : 0;
  ctx.strokeStyle = o.color ?? INK; ctx.globalAlpha = o.hair ?? 0.3; ctx.lineWidth = o.lw ?? 0.6;
  for (const [f0, f1] of s ? [[-fmax, -gap / R], [gap / R, fmax]] : [[-fmax, fmax]]) {
    if (f1 <= f0) continue;
    ctx.beginPath();
    const n = Math.max(8, Math.ceil(((f1 - f0) * R) / 9));
    for (let i = 0; i <= n; i++) { const [x, y] = pt(f0 + ((f1 - f0) * i) / n); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke();
  }
  if (s) {
    ctx.fillStyle = o.color ?? INK; ctx.globalAlpha = o.alpha ?? 0.9; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    let at = -w / 2;
    for (const ch of s) {
      const c = cw(ch), f = (at + c / 2) / R, [x, y] = pt(f);
      ctx.save(); ctx.translate(x, y); ctx.rotate(-sg * f); ctx.fillText(ch, 0, (o.size ?? 10) * 0.32); ctx.restore();
      at += c;
    }
  }
  ctx.restore();
}

// A sentence set as a paragraph whose lines are the lines of force nearest the axis.
function lens(A, B, text, size, width, pitch, chapter) {
  ctx.font = `${size}px ${SERIF}`;
  const lines = [];
  let cur = "";
  for (const word of text.split(" ")) {
    if (cur && tw(`${cur} ${word}`) > width) { lines.push(cur); cur = word; } else cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) lines.push(cur);
  const mid = (lines.length - 1) / 2;
  lines.forEach((ln, i) => arcLine(A, B, (mid - i) * pitch, ln, { size, alpha: 1, hair: 0.5, lw: 0.8, fill: 0.95 }));
  const top = (mid + 1) * pitch;
  ctx.save();
  ctx.font = `italic ${Math.round(size * 0.72)}px ${SERIF}`; ctx.fillStyle = AMBER; ctx.textAlign = "center";
  ctx.fillText(`chapter ${chapter}`, (A.x + B.x) / 2, (A.y + B.y) / 2 - top - (PHONE ? 2 : 6));
  ctx.restore();
  return lines.length * pitch / 2;
}

// Iron filings: short dashes aligned with the field of the given charges [{x, y, q}].
function filings(charges, alpha = 0.13) {
  const step = PHONE ? 13 : 17;
  ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 0.7;
  for (let y = step / 2; y < H; y += step) for (let x = step / 2; x < W; x += step) {
    const px = x + (rnd() - 0.5) * step, py = y + (rnd() - 0.5) * step;
    let ex = 0, ey = 0;
    for (const c of charges) { const dx = px - c.x, dy = py - c.y, r2 = dx * dx + dy * dy + 30; ex += (c.q * dx) / r2; ey += (c.q * dy) / r2; }
    const m = Math.hypot(ex, ey); if (!m) continue;
    const L = 3.2, ux = (ex / m) * L, uy = (ey / m) * L;
    ctx.globalAlpha = alpha * Math.min(1, 0.35 + m * 90);
    ctx.beginPath(); ctx.moveTo(px - ux, py - uy); ctx.lineTo(px + ux, py + uy); ctx.stroke();
  }
  ctx.restore();
}

function ground() {
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) { // uneven wash, as on a sun print
    const x = rnd() * W, y = rnd() * H, r = (0.15 + rnd() * 0.4) * Math.max(W, H);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rnd() < 0.5 ? "rgba(30,84,138,0.20)" : "rgba(4,22,44,0.22)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}

// A pole: the name itself, over a cleared patch so the lines seem to leave it. held: a touch ring.
function pole(p, name, size, o = {}) {
  ctx.save();
  ctx.font = `800 ${size}px ${DISPLAY}`;
  const parts = o.stack && name.includes(" ") ? [name.slice(0, name.lastIndexOf(" ")), name.slice(name.lastIndexOf(" ") + 1)] : [name];
  const w = Math.max(...parts.map((s) => ctx.measureText(s).width)), lh = size * 1.02, h = parts.length * lh;
  const align = o.align ?? "center";
  const cx = align === "left" ? p.x + (o.dx ?? 10) + w / 2 : align === "right" ? p.x - (o.dx ?? 10) - w / 2 : p.x;
  const cy = p.y + (o.dy ?? 0);
  ctx.fillStyle = BG; ctx.globalAlpha = 0.93;
  ctx.beginPath(); ctx.ellipse(cx, cy, w / 2 + size * 0.45, h / 2 + size * 0.3, 0, 0, 7); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = o.color ?? INK; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  parts.forEach((s, i) => ctx.fillText(s, cx, cy + (i - (parts.length - 1) / 2) * lh));
  if (o.sub) { ctx.font = `italic ${Math.max(11, size * 0.3)}px ${SERIF}`; ctx.fillStyle = AMBER; ctx.fillText(o.sub, cx, cy + h / 2 + Math.max(11, size * 0.3) * 0.9); }
  if (o.held) {
    ctx.strokeStyle = AMBER; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.95;
    const rr = Math.max(w / 2 + size * 0.62, h / 2 + size * 0.5);
    ctx.setLineDash([2, 6]); ctx.beginPath(); ctx.ellipse(cx, cy, rr, Math.max(h / 2 + size * 0.5, rr * 0.62), 0, 0, 7); ctx.stroke();
  }
  ctx.restore();
}

const say = (where, what, edge) => { $("where").textContent = where; $("what").textContent = what; $("edge").textContent = edge; };
const gapNote = (v) => (v.missing.length ? ` Chapters ${rangeText(v.missing)} are not written in the wiki yet.` : "");

// Two names held: the dipole. Above the axis, sentences about a; below, sentences about b or anyone else.
function pairPlate(v, a, b, atLabel) {
  const ea = v.entities.get(a), eb = v.entities.get(b);
  const all = between(v, a, b).sort((x, y) => y.chapter - x.chapter || y.order - x.order);
  const A = PHONE ? { x: 26, y: H * 0.5 } : { x: 178, y: H * 0.52 };
  const B = PHONE ? { x: W - 26, y: H * 0.5 } : { x: W - 178, y: H * 0.52 };
  ground();
  filings([{ ...A, q: 1 }, { ...B, q: -1 }]);
  const [latest, ...rest] = all;
  let half = 0;
  if (latest) half = lens(A, B, plain(latest.text, v), PHONE ? 15 : 21, PHONE ? (W - 52) * 0.5 : 560, PHONE ? 23 : 33, latest.chapter);
  const up = rest.filter((f) => f.about === a), down = rest.filter((f) => f.about !== a);
  const span = (PHONE ? H * 0.5 - 150 : H * 0.5 - 62) - half - 30;
  for (const [list, dir] of [[up, 1], [down, -1]]) {
    const gapPx = Math.min(PHONE ? 30 : 30, span / Math.max(list.length, 1));
    list.forEach((f, i) => {
      const size = PHONE ? 8.5 : i < 4 ? 11 : 10;
      arcLine(A, B, dir * (half + 30 + i * gapPx), `${f.chapter}   ${plain(f.text, v)}`, { size, alpha: Math.max(0.5, 0.92 - i * 0.04), fill: PHONE ? 0.6 : 0.7 });
    });
  }
  const size = PHONE ? 24 : 50;
  pole(A, ea.name, size, PHONE ? { held: true, stack: true, align: "left", dx: -14, dy: -H * 0.5 + 150 } : { held: true, stack: true });
  pole(B, eb.name, size, PHONE ? { held: true, stack: true, align: "right", dx: -14, dy: H * 0.5 - 150 } : { held: true, stack: true });
  const chs = all.map((f) => f.chapter);
  say(`${wiki.manifest.title}, ${atLabel}`,
    all.length ? `Held: ${ea.name} and ${eb.name}. ${all.length} sentence${all.length === 1 ? "" : "s"} name both, chapter${all.length === 1 ? "" : "s"} ${rangeText([Math.min(...chs), Math.max(...chs)]).replace(",", " to")}. Above the axis they are said of ${ea.name}; below, of ${eb.name}.` : "Nothing you have read puts these two in one sentence.",
    `Every line is a sentence you have read. Nothing past chapter ${pos} is on this plate, or on this device.${gapNote(v)}`);
  return all;
}

// One name and its company: each sentence that names it is a line to the other name it mentions most.
function starPlate(v, id, from, title, sub) {
  const e = v.entities.get(id);
  const facts = [...v.facts.values()].filter((f) => f.chapter >= from && named(f).has(id));
  const tally = new Map();
  for (const f of facts) for (const o of named(f)) if (o !== id && v.entities.has(o)) tally.set(o, (tally.get(o) ?? 0) + 1);
  const partners = [...tally.entries()].sort((x, y) => y[1] - x[1]).slice(0, PHONE ? 5 : 9).map(([pid]) => pid);
  const lines = new Map(partners.map((p) => [p, []]));
  let alone = 0;
  for (const f of facts) {
    const p = partners.find((q) => named(f).has(q));
    if (p) lines.get(p).push(f); else alone++;
  }
  const C = PHONE ? { x: 30, y: H * 0.5 } : { x: 250, y: H * 0.5 };
  // Partners fan out to the right, thickest bundle nearest the axis.
  const order = []; partners.forEach((p, i) => (i % 2 ? order.push(p) : order.unshift(p)));
  const total = order.reduce((n, p) => n + lines.get(p).length + 2.2, 0);
  let acc = 0;
  const pts = new Map();
  order.forEach((p, i) => {
    const share = lines.get(p).length + 2.2;
    const t = (acc + share / 2) / total; acc += share;
    const ang = (t - 0.5) * (PHONE ? 2.2 : 2.0);
    const r = PHONE ? W - 150 - (i % 2) * 36 : (i % 2 ? 0.62 : 0.5) * W + 40;
    pts.set(p, { x: C.x + r * Math.cos(ang) * (PHONE ? 0.92 : 1), y: C.y + (PHONE ? H * 0.42 : H * 0.47) * Math.sin(ang) / Math.sin(PHONE ? 1.1 : 1.0) });
  });
  ground();
  filings([{ ...C, q: facts.length }, ...order.map((p) => ({ ...pts.get(p), q: -lines.get(p).length * 1.6 }))], 0.11);
  for (const p of order) {
    const P = pts.get(p), fs = lines.get(p).sort((x, y) => y.chapter - x.chapter || y.order - x.order);
    const gapPx = PHONE ? 11 : 15, mid = (fs.length - 1) / 2;
    fs.forEach((f, i) => arcLine(C, P, (mid - i) * gapPx * 2.1, `${f.chapter}   ${plain(f.text, v)}`,
      { size: PHONE ? 8 : i === 0 ? 11.5 : 10, alpha: i === 0 ? 1 : 0.78, fill: 0.6 }));
  }
  for (const p of order) {
    const n = lines.get(p).length;
    pole(pts.get(p), v.entities.get(p).name.length > 26 ? `${v.entities.get(p).name.slice(0, 24)}…` : v.entities.get(p).name, PHONE ? 13 : 19,
      { align: "left", dx: 8, sub: `${n} sentence${n === 1 ? "" : "s"}` });
  }
  pole(C, e.name, PHONE ? 26 : 50, PHONE ? { stack: true, held: true, align: "left", dx: -18, dy: -74 } : { stack: true, held: true, sub });
  say(`${wiki.manifest.title}, ${title}`,
    `Held: ${e.name}. ${facts.length} sentences name it${from > 1 ? ` in chapters ${from} to ${v.pos}` : ""}; each is a line to the other name it mentions. ${alone} name no one on this plate.`,
    `Line count is sentence count. Nothing past chapter ${pos} is on this plate, or on this device.${gapNote(v)}`);
}

// A small dipole for the strip in frame 4: n hairlines between two labels.
function mini(x, y, w, n, left, right, cap) {
  const A = { x, y }, B = { x: x + w, y };
  for (let i = 0; i < n; i++) arcLine(A, B, (i - (n - 1) / 2) * (PHONE ? 5 : 7), "", { hair: 0.8, lw: 0.8 });
  ctx.save(); ctx.fillStyle = INK; ctx.font = `italic ${PHONE ? 9 : 12}px ${SERIF}`; ctx.textAlign = "center";
  ctx.fillText(right, x + w / 2, y + (PHONE ? 30 : 44)); ctx.fillStyle = AMBER;
  ctx.fillText(cap, x + w / 2, y - (PHONE ? 22 : 34)); ctx.restore();
}

const wiki = new Wiki("../../data");
let pos = 279;

async function main() {
  await wiki.open(SID);
  pos = position.get(SID) ?? wiki.manifest.extracted_through;
  view = await wiki.at(pos);
  await Promise.all([`800 50px ${DISPLAY}`, `21px ${SERIF}`, `italic 15px ${SERIF}`].map((f) => document.fonts.load(f)));
  const last = view.chapters[view.chapters.length - 1].chapter;
  // The pair of the moment: the two names the reader's last ten chapters put in the most sentences together.
  const count = new Map();
  for (const f of view.facts.values()) {
    if (f.chapter < last - 9) continue;
    const ids = [...named(f)].filter((id) => view.entities.has(id)).sort();
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) count.set(`${ids[i]}|${ids[j]}`, (count.get(`${ids[i]}|${ids[j]}`) ?? 0) + 1);
  }
  const best = [...count.entries()].map(([k]) => k.split("|")).map(([a, b]) => [a, b, between(view, a, b).length]).sort((x, y) => y[2] - x[2])[0];
  const tally = new Map();
  for (const f of view.facts.values()) if (f.chapter >= last - 9) for (const id of named(f)) tally.set(id, (tally.get(id) ?? 0) + 1);
  const centre = [...tally.entries()].filter(([id]) => view.entities.has(id)).sort((x, y) => y[1] - x[1])[0][0];
  const [a, b] = best[0] === centre ? [best[0], best[1]] : [best[1], best[0]];

  if (FRAME === 2) {
    const c = view.byChapter.get(last);
    starPlate(view, centre, last - 9, `chapters ${last - 9} to ${last}`, `you finished chapter ${pos}${c ? `: ${c.title}` : ""}`);
  } else if (FRAME === 3) {
    // An entry: someone the book has not mentioned lately, and who was first met under another name.
    const cand = [...view.entities.values()].filter((e) => e.nameSince && e.id !== centre).sort((x, y) => y.facts.length - x.facts.length)[0]
      ?? view.entities.get(b);
    const was = cand.aliases[0];
    starPlate(view, cand.id, 1, `everything by chapter ${pos}`,
      was && cand.nameSince ? `first met as ${was.name}, chapter ${was.chapter}; named in chapter ${cand.nameSince}; last seen chapter ${cand.lastSeen}` : `last seen chapter ${cand.lastSeen}`);
  } else if (FRAME === 4) {
    const cand = [...view.entities.values()].filter((e) => e.nameSince && e.id !== centre).sort((x, y) => y.facts.length - x.facts.length)[0];
    const n = cand.nameSince - 1;
    const then = await wiki.at(n);
    const main0 = between(view, centre, cand.id)[0] ? centre : [...named(cand.facts[0])].find((id) => id !== cand.id && then.entities.has(id)) ?? centre;
    pairPlate(then, main0, cand.id, `scrubbed back to chapter ${n}`);
    const all = between(view, main0, cand.id);
    const stops = [n, cand.nameSince, ...[0.35, 0.7].map((t) => all[Math.floor(all.length * t)]?.chapter).filter((c) => c > cand.nameSince), pos];
    const w = PHONE ? 62 : 150, y = PHONE ? H - 150 : H - 150, x0 = PHONE ? 14 : W / 2 - (stops.length * (w + 60)) / 2 + 30;
    stops.forEach((c, i) => {
      const k = all.filter((f) => f.chapter <= c).length;
      mini(x0 + i * (w + (PHONE ? 12 : 60)), y, w, k, "", c < cand.nameSince ? then.entities.get(cand.id).name : cand.name, `ch ${c}: ${k}`);
    });
    $("what").textContent = `Chapter ${n}: one pole has no name yet, and ${between(then, main0, cand.id).length === 1 ? "one sentence lies" : "few sentences lie"} between them. The strip is the same pair at chapters you have since passed.`;
  } else {
    pairPlate(view, a, b, `at chapter ${pos}`);
  }
  document.documentElement.dataset.cwReady = "1";
}

main().catch((err) => {
  $("what").textContent = `Could not draw: ${err.message}`;
  console.error(err);
});
