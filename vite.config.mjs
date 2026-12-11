// One Vite project serves the plain site and every design direction.
//   npm run dev       dev server with hot reload (site/ is the web root)
//   npm run build     static build into dist/, with the gated data copied to dist/data
// Pages are found, not listed: site/index.html (the home page), site/book.html (the plain book wiki)
// and every site/directions/<slug>/index.html. The screenshot gallery (site/directions/index.html) is a
// local review tool and is left out; tools/build-preview.mjs writes a light index in its place.
import { cpSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const site = join(here, "site");

function pages() {
  const input = { main: join(site, "index.html"), book: join(site, "book.html") };
  const dirs = join(site, "directions");
  // CW_DIRECTIONS=a,b limits the build to those directions (tools/build-preview.mjs --only); unset = all.
  const only = process.env.CW_DIRECTIONS?.split(",").filter(Boolean) ?? null;
  if (existsSync(dirs)) {
    for (const d of readdirSync(dirs, { withFileTypes: true })) {
      const page = join(dirs, d.name, "index.html");
      if (d.isDirectory() && existsSync(page) && (!only || only.includes(d.name))) input[`d-${d.name}`] = page;
    }
  }
  return input;
}

// The data is fetched at run time (never imported), so Vite does not see it. Copy it as is.
const copyData = {
  name: "chapterwise-copy-data",
  apply: "build",
  closeBundle() {
    const from = join(site, "data");
    if (!existsSync(join(from, "index.json"))) {
      throw new Error("site/data is missing: run `python -m chapterwise build --series data/lotm --out site/data` first");
    }
    cpSync(from, resolve(here, "dist", "data"), { recursive: true });
  },
};

export default defineConfig({
  root: site,
  base: "./",
  publicDir: false,
  // three.js is already ES modules: serve it as is. No dependency pre-bundling means several capture
  // runs can share node_modules at once, and no page reloads mid-capture.
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    outDir: resolve(here, "dist"),
    emptyOutDir: true,
    rollupOptions: { input: pages() },
  },
  plugins: [copyData],
});
