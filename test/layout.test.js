import { build } from "vite";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { test } from "node:test";

test("Dials stay aligned and saved timers fit above the controls", async (t) => {
  await build({ logLevel: "error" });
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "timer.test") return route.abort();
    return route.fulfill({
      path: url.pathname === "/" ? "dist/index.html" : "dist" + url.pathname,
    });
  });
  await page.addInitScript(() => {
    if (innerWidth < 600) window.PhasedTimer = { sync() {} };
  });
  for (const [width, height] of [
    [360, 630],
    [412, 804],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("https://timer.test");
    const saved = page.locator(".pill");
    for (let count = 0; count <= 5; count++) {
      if (count) {
        await page.getByLabel("Increase hold").click();
        await page.getByLabel("Save timer", { exact: true }).click();
      }
      assert.equal(await saved.count(), count);
      const dials = await page
        .locator(".dial")
        .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width));
      assert.equal(dials.length, 3);
      assert.equal(new Set(dials).size, 1);
      assert.ok(
        await page.locator(".app button").evaluateAll((nodes) =>
          nodes.every((node) => {
            const r = node.getBoundingClientRect();
            return (
              r.bottom <= innerHeight &&
              r.left >= 0 &&
              r.right <= innerWidth &&
              node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
            );
          }),
        ),
      );
      const rows = await saved.evaluateAll((nodes) =>
        nodes.map((node) => node.getBoundingClientRect().top),
      );
      if (count >= 4) assert.equal(rows.filter((y) => y === rows[0]).length, count === 4 ? 2 : 3);
    }
    await saved.first().click();
    assert.equal(await page.getByLabel("Hold", { exact: true }).inputValue(), "16");
    if (width < 600) {
      const positions = () =>
        page
          .locator(".dial input")
          .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().toJSON()));
      const before = await positions();
      for (const phase of ["hold", "rest"]) {
        await page.evaluate((phase) => window.onTimerState(phase, 1, 5000, 4000, false), phase);
        await page.getByText("Stop", { exact: true }).waitFor();
        assert.deepEqual(await positions(), before);
      }
    }
    await page.evaluate(() => localStorage.clear());
  }
});
