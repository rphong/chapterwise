// Build the deployable preview into dist/: the static site and files asking search engines to stay away.
//
//   node tools/build-preview.mjs                 site/index.html (the Atlas) and site/book.html (the plain wiki)
//   node tools/capture.mjs --dist                gate the built pages before they go anywhere
//   node tools/publish-preview.mjs --base https://<host>   all of it as one chain: build, gate, upload, gate live
import { randomUUID } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { frontEnds } from "./capture.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

await build({ configFile: join(root, "vite.config.mjs"), logLevel: "warn" });

writeFileSync(join(dist, "_headers"), "/*\n  X-Robots-Tag: noindex, nofollow\n  Referrer-Policy: no-referrer\n");
// Old links to the removed design gallery land on the Atlas.
writeFileSync(join(dist, "_redirects"), "/directions/* / 301\n");
writeFileSync(join(dist, "robots.txt"), "User-agent: *\nDisallow: /\n");
// A random id (no date in it) so tools/publish-preview.mjs can tell when the site is serving this build.
writeFileSync(join(dist, "build.txt"), randomUUID() + "\n");
// Cloudflare Pages treats a site with no top-level 404.html as a single-page app: every unknown path gets the
// home page and a 200. With this file a chapter block that was never built is a real 404.
writeFileSync(join(dist, "404.html"), "<!doctype html>\n<meta charset=\"utf-8\">\n<meta name=\"robots\" content=\"noindex,nofollow\">\n<title>Not found - Chapterwise</title>\n<p>Nothing here. <a href=\"/\">Chapterwise</a>.</p>\n");

const all = frontEnds();
const missing = all.filter((d) => !existsSync(join(dist, d.path)));
if (missing.length) throw new Error(`not in the build: ${missing.map((d) => d.slug).join(", ")}`);
console.log(`preview built: ${all.length} front end(s) on ${new Set(all.map((d) => d.path)).size} page(s) in ${dist}`);
