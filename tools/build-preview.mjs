// Build the deployable preview into dist/: the static site, a light index of the design directions
// (one contact sheet and live links each), and files asking search engines to stay away.
//
//   node tools/build-preview.mjs                 every direction that has a page
//   node tools/build-preview.mjs --only a,b      only these directions (the plain pages are always built)
//   node tools/capture.mjs --dist [--only ...]   gate the built pages before they go anywhere
//   node tools/publish-preview.mjs --base https://<host>   all of it as one chain: build, gate, upload, gate live
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { directions, BOOK_STATES, SKETCH_FRAMES } from "./capture.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const site = join(root, "site");
const dist = join(root, "dist");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const at = process.argv.indexOf("--only");
const only = at >= 0 ? (process.argv[at + 1] ?? "").split(",").filter(Boolean) : null;
// Without --only, build every registered direction that is not shelved (a shelved folder may not even build).
process.env.CW_DIRECTIONS = (only ?? directions().filter((d) => d.status !== "baseline" && d.status !== "shelved").map((d) => d.slug)).join(",") || "-";

await build({ configFile: join(root, "vite.config.mjs"), logLevel: "warn" });

writeFileSync(join(dist, "_headers"), "/*\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n");
writeFileSync(join(dist, "robots.txt"), "User-agent: *\nDisallow: /\n");
// A random id (no date in it) so tools/publish-preview.mjs can tell when the site is serving this build.
writeFileSync(join(dist, "build.txt"), randomUUID() + "\n");
// Cloudflare Pages treats a site with no top-level 404.html as a single-page app: every unknown path gets the
// home page and a 200. With this file a chapter block that was never built is a real 404.
writeFileSync(join(dist, "404.html"), "<!doctype html>\n<meta charset=\"utf-8\">\n<meta name=\"robots\" content=\"noindex,nofollow\">\n<title>Not found - Chapterwise</title>\n<p>Nothing here. <a href=\"/directions/\">The design directions</a>.</p>\n");

const all = directions().filter((d) => (only ? only.includes(d.slug) || d.status === "baseline" : d.status !== "shelved"));
const missing = all.filter((d) => !existsSync(join(dist, d.path)));
if (missing.length) throw new Error(`not in the build: ${missing.map((d) => d.slug).join(", ")}`);

function card(d) {
  const live = d.slug === "plain-home" ? "../index.html" : d.slug === "plain" ? "../book.html" : `${d.slug}/index.html`;
  const sheet = join(site, "directions", d.slug, "shots", "sheet.jpg");
  let img = "";
  if (existsSync(sheet)) {
    mkdirSync(join(dist, "directions", d.slug), { recursive: true });
    copyFileSync(sheet, join(dist, "directions", d.slug, "sheet.jpg"));
    img = `<a href="${esc(d.slug)}/sheet.jpg"><img loading="lazy" src="${esc(d.slug)}/sheet.jpg" alt="Screens of ${esc(d.title)}"></a>`;
  }
  const open = d.kind === "home" ? live : `${live}?series=${d.series}#/`;
  const q = d.kind === "home" ? "" : `series=${d.series}&`;
  const frames = SKETCH_FRAMES.map((k) => `<a href="${esc(`${live}?${q}frame=${k}`)}">frame ${k}</a>`).join("");
  const routes = d.kind === "home" ? [] : BOOK_STATES[d.series].filter((s) => s.pos === 279 && s.id !== "recap");
  const link = (s) => `<a href="${esc(`${live}?series=${d.series}${s.hash}`)}">${esc(s.id)}</a>`;
  // A sketch has four staged frames and no routes; a proof of concept has both a live page and its frames.
  const deep = d.stage === "sketch" ? frames
    : d.stage === "poc" ? frames + routes.filter((s) => s.id === "character").map(link).join("")
    : routes.map(link).join("");
  return `<article>
  <h3>${esc(d.title)}</h3>
  <p class="meta">${esc([d.slug, d.model, d.status, d.techniques?.join(", ")].filter(Boolean).join(" · "))}</p>
  ${img}
  <p><a class="open" href="${esc(open)}">Open live</a></p>${deep ? `<p class="deep">${deep}</p>` : ""}
</article>`;
}
const group = (d) => (d.status === "baseline" ? "plain" : d.stage === "poc" ? "poc" : d.stage === "sketch" ? "sketch" : d.kind);
const section = (key, title, note) => {
  const list = all.filter((d) => group(d) === key);
  return list.length ? `<h2>${title}</h2><p class="note">${note}</p>${list.map(card).join("\n")}` : "";
};

mkdirSync(join(dist, "directions"), { recursive: true });
writeFileSync(join(dist, "directions", "index.html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Chapterwise · design directions</title>
<style>
body{margin:0 auto;max-width:980px;padding:20px 16px 60px;font:17px/1.45 system-ui,sans-serif;background:#121216;color:#e6e6ea}
h1{font-size:24px;margin:6px 0 4px}h2{font-size:19px;margin:34px 0 2px}h3{font-size:18px;margin:0 0 2px}
.note,.meta{color:#9a9aa6;margin:0 0 12px;font-size:14px}
article{background:#1b1b22;border:1px solid #2c2c36;border-radius:12px;padding:14px;margin:0 0 16px}
img{display:block;width:100%;height:auto;border-radius:6px}
a{color:#9cc8ff}.open{display:inline-block;margin-top:12px;padding:12px 20px;border-radius:8px;background:#e6e6ea;color:#121216;font-weight:600;text-decoration:none}
.deep{margin:10px 0 0;display:flex;flex-wrap:wrap;gap:8px}.deep a{padding:10px 14px;border:1px solid #3a3a48;border-radius:8px;text-decoration:none;text-transform:capitalize}
.pos{background:#1b1b22;border:1px solid #2c2c36;border-radius:12px;padding:12px 14px;margin:14px 0}.pos p{margin:0 0 8px}
.pos button{font:inherit;margin:0 8px 6px 0;padding:10px 16px;border-radius:8px;border:1px solid #3a3a48;background:#24242c;color:#e6e6ea}
</style></head><body>
<h1>Chapterwise · design directions</h1>
<p class="note">Built ${esc(new Date().toISOString().slice(0, 16).replace("T", " "))} UTC. Tap a picture for the full-size screens.</p>
<div class="pos"><p>Your chapter in Lord of the Mysteries on this device: <b id="pos">not set</b>. Every design here reads it. The sketches were drawn for a reader at chapter 279.</p>
<p><button data-n="12">12</button><button data-n="55">55</button><button data-n="90">90</button><button data-n="279">279</button><button data-n="">clear</button></p></div>
<script>
(() => {
  const key = "chapterwise:lotm:pos", out = document.getElementById("pos");
  const show = () => { const v = localStorage.getItem(key); out.textContent = v ? "chapter " + v : "not set"; };
  for (const b of document.querySelectorAll(".pos button")) b.addEventListener("click", () => {
    if (b.dataset.n) { localStorage.setItem(key, b.dataset.n); localStorage.setItem("chapterwise:series", "lotm"); }
    else localStorage.removeItem(key);
    show();
  });
  show();
})();
</script>
${section("poc", "Proofs of concept", "Concepts picked from the sketches and made to work. Judge these moving, on this device.")}
${section("sketch", "Concept sketches", "One idea each, at four key frames. Rough on purpose.")}
${section("home", "Home page (the library)", "The front door, the same for every book.")}
${section("book", "Book themes · Lord of the Mysteries", "The wiki itself, in the book's world.")}
${section("plain", "Plain pages", "The working wiki with no design: the baseline.")}
</body></html>
`);
console.log(`preview built: ${all.length} front end(s) in ${dist}`);
