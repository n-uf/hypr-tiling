#!/usr/bin/env node
// The callbacks handed to the page run in the browser:
/* global document, getComputedStyle, requestAnimationFrame */
// Browser spec: on the home page, a folded strip's label can be read in every skin.
//
//   pnpm --filter hypr-tiling-web labels:spec [-- --url http://localhost:5300] [--shots <folder>]
//
// Without --url it starts the web app's vite dev server itself, on a free port, and stops it at the end. It needs the
// Chromium playwright-core finds in ~/Library/Caches/ms-playwright. NOT wired into CI: CI has no browser. Run it after
// touching a skin's theme, its page colours or the strips.
//
// For Mosaic, Editorial and Canvas, in the desktop's Phone view (1440 × 900) and on a phone (390 × 844): each strip's
// label has at least 4.5:1 contrast with what is painted behind it, at rest, hovered, focused by keyboard, and (Phone
// view, where a pane can be dragged while the layout folds) with a dragged pane over it.

import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback;
};
const shots = option("shots", null);
const MIN_CONTRAST = 4.5;
const SKINS = ["Mosaic", "Editorial", "Canvas"];
const TIMEOUT_MS = 180_000;

function findChromium() {
  if (process.env.MOTION_SPEC_CHROMIUM) return process.env.MOTION_SPEC_CHROMIUM;
  const cache = resolve(homedir(), "Library/Caches/ms-playwright");
  if (!existsSync(cache)) return undefined;
  const dirs = readdirSync(cache).sort((a, b) => Number(b.split("-").pop()) - Number(a.split("-").pop()));
  for (const [prefix, binary] of [
    ["chromium_headless_shell-", "chrome-headless-shell-mac-arm64/chrome-headless-shell"],
    ["chromium_headless_shell-", "chrome-headless-shell-mac-x64/chrome-headless-shell"],
  ]) {
    for (const dir of dirs) {
      const path = resolve(cache, dir, binary);
      if (dir.startsWith(prefix) && existsSync(path)) return path;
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
let failures = 0;
function check(name, ok, detail = "") {
  if (ok) passed += 1;
  else failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail === "" ? "" : `: ${detail}`}`);
}

/** Each strip's label contrast: its colour over every background painted behind it, out to the page. */
const readLabels = (page) =>
  page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    // The canvas reads any CSS colour (oklch, color-mix) as the bytes the browser paints.
    const paint = (layers) => {
      context.globalAlpha = 1;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, 1, 1);
      for (const { color, alpha } of layers) {
        context.globalAlpha = alpha;
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (rgb) => {
      const [r, g, b] = rgb.map((value) => {
        const unit = value / 255;
        return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return [...document.querySelectorAll("[data-hpt-fold-spine]")]
      .filter((strip) => strip.getClientRects().length > 0)
      .map((strip) => {
        const label = strip.querySelector("span");
        const behind = [];
        let alpha = 1;
        for (let node = label; node != null; node = node.parentElement) {
          behind.unshift({ color: getComputedStyle(node).backgroundColor, alpha: 1 });
          alpha *= Number(getComputedStyle(node).opacity);
        }
        const back = paint(behind);
        const ink = paint([...behind, { color: getComputedStyle(label).color, alpha }]);
        const [high, low] = [luminance(back), luminance(ink)].sort((a, b) => b - a);
        return { leaf: strip.dataset.hptFoldSpineLeaf, back, ink, ratio: (high + 0.05) / (low + 0.05) };
      });
  });

/** Two frames, then every running CSS transition on the strips to its end. */
const settle = (page) =>
  page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
    await frame();
    await frame();
    for (const strip of document.querySelectorAll("[data-hpt-fold-spine]")) {
      await Promise.all(strip.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => undefined)));
    }
  });

async function checkLabels(page, name, leaf = null) {
  await settle(page);
  const all = await readLabels(page);
  const labels = leaf === null ? all : all.filter((label) => label.leaf === leaf);
  const worst = [...labels].sort((a, b) => a.ratio - b.ratio)[0];
  check(
    name,
    worst !== undefined && worst.ratio >= MIN_CONTRAST,
    worst === undefined ? "no strip" : `${worst.ratio.toFixed(2)}:1, ink ${worst.ink.join(" ")} on ${worst.back.join(" ")}`,
  );
  if (shots !== null) await page.screenshot({ path: resolve(shots, `${name.replaceAll(/[^a-z0-9]+/gi, "-")}.png`) });
}

async function checkStates(page, name, { drag }) {
  await page.waitForSelector("[data-hpt-fold-spine]");
  const strips = page.locator("[data-hpt-fold-spine]:visible");
  await page.mouse.move(2, 2);
  await checkLabels(page, `${name}, at rest`);

  const strip = strips.first();
  const leaf = await strip.getAttribute("data-hpt-fold-spine-leaf");
  await strip.hover();
  await checkLabels(page, `${name}, hovered`, leaf);
  await page.mouse.move(2, 2);

  // `:focus-visible` follows the keyboard: a key first, then focus.
  await page.keyboard.press("Shift");
  await strip.evaluate((element) => element.focus({ focusVisible: true }));
  check(`${name}, keyboard focus is on the strip`, await strip.evaluate((element) => element.matches(":focus-visible")));
  await checkLabels(page, `${name}, focused`, leaf);
  await strip.evaluate((element) => element.blur());

  if (!drag) return;
  const box = await strip.boundingBox();
  const grip = await page.evaluate(() => {
    const handle = [...document.querySelectorAll("[data-leaf-id] [data-hpt-drag-handle], [data-leaf-id] .cursor-grab")].find(
      (element) => element.getClientRects().length > 0,
    );
    const rect = handle?.getBoundingClientRect();
    // Past the middle: some skins' controls are on the left.
    return rect === undefined ? null : { x: rect.x + rect.width * 0.6, y: rect.y + rect.height / 2 };
  });
  check(`${name}, a pane can be picked up`, grip !== null);
  if (grip === null) return;
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(grip.x + 12, grip.y + 12, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
  check(`${name}, the pane is held over the strip`, (await page.locator(`[data-hpt-drag-spine="${leaf}"]`).count()) === 1);
  // Read before the hold opens the strip's pane.
  await checkLabels(page, `${name}, under a dragged pane`, leaf);
  await page.keyboard.press("Escape");
  await page.mouse.up();
}

const started = option("url", null) === null ? await startServer() : null;
const url = started?.url ?? option("url", null);
if (shots !== null) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: findChromium() });
try {
  for (const skin of SKINS) {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    desktop.setDefaultTimeout(TIMEOUT_MS);
    await desktop.goto(url, { timeout: TIMEOUT_MS });
    await desktop.getByRole("group", { name: "Site skin" }).getByRole("button", { name: skin }).click();
    await desktop.getByRole("button", { name: "Phone view" }).click();
    await checkStates(desktop, `${skin}, Phone view`, { drag: true });
    await desktop.close();
  }
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  phone.setDefaultTimeout(TIMEOUT_MS);
  await phone.goto(url, { timeout: TIMEOUT_MS });
  for (const skin of SKINS) {
    const menuButton = phone.getByRole("button", { name: /^skin: / });
    await menuButton.click();
    await phone.getByRole("menuitemradio", { name: skin }).click();
    if ((await phone.getByRole("menuitemradio", { name: skin }).count()) > 0) await phone.keyboard.press("Escape");
    await checkStates(phone, `${skin}, phone`, { drag: false });
  }
  await phone.close();
} finally {
  await browser.close();
  await started?.server.close();
}
console.log(failures === 0 ? `green: ${passed} checks` : `red: ${failures} of ${passed + failures} checks failed`);
process.exit(failures === 0 ? 0 : 1);
