#!/usr/bin/env node
// The callbacks handed to the page run in the browser:
/* global window, document, getComputedStyle, createImageBitmap */
// Browser spec: a folded pane's label can be read with every built-in theme, on a white page with dark text and on a
// dark page with light text.
//
//   pnpm --filter hypr-tiling-web spine-contrast:spec [-- --url http://localhost:5300]
//
// Without --url it starts the web app's vite dev server itself, on a free port, and stops it at the end. It needs the
// Chromium playwright-core finds in ~/Library/Caches/ms-playwright. NOT wired into CI: CI has no browser. Run it after
// touching a built-in theme's pane surface or the spines' look. `--control` takes the labels' own colours off again, and
// is red for neon-terminal and mosaic on the light page.
//
// The surfaces are gradients and see-through colours, so what is behind a label is read from the picture: the strip is
// photographed with its text and without, and the label's colour has at least 4.5:1 contrast with every pixel behind a
// letter. (Not the label's whole box: a long label's reaches the strip's rounded corners, where the page shows.)
// `--shots <folder>` keeps the pictures.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const urlAt = process.argv.indexOf("--url");
const givenUrl = urlAt >= 0 ? process.argv[urlAt + 1] : undefined;
const shotsAt = process.argv.indexOf("--shots");
const shots = shotsAt >= 0 ? process.argv[shotsAt + 1] : null;
/** The red control: what the library adds to a spine over a built-in surface is taken off again, so the check must fail. */
const control = process.argv.includes("--control");
const ADDED = ["text-slate-200", "text-slate-300", "text-stone-300", "bg-slate-900"];
const MIN_CONTRAST = 4.5;
const THEMES = ["neon-terminal", "clean-flat", "mosaic"];
const PAGES = ["light", "dark"];
/** Seeded layouts, and the fewest labels they must draw between them (some may fold nothing). */
const SEEDS = [1, 2, 3, 4, 5, 6];
const MIN_LABELS = 6;
const TIMEOUT_MS = 180_000;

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

/** The lowest contrast of each spine's label over the pixels behind its letters. */
async function readSpines(page, name) {
  if (control) {
    await page.evaluate((added) => {
      for (const spine of document.querySelectorAll("[data-hpt-fold-spine]")) spine.classList.remove(...added);
    }, ADDED);
  }
  // A spine inside a folded side isn't drawn: its label has no box.
  const labels = await page.evaluate(() =>
    [...document.querySelectorAll("[data-hpt-fold-spine] > span")]
      .map((label) => {
        const r = label.getBoundingClientRect();
        return { color: getComputedStyle(label).color, x: r.x, y: r.y, width: r.width, height: r.height };
      })
      .filter((label) => label.width > 0 && label.height > 0),
  );
  const written = await page.screenshot(shots == null ? {} : { path: resolve(shots, `${name}.png`) });
  const hide = await page.addStyleTag({ content: "[data-hpt-fold-spine] > span { visibility: hidden !important }" });
  const blank = await page.screenshot();
  await hide.evaluate((style) => style.remove());
  return page.evaluate(
    async ([spines, writtenPng, blankPng]) => {
      const pictureOf = async (png) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(bitmap, 0, 0);
        return context;
      };
      const [withText, withoutText] = [await pictureOf(writtenPng), await pictureOf(blankPng)];
      const swatch = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const scale = withText.canvas.width / window.innerWidth;
      const luminance = ([r, g, b]) => {
        const [lr, lg, lb] = [r, g, b].map((value) => {
          const unit = value / 255;
          return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
      };
      return spines.map((spine) => {
        // The canvas reads any CSS colour (oklch too) as the bytes the browser paints.
        swatch.fillStyle = spine.color;
        swatch.fillRect(0, 0, 1, 1);
        const inkBytes = swatch.getImageData(0, 0, 1, 1).data;
        const ink = luminance(inkBytes);
        const box = [Math.round(spine.x * scale), Math.round(spine.y * scale), Math.max(1, Math.round(spine.width * scale)), Math.max(1, Math.round(spine.height * scale))];
        const text = withText.getImageData(...box).data;
        const back = withoutText.getImageData(...box).data;
        // A letter is where the text took a pixel at least half way from the colour behind it to its own (a letter's
        // edges are blended). Each pixel is asked by itself, so a label that fades out at one end fails there.
        const apart = (a, b, at) => Math.abs(a[0] - b[at]) + Math.abs(a[1] - b[at + 1]) + Math.abs(a[2] - b[at + 2]);
        let lowest = Infinity;
        for (let i = 0; i < back.length; i += 4) {
          if (apart(text.subarray(i, i + 3), back, i) < apart(inkBytes, back, i) / 2) continue;
          const behind = luminance(back.subarray(i, i + 3));
          lowest = Math.min(lowest, (Math.max(ink, behind) + 0.05) / (Math.min(ink, behind) + 0.05));
        }
        // No letter found: nothing was drawn that can be read.
        return { color: spine.color, lowest: lowest === Infinity ? 1 : lowest };
      });
    },
    [labels, written.toString("base64"), blank.toString("base64")],
  );
}

const own = givenUrl == null ? await startServer() : null;
const base = givenUrl ?? own.url;
const browser = await chromium.launch({ executablePath: findChromium(), headless: true });
let failures = 0;
try {
  for (const pageColours of PAGES) {
    for (const theme of THEMES) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      page.setDefaultTimeout(TIMEOUT_MS);
      let lowest = Infinity;
      let spines = 0;
      for (const seed of SEEDS) {
        await page.goto(`${base}/fold-spine-touch-spec.html?seed=${seed}&theme=${theme}&page=${pageColours}`);
        await page.waitForFunction(() => window.__foldSpec?.ready === true && document.querySelector("[data-hpt-leaf]") != null);
        await page.waitForTimeout(200);
        for (const spine of await readSpines(page, `${theme}-${pageColours}-${seed}`)) {
          spines += 1;
          lowest = Math.min(lowest, spine.lowest);
        }
      }
      const ok = spines >= MIN_LABELS && lowest >= MIN_CONTRAST;
      if (!ok) failures += 1;
      console.log(`${ok ? "ok  " : "FAIL"} ${theme} on a ${pageColours} page: ${spines} labels, lowest contrast ${lowest.toFixed(1)}:1`);
      await context.close();
    }
  }
} finally {
  await browser.close();
  await own?.server.close();
}
console.log(failures === 0 ? "fold spine contrast: green" : `fold spine contrast: red (${failures} of ${THEMES.length * PAGES.length} failed)`);
process.exit(failures === 0 ? 0 : 1);
