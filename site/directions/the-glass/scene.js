// The Glass: the staged surfaces the glass floats over. Every one is a drawing: a reading app, a two-page
// desktop reader, a browser tab, a camera pointed at an e-reader, a title page. The page text is a STAND-IN set
// from the wiki's own words (chapter summary and facts), never the novel's text.
import { breakLines, drawLines } from "./type.js";

export const SYS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"; // staged OS and app chrome only
export const BOOK = "Newsreader";

const fmt = (n) => n.toLocaleString("en-US");

function statusBar(ctx, W, ink, y = 0) {
  ctx.save();
  ctx.fillStyle = ink;
  ctx.font = `600 15px ${SYS}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText("9:41", 30, y + 32);
  const x = W - 30;
  ctx.beginPath();
  ctx.roundRect(x - 25, y + 21, 23, 12, 3.5);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.5;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillRect(x - 23, y + 23, 15, 8);
  ctx.fillRect(x - 1, y + 25, 1.6, 4);
  for (let i = 0; i < 4; i++) ctx.fillRect(x - 58 + i * 5, y + 33 - (i + 1) * 3, 3, (i + 1) * 3);
  ctx.beginPath();
  ctx.arc(x - 36, y + 33, 3, Math.PI * 1.25, Math.PI * 1.75);
  ctx.lineTo(x - 36, y + 33);
  ctx.fill();
  ctx.lineWidth = 1.6;
  for (const rr of [6.5, 10]) { ctx.beginPath(); ctx.arc(x - 36, y + 33, rr, Math.PI * 1.25, Math.PI * 1.75); ctx.stroke(); }
  ctx.restore();
}

// Set paragraphs through one or more frames of equal width (a column, or the two pages of a spread);
// a paragraph that reaches the foot of one frame continues at the head of the next. Returns linked-word boxes.
function flow(ctx, paras, frames, style) {
  const boxes = [];
  let f = 0;
  let y = frames[0].y;
  ctx.font = style.font;
  for (const [i, parts] of paras.entries()) {
    const indent = i && style.indent ? style.indent : 0;
    const lines = breakLines(ctx, parts, frames[f].w, indent);
    // style.skip: the page opens mid-paragraph, as a reading app's page does after a page turn
    let k = i === 0 ? Math.min(style.skip ?? 0, lines.length - 1) : 0;
    while (k < lines.length && f < frames.length) {
      const fr = frames[f];
      const r = drawLines(ctx, lines, k, { ...style, x: fr.x, y, width: fr.w, indent, maxY: fr.y + fr.h });
      boxes.push(...r.boxes);
      k = r.next;
      y = r.bottom;
      if (k < lines.length) {
        f++;
        if (f < frames.length) y = frames[f].y;
      }
    }
    if (f >= frames.length) break;
    y += style.paraGap ?? 0;
    if (y + style.lead > frames[f].y + frames[f].h) {
      f++;
      if (f >= frames.length) break;
      y = frames[f].y;
    }
  }
  return boxes;
}

// Phone reading app, light theme. o: { W, H, chapter, title, book, total, paras }
export function phoneApp(ctx, o) {
  const { W, H } = o;
  ctx.fillStyle = "#fbfbf8";
  ctx.fillRect(0, 0, W, H);
  statusBar(ctx, W, "#161616");
  ctx.fillStyle = "#1b1b1b";
  ctx.font = `300 30px ${SYS}`;
  ctx.fillText("‹", 18, 86);
  ctx.textAlign = "center";
  ctx.font = `600 13px ${SYS}`;
  ctx.fillText(o.chapter ? `Chapter ${o.chapter}` : o.book, W / 2, 72);
  ctx.font = `400 11.5px ${SYS}`;
  ctx.fillStyle = "#86857f";
  if (o.chapter) ctx.fillText(o.title, W / 2, 88);
  ctx.textAlign = "right";
  ctx.fillStyle = "#1b1b1b";
  ctx.font = `500 16px ${SYS}`;
  ctx.fillText("Aa", W - 20, 84);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ecebe6";
  ctx.fillRect(0, 103, W, 1);
  let boxes = [];
  if (o.paras) {
    const mx = o.margin ?? 26;
    boxes = flow(ctx, o.paras, [{ x: mx, y: 122, w: W - mx * 2, h: H - 122 - 74 }], {
      font: `400 17px ${BOOK}`, size: 17, lead: 27.5, indent: 22, color: "#1f1f1c", justify: true, skip: o.skip,
    });
  }
  if (o.total) {
    const y = H - 44;
    ctx.fillStyle = "#e4e3dd";
    ctx.fillRect(26, y, W - 52, 3);
    if (o.chapter) {
      ctx.fillStyle = "#3b3b38";
      ctx.fillRect(26, y, (W - 52) * (o.chapter / o.total), 3);
    }
    ctx.font = `400 11.5px ${SYS}`;
    ctx.fillStyle = "#8b8a84";
    ctx.textAlign = "center";
    ctx.fillText(o.chapter ? `Chapter ${fmt(o.chapter)} of ${fmt(o.total)}` : `${fmt(o.total)} chapters`, W / 2, y + 22);
    ctx.textAlign = "left";
  }
  return boxes;
}

// A title page inside the phone app (the first visit: no chapter known, so no story text at all).
export function titlePagePhone(ctx, o) {
  phoneApp(ctx, { ...o, chapter: null, paras: null });
  const { W } = o;
  ctx.textAlign = "center";
  ctx.fillStyle = "#1f1f1c";
  ctx.font = `italic 400 34px ${BOOK}`;
  const words = o.book.split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > W - 80 && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  lines.push(cur);
  let y = 196;
  for (const l of lines) { ctx.fillText(l, W / 2, y); y += 42; }
  ctx.fillStyle = "#c9c7bf";
  ctx.fillRect(W / 2 - 18, y - 8, 36, 1);
  ctx.font = `400 16px ${BOOK}`;
  ctx.fillStyle = "#55544f";
  ctx.fillText(o.author, W / 2, y + 26);
  ctx.textAlign = "left";
}

// Desktop two-page reader. o: { W, H, chapter, title, book, total, paras, blankLeft, titlePage }
export function deskBook(ctx, o) {
  const { W, H } = o;
  ctx.fillStyle = "#e6e5e0";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#f5f4f1";
  ctx.fillRect(0, 0, W, 52);
  ctx.fillStyle = "#dcdbd5";
  ctx.fillRect(0, 52, W, 1);
  ctx.fillStyle = "#3a3a37";
  ctx.font = `400 13px ${SYS}`;
  ctx.fillText("‹  Library", 22, 31);
  ctx.textAlign = "center";
  ctx.font = `600 13px ${SYS}`;
  ctx.fillText(o.book, W / 2, 31);
  ctx.textAlign = "right";
  ctx.font = `500 15px ${SYS}`;
  ctx.fillText("Aa", W - 24, 32);
  ctx.textAlign = "left";
  const pw = Math.min(610, (W - 120) / 2);
  const top = 78;
  const ph = H - top - 66;
  const lx = W / 2 - pw;
  const rx = W / 2;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.16)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#fdfdfb";
  ctx.fillRect(lx, top, pw * 2, ph);
  ctx.restore();
  const gut = ctx.createLinearGradient(W / 2 - 40, 0, W / 2 + 40, 0);
  gut.addColorStop(0, "rgba(0,0,0,0)");
  gut.addColorStop(0.5, "rgba(0,0,0,0.07)");
  gut.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gut;
  ctx.fillRect(W / 2 - 40, top, 80, ph);
  ctx.font = `italic 400 13px ${BOOK}`;
  ctx.fillStyle = "#97958d";
  ctx.textAlign = "center";
  if (o.chapter) {
    ctx.fillText(`Chapter ${o.chapter}`, lx + pw / 2, top + 36);
    ctx.fillText(o.title, rx + pw / 2, top + 36);
  }
  ctx.textAlign = "left";
  const m = o.margin ?? 64;
  let boxes = [];
  if (o.paras) {
    boxes = flow(ctx, o.paras, [
      { x: lx + m, y: top + 66, w: pw - m * 2 + 8, h: ph - 66 - 40 },
      { x: rx + m - 8, y: top + 66, w: pw - m * 2 + 8, h: ph - 66 - 40 },
    ], { font: `400 19px ${BOOK}`, size: 19, lead: 31, indent: 26, color: "#1f1f1c", justify: true, skip: o.skip });
  }
  if (o.titlePage) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#1f1f1c";
    ctx.font = `italic 400 40px ${BOOK}`;
    ctx.fillText(o.book, rx + pw / 2, top + ph * 0.3);
    ctx.fillStyle = "#c9c7bf";
    ctx.fillRect(rx + pw / 2 - 20, top + ph * 0.3 + 26, 40, 1);
    ctx.font = `400 18px ${BOOK}`;
    ctx.fillStyle = "#55544f";
    ctx.fillText(o.author, rx + pw / 2, top + ph * 0.3 + 62);
    ctx.textAlign = "left";
  }
  if (o.total) {
    const y = H - 30;
    const bx = W / 2 - 220;
    ctx.fillStyle = "#d3d2cb";
    ctx.fillRect(bx, y, 440, 3);
    if (o.chapter) {
      ctx.fillStyle = "#4a4a46";
      ctx.fillRect(bx, y, 440 * (o.chapter / o.total), 3);
    }
    ctx.font = `400 12px ${SYS}`;
    ctx.fillStyle = "#77766f";
    ctx.textAlign = "center";
    ctx.fillText(o.chapter ? `Chapter ${fmt(o.chapter)} of ${fmt(o.total)}` : `${fmt(o.total)} chapters`, W / 2, y + 20);
    ctx.textAlign = "left";
  }
  return boxes;
}

// One cropped page region (frame 2): text placed so that the target link sits at the region's middle.
export function pageCrop(ctx, o) {
  const { x, y, w, h, paras, target, font, size, lead } = o;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = o.bg ?? "#fbfbf8";
  ctx.fillRect(x, y, w, h);
  const style = { font, size, lead, indent: 22, color: "#1f1f1c", justify: true };
  const scratch = document.createElement("canvas").getContext("2d");
  const probe = flow(scratch, paras, [{ x: x + o.pad, y: 0, w: w - o.pad * 2, h: 100000 }], style);
  const hit = probe.find((b) => b.ref === target);
  const shift = hit ? y + h * (o.at ?? 0.5) - (hit.y + lead / 2) : y + 20;
  const boxes = flow(ctx, paras, [{ x: x + o.pad, y: shift, w: w - o.pad * 2, h: 100000 }], style);
  ctx.restore();
  return boxes.filter((b) => b.y >= y && b.y + b.h <= y + h);
}

// A browser window showing a chapter on a reading site (desktop frame 4).
export function browserTab(ctx, o) {
  const { W, H } = o;
  ctx.fillStyle = "#dee1e6";
  ctx.fillRect(0, 0, W, 42);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(70, 8, 300, 34, [10, 10, 0, 0]);
  ctx.fill();
  ctx.fillRect(0, 42, W, 46);
  ctx.fillStyle = "#3c4043";
  ctx.font = `400 12.5px ${SYS}`;
  ctx.fillText(`Chapter ${o.chapter}: ${o.title}`.slice(0, 40), 96, 30);
  ctx.fillText("×", 350, 30);
  ctx.fillStyle = "#5f6368";
  ctx.font = `400 18px ${SYS}`;
  ctx.fillText("←   →   ↻", 20, 72);
  ctx.fillStyle = "#f1f3f4";
  ctx.beginPath();
  ctx.roundRect(130, 50, W - 260, 30, 15);
  ctx.fill();
  ctx.fillStyle = "#3c4043";
  ctx.font = `400 13px ${SYS}`;
  ctx.fillText(`reader.example/books/${o.slug}/${o.chapter}`, 150, 70);
  ctx.fillStyle = "#e3e3e0";
  ctx.fillRect(0, 88, W, 1);
  ctx.fillStyle = "#f6f5f1";
  ctx.fillRect(0, 89, W, H - 89);
  const cw = o.cw ?? 680;
  const cx = (W - cw) / 2 - 120;
  ctx.fillStyle = "#fffffe";
  ctx.fillRect(cx - 50, 89, cw + 100, H - 89);
  ctx.fillStyle = "#1f1f1c";
  ctx.font = `500 30px ${BOOK}`;
  ctx.fillText(`Chapter ${o.chapter}: ${o.title}`, cx, 150);
  ctx.fillStyle = "#e5e4de";
  ctx.fillRect(cx, 172, cw, 1);
  return flow(ctx, o.paras, [{ x: cx, y: 192, w: cw, h: H - 192 - 20 }], {
    font: `400 19px ${BOOK}`, size: 19, lead: 32, indent: 0, paraGap: 16, color: "#232320", justify: false,
  });
}

// A camera's view of an e-reader lying on a table. rect: where the view is drawn. Returns boxes in view space.
export function cameraView(ctx, o) {
  const { x, y, w, h } = o.rect;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, "#9c8a73");
  g.addColorStop(1, "#6f604f");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.globalAlpha = 0.07;
  for (let i = 0; i < 70; i++) {
    const yy = y + rnd() * h;
    ctx.fillStyle = rnd() > 0.5 ? "#3d3226" : "#d9c6a8";
    ctx.fillRect(x, yy, w, 1 + rnd() * 3);
  }
  ctx.globalAlpha = 1;
  // the device: an e-reader, turned a little on the table
  const dw = w * 0.86;
  const dh = Math.min(h * 0.9, dw * 1.36);
  const ang = -0.075;
  const sw = dw * 0.88;
  const sh = dh * 0.8;
  const page = document.createElement("canvas");
  const k = o.ink ?? 2;
  page.width = Math.round(sw * k);
  page.height = Math.round(sh * k);
  const p = page.getContext("2d");
  p.scale(k, k);
  p.fillStyle = "#e2e1da";
  p.fillRect(0, 0, sw, sh);
  const fs = o.fontSize ?? 13;
  p.fillStyle = "#6a6964";
  p.font = `400 ${fs * 0.78}px ${SYS}`;
  p.textAlign = "center";
  p.fillText(`Chapter ${o.chapter}`, sw / 2, fs * 1.7);
  p.textAlign = "left";
  const inner = flow(p, o.paras, [{ x: fs * 1.3, y: fs * 2.6, w: sw - fs * 2.6, h: sh - fs * 4.4 }], {
    font: `400 ${fs}px ${BOOK}`, size: fs, lead: fs * 1.5, indent: fs * 1.2, color: "#2b2b29", justify: true, skip: o.skip,
  });
  p.fillStyle = "#77766f";
  p.font = `400 ${fs * 0.7}px ${SYS}`;
  p.textAlign = "center";
  p.fillText(`${o.chapter} / ${fmt(o.total)}`, sw / 2, sh - fs * 0.9);
  const cxD = x + w / 2;
  const cyD = y + h / 2 + h * 0.01;
  ctx.save();
  ctx.translate(cxD, cyD);
  ctx.rotate(ang);
  ctx.shadowColor = "rgba(20,12,4,0.45)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = "#2c2d2f";
  ctx.beginPath();
  ctx.roundRect(-dw / 2, -dh / 2, dw, dh, dw * 0.06);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const sx = -sw / 2;
  const sy = -dh / 2 + (dw - sw) / 2;
  ctx.drawImage(page, sx, sy, sw, sh);
  const sheen = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
  sheen.addColorStop(0, "rgba(255,255,255,0.10)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(0,0,0,0.06)");
  ctx.fillStyle = sheen;
  ctx.fillRect(sx, sy, sw, sh);
  ctx.restore();
  const vig = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.3, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(0,0,0,0.38)");
  ctx.fillStyle = vig;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  // map the page's linked boxes into the view: rotate about the device centre
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const sx0 = -sw / 2;
  const sy0 = -dh / 2 + (dw - sw) / 2;
  return inner.map((b) => {
    const lx = sx0 + b.x + b.w / 2;
    const ly = sy0 + b.y + b.h / 2;
    const vx = cxD + lx * cos - ly * sin;
    const vy = cyD + lx * sin + ly * cos;
    return { ...b, x: vx - b.w / 2, y: vy - b.h / 2, angle: ang };
  });
}

// The phone camera app around the view (frame 4, phone).
export function cameraApp(ctx, o) {
  const { W, H } = o;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  statusBar(ctx, W, "#ffffff");
  const top = 92;
  const bottom = H - 150;
  const boxes = cameraView(ctx, { ...o, rect: { x: 0, y: top, w: W, h: bottom - top } });
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.beginPath();
  ctx.arc(W / 2, H - 92, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffd60a";
  ctx.font = `600 12px ${SYS}`;
  ctx.textAlign = "center";
  ctx.fillText("1×", W / 2, H - 88);
  ctx.textAlign = "left";
  return boxes;
}

// A phone held in the frame (desktop frame 4 inset), showing the camera app.
export function phoneInset(ctx, o) {
  const { x, y, w, h } = o.rect;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = "#121212";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 34);
  ctx.fill();
  ctx.restore();
  const b = 9;
  const sx = x + b;
  const sy = y + b;
  const sw = w - b * 2;
  const sh = h - b * 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(sx, sy, sw, sh, 26);
  ctx.clip();
  ctx.fillStyle = "#000";
  ctx.fillRect(sx, sy, sw, sh);
  const boxes = cameraView(ctx, { ...o, rect: { x: sx, y: sy + 40, w: sw, h: sh - 110 } });
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.beginPath();
  ctx.arc(sx + sw / 2, sy + sh - 36, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffd60a";
  ctx.font = `600 10px ${SYS}`;
  ctx.textAlign = "center";
  ctx.fillText("1×", sx + sw / 2, sy + sh - 32);
  ctx.textAlign = "left";
  ctx.restore();
  return boxes;
}
