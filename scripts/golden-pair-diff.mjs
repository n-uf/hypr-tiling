#!/usr/bin/env node
// Checks that every golden case a change moved holds a collapsed pane beside a pinned sibling: the one layout the
// fill rule now leaves alone. It compares the tree fixtures in the working tree with those at a base commit, reads
// every tree the cases print (`shape` in packages/hypr-tiling/__tests__/golden/cases.ts), and passes a moved case
// when its old or new answer holds such a split. It prints, per fixture, the cases left unchanged, the moved cases
// with the pair and the moved cases without it, and exits non-zero when any moved case lacks the pair.
// The fold-layout fixture (`fold-layout.json.gz`, folded-layout plans, not trees) is not read here: it is checked
// separately, by `__tests__/fold-layout.test.ts`.
//
// The pair: a split with one leaf collapsed along it (`collapsed: true`, `collapsedDimension` the split's own
// dimension) and a sibling pinned along it (its own `sizing` static there with a usable length) that is not itself
// collapsed along it.
//
// Usage (from the repo root):
//   node scripts/golden-pair-diff.mjs                   against origin/main
//   node scripts/golden-pair-diff.mjs --base <ref>      against another commit
//   node scripts/golden-pair-diff.mjs --fixtures a,b    other fixtures (default: edits,drops,drag-home,drag-home-return)

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE_DIR = "packages/hypr-tiling/__tests__/golden/fixtures";
const args = process.argv.slice(2);
const value = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const base = value("--base") ?? "origin/main";
const fixtures = (value("--fixtures") ?? "edits,drops,drag-home,drag-home-return").split(",");

// ---------------------------------------------------------------- reading a printed tree

/** The index of the `close` that ends the bracket opened just before `start`, skipping JSON strings and objects. */
function closing(text, start, close) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (depth === 0 && c === close) return i;
  }
  throw new Error(`no closing ${close} from ${start}`);
}

/** The `|`-separated fields of a node header, split outside JSON strings and objects. */
function fields(header) {
  const out = [];
  let depth = 0;
  let inString = false;
  let from = 0;
  for (let i = 0; i < header.length; i++) {
    const c = header[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (depth === 0 && c === "|") {
      out.push(header.slice(from, i));
      from = i + 1;
    }
  }
  out.push(header.slice(from));
  return out;
}

/** `k=<json>` fields as an object (`undefined` prints as the bare word). */
function extras(list) {
  const out = {};
  for (const f of list) {
    const eq = f.indexOf("=");
    const raw = f.slice(eq + 1);
    out[f.slice(0, eq)] = raw === "undefined" ? undefined : JSON.parse(raw);
  }
  return out;
}

/** One printed node starting at `i`: `[node, next index]`. */
function parseNode(text, i) {
  const kind = text.slice(i, i + 2);
  const headerEnd = closing(text, i + 2, "]");
  const header = fields(text.slice(i + 2, headerEnd));
  if (kind === "L[") {
    return [{ kind: "leaf", id: header[0].split(":")[0], ...extras(header.slice(1)) }, headerEnd + 1];
  }
  if (kind === "G[") {
    const sizing = header[2] ? JSON.parse(header[2]) : undefined;
    let j = headerEnd + 2;
    const members = [];
    while (text[j] !== ")") {
      const [member, next] = parseNode(text, j);
      members.push(member);
      j = text[next] === "," ? next + 1 : next;
    }
    return [{ kind: "group", id: header[0], sizing, members }, j + 1];
  }
  if (kind === "S[") {
    const [first, afterFirst] = parseNode(text, headerEnd + 2);
    const [second, afterSecond] = parseNode(text, afterFirst + 1);
    return [{ kind: "split", id: header[0], axis: header[1] === "h" ? "horizontal" : "vertical", ...extras(header.slice(3)), first, second }, afterSecond + 1];
  }
  throw new Error(`no node at ${i}`);
}

/** Every tree printed in a string (a fixture value may print several, with words around them). */
function treesIn(text) {
  const out = [];
  for (let i = 0; i < text.length; ) {
    const head = text.slice(i, i + 2);
    if (head === "S[" || head === "L[" || head === "G[") {
      try {
        const [node, next] = parseNode(text, i);
        out.push(node);
        i = next;
        continue;
      } catch {
        // not a tree here
      }
    }
    i++;
  }
  return out;
}

/** Every string inside a fixture value. */
function stringsIn(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) stringsIn(v, out);
  else if (value && typeof value === "object") for (const v of Object.values(value)) stringsIn(v, out);
  return out;
}

// ---------------------------------------------------------------- the pair

const dimensionOf = (axis) => (axis === "horizontal" ? "width" : "height");
const collapsedAlong = (node, dim) => node.kind === "leaf" && node.collapsed === true && node.collapsedDimension === dim;
function pinnedAlong(node, dim) {
  const px = dim === "width" ? node.sizing?.widthPx : node.sizing?.heightPx;
  return node.sizing?.[dim] === "static" && Number.isFinite(px) && px > 0;
}

/** Whether `node` or a split under it holds the pair. */
function holdsPair(node) {
  if (node == null || node.kind !== "split") return false;
  const dim = dimensionOf(node.axis);
  const pair = (a, b) => collapsedAlong(a, dim) && pinnedAlong(b, dim) && !collapsedAlong(b, dim);
  return pair(node.first, node.second) || pair(node.second, node.first) || holdsPair(node.first) || holdsPair(node.second);
}

const valueHoldsPair = (value) => stringsIn(value).some((text) => treesIn(text).some(holdsPair));

// ---------------------------------------------------------------- the diff

const read = (name) => JSON.parse(readFileSync(resolve(root, FIXTURE_DIR, `${name}.json`), "utf8"));
const readAt = (name) => JSON.parse(execFileSync("git", ["show", `${base}:${FIXTURE_DIR}/${name}.json`], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }));

let failures = 0;
console.log(`golden cases against ${base}:`);
for (const name of fixtures) {
  const before = readAt(name);
  const after = read(name);
  let unchanged = 0;
  const withPair = [];
  const withoutPair = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) {
      unchanged++;
      continue;
    }
    (valueHoldsPair(before[key]) || valueHoldsPair(after[key]) ? withPair : withoutPair).push(key);
  }
  failures += withoutPair.length;
  console.log(`  ${name.padEnd(18)} unchanged ${String(unchanged).padStart(6)}  moved with the pair ${withPair.length}  moved without it ${withoutPair.length}`);
  for (const key of withPair) console.log(`    with the pair: ${key}`);
  for (const key of withoutPair) console.log(`    WITHOUT the pair: ${key}`);
}
if (failures > 0) {
  console.log(`${failures} moved case(s) hold no collapsed pane beside a pinned sibling.`);
  process.exit(1);
}
console.log("every moved case holds a collapsed pane beside a pinned sibling.");
