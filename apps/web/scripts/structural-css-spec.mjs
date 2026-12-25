#!/usr/bin/env node
// The callbacks handed to the page run in the browser:
/* global window, document, getComputedStyle */
// Browser spec: verifies that `@n-uf/hypr-tiling` lays out with exact pixel geometry both
// WITHOUT Tailwind CSS loaded (only the SDK's own `<style data-hpt-style-id="hypr-tiling…">`
// stylesheets + inline styles) and WITH Tailwind CSS loaded, achieving `<= 1px` parity on
// `clean-flat` (`p-0` root) while allowing consumer Tailwind utilities (`h-[320px]`) to override
// `@layer base` cleanly. Then with other hosts' style sheets on the page first (`?hostCss=`): one with
// layers of its own and no `base`, and Tailwind 4's and Tailwind 3's, read or from another origin.
// Each host's classes win over the library's rules, and the library's rules win over its reset.
//
//   pnpm --filter hypr-tiling-web structure:spec [-- --url http://localhost:5301]
//
// Without --url it starts the web app's vite dev server itself, on a free port, and stops it at the end.

import { existsSync, readdirSync, readFileSync } from "node:fs";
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
let checksRun = 0;
const failedBranches = new Set();

function check(branch, name, ok, detail = "") {
  checksRun += 1;
  if (!ok) {
    failures += 1;
    failedBranches.add(branch);
    console.log(`FAIL  ${branch}: ${name}${detail ? `  (${detail})` : ""}`);
  }
}

function maxRectDelta(a, b) {
  return Math.max(
    Math.abs(a.x - b.x),
    Math.abs(a.y - b.y),
    Math.abs(a.width - b.width),
    Math.abs(a.height - b.height),
  );
}

/** In page: collect stylesheets, leaf/divider/group/strip rects relative to the viewport. */
function measureNestedScene() {
  const stage = document.querySelector("[data-spec-stage]");
  const viewport = document.querySelector("[data-hpt-viewport]");
  const vp = viewport.getBoundingClientRect();
  const rel = (element) => {
    const r = element.getBoundingClientRect();
    return { x: r.left - vp.left, y: r.top - vp.top, width: r.width, height: r.height };
  };

  const stylesheets = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((el) => ({
    tag: el.tagName.toLowerCase(),
    styleId: el.getAttribute("data-hpt-style-id"),
    viteId: el.getAttribute("data-vite-dev-id"),
    host: el.hasAttribute("data-spec-host"),
  }));

  const leaves = {};
  for (const el of document.querySelectorAll("[data-hpt-leaf]")) {
    const tileId = el.getAttribute("data-hpt-leaf");
    leaves[`leaf-${tileId}`] = rel(el);
  }

  const dividers = [...document.querySelectorAll("[data-hpt-divider]")].map((el) => {
    const cs = getComputedStyle(el);
    return {
      axis: el.getAttribute("data-hpt-divider"),
      rect: rel(el),
      boxSizing: cs.boxSizing,
      backgroundClip: cs.backgroundClip,
      flexShrink: cs.flexShrink,
    };
  });

  const groupEl = document.querySelector(".hpt-group");
  const stripEl = document.querySelector(".hpt-group-tab-strip");
  const railEl = document.querySelector(".hpt-tab-strip-rail");
  const trailingEl = document.querySelector(".hpt-tab-strip-trailing");
  const activeBoxEl = document.querySelector(".hpt-group-active");
  const ejectEl = document.querySelector(".hpt-group-tab-eject");
  const ungroupEl = document.querySelector(".hpt-group-tab-ungroup");

  const group = {
    rect: rel(groupEl),
    strip: {
      rect: rel(stripEl),
      display: getComputedStyle(stripEl).display,
      alignItems: getComputedStyle(stripEl).alignItems,
      flexShrink: getComputedStyle(stripEl).flexShrink,
    },
    rail: rel(railEl),
    trailing: {
      rect: rel(trailingEl),
      display: getComputedStyle(trailingEl).display,
    },
    activeBox: rel(activeBoxEl),
    ejectBorderWidth: getComputedStyle(ejectEl).borderTopWidth,
    ungroupBorderWidth: getComputedStyle(ungroupEl).borderTopWidth,
  };

  return {
    stageRect: { width: stage.getBoundingClientRect().width, height: stage.getBoundingClientRect().height },
    viewportRect: { width: vp.width, height: vp.height },
    stylesheets,
    leaves,
    dividers,
    group,
    spec: window.__structureSpec,
  };
}

function measureFoldScene() {
  const viewport = document.querySelector("[data-hpt-viewport]");
  const vp = viewport.getBoundingClientRect();
  const rel = (element) => {
    const r = element.getBoundingClientRect();
    return { x: r.left - vp.left, y: r.top - vp.top, width: r.width, height: r.height };
  };
  const openLeaves = {};
  for (const el of document.querySelectorAll("[data-hpt-leaf]")) {
    if (el.closest('[data-hpt-fold-side="folded"]') != null) continue;
    openLeaves[`leaf-${el.getAttribute("data-hpt-leaf")}`] = rel(el);
  }
  const rails = [...document.querySelectorAll("[data-hpt-fold-rail]")].map((el) => ({
    splitId: el.getAttribute("data-hpt-fold-rail"),
    rect: rel(el),
  }));
  const spines = [...document.querySelectorAll("[data-hpt-fold-spine]")].map((el) => {
    const cs = getComputedStyle(el);
    return {
      splitId: el.getAttribute("data-hpt-fold-spine"),
      leafId: el.getAttribute("data-hpt-fold-spine-leaf"),
      rect: rel(el),
      position: cs.position,
      display: cs.display,
      boxSizing: cs.boxSizing,
    };
  });
  return {
    viewportRect: { width: vp.width, height: vp.height },
    openLeaves,
    rails,
    spines,
    spec: window.__structureSpec,
  };
}

function measureMaximizedScene() {
  const viewport = document.querySelector("[data-hpt-viewport]");
  const vp = viewport.getBoundingClientRect();
  const leaf = document.querySelector('[data-hpt-leaf="b"]');
  const lr = leaf.getBoundingClientRect();
  return {
    viewport: { x: 0, y: 0, width: vp.width, height: vp.height },
    leaf: { x: lr.left - vp.left, y: lr.top - vp.top, width: lr.width, height: lr.height },
  };
}

function measureDragAndOverlays() {
  const viewport = document.querySelector("[data-hpt-viewport]");
  const vp = viewport.getBoundingClientRect();
  const indicator = document.querySelector("[data-hpt-drop-indicator]");
  const cursor = document.body.querySelector("[data-drag-cursor]");
  const badge = cursor?.firstElementChild ?? null;
  const lifted = document.querySelector("[data-hpt-lifted]");
  const rel = (el) => {
    if (el == null) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left - vp.left, y: r.top - vp.top, width: r.width, height: r.height };
  };
  return {
    indicator:
      indicator == null
        ? null
        : {
            rect: rel(indicator),
            position: getComputedStyle(indicator).position,
            pointerEvents: getComputedStyle(indicator).pointerEvents,
          },
    cursor:
      cursor == null
        ? null
        : {
            outsideRoot: cursor.closest(".hpt-root") == null,
            position: getComputedStyle(cursor).position,
            pointerEvents: getComputedStyle(cursor).pointerEvents,
            centerX: badge.getBoundingClientRect().left + badge.getBoundingClientRect().width / 2,
            centerY: badge.getBoundingClientRect().top + badge.getBoundingClientRect().height / 2,
            badgeDisplay: getComputedStyle(badge).display,
            badgeAlignItems: getComputedStyle(badge).alignItems,
            badgeJustifyContent: getComputedStyle(badge).justifyContent,
          },
    lifted:
      lifted == null
        ? null
        : {
            position: getComputedStyle(lifted).position,
            pointerEvents: getComputedStyle(lifted).pointerEvents,
            display: getComputedStyle(lifted).display,
          },
  };
}

function measureSwitcherOverlay() {
  const viewport = document.querySelector("[data-hpt-viewport]");
  const vp = viewport.getBoundingClientRect();
  const switcher = document.querySelector("[data-hpt-pane-switcher]");
  const card = document.querySelector("[data-hpt-pane-switcher-card]");
  const list = document.querySelector("[data-hpt-pane-switcher-list]");
  if (switcher == null || card == null || list == null) return null;
  const sr = switcher.getBoundingClientRect();
  const cr = card.getBoundingClientRect();
  return {
    switcher: {
      rect: { x: sr.left - vp.left, y: sr.top - vp.top, width: sr.width, height: sr.height },
      position: getComputedStyle(switcher).position,
      pointerEvents: getComputedStyle(switcher).pointerEvents,
      display: getComputedStyle(switcher).display,
    },
    card: {
      pointerEvents: getComputedStyle(card).pointerEvents,
      centerDeltaX: Math.abs((cr.left + cr.right) / 2 - (vp.left + vp.right) / 2),
      centerDeltaY: Math.abs((cr.top + cr.bottom) / 2 - (vp.top + vp.bottom) / 2),
      width: cr.width,
      height: cr.height,
    },
    list: {
      display: getComputedStyle(list).display,
      flexWrap: getComputedStyle(list).flexWrap,
    },
    viewport: { x: 0, y: 0, width: vp.width, height: vp.height },
  };
}

async function runMode(browser, baseUrl, withTailwind) {
  const mode = withTailwind ? "with-tailwind" : "no-tailwind";
  const tw = withTailwind ? "1" : "0";
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  // 1. Nested splits + tab group + drag + switcher
  await page.goto(`${baseUrl}/structural-css-spec.html?tailwind=${tw}&scene=nested`);
  await page.waitForFunction(() => window.__structureSpec?.ready === true);
  await page.waitForTimeout(80);

  const nested = await page.evaluate(measureNestedScene);
  const tailwindSheets = nested.stylesheets.filter((s) => s.viteId != null && s.viteId.includes("index.css"));
  const hptSheets = nested.stylesheets.filter((s) => s.styleId != null && s.styleId.startsWith("hypr-tiling"));
  for (const id of ["hypr-tiling", "hypr-tiling-chrome-structure"]) {
    check(mode, `one style[data-hpt-style-id="${id}"] on the page`, hptSheets.filter((s) => s.styleId === id).length === 1, JSON.stringify(hptSheets));
  }
  if (withTailwind) {
    check(mode, "Tailwind stylesheet IS loaded", tailwindSheets.length > 0, JSON.stringify(nested.stylesheets));
  } else {
    check(mode, "Tailwind stylesheet is NOT loaded", tailwindSheets.length === 0, JSON.stringify(nested.stylesheets));
  }

  let maxGeomDelta = 0;
  // Non-grouped leaves match resolveLayoutGeometry directly within <= 1px.
  for (const leafId of ["leaf-a", "leaf-b"]) {
    const actual = nested.leaves[leafId];
    const expected = nested.spec.expectedLeaves[leafId];
    const d = maxRectDelta(actual, expected);
    maxGeomDelta = Math.max(maxGeomDelta, d);
    check(mode, `${leafId} rect matches resolveLayoutGeometry (<= 1px)`, d <= 1, `delta=${d.toFixed(2)} actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
  }

  // Group fills its slot rect from resolveLayoutGeometry; strip has exact configured height; active leaf fills remainder.
  const groupSlot = nested.spec.expectedGroupSlot;
  const groupDelta = maxRectDelta(nested.group.rect, groupSlot);
  maxGeomDelta = Math.max(maxGeomDelta, groupDelta);
  check(mode, ".hpt-group fills its layout slot (<= 1px)", groupDelta <= 1, `delta=${groupDelta.toFixed(2)}`);
  check(mode, ".hpt-tab-strip is horizontal flex row", nested.group.strip.display === "flex" && nested.group.strip.flexShrink === "0", JSON.stringify(nested.group.strip));
  check(mode, ".hpt-tab-strip matches configured height (32px)", Math.abs(nested.group.strip.rect.height - nested.spec.stripHeightPx) <= 1, `height=${nested.group.strip.rect.height}`);
  check(mode, ".hpt-tab-strip-trailing is right-aligned", nested.group.trailing.rect.x >= nested.group.rail.x + nested.group.rail.width - 1 && Math.abs((nested.group.strip.rect.x + nested.group.strip.rect.width) - (nested.group.trailing.rect.x + nested.group.trailing.rect.width)) <= 16, JSON.stringify({ strip: nested.group.strip.rect, rail: nested.group.rail, trailing: nested.group.trailing.rect }));
  check(mode, "eject/ungroup button borders reset", nested.group.ejectBorderWidth === "0px" && nested.group.ungroupBorderWidth === "0px", JSON.stringify({ eject: nested.group.ejectBorderWidth, ungroup: nested.group.ungroupBorderWidth }));

  const expectedActiveLeaf = {
    x: groupSlot.x,
    y: groupSlot.y + nested.spec.stripHeightPx,
    width: groupSlot.width,
    height: groupSlot.height - nested.spec.stripHeightPx,
  };
  const activeLeafDelta = maxRectDelta(nested.leaves["leaf-c"], expectedActiveLeaf);
  maxGeomDelta = Math.max(maxGeomDelta, activeLeafDelta);
  check(mode, "group active leaf fills remainder below strip (<= 1px)", activeLeafDelta <= 1, `delta=${activeLeafDelta.toFixed(2)} actual=${JSON.stringify(nested.leaves["leaf-c"])} expected=${JSON.stringify(expectedActiveLeaf)}`);

  // Dividers: exact gutter width/height, full cross-axis span, box-sizing: border-box, background-clip: content-box.
  check(mode, "renders 2 dividers (col + row)", nested.dividers.length === 2, String(nested.dividers.length));
  for (const div of nested.dividers) {
    check(mode, `divider(${div.axis}) box-sizing is border-box`, div.boxSizing === "border-box", div.boxSizing);
    check(mode, `divider(${div.axis}) background-clip is content-box`, div.backgroundClip === "content-box", div.backgroundClip);
    if (div.axis === "col") {
      check(mode, "col divider width === gutterPx", Math.abs(div.rect.width - nested.spec.gutterPx) <= 1, `w=${div.rect.width} expected=${nested.spec.gutterPx}`);
      check(mode, "col divider spans viewport height", Math.abs(div.rect.height - nested.viewportRect.height) <= 1, `h=${div.rect.height} vpH=${nested.viewportRect.height}`);
    } else {
      check(mode, "row divider height === gutterPx", Math.abs(div.rect.height - nested.spec.gutterPx) <= 1, `h=${div.rect.height} expected=${nested.spec.gutterPx}`);
      check(mode, "row divider spans left branch width", Math.abs(div.rect.width - nested.leaves["leaf-a"].width) <= 1, `w=${div.rect.width} leafA=${nested.leaves["leaf-a"].width}`);
    }
  }

  // Active drag: start on leaf-a header, move into leaf-b's lower edge -> drop indicator + portaled drag cursor.
  const headerBox = await page.locator('[data-hpt-leaf="a"] header').boundingBox();
  const leafBBox = await page.locator('[data-hpt-leaf="b"]').boundingBox();
  const targetX = leafBBox.x + leafBBox.width * 0.5;
  const targetY = leafBBox.y + leafBBox.height * 0.85;
  await page.mouse.move(headerBox.x + 24, headerBox.y + headerBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(headerBox.x + 48, headerBox.y + headerBox.height / 2 + 24, { steps: 3 });
  await page.mouse.move(targetX, targetY, { steps: 6 });
  await page.waitForTimeout(80);

  const drag = await page.evaluate(measureDragAndOverlays);
  check(mode, "drop indicator rendered with position:absolute & pointer-events:none", drag.indicator != null && drag.indicator.position === "absolute" && drag.indicator.pointerEvents === "none" && drag.indicator.rect.width > 10 && drag.indicator.rect.height > 10, JSON.stringify(drag.indicator));
  check(mode, "portaled drag cursor outside .hpt-root with fixed/pointer-events:none at pointer", drag.cursor != null && drag.cursor.outsideRoot && drag.cursor.position === "fixed" && drag.cursor.pointerEvents === "none" && Math.abs(drag.cursor.centerX - targetX) <= 2 && Math.abs(drag.cursor.centerY - targetY) <= 2 && drag.cursor.badgeDisplay === "flex", JSON.stringify(drag.cursor));
  check(mode, "lifted pane overlay has fixed/pointer-events:none/flex", drag.lifted != null && drag.lifted.position === "fixed" && drag.lifted.pointerEvents === "none" && drag.lifted.display === "flex", JSON.stringify(drag.lifted));

  // Cancel drag cleanly with Escape.
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.waitForTimeout(60);

  // Open pane switcher via Alt+].
  await page.locator('[data-hpt-leaf="a"] article[data-leaf-id]').focus();
  await page.keyboard.down("Alt");
  await page.keyboard.press("BracketRight");
  await page.waitForTimeout(60);
  const switcher = await page.evaluate(measureSwitcherOverlay);
  check(mode, "pane switcher overlay covers viewport with pointer-events:none and centered auto card", switcher != null && switcher.switcher.position === "absolute" && switcher.switcher.pointerEvents === "none" && maxRectDelta(switcher.switcher.rect, switcher.viewport) <= 1 && switcher.card.pointerEvents === "auto" && switcher.card.centerDeltaX <= 2 && switcher.card.centerDeltaY <= 2 && switcher.list.display === "flex", JSON.stringify(switcher));
  await page.keyboard.press("Escape");
  await page.keyboard.up("Alt");

  // 2. Folded split with spine rail
  await page.goto(`${baseUrl}/structural-css-spec.html?tailwind=${tw}&scene=fold`);
  await page.waitForFunction(() => window.__structureSpec?.ready === true);
  await page.waitForTimeout(80);
  const fold = await page.evaluate(measureFoldScene);
  check(mode, "fold renders >= 1 rail and >= 2 spines", fold.rails.length >= 1 && fold.spines.length >= 2, JSON.stringify({ rails: fold.rails.length, spines: fold.spines.length }));
  for (const expectedRail of fold.spec.expectedFold.rails) {
    const actualRail = fold.rails.find((r) => r.splitId === expectedRail.splitId);
    const d = actualRail == null ? Infinity : maxRectDelta(actualRail.rect, expectedRail.rect);
    maxGeomDelta = Math.max(maxGeomDelta, d);
    check(mode, `fold rail ${expectedRail.splitId} matches resolveFoldPlan (<= 1px)`, d <= 1, `delta=${d.toFixed(2)}`);
  }
  for (const expectedFold of fold.spec.expectedFold.folds) {
    const segs = fold.spines.filter((s) => s.splitId === expectedFold.splitId);
    check(mode, `fold ${expectedFold.splitId} renders ${expectedFold.leafIds.length} spine segments`, segs.length === expectedFold.leafIds.length, String(segs.length));
    if (segs.length > 0) {
      const minX = Math.min(...segs.map((s) => s.rect.x));
      const minY = Math.min(...segs.map((s) => s.rect.y));
      const maxX = Math.max(...segs.map((s) => s.rect.x + s.rect.width));
      const maxY = Math.max(...segs.map((s) => s.rect.y + s.rect.height));
      const union = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
      const d = maxRectDelta(union, expectedFold.spineRect);
      maxGeomDelta = Math.max(maxGeomDelta, d);
      check(mode, `fold ${expectedFold.splitId} spine segments span resolveFoldPlan spineRect (<= 1px)`, d <= 1, `delta=${d.toFixed(2)} union=${JSON.stringify(union)} expected=${JSON.stringify(expectedFold.spineRect)}`);
      for (const seg of segs) {
        check(mode, `fold spine ${seg.leafId} computed layout (absolute/flex/border-box)`, seg.position === "absolute" && seg.display === "flex" && seg.boxSizing === "border-box", JSON.stringify(seg));
      }
    }
  }
  for (const [leafId, expectedRect] of Object.entries(fold.spec.expectedFold.openLeaves)) {
    const actualRect = fold.openLeaves[leafId];
    const d = actualRect == null ? Infinity : maxRectDelta(actualRect, expectedRect);
    maxGeomDelta = Math.max(maxGeomDelta, d);
    check(mode, `folded open leaf ${leafId} matches resolveFoldPlan (<= 1px)`, d <= 1, `delta=${d.toFixed(2)}`);
  }

  // 3. Maximized pane fills viewport
  await page.goto(`${baseUrl}/structural-css-spec.html?tailwind=${tw}&scene=maximized`);
  await page.waitForFunction(() => window.__structureSpec?.ready === true);
  await page.waitForTimeout(80);
  const maximized = await page.evaluate(measureMaximizedScene);
  const maxDelta = maxRectDelta(maximized.leaf, maximized.viewport);
  maxGeomDelta = Math.max(maxGeomDelta, maxDelta);
  check(mode, "maximized pane fills viewport (<= 1px)", maxDelta <= 1, `delta=${maxDelta.toFixed(2)}`);

  // 4. Consumer utility override (`className="h-[320px]"` on 600px stage)
  await page.goto(`${baseUrl}/structural-css-spec.html?tailwind=${tw}&scene=override`);
  await page.waitForFunction(() => window.__structureSpec?.ready === true);
  await page.waitForTimeout(60);
  const overrideHeight = await page.evaluate(() => document.querySelector(".hpt-root").getBoundingClientRect().height);
  if (withTailwind) {
    check(mode, 'Tailwind className="h-[320px]" overrides @layer base height:100%', Math.abs(overrideHeight - 320) <= 0.5, `height=${overrideHeight}`);
  } else {
    check(mode, "without Tailwind .hpt-root fills 600px stage via @layer base height:100%", Math.abs(overrideHeight - 600) <= 0.5, `height=${overrideHeight}`);
  }

  await context.close();
  return { nested, fold, maximized, drag, overrideHeight, maxGeomDelta };
}

/** In page: the computed looks a host's layers can win or lose, and where the layer anchor stands. */
function measureHostScene() {
  const looks = (selector, properties) => {
    const element = document.querySelector(selector);
    if (element == null) return null;
    const cs = getComputedStyle(element);
    return Object.fromEntries(properties.map((property) => [property, cs.getPropertyValue(property)]));
  };
  const paint = ["background-color", "border-top-width", "border-top-style", "border-top-color", "border-top-left-radius"];
  const hostLink = document.querySelector("link[data-spec-host-css]");
  let hostIsReadable = hostLink != null;
  try {
    void hostLink?.sheet.cssRules;
  } catch {
    hostIsReadable = false;
  }
  const anchors = [...document.querySelectorAll('style[data-hpt-style-layers="base"]')];
  const sheets = [...document.querySelectorAll("style[data-hpt-style-id]")];
  const isAfter = (a, b) => (b.compareDocumentPosition(a) & 4) !== 0;
  return {
    hostIsReadable,
    anchors: anchors.length,
    anchorIsFirst: anchors.length === 1 && document.head.querySelector('style, link[rel="stylesheet"]') === anchors[0],
    sheetsAreAfterHost: hostLink != null && sheets.length > 0 && sheets.every((sheet) => isAfter(sheet, hostLink)),
    rootOverflow: looks(".hpt-root.lu-t-root", ["overflow"])?.overflow,
    viewportOverflow: looks("[data-hpt-viewport].lu-t-viewport", ["overflow"])?.overflow,
    paneOverflow: looks("article[data-leaf-id].lu-t-pane.lu-t-bare", ["overflow"])?.overflow,
    spine: looks("[data-hpt-fold-spine].lu-t-surf", paint),
    // What the library itself paints, whatever reset the host has.
    painted: {
      pane: looks('[data-hpt-leaf="b"] article[data-leaf-id]', paint),
      header: looks('[data-hpt-leaf="b"] [data-hpt-tile-header]', ["background-color", "border-bottom-width", "padding"]),
      control: looks('[data-hpt-leaf="b"] [data-hpt-tile-controls] button', paint),
      // Its border is 0 wide, so a reset may give it any colour.
      tab: looks(".hpt-group-tab", ["background-color", "border-top-width", "border-top-left-radius", "padding"]),
      body: looks('[data-hpt-leaf="b"] [data-hpt-tile-body]', ["padding"]),
    },
    rootHeight: document.querySelector(".hpt-root").getBoundingClientRect().height,
  };
}

const HOST_CSS_DIR = resolve(webRoot, "src/structural-css-spec");
const TRANSPARENT = "rgba(0, 0, 0, 0)";

/** The scenes under one host's style sheet; `null` measures them with none. */
async function runHost(browser, baseUrl, hostCss) {
  const mode = `host-${hostCss ?? "none"}`;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  // Another origin's style sheet, without the CORS headers that would let the page read it.
  await page.route("https://cdn.example.invalid/*.css", (route) =>
    route.fulfill({ contentType: "text/css", body: readFileSync(join(HOST_CSS_DIR, new URL(route.request().url()).pathname), "utf8") }),
  );
  const measure = async (scene) => {
    await page.goto(`${baseUrl}/structural-css-spec.html?tailwind=0&scene=${scene}${hostCss == null ? "" : `&hostCss=${hostCss}`}`);
    await page.waitForFunction(() => window.__structureSpec?.ready === true);
    await page.waitForTimeout(80);
    return page.evaluate(measureHostScene);
  };
  const scenes = { nested: await measure("nested"), fold: await measure("fold"), override: await measure("override") };
  if (hostCss != null) {
    for (const [scene, seen] of Object.entries(scenes)) {
      check(mode, `${scene}: the library's sheets come after the host's`, seen.sheetsAreAfterHost, JSON.stringify(seen));
    }
  }
  await context.close();
  return scenes;
}

function checkAnchor(mode, scenes, expected) {
  for (const [scene, seen] of Object.entries(scenes)) {
    const detail = `anchors=${seen.anchors} first=${seen.anchorIsFirst}`;
    if (expected) check(mode, `${scene}: one layer anchor, ahead of the host's sheets`, seen.anchorIsFirst, detail);
    else check(mode, `${scene}: no layer anchor`, seen.anchors === 0, detail);
  }
}

/** The library's own looks hold under the host's reset: as painted without it, and not wiped. */
function checkPainted(mode, seen, plain) {
  const { pane, header, control, tab, body } = seen.painted;
  check(mode, "clean-flat pane keeps its 1px border", pane["border-top-width"] === "1px", JSON.stringify(pane));
  check(mode, "tile body keeps its padding", body.padding !== "0px", JSON.stringify(body));
  check(mode, "header control keeps its border and background", control["border-top-width"] === "1px" && control["background-color"] !== TRANSPARENT, JSON.stringify(control));
  for (const [part, looks] of Object.entries({ pane, header, control, tab, body })) {
    check(mode, `${part} is painted as without the host's sheet`, looks != null && JSON.stringify(looks) === JSON.stringify(plain.painted[part]), `host=${JSON.stringify(looks)} none=${JSON.stringify(plain.painted[part])}`);
  }
}

async function runHosts(browser, baseUrl) {
  const plain = (await runHost(browser, baseUrl, null)).nested;

  const ledger = await runHost(browser, baseUrl, "ledger");
  checkAnchor("host-ledger", ledger, true);
  for (const part of ["rootOverflow", "viewportOverflow", "paneOverflow"]) {
    check("host-ledger", `${part} is the host's`, ledger.nested[part] === "visible", `overflow=${ledger.nested[part]}`);
  }
  const { spine } = ledger.fold;
  check(
    "host-ledger",
    "folded spine has the host's paint",
    spine != null && spine["background-color"] === "rgb(255, 253, 248)" && spine["border-top-width"] === "1px" && spine["border-top-left-radius"] === "6px",
    JSON.stringify(spine),
  );

  for (const [hostCss, isReadable, hasAnchor] of [
    ["tw4", true, false],
    ["tw4-cors", false, true],
    ["tw3", true, false],
    ["tw3-cors", false, false],
  ]) {
    const mode = `host-${hostCss}`;
    const scenes = await runHost(browser, baseUrl, hostCss);
    check(mode, `the page ${isReadable ? "can" : "can't"} read the host's rules`, scenes.nested.hostIsReadable === isReadable);
    checkAnchor(mode, scenes, hasAnchor);
    checkPainted(mode, scenes.nested, plain);
    if (hostCss.startsWith("tw4")) {
      const height = scenes.override.rootHeight;
      check(mode, "the host's height utility wins (320px)", Math.abs(height - 320) <= 0.5, `height=${height}`);
    }
  }
}

const executablePath = findChromium();
const own = option("url", null) == null ? await startServer() : null;
const baseUrl = option("url", own?.url);
const browser = await chromium.launch({ executablePath });

try {
  const withoutTw = await runMode(browser, baseUrl, false);
  const withTw = await runMode(browser, baseUrl, true);

  // Pixel-geometry parity between without-Tailwind and with-Tailwind runs.
  let maxParityDelta = 0;
  const compareRect = (label, a, b) => {
    const d = maxRectDelta(a, b);
    maxParityDelta = Math.max(maxParityDelta, d);
    check("parity", `${label} matches with/without Tailwind (<= 1px)`, d <= 1, `delta=${d.toFixed(2)} noTw=${JSON.stringify(a)} withTw=${JSON.stringify(b)}`);
  };

  for (const leafId of Object.keys(withoutTw.nested.leaves)) {
    compareRect(`nested ${leafId}`, withoutTw.nested.leaves[leafId], withTw.nested.leaves[leafId]);
  }
  compareRect("group box", withoutTw.nested.group.rect, withTw.nested.group.rect);
  compareRect("group tab strip", withoutTw.nested.group.strip.rect, withTw.nested.group.strip.rect);
  compareRect("group active box", withoutTw.nested.group.activeBox, withTw.nested.group.activeBox);
  for (let i = 0; i < withoutTw.nested.dividers.length; i += 1) {
    compareRect(`divider[${i}]`, withoutTw.nested.dividers[i].rect, withTw.nested.dividers[i].rect);
  }
  for (let i = 0; i < withoutTw.fold.rails.length; i += 1) {
    compareRect(`fold rail[${i}]`, withoutTw.fold.rails[i].rect, withTw.fold.rails[i].rect);
  }
  for (let i = 0; i < withoutTw.fold.spines.length; i += 1) {
    compareRect(`fold spine[${i}]`, withoutTw.fold.spines[i].rect, withTw.fold.spines[i].rect);
  }
  compareRect("maximized leaf", withoutTw.maximized.leaf, withTw.maximized.leaf);
  compareRect("drop indicator", withoutTw.drag.indicator.rect, withTw.drag.indicator.rect);

  await runHosts(browser, baseUrl);

  console.log(
    `checks: ${checksRun}, failed: ${failures}; max geometry delta no-tw=${withoutTw.maxGeomDelta.toFixed(2)}px, with-tw=${withTw.maxGeomDelta.toFixed(2)}px; max with-vs-without parity delta=${maxParityDelta.toFixed(2)}px; override height no-tw=${withoutTw.overrideHeight}px with-tw=${withTw.overrideHeight}px`,
  );
  console.log(failures === 0 ? "structure:spec green" : `structure:spec red: ${failures} failed (${[...failedBranches].join(", ")})`);
} finally {
  await browser.close();
  await own?.server.close();
}

process.exit(failures === 0 ? 0 : 1);
