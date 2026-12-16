// Run with node --test tests/lore-sources.mjs after building the mini fixture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { leaksIn } from "../tools/gate-requests.mjs";

test("a future basis id neither shows up nor causes a request in either article", async (t) => {
  const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: "error" });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  t.after(() => browser.close());

  for (const pageName of ["index", "book"]) {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const requests = [];
    const errors = [];
    let planted = false;
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => requests.push(r.url()));
    // Plant the id in the actual response before the reader's view is built.
    await page.route("**/data/mini/b1/0001.json", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const lede = json.chapters[0].lore.find((r) => r.about === "alice").blocks.find((b) => b.section === "lede");
      lede.basis.push("c0002-01");
      planted = true;
      await route.fulfill({ response, json });
    });
    const url = server.resolvedUrls.local[0] + pageName + ".html?series=mini#/e/alice";
    const dialog = page.getByRole("dialog", { name: "Paragraph sources" });
    const data = () => requests.filter((r) => r.includes("/data/"));

    // Positive control with a fresh page load. The attack cites this same fact at chapter 2.
    await page.addInitScript(() => {
      const pos = new URLSearchParams(location.search).has("early") ? "1" : "2";
      localStorage.setItem("chapterwise:mini:pos", pos);
    });
    await page.goto(url);
    await page.locator(".source-mark").last().click();
    await dialog.waitFor();
    assert.match(await dialog.innerText(), /A masked man attacks Alice at night/);
    assert.equal(leaksIn(data(), { mini: 1 }).length, 1);
    await page.keyboard.press("Escape");

    requests.length = 0;
    planted = false;
    await page.goto(url.replace("?series", "?early&series"));
    const mark = page.locator("p.lede + .source-mark");
    await mark.waitFor();
    assert.ok(planted);
    assert.equal((await mark.innerText()).trim(), "1");
    assert.ok(data().some((r) => r.endsWith("/mini/b1/0001.json")));
    const before = [...requests];
    await mark.press("Enter");
    await dialog.waitFor();
    assert.deepEqual(await dialog.locator("h3").allTextContents(), ["Chapter 1"]);
    assert.deepEqual(await dialog.locator("li").allTextContents(), ["Alice lives in The Tower.", "Alice says she is a baker."]);
    assert.doesNotMatch(await page.locator("body").innerHTML(), /c0002-01|A masked man attacks/);
    await page.keyboard.press("Escape");
    assert.equal(await dialog.count(), 0);
    assert.ok(await mark.evaluate((el) => document.activeElement === el));
    assert.deepEqual(requests, before);
    assert.deepEqual(leaksIn(data(), { mini: 1 }), []);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
