#!/usr/bin/env node
// The callbacks handed to the page run in the browser:
/* global window, document, getSelection, getComputedStyle, innerWidth */
// Browser spec: the Phone view's mouse (src/phone-view-mouse-swipe.ts), on the home page itself, with real mouse input.
//
//   pnpm --filter hypr-tiling-web phone-view:spec [-- --url http://localhost:5300]
//
// Without --url it starts the web app's vite dev server itself, on a free port, and stops it at the end. It needs the
// Chromium playwright-core finds in ~/Library/Caches/ms-playwright. NOT wired into CI: CI has no browser. Run it after
// touching the mouse swipe, the Phone view's frame or the library's touch swipes.
//
// What it checks: a drag either way turns a fold, the last fold then the next workspace, a drag too short to count,
// Escape and leaving the window, a click on a strip, a link and a button, text selection, a divider drag, a title-bar
// drag, the cursors, the words beside the frame in every skin at 1280 × 720, and the desktop with the Phone view off.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const urlAt = process.argv.indexOf("--url");
const givenUrl = urlAt >= 0 ? process.argv[urlAt + 1] : null;

function findChromium() {
  if (process.env.MOTION_SPEC_CHROMIUM) return process.env.MOTION_SPEC_CHROMIUM;
  const cache = resolve(homedir(), "Library/Caches/ms-playwright");
  if (!existsSync(cache)) return undefined;
  const dirs = readdirSync(cache)
    .filter((dir) => dir.startsWith("chromium_headless_shell-"))
    .sort((a, b) => Number(b.split("-").pop()) - Number(a.split("-").pop()));
  return dirs
    .flatMap((dir) => ["arm64", "x64"].map((cpu) => resolve(cache, dir, `chrome-headless-shell-mac-${cpu}/chrome-headless-shell`)))
    .find((path) => existsSync(path));
}

async function startServer() {
  const { createServer } = await import("vite");
  const server = await createServer({
    root: webRoot,
    configFile: resolve(webRoot, "vite.config.ts"),
    logLevel: "error",
    server: { port: 0, strictPort: false, host: "127.0.0.1" },
  });
  await server.listen();
  return { server, url: `http://127.0.0.1:${server.httpServer.address().port}` };
}

let passed = 0;
let failed = 0;
function check(name, actual, expected) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) passed += 1;
  else {
    failed += 1;
    console.log(`FAIL  ${name}  ${JSON.stringify({ actual, expected })}`);
  }
}

const own = givenUrl == null ? await startServer() : null;
const base = givenUrl ?? own.url;
const browser = await chromium.launch({ executablePath: findChromium(), headless: true });

/** A fresh visit, with the Phone view on unless asked not to. */
async function scene(name, run, { phone = true, viewport = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(base, { waitUntil: "load", timeout: 120_000 });
  const toggle = page.getByRole("button", { name: "Phone view" });
  await toggle.waitFor({ timeout: 60_000 });
  if (phone) {
    await toggle.click();
    await page.waitForSelector("[data-mouse-swipe] [data-hpt-fold-spine]", { timeout: 60_000 });
  }
  /** The workspace shown and the panes folded into strips in it: what a swipe changes. */
  const state = () =>
    page.evaluate(() => ({
      workspace: document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() ?? null,
      folded: [...document.querySelectorAll("[data-hpt-fold-spine-leaf]")]
        .filter((strip) => strip.checkVisibility({ visibilityProperty: true }))
        .map((strip) => strip.dataset.hptFoldSpineLeaf)
        .sort(),
    }));
  /** Until two reads 300 ms apart agree and nothing is being dragged. */
  const settled = async () => {
    await page.waitForTimeout(500);
    let last = "";
    for (let i = 0; i < 40; i += 1) {
      const now = JSON.stringify([await state(), await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length)]);
      if (now === last) break;
      last = now;
      await page.waitForTimeout(300);
    }
    return state();
  };
  /** A spot of plain pane text in the frame. */
  const text = () =>
    page.evaluate(() => {
      const frame = document.querySelector("[data-mouse-swipe]").getBoundingClientRect();
      for (let y = frame.top + 80; y < frame.bottom - 40; y += 6) {
        const x = frame.left + frame.width / 2;
        const at = document.elementFromPoint(x, y);
        if (at?.closest("p") != null && at.closest("a, button, pre, .cursor-grab") == null) return { x, y };
      }
      return null;
    });
  const drag = async (from, dx, dy = 0, { steps = 12, holdMs = 0, release = true } = {}) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    if (holdMs > 0) await page.waitForTimeout(holdMs);
    for (let i = 1; i <= steps; i += 1) {
      await page.mouse.move(from.x + (dx * i) / steps, from.y + (dy * i) / steps);
      await page.waitForTimeout(12);
    }
    if (release) await page.mouse.up();
  };
  const selected = () => page.evaluate(() => getSelection().toString().length);
  const middle = async (locator) => {
    const box = await locator.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const clicks = () => page.evaluate(() => window.__clicks);
  await page.evaluate(() => {
    window.__clicks = 0;
    document.addEventListener("click", () => (window.__clicks += 1));
  });
  try {
    await run({ page, state, settled, text, drag, selected, middle, clicks, is: (what, actual, expected) => check(`${name}: ${what}`, actual, expected) });
  } catch (error) {
    check(`${name}: runs to its end`, String(error).split("\n")[0], "done");
  }
  check(`${name}: no page errors`, errors, []);
  await context.close();
}

await scene("swipe", async ({ state, settled, text, drag, selected, clicks, is }) => {
  const start = await state();
  await drag(await text(), -200);
  const next = await settled();
  is("a drag to the left turns a fold and stays in the workspace", [next.workspace === start.workspace, JSON.stringify(next.folded) !== JSON.stringify(start.folded)], [true, true]);
  is("it selects nothing and clicks nothing", [await selected(), await clicks()], [0, 0]);
  await drag(await text(), 200);
  is("a drag to the right turns it back", await settled(), start);
  let turns = 0;
  let now = start;
  while (now.workspace === start.workspace && turns < 12) {
    const before = JSON.stringify(now);
    await drag(await text(), -200);
    now = await settled();
    turns += 1;
    if (JSON.stringify(now) === before) break;
  }
  is("past the last fold comes the next workspace", [now.workspace !== start.workspace, turns > 1], [true, true]);
  await drag(await text(), 200);
  is("and a drag back returns to the first one", (await settled()).workspace, start.workspace);
});

await scene("not a swipe", async ({ page, state, settled, text, drag, is }) => {
  const start = await state();
  await drag(await text(), -40, 0, { steps: 20 });
  await page.waitForTimeout(200);
  is("a short slow drag goes back", await settled(), start);
  await drag(await text(), -200, 0, { release: false });
  is("the frame shows the drag as a swipe", await page.evaluate(() => [document.querySelectorAll("[data-mouse-swiping]").length, getComputedStyle(document.querySelector("[data-mouse-swiping] p")).cursor]), [1, "grabbing"]);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  is("Escape cancels it", await settled(), start);
  await drag(await text(), -200, 0, { release: false });
  await page.mouse.move(-5, 300);
  await page.mouse.up();
  is("leaving the window cancels it", await settled(), start);
  is("nothing is left marked as a swipe", await page.locator("[data-mouse-swiping]").count(), 0);
});

await scene("text selection", async ({ page, state, text, drag, selected, is }) => {
  const start = await state();
  await drag(await text(), 6, 60);
  is("a drag down selects text", [(await selected()) > 5, await state()], [true, start]);
  await page.mouse.click(5, 450);
  await drag(await text(), -120, 0, { holdMs: 650 });
  is("a drag after holding still selects text, sideways too", [(await selected()) > 5, await state()], [true, start]);
  const at = await text();
  await page.mouse.dblclick(at.x, at.y);
  is("a double click selects a word", (await selected()) > 0, true);
});

await scene("clicks", async ({ page, state, settled, drag, middle, clicks, is }) => {
  const start = await state();
  const strip = page.locator("[data-mouse-swipe] [data-hpt-fold-spine]:visible").first();
  const leaf = await strip.getAttribute("data-hpt-fold-spine-leaf");
  await strip.click();
  const opened = await settled();
  is("a click on a strip opens its pane", [opened.folded.includes(leaf), opened.workspace], [false, start.workspace]);
  const link = page.locator("[data-mouse-swipe] a:visible").first();
  await link.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    window.__followed = 0;
    document.addEventListener("click", (event) => {
      if (event.target.closest("a") != null) window.__followed += 1;
      event.preventDefault();
    });
  });
  const at = await middle(link);
  await page.mouse.click(at.x, at.y);
  is("a click on a link follows it", await page.evaluate(() => window.__followed), 1);
  const before = await clicks();
  const from = await state();
  await drag(at, at.x > 720 ? -200 : 200);
  const after = await settled();
  is("a drag from a link swipes and doesn't follow it", [await clicks(), JSON.stringify(after) !== JSON.stringify(from)], [before, true]);
  const button = page.locator("[data-mouse-swipe] .cursor-grab button:visible").first();
  await button.click();
  await settled();
  is("a click on a title bar's button still works", (await clicks()) > before, true);
});

await scene("other drags", async ({ page, state, settled, drag, middle, is }) => {
  const start = await state();
  // A divider across a stack of open panes, wherever this layout shows one.
  const divider = page.locator('[data-mouse-swipe] [role="separator"]:visible').first();
  if ((await divider.count()) > 0) {
    const at = await middle(divider);
    const sideways = (await divider.getAttribute("aria-orientation")) === "vertical";
    const value = await divider.getAttribute("aria-valuenow");
    await drag(at, sideways ? 40 : 60, sideways ? 0 : 40);
    await settled();
    is("a divider drag resizes", [(await divider.getAttribute("aria-valuenow")) !== value, (await state()).folded], [true, start.folded]);
  } else is("a divider is there to drag", false, true);
  const bar = page.locator("[data-mouse-swipe] .cursor-grab:visible").first();
  const box = await bar.boundingBox();
  const from = { x: box.x + box.width * 0.6, y: box.y + box.height / 2 };
  await drag(from, -60, 30, { release: false });
  is(
    "a title-bar drag picks the pane up, not a swipe",
    await page.evaluate(() => [document.querySelectorAll("[data-mouse-swiping]").length, document.querySelectorAll("[data-hpt-drag-held]").length > 0]),
    [0, true],
  );
  await page.keyboard.press("Escape");
  await page.mouse.up();
  is("and Escape puts it back", (await settled()).workspace, start.workspace);
});

await scene("cursors", async ({ page, is }) => {
  const cursor = (selector) => page.evaluate((s) => getComputedStyle([...document.querySelectorAll(`[data-mouse-swipe] ${s}`)].find((e) => e.checkVisibility())).cursor, selector);
  is("text, a link and a strip", [await cursor("p"), await cursor("a"), await cursor("[data-hpt-fold-spine]")], ["grab", "pointer", "pointer"]);
});

await scene(
  "the words beside the frame",
  async ({ page, is }) => {
    for (const skin of ["mosaic", "editorial", "canvas"]) {
      await page.getByRole("group", { name: "Site skin" }).getByRole("button", { name: new RegExp(skin, "i") }).click();
      await page.waitForTimeout(400);
      const room = await page.evaluate(() =>
        [...document.querySelectorAll("[data-phone-view-column]")].map((column) => {
          const box = column.getBoundingClientRect();
          return { side: column.dataset.phoneViewColumn, scrolls: column.scrollHeight > column.clientHeight + 1, inside: box.left >= 0 && box.right <= innerWidth };
        }),
      );
      is(`${skin}: both columns fit at 1280 × 720`, room, [{ side: "left", scrolls: false, inside: true }, { side: "right", scrolls: false, inside: true }]);
    }
  },
  { viewport: { width: 1280, height: 720 } },
);

await scene(
  "Phone view off",
  async ({ page, state, settled, drag, selected, is }) => {
    const start = await state();
    const at = await page.evaluate(() => {
      for (let y = 140; y < 800; y += 6) {
        const p = document.elementFromPoint(250, y)?.closest("p");
        if (p != null) return { x: 250, y };
      }
      return null;
    });
    await drag(at, 120);
    is("a sideways drag selects text and changes nothing", [(await selected()) > 5, await settled()], [true, start]);
    is("the frame isn't marked", await page.locator("[data-mouse-swipe]").count(), 0);
    const toggle = page.getByRole("button", { name: "Phone view" });
    await toggle.click();
    await settled();
    await toggle.click();
    is("the same after turning it on and off", [await page.locator("[data-mouse-swipe]").count(), await settled()], [0, start]);
  },
  { phone: false },
);

console.log(`Phone view swipes: ${failed === 0 ? "green" : "red"} (${failed} of ${passed + failed} checks failed)`);
await browser.close();
await own?.server.close();
process.exit(failed === 0 ? 0 : 1);
