#!/usr/bin/env node
// The callbacks handed to the page run in the browser:
/* global window, document, getComputedStyle */
// Browser spec (T2): on a touch screen, a fold's spine is drawn above a divider's touch area. jsdom has no hit-testing,
// so this runs in Chromium with touch and a coarse pointer.
//
//   pnpm --filter hypr-tiling-web fold:spec [-- --url http://localhost:5301] [--seeds 60]
//
// Without --url it starts the web app's vite dev server itself, on a free port, and stops it at the end. With
// LIVE_LIBS set (a folder holding packages/placement) the page reads @n-uf/placement from that source. It needs the
// Chromium playwright-core finds in PLAYWRIGHT_BROWSERS_PATH, ~/Library/Caches/ms-playwright, or ~/.cache/ms-playwright
// (or MOTION_SPEC_CHROMIUM). NOT wired into CI: CI has no browser. Run it after touching the divider's touch area, the
// fold rail or its stacking. Its red controls: packages/hypr-tiling/scripts/fold-spine-touch-mutants.mjs.
//
// Over seeded layouts at 390 × 844 and 844 × 390, for every spine segment beside a divider whose touch area reaches
// over it:
// - overlap: points in the band where the divider's touch area lies over the segment resolve to the segment;
// - gutter: points on the divider's drawn gutter, along the segment, resolve to the divider;
// - the host's case: a tap in that band, within 14 px of the divider, opens the segment's pane (focus) and changes no
//   layout (no resize).
// - controls: sampled points inside built-in title-bar controls and group strip tabs never resolve to a divider's
//   extended touch area.
// Floors: 20 overlapping pairs per divider axis, plus non-empty title-bar control samples.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback;
};
const DEFAULT_SEEDS = 80;
const seeds = Number(option("seeds", String(DEFAULT_SEEDS)));
const FLOOR = Math.min(20, Math.max(1, Math.floor((20 * seeds) / DEFAULT_SEEDS)));

function findChromium() {
  if (process.env.MOTION_SPEC_CHROMIUM) return process.env.MOTION_SPEC_CHROMIUM;
  const caches = [
    ...(process.env.PLAYWRIGHT_BROWSERS_PATH ? [process.env.PLAYWRIGHT_BROWSERS_PATH] : []),
    resolve(homedir(), "Library/Caches/ms-playwright"),
    resolve(homedir(), ".cache/ms-playwright"),
  ];
  const candidates = [
    ["chromium_headless_shell-", "chrome-headless-shell-mac-arm64/chrome-headless-shell"],
    ["chromium_headless_shell-", "chrome-headless-shell-mac-x64/chrome-headless-shell"],
    ["chromium_headless_shell-", "chrome-headless-shell-linux64/chrome-headless-shell"],
    ["chromium_headless_shell-", "chrome-headless-shell-linux-arm64/chrome-headless-shell"],
    ["chromium_headless_shell-", "chrome-linux/headless_shell"],
    ["chromium-", "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium"],
    ["chromium-", "chrome-mac/Chromium.app/Contents/MacOS/Chromium"],
    ["chromium-", "chrome-linux64/chrome"],
    ["chromium-", "chrome-linux/chrome"],
  ];
  for (const cache of caches) {
    if (!existsSync(cache)) continue;
    const dirs = readdirSync(cache).sort((a, b) => Number(b.split("-").pop()) - Number(a.split("-").pop()));
    for (const [prefix, binary] of candidates) {
      for (const dir of dirs) {
        const path = resolve(cache, dir, binary);
        if (dir.startsWith(prefix) && existsSync(path)) return path;
      }
    }
  }
  return undefined;
}

async function startServer() {
  const { createServer } = await import("vite");
  const live = process.env.LIVE_LIBS;
  const placement = live != null ? join(live, "packages/placement") : null;
  const server = await createServer({
    root: webRoot,
    configFile: resolve(webRoot, "vite.config.ts"),
    logLevel: "error",
    server: { port: 0, strictPort: false, host: "127.0.0.1" },
    resolve:
      placement != null
        ? {
            alias: [
              { find: /^@n-uf\/placement\/(tiling|stack|popup)$/, replacement: `${placement}/src/$1/index.ts` },
              { find: /^@n-uf\/placement$/, replacement: `${placement}/index.ts` },
            ],
          }
        : undefined,
  });
  await server.listen();
  const address = server.httpServer.address();
  return { server, url: `http://127.0.0.1:${address.port}` };
}

let failures = 0;
const failedBranches = new Set();
function check(branch, name, ok, detail = "") {
  if (!ok) {
    failures += 1;
    failedBranches.add(branch);
  }
  if (!ok) console.log(`FAIL  ${branch}: ${name}${detail ? `  (${detail})` : ""}`);
}

/** In the page: every divider, spine segment and title-bar control, with the points to sample. */
function readScene() {
  const rectOf = (element) => {
    const r = element.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  };
  const intersect = (a, b) => {
    const out = { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
    return out.right - out.left > 1 && out.bottom - out.top > 1 ? out : null;
  };
  const dividers = [...document.querySelectorAll('[data-hpt-resize-cursor="col"], [data-hpt-resize-cursor="row"]')].map((element, index) => {
    element.setAttribute("data-spec-divider", String(index));
    const drawn = rectOf(element);
    const axis = element.getAttribute("data-hpt-resize-cursor");
    const extend = parseFloat(getComputedStyle(element).getPropertyValue("--hpt-divider-hit-extend")) || 0;
    const touch =
      axis === "col"
        ? { left: drawn.left - extend, right: drawn.right + extend, top: drawn.top, bottom: drawn.bottom }
        : { left: drawn.left, right: drawn.right, top: drawn.top - extend, bottom: drawn.bottom + extend };
    return { index, axis, drawn, touch, extend };
  });
  const pairs = [];
  const segments = [...document.querySelectorAll("[data-hpt-fold-spine]")];
  segments.forEach((element, index) => {
    element.setAttribute("data-spec-spine", String(index));
    const rect = rectOf(element);
    for (const divider of dividers) {
      const band = intersect(rect, divider.touch);
      if (band == null) continue;
      // 2 px off the drawn gutter, well within the 14 px the touch area reaches.
      const near =
        divider.axis === "col"
          ? (x, y) => ({ x: x < divider.drawn.left ? divider.drawn.left - 2 : divider.drawn.right + 2, y })
          : (x, y) => ({ x, y: y < divider.drawn.top ? divider.drawn.top - 2 : divider.drawn.bottom + 2 });
      const cx = (band.left + band.right) / 2;
      const cy = (band.top + band.bottom) / 2;
      // Points inside the band, off its corners (a segment's rounded corner is not its hit area) and off the gutter.
      const inset = (lo, hi) => Math.min(3, (hi - lo) / 4);
      const ix = inset(band.left, band.right);
      const iy = inset(band.top, band.bottom);
      const clamp = (p) => ({ x: Math.min(band.right - ix, Math.max(band.left + ix, p.x)), y: Math.min(band.bottom - iy, Math.max(band.top + iy, p.y)) });
      const overlap = [{ x: cx, y: cy }, clamp({ x: band.left, y: cy }), clamp({ x: band.right, y: cy }), clamp({ x: cx, y: band.top }), clamp({ x: cx, y: band.bottom }), clamp(near(cx, cy))].filter(
        (p) => !(p.x >= divider.drawn.left && p.x <= divider.drawn.right && p.y >= divider.drawn.top && p.y <= divider.drawn.bottom),
      );
      // The drawn gutter along the segment.
      const along =
        divider.axis === "col"
          ? { left: divider.drawn.left, right: divider.drawn.right, top: Math.max(rect.top, divider.drawn.top), bottom: Math.min(rect.bottom, divider.drawn.bottom) }
          : { left: Math.max(rect.left, divider.drawn.left), right: Math.min(rect.right, divider.drawn.right), top: divider.drawn.top, bottom: divider.drawn.bottom };
      const gutter =
        along.right - along.left > 0.5 && along.bottom - along.top > 0.5
          ? [{ x: (along.left + along.right) / 2, y: (along.top + along.bottom) / 2 }]
          : [];
      pairs.push({
        spine: index,
        leaf: element.getAttribute("data-hpt-fold-spine-leaf"),
        divider: divider.index,
        axis: divider.axis,
        overlap,
        gutter,
        tap: clamp(near(cx, cy)),
      });
    }
  });
  const controls = [
    ...document.querySelectorAll("[data-hpt-leaf] header button, [data-hpt-leaf] header [role='button'], [role='tab']"),
  ].map((element) => {
    const r = rectOf(element);
    const points = [];
    for (const fx of [0.15, 0.5, 0.85]) {
      for (const fy of [0.15, 0.5, 0.85]) points.push({ x: r.left + (r.right - r.left) * fx, y: r.top + (r.bottom - r.top) * fy });
    }
    return { points, tab: element.getAttribute("role") === "tab" };
  });
  return { pairs, controls, coarse: window.matchMedia("(pointer: coarse)").matches };
}

/** In the page: what a point resolves to. */
function resolvePoint({ x, y }) {
  const element = document.elementFromPoint(x, y);
  if (element == null) return { spine: null, divider: null, at: null };
  const spine = element.closest("[data-spec-spine]");
  const divider = element.closest("[data-spec-divider]");
  const at = `${element.tagName.toLowerCase()}${[...element.attributes]
    .filter((a) => a.name.startsWith("data-") || a.name === "role")
    .map((a) => `[${a.name}=${a.value}]`)
    .join("")}`;
  return { spine: spine?.getAttribute("data-spec-spine") ?? null, divider: divider?.getAttribute("data-spec-divider") ?? null, at };
}

const executablePath = findChromium();
const own = option("url", null) == null ? await startServer() : null;
const baseUrl = option("url", own?.url);
const browser = await chromium.launch({ executablePath });
const perAxis = { col: 0, row: 0 };
let taps = 0;
let titleBarControlPoints = 0;
let titleBarControlOnDivider = 0;
let tabPoints = 0;
let tabPointsOnDivider = 0;
try {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    for (let seed = 1; seed <= seeds; seed += 1) {
      await page.goto(`${baseUrl}/fold-spine-touch-spec.html?seed=${seed}`);
      await page.waitForFunction(() => window.__foldSpec?.ready === true);
      await page.waitForTimeout(50);
      const scene = await page.evaluate(readScene);
      if (seed === 1) check("setup", `(pointer: coarse) matches at ${viewport.width}x${viewport.height}`, scene.coarse);
      for (const pair of scene.pairs) {
        perAxis[pair.axis] += 1;
        for (const point of pair.overlap) {
          const hit = await page.evaluate(resolvePoint, point);
          check("overlap", `seed ${seed} spine ${pair.spine} over divider ${pair.divider} at ${point.x.toFixed(1)},${point.y.toFixed(1)}`, hit.spine === String(pair.spine), JSON.stringify(hit));
        }
        for (const point of pair.gutter) {
          const hit = await page.evaluate(resolvePoint, point);
          // A divider's gutter, or where two gutters cross, another divider: never the spine.
          check("gutter", `seed ${seed} divider ${pair.divider} gutter at ${point.x.toFixed(1)},${point.y.toFixed(1)}`, hit.divider != null && hit.spine == null, JSON.stringify(hit));
        }
      }
      for (const control of scene.controls) {
        for (const point of control.points) {
          const hit = await page.evaluate(resolvePoint, point);
          if (control.tab) {
            tabPoints += 1;
            if (hit.divider != null) tabPointsOnDivider += 1;
          } else {
            titleBarControlPoints += 1;
            if (hit.divider != null) titleBarControlOnDivider += 1;
          }
          check(
            "controls",
            `seed ${seed} ${control.tab ? "strip tab" : "title-bar control"} at ${point.x.toFixed(1)},${point.y.toFixed(1)} beats divider touch area`,
            hit.divider == null,
            JSON.stringify(hit),
          );
        }
      }
      // The host's case, once per scene: a tap at the segment's edge within reach of the divider.
      const pair = scene.pairs.find((candidate) => candidate.tap != null);
      if (pair != null) {
        const before = await page.evaluate(() => window.__foldSpec.layoutChanges);
        await page.touchscreen.tap(pair.tap.x, pair.tap.y);
        await page.waitForTimeout(120);
        const after = await page.evaluate(() => ({ focused: window.__foldSpec.focused, layoutChanges: window.__foldSpec.layoutChanges }));
        check("overlap", `seed ${seed} a tap by divider ${pair.divider} opens ${pair.leaf}`, after.focused === pair.leaf, JSON.stringify(after));
        check("overlap", `seed ${seed} a tap by divider ${pair.divider} starts no resize`, after.layoutChanges === before, JSON.stringify(after));
        taps += 1;
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
  await own?.server.close();
}

check("floor", `${FLOOR} overlapping pairs beside a col divider`, perAxis.col >= FLOOR, String(perAxis.col));
check("floor", `${FLOOR} overlapping pairs beside a row divider`, perAxis.row >= FLOOR, String(perAxis.row));
check("floor", "sampled built-in title-bar control points", titleBarControlPoints > 0, String(titleBarControlPoints));
console.log(`pairs: col ${perAxis.col}, row ${perAxis.row}; taps ${taps}`);
console.log(`title-bar controls on divider: ${titleBarControlOnDivider} / ${titleBarControlPoints} (strip tabs: ${tabPointsOnDivider} / ${tabPoints})`);
console.log(failures === 0 ? "T2 green" : `T2 red: ${failures} failed (${[...failedBranches].join(", ")})`);
process.exit(failures === 0 ? 0 : 1);
