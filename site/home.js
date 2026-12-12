// Other "home" designs use the same three calls for the book list, coverage and reading progress.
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
    main.innerHTML = `<p class="note">Couldn’t load the library. Check the output of <code>python -m chapterwise build</code>. (${esc(err.message)})</p>`;
    return;
  }
  const books = await Promise.all(index.series.map(async (s) => ({ ...s, m: await wiki.manifestOf(s.id), pos: position.get(s.id) })));
  main.innerHTML = `<h1>Library</h1><div class="cards">${books.map((b) => {
    const covered = (b.m.covered ?? []).flatMap(([a, z]) => Array.from({ length: z - a + 1 }, (_, i) => a + i));
    return `<article class="card">
      <h3><a href="${esc(bookHref(b.id))}">${esc(b.title)}</a></h3>
      <p class="muted">${b.m.author ? `${esc(b.m.author)} · ` : ""}Ch ${b.m.first_chapter}–${b.m.last_chapter}</p>
      <p>${b.pos == null ? "No progress saved" : `Read through chapter <b>${b.pos}</b>`}</p>
      <p class="muted">Wiki chapters ${esc(rangeText(covered))}</p>
      <p><a class="primary-link" href="${esc(bookHref(b.id))}">${b.pos == null ? "Set chapter" : "Open wiki"} &rarr;</a></p>
    </article>`;
  }).join("")}</div>`;
  document.documentElement.dataset.cwReady = "1";
}

init();
