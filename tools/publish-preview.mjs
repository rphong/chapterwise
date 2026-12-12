// Publish the preview as one chain that stops at the first failure:
//
//   build  ->  gate the built pages  ->  upload  ->  wait until the new build is served
//          ->  gate the live site    ->  planted leak on the live site (which has to fail)
//
//   node tools/publish-preview.mjs --base https://<host> [--only a,b]
//
// The upload never runs unless the build and the gate on the built pages both passed. Run by hand, the same
// steps are easy to chain so that a failed gate still uploads; that is why this file exists.
// The upload command is `npx wrangler@4.114.0`, or whatever CW_WRANGLER names (a wrangler already on disk).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { directions } from "./capture.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const arg = (name) => {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : null;
};
const base = (arg("--base") ?? "").replace(/\/+$/, "");
const only = arg("--only");
if (!/^https:\/\/[^/]+$/.test(base)) {
  console.error("usage: node tools/publish-preview.mjs --base https://<host> [--only a,b]");
  process.exit(2);
}

/** Run one step; anything but the wanted exit code ends the chain here. */
function step(label, command, { want = 0 } = {}) {
  console.log(`\n== ${label}`);
  const status = spawnSync(command, { cwd: root, shell: true, stdio: "inherit" }).status;
  if (want === 0 ? status !== 0 : status === 0 || status === null) {
    console.error(`\nSTOPPED at "${label}": exit ${status}, wanted ${want === 0 ? "0" : "a failure"}. Nothing after this step ran.`);
    process.exit(1);
  }
}

step("build", `node tools/build-preview.mjs${only ? ` --only ${only}` : ""}`);
const built = directions().filter((d) => existsSync(join(dist, d.path))).map((d) => d.slug);
const idFile = join(dist, "build.txt");
if (!built.length || !existsSync(idFile)) {
  console.error("STOPPED: the build left no pages or no build.txt in dist/");
  process.exit(1);
}
const id = readFileSync(idFile, "utf8").trim();
console.log(`built ${built.length} front end(s): ${built.join(", ")}`);

step("gate on the built pages", `node tools/capture.mjs --dist --only ${built.join(",")}`);
step("upload", `${process.env.CW_WRANGLER || "npx wrangler@4.114.0"} pages deploy --branch main --commit-dirty=true`);

console.log("\n== wait until the new build is served");
let served = false;
for (let i = 0; i < 40 && !served; i++) {
  try {
    const r = await fetch(`${base}/build.txt`, { cache: "no-store" });
    served = r.ok && (await r.text()).trim() === id;
  } catch {
    served = false;
  }
  if (!served) await new Promise((done) => setTimeout(done, 3000));
}
if (!served) {
  console.error(`STOPPED: ${base}/build.txt never showed this build. The live site was not gated.`);
  process.exit(1);
}
console.log("the new build is live");

step("gate on the live site", `node tools/gate-live.mjs --base ${base} --only ${built.join(",")}`);
step("planted leak on the live site (has to fail)", `node tools/gate-live.mjs --base ${base} --only plain-home,plain --states early --control`, { want: "fail" });
console.log(`\npublished and gated: ${built.length} front end(s) at ${base}`);
