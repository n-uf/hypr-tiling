/**
 * The drawing of a mounted tiling: one flat layer of boxes in the viewport, a slot per leaf and a bar per divider, each
 * the same element for as long as its leaf or split lives. A split, a swap, a move, a resize or a maximize only writes
 * styles; no element is moved in the document, so what the host put in a slot is never remounted.
 */
import type { TilingFrameLoop } from "../engine/frame-loop";
import type { TilingHandle, TilingSeat, TilingSnapshot, TilingSpine } from "../engine/headless/types";
import type { TilingRect } from "../engine/leaf-geometry";
import type { LeafMotion } from "../engine/leaf-motion";
import { findLeafById } from "../engine/state";
import type { TilingLeafNode, TilingTileSpec } from "../engine/types";
import { createStageMotion, type StageBox } from "./stage-motion";

/**
 * Fill a pane: called once for each leaf that comes to the stage, with the element that is the pane's from then on.
 * What it returns runs when the leaf leaves, or takes another tile.
 */
export type RenderPane = (leaf: TilingLeafNode, slotElement: HTMLElement) => void | (() => void);

export interface PaneStageOptions {
  readonly viewport: HTMLElement;
  readonly loop: TilingFrameLoop;
  readonly reducedMotion: () => boolean;
  readonly renderPane: RenderPane;
  readonly tileOf: (tileId: string) => TilingTileSpec | undefined;
  /** Draw the title bar (the drag grip) above the host's content. */
  readonly paneHeader: boolean;
}

/** What an element of the stage stands for. */
export type StageTarget = { readonly kind: "pane" | "handle" | "spine"; readonly id: string };

export interface PaneStage {
  readonly draw: (snapshot: TilingSnapshot, handleSizePx: number) => void;
  /** The pane, divider or spine `node` is in, or `null`. */
  readonly targetOf: (node: EventTarget | null) => StageTarget | null;
  readonly focusPane: (leafId: string) => void;
  readonly dispose: () => void;
}

interface Slot extends StageBox {
  readonly header: HTMLElement | null;
  readonly title: HTMLElement | null;
  readonly body: HTMLElement;
  tileId: string;
  clear: (() => void) | null;
}

const FADE: string =
  "opacity var(--hpt-transition-duration, 200ms) var(--hpt-transition-easing, ease), visibility var(--hpt-transition-duration, 200ms)";
const DROP_ID: string = "drop";
const paneId = (leafId: string): string => `pane:${leafId}`;

function setAttributes(element: HTMLElement, values: Readonly<Record<string, string | null>>): void {
  for (const [name, value] of Object.entries(values)) {
    if (value == null) element.removeAttribute(name);
    else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  }
}

export function createPaneStage(options: PaneStageOptions): PaneStage {
  const { viewport, loop, reducedMotion, tileOf } = options;
  const { ownerDocument: page } = viewport;
  const boxes: Map<string, StageBox> = new Map<string, StageBox>();
  const slots: Map<string, Slot> = new Map<string, Slot>();
  const targets: WeakMap<Node, StageTarget> = new WeakMap<Node, StageTarget>();
  const motion: LeafMotion = createStageMotion(loop, (id: string): StageBox | undefined => boxes.get(id), reducedMotion);
  let drawnSize: TilingSnapshot["size"] = null;
  let dropShown: boolean = false;
  let disposed: boolean = false;

  const element = (tag: "div" | "span" | "button", className: string, style: Partial<CSSStyleDeclaration> = {}): HTMLElement => {
    const made: HTMLElement = page.createElement(tag);
    made.className = className;
    Object.assign(made.style, style);
    return made;
  };

  /** Put a box on the stage, over the panes at `zIndex`. */
  const addBox = (id: string, box: StageBox): void => {
    Object.assign(box.element.style, { position: "absolute", boxSizing: "border-box", margin: "0" });
    boxes.set(id, box);
    viewport.append(box.element);
  };

  const drop: HTMLElement = element("div", "hpt-drop-indicator", { opacity: "0", pointerEvents: "none", zIndex: "4" });
  drop.setAttribute("aria-hidden", "true");
  addBox(DROP_ID, { element: drop, content: null });

  const makeSlot = (seat: TilingSeat): Slot => {
    const root: HTMLElement = element("div", "hpt-pane");
    const content: HTMLElement = element("div", "", { display: "flex", flexDirection: "column", flex: "none", width: "100%", height: "100%", minWidth: "0" });
    const body: HTMLElement = element("div", options.paneHeader ? "hpt-pane-body" : "", { boxSizing: "border-box", flex: "1 1 0%", minWidth: "0", minHeight: "0" });
    let header: HTMLElement | null = null;
    let title: HTMLElement | null = null;
    if (options.paneHeader) {
      header = element("div", "hpt-pane-header", { boxSizing: "border-box", userSelect: "none", touchAction: "pinch-zoom", cursor: "grab" });
      header.setAttribute("data-hpt-drag-handle", "");
      title = element("span", "hpt-pane-title");
      header.append(title);
      content.append(header);
    }
    content.append(body);
    root.append(content);
    setAttributes(root, { "data-leaf-id": seat.leafId, role: "group", tabindex: "0" });
    targets.set(root, { kind: "pane", id: seat.leafId });
    return { element: root, content, header, title, body, tileId: seat.tileId, clear: null };
  };

  const fillSlot = (slot: Slot, leaf: TilingLeafNode): void => {
    if (!disposed) slot.clear = options.renderPane(leaf, slot.body) ?? null;
  };

  const emptySlot = (slot: Slot): void => {
    const { clear } = slot;
    slot.clear = null;
    clear?.();
    slot.body.replaceChildren();
  };

  const writeSlot = (slot: Slot, seat: TilingSeat, refused: boolean): void => {
    const tile: TilingTileSpec | undefined = tileOf(seat.tileId);
    const { style } = slot.element;
    const focused: string | null = seat.focused ? "true" : null;
    // A pane that is not seen fades out in place and takes no focus or pointer; one not measured yet waits unseen.
    const unseen: boolean = seat.hidden || seat.rect == null;
    style.transition = reducedMotion() ? "none" : FADE;
    style.opacity = unseen ? "0" : "1";
    style.visibility = unseen ? "hidden" : "visible";
    // A dropped pane has focus, so it stays over the ones it glides past; the bars lie under them all.
    style.zIndex = seat.held ? "5" : seat.maximized ? "3" : seat.focused ? "2" : "1";
    // The focused look stands in for the browser's ring.
    style.outline = seat.focused ? "none" : "";
    slot.element.inert = unseen;
    slot.element.classList.toggle("hpt-lifted-pane", seat.held);
    setAttributes(slot.element, {
      "data-tile-id": seat.tileId,
      "data-hpt-focused": focused,
      "data-hpt-maximized": seat.maximized ? "true" : null,
      "data-hpt-collapsed": seat.collapsed,
      "data-hpt-invalid-drop": refused && seat.held ? "true" : null,
      "data-hpt-accent": tile?.accent ?? null,
      "aria-label": tile?.title ?? seat.tileId,
    });
    slot.body.style.display = seat.collapsed == null ? "" : "none";
    if (slot.header == null || slot.title == null) return;
    // Collapsed, the title bar is the whole pane; sideways it reads along the strip.
    const strip: boolean = seat.collapsed === "width";
    Object.assign(slot.header.style, {
      flex: seat.collapsed == null ? "" : "1 1 auto",
      minHeight: seat.collapsed == null ? "" : "0",
      writingMode: strip ? "vertical-rl" : "",
      padding: strip ? "0.75rem 0" : "",
    });
    setAttributes(slot.header, { "data-hpt-focused": focused });
    if (slot.title.textContent !== (tile?.title ?? seat.tileId)) slot.title.textContent = tile?.title ?? seat.tileId;
  };

  const writeHandle = (bar: HTMLElement, handle: TilingHandle, handleSizePx: number, dragged: boolean): void => {
    const sideways: boolean = handle.axis === "horizontal";
    const across: number = Math.max(0, ((sideways ? handle.rect.width : handle.rect.height) - handleSizePx) / 2);
    const percent = (ratio: number): string => String(Math.round(ratio * 100));
    Object.assign(bar.style, {
      padding: sideways ? `0 ${across}px` : `${across}px 0`,
      cursor: handle.interactive ? (sideways ? "col-resize" : "row-resize") : "",
      touchAction: handle.interactive ? "none" : "",
      userSelect: "none",
      // Only the middle of the gutter is painted.
      backgroundClip: "content-box",
    });
    setAttributes(bar, {
      role: "separator",
      tabindex: handle.interactive ? "0" : null,
      "data-split-id": handle.id,
      "data-hpt-divider-state": !handle.visible ? "hidden" : handle.interactive ? "interactive" : "static",
      "data-hpt-dragging": dragged ? "true" : null,
      "aria-orientation": sideways ? "vertical" : "horizontal",
      "aria-label": "Resize panes",
      "aria-valuenow": percent(handle.ratio),
      "aria-valuemin": percent(handle.minRatio),
      "aria-valuemax": percent(handle.maxRatio),
    });
  };

  const writeSpine = (button: HTMLElement, spine: TilingSpine): void => {
    const title: string = tileOf(spine.tileId)?.title ?? spine.tileId;
    const upright: boolean = spine.edge === "left" || spine.edge === "right";
    // The look of the title bar the spine stands for.
    Object.assign(button.style, {
      overflow: "hidden",
      whiteSpace: "nowrap",
      textOverflow: "ellipsis",
      textAlign: "start",
      textTransform: "uppercase",
      writingMode: upright ? "vertical-rl" : "",
      padding: upright ? "0.75rem 0" : "0 0.75rem",
      borderRadius: "var(--hpt-pane-radius)",
      font: "var(--hpt-header-title-weight, 600) 11px var(--hpt-font-mono, monospace)",
      letterSpacing: "var(--hpt-header-title-tracking)",
      cursor: "pointer",
    });
    setAttributes(button, { type: "button", title, "aria-label": title, "data-hpt-spine": spine.leafId });
    if (button.textContent !== title) button.textContent = title;
  };

  /** The element of a bar or a spine, made the first time it is asked for. */
  const partOf = (kind: "handle" | "spine", id: string): HTMLElement => {
    const known: StageBox | undefined = boxes.get(`${kind}:${id}`);
    if (known != null) return known.element;
    const made: HTMLElement = kind === "handle" ? element("div", "hpt-divider") : element("button", "hpt-pane-control");
    targets.set(made, { kind, id });
    addBox(`${kind}:${id}`, { element: made, content: null });
    return made;
  };

  const removeGone = (live: ReadonlySet<string>): void => {
    motion.retain(live);
    for (const [id, box] of boxes) {
      if (live.has(id)) continue;
      boxes.delete(id);
      const target: StageTarget | undefined = targets.get(box.element);
      const slot: Slot | undefined = target?.kind === "pane" ? slots.get(target.id) : undefined;
      if (slot != null && target != null) {
        slots.delete(target.id);
        emptySlot(slot);
      }
      box.element.remove();
    }
  };

  return {
    draw(snapshot: TilingSnapshot, handleSizePx: number): void {
      if (disposed) return;
      const { size, drag } = snapshot;
      const live: Set<string> = new Set<string>([DROP_ID]);
      // A new size is the page's own change: the boxes are simply there. A divider's drag holds them to the pointer.
      const arrived: boolean = drawnSize == null || size !== drawnSize;
      const opening: boolean = drawnSize != null;
      const place = (id: string, rect: TilingRect): void => {
        live.add(id);
        if (arrived) motion.jump(id, rect);
        else if (snapshot.resizingHandleId != null) motion.hold(id, rect);
        else motion.target(id, rect);
      };
      drawnSize = size;

      for (const seat of snapshot.seats.values()) {
        const id: string = paneId(seat.leafId);
        const leaf: TilingLeafNode | null = findLeafById(snapshot.layout, seat.leafId);
        let slot: Slot | undefined = slots.get(seat.leafId);
        const isNew: boolean = slot == null;
        if (slot == null) {
          slot = makeSlot(seat);
          slots.set(seat.leafId, slot);
          addBox(id, slot);
          if (leaf != null) fillSlot(slot, leaf);
        } else if (slot.tileId !== seat.tileId) {
          emptySlot(slot);
          slot.tileId = seat.tileId;
          if (leaf != null) fillSlot(slot, leaf);
        }
        // The host may take the tiling down while it fills a pane: that pane is cleared too, and nothing more is drawn.
        if (disposed) return emptySlot(slot);
        writeSlot(slot, seat, drag?.refused === true);
        live.add(id);
        if (seat.rect == null) continue;
        if (seat.held && drag != null) motion.hold(id, drag.held, seat.rect);
        else place(id, seat.rect);
        if (isNew && opening && !seat.hidden) motion.open(id);
      }
      for (const handle of snapshot.handles) {
        writeHandle(partOf("handle", handle.id), handle, handleSizePx, handle.id === snapshot.resizingHandleId);
        place(`handle:${handle.id}`, handle.rect);
      }
      for (const spine of snapshot.spines) {
        writeSpine(partOf("spine", spine.leafId), spine);
        place(`spine:${spine.leafId}`, spine.rect);
      }
      // The mark slides from place to place, and fades where there was none.
      drop.style.transition = reducedMotion() ? "none" : FADE;
      drop.style.opacity = snapshot.drop == null ? "0" : "1";
      if (snapshot.drop != null) {
        if (dropShown) motion.target(DROP_ID, snapshot.drop.rect);
        else motion.jump(DROP_ID, snapshot.drop.rect);
      }
      dropShown = snapshot.drop != null;
      removeGone(live);
      motion.flush();
    },
    targetOf(node: EventTarget | null): StageTarget | null {
      for (let at = node as Node | null; at != null && at !== viewport; at = at.parentNode) {
        const target: StageTarget | undefined = targets.get(at);
        if (target != null) return target;
      }
      return null;
    },
    focusPane(leafId: string): void {
      const pane: HTMLElement | undefined = slots.get(leafId)?.element;
      // In a shadow root the document's active element is the host, never what has focus inside.
      const focused: Element | null = (viewport.getRootNode() as Document | ShadowRoot).activeElement ?? null;
      if (pane != null && !pane.contains(focused)) pane.focus({ preventScroll: true });
    },
    dispose(): void {
      disposed = true;
      motion.dispose();
      for (const slot of slots.values()) emptySlot(slot);
      slots.clear();
      boxes.clear();
    },
  };
}
