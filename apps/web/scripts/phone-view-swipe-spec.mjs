#!/usr/bin/env node
// The callbacks handed to the page run in the browser:
/* global window, document, getSelection, getComputedStyle, innerWidth, requestAnimationFrame, DOMMatrix, location */
// Browser spec: the Phone view's frame and mouse (@n-uf/phone-sim, wired in src/phone-view-text.tsx) and its trackpad, on
// the home page itself, with real mouse and wheel input.
//
//   pnpm --filter hypr-tiling-web phone-view:spec [-- --url http://localhost:5300]
//
// Without --url it starts the web app's vite dev server itself, on a free port, and stops it at the end. It needs the
// Chromium playwright-core finds in ~/Library/Caches/ms-playwright. NOT wired into CI: CI has no browser. Run it after
// changing @n-uf/phone-sim's version, the Phone view's frame or the library's touch and trackpad swipes.
//
// What it checks, by mouse and by trackpad: a swipe either way turns a fold, the last fold then the next workspace. Then
// that the pane stays under the pointer in every frame, slow and fast, towards a fold and towards a workspace; a drag
// too short to count, a short flick, Escape and leaving the window, a click on a strip, a link and a button, text selection, a
// code block, a divider drag, a title-bar drag, the cursors, the frame's size and the status bar in every skin at each
// window size, the phone's menu bar (tabs, skin menu, a pane dropped on it), the words beside the frame in every skin at
// 1280 × 720, and the desktop with the Phone view off. Last, the view's address, /phone: the switch, Back and Forward, a new tab, a
// direct visit and a narrow window. Against a production build (`--url` of a server that gives a folder's index.html
// without a slash too, as Vercel does; `vite preview` doesn't) the direct visit also checks the prerendered first paint.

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
async function scene(name, run, { phone = true, viewport = { width: 1440, height: 900 }, path = "/", before } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => message.type() === "error" && /hydrat/i.test(message.text()) && errors.push(message.text()));
  if (before != null) await page.addInitScript(before);
  await page.goto(new URL(path, base).href, { waitUntil: "load", timeout: 120_000 });
  const toggle = page.getByRole("link", { name: "Phone view" });
  await toggle.waitFor({ timeout: 60_000, state: viewport.width < 1280 ? "detached" : "visible" });
  if (phone) {
    await toggle.click();
    await page.waitForSelector("[data-phone-sim-swipe] > [role=tabpanel] [data-hpt-fold-spine]", { timeout: 60_000 });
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
  /** A spot in an open pane's body where a drag may swipe, over a paragraph when `paragraph`. */
  const spot = (paragraph) =>
    page.evaluate((needsParagraph) => {
      const frame = document.querySelector("[data-phone-sim-swipe] > [role=tabpanel]").getBoundingClientRect();
      for (const part of [0.5, 0.35, 0.65]) {
        for (let y = frame.top + 60; y < frame.bottom - 30; y += 5) {
          const x = frame.left + frame.width * part;
          const at = document.elementFromPoint(x, y);
          if (at?.closest("[data-leaf-id]") == null || at.closest("a, button, label, input, select, pre, code, summary, [role], .cursor-grab") !== at.closest('[role="tabpanel"]')) continue;
          // Inside the paragraph's box: above it a letter may still be hit, with no line to select.
          if (!needsParagraph || at.closest("p")?.getBoundingClientRect().top < y - 4) return { x, y };
        }
      }
      throw new Error("no spot to press");
    }, paragraph);
  const text = () => spot(true);
  const body = () => spot(false);
  const swiping = () => page.locator("html[data-phone-sim-swiping]").count();
  /** Where every pane shown is drawn: the layout as a visitor sees it. */
  const places = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("[data-phone-sim-swipe] > [role=tabpanel] [data-leaf-id]")]
        .filter((pane) => pane.checkVisibility({ visibilityProperty: true }))
        .map((pane) => {
          const box = pane.getBoundingClientRect();
          return [pane.dataset.leafId, ...[box.x, box.y, box.width, box.height].map(Math.round)].join(" ");
        })
        .sort(),
    );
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
  /** A trackpad's sideways run; `dx` over 0 is a swipe to the left. No waits: a gap would end the run on a busy laptop. */
  const wheel = async (at, dx, samples = 6) => {
    await page.mouse.move(at.x, at.y);
    for (let i = 0; i < samples; i += 1) await page.mouse.wheel(dx / samples, 0);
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
    await run({ page, state, settled, text, body, places, swiping, drag, wheel, selected, middle, clicks, is: (what, actual, expected) => check(`${name}: ${what}`, actual, expected) });
  } catch (error) {
    check(`${name}: runs to its end`, String(error).split("\n")[0], "done");
  }
  check(`${name}: no page errors`, errors, []);
  await context.close();
}

await scene("swipe", async ({ state, settled, body, drag, selected, clicks, is }) => {
  const start = await state();
  await drag(await body(), -200);
  const next = await settled();
  is("a drag to the left turns a fold and stays in the workspace", [next.workspace === start.workspace, JSON.stringify(next.folded) !== JSON.stringify(start.folded)], [true, true]);
  is("it selects nothing and clicks nothing", [await selected(), await clicks()], [0, 0]);
  await drag(await body(), 200);
  is("a drag to the right turns it back", await settled(), start);
  let turns = 0;
  let now = start;
  while (now.workspace === start.workspace && turns < 12) {
    const before = JSON.stringify(now);
    await drag(await body(), -200);
    now = await settled();
    turns += 1;
    if (JSON.stringify(now) === before) break;
  }
  is("past the last fold comes the next workspace", [now.workspace !== start.workspace, turns > 1], [true, true]);
  await drag(await body(), 200);
  is("and a drag back returns to the first one", (await settled()).workspace, start.workspace);
});

await scene("trackpad", async ({ page, state, settled, body, wheel, is }) => {
  const start = await settled();
  await wheel(await body(), 300);
  const next = await settled();
  is("a swipe to the left turns a fold, without a key", [next.workspace === start.workspace, JSON.stringify(next.folded) !== JSON.stringify(start.folded)], [true, true]);
  await wheel(await body(), -300);
  is("a swipe to the right turns it back", await settled(), start);
  let turns = 0;
  while ((await state()).workspace === start.workspace && turns < 12) {
    await wheel(await body(), 300);
    await settled();
    turns += 1;
  }
  is("past the last fold comes the next workspace", [(await state()).workspace !== start.workspace, turns > 1], [true, true]);
  // The page's own overscroll decides the browser's back swipe; headless Chromium has none to try.
  const pageOverscroll = () => page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorX);
  is("the page gives the browser no back swipe in the Phone view", [await pageOverscroll(), await page.locator("html[data-phone-sim-overscroll=x]").count()], ["none", 1]);
});

await scene("not a swipe", async ({ page, settled, body, text, places, swiping, drag, selected, clicks, is }) => {
  await settled();
  const start = await places();
  const back = async () => {
    await settled();
    return places();
  };
  await drag(await body(), -60, 0, { steps: 20, release: false });
  is("a short drag moves the pane", [await swiping(), JSON.stringify(await places()) !== JSON.stringify(start)], [1, true]);
  await page.waitForTimeout(300);
  await page.mouse.up();
  is("let go at rest, it goes back", await back(), start);
  await drag(await body(), -20, 0, { steps: 2 });
  is("a flick shorter than a phone's swipe goes back too", await back(), start);
  await drag(await text(), -200, 0, { release: false });
  is("the hand closes", await page.evaluate(() => getComputedStyle(document.querySelector("[data-phone-sim-swipe] > [role=tabpanel] p")).cursor), "grabbing");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  is("Escape cancels it with the button still down", await places(), start);
  const at = await page.evaluate(() => {
    const box = document.querySelector('[data-phone-view-column="left"] p').getBoundingClientRect();
    return { x: box.x + 20, y: box.y + box.height / 2 };
  });
  await page.mouse.move(at.x, at.y, { steps: 8 });
  is("and what follows selects nothing", await selected(), 0);
  await page.mouse.up();
  is("nor clicks", [await back(), await clicks(), await swiping()], [start, 0, 0]);
  await drag(await body(), -200, 0, { release: false });
  await page.mouse.move(-5, 300);
  await page.mouse.up();
  is("leaving the window cancels it", [await back(), await swiping()], [start, 0]);
  const from = await text();
  await drag(from, at.x - from.x, 0, { steps: 20, release: false });
  is("a swipe that ends on the words beside the frame selects none", [await swiping(), await selected()], [1, 0]);
  await page.mouse.up();
});

// The pane under the pointer: how far it is drawn from its place against how far the pointer went from its press, in
// every frame painted. 1 px of tolerance, in the same frame. A swipe starts at 8 px from the press (the library's start
// distance for a mouse): from the frame it starts in, the pane is under the pointer, and never ahead of it.
await scene("under the pointer", async ({ page, state, settled, body, places, is }) => {
  const FOLD = "[data-hpt-fold-flip]";
  const WORKSPACE = "[data-hpt-workspace-transition-layer]";
  const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
  /** Presses at `from`, goes through `stops` (px from there) and gives every frame as [pointer, pane] px. */
  const record = async (selector, from, stops, steps, waitMs) => {
    await page.mouse.move(from.x, from.y);
    await page.evaluate((what) => {
      const seen = { pointer: 0, from: null, frames: [], on: true };
      window.__seen = seen;
      const listen = (event) => {
        seen.from ??= event.clientX;
        seen.pointer = event.clientX - seen.from;
      };
      window.addEventListener("pointerdown", listen);
      window.addEventListener("pointermove", (event) => seen.from != null && listen(event));
      const frame = () => {
        if (!seen.on) return;
        const pane = document.querySelector(`[data-phone-sim-swipe] > [role=tabpanel] ${what}`);
        const at = pane == null ? 0 : new DOMMatrix(getComputedStyle(pane).transform).m41;
        if (seen.from != null) seen.frames.push([seen.pointer, at]);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }, selector);
    await page.mouse.down();
    let last = 0;
    for (const stop of stops) {
      for (let i = 1; i <= steps; i += 1) {
        await page.mouse.move(from.x + last + ((stop - last) * i) / steps, from.y);
        if (waitMs > 0) await page.waitForTimeout(waitMs);
      }
      last = stop;
    }
    await frames();
    return page.evaluate(() => {
      window.__seen.on = false;
      return window.__seen.frames;
    });
  };
  const letGo = async () => {
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await settled();
  };
  /** Whether the pane was under the pointer in every frame once the swipe had started (8 px), and the drag was seen all the way out. */
  const worst = (seen, far) => [
    Math.max(...seen.filter(([pointer]) => Math.abs(pointer) >= 8).map(([pointer, pane]) => Math.abs(pointer - pane))) <= 1,
    Math.max(...seen.map(([pointer]) => Math.abs(pointer))) >= far,
  ];
  await settled();
  const start = await places();
  const spot = await body();
  const box = await page.locator("[data-phone-sim-swipe] > [role=tabpanel]").boundingBox();
  const right = { x: box.x + box.width - 40, y: spot.y };
  const left = { x: box.x + 20, y: spot.y };
  const slowly = await record(FOLD, right, [-60], 60, 20);
  const steps = slowly.map(([, pane], i) => Math.abs(pane - (slowly[i - 1]?.[1] ?? 0)));
  // The pane's first move is the crossing frame's 8 px; after it every frame is a smooth step, with no jump to 24 px.
  const entry = steps.findIndex((step) => step > 0);
  is(
    "a slow drag moves the pane from 8 px, without a jump, never ahead of the pointer, and exactly under it in every frame",
    [slowly.some(([pointer, pane]) => pointer > -24 && pane < -5), steps[entry] <= 10, Math.max(...steps.slice(entry + 1)) < 4, slowly.every(([pointer, pane]) => pane >= pointer - 1), worst(slowly, 59)],
    [true, true, true, true, [true, true]],
  );
  await page.mouse.up();
  await settled();
  is("let go there it goes back: it was no flick", await places(), start);
  for (const [speed, steps, waitMs] of [["slow", 60, 16], ["fast", 12, 0]]) {
    is(`a ${speed} drag towards a fold, to the end and back`, worst(await record(FOLD, right, [-340, -12], steps, waitMs), 339), [true, true]);
    await letGo();
  }
  const past = await record(FOLD, right, [-360, -600], 12, 0);
  const end = past.at(-1)[1];
  is("past the turn's end the pane stays there", [-end <= box.width, -end > 340, past.filter(([pointer]) => pointer <= end).every(([, pane]) => pane === end)], [true, true, true]);
  await letGo();
  // Before the first workspace there is nothing: it gives a little.
  const nothing = await record("[data-hpt-workspace-transition-incoming]", left, [200], 12, 0);
  is("a drag towards nothing gives less than the pointer goes", [nothing.at(-1)[1] > 20, nothing.at(-1)[1] < 120], [true, true]);
  await letGo();
  is("and all of them go back", await places(), start);
  const first = (await state()).workspace;
  await page.locator('[data-phone-sim=active] [role="tab"]').nth(1).click();
  await settled();
  for (const [speed, steps, waitMs] of [["slow", 60, 16], ["fast", 12, 0]]) {
    is(`a ${speed} drag towards a workspace and back`, worst(await record(WORKSPACE, left, [340, 12], steps, waitMs), 339), [true, true]);
    await letGo();
  }
  is("and it stays in its workspace", (await state()).workspace !== first, true);
  // Let go near the end: it goes on from where it is, never back.
  await page.locator('[data-phone-sim=active] [role="tab"]').first().click();
  await settled();
  await record(FOLD, right, [-340], 30, 12);
  await page.evaluate(() => {
    const left = [];
    window.__left = left;
    const frame = () => {
      const pane = document.querySelector("[data-phone-sim-swipe] > [role=tabpanel] [data-hpt-fold-flip]");
      if (pane != null) {
        // The pane leaving goes to minus its width; the one that then takes its place comes to 0.
        const at = new DOMMatrix(getComputedStyle(pane).transform).m41;
        left.push(at < 0 ? pane.offsetWidth + at : at);
      }
      if (left.length < 60) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.mouse.up();
  await page.waitForFunction(() => window.__left.length === 60);
  const left60 = await page.evaluate(() => window.__left);
  is(
    "let go near the end, it goes on from there to the end and never back",
    [left60[0] <= 30, left60.every((px, i) => i === 0 || px <= left60[i - 1] + 1), left60.at(-1)],
    [true, true, 0],
  );
});

// The mouse's early start is the mouse's alone: a trackpad still needs its 24 px, whatever the mouse does or just did.
await scene("the trackpad beside the mouse", async ({ page, state, settled, body, places, drag, wheel, is }) => {
  const start = await settled();
  const drawn = await places();
  const at = await body();
  const moved = () => page.evaluate(() => [...document.querySelectorAll("[data-phone-sim-swipe] > [role=tabpanel] [data-hpt-fold-flip]")].some((pane) => new DOMMatrix(getComputedStyle(pane).transform).m41 !== 0));
  // A scroll down that begins slightly sideways, the same with a steadier start, and a nudge.
  const runs = { "a slanted scroll": [[3, 1], [6, 2], [3, 14], [0, 30]], "another": [[9, 3], [2, 20], [0, 40]], "a nudge": [[5, 0], [5, 0], [4, 0]] };
  const trackpad = async (samples) => {
    for (const [dx, dy] of samples) await page.mouse.wheel(dx, dy);
  };
  for (const [name, samples] of Object.entries(runs)) {
    await page.mouse.move(at.x, at.y);
    await trackpad(samples);
    const swiped = await moved();
    is(`${name} turns nothing`, [swiped, await settled()], [false, start]);
    // Right after a mouse's swipe that goes back: while it settles, then at rest.
    for (const restMs of [60, 450]) {
      await drag(at, -60, 0, { steps: 20, release: false });
      await page.waitForTimeout(200);
      await page.mouse.up();
      await page.waitForTimeout(restMs);
      await trackpad(samples);
      is(`${name}, ${restMs} ms after the mouse let go, turns nothing`, await settled(), start);
    }
    // While the mouse holds a pane: the swipe stays the mouse's.
    await drag(at, -60, 0, { steps: 20, release: false });
    await trackpad(samples);
    await page.waitForTimeout(250);
    await page.mouse.up();
    is(`${name} during the mouse's swipe turns nothing`, await settled(), start);
  }
  is("and all is drawn where it was", await places(), drawn);
  // A swipe of the trackpad's right after the mouse's still counts.
  await drag(at, -60, 0, { steps: 20, release: false });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(450);
  await wheel(at, 300);
  is("a trackpad's swipe right after the mouse's turns its fold", JSON.stringify((await settled()).folded) !== JSON.stringify(start.folded), true);
  await wheel(at, -300);
  is("and one back turns it back", await settled(), start);
  // A press while a turn settles leaves it alone.
  await drag(at, -200);
  await page.waitForTimeout(60);
  await page.mouse.down();
  await page.waitForTimeout(40);
  await page.mouse.up();
  is("a press during the settle doesn't cut it off", JSON.stringify((await settled()).folded) !== JSON.stringify(start.folded), true);
  is("in the same workspace", (await state()).workspace, start.workspace);
});

await scene("text selection", async ({ page, state, settled, text, swiping, drag, selected, is }) => {
  const start = await state();
  await drag(await text(), 6, 60);
  is("a drag down selects text", [(await selected()) > 5, await state()], [true, start]);
  await page.mouse.click(5, 450);
  await drag(await text(), -120, 0, { holdMs: 650 });
  is("a drag after holding still selects text, sideways too", [(await selected()) > 5, await state()], [true, start]);
  const at = await text();
  await page.mouse.dblclick(at.x, at.y);
  is("a double click selects a word", (await selected()) > 0, true);
  // Install shows a short command that fits.
  await page.locator('[data-hpt-fold-spine-leaf="install"]:visible').click();
  await settled();
  const code = page.locator('[data-phone-sim-swipe] > [role=tabpanel] [data-leaf-id="install"] pre').first();
  await code.scrollIntoViewIfNeeded();
  const box = await code.boundingBox();
  const opened = await state();
  await drag({ x: box.x + 20, y: box.y + box.height / 2 }, 120);
  is("a sideways drag in code selects it", [(await selected()) > 5, await settled()], [true, opened]);
  // Standalone inline code (SEO + LLM shows `/llms.txt`).
  await page.locator('[data-hpt-fold-spine-leaf="discoverability"]:visible').click();
  await settled();
  const inlineCode = page.locator('[data-phone-sim-swipe] > [role=tabpanel] [data-leaf-id="discoverability"] code:not(pre code)').first();
  await inlineCode.scrollIntoViewIfNeeded();
  const inlineBox = await inlineCode.boundingBox();
  const inlineOpened = await state();
  const inlineCursor = await inlineCode.evaluate((element) => getComputedStyle(element).cursor);
  await page.mouse.click(5, 450);
  await drag({ x: inlineBox.x + 6, y: inlineBox.y + inlineBox.height / 2 }, 48, 0, { release: false });
  const inlineSwiping = await swiping();
  await page.mouse.up();
  is("a sideways drag in inline code selects it", [inlineCursor, inlineSwiping, (await selected()) > 3, await settled()], ["text", 0, true, inlineOpened]);
});

await scene("clicks", async ({ page, state, settled, drag, middle, clicks, is }) => {
  const start = await state();
  const strip = page.locator("[data-phone-sim-swipe] > [role=tabpanel] [data-hpt-fold-spine]:visible").first();
  const leaf = await strip.getAttribute("data-hpt-fold-spine-leaf");
  await strip.click();
  const opened = await settled();
  is("a click on a strip opens its pane", [opened.folded.includes(leaf), opened.workspace], [false, start.workspace]);
  // Intro has links: back to it, then bring one into sight.
  const intro = page.locator('[data-phone-sim-swipe] > [role=tabpanel] [data-hpt-fold-spine-leaf="intro"]:visible');
  if ((await intro.count()) > 0) await intro.click();
  await settled();
  const link = page.locator('[data-phone-sim-swipe] > [role=tabpanel] [data-leaf-id="intro"] a').first();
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
  await drag(at, -200); // Intro comes first, so the folded panes are to its right.
  const after = await settled();
  is("a drag from a link swipes and doesn't follow it", [await clicks(), JSON.stringify(after) !== JSON.stringify(from)], [before, true]);
  await page.locator('[data-phone-sim-swipe] > [role=tabpanel] button[aria-label="maximize pane"]:visible').first().click();
  await settled();
  is("a click on a title bar's button does its work", await page.locator('[data-phone-sim-swipe] > [role=tabpanel] button[aria-label="restore pane"]:visible').count(), 1);
});

await scene("other drags", async ({ page, state, settled, places, swiping, drag, middle, is }) => {
  const start = await state();
  // A divider across a stack of open panes, wherever this layout shows one.
  const divider = page.locator('[data-phone-sim-swipe] > [role=tabpanel] [role="separator"]:visible').first();
  if ((await divider.count()) > 0) {
    const at = await middle(divider);
    const sideways = (await divider.getAttribute("aria-orientation")) === "vertical";
    const value = await divider.getAttribute("aria-valuenow");
    await drag(at, sideways ? 40 : 60, sideways ? 0 : 40);
    await settled();
    is("a divider drag resizes", [(await divider.getAttribute("aria-valuenow")) !== value, (await state()).folded], [true, start.folded]);
  } else is("a divider is there to drag", false, true);
  const before = await places();
  const bar = page.locator("[data-phone-sim-swipe] > [role=tabpanel] .cursor-grab:visible").first();
  const box = await bar.boundingBox();
  const from = { x: box.x + box.width * 0.6, y: box.y + box.height / 2 };
  await drag(from, -60, 30, { release: false });
  is(
    "a title-bar drag picks the pane up, not a swipe",
    [await swiping(), (await page.locator("[data-hpt-drag-held]").count()) > 0],
    [0, true],
  );
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await settled();
  is("and Escape puts it back", await places(), before);
});

await scene("cursors", async ({ page, is }) => {
  const cursor = (selector) => page.evaluate((s) => getComputedStyle([...document.querySelectorAll(`[data-phone-sim-swipe] > [role=tabpanel] ${s}`)].find((e) => e.checkVisibility())).cursor, selector);
  is("text, a link and a strip", [await cursor("p"), await cursor("a"), await cursor("[data-hpt-fold-spine]")], ["grab", "pointer", "pointer"]);
  is("no hand on the menu bar, which a drag doesn't swipe", await page.evaluate(() => getComputedStyle(document.querySelector("[data-phone-sim-header]")).cursor), "default");
});

// The frame is 390 × 844 where the stage has room for it, else as tall as the stage, in its middle either way. With the
// view off the same element fills the stage and draws nothing.
for (const viewport of [{ width: 1440, height: 1100 }, { width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  await scene(
    `the frame at ${viewport.width} × ${viewport.height}`,
    async ({ page, settled, is }) => {
      const COLOURS = {
        mosaic: { ink: "rgb(245, 245, 244)", border: "1px solid rgba(255, 255, 255, 0.2)", ring: "rgba(255, 255, 255, 0.2) 0px 0px 0px 1px inset" },
        editorial: { ink: "rgb(36, 31, 23)", border: "1px solid rgba(0, 0, 0, 0.2)", ring: "rgba(0, 0, 0, 0) 0px 0px 0px 1px inset" },
        canvas: { ink: "rgb(30, 41, 59)", border: "1px solid rgba(0, 0, 0, 0.2)", ring: "rgba(0, 0, 0, 0) 0px 0px 0px 1px inset" },
      };
      const pick = async (skin) => {
        await page.getByRole("group", { name: "Site skin" }).getByRole("button", { name: new RegExp(skin, "i") }).click();
        await settled();
      };
      const box = () =>
        page.evaluate(() => {
          const frame = document.querySelector("[data-phone-sim]");
          const [own, stage] = [frame, frame.parentElement].map((element) => element.getBoundingClientRect());
          const style = getComputedStyle(frame);
          return {
            room: stage.height > 844,
            size: [own.width, own.height],
            stage: [stage.width, stage.height],
            // How far its middle is from the stage's.
            off: [own.x + own.width / 2 - (stage.x + stage.width / 2), own.y + own.height / 2 - (stage.y + stage.height / 2)].map(Math.abs),
            ownText: style.color === getComputedStyle(frame.parentElement).color,
            box: [style.borderWidth, style.padding, style.overflow, style.position, style.borderRadius],
          };
        });
      for (const [skin, wanted] of Object.entries(COLOURS)) {
        await pick(skin);
        const on = await box();
        is(`${skin}: 390 px wide and up to 844 tall, in the middle of the stage`, [on.size, on.room, on.off.every((px) => px <= 0.5)], [[390, Math.min(844, on.stage[1])], viewport.height > 1000, true]);
        const colours = await page.evaluate(() => {
          const frame = document.querySelector("[data-phone-sim=active]");
          return { ink: getComputedStyle(frame.querySelector("[data-phone-sim-status-bar]")).color, border: getComputedStyle(frame).border, ring: getComputedStyle(frame.querySelector("[data-phone-sim-cutout]")).boxShadow };
        });
        is(`${skin}: in the skin's colours, the demo's text in the page's own`, [colours, on.ownText], [wanted, true]);
      }
      await page.getByRole("link", { name: "Phone view" }).click();
      for (const skin of Object.keys(COLOURS)) {
        await pick(skin);
        const off = await box();
        is(`${skin}: with the view off it fills the stage and draws nothing`, [off.size, off.box], [off.stage, ["0px", "0px", "visible", "static", "0px"]]);
      }
    },
    { viewport },
  );
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  await scene(
    `the status bar at ${viewport.width} × ${viewport.height}`,
    async ({ page, settled, places, swiping, drag, wheel, selected, is }) => {
      for (const skin of ["mosaic", "editorial", "canvas"]) {
        await page.getByRole("group", { name: "Site skin" }).getByRole("button", { name: new RegExp(skin, "i") }).click();
        await settled();
        const seen = await page.evaluate(() => {
          const frame = document.querySelector("[data-phone-sim=active]");
          const inner = { top: frame.getBoundingClientRect().top + frame.clientTop, left: frame.getBoundingClientRect().left + frame.clientLeft, width: frame.clientWidth };
          const bar = frame.querySelector("[data-phone-sim-status-bar]");
          const box = bar.getBoundingClientRect();
          const pill = bar.querySelector("[data-phone-sim-cutout]");
          const island = pill.getBoundingClientRect();
          const line = (element) => element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2;
          const drawn = [...frame.querySelectorAll("[data-leaf-id], [data-hpt-fold-spine], [role='tab']")].filter((element) => element.checkVisibility({ visibilityProperty: true }));
          return {
            fills: [box.top - inner.top, box.left - inner.left, box.width - inner.width, box.height],
            // The 14 to 17 Pro's proportions (126 × 37.33 pt, 11.33 pt from the top, on a screen 402 pt wide) at the frame's
            // inner width, to the pixel.
            island: [
              Math.round(island.top - inner.top),
              Math.round(island.width),
              Math.round(island.height),
              Math.abs(island.left + island.width / 2 - (inner.left + inner.width / 2)) < 1,
            ],
            roundEnds: parseFloat(getComputedStyle(pill).borderRadius) >= island.height / 2,
            proportions: [
              Math.abs(island.width / inner.width - 126 / 402) < 0.005,
              Math.abs(island.height / inner.width - 37.33 / 402) < 0.005,
              Math.abs((island.top - inner.top) / inner.width - 11.33 / 402) < 0.005,
            ],
            sameLine: [...bar.children].every((part) => Math.abs(line(part) - line(pill)) <= 1),
            clear: drawn.length > 0 && drawn.every((element) => element.getBoundingClientRect().top >= box.bottom),
            frame: [frame.offsetWidth, frame.offsetHeight <= 844],
            decoration: [bar.getAttribute("aria-hidden"), bar.querySelectorAll("a, button, [tabindex]").length, getComputedStyle(bar).cursor],
          };
        });
        is(`${skin}: across the frame's top, with the demo below it`, seen, {
          fills: [0, 0, 0, 60],
          island: [11, 122, 36, true],
          roundEnds: true,
          proportions: [true, true, true],
          sameLine: true,
          clear: true,
          frame: [390, true],
          decoration: ["true", 0, "default"],
        });
      }
      const start = await places();
      const bar = await page.locator("[data-phone-sim-status-bar]").boundingBox();
      for (const part of [0.15, 0.5]) {
        const from = { x: bar.x + bar.width * part, y: bar.y + 15 };
        await drag(from, 200, 0, { release: false });
        const during = [await swiping(), await page.evaluate(() => getComputedStyle(document.querySelector("[data-phone-sim-status-bar]")).cursor)];
        await page.mouse.up();
        await settled();
        is(`a drag along it does nothing, from ${part === 0.5 ? "the island" : "the time"}`, [during, await selected(), await places()], [[0, "default"], 0, start]);
        await drag(from, 30, 200);
        is("nor does one down into the pane", [await selected(), await settled().then(places)], [0, start]);
      }
      await wheel({ x: bar.x + 40, y: bar.y + 20 }, 300);
      await settled();
      is("nor does a trackpad swipe over it", await places(), start);
    },
    { viewport },
  );
}

await scene("the demo through the switch", async ({ page, settled, is }) => {
  // The same element with the view on and off: what a visitor scrolled or opened stays.
  const mark = () => page.evaluate(() => [...document.querySelectorAll("[data-hpt-kept]")].length);
  await page.evaluate(() => {
    const pane = document.querySelector("[data-phone-sim-swipe] > [role=tabpanel] [data-leaf-id]");
    for (const element of [pane, document.querySelector("[data-phone-sim-swipe] > [role=tabpanel]").lastElementChild]) element.dataset.hptKept = "";
  });
  const bars = () => page.locator("[data-phone-sim-status-bar], [role=tablist][aria-label='workspaces, in the phone']").count();
  const toggle = page.getByRole("link", { name: "Phone view" });
  await toggle.click();
  await settled();
  is("off: the same renderer, no bars", [await mark(), await bars()], [2, 0]);
  await toggle.click();
  await settled();
  is("on again: the same renderer, with the bars", [await mark(), await bars()], [2, 2]);
});

await scene("grouping", async ({ page, settled, drag, middle, is }) => {
  /** Every control, command and hint that groups, by its words, and the open group's tabs. */
  const offered = () =>
    page.evaluate(() => {
      const seen = (element) => element.checkVisibility({ visibilityProperty: true });
      const words = (selector, what) => [...document.querySelectorAll(selector)].filter((element) => seen(element) && what.test(element.getAttribute("aria-label") ?? element.textContent)).length;
      return {
        controls: words('[role="tabpanel"] button', /group|eject|remove/i),
        strip: words("[data-hpt-group-eject], [data-hpt-group-ungroup]", /./),
        hint: words("main span", /^to group$/),
        command: [...document.querySelectorAll("main button")].some((button) => /^(Ung|G)roup pane/.test(button.getAttribute("aria-label") ?? "") && !button.disabled),
        tabs: [...document.querySelectorAll('.hpt-group-tab-strip [role="tab"]')].filter(seen).map((tab) => tab.textContent),
      };
    });
  const stored = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  const toggle = page.getByRole("link", { name: "Phone view" });
  const on = await offered();
  is("the Phone view offers none of it, as a phone", [on.controls, on.strip, on.hint, on.command], [0, 0, 0, false]);
  is("and its group keeps its tabs", on.tabs.length > 1, true);
  // The scenario about grouping, in the group's last tab.
  const scenarios = page.locator('.hpt-group-tab-strip [role="tab"]:visible', { hasText: "Scenarios" });
  await scenarios.click();
  await settled();
  const offer = () => page.locator('[role="tabpanel"]').getByText("Split and group", { exact: true }).count();
  is("the scenarios leave the grouping one out", await offer(), 0);
  const before = await stored();
  await toggle.click();
  await settled();
  const off = await offered();
  is("with the view off it is all back, the same groups", [off.strip, off.hint, off.command, off.tabs, await offer(), await stored()], [2, 1, true, on.tabs, 1, before]);
  // A pane dropped on another's title bar groups with it, but not in the Phone view (there the two change places).
  const join = async () => {
    const bars = page.locator('[role="tabpanel"] .cursor-grab:visible');
    const [onto, from] = [await middle(bars.first()), await middle(bars.last())];
    const title = await bars.first().textContent();
    await drag(from, onto.x - from.x, onto.y - from.y, { release: false });
    await page.waitForTimeout(300);
    await page.mouse.up();
    await settled();
    return [(await offered()).tabs.length, (await bars.first().textContent()) !== title];
  };
  await toggle.click();
  await settled();
  is("a pane dropped on a title bar changes places with it, and groups nothing", await join(), [on.tabs.length, true]);
  await toggle.click();
  await settled();
  is("and groups with the view off", (await join())[0] > on.tabs.length, true);
  // The grouping scenario, with the Phone view turned on during it.
  await page.getByRole("button", { name: "Reset all", exact: true }).first().click();
  await settled();
  await scenarios.click();
  await page.locator('[role="tabpanel"]').getByRole("button", { name: "Split and group" }).click();
  await toggle.click();
  await page.waitForTimeout(3000);
  const log = await page.locator('[role="tabpanel"] pre', { hasText: "eject proof" }).textContent();
  is("the grouping scenario stops, and says so, when the view comes on during it", [log.includes("Stopped: panes don't group"), log.includes("Group created")], [true, false]);
});

await scene(
  "the phone's menu bar",
  async ({ page, settled, body, places, swiping, drag, selected, middle, is }) => {
    const bar = page.getByRole("tablist", { name: "workspaces, in the phone" });
    const menuButton = page.locator("[data-phone-sim=active]").getByRole("button", { name: /^skin: / });
    const menu = page.locator("[data-phone-sim=active]").getByRole("menu");
    /** The active workspace as each set of tabs has it, and whether the phone's active tab names the panel shown. */
    const active = () =>
      page.evaluate(() => {
        const tabs = [...document.querySelectorAll('[role="tab"][data-workspace-id][aria-selected="true"]')];
        const panel = document.getElementById(tabs.at(-1).getAttribute("aria-controls"));
        return [...tabs.map((tab) => tab.dataset.workspaceId), panel?.matches("[data-phone-sim-swipe] > [role=tabpanel]") === true];
      });
    const same = async (what) => {
      await settled();
      const [desktop, phone, panel] = await active();
      is(`${what}: both sets of tabs show the same workspace`, [desktop === phone, panel], [true, true]);
      return phone;
    };
    const placed = await page.evaluate(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      const [status, tabs, panes] = [box("[data-phone-sim-status-bar]"), box('[data-phone-sim=active] [role="tablist"]'), box("[data-phone-sim-swipe] > [role=tabpanel]")];
      const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
      return { gaps: [tabs.top - status.bottom, tabs.height, panes.top - tabs.bottom], twice: ids.filter((id, index) => ids.indexOf(id) !== index) };
    });
    is("between the status bar and the panes, spaced as on a phone, with ids of its own", placed, { gaps: [2, 30, 2], twice: [] });
    is("without Read, which scrolls the document", await page.locator("[data-phone-sim=active]").getByRole("button", { name: "Read" }).count(), 0);

    const first = await same("at first");
    await bar.getByRole("tab", { name: "Workspaces" }).click();
    const second = await same("after a click");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    const third = await same("after a key");
    is("a click and the keyboard each switch", new Set([first, second, third]).size, 3);
    await page.getByRole("tablist", { name: "workspaces", exact: true }).getByRole("tab", { name: /Home/ }).click();
    is("the desktop's tabs still switch", await same("after a click above"), first);
    const start = await places();
    await drag(await middle(bar.getByRole("tab", { name: "Workspaces" })), -150, 0, { release: false });
    is("a drag along it swipes nothing", [await swiping(), await selected()], [0, 0]);
    await page.mouse.up();
    await settled();
    is("and leaves the panes", await places(), start);

    for (const skin of ["Editorial", "Canvas", "Mosaic"]) {
      await menuButton.click();
      const whole = await page.evaluate(() => {
        const open = document.querySelector('[data-phone-sim=active] [role="menu"]');
        const [box, frame] = [open, document.querySelector("[data-phone-sim=active]")].map((element) => element.getBoundingClientRect());
        const inset = 8;
        const corners = [box.left + inset, box.right - inset].flatMap((x) => [box.top + inset, box.bottom - inset].map((y) => open.contains(document.elementFromPoint(x, y))));
        return [box.left >= frame.left && box.right <= frame.right && box.bottom <= frame.bottom, ...corners];
      });
      is(`the skin menu opens whole inside the frame, for ${skin}`, whole, [true, true, true, true, true]);
      await menu.getByRole("menuitemradio", { name: skin }).click();
      is(`${skin}: picked in the frame, marked above it`, await page.getByRole("group", { name: "Site skin" }).getByRole("button", { name: skin }).getAttribute("aria-pressed"), "true");
    }

    // By keyboard, with a maximized pane: Escape is the menu's first.
    await page.locator('[data-phone-sim-swipe] > [role=tabpanel] button[aria-label="maximize pane"]:visible').first().click();
    await settled();
    const restore = page.locator('[data-phone-sim-swipe] > [role=tabpanel] button[aria-label="restore pane"]:visible');
    await menuButton.focus();
    await page.keyboard.press("Enter");
    is("Enter opens the skin menu", await menu.count(), 1);
    await page.keyboard.press("Tab");
    is("Tab goes into it", await page.evaluate(() => document.activeElement.closest('[role="menu"]') != null && getComputedStyle(document.activeElement).boxShadow !== "none"), true);
    await page.keyboard.press("Escape");
    is("Escape closes it, back to its button", [await menu.count(), await menuButton.evaluate((button) => button === document.activeElement)], [0, true]);
    is("and the pane stays maximized", await restore.count(), 1);
    await restore.click();
    await settled();

    // A pane dropped on the phone's tab goes to that workspace.
    const pane = page.locator("[data-phone-sim-swipe] > [role=tabpanel] .cursor-grab:visible").last();
    const leaf = await pane.evaluate((title) => title.closest("[data-leaf-id]").dataset.leafId);
    const from = await middle(pane);
    const onto = await middle(bar.getByRole("tab", { name: "Workspaces" }));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, from.y - 20, { steps: 4 });
    await page.mouse.move(onto.x, onto.y, { steps: 12 });
    await page.waitForTimeout(150);
    is("a pane held over its tab marks both sets", await page.locator('[role="tab"][data-drop-target]').evaluateAll((tabs) => tabs.map((tab) => tab.dataset.workspaceId)), [second, second]);
    await page.mouse.up();
    is("and dropped there, it goes to that workspace", [await same("after the drop"), await page.locator(`[data-phone-sim-swipe] > [role=tabpanel] [data-leaf-id="${leaf}"]:visible, [data-phone-sim-swipe] > [role=tabpanel] [data-hpt-fold-spine-leaf="${leaf}"]:visible`).count()], [second, 1]);
    await drag(await body(), 200);
    is("a swipe back", (await same("after a swipe")) !== undefined, true);
  },
  { viewport: { width: 1280, height: 720 } },
);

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
  async ({ page, state, settled, drag, wheel, selected, is }) => {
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
    await wheel(at, 300);
    is("a plain sideways trackpad swipe changes nothing", await settled(), start);
    is("the page's back swipe is the browser's", await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorX), "auto");
    /** The marks the frame leaves while it is on: its swipe area, and the page's overscroll lock. */
    const marks = () => page.locator("[data-phone-sim-swipe], html[data-phone-sim-overscroll]").count();
    is("the frame isn't marked", await marks(), 0);
    const toggle = page.getByRole("link", { name: "Phone view" });
    await toggle.click();
    await settled();
    await toggle.click();
    is("the same after turning it on and off", [await marks(), await settled()], [0, start]);
  },
  { phone: false },
);

/** Where the visitor is and what they see: the address, the frame, the page's head. */
const view = (page) =>
  page.evaluate(() => {
    const attribute = (selector, name) => document.head.querySelector(selector)?.getAttribute(name) ?? null;
    return {
      path: location.pathname,
      framed: document.querySelectorAll("[data-phone-sim=active]").length,
      title: document.title,
      canonical: attribute('link[rel="canonical"]', "href"),
      shares: attribute('meta[property="og:url"]', "content"),
      headings: document.querySelectorAll("h1").length,
    };
  });
const SITE = "https://hypr-tiling.n-uf.com/";
const PHONE = { path: "/phone", framed: 1, title: "Phone view: a React tiling layout on a phone | hypr-tiling", canonical: SITE, shares: `${SITE}phone`, headings: 1 };
const HOME = { path: "/", framed: 0, title: "React tiling window manager — hypr-tiling", canonical: SITE, shares: SITE, headings: 1 };

await scene(
  "the address",
  async ({ page, state, settled, places, drag, middle, is }) => {
    const toggle = page.getByRole("link", { name: "Phone view" });
    const link = async () => [await toggle.getAttribute("href"), await toggle.getAttribute("aria-current")];
    is("the home", [await view(page), await link()], [HOME, ["/phone", null]]);
    // An arranged layout, a workspace, a skin, a pane scrolled half way and the renderer itself stay through it all.
    await page.getByRole("group", { name: "Site skin" }).getByRole("button", { name: /canvas/i }).click();
    const divider = page.locator('[role="separator"]:visible').first();
    const upright = (await divider.getAttribute("aria-orientation")) === "vertical";
    await drag(await middle(divider), upright ? 90 : 0, upright ? 0 : 90);
    await settled();
    const kept = () =>
      page.evaluate(() => [
        window.__panes?.isConnected ?? null,
        window.__scrolled?.scrollTop ?? null,
        window.scrollY,
        [...document.querySelectorAll('[role="separator"]')].map((each) => each.getAttribute("aria-valuenow")).join(" "),
        document.querySelector('[aria-label="Site skin"] [aria-pressed="true"]').textContent,
      ]);
    await page.evaluate(() => {
      window.__scrolled = [...document.querySelectorAll("[data-leaf-id] *")].find(
        (each) => each.checkVisibility({ visibilityProperty: true }) && each.scrollHeight > each.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(each).overflowY),
      );
      window.__scrolled.scrollTop = 30;
      window.__panes = window.__scrolled.closest("[data-leaf-id]");
    });
    const [start, arranged, shown] = [await kept(), await places(), await state()];
    is("the pane is there to keep, scrolled", [start[0], start[1], start[4]], [true, 30, "Canvas"]);
    await toggle.click();
    await settled();
    is("the switch goes to the view", [await view(page), await link()], [PHONE, ["/", "true"]]);
    is("with the same panes", [(await kept())[0], (await kept())[2], (await kept())[4]], [true, 0, "Canvas"]);
    await page.goBack();
    await settled();
    is("Back turns it off, and all is as it was", [await view(page), await kept(), await places(), await state()], [HOME, start, arranged, shown]);
    await page.goForward();
    await settled();
    is("Forward turns it on", [await view(page), (await kept())[0]], [PHONE, true]);
    await toggle.focus();
    await page.keyboard.press("Enter");
    await settled();
    is("the switch, by key, turns it off", [await view(page), await kept()], [HOME, start]);
    const opened = page.context().waitForEvent("page");
    await toggle.click({ modifiers: ["ControlOrMeta"] });
    const tab = await opened;
    await tab.waitForSelector("[data-phone-sim=active]", { timeout: 60_000 });
    is("a click with Cmd or Ctrl opens the view in a new tab", [await view(tab), (await view(page)).path], [PHONE, "/"]);
  },
  { phone: false },
);

/** In the page: how many frames showed the home without the frame. */
const watchWide = () => {
  window.__wide = 0;
  const frame = () => {
    const main = [...document.querySelectorAll("main")].find((each) => each.checkVisibility());
    if (main != null && main.querySelector("[data-phone-sim=active]") == null) window.__wide += 1;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};
for (const path of ["/phone", "/phone/"]) {
  await scene(
    `a direct visit to ${path}`,
    async ({ page, settled, is }) => {
      await page.waitForSelector("[data-phone-sim-swipe] > [role=tabpanel] [data-hpt-fold-spine]", { timeout: 60_000 });
      is("the view is on", { ...(await view(page)), path: "/phone" }, PHONE);
      is("and the wide layout never showed", await page.evaluate(() => window.__wide), 0);
      await page.reload();
      await page.waitForSelector("[data-phone-sim-swipe] > [role=tabpanel] [data-hpt-fold-spine]", { timeout: 60_000 });
      is("nor after a reload", [(await view(page)).framed, await page.evaluate(() => window.__wide)], [1, 0]);
      await page.getByRole("link", { name: "Phone view" }).click();
      await settled();
      is("the switch turns it off", await view(page), HOME);
    },
    { phone: false, path, before: watchWide },
  );
}
for (const width of [375, 1024]) {
  await scene(
    `the view's address at ${width} px wide`,
    async ({ page, settled, is }) => {
      await settled();
      const seen = () =>
        page.evaluate(() => [...document.querySelectorAll("main [data-leaf-id], main [data-hpt-fold-spine-leaf]")].filter((each) => each.checkVisibility({ visibilityProperty: true })).map((each) => Math.round(each.getBoundingClientRect().width)).join(" "));
      is("the ordinary home, with the address kept", await view(page), { ...PHONE, framed: 0 });
      const here = await seen();
      await page.goto(new URL("/", base).href, { waitUntil: "load" });
      await settled();
      is("the same panes as the home's", [here.length > 0, await seen()], [true, here]);
      await page.goBack();
      await settled();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForSelector("[data-phone-sim-swipe] > [role=tabpanel] [data-hpt-fold-spine]", { timeout: 20_000 });
      is("a wider window turns the view on", await view(page), PHONE);
    },
    { phone: false, path: "/phone", viewport: { width, height: 800 } },
  );
}

console.log(`Phone view swipes: ${failed === 0 ? "green" : "red"} (${failed} of ${passed + failed} checks failed)`);
await browser.close();
await own?.server.close();
process.exit(failed === 0 ? 0 : 1);
