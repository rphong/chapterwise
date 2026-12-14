// One Vite project serves the site.
//   npm run dev       dev server with hot reload (site/ is the web root)
//   npm run build     static build into dist/, with the gated data copied to dist/data
// Two pages: site/index.html (the Atlas, code in site/atlas/) and site/book.html (the plain book wiki).
import { cpSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const site = join(here, "site");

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
  // No dependency pre-bundling: several capture runs can share node_modules at once, and no page reloads
  // mid-capture.
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    outDir: resolve(here, "dist"),
    emptyOutDir: true,
    rollupOptions: { input: { main: join(site, "index.html"), book: join(site, "book.html") } },
  },
  plugins: [copyData],
});
