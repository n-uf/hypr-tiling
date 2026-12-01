#!/usr/bin/env node
// The callbacks handed to the page run in the browser:
/* global window, document, requestAnimationFrame, Element */
// Browser spec: what a stable pane keeps when the renderer moves its node (scroll offsets, iframes, focus), and when
// it hides it in place.
//
//   pnpm --filter hypr-tiling-web scroll:spec [-- --url http://localhost:5301]
//
// Needs the web app's vite dev server running (default http://localhost:5301:
// `pnpm --filter hypr-tiling-web exec vite --port 5301 --strictPort`) and the Chromium playwright-core finds in
// ~/Library/Caches/ms-playwright. It runs by hand, not in CI (CI has no browser): run it after touching the stable pane
// pool, the move of a pane's node, the live drag's lift and drop, or react/scroll-offsets.ts. It prints the browser
// and its version, and fails if a Chromium that should have `Element.moveBefore` (133+) doesn't.
//
// It loads the dev-only scene (scroll-move-spec.html) at 1440 × 900 and checks, in the browser, what jsdom can't:
// - a drag by real mouse events, read after the lift, while held over the target and after the drop (the pool moves
//   the node into the lifted layer, React deletes that layer at the drop): body 400, nested 300 down and 200 across;
// - a master-stack reorder (React moves the keyed slot that holds the pane): offsets kept; the iframe reload there is
//   reported (React's own move of a keyed sibling, not the renderer's: it reloads in every browser);
// - a swap: no iframe reload where the browser keeps a move;
// - a keep-mounted workspace round trip (the pane is parked in the hidden pool);
// - a `scroll-behavior: smooth` body is back at its offset in the first frame after the drop (no animation from 0);
// - a commit that changes the layout but moves no pane writes nothing, and a pane that scrolls itself in a layout
//   effect in that commit keeps its own offset;
// - focus in a dragged pane's input, from right after the press: still there after the lift, while held (settling into
//   slots and out, with the snap preview) and after the drop. Where the browser keeps the move it never left; where it
//   doesn't, the renderer put it back after each move. The dragged pane's iframe is not reloaded where the browser
//   keeps the move (reported otherwise);
// - a pane hidden in its place, by a maximize and by a group's tab switch: the same node, its typed text, one mount,
//   its iframe not reloaded, its offsets kept, focus moved to the pane shown in its place, every rect back on restore.
// A second pass runs the drag cases with `Element.moveBefore` deleted from the page, as in a browser without it
// (Safari): the drags must still end right and keep focus; iframe reloads are reported.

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
function check(name, ok, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "pass" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}
function note(text) {
  console.log(`note  ${text}`);
}

// ---------------------------------------------------------------------------------------------------------------
// In the page.

function installProbe() {
  // Counts the library's scroll writes (scrollTo with behavior "instant"; the scene's own writes assign scrollTop).
  window.__writes = 0;
  const scrollTo = Element.prototype.scrollTo;
  Element.prototype.scrollTo = function (...rest) {
    const options = rest[0];
    if (options != null && typeof options === "object" && options.behavior === "instant") window.__writes += 1;
    return scrollTo.apply(this, rest);
  };
}

const frames = (count = 2) =>
  new Promise((done) => {
    const step = (left) => (left <= 0 ? done() : requestAnimationFrame(() => step(left - 1)));
    step(count);
  });

async function scrollPane(page, tileId) {
  await page.evaluate(async (id) => {
    const pane = document.querySelector(`[data-pane="${id}"]`);
    const body = pane.querySelector('[data-scroller="body"]');
    const nested = pane.querySelector('[data-scroller="nested"]');
    body.scrollTo({ top: 400, behavior: "instant" });
    nested.scrollTo({ top: 300, left: 200, behavior: "instant" });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, tileId);
}

function readPane(page, tileId) {
  return page.evaluate((id) => {
    const pane = document.querySelector(`[data-pane="${id}"]`);
    if (pane == null) return null;
    const body = pane.querySelector('[data-scroller="body"]');
    const nested = pane.querySelector('[data-scroller="nested"]');
    return {
      body: Math.round(body.scrollTop),
      nestedTop: Math.round(nested.scrollTop),
      nestedLeft: Math.round(nested.scrollLeft),
      parked: pane.closest("[data-hpt-pane-pool]") != null,
    };
  }, tileId);
}

const KEPT = { body: 400, nestedTop: 300, nestedLeft: 200 };
const same = (read, want = KEPT) =>
  read != null && read.body === want.body && read.nestedTop === want.nestedTop && read.nestedLeft === want.nestedLeft;
const show = (read) => (read == null ? "gone" : `body ${read.body}, nested ${read.nestedTop}/${read.nestedLeft}`);

async function center(page, selector) {
  return page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, selector);
}

// The second pass: the page as a browser without the keeping move sees it (Safari).
let withoutKeepingMove = false;
const pass = () => (withoutKeepingMove ? "[no moveBefore] " : "");

async function freshPage(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(installProbe);
  if (withoutKeepingMove) {
    await page.addInitScript(() => {
      delete Element.prototype.moveBefore;
    });
  }
  await page.goto(`${baseUrl}/scroll-move-spec.html`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__scrollLab?.ready === true && document.querySelector('[data-pane="a"]') != null);
  await page.evaluate(frames, 3);
  return page;
}

// ---------------------------------------------------------------------------------------------------------------

async function dragCase(browser) {
  const page = await freshPage(browser);
  await scrollPane(page, "a");
  const keeping = await page.evaluate(() => typeof Element.prototype.moveBefore === "function");
  const loadsBefore = await page.evaluate(() => window.__frameLoads?.a ?? 0);
  const from = await center(page, '[data-handle="a"]');
  const to = await center(page, '[data-pane="c"]');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 30, { steps: 3 });
  await page.evaluate(frames, 2);
  const lifted = await page.evaluate(() => document.querySelector("[data-hpt-lifted]") != null);
  const afterLift = await readPane(page, "a");
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.evaluate(frames, 2);
  const overTarget = await readPane(page, "a");
  await page.mouse.up();
  await page.evaluate(frames, 1);
  const afterDrop = await readPane(page, "a");
  await page.waitForTimeout(900);
  const settled = await readPane(page, "a");
  check(`${pass()}drag: the pane was lifted`, lifted);
  check(`${pass()}drag: offsets kept after the lift`, same(afterLift), show(afterLift));
  check(`${pass()}drag: offsets kept while held over the target`, same(overTarget), show(overTarget));
  check(`${pass()}drag: offsets kept right after the drop`, same(afterDrop), show(afterDrop));
  check(`${pass()}drag: offsets kept once settled`, same(settled), show(settled));
  const loadsAfter = await page.evaluate(() => window.__frameLoads?.a ?? 0);
  if (keeping) {
    check("drag: the pane's iframe was not reloaded (the keeping move)", loadsAfter === loadsBefore, `${loadsBefore} -> ${loadsAfter}`);
  } else {
    note(`${pass()}drag: the pane's iframe loaded ${loadsAfter - loadsBefore} more times (no keeping move)`);
  }
  await page.close();
}

// Keyboard focus in a dragged pane's input, from right after the press (the press on the title bar takes the
// browser's own focus first, before any move) through the lift, every slot the snap preview settles the pane into and
// out of, and the drop. Measured on a pane that is not scrolled: with an input focused, Chromium scrolls the input's
// caret back into view as soon as the pointer moves with the button down, which is the browser's, not a move's. The
// dragged pane goes from b, across a, to c's place: with "snap" it settles into the slots on the way.
async function focusDragCase(browser, preview) {
  const page = await freshPage(browser);
  const keeping = await page.evaluate(() => typeof Element.prototype.moveBefore === "function");
  await page.evaluate((p) => window.__scrollLab.setDragPreview(p), preview);
  await page.evaluate(frames, 2);
  const loadsBefore = await page.evaluate(() => window.__frameLoads?.b ?? 0);
  const from = await center(page, '[data-handle="b"]');
  const over = await center(page, '[data-pane="a"]');
  const to = await center(page, '[data-pane="c"]');
  const where = () =>
    page.evaluate(() => {
      const active = document.activeElement;
      if (active == null || active === document.body) return "body";
      if (active.hasAttribute("data-input")) return `input ${active.getAttribute("data-input")}`;
      return active.tagName.toLowerCase();
    });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.evaluate(() => document.querySelector('[data-input="b"]').focus({ preventScroll: true }));
  const seen = [];
  await page.mouse.move(from.x + 30, from.y + 30, { steps: 3 });
  await page.evaluate(frames, 2);
  const lifted = await page.evaluate(() => document.querySelector("[data-hpt-lifted]") != null);
  seen.push(`lift: ${await where()}`);
  for (const [x, y] of [
    [over.x, over.y],
    [(over.x + to.x) / 2, (over.y + to.y) / 2],
    [to.x, to.y],
  ]) {
    await page.mouse.move(x, y, { steps: 8 });
    await page.evaluate(frames, 2);
    seen.push(`held: ${await where()}`);
  }
  await page.mouse.up();
  await page.waitForTimeout(900);
  seen.push(`drop: ${await where()}`);
  const loadsAfter = await page.evaluate(() => window.__frameLoads?.b ?? 0);
  check(`${pass()}${preview} drag: the pane was lifted`, lifted);
  check(
    `${pass()}${preview} drag: focus in the pane's input after the lift, while held and after the drop`,
    seen.every((entry) => entry.endsWith("input b")),
    seen.join("; "),
  );
  if (keeping) {
    check(`${preview} drag: the pane's iframe was not reloaded (the keeping move)`, loadsAfter === loadsBefore, `${loadsBefore} -> ${loadsAfter}`);
  } else {
    note(`${pass()}${preview} drag: the pane's iframe loaded ${loadsAfter - loadsBefore} more times (no keeping move)`);
  }
  await page.close();
}

// A swap trades tiles between leaves: each slot changes tile, and the renderer moves both panes.
async function swapCase(browser) {
  const page = await freshPage(browser);
  const keeping = await page.evaluate(() => typeof Element.prototype.moveBefore === "function");
  await scrollPane(page, "b");
  const before = await page.evaluate(() => ({ b: window.__frameLoads?.b ?? 0, c: window.__frameLoads?.c ?? 0 }));
  await page.evaluate(() =>
    window.__scrollLab.setLayout({
      kind: "split",
      id: "main-root",
      axis: "horizontal",
      ratio: 0.5,
      first: { kind: "leaf", id: "leaf-a", tileId: "a" },
      second: {
        kind: "split",
        id: "main-right",
        axis: "vertical",
        ratio: 0.5,
        first: { kind: "leaf", id: "leaf-b", tileId: "c" },
        second: { kind: "leaf", id: "leaf-c", tileId: "b" },
      },
    }),
  );
  await page.evaluate(frames, 3);
  const after = await page.evaluate(() => ({ b: window.__frameLoads?.b ?? 0, c: window.__frameLoads?.c ?? 0 }));
  const offsets = await readPane(page, "b");
  check(`${pass()}swap: offsets kept`, same(offsets), show(offsets));
  const reloads = after.b - before.b + (after.c - before.c);
  if (keeping) {
    check("swap: neither pane's iframe reloaded (the keeping move)", reloads === 0, `${reloads} reloads`);
  } else {
    note(`${pass()}swap: ${reloads} iframe reloads (no keeping move)`);
  }
  await page.close();
}

async function smoothCase(browser) {
  const page = await freshPage(browser);
  // Pane c's body is scroll-behavior: smooth.
  await page.evaluate(async () => {
    document.querySelector('[data-pane="c"] [data-scroller="body"]').scrollTo({ top: 400, behavior: "instant" });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  const from = await center(page, '[data-handle="c"]');
  const to = await center(page, '[data-pane="a"]');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.evaluate(frames, 2);
  await page.mouse.up();
  const firstFrame = await page.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(done));
    return Math.round(document.querySelector('[data-pane="c"] [data-scroller="body"]').scrollTop);
  });
  check("smooth scroller: back at its offset in the first frame after the drop", firstFrame === 400, `${firstFrame}`);
  await page.close();
}

async function masterCase(browser) {
  const page = await freshPage(browser);
  const master = (order) => ({
    kind: "split",
    id: "m",
    axis: "horizontal",
    ratio: 0.6,
    layoutMode: "master",
    first: { kind: "leaf", id: `L${order[0]}`, tileId: order[0] },
    second: {
      kind: "split",
      id: "stack",
      axis: "vertical",
      ratio: 0.5,
      first: { kind: "leaf", id: `L${order[1]}`, tileId: order[1] },
      second: { kind: "leaf", id: `L${order[2]}`, tileId: order[2] },
    },
  });
  await page.evaluate((layout) => window.__scrollLab.setLayout(layout), master(["a", "b", "c"]));
  await page.evaluate(frames, 3);
  await scrollPane(page, "a");
  const loads = () => page.evaluate(() => ["a", "b", "c"].reduce((sum, id) => sum + (window.__frameLoads?.[id] ?? 0), 0));
  const loadsBefore = await loads();
  await page.evaluate((layout) => window.__scrollLab.setLayout(layout), master(["b", "c", "a"]));
  await page.evaluate(frames, 1);
  const once = await readPane(page, "a");
  await page.evaluate((layout) => window.__scrollLab.setLayout(layout), master(["c", "a", "b"]));
  await page.evaluate(frames, 1);
  const twice = await readPane(page, "a");
  await page.waitForTimeout(300);
  const loadsAfter = await loads();
  check(`${pass()}master-stack reorder: offsets kept`, same(once), show(once));
  check(`${pass()}master-stack reorder again: offsets kept`, same(twice), show(twice));
  // React moves the keyed slot that holds a pane itself (an insertBefore of its own); the renderer's keeping move
  // doesn't reach it, so an iframe there reloads in every browser. Reported, not judged.
  note(`${pass()}master-stack reorder: ${loadsAfter - loadsBefore} iframe reloads over two reorders (React's own move of keyed slots)`);
  await page.close();
}

async function roundTripCase(browser) {
  const page = await freshPage(browser);
  await scrollPane(page, "c");
  await page.evaluate(() => window.__scrollLab.activate("ops"));
  await page.evaluate(frames, 2);
  const parked = await readPane(page, "c");
  await page.evaluate(() => window.__scrollLab.activate("main"));
  await page.evaluate(frames, 1);
  const back = await readPane(page, "c");
  check("keep-mounted round trip: the pane was parked", parked?.parked === true);
  check("keep-mounted round trip: offsets kept when shown again", same(back) && back.parked === false, show(back));
  await page.close();
}

async function noMoveCase(browser) {
  const page = await freshPage(browser);
  await scrollPane(page, "a");
  await page.evaluate(async () => {
    document.querySelector('[data-pane="b"] [data-scroller="body"]').scrollTo({ top: 120, behavior: "instant" });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    window.__writes = 0;
  });
  // A divider move: a new ratio, no pane moves; in the same commit pane b scrolls itself to its end.
  const result = await page.evaluate(async () => {
    const layout = window.__scrollLab.set().workspaces[0].layout;
    window.__scrollLab.follow({ ...layout, ratio: 0.42 });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const body = document.querySelector('[data-pane="b"] [data-scroller="body"]');
    return {
      writes: window.__writes,
      bAtEnd: Math.abs(body.scrollTop - (body.scrollHeight - body.clientHeight)) < 1,
      bTop: Math.round(body.scrollTop),
    };
  });
  const a = await readPane(page, "a");
  check("a commit that moves no pane writes no offset", result.writes === 0, `${result.writes} writes`);
  check("a pane that scrolls itself in that commit keeps its own offset", result.bAtEnd, `b at ${result.bTop}`);
  check("the other panes keep theirs", same(a), show(a));
  await page.close();
}

// A pane hidden in its place (another pane maximized, or another tab of its group shown) keeps its node, state,
// offsets and iframe: no move, so no reload. Marks the pane's node, scrolls it, types into it, focuses the input.
async function prepareHidden(page, tileId) {
  await scrollPane(page, tileId);
  await page.evaluate((id) => {
    const pane = document.querySelector(`[data-pane="${id}"]`);
    pane.__specMark = "same node";
    const input = pane.querySelector("[data-input]");
    input.value = `kept in ${id}`;
    input.focus({ preventScroll: true });
  }, tileId);
}

function readHidden(page, tileId) {
  return page.evaluate((id) => {
    const pane = document.querySelector(`[data-pane="${id}"]`);
    if (pane == null) return null;
    const active = document.activeElement;
    return {
      mark: pane.__specMark ?? null,
      displayed: pane.getClientRects().length > 0,
      input: pane.querySelector("[data-input]").value,
      mounts: window.__paneMounts?.[id] ?? 0,
      loads: window.__frameLoads?.[id] ?? 0,
      focusIn:
        active == null || active === document.body
          ? "body"
          : (active.closest("[data-pane]")?.getAttribute("data-pane") ?? active.tagName.toLowerCase()),
    };
  }, tileId);
}

const paneRects = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("[data-pane]")]
        .filter((pane) => pane.getClientRects().length > 0)
        .map((pane) => {
          const r = pane.getBoundingClientRect();
          return [pane.getAttribute("data-pane"), [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2).join(",")];
        }),
    ),
  );

async function maximizeCase(browser) {
  const page = await freshPage(browser);
  const restBefore = await paneRects(page);
  await prepareHidden(page, "b");
  const before = await readHidden(page, "b");
  await page.evaluate(() => window.__scrollLab.maximize("leaf-a"));
  await page.evaluate(frames, 3);
  const hidden = await readHidden(page, "b");
  await page.evaluate(() => window.__scrollLab.maximize(null));
  await page.evaluate(frames, 3);
  const shown = await readHidden(page, "b");
  const offsets = await readPane(page, "b");
  // At rest: the panes shown again settle in (the leaf motion), as on any restore.
  await page.waitForTimeout(1000);
  const restAfter = await paneRects(page);
  check("maximize: the other pane stays mounted, not displayed", hidden?.mark === "same node" && hidden.displayed === false);
  check("maximize: focus left the hidden pane for the maximized one", hidden?.focusIn === "a", `in ${hidden?.focusIn}`);
  check("maximize: its iframe did not reload while hidden", hidden?.loads === before.loads, `${before.loads} -> ${hidden?.loads}`);
  check(
    "restore: the same node, its typed text, one mount, no iframe reload",
    shown?.mark === "same node" && shown.input === "kept in b" && shown.mounts === 1 && shown.loads === before.loads,
    JSON.stringify(shown),
  );
  check("restore: offsets kept", same(offsets), show(offsets));
  check(
    "restore: every pane back at its rect",
    JSON.stringify(restAfter) === JSON.stringify(restBefore),
    `before ${JSON.stringify(restBefore)}, after ${JSON.stringify(restAfter)}`,
  );
  await page.close();
}

async function tabCase(browser) {
  const page = await freshPage(browser);
  const grouped = (active) => ({
    kind: "split",
    id: "main-root",
    axis: "horizontal",
    ratio: 0.5,
    first: { kind: "leaf", id: "leaf-a", tileId: "a" },
    second: {
      kind: "group",
      id: "g",
      members: [
        { kind: "leaf", id: "leaf-b", tileId: "b" },
        { kind: "leaf", id: "leaf-c", tileId: "c" },
      ],
      activeMemberId: active,
    },
  });
  await page.evaluate((layout) => window.__scrollLab.setLayout(layout), grouped("leaf-b"));
  await page.evaluate(frames, 3);
  await prepareHidden(page, "b");
  const before = await readHidden(page, "b");
  await page.evaluate((layout) => window.__scrollLab.setLayout(layout), grouped("leaf-c"));
  await page.evaluate(frames, 3);
  const hidden = await readHidden(page, "b");
  await page.evaluate((layout) => window.__scrollLab.setLayout(layout), grouped("leaf-b"));
  await page.evaluate(frames, 3);
  const shown = await readHidden(page, "b");
  const offsets = await readPane(page, "b");
  check("tab switch: the inactive tab stays mounted, not displayed", hidden?.mark === "same node" && hidden.displayed === false);
  check("tab switch: focus went to the tab shown in its place", hidden?.focusIn === "c", `in ${hidden?.focusIn}`);
  check(
    "tab back: the same node, its typed text, one mount, no iframe reload",
    shown?.mark === "same node" && shown.input === "kept in b" && shown.mounts === 1 && shown.loads === before.loads,
    JSON.stringify(shown),
  );
  check("tab back: offsets kept", same(offsets), show(offsets));
  await page.close();
}

const executablePath = findChromium();
if (executablePath == null) {
  console.error("no Chromium found in ~/Library/Caches/ms-playwright (set MOTION_SPEC_CHROMIUM)");
  process.exit(2);
}
const browser = await chromium.launch({ executablePath });
try {
  const version = browser.version();
  note(`Chromium ${version}, ${baseUrl}`);
  // A Chromium that should have the keeping move and doesn't would turn its checks into notes: fail instead.
  const probe = await freshPage(browser);
  const hasKeepingMove = await probe.evaluate(() => typeof Element.prototype.moveBefore === "function");
  await probe.close();
  const major = Number(version.split(".")[0]);
  // A version that doesn't parse can't excuse a missing keeping move.
  check(
    `this Chromium has Element.moveBefore (shipped in 133)`,
    hasKeepingMove || (Number.isFinite(major) && major < 133),
    `Chromium ${version}: moveBefore ${hasKeepingMove ? "present" : "missing"}`,
  );
  await dragCase(browser);
  await focusDragCase(browser, "indicator");
  await focusDragCase(browser, "snap");
  await swapCase(browser);
  await smoothCase(browser);
  await masterCase(browser);
  await roundTripCase(browser);
  await noMoveCase(browser);
  await maximizeCase(browser);
  await tabCase(browser);
  // The fallback: the same drags in a page without the keeping move.
  withoutKeepingMove = true;
  note("second pass: Element.moveBefore deleted from the page (a browser without it, such as Safari)");
  await dragCase(browser);
  await focusDragCase(browser, "indicator");
  await focusDragCase(browser, "snap");
  await swapCase(browser);
  await masterCase(browser);
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nall passed" : `\n${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
