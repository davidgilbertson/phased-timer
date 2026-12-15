import { build } from "vite";
import { chromium } from "playwright-core";
import sharp from "sharp";
import assert from "node:assert/strict";
import { before, test } from "node:test";

before(() => build({ logLevel: "error" }));

async function openPage(t, options) {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: "block", ...options });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "timer.test") return route.abort();
    return route.fulfill({
      path: url.pathname === "/" ? "dist/index.html" : "dist" + url.pathname,
    });
  });
  return page;
}

test("Dial buttons return to their original appearance after a touch", async (t) => {
  const page = await openPage(t, {
    hasTouch: true,
    isMobile: true,
    viewport: { width: 412, height: 804 },
  });
  await page.goto("https://timer.test");
  const buttons = page.locator(".step-button");
  assert.equal(await buttons.count(), 6);
  for (const button of await buttons.all()) {
    const { x, y, width, height } = await button.boundingBox();
    // Include the area outside the button where focus rings and shadows appear.
    const clip = { x: x - 5, y: y - 5, width: width + 10, height: height + 10 };
    const pixels = async () =>
      sharp(await page.screenshot({ clip }))
        .raw()
        .toBuffer();
    const before = await pixels();
    await button.tap();
    // Wait for Chrome's touch feedback and the release transition to settle.
    await page.waitForTimeout(400);
    const after = await pixels();
    // Chrome can round a colour channel differently after compositing the press animation.
    assert.ok(
      before.every((value, i) => Math.abs(value - after[i]) <= 2),
      await button.getAttribute("aria-label"),
    );
  }
});

test("Touch holds repeat at a steady pace and stop on release or slide-off", async (t) => {
  const page = await openPage(t);
  await page.clock.install({ time: 0 });
  await page.goto("https://timer.test");
  await page.clock.pauseAt(10000);
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  async function press(label) {
    const button = page.getByLabel(label);
    assert.equal(
      await button.evaluate((node) => getComputedStyle(node).webkitTapHighlightColor),
      "rgba(0, 0, 0, 0)",
    );
    const { x, y, width, height } = await button.boundingBox();
    await touch("touchStart", { x: x + width / 2, y: y + height / 2 });
  }
  const hold = page.getByLabel("Hold", { exact: true });
  await press("Increase hold");
  await page.clock.runFor(399);
  assert.equal(await hold.inputValue(), "16");
  await page.clock.runFor(302);
  assert.equal(await hold.inputValue(), "19");
  await touch("touchEnd");
  await page.clock.runFor(500);
  assert.equal(await hold.inputValue(), "19");
  assert.equal(await page.evaluate(() => getSelection().toString()), "");
  await press("Decrease hold");
  await page.clock.runFor(560);
  await touch("touchMove", { x: 5, y: 5 });
  await page.clock.runFor(500);
  await touch("touchEnd");
  assert.equal(await hold.inputValue(), "16");
  await press("Increase hold");
  await touch("touchEnd");
  assert.equal(await hold.inputValue(), "17");
  await hold.fill("30");
  await page.getByLabel("Increase hold").click();
  assert.equal(await hold.inputValue(), "31");
  await page.getByLabel("Decrease hold").press("Enter");
  assert.equal(await hold.inputValue(), "30");
  await page.getByLabel("Open settings").click();
  await press("Decrease countdown");
  await page.clock.runFor(1200);
  await touch("touchEnd");
  assert.equal(await page.locator(".step-control .value").innerText(), "0");
});

test("Countdown edits during a run apply to the next start, and the setup can be saved and copied", async (t) => {
  const page = await openPage(t);
  await page.addInitScript(() => {
    navigator.clipboard.writeText = async (text) => {
      window.copied = text;
    };
  });
  await page.goto("https://timer.test");
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  await click("Mute audio");
  await click("Start");
  await click("Save timer");
  await click("Open settings");
  await click("Increase countdown");
  assert.equal(await page.locator(".step-control .value").innerText(), "4");
  for (let i = 0; i < 4; i++) await click("Decrease countdown");
  assert.ok(await page.getByLabel("Decrease countdown").isDisabled());
  await click("Copy URL");
  await page.getByText("Copied URL to clipboard").waitFor();
  assert.equal(
    await page.evaluate(() => window.copied),
    "https://timer.test?hold=15&rest=5&reps=5",
  );
  await click("Close settings");
  await click("Stop");
  await page.reload();
  await click("Start");
  await page.waitForFunction(() => document.querySelector("#dialHoldInput").value === "14", null, {
    timeout: 2500,
  });
  await click("Unsave timer");
  assert.equal(await page.locator(".pill").count(), 0);
});

test("Live edits and presets keep elapsed seconds and completed reps", async (t) => {
  const page = await openPage(t);
  await page.clock.install({ time: 0 });
  await page.addInitScript(() => {
    localStorage.setItem("chime_countdown", "0");
    localStorage.setItem("phased_timer_muted", "true");
  });
  await page.goto("https://timer.test?hold=30&rest=5&reps=4");
  await page.clock.pauseAt(10000);
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  const values = () =>
    page.locator(".dial input").evaluateAll((inputs) => inputs.map((input) => Number(input.value)));
  await click("Start");
  await page.clock.runFor(100);
  await page.clock.fastForward(20000);
  assert.deepEqual(await values(), [10, 5, 4]);
  await click("Increase hold");
  assert.deepEqual(await values(), [11, 5, 4]);
  await page.locator(".pill").click();
  assert.deepEqual(await values(), [10, 5, 4]);
  await click("Increase hold");
  await page.clock.fastForward(11000);
  await page.clock.runFor(50);
  assert.deepEqual(await values(), [31, 5, 3]);
  await click("Decrease rest");
  await click("Decrease reps");
  assert.deepEqual(await values(), [31, 4, 2]);
  const rest = page.getByLabel("Rest", { exact: true });
  await rest.fill("2");
  await rest.press("Enter");
  await page.clock.fastForward(2100);
  await page.clock.runFor(50);
  assert.deepEqual(await values(), [31, 2, 2]);
  await click("Stop");
  assert.deepEqual(await values(), [31, 2, 3]);
});

test("Start turns white only during the blue finish flash", async (t) => {
  const page = await openPage(t);
  await page.addInitScript(() => {
    window.PhasedTimer = { sync() {} };
  });
  await page.goto("https://timer.test");
  const button = page.locator(".toggle-button");
  const color = () => button.evaluate((node) => getComputedStyle(node).backgroundColor);
  const green = await color();
  await page.evaluate(() => window.onTimerState("hold", 1, 1000, 900, false));
  await page.getByText("Stop", { exact: true }).waitFor();
  await page.evaluate(() => window.onTimerState("idle", 0, 0, 0, true));
  await page.getByText("Start", { exact: true }).waitFor();
  await button.evaluate((node) =>
    Promise.all(node.getAnimations().map((animation) => animation.finished)),
  );
  assert.equal(await color(), "rgb(255, 255, 255)");
  await page.locator(".background-flash").evaluate((node) => node.getAnimations()[0].finish());
  await page.waitForFunction(
    (expected) =>
      getComputedStyle(document.querySelector(".toggle-button")).backgroundColor === expected,
    green,
  );
});

test("Dials stay aligned and saved timers fit above the controls", async (t) => {
  const page = await openPage(t);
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
      assert.ok(dials[0] <= 166);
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
