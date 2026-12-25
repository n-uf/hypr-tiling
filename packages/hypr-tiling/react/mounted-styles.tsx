"use client";

/**
 * The library's style sheets under React 18 and 19: put on the page by `dom/style-injector.ts` while a component that
 * needs them is mounted, one `<style data-hpt-style-id>` per sheet and document (or shadow root), however many
 * renderers use it.
 */
import * as React from "react";
import { mountStyle, serverStyleText, type StyleRoot, styleRootOf, type StyleSheetText } from "../dom/style-injector";
import { HYPR_TILING_STYLES } from "../dom/theme-styles";
import { useIsClientOnlyRender } from "./renderer/pane-identity";

/** What a page stage and the drag cursor need: the themes, and nothing that lays a renderer out. */
export const THEME_SHEETS: ReadonlyArray<StyleSheetText> = [HYPR_TILING_STYLES];

/** The sheets one component holds in one root. */
interface HeldSheets {
  readonly root: StyleRoot;
  readonly release: () => void;
}

function holdSheets(sheets: ReadonlyArray<StyleSheetText>, root: StyleRoot): HeldSheets {
  const releases: ReadonlyArray<() => void> = sheets.map((sheet: StyleSheetText): (() => void) => mountStyle(sheet, { root }));
  return { root, release: (): void => releases.forEach((release: () => void): void => release()) };
}

/**
 * Keeps `sheets` (one array for every render) on the page while the component is mounted; `injectStyles: false` keeps
 * them off.
 *
 * They go in from an insertion effect, so every layout effect measures styled elements. On a first mount the anchor
 * isn't on the page yet, so they go into the document; the layout effect of the same commit moves them where the anchor
 * turned out to be (a shadow root, another document), before the browser paints. Call it in the component above the
 * anchor or in the anchor's own: a child's layout effect runs before its parent's ref is set.
 */
export function useMountedStyles(
  anchorRef: { readonly current: Element | null },
  sheets: ReadonlyArray<StyleSheetText>,
  injectStyles: boolean = true,
): void {
  const heldRef = React.useRef<HeldSheets | null>(null);
  React.useInsertionEffect((): (() => void) | void => {
    if (!injectStyles) return;
    const anchor: Element | null = anchorRef.current;
    heldRef.current = holdSheets(sheets, anchor == null ? document : styleRootOf(anchor));
    return (): void => {
      heldRef.current?.release();
      heldRef.current = null;
    };
  }, [anchorRef, injectStyles, sheets]);
  React.useLayoutEffect((): void => {
    const held: HeldSheets | null = heldRef.current;
    const anchor: Element | null = anchorRef.current;
    if (held == null || anchor == null) return;
    const root: StyleRoot = styleRootOf(anchor);
    if (root === held.root) return;
    heldRef.current = holdSheets(sheets, root);
    held.release();
  }, [anchorRef, injectStyles, sheets]);
}

/**
 * The same sheets in server HTML, so a prerendered layout paints styled before any script runs. Drawn on the server and
 * in the hydration render, which must match it; gone from the render after, when `useMountedStyles` holds the page's
 * own. Nothing on a client-only render.
 */
export function ServerStyles({
  sheets,
  injectStyles = true,
}: {
  readonly sheets: ReadonlyArray<StyleSheetText>;
  readonly injectStyles?: boolean;
}): React.ReactElement | null {
  const clientOnly: boolean = useIsClientOnlyRender();
  if (clientOnly || !injectStyles) return null;
  return <style data-hpt-server-styles="" dangerouslySetInnerHTML={{ __html: serverStyleText(sheets) }} />;
}
