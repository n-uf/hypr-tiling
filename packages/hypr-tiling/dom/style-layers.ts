/**
 * Where the library's cascade layers come among the host's. Layers rank by first declaration, and `mountStyle` puts its
 * sheets after the host's: a host that layers its CSS without naming `base` would then rank below `@layer base`, and
 * lose to it. So a layer the host doesn't name is declared ahead of the host's first sheet by an anchor, a one-line
 * `<style data-hpt-style-layers="base">@layer base;</style>`, while a sheet that uses it is mounted. The rules stay
 * after the host's: inside a `base` both share, they still come later than its reset.
 *
 * A host that names the layer has placed it, and gets no anchor. A sheet that can't be read (another origin's) counts as
 * not naming it.
 */

/** The attribute that names a `<style>` element's sheet. */
export const STYLE_ID_ATTRIBUTE: string = "data-hpt-style-id";
/** Names an anchor's layer. Not the sheet attribute: an anchor is no sheet. */
export const STYLE_LAYERS_ATTRIBUTE: string = "data-hpt-style-layers";
/** The inline sheets of server HTML (`ServerStyles` in `react/mounted-styles.tsx`). */
const SERVER_STYLES_ATTRIBUTE: string = "data-hpt-server-styles";

/** Where a sheet applies: a document (its head), or a shadow root. */
export type StyleRoot = Document | ShadowRoot;

/**
 * What the library holds in one root, by name. It lives on the global object under `key`, not in a module: a page can
 * load two copies of the package (two versions of it, say), and one copy's last release must not take out what the other
 * still uses.
 */
export function heldIn<Held>(key: symbol, root: StyleRoot): Map<string, Held> {
  type Registry = WeakMap<StyleRoot, Map<string, Held>>;
  const holder: Record<symbol, Registry | undefined> = globalThis as unknown as Record<symbol, Registry | undefined>;
  const all: Registry = (holder[key] ??= new WeakMap<StyleRoot, Map<string, Held>>());
  let held: Map<string, Held> | undefined = all.get(root);
  if (held == null) {
    held = new Map<string, Held>();
    all.set(root, held);
  }
  return held;
}

// ── Reading CSS text ─────────────────────────────────────────────────────────

/** At-rules whose block is read as if its rules stood outside it. */
const CONDITIONAL_RULE: RegExp = /^@(?:media|supports|container|document)\b/i;
const LAYER_RULE: RegExp = /^@layer(?![\w-])/i;
const IMPORT_LAYER: RegExp = /^@import(?![\w-])[\s\S]*?[\s)]layer\(([^)]*)\)/i;

/** The index after the first unescaped character of `closers` from `at` on. */
function pastClosing(css: string, at: number, closers: string): number {
  let index: number = at;
  while (index < css.length && !closers.includes(css[index])) index += css[index] === "\\" ? 2 : 1;
  return index + 1;
}

/** The index after the comment, string, escape or unquoted `url()` that starts at `at`; `at` itself when none does. */
function pastOpaque(css: string, at: number): number {
  const char: string = css[at];
  if (char === "\\") return at + 2;
  if (char === '"' || char === "'") return pastClosing(css, at + 1, `${char}\n`);
  if (char === "/" && css[at + 1] === "*") {
    const end: number = css.indexOf("*/", at + 2);
    return end < 0 ? css.length : end + 2;
  }
  if ((char === "u" || char === "U") && /^url\(\s*[^"'\s]/i.test(css.slice(at, at + 32))) return pastClosing(css, at + 4, ")");
  return at;
}

/** The index after the block whose `{` is just before `at`. */
function pastBlock(css: string, at: number): number {
  let depth: number = 1;
  let index: number = at;
  while (index < css.length && depth > 0) {
    const next: number = pastOpaque(css, index);
    if (next === index) {
      if (css[index] === "{") depth += 1;
      else if (css[index] === "}") depth -= 1;
    }
    index = Math.max(next, index + 1);
  }
  return index;
}

/** `a` of the layer `a.b.c`: the one that ranks among the others. */
function topLayer(name: string): string {
  return name.split(".")[0].trim();
}

/** The layers a rule names, by what stands before its `;` or `{`. */
function layersNamedBy(prelude: string): ReadonlyArray<string> {
  const names: string = LAYER_RULE.test(prelude) ? prelude.slice("@layer".length) : (IMPORT_LAYER.exec(prelude)?.[1] ?? "");
  return names.split(",").map(topLayer).filter((name: string): boolean => name !== "");
}

/** The top-level layers a sheet's text names, in order, each once. An unnamed layer, or one inside another, isn't one. */
export function extractTopLevelLayers(css: string): ReadonlyArray<string> {
  if (!/layer/i.test(css)) return [];
  const layers: Set<string> = new Set<string>();
  let prelude: string = "";
  let parens: number = 0;
  let at: number = 0;
  const endPrelude = (): string => {
    const ended: string = prelude.trim();
    for (const layer of layersNamedBy(ended)) layers.add(layer);
    prelude = "";
    return ended;
  };
  while (at < css.length) {
    const next: number = pastOpaque(css, at);
    if (next > at) {
      prelude += css[at] === "\\" ? css.slice(at, next) : " ";
      at = next;
      continue;
    }
    const char: string = css[at];
    at += 1;
    if (char === "(") parens += 1;
    else if (char === ")") parens = Math.max(0, parens - 1);
    if (parens > 0 || !";{}".includes(char)) prelude += char;
    else if (!CONDITIONAL_RULE.test(endPrelude()) && char === "{") at = pastBlock(css, at);
  }
  endPrelude();
  return [...layers];
}

// ── Reading the page ─────────────────────────────────────────────────────────

/** True for a `<style>` the library wrote: its own layers say nothing about the host's. */
function isOwnedStyleNode(element: Element): boolean {
  return [STYLE_ID_ATTRIBUTE, STYLE_LAYERS_ATTRIBUTE, SERVER_STYLES_ATTRIBUTE].some((name: string): boolean => element.hasAttribute(name));
}

/** The first of the host's own `<style>` and `<link rel="stylesheet">` elements inside `parent`, however deep. */
function firstHostStylesheet(parent: HTMLElement | ShadowRoot): Element | null {
  const isStylesheet = (element: Element): boolean =>
    element.localName === "style" || (element.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).includes("stylesheet");
  return Array.from(parent.querySelectorAll("style, link")).find((element: Element): boolean => isStylesheet(element) && !isOwnedStyleNode(element)) ?? null;
}

/** The element right inside `parent` that is, or holds, `descendant`. */
function childHolding(parent: HTMLElement | ShadowRoot, descendant: Element): Element {
  let child: Element = descendant;
  while (child.parentElement != null && child.parentElement !== parent) child = child.parentElement;
  return child;
}

/** The parts of the CSSOM's layer, import and grouping rules read here, told apart by which are there. */
interface ReadRule {
  readonly cssText?: string;
  readonly selectorText?: string;
  readonly nameList?: ReadonlyArray<string>;
  readonly name?: string;
  readonly layerName?: string | null;
  readonly styleSheet?: CSSStyleSheet | null;
  readonly cssRules?: CSSRuleList;
}

function ruleDeclaresLayer(rule: ReadRule, layer: string, visited: Set<CSSStyleSheet>): boolean {
  // A style rule, by far the most common: it may hold rules, never a layer that counts, and its text is slow to write.
  if ("selectorText" in rule) return false;
  if ("nameList" in rule && Array.isArray(rule.nameList)) return rule.nameList.some((name: string): boolean => topLayer(name) === layer);
  if ("styleSheet" in rule) {
    if (rule.layerName != null) return topLayer(rule.layerName) === layer;
    return rule.styleSheet != null && sheetDeclaresLayer(rule.styleSheet, layer, visited);
  }
  if (!("cssRules" in rule) || rule.cssRules == null) return false;
  // By text, not by constructor: the sheet may be another window's. `@keyframes base` has a name too.
  const text: string = (rule.cssText ?? "").trimStart();
  if (LAYER_RULE.test(text)) return topLayer(rule.name ?? "") === layer;
  return CONDITIONAL_RULE.test(text) && rulesDeclareLayer(rule.cssRules, layer, visited);
}

function rulesDeclareLayer(rules: CSSRuleList, layer: string, visited: Set<CSSStyleSheet>): boolean {
  return Array.from(rules).some((rule: CSSRule): boolean => ruleDeclaresLayer(rule as ReadRule, layer, visited));
}

function sheetDeclaresLayer(sheet: CSSStyleSheet, layer: string, visited: Set<CSSStyleSheet>): boolean {
  if (sheet.disabled || visited.has(sheet)) return false;
  visited.add(sheet);
  try {
    return rulesDeclareLayer(sheet.cssRules, layer, visited);
  } catch {
    // Another origin's sheet keeps its rules to itself.
    return false;
  }
}

/** Whether the host's own CSS in `root` names the top-level `layer`. */
export function rootDeclaresLayer(root: StyleRoot, layer: string): boolean {
  const visited: Set<CSSStyleSheet> = new Set<CSSStyleSheet>();
  // A DOM without a full CSSOM may have neither list on a shadow root.
  const lists: Partial<DocumentOrShadowRoot> = root;
  const sheets: ReadonlyArray<CSSStyleSheet> = [...Array.from(lists.styleSheets ?? []), ...(lists.adoptedStyleSheets ?? [])];
  const isOwned = (owner: CSSStyleSheet["ownerNode"]): boolean => owner?.nodeType === 1 && isOwnedStyleNode(owner as Element);
  if (sheets.some((sheet: CSSStyleSheet): boolean => !isOwned(sheet.ownerNode) && sheetDeclaresLayer(sheet, layer, visited))) return true;
  // The text of inline sheets too: a CSSOM that doesn't know `@layer` drops the rule.
  return Array.from(root.querySelectorAll("style")).some(
    (style: HTMLStyleElement): boolean =>
      !isOwnedStyleNode(style) && !style.disabled && style.sheet?.disabled !== true && extractTopLevelLayers(style.textContent ?? "").includes(layer),
  );
}

// ── Anchors ──────────────────────────────────────────────────────────────────

interface LayerAnchor {
  readonly element: HTMLStyleElement;
  users: number;
}

const LAYER_ANCHORS_KEY: symbol = Symbol.for("@n-uf/hypr-tiling/style-layer-anchors@1");
/** `Node.DOCUMENT_POSITION_FOLLOWING`; a server has no `Node`. */
const FOLLOWING: number = 4;

function createAnchor(root: StyleRoot, layer: string): LayerAnchor {
  const owner: Document = "head" in root ? root : root.ownerDocument;
  const element: HTMLStyleElement = owner.createElement("style");
  element.setAttribute(STYLE_LAYERS_ATTRIBUTE, layer);
  element.textContent = `@layer ${layer};`;
  return { element, users: 0 };
}

/**
 * Declares each of `layers` ahead of the host's sheets for one mounted sheet, where the host doesn't name it. `found` is
 * that sheet when the page already has it: ahead of the host's, it declares its layers itself. Returns the releases; an
 * anchor goes with its last one.
 *
 * An anchor that something else took out goes back in when one is needed again. When none is, this sheet holds none: the
 * one that is out stays with the sheets that already count on it, and goes with the last of them.
 */
export function acquireLayerAnchors(
  root: StyleRoot,
  parent: HTMLElement | ShadowRoot,
  layers: ReadonlyArray<string>,
  found: HTMLStyleElement | null,
): ReadonlyArray<() => void> {
  const anchors: Map<string, LayerAnchor> = heldIn<LayerAnchor>(LAYER_ANCHORS_KEY, root);
  return layers.flatMap((layer: string): ReadonlyArray<() => void> => {
    let anchor: LayerAnchor | undefined = anchors.get(layer);
    if (anchor == null || !root.contains(anchor.element)) {
      const hostSheet: Element | null = firstHostStylesheet(parent);
      const foundIsAhead: boolean = hostSheet != null && found != null && (found.compareDocumentPosition(hostSheet) & FOLLOWING) !== 0;
      if (hostSheet == null || foundIsAhead || rootDeclaresLayer(root, layer)) return [];
      anchor ??= createAnchor(root, layer);
      anchors.set(layer, anchor);
      parent.insertBefore(anchor.element, childHolding(parent, hostSheet));
    }
    const held: LayerAnchor = anchor;
    held.users += 1;
    let released: boolean = false;
    return [
      (): void => {
        if (released) return;
        released = true;
        held.users -= 1;
        if (held.users > 0) return;
        anchors.delete(layer);
        held.element.remove();
      },
    ];
  });
}
