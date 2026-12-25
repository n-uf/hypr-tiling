/** A client rect in CSS px: the DOM's `DOMRect` member for member, declared here so the engine needs no DOM library. */
interface MeasuredClientRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  toJSON(): unknown;
}

/**
 * `MeasurementPort` — the read-only DOM-geometry capability the tiling core needs
 * from its host. It is the seam that lets the pointer-target resolution run
 * against INJECTED rects (so it is unit-testable with synthetic geometry)
 * instead of reaching into live React refs / the DOM.
 *
 * Every method returns `null` when the backing element is absent, so callers keep
 * their existing "missing measurement → no-op / null target" semantics
 * unchanged. The write half of the DOM seam is the (deferred)
 * `StyleApplierPort`; this port never mutates the DOM.
 *
 * The default host adapter is `react/dom-measurement-port.ts`
 * (`createDomMeasurementPort`), which reads through the renderer's
 * `rootRef` / `viewportRef` / `groupTabStripRefs` /
 * `groupDropTargetRefs` and the `[data-leaf-id]` / tab-strip selectors.
 */
export interface MeasurementPort {
  /** The drag viewport's client rect, or `null` if the viewport is unmounted. */
  measureViewportRect(): MeasuredClientRect | null;
  /** A leaf's pane root's client rect (the first drawn `[data-leaf-id="<leafId>"]`), or `null` if absent. */
  measureLeafRect(leafId: string): MeasuredClientRect | null;
  /** A group's tab-strip client rect, or `null` if the strip is unmounted. */
  measureGroupTabStripRect(groupId: string): MeasuredClientRect | null;
  /**
   * Client bounds of each `[role="tab"]` in the group's built-in strip, in
   * DOM order. `index` is the tab's `data-member-index` (the insert slot).
   * Empty when the strip is unmounted.
   */
  measureGroupTabMemberRects(groupId: string): ReadonlyArray<{
    index: number;
    left: number;
    top: number;
    right: number;
    bottom: number;
  }>;
  /**
   * Client rects of the host-registered group-drop targets for `leafId`
   * (every element the pane's `groupDropTargetRef` currently holds). Empty
   * when the pane registered none.
   */
  measureGroupDropTargetRects(leafId: string): ReadonlyArray<MeasuredClientRect>;
  /**
   * A leaf pane's COMPUTED `transform` string (for the stuck-transition / residual
   * transform recovery checks), or `null` if the element is absent.
   */
  readComputedTransform(leafId: string): string | null;
}
