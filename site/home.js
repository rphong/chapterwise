// The plain home page: the library. Lists every book, where you are in it, and a way in.
// Design directions of kind "home" replace this page; they use the same three calls.
import { Wiki, position } from "./core/wiki.js";
import { bookHref } from "./core/routes.js";
import { rangeText } from "./core/gate.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const wiki = new Wiki("data");

async function init() {
  const main = document.querySelector("#main");
  let index;
  try {
    index = await wiki.index();
  } catch (err) {
    main.innerHTML = `<p class="note">No data built yet. Run <code>python -m chapterwise build</code>. (${esc(err.message)})</p>`;
    return;
  }
  const books = await Promise.all(index.series.map(async (s) => ({ ...s, m: await wiki.manifestOf(s.id), pos: position.get(s.id) })));
  main.innerHTML = `<h1>Your library</h1><div class="cards">${books.map((b) => {
    const covered = (b.m.covered ?? []).flatMap(([a, z]) => Array.from({ length: z - a + 1 }, (_, i) => a + i));
    return `<article class="card">
      <h3><a href="${esc(bookHref(b.id))}">${esc(b.title)}</a></h3>
      <p class="muted">${b.m.author ? `${esc(b.m.author)} · ` : ""}chapters ${b.m.first_chapter}–${b.m.last_chapter}</p>
      <p>${b.pos == null ? "Not started." : `You have finished chapter <b>${b.pos}</b>.`}</p>
      <p class="muted">The wiki covers chapters ${esc(rangeText(covered))} so far.</p>
      <p><a class="primary-link" href="${esc(bookHref(b.id))}">${b.pos == null ? "Start" : "Continue"} &rarr;</a></p>
    </article>`;
  }).join("")}</div>`;
  document.documentElement.dataset.cwReady = "1";
}

init();
