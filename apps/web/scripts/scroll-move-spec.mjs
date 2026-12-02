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
// - master-stack edits (reorder, rotate, swap, insert, remove) and a snap drag across master slots: React moves no
//   slot that holds a pane, so no iframe reloads where the browser keeps a move, and without it no more than React's
//   own reorder reloaded before (none on an insert or a removal); offsets and focus kept;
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
//   its iframe not reloaded, its offsets kept, focus moved to the pane shown in its place, every rect back on restore;
//   the maximized pane itself is never moved either: the same node, its iframe not reloaded;
// - the maximized pane over the whole viewport (under its group's strip where the strip is kept), whatever its pins or
//   content sizing, each box printed as a `look` line to compare two builds.
// A second pass runs the drag cases and the maximize with `Element.moveBefore` deleted from the page, as in a browser
// without it (Safari): the drags must still end right and keep focus, iframe reloads are reported; a maximize reloads
// nothing there either.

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

// A master-stack layout of the given tiles: the first is the master, the rest stack top to bottom.
const masterLayout = (order) => {
  const slot = (id) => ({ kind: "leaf", id: `L${id}`, tileId: id });
  const stack = (rest, depth) =>
    rest.length === 1
      ? slot(rest[0])
      : { kind: "split", id: `stack-${depth}`, axis: "vertical", ratio: 0.5, first: slot(rest[0]), second: stack(rest.slice(1), depth + 1) };
  return order.length === 1
    ? slot(order[0])
    : { kind: "split", id: "m", axis: "horizontal", ratio: 0.6, layoutMode: "master", first: slot(order[0]), second: stack(order.slice(1), 0) };
};

const loadsOf = (page, ids) => page.evaluate((list) => Object.fromEntries(list.map((id) => [id, window.__frameLoads?.[id] ?? 0])), ids);
const focusedInput = (page) =>
  page.evaluate(() => {
    const active = document.activeElement;
    return active?.hasAttribute?.("data-input") ? active.getAttribute("data-input") : active === document.body ? "body" : active?.tagName.toLowerCase();
  });

// Master-stack edits. React never moves a slot that holds a pane: a pane whose slot changes order goes to a new slot
// element through the renderer's move function, and only the fewest panes do (those outside the heaviest run of slots
// still in their old order, a slot weighing the panes it holds). So, for the panes that stay in the layout: no iframe
// reload where the browser keeps a move; without it (Safari), at most as many reloads as React's own reorder caused
// before, and fewer for a rotate to the right (an insert or a removal: none). Offsets and focus in a moved pane's input
// are judged in both passes.
async function masterCase(browser) {
  // [from, to, the most panes that may reload without the keeping move, label]
  const edits = [
    [["a", "b", "c"], ["b", "c", "a"], 1, "rotate left"],
    [["a", "b", "c"], ["c", "a", "b"], 1, "rotate right (React's own reorder moved 2)"],
    [["a", "b", "c"], ["c", "b", "a"], 2, "swap master and last in stack"],
    [["a", "b", "c"], ["b", "a", "c"], 1, "swap master and first in stack"],
    [["a", "c"], ["a", "b", "c"], 0, "insert into the stack"],
    [["a", "b", "c"], ["a", "c"], 0, "remove from the stack"],
    [["b", "c"], ["a", "b", "c"], 0, "insert a new master"],
  ];
  for (const [from, to, mostReloads, label] of edits) {
    const page = await freshPage(browser);
    const keeping = await page.evaluate(() => typeof Element.prototype.moveBefore === "function");
    await page.evaluate((layout) => window.__scrollLab.setLayout(layout), masterLayout(from));
    await page.evaluate(frames, 3);
    await page.waitForTimeout(400);
    const stays = to.filter((id) => from.includes(id));
    // The pane that the edit moves furthest: scrolled, with focus in its input.
    const watched = stays.find((id) => from.indexOf(id) !== to.indexOf(id)) ?? stays[0];
    await scrollPane(page, watched);
    await page.evaluate((id) => document.querySelector(`[data-input="${id}"]`).focus({ preventScroll: true }), watched);
    const before = await loadsOf(page, stays);
    await page.evaluate((layout) => window.__scrollLab.setLayout(layout), masterLayout(to));
    await page.evaluate(frames, 2);
    const offsets = await readPane(page, watched);
    const focus = await focusedInput(page);
    await page.waitForTimeout(400);
    const after = await loadsOf(page, stays);
    const reloads = stays.reduce((sum, id) => sum + (after[id] - before[id]), 0);
    const name = `${pass()}master ${label} (${from.join("")} -> ${to.join("")})`;
    check(`${name}: offsets kept`, same(offsets), show(offsets));
    check(`${name}: focus stays in the input of ${watched}`, focus === watched, `${focus}`);
    if (keeping) {
      check(`${name}: no iframe reloaded (the keeping move)`, reloads === 0, `${reloads} reloads`);
    } else {
      check(`${name}: at most ${mostReloads} iframe reload(s), never more than React's own reorder`, reloads <= mostReloads, `${reloads} reloads`);
    }
    await page.close();
  }
}

// A snap drag across a master-stack: the drawn tree is the layout the release would commit, so the slots reorder at
// every place the pane settles into. No pane of the layout reloads its iframe where the browser keeps a move, and the
// dragged pane's input keeps focus from the press to the drop.
async function masterDragCase(browser) {
  const page = await freshPage(browser);
  const keeping = await page.evaluate(() => typeof Element.prototype.moveBefore === "function");
  await page.evaluate((layout) => window.__scrollLab.setLayout(layout), masterLayout(["a", "b", "c"]));
  await page.evaluate((p) => window.__scrollLab.setDragPreview(p), "snap");
  await page.evaluate(frames, 3);
  await page.waitForTimeout(400);
  const before = await loadsOf(page, ["a", "b", "c"]);
  const from = await center(page, '[data-handle="c"]');
  const over = await center(page, '[data-pane="b"]');
  const to = await center(page, '[data-pane="a"]');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.evaluate(() => document.querySelector('[data-input="c"]').focus({ preventScroll: true }));
  await page.mouse.move(from.x + 30, from.y + 30, { steps: 3 });
  await page.evaluate(frames, 2);
  const seen = [`lift: ${await focusedInput(page)}`];
  for (const [x, y] of [
    [over.x, over.y],
    [to.x, to.y],
    [over.x, over.y],
    [to.x, to.y],
  ]) {
    await page.mouse.move(x, y, { steps: 8 });
    await page.evaluate(frames, 2);
    seen.push(`held: ${await focusedInput(page)}`);
  }
  await page.mouse.up();
  await page.waitForTimeout(900);
  seen.push(`drop: ${await focusedInput(page)}`);
  const after = await loadsOf(page, ["a", "b", "c"]);
  const reloads = Object.fromEntries(["a", "b", "c"].map((id) => [id, after[id] - before[id]]));
  check(`${pass()}master snap drag: focus in the dragged pane's input throughout`, seen.every((entry) => entry.endsWith(": c")), seen.join("; "));
  if (keeping) {
    check("master snap drag: no pane's iframe reloaded (the keeping move)", Object.values(reloads).every((n) => n === 0), JSON.stringify(reloads));
  } else {
    // Without the keeping move the panes the drag passes over reload no more than when React moved the slots itself
    // (b fewer; a 3, b 5 then): the drag's held slot holds no pane, so it is the one that gets a new element (a slot that
    // weighed like any other gave b 6).
    const most = { a: 3, b: 4 };
    check(
      `${pass()}master snap drag: the other panes reload no more than measured (a at most 3, b at most 4; React's own moves gave 3 and 5)`,
      reloads.a <= most.a && reloads.b <= most.b,
      JSON.stringify(reloads),
    );
  }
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
  await page.evaluate(() => {
    document.querySelector('[data-pane="a"]').__specMark = "same node";
  });
  const maximizedBefore = await readHidden(page, "a");
  await prepareHidden(page, "b");
  const before = await readHidden(page, "b");
  await page.evaluate(() => window.__scrollLab.maximize("leaf-a"));
  await page.evaluate(frames, 3);
  const hidden = await readHidden(page, "b");
  const maximized = await readHidden(page, "a");
  await page.evaluate(() => window.__scrollLab.maximize(null));
  await page.evaluate(frames, 3);
  const shown = await readHidden(page, "b");
  const restored = await readHidden(page, "a");
  const offsets = await readPane(page, "b");
  // At rest: the panes shown again settle in (the leaf motion), as on any restore.
  await page.waitForTimeout(1000);
  const restAfter = await paneRects(page);
  check(`${pass()}maximize: the other pane stays mounted, not displayed`, hidden?.mark === "same node" && hidden.displayed === false);
  check(`${pass()}maximize: focus left the hidden pane for the maximized one`, hidden?.focusIn === "a", `in ${hidden?.focusIn}`);
  check(`${pass()}maximize: its iframe did not reload while hidden`, hidden?.loads === before.loads, `${before.loads} -> ${hidden?.loads}`);
  // The maximized pane is drawn from its own place: never moved, so its iframe keeps its page with or without the
  // keeping move.
  check(
    `${pass()}maximize and restore: the maximized pane is the same node, its iframe not reloaded`,
    maximized?.mark === "same node" &&
      maximized.displayed &&
      restored?.mark === "same node" &&
      maximized.loads === maximizedBefore.loads &&
      restored.loads === maximizedBefore.loads,
    `loads ${maximizedBefore.loads} -> ${maximized?.loads} -> ${restored?.loads}`,
  );
  check(
    `${pass()}restore: the same node, its typed text, one mount, no iframe reload`,
    shown?.mark === "same node" && shown.input === "kept in b" && shown.mounts === 1 && shown.loads === before.loads,
    JSON.stringify(shown),
  );
  check(`${pass()}restore: offsets kept`, same(offsets), show(offsets));
  check(
    `${pass()}restore: every pane back at its rect`,
    JSON.stringify(restAfter) === JSON.stringify(restBefore),
    `before ${JSON.stringify(restBefore)}, after ${JSON.stringify(restAfter)}`,
  );
  await page.close();
}

// The maximized pane is drawn as before: over the whole viewport (under its group's strip where the strip is kept),
// whatever its pins or content sizing ("content-sized": static with no pixel size). Every box is printed as a
// `look` line, so two builds can be compared line by line.
const lookLeaf = (tileId, sizing) => ({ kind: "leaf", id: `leaf-${tileId}`, tileId, ...(sizing ? { sizing } : {}) });
const lookSplit = (id, axis, ratio, first, second, extra = {}) => ({ kind: "split", id, axis, ratio, first, second, ...extra });
const LOOK_LAYOUTS = [
  [
    "pinned along",
    lookSplit(
      "main-root",
      "horizontal",
      0.5,
      lookLeaf("a", { width: "static", widthPx: 320 }),
      lookSplit("right", "vertical", 0.5, lookLeaf("b", { height: "static", heightPx: 220 }), lookLeaf("c")),
    ),
  ],
  [
    "pinned across",
    lookSplit(
      "main-root",
      "vertical",
      0.6,
      lookSplit("top", "horizontal", 0.5, lookLeaf("a", { height: "static", heightPx: 240 }), lookLeaf("b")),
      lookLeaf("c", { width: "static", widthPx: 420 }),
    ),
  ],
  [
    "pinned both",
    lookSplit("main-root", "horizontal", 0.4, lookLeaf("a", { width: "static", height: "static", widthPx: 360, heightPx: 300 }), lookSplit("right", "vertical", 0.5, lookLeaf("b"), lookLeaf("c"))),
  ],
  [
    "content-sized",
    lookSplit(
      "main-root",
      "horizontal",
      0.5,
      lookLeaf("a", { width: "static" }),
      lookSplit("right", "vertical", 0.5, lookLeaf("b", { height: "static" }), lookLeaf("c", { width: "static" })),
    ),
  ],
  [
    "group, strip kept",
    lookSplit("main-root", "horizontal", 0.5, lookLeaf("a", { width: "static", widthPx: 300 }), {
      kind: "group",
      id: "g",
      members: [lookLeaf("b"), lookLeaf("c")],
      activeMemberId: "leaf-b",
      sizing: { width: "static", widthPx: 500 },
    }),
  ],
  [
    "master-stack",
    lookSplit("main-root", "horizontal", 0.6, lookLeaf("a", { width: "static", widthPx: 300 }), lookSplit("stack", "vertical", 0.5, lookLeaf("b"), lookLeaf("c")), {
      layoutMode: "master",
    }),
  ],
  [
    "collapsed pane",
    lookSplit(
      "main-root",
      "vertical",
      0.5,
      { ...lookLeaf("a"), collapsed: true, collapsedDimension: "height" },
      lookSplit("bottom", "horizontal", 0.5, lookLeaf("b"), lookLeaf("c")),
    ),
  ],
  [
    "master-stack inside a split",
    lookSplit("main-root", "horizontal", 0.3, lookLeaf("a"), lookSplit("inner", "horizontal", 0.5, lookLeaf("b"), lookLeaf("c"), { layoutMode: "master" })),
  ],
  [
    "group inside a master-stack",
    lookSplit(
      "main-root",
      "horizontal",
      0.5,
      lookLeaf("a"),
      { kind: "group", id: "g", members: [lookLeaf("b"), lookLeaf("c")], activeMemberId: "leaf-b" },
      { layoutMode: "master" },
    ),
  ],
  [
    "group, strip not kept",
    lookSplit("main-root", "horizontal", 0.5, lookLeaf("a"), { kind: "group", id: "g", members: [lookLeaf("b"), lookLeaf("c")], activeMemberId: "leaf-b" }),
    { keepGroupTabStrip: false },
  ],
];

async function maximizeLookCase(browser) {
  const page = await freshPage(browser);
  for (const [name, layout, options = {}] of LOOK_LAYOUTS) {
    const keep = options.keepGroupTabStrip ?? true;
    // A page from before the strip switch: only the default is measured there.
    const canSwitch = await page.evaluate(() => typeof window.__scrollLab.setKeepGroupTabStrip === "function");
    if (!keep && !canSwitch) {
      note(`look ${name}: skipped (this page has no strip switch)`);
      continue;
    }
    if (canSwitch) await page.evaluate((value) => window.__scrollLab.setKeepGroupTabStrip(value), keep);
    await page.evaluate((next) => window.__scrollLab.setLayout(next), layout);
    await page.waitForTimeout(900);
    for (const tileId of ["a", "b", "c"]) {
      await page.evaluate((id) => window.__scrollLab.maximize(id), `leaf-${tileId}`);
      // The glide into the maximized box settles.
      await page.waitForTimeout(900);
      const look = await page.evaluate((id) => {
        const rect = (element) => {
          const r = element.getBoundingClientRect();
          return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2);
        };
        const pane = document.querySelector(`[data-pane="${id}"]`);
        const viewport = pane.closest("[data-hpt-viewport]");
        const strip = [...(pane.closest("[data-group-id]")?.querySelectorAll("[data-hpt-group-tab-placement]") ?? [])].find(
          (element) => element.getClientRects().length > 0,
        );
        return {
          pane: rect(pane),
          viewport: rect(viewport),
          inGroup: pane.closest("[data-group-id]") != null,
          strip: strip == null ? null : rect(strip),
          shown: [...viewport.querySelectorAll("[data-pane]")]
            .filter((element) => element.getClientRects().length > 0)
            .map((element) => element.getAttribute("data-pane")),
        };
      }, tileId);
      note(`look ${name} ${tileId} ${JSON.stringify(look)}`);
      const [vl, vt, vw, vh] = look.viewport;
      const [pl, pt, pw, ph] = look.pane;
      const top = look.strip == null ? vt : look.strip[1] + look.strip[3];
      check(
        `maximize ${tileId} (${name}): it alone is shown, over the whole viewport${look.strip == null ? "" : " under its strip"}`,
        look.shown.length === 1 &&
          look.shown[0] === tileId &&
          // The strip shows where the pane is a group member and the strip is kept, nowhere else.
          (look.strip != null) === (look.inGroup && keep) &&
          Math.abs(pl - vl) <= 1 &&
          Math.abs(pl + pw - (vl + vw)) <= 1 &&
          Math.abs(pt + ph - (vt + vh)) <= 1 &&
          Math.abs(pt - top) <= 1,
        JSON.stringify(look),
      );
      await page.evaluate(() => window.__scrollLab.maximize(null));
      await page.waitForTimeout(900);
    }
  }
  if (await page.evaluate(() => typeof window.__scrollLab.setKeepGroupTabStrip === "function")) {
    await page.evaluate(() => window.__scrollLab.setKeepGroupTabStrip(true));
  }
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
  await masterDragCase(browser);
  await roundTripCase(browser);
  await noMoveCase(browser);
  await maximizeCase(browser);
  await maximizeLookCase(browser);
  await tabCase(browser);
  // The fallback: the same drags in a page without the keeping move.
  withoutKeepingMove = true;
  note("second pass: Element.moveBefore deleted from the page (a browser without it, such as Safari)");
  await dragCase(browser);
  await focusDragCase(browser, "indicator");
  await focusDragCase(browser, "snap");
  await swapCase(browser);
  await masterCase(browser);
  await masterDragCase(browser);
  await maximizeCase(browser);
} finally {
  await browser.close();
}
console.log(failures === 0 ? "\nall passed" : `\n${failures} failed`);
process.exit(failures === 0 ? 0 : 1);
