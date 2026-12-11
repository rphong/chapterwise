// Build the deployable preview into dist/: the static site, a light index of the design directions
// (one contact sheet and live links each), and files asking search engines to stay away.
//
//   node tools/build-preview.mjs                 every direction that has a page
//   node tools/build-preview.mjs --only a,b      only these directions (the plain pages are always built)
//   node tools/capture.mjs --dist [--only ...]   gate the built pages before they go anywhere
//   npx wrangler@4.114.0 deploy            upload dist/ (see wrangler.jsonc)
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { directions, BOOK_STATES } from "./capture.mjs";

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
  const deep = d.kind === "home" ? "" : `<p class="deep">${BOOK_STATES[d.series].filter((s) => s.pos === 279 && s.id !== "recap")
    .map((s) => `<a href="${esc(`${live}?series=${d.series}${s.hash}`)}">${esc(s.id)}</a>`).join("")}</p>`;
  return `<article>
  <h3>${esc(d.title)}</h3>
  <p class="meta">${esc([d.slug, d.model, d.status, d.techniques?.join(", ")].filter(Boolean).join(" · "))}</p>
  ${img}
  <p><a class="open" href="${esc(open)}">Open live</a></p>${deep}
</article>`;
}
const section = (kind, title, note) => {
  const list = all.filter((d) => d.kind === kind);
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
</style></head><body>
<h1>Chapterwise · design directions</h1>
<p class="note">Built ${esc(new Date().toISOString().slice(0, 16).replace("T", " "))} UTC. Set your chapter once inside any book; every design remembers it on this device. Tap a picture for the full-size screens.</p>
${section("home", "Home page (the library)", "The front door, the same for every book.")}
${section("book", "Book themes · Lord of the Mysteries", "The wiki itself, in the book's world.")}
</body></html>
`);
console.log(`preview built: ${all.length} front end(s) in ${dist}`);
