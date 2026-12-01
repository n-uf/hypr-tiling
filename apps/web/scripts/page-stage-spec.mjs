#!/usr/bin/env node
// The callbacks handed to the page run in the browser:
/* global window, document, getComputedStyle, requestAnimationFrame, MutationObserver */
// Frame-sampled browser spec of the phone home's Read page: the library's linear view, whose swipe is drawn by the
// page stage (fixed, clipping frame over the part of the page on screen).
//
//   pnpm --filter hypr-tiling-web page:spec [-- --url http://localhost:5301] [--skins mosaic,editorial,canvas]
//
// Needs the web app's vite dev server running (default http://localhost:5301:
// `pnpm --filter hypr-tiling-web exec vite --port 5301 --strictPort`) and the Chromium playwright-core finds in
// ~/Library/Caches/ms-playwright. NOT wired into CI: CI has no browser. Run it by hand after touching the page stage,
// the linear view or Read.
//
// At 375 × 812 with touch, in each skin, it checks what jsdom can't lay out:
// - the frame lies on screen below the 30 px bar (the document's scroll-padding-top) and above the screen's bottom,
//   on every sampled frame, with the page scrolled;
// - what was on screen at the swipe's start stays put in the clone, through the commit's scroll to the top;
// - each `between` cue draws (the card, the band and pill, the framed cards);
// - a finger past the first and the last workspace draws the end cue with the site's word, the screen's height;
// - a tab tap slides; a resize in the middle of a swipe re-measures the frame;
// - an empty workspace shows the site's line and can be swiped out of; a one-section workspace's end cue is still
//   the screen's height;
// - no development warning about a containing block;
// - the cost of `begin` (from the touch move that arms the stage to the frame being in the DOM) at 4× CPU throttle,
//   against one frame (16 ms). A miss is printed as a finding; it does not fail the run.
// Then at 700 × 900 without touch (a narrow desktop window, below the 760 px breakpoint): a Cmd + trackpad swipe
// changes workspace, and the document's overscroll-behavior-x is none (no back gesture).
// Phone memory and a real toolbar collapse can't be measured headless; the report says so.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback;
};
const baseUrl = option("url", "http://localhost:5301");
const skins = option("skins", "mosaic,editorial,canvas").split(",");

const SET_KEY = "hypr-tiling-home-workspaces-v9";
const SET_VERSION = 9;
const MODE_KEY = "hypr-tiling-web.home-mobile-mode";
const CUES_KEY = "hypr-tiling-web.home-swipe-cues";
const BAR_PX = 30;
const BEGIN_BUDGET_MS = 16;

function findChromium() {
  if (process.env.MOTION_SPEC_CHROMIUM) return process.env.MOTION_SPEC_CHROMIUM;
  const cache = resolve(homedir(), "Library/Caches/ms-playwright");
  if (!existsSync(cache)) return undefined;
  const candidates = [
    ["chromium_headless_shell-", "chrome-headless-shell-mac-arm64/chrome-headless-shell"],
    ["chromium_headless_shell-", "chrome-headless-shell-mac-x64/chrome-headless-shell"],
    ["chromium-", "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium"],
    ["chromium-", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"],
  ];
  const dirs = readdirSync(cache).sort((a, b) => Number(b.split("-").pop()) - Number(a.split("-").pop()));
  for (const [prefix, binary] of candidates) {
    for (const dir of dirs) {
      const path = resolve(cache, dir, binary);
      if (dir.startsWith(prefix) && existsSync(path)) return path;
    }
  }
  return undefined;
}

let failures = 0;
const findings = [];
function check(name, ok, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "pass" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}
function note(text) {
  findings.push(text);
  console.log(`note  ${text}`);
}

// ---------------------------------------------------------------------------------------------------------------
// The page: a sampler that records, on every animation frame, what the page stage draws.

function installSampler() {
  window.__spec = { frames: [], warnings: [] };
  const read = () => {
    const viewport = document.querySelector("[data-hpt-workspace-transition-viewport]");
    const frame = document.querySelector("[data-hpt-workspace-transition-frame]");
    const end = document.querySelector("[data-hpt-workspace-end]");
    const card = document.querySelector("[data-hpt-workspace-card]");
    const band = document.querySelector("[data-hpt-workspace-between]");
    const clone = document.querySelector("[data-hpt-workspace-transition-clone]");
    const marker = window.__specMarker;
    const cloneMarker = marker && clone ? clone.querySelector(`[aria-label="${marker.label}"]`) : null;
    const rect = (el) => (el ? (({ top, bottom, left, right, height, width }) => ({ top, bottom, left, right, height, width }))(el.getBoundingClientRect()) : null);
    return {
      t: performance.now(),
      inFlight: viewport != null,
      // Where the fixed layer is: the screen's origin, unless an ancestor makes a containing block.
      layerOffset: viewport ? [viewport.getBoundingClientRect().top, viewport.getBoundingClientRect().left] : null,
      frame: frame && frame.style.display !== "none" ? rect(frame) : null,
      end: end ? { side: end.getAttribute("data-hpt-workspace-end"), rect: rect(end), word: end.textContent } : null,
      card: card ? card.textContent : null,
      band: band ? { rect: rect(band), pill: band.textContent } : null,
      cloneMarkerTop: cloneMarker ? cloneMarker.getBoundingClientRect().top : null,
      scrollY: window.scrollY,
      innerHeight: window.innerHeight,
    };
  };
  const tick = () => {
    window.__spec.frames.push(read());
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Frames whose fixed layer was not at the screen's origin (a containing block), for the warning check's detail. */
const offsetFrames = [];

async function frames(page) {
  const list = await page.evaluate(() => window.__spec.frames.splice(0));
  for (const f of list) {
    if (f.layerOffset != null && (Math.abs(f.layerOffset[0]) > 1 || Math.abs(f.layerOffset[1]) > 1)) offsetFrames.push(f);
  }
  return list;
}

async function touchSwipe(client, page, xs, { y = 420, gapMs = 20, release = true } = {}) {
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: xs[0], y }] });
  for (const x of xs.slice(1)) {
    await page.waitForTimeout(gapMs);
    await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
  }
  if (release) {
    await page.waitForTimeout(gapMs);
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
}

const towardsNext = (from = 330, to = 60, steps = 9) =>
  Array.from({ length: steps + 1 }, (_, i) => Math.round(from + ((to - from) * i) / steps));
const towardsPrev = (from = 45, to = 315, steps = 9) =>
  Array.from({ length: steps + 1 }, (_, i) => Math.round(from + ((to - from) * i) / steps));

async function activeTab(page) {
  return page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() ?? "");
}

async function tapTab(page, name) {
  await page.locator('[role="tab"]', { hasText: name }).first().click();
}

/** A stored set: the seed as saved, with an empty workspace and a one-section workspace added. */
function storedSetWithExtras(saved) {
  const set = JSON.parse(JSON.stringify(saved.set));
  const leaves = (node, out = []) => {
    if (node == null) return out;
    if (node.kind === "leaf") out.push(node);
    if (node.kind === "group") out.push(...node.members);
    if (node.kind === "split") {
      leaves(node.first, out);
      leaves(node.second, out);
    }
    return out;
  };
  const without = (node, leafId) => {
    if (node.kind === "split") {
      if (node.first.kind === "leaf" && node.first.id === leafId) return node.second;
      if (node.second.kind === "leaf" && node.second.id === leafId) return node.first;
      return { ...node, first: without(node.first, leafId), second: without(node.second, leafId) };
    }
    return node;
  };
  // Move one plain leaf out of the last workspace that has a split into a workspace of its own.
  const donor = [...set.workspaces].reverse().find((w) => w.layout?.kind === "split");
  const leaf = leaves(donor.layout).find((l) => l.kind === "leaf" && l.tileId !== "scenarios");
  donor.layout = without(donor.layout, leaf.id);
  set.workspaces.push({ id: "spec-one", name: "One", layout: leaf });
  set.workspaces.push({ id: "spec-empty", name: "Empty", layout: null });
  // Load on the first workspace: restoring another one is a switch at load, which slides during the page's rise-in.
  set.activeId = set.workspaces[0].id;
  return { version: SET_VERSION, set };
}

// ---------------------------------------------------------------------------------------------------------------

const browser = await chromium.launch({ headless: true, executablePath: findChromium() });
try {
  // Get the seed as the site saves it: load once, switch a workspace (a commit saves the set), read it back.
  let seeded;
  {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.addInitScript(([modeKey]) => localStorage.setItem(modeKey, "read"), [MODE_KEY]);
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    const tabs = await page.locator('[role="tab"]').allTextContents();
    await tapTab(page, tabs[1].trim());
    await page.waitForTimeout(800);
    const raw = await page.evaluate((key) => localStorage.getItem(key), SET_KEY);
    check("the site saved its set after a switch", raw != null);
    seeded = storedSetWithExtras(JSON.parse(raw));
    await context.close();
  }

  for (const skin of skins) {
    console.log(`\n== ${skin}`);
    for (const between of ["none", "gap", "label", "cards"]) {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
      const page = await context.newPage();
      const client = await context.newCDPSession(page);
      await page.addInitScript(
        ([setKey, setValue, modeKey, cuesKey, cues]) => {
          localStorage.setItem(setKey, setValue);
          localStorage.setItem(modeKey, "read");
          localStorage.setItem(cuesKey, cues);
          // At a containing-block warning, note where the fixed layer was and which ancestor had a transform.
          const warn = console.warn.bind(console);
          console.warn = (...parts) => {
            if (String(parts[0]).includes("containing block")) {
              const layer = document.querySelector("[data-hpt-workspace-transition-viewport]");
              const chain = [];
              for (let el = layer?.parentElement; el != null; el = el.parentElement) {
                const style = getComputedStyle(el);
                if (style.transform !== "none" || style.filter !== "none" || style.willChange !== "auto") {
                  chain.push(`${el.tagName}.${String(el.className).slice(0, 24)} ${style.transform} ${style.willChange}`);
                }
              }
              const box = layer?.getBoundingClientRect();
              warn(...parts, JSON.stringify({ box: box && [box.top, box.left], scrollY: window.scrollY, chain }));
              return;
            }
            warn(...parts);
          };
        },
        [SET_KEY, JSON.stringify(seeded), MODE_KEY, CUES_KEY, JSON.stringify({ between, ends: "wall", dots: false })],
      );
      const warnings = [];
      page.on("console", (message) => {
        if (message.text().includes("containing block")) warnings.push(message.text());
      });
      await page.goto(baseUrl, { waitUntil: "networkidle" });
      if (skin !== "mosaic") {
        await page.locator('button[aria-label^="skin:"]').click();
        await page.locator('[role="menuitemradio"]', { hasText: skin[0].toUpperCase() + skin.slice(1) }).click();
      }
      await page.waitForTimeout(1200); // the page's rise-in animation ends
      await page.evaluate(installSampler);
      const tabs = (await page.locator('[role="tab"]').allTextContents()).map((t) => t.trim());
      const label = `${skin} / between ${between}`;

      // 1. Scrolled page, held swipe towards the next workspace: the frame and the clone.
      await tapTab(page, tabs[0]);
      await page.waitForTimeout(600);
      await page.evaluate(() => window.scrollTo(0, 600));
      await page.waitForTimeout(200);
      const marker = await page.evaluate((bar) => {
        const sections = [...document.querySelectorAll("[data-hpt-linear-view] section[aria-label]")];
        const visible = sections.find((s) => s.getBoundingClientRect().bottom > bar + 20);
        const top = visible.getBoundingClientRect().top;
        window.__specMarker = { label: visible.getAttribute("aria-label"), top };
        return { label: visible.getAttribute("aria-label"), top };
      }, BAR_PX);
      await frames(page);
      await touchSwipe(client, page, towardsNext(330, 200, 5), { release: false });
      await page.waitForTimeout(120);
      // A resize in the middle of the swipe: the next drawn frame is measured again.
      await page.setViewportSize({ width: 375, height: 700 });
      await page.waitForTimeout(150);
      const heldFrames = (await frames(page)).filter((f) => f.inFlight);
      const drawn = heldFrames.filter((f) => f.frame != null);
      check(`${label}: a held swipe draws a frame`, drawn.length > 0);
      check(
        `${label}: the frame is below the bar and on screen, every frame`,
        drawn.every((f) => Math.abs(f.frame.top - BAR_PX) <= 1 && f.frame.bottom <= f.innerHeight + 1),
        drawn.length > 0 ? `last ${JSON.stringify(drawn[drawn.length - 1].frame)}` : "",
      );
      const afterResize = drawn.filter((f) => f.innerHeight === 700);
      check(`${label}: a resize re-measures the frame`, afterResize.length > 0 && afterResize.every((f) => f.frame.bottom <= 701));
      // `cards` scales both pages about the frame's centre on purpose, so a point of the clone moves; the others don't.
      const markers = drawn.map((f) => f.cloneMarkerTop).filter((v) => v != null);
      if (between !== "cards") {
        check(
          `${label}: what was on screen stays put in the clone`,
          markers.length > 0 && markers.every((v) => Math.abs(v - marker.top) <= 1),
          `marker at ${marker.top}, clone at ${markers.slice(0, 3).join(", ")}`,
        );
      }
      const cardShown = heldFrames.some((f) => f.card != null);
      check(`${label}: the card of the workspace ahead shows`, cardShown);
      if (between === "gap" || between === "label") check(`${label}: the band between shows`, heldFrames.some((f) => f.band != null));
      if (between === "label") check(`${label}: the pill names the workspace ahead`, heldFrames.some((f) => (f.band?.pill ?? "").length > 0));
      // Commit: the host scrolls to the top in the same commit; the clone keeps the marker through the settle.
      await page.setViewportSize({ width: 375, height: 812 });
      for (const x of towardsNext(200, 40, 4).slice(1)) {
        await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: 420 }] });
        await page.waitForTimeout(20);
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(700);
      const settle = await frames(page);
      check(`${label}: the swipe committed`, (await activeTab(page)) === tabs[1], await activeTab(page));
      check(`${label}: the new page starts at the top`, settle[settle.length - 1]?.scrollY === 0);
      const settleMarkers = settle.map((f) => f.cloneMarkerTop).filter((v) => v != null);
      if (between !== "cards") {
        check(
          `${label}: through the settle the clone keeps what was on screen`,
          settleMarkers.every((v) => Math.abs(v - marker.top) <= 1),
          settleMarkers.slice(-3).join(", "),
        );
      }
      check(`${label}: nothing is left after the settle`, settle[settle.length - 1]?.inFlight === false);
      await page.evaluate(() => {
        window.__specMarker = null;
      });

      if (between === "label") {
        // 2. Ends: past the first workspace and past the last, the site's words, the screen's height.
        await tapTab(page, tabs[0]);
        await page.waitForTimeout(700);
        await frames(page);
        await touchSwipe(client, page, towardsPrev(45, 250, 6), { release: false });
        await page.waitForTimeout(100);
        let held = await frames(page);
        const first = held.filter((f) => f.end != null).pop();
        check(`${skin}: past the first workspace, the end cue says Start`, first?.end.side === "first" && /start/i.test(first.end.word), JSON.stringify(first?.end));
        // The cue fills the frame: the page's box on screen, below the bar (at the top of the page, the page's own
        // top a few px under it) and down to the page's bottom near the screen's.
        check(
          `${skin}: the end cue runs the page on screen, below the bar`,
          first != null && first.frame != null && Math.abs(first.end.rect.top - first.frame.top) <= 1 && Math.abs(first.end.rect.bottom - first.frame.bottom) <= 1 && first.frame.top >= BAR_PX - 1 && first.frame.bottom >= first.innerHeight - 4,
          first ? `cue ${first.end.rect.top}..${first.end.rect.bottom}, frame ${first.frame?.top}..${first.frame?.bottom}` : "",
        );
        await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(900);
        check(`${skin}: the band springs back and nothing is left`, (await frames(page)).pop()?.inFlight === false);
        // The last workspace is the one-section workspace's neighbour: "Empty".
        await tapTab(page, "Empty");
        await page.waitForTimeout(700);
        const emptyText = await page.evaluate(() => document.querySelector("[data-hpt-linear-view]")?.textContent ?? "");
        check(`${skin}: an empty workspace says so`, emptyText.includes("Empty has no panes yet."), emptyText);
        await frames(page);
        await touchSwipe(client, page, towardsNext(330, 120, 6), { release: false });
        await page.waitForTimeout(100);
        held = await frames(page);
        const last = held.filter((f) => f.end != null).pop();
        check(
          `${skin}: past the last workspace (empty), the end cue says End and runs the screen`,
          last?.end.side === "last" && /end/i.test(last.end.word) && last.end.rect.bottom >= last.innerHeight - 4,
          JSON.stringify(last?.end),
        );
        await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(900);
        await touchSwipe(client, page, towardsPrev(45, 330, 9));
        await page.waitForTimeout(800);
        check(`${skin}: an empty workspace can be swiped out of`, (await activeTab(page)) === "One", await activeTab(page));
        const oneHeight = await page.evaluate(() => document.querySelector('[data-hpt-workspace-transition-geometry="page"]')?.getBoundingClientRect().height ?? 0);
        check(`${skin}: a one-section workspace's page fills the screen`, oneHeight >= 812 - BAR_PX - 8, String(oneHeight));

        // 3. A tab tap slides.
        await frames(page);
        await tapTab(page, tabs[0]);
        await page.waitForTimeout(400);
        const tap = await frames(page);
        check(`${skin}: a tab tap slides`, tap.some((f) => f.inFlight), `${tap.filter((f) => f.inFlight).length} frames in flight`);

        // 4. The cost of begin at 4× CPU throttle, on the heaviest workspace (the first, Home).
        await page.waitForTimeout(600);
        await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await page.evaluate(() => {
          window.__beginCost = null;
          let movedAt = null;
          window.addEventListener("touchmove", () => {
            movedAt ??= performance.now();
          }, { capture: true });
          const observer = new MutationObserver(() => {
            if (window.__beginCost == null && document.querySelector("[data-hpt-workspace-transition-clone]") != null && movedAt != null) {
              window.__beginCost = performance.now() - movedAt;
              observer.disconnect();
            }
          });
          observer.observe(document.body, { childList: true, subtree: true });
        });
        await touchSwipe(client, page, towardsNext(330, 230, 4), { release: false, gapMs: 40 });
        await page.waitForTimeout(300);
        const cost = await page.evaluate(() => window.__beginCost);
        await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        if (cost == null) note(`${skin}: begin's cost could not be measured`);
        else if (cost > BEGIN_BUDGET_MS) note(`${skin}: begin took ${cost.toFixed(1)} ms at 4× throttle, over the ${BEGIN_BUDGET_MS} ms budget (a finding, not a stop)`);
        else console.log(`pass  ${skin}: begin took ${cost.toFixed(1)} ms at 4× throttle (budget ${BEGIN_BUDGET_MS} ms)`);
      }
      check(
        `${label}: no development warning about a containing block`,
        warnings.length === 0,
        warnings.length === 0 ? "" : `${warnings[0].slice(warnings[0].indexOf("{"))}; offset frames: ${JSON.stringify(offsetFrames.splice(0, 3).map((f) => ({ offset: f.layerOffset, scrollY: f.scrollY, innerHeight: f.innerHeight })))}`,
      );
      offsetFrames.length = 0;
      await context.close();
    }
  }

  // 5. A load whose saved set is on another workspace: the site restores it after mounting, a switch, which slides
  // while the page's rise-in still moves the shell. Reported, not failed (the same slide plays in Tiles).
  {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const other = { ...seeded, set: { ...seeded.set, activeId: seeded.set.workspaces[1].id } };
    await page.addInitScript(
      ([setKey, setValue, modeKey]) => {
        localStorage.setItem(setKey, setValue);
        localStorage.setItem(modeKey, "read");
      },
      [SET_KEY, JSON.stringify(other), MODE_KEY],
    );
    const warnings = [];
    page.on("console", (message) => {
      if (message.text().includes("containing block")) warnings.push(message.text());
    });
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    if (warnings.length > 0) {
      note("a load restoring a saved workspace other than the first slides to it during the page's rise-in (whose transform is a containing block then); the site's restore is a switch, in Tiles as in Read");
    } else {
      console.log("pass  a load restoring another saved workspace draws no swipe during the rise-in");
    }
    await context.close();
  }

  // 6. A narrow desktop window: Cmd + a trackpad swipe changes workspace in Read; no back gesture.
  {
    console.log("\n== narrow desktop window, trackpad");
    const context = await browser.newContext({ viewport: { width: 700, height: 900 } });
    const page = await context.newPage();
    await page.addInitScript(([modeKey]) => localStorage.setItem(modeKey, "read"), [MODE_KEY]);
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    const tabs = (await page.locator('[role="tab"]').allTextContents()).map((t) => t.trim());
    await tapTab(page, tabs[0]);
    await page.waitForTimeout(600);
    const overscroll = await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorX);
    check("the document's overscroll-behavior-x is none in Read (no back gesture)", overscroll === "none", overscroll);
    await page.mouse.move(350, 500);
    await page.keyboard.down("Meta");
    for (let i = 0; i < 14; i += 1) {
      await page.mouse.wheel(40, 0);
      await page.waitForTimeout(16);
    }
    await page.keyboard.up("Meta");
    await page.waitForTimeout(900);
    check("Cmd + a trackpad swipe changes workspace in Read", (await activeTab(page)) === tabs[1], await activeTab(page));
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(`\n${failures === 0 ? "all checks passed" : `${failures} check(s) failed`}`);
for (const finding of findings) console.log(`finding: ${finding}`);
console.log("not measured headless: phone memory, and a real phone toolbar collapsing (a resize stands in for it)");
process.exit(failures === 0 ? 0 : 1);
