// Previously: the refresher as a film. This file boots the page, asks cut.js for the cut list,
// stages one shot of it (?frame=1..4) through scene.js and draws the player chrome.
import { REF } from "../../core/gate.js";
import { bookHref, href } from "../../core/routes.js";
import { Wiki, position } from "../../core/wiki.js";
import { cut } from "./cut.js";
import { drawScene } from "./scene.js";

const qs = new URLSearchParams(location.search);
const sid = qs.get("series") || "lotm";
const FRAME = Math.min(4, Math.max(1, Number.parseInt(qs.get("frame") ?? "1", 10) || 1));
const $ = (s) => document.querySelector(s);
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ESC[c]);
const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.cwReady = "1"; }));

const wiki = new Wiki("../../data");
const man = await wiki.open(sid);
const pos = position.get(sid);
const view = pos == null ? null : await wiki.at(pos);

if (!view || !view.chapters.length) {
  $("#what").textContent = man.title;
  $("#card").innerHTML = "<p>Set the chapter you have finished in the wiki first. There is nothing to recap yet.</p>";
  ready();
} else {
  await Promise.all(['900 100px "Fraunces"', 'italic 600 30px "Fraunces"', '500 30px "Newsreader"', '700 30px "Newsreader"']
    .map((f) => document.fonts.load(f)));
  const nameOf = (id) => view.entities.get(id)?.name ?? id.replace(/-/g, " ");
  const rich = (t) => esc(t).replace(REF, (m, id, lab) => `<b>${lab ?? esc(nameOf(id))}</b>`);
  const wikiAt = bookHref(sid, "../../");
  const linked = (t) => esc(t).replace(REF, (m, id, lab) => (view.entities.has(id)
    ? `<a href="${wikiAt}${href.entity(id)}">${lab ?? esc(nameOf(id))}</a>` : (lab ?? esc(nameOf(id)))));

  const film = cut(view);
  const { shots } = film;
  const beats = shots.filter((s) => s.kind === "beat");
  const pairs = shots.filter((s) => s.kind === "pair");
  const shot = [shots.find((s) => s.kind === "name"), beats[Math.floor(beats.length / 2)], pairs[pairs.length - 1],
    shots[shots.length - 1]][FRAME - 1] ?? shots[shots.length - 1];
  $("#pic").dataset.kind = shot.kind;
  drawScene({ view, film, shot, rich, esc });

  // Player chrome: the timeline is the chapter range; every tick is a cut.
  const c = shot.st.c;
  const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const KIND = { name: "a name", beat: "a sentence", pair: "two names", here: "your place" };
  $("#what").textContent = `${man.title}, chapters ${film.from} to ${film.to}`;
  $("#slate").innerHTML = `<b>${mmss(shot.t + shot.dur / 2)} / ${mmss(film.total)}</b>`
    + `<span>Shot ${shots.indexOf(shot) + 1} of ${shots.length}: ${KIND[shot.kind]}</span>`
    + `<span>cut from chapter ${c.chapter}, ${esc(c.title)}</span>`;
  const mine = shots.filter((s) => s.st.c === c);
  const part = (mine.indexOf(shot) + 0.5) / mine.length;
  $("#track").innerHTML = film.film.map((ch) => {
    const own = shots.filter((s) => s.st.c === ch);
    const ticks = own.slice(1).map((s, j) => `<u style="left:${(((j + 1) / own.length) * 100).toFixed(1)}%"></u>`).join("");
    const fill = ch === c ? ` style="background:linear-gradient(to right,rgba(239,233,220,.62) ${(part * 100).toFixed(1)}%,rgba(239,233,220,.2) ${(part * 100).toFixed(1)}%)"` : "";
    return `<div class="${ch.chapter < c.chapter ? "done" : ""}"${fill}><em>${ch.chapter}</em>${ticks}</div>`;
  }).join("") + `<s style="left:${(((film.film.indexOf(c) + part) / film.film.length) * 100).toFixed(2)}%"></s>`;

  // The line of the shot, as a film credit. Names in it are links into the wiki.
  const card = $("#card");
  if (shot.kind === "name") {
    const e = shot.st.newcomer;
    const fact = c.facts.find((f) => f.about === e.id)?.text ?? shot.st.hero.text;
    card.innerHTML = `<small>First appears in chapter ${c.chapter}</small><p>${linked(fact)}</p>`;
  } else if (shot.kind === "pair") {
    card.className = "bc";
    card.innerHTML = `<p>${linked(shot.st.hero.text)}</p>`;
  } else if (shot.kind === "here") {
    const ss = shot.st.ss;
    card.innerHTML = `<small>Chapter ${c.chapter} of ${man.last_chapter}: ${esc(c.title)}</small><p>${linked(ss[ss.length - 1].text)}</p>`
      + "<small>Nothing after this chapter has been downloaded.</small>";
  }
  ready();
}
