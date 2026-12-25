/*
 * (No doc comment: the bundled types would put it on the first interface below.)
 *
 * Style sheets put on the page while something uses them: `mountStyle` inserts a sheet with its first user in a root
 * and takes it out with its last. Plain DOM, so it works the same under React 18, React 19 and no framework: call it
 * in an insertion or layout effect and return its release as the cleanup.
 *
 * A sheet is known by its id. Two mounts of one id in one root share one `<style>`, and the first one's text stays, so
 * a sheet with another text needs another id.
 *
 * A sheet the page already has (written by a server with `serverStyleTags`) is used as it is and left in place at the
 * end: whoever wrote it owns it.
 *
 * Sheets go in after the host's, in the order they are mounted. The cascade layers they use rank below the host's
 * (`./style-layers.ts`).
 */

import { acquireLayerAnchors, extractTopLevelLayers, heldIn, STYLE_ID_ATTRIBUTE, type StyleRoot } from "./style-layers";

export { STYLE_ID_ATTRIBUTE };
export type { StyleRoot };

export interface StyleSheetText {
  /** Names the sheet, one per root. */
  readonly id: string;
  readonly css: string;
}

export interface MountStyleOptions {
  /** `false` inserts nothing: the host loads the sheet itself. Default `true`. */
  readonly injectStyles?: boolean;
  /** Default: the global document; without one (on a server) nothing is inserted. */
  readonly root?: StyleRoot;
}

interface Mounted {
  readonly element: HTMLStyleElement;
  /** False for a sheet found on the page. */
  readonly inserted: boolean;
  users: number;
  /** Lets go of the anchors of the layers it uses. Absent on a sheet mounted by a copy of the package without them. */
  anchorReleases?: ReadonlyArray<() => void>;
}

const MOUNTS_KEY: symbol = Symbol.for("@n-uf/hypr-tiling/style-mounts@1");

/** The document or shadow root `node` is in: where a sheet reaches it. A node in neither is its document's. */
export function styleRootOf(node: Element): StyleRoot {
  const root: Node = node.getRootNode();
  return root.nodeType === 11 && "host" in root ? (root as ShadowRoot) : node.ownerDocument;
}

/** A document can lose its head, or be empty (`null`), whatever the DOM types say. */
function parentIn(root: StyleRoot): HTMLElement | ShadowRoot | null {
  return "head" in root ? (root.head ?? root.documentElement) : root;
}

function findStyle(root: StyleRoot, id: string): HTMLStyleElement | undefined {
  const styles: ReadonlyArray<HTMLStyleElement> = [...root.querySelectorAll<HTMLStyleElement>(`style[${STYLE_ID_ATTRIBUTE}]`)];
  return styles.find((style: HTMLStyleElement): boolean => style.getAttribute(STYLE_ID_ATTRIBUTE) === id);
}

function insertStyle(root: StyleRoot, parent: HTMLElement | ShadowRoot, sheet: StyleSheetText): HTMLStyleElement {
  const owner: Document = "head" in root ? root : root.ownerDocument;
  const element: HTMLStyleElement = owner.createElement("style");
  element.setAttribute(STYLE_ID_ATTRIBUTE, sheet.id);
  element.textContent = sheet.css;
  parent.appendChild(element);
  return element;
}

function releaseAnchors(mounted: Mounted): void {
  for (const release of mounted.anchorReleases ?? []) release();
}

/** Puts a sheet on the page for one user. Returns that user's release; calling it again does nothing. */
export function mountStyle(sheet: StyleSheetText, options: MountStyleOptions = {}): () => void {
  const root: StyleRoot | undefined = options.root ?? (typeof document === "undefined" ? undefined : document);
  if (options.injectStyles === false || root == null) return (): void => {};
  const parent: HTMLElement | ShadowRoot | null = parentIn(root);
  if (parent == null) return (): void => {};

  const mounts: Map<string, Mounted> = heldIn<Mounted>(MOUNTS_KEY, root);
  let mounted: Mounted | undefined = mounts.get(sheet.id);
  if (mounted == null) {
    const found: HTMLStyleElement | undefined = findStyle(root, sheet.id);
    const anchorReleases: ReadonlyArray<() => void> = acquireLayerAnchors(root, parent, extractTopLevelLayers(sheet.css), found ?? null);
    mounted = { element: found ?? insertStyle(root, parent, sheet), inserted: found == null, users: 0, anchorReleases };
    mounts.set(sheet.id, mounted);
  } else if (!root.contains(mounted.element)) {
    // Something else emptied the head (a page swap): the sheet goes back in, and its layers are placed anew among the
    // sheets there now. Asked of the root, not of the page: a sheet in a shadow root that is out of the page is in its
    // place, and moving it would change the cascade.
    releaseAnchors(mounted);
    mounted.anchorReleases = acquireLayerAnchors(root, parent, extractTopLevelLayers(mounted.element.textContent ?? ""), null);
    parent.appendChild(mounted.element);
  }
  mounted.users += 1;

  const held: Mounted = mounted;
  let released: boolean = false;
  return (): void => {
    if (released) return;
    released = true;
    held.users -= 1;
    if (held.users > 0) return;
    mounts.delete(sheet.id);
    if (held.inserted) held.element.remove();
    releaseAnchors(held);
  };
}

/** One sheet per id, the first of each, as `mountStyle` keeps them. */
function firstOfEach(sheets: ReadonlyArray<StyleSheetText>): ReadonlyArray<StyleSheetText> {
  const seen: Set<string> = new Set<string>();
  return sheets.filter((sheet: StyleSheetText): boolean => {
    if (seen.has(sheet.id)) return false;
    seen.add(sheet.id);
    return true;
  });
}

/** CSS that can't end the `<style>` element it is written in: `\/` reads as `/` in a CSS string. */
function escapeCss(css: string): string {
  return css.replace(/<\/(style)/gi, "<\\/$1");
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/**
 * The sheets as one CSS string, safe inside a `<style>` element the host writes itself. The host then loads the sheets,
 * so its mounts pass `injectStyles: false`.
 */
export function serverStyleText(sheets: ReadonlyArray<StyleSheetText>): string {
  return firstOfEach(sheets)
    .map((sheet: StyleSheetText): string => escapeCss(sheet.css))
    .join("\n");
}

/** The sheets as `<style>` tags for a server-rendered head. `mountStyle` finds each by its id and inserts no second one. */
export function serverStyleTags(sheets: ReadonlyArray<StyleSheetText>): string {
  return firstOfEach(sheets)
    .map((sheet: StyleSheetText): string => `<style ${STYLE_ID_ATTRIBUTE}="${escapeAttribute(sheet.id)}">${escapeCss(sheet.css)}</style>`)
    .join("");
}
