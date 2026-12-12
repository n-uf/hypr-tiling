#!/usr/bin/env node
// The callbacks handed to the page run in the browser:
/* global window, document, getComputedStyle, getSelection */
// Browser spec: the gestures of a folded layout, with real wheel, mouse and touch input (Chromium's input pipeline, so
// the page's own scrolling, hit-testing and touch-action take part, which jsdom has none of).
//
//   pnpm --filter hypr-tiling-web gestures:spec [-- --url http://localhost:5301]
//
// Without --url it starts the web app's vite dev server itself, on a free port, and stops it at the end. It needs the
// Chromium playwright-core finds in ~/Library/Caches/ms-playwright (or MOTION_SPEC_CHROMIUM). NOT wired into CI: CI has
// no browser. Run it after touching the fold swipe, the workspace swipe or a title bar's touch handling.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const urlAt = process.argv.indexOf("--url");
const givenUrl = urlAt >= 0 ? process.argv[urlAt + 1] : undefined;

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
/** Past a run's end, the turn, its slide and the swipe's lockout. */
const SETTLED_MS = 1800;
const STEP_MS = 12;

function findChromium() {
  if (process.env.MOTION_SPEC_CHROMIUM) return process.env.MOTION_SPEC_CHROMIUM;
  const cache = resolve(homedir(), "Library/Caches/ms-playwright");
  if (!existsSync(cache)) return undefined;
  const dirs = readdirSync(cache).sort((a, b) => Number(b.split("-").pop()) - Number(a.split("-").pop()));
  for (const arch of ["arm64", "x64"]) {
    for (const dir of dirs) {
      const path = resolve(cache, dir, `chrome-headless-shell-mac-${arch}/chrome-headless-shell`);
      if (dir.startsWith("chromium_headless_shell-") && existsSync(path)) return path;
    }
  }
  return undefined;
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
function check(name, ok, detail) {
  if (ok) passed += 1;
  else {
    failed += 1;
    console.log(`FAIL  ${name}${detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`);
  }
}

const own = givenUrl == null ? await startServer() : null;
const base = givenUrl ?? own.url;
const browser = await chromium.launch({ executablePath: findChromium(), headless: true });

/** A run ends after this long without a sample (120 by default): longer here, so a busy laptop's late samples fit in. */
const IDLE_MS = 500;
/** The page got a run's samples further apart than even that: a trackpad's never are, and the run would count as two. */
class Stalled extends Error {}
const LONGEST_GAP_MS = IDLE_MS * 0.8;

/** A scene whose input stalled says nothing about the gesture: it runs again, at most `STALL_RETRIES` times. */
const STALL_RETRIES = 4;
async function scene(name, options, run) {
  for (let attempt = 0; ; attempt += 1) {
    const before = { passed, failed };
    try {
      await sceneOnce(name, options, run);
      return;
    } catch (error) {
      if (!(error instanceof Stalled)) throw error;
      ({ passed, failed } = before);
      if (attempt < STALL_RETRIES) continue;
      check(`${name}: ran without a stall`, false, error.message);
      return;
    }
  }
}

/** Opens the scene and hands `run` the helpers; page errors fail the case. */
async function sceneOnce(name, { query = "", viewport = PHONE, touch = false, reducedMotion = "no-preference" }, run) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, reducedMotion });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Long limits: a busy laptop takes its time over the dev server's first build.
  page.setDefaultTimeout(180_000);
  await page.goto(`${base}/fold-gestures-spec.html?idle=${IDLE_MS}${query}`);
  await page.waitForFunction(() => window.__gestureSpec?.ready === true && document.querySelector("[data-hpt-leaf]") != null);
  await page.waitForTimeout(300);
  const cdp = await context.newCDPSession(page);
  /** The run's end and the turn, then, on a busy laptop, until nothing swipes or moves any more. A swipe that hangs doesn't get there, and fails. */
  const settle = async (ms = SETTLED_MS) => {
    await page.waitForTimeout(ms);
    await page
      .waitForFunction(
        () =>
          (window.__gestureSpec.phases.at(-1) ?? "idle").startsWith("idle") &&
          document.getAnimations().every((animation) => animation.playState !== "running") &&
          [...document.querySelectorAll("[data-hpt-fold-side], [data-hpt-leaf]")].every((element) => ["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(getComputedStyle(element).transform)),
        undefined,
        { timeout: 20_000 },
      )
      .catch(() => check(`${name}: comes to rest within 20 s`, false));
  };
  const state = () => page.evaluate(() => ({ pane: window.__gestureSpec.focused, workspace: window.__gestureSpec.workspace }));
  /** The middle of what matches `selector` in the open pane. */
  const over = (selector) =>
    page.evaluate((within) => {
      const pane = document.querySelector(`[data-pane="${window.__gestureSpec.focused}"]`);
      const r = (within === "" ? pane : pane.querySelector(within)).getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, selector);
  const wheel = async (at, dx, dy, samples = 12) => {
    await page.mouse.move(at.x, at.y);
    await page.evaluate(() => {
      window.__wheelAt = [];
      window.__noteWheel ??= () => window.__wheelAt.push(performance.now());
      window.addEventListener("wheel", window.__noteWheel, { passive: true, capture: true });
    });
    for (let i = 0; i < samples; i += 1) {
      await page.mouse.wheel(dx, dy);
      await page.waitForTimeout(STEP_MS);
    }
    // Chromium hands them over on its own time: a busy laptop's can come long after the calls above.
    const arrived = await page.waitForFunction((count) => window.__wheelAt.length >= count, samples, { timeout: 20_000 }).catch(() => null);
    if (arrived === null) {
      await context.close();
      throw new Stalled("samples missing 20 s after the last one");
    }
    const longest = await page.evaluate(() => Math.max(0, ...window.__wheelAt.slice(1).map((t, i) => t - window.__wheelAt[i])));
    if (longest > LONGEST_GAP_MS) {
      await context.close();
      throw new Stalled(`${Math.round(longest)} ms between two samples`);
    }
  };
  const touchTo = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id })) });
  const finger = async (from, to, steps = 12) => {
    await touchTo("touchStart", [from]);
    for (let i = 1; i <= steps; i += 1) {
      await touchTo("touchMove", [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }]);
      await page.waitForTimeout(STEP_MS);
    }
  };
  const lift = () => touchTo("touchEnd", []);
  /** Nothing is left drawn out of place: no pane or side carries a transform. */
  const atRest = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("[data-hpt-fold-side], [data-hpt-leaf]")].every((element) => ["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(getComputedStyle(element).transform)),
    );
  let red = false;
  const is = (what, actual, expected) => {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    red ||= !ok;
    check(`${name}: ${what}`, ok, { actual, expected });
  };
  await run({ page, settle, state, over, wheel, finger, lift, touchTo, atRest, is });
  if (red) console.log(`note ${name}: workspace swipe phases ${JSON.stringify(await page.evaluate(() => window.__gestureSpec.phases))}`);
  check(`${name}: no page errors`, errors.length === 0, errors);
  await context.close();
}

const TEXT = '[data-line="8"]';

try {
  await scene("trackpad", {}, async ({ settle, state, over, wheel, atRest, is }) => {
    const seen = [];
    for (let i = 0; i < 3; i += 1) {
      await wheel(await over(TEXT), 30, 0);
      await settle();
      seen.push(await state());
    }
    is("opens each folded pane, then the next workspace", seen.map((s) => `${s.workspace}/${s.pane}`).slice(0, 2), ["one/b", "one/c"]);
    is("goes on to the workspace past the last fold", seen[2].workspace, "two");
    is("leaves nothing out of place", await atRest(), true);
  });

  await scene("trackpad back", {}, async ({ settle, state, over, wheel, is }) => {
    await wheel(await over(TEXT), 30, 0);
    await settle();
    await wheel(await over(TEXT), -30, 0);
    await settle();
    is("a swipe the other way opens the pane it came from", (await state()).pane, "a");
  });

  await scene("trackpad momentum", {}, async ({ page, settle, state, over, wheel, is }) => {
    const at = await over(TEXT);
    await wheel(at, 30, 0);
    await page.waitForTimeout(IDLE_MS + 20);
    await wheel(at, 10, 0, 60);
    await settle();
    is("a late tail opens nothing more", await state(), { pane: "b", workspace: "one" });
    await wheel(await over(TEXT), 30, 0);
    await settle();
    is("the next swipe is a new one", await state(), { pane: "c", workspace: "one" });
  });

  await scene("trackpad short", {}, async ({ settle, state, over, wheel, atRest, is }) => {
    await wheel(await over(TEXT), 5, 0, 12);
    await settle();
    is("a short slow swipe goes back", await state(), { pane: "a", workspace: "one" });
    is("leaves nothing out of place", await atRest(), true);
  });

  await scene("option off", { query: "&wheel=0" }, async ({ settle, state, over, wheel, is }) => {
    await wheel(await over(TEXT), 30, 0);
    await settle();
    is("a trackpad passes the fold by, as before", (await state()).workspace, "two");
  });

  await scene("modifier", { query: "&modifier=meta" }, async ({ page, settle, state, over, wheel, is }) => {
    await wheel(await over(TEXT), 30, 0);
    await settle();
    is("without the key nothing turns", await state(), { pane: "a", workspace: "one" });
    await page.keyboard.down("Meta");
    await wheel(await over(TEXT), 30, 0);
    await page.keyboard.up("Meta");
    await settle();
    is("with the key the fold turns", await state(), { pane: "b", workspace: "one" });
  });

  await scene("scrolling first", {}, async ({ page, settle, state, over, wheel, is }) => {
    const scrolled = (selector, side) => page.evaluate(([s, k]) => document.querySelector(`[data-pane="a"] ${s}`)[k], [selector, side]);
    await wheel(await over('[data-scroller="wide"]'), 10, 0);
    await settle();
    is("a block that scrolls sideways keeps the swipe", { ...(await state()), moved: (await scrolled('[data-scroller="wide"]', "scrollLeft")) > 0 }, { pane: "a", workspace: "one", moved: true });
    await wheel(await over(TEXT), 2, 30);
    await settle();
    is("a vertical scroll stays one", { ...(await state()), moved: (await scrolled('[data-scroller="body"]', "scrollTop")) > 0 }, { pane: "a", workspace: "one", moved: true });
  });

  await scene("resized mid-swipe", { viewport: DESKTOP }, async ({ page, settle, state, over, wheel, atRest, is }) => {
    await wheel(await over(TEXT), 20, 0, 5);
    await page.setViewportSize({ width: 320, height: 700 });
    await settle();
    is("leaves nothing out of place", await atRest(), true);
    const before = await state();
    await page.setViewportSize(DESKTOP);
    await settle();
    await wheel(await over(TEXT), 30, 0);
    await settle();
    is("the next swipe still opens the next pane", (await state()).pane, before.pane === "a" ? "b" : "c");
  });

  await scene("text selection", { viewport: DESKTOP }, async ({ page, state, over, is }) => {
    const at = await over(TEXT);
    await page.mouse.move(at.x - 100, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 60, at.y, { steps: 10 });
    await page.mouse.up();
    is("a mouse drag selects text and turns nothing", { ...(await state()), selected: await page.evaluate(() => getSelection().toString().length > 3) }, { pane: "a", workspace: "one", selected: true });
  });

  await scene("desktop", { query: "&full=1&modifier=meta", viewport: DESKTOP }, async ({ page, settle, state, over, wheel, is }) => {
    is("nothing folds at 1440", await page.evaluate(() => document.querySelectorAll("[data-hpt-fold-side]").length), 0);
    await wheel(await over(TEXT), 30, 0);
    await settle();
    is("a plain sideways swipe does nothing", await state(), { pane: "a", workspace: "one" });
    await page.keyboard.down("Meta");
    await wheel(await over(TEXT), 30, 0);
    await page.keyboard.up("Meta");
    await settle();
    is("the key and a swipe change workspace", (await state()).workspace, "two");
  });

  await scene("finger", { touch: true }, async ({ page, settle, state, over, finger, lift, touchTo, atRest, is }) => {
    const at = await over(TEXT);
    await finger({ x: at.x + 110, y: at.y }, { x: at.x - 110, y: at.y });
    await lift();
    await settle();
    is("a swipe opens the pane that way", await state(), { pane: "b", workspace: "one" });
    const low = await over("");
    await finger({ x: low.x, y: low.y + 120 }, { x: low.x - 6, y: low.y - 60 });
    await lift();
    await settle();
    is("a vertical drag scrolls", { ...(await state()), moved: await page.evaluate(() => document.querySelector('[data-pane="b"] [data-scroller="body"]').scrollTop > 0) }, { pane: "b", workspace: "one", moved: true });
    const from = { x: low.x + 110, y: low.y };
    await finger(from, { x: low.x - 60, y: low.y });
    await touchTo("touchStart", [{ x: low.x - 60, y: low.y }, { x: low.x - 60, y: low.y + 80 }]);
    await page.waitForTimeout(50);
    await lift();
    await settle();
    is("a second finger cancels the swipe", await state(), { pane: "b", workspace: "one" });
    is("leaves nothing out of place", await atRest(), true);
  });
  /** A pane's title bar. */
  const HANDLE = "[data-handle]";
  const lifted = (page) => page.evaluate(() => document.querySelector("[data-hpt-lifted]") != null);
  const order = (page) => page.evaluate(() => window.__gestureSpec.order);
  const maximized = (page) => page.evaluate(() => document.querySelector("[data-maximized]")?.getAttribute("data-pane") ?? null);
  const scale = (page) => page.evaluate(() => window.visualViewport.scale);
  /** A hold's time, with room for a busy laptop. */
  const HELD_MS = 600;

  await scene("finger on a title bar", { touch: true }, async ({ settle, state, over, finger, lift, atRest, is }) => {
    const seen = [];
    for (let i = 0; i < 3; i += 1) {
      const at = await over(HANDLE);
      await finger({ x: at.x + 110, y: at.y }, { x: at.x - 110, y: at.y });
      await lift();
      await settle();
      seen.push(await state());
    }
    is("a swipe turns the folds, as over the pane", seen.slice(0, 2).map((s) => s.pane), ["b", "c"]);
    is("and past the last one changes workspace", seen[2].workspace, "two");
    is("leaves nothing out of place", await atRest(), true);
  });

  await scene("finger held on a title bar", { touch: true }, async ({ page, settle, over, lift, touchTo, atRest, is }) => {
    const before = await order(page);
    const at = await over(HANDLE);
    await touchTo("touchStart", [at]);
    await page.waitForTimeout(HELD_MS);
    is("picks the pane up", await lifted(page), true);
    const spine = await page.evaluate(() => {
      const r = document.querySelector('[data-hpt-fold-spine-leaf="c"], [data-hpt-fold-spine]').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    for (let i = 1; i <= 12; i += 1) {
      await touchTo("touchMove", [{ x: at.x + ((spine.x - at.x) * i) / 12, y: at.y + ((spine.y - at.y) * i) / 12 }]);
      await page.waitForTimeout(STEP_MS);
    }
    const opened = await page
      .waitForFunction(() => [...document.querySelectorAll("[data-pane]")].some((pane) => pane.dataset.pane !== "a" && pane.getBoundingClientRect().width > 200), undefined, { timeout: 10_000 })
      .then(() => true, () => false);
    is("held over a strip, it opens that pane", opened, true);
    // Past the turn: `settle` waits for nothing to be out of place, and the held pane still is.
    await page.waitForTimeout(800);
    for (let i = 1; i <= 12; i += 1) {
      await touchTo("touchMove", [{ x: spine.x + ((195 - spine.x) * i) / 12, y: spine.y + ((600 - spine.y) * i) / 12 }]);
      await page.waitForTimeout(STEP_MS);
    }
    await page.waitForTimeout(400);
    await lift();
    await settle();
    is("and the drop moves it", { moved: (await order(page)) !== before, tiles: [...(await order(page))].sort().join("") }, { moved: true, tiles: [...before].sort().join("") });
    is("leaves nothing out of place", [await lifted(page), await atRest()], [false, true]);
  });

  await scene("second finger during a hold", { touch: true }, async ({ page, settle, over, lift, touchTo, atRest, is }) => {
    const before = await order(page);
    const at = await over(HANDLE);
    await touchTo("touchStart", [at]);
    await page.waitForTimeout(HELD_MS);
    is("the pane is up", await lifted(page), true);
    await touchTo("touchMove", [{ x: at.x, y: at.y + 60 }]);
    await touchTo("touchStart", [{ x: at.x, y: at.y + 60 }, { x: at.x, y: at.y + 200 }]);
    await page.waitForTimeout(100);
    await lift();
    await settle();
    is("puts it back", [await lifted(page), await order(page), await atRest()], [false, before, true]);
  });

  await scene("hold interrupted by a resize", { touch: true }, async ({ page, settle, over, lift, touchTo, atRest, is }) => {
    const at = await over(HANDLE);
    const before = [...(await order(page))].sort().join("");
    await touchTo("touchStart", [at]);
    await page.waitForTimeout(HELD_MS);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(300);
    await lift();
    await settle();
    is("keeps every pane and leaves nothing out of place", [[...(await order(page))].sort().join(""), await lifted(page), await atRest()], [before, false, true]);
  });

  const taps = async ({ page, touchTo, lift }, at, count) => {
    for (let i = 0; i < count; i += 1) {
      await touchTo("touchStart", [at]);
      await lift();
      if (i < count - 1) await page.waitForTimeout(90);
    }
  };
  await scene("double tap on a title bar", { touch: true }, async (tools) => {
    const { page, settle, state, over, is } = tools;
    await taps(tools, await over(HANDLE), 1);
    await settle();
    is("one tap maximizes nothing", await maximized(page), null);
    await taps(tools, await over(HANDLE), 2);
    await settle();
    is("two maximize the pane", await maximized(page), "a");
    await taps(tools, await over(HANDLE), 2);
    await settle();
    is("two more restore it, and the page isn't zoomed", [await maximized(page), await scale(page), (await state()).workspace], [null, 1, "one"]);
  });

  // Nothing glides, so the second tap's click comes when something else is already under the finger.
  // With touch drags off nothing else prevents the tap's mouse events, and a `mousedown` moves the focus.
  for (const [drags, query] of [["", ""], [", touch drags off", "&drag=0"]]) await scene(`double tap on the lower pane, reduced motion${drags}`, { touch: true, reducedMotion: "reduce", query }, async (tools) => {
    const { page, settle, state, over, finger, lift, is } = tools;
    const at = await over(TEXT);
    await finger({ x: at.x + 110, y: at.y }, { x: at.x - 110, y: at.y });
    await lift();
    await settle();
    const title = (pane) =>
      page.evaluate((id) => {
        const r = document.querySelector(`[data-handle="${id}"]`).getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, pane);
    await page.evaluate(() => {
      window.__clicked = [];
      for (const type of ["click", "dblclick"]) window.addEventListener(type, (event) => window.__clicked.push(event.target.closest("[data-handle]")?.dataset.handle ?? event.target.nodeName));
    });
    const clicked = () => page.evaluate(() => window.__clicked.splice(0));
    await taps(tools, await title("e"), 2);
    await settle();
    is("maximizes it, and no click reaches what came under the finger", [await maximized(page), await clicked()], ["e", ["e"]]);
    await taps(tools, await title("e"), 2);
    await settle();
    is("restores it, and it keeps the focus", [await maximized(page), (await state()).pane, await clicked()], [null, "e", ["e"]]);
  });

  await scene("double click on a title bar", { viewport: DESKTOP, query: "&full=1" }, async ({ page, settle, over, is }) => {
    const at = await over(HANDLE);
    await page.mouse.dblclick(at.x, at.y);
    await settle();
    is("maximizes the pane, selecting no text", [await maximized(page), await page.evaluate(() => getSelection().toString())], ["a", ""]);
    const now = await over(HANDLE);
    await page.mouse.dblclick(now.x, now.y);
    await settle();
    is("another restores it", await maximized(page), null);
  });

  await scene("finger along a tab strip", { touch: true, query: "&tabs=1" }, async ({ page, settle, state, finger, lift, is }) => {
    const tab = () => page.evaluate(() => document.querySelector('.hpt-group-tab-strip [role="tab"][aria-selected="true"]').textContent);
    const swipe = async (dx) => {
      const at = await page.evaluate(() => {
        const r = document.querySelector(".hpt-group-tab-strip").getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      await finger({ x: at.x - dx / 2, y: at.y }, { x: at.x + dx / 2, y: at.y });
      await lift();
      await settle();
    };
    const seen = [await tab()];
    await swipe(-220);
    seen.push(await tab());
    await swipe(-220);
    seen.push(await tab());
    await swipe(220);
    seen.push(await tab());
    is("goes through the tabs, both ways", seen, ["Pane a", "Pane f", "Pane g", "Pane f"]);
    // On to the last tab, then past it.
    await swipe(-220);
    is("the last tab is open and has the focus, the fold as it was", [await tab(), (await state()).pane], ["Pane g", "g"]);
    await swipe(-220);
    is("past the last tab it turns the fold", await state(), { pane: "b", workspace: "one" });
  });

  await scene("slow tap on a tab", { touch: true, query: "&tabs=1" }, async ({ page, settle, lift, touchTo, atRest, is }) => {
    const at = await page.evaluate(() => {
      const r = [...document.querySelectorAll('.hpt-group-tab-strip [role="tab"]')].find((tab) => tab.textContent === "Pane f").getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const before = await order(page);
    await touchTo("touchStart", [at]);
    await page.waitForTimeout(350);
    await lift();
    await settle();
    const open = await page.evaluate(() => document.querySelector('.hpt-group-tab-strip [role="tab"][aria-selected="true"]').textContent);
    is("opens it and moves nothing", [open, await order(page), await lifted(page), await atRest()], ["Pane f", before, false, true]);
  });
} finally {
  await browser.close();
  await own?.server.close();
}

console.log(failed === 0 ? `fold gestures: green (${passed} checks)` : `fold gestures: red (${failed} of ${passed + failed} checks failed)`);
process.exit(failed === 0 && passed > 0 ? 0 : 1);
