/**
 * Private helpers shared by the two persistence helpers
 * (`createPersistedTilingLayout`, `createPersistedTilingWorkspaceSet`) and by
 * `parseWorkspaceSet`. Nothing here is exported from a package entry.
 */
import type {
  TilingGroupNode,
  TilingLayoutContainerSize,
  TilingLayoutNode,
  TilingLayoutStorage,
  TilingLeafNode,
  TilingMinBBoxPx,
  TilingPaneSizing,
  TilingSplitNode,
} from "./types";

/** The browser's `window`, as far as it is read here: the engine compiles without the DOM library. */
declare const window:
  | { readonly innerWidth: number; readonly innerHeight: number; readonly localStorage: TilingLayoutStorage | null | undefined }
  | undefined;

/**
 * Deepest tree a stored value may hold; deeper values are rejected, not
 * walked. Far above any real layout (a dwindle of n tiles is n levels deep),
 * low enough that a hostile value cannot exhaust the stack.
 */
export const STORED_LAYOUT_MAX_DEPTH: number = 1024;

const DEFAULT_CONTAINER_WIDTH_PX: number = 1280;
const DEFAULT_CONTAINER_HEIGHT_PX: number = 800;

type UnknownRecord = { readonly [key: string]: unknown };

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** `undefined` passes (the field is absent); anything else must be a finite number. */
function optionalNumberOk(value: unknown): boolean {
  return value === undefined || isFiniteNumber(value);
}

function optionalOneOf(value: unknown, allowed: ReadonlyArray<string>): boolean {
  return value === undefined || (typeof value === "string" && allowed.includes(value));
}

const SIZING_MODES: ReadonlyArray<string> = ["static", "flexible"];
const DIMENSIONS: ReadonlyArray<string> = ["width", "height"];

/** A copy of a `TilingPaneSizing`, `undefined` when absent, `null` when malformed. */
function readSizing(value: unknown): TilingPaneSizing | undefined | null {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value)) {
    return null;
  }
  if (
    !optionalOneOf(value.width, SIZING_MODES) ||
    !optionalOneOf(value.height, SIZING_MODES) ||
    !optionalNumberOk(value.widthPx) ||
    !optionalNumberOk(value.heightPx)
  ) {
    return null;
  }
  const sizing: { -readonly [K in keyof TilingPaneSizing]: TilingPaneSizing[K] } = {};
  if (value.width !== undefined) {
    sizing.width = value.width as TilingPaneSizing["width"];
  }
  if (value.height !== undefined) {
    sizing.height = value.height as TilingPaneSizing["height"];
  }
  if (value.widthPx !== undefined) {
    sizing.widthPx = value.widthPx as number;
  }
  if (value.heightPx !== undefined) {
    sizing.heightPx = value.heightPx as number;
  }
  return sizing;
}

function readMinBBox(value: unknown): TilingMinBBoxPx | undefined | null {
  if (value === undefined) {
    return undefined;
  }
  if (!isRecord(value) || !optionalNumberOk(value.widthPx) || !optionalNumberOk(value.heightPx)) {
    return null;
  }
  const box: { -readonly [K in keyof TilingMinBBoxPx]: TilingMinBBoxPx[K] } = {};
  if (value.widthPx !== undefined) {
    box.widthPx = value.widthPx as number;
  }
  if (value.heightPx !== undefined) {
    box.heightPx = value.heightPx as number;
  }
  return box;
}

function readLeaf(value: UnknownRecord): TilingLeafNode | null {
  if (typeof value.id !== "string" || typeof value.tileId !== "string") {
    return null;
  }
  const sizing = readSizing(value.sizing);
  const minBBoxPx = readMinBBox(value.minBBoxPx);
  const collapsedRestore = readSizing(value.collapsedRestore);
  if (
    sizing === null ||
    minBBoxPx === null ||
    collapsedRestore === null ||
    !optionalOneOf(value.resizeFloor, ["body", "chrome"]) ||
    !(value.collapsed === undefined || typeof value.collapsed === "boolean") ||
    !optionalOneOf(value.collapsedDimension, DIMENSIONS)
  ) {
    return null;
  }
  const leaf: TilingLeafNode = { kind: "leaf", id: value.id, tileId: value.tileId };
  if (sizing !== undefined) {
    leaf.sizing = sizing;
  }
  if (minBBoxPx !== undefined) {
    leaf.minBBoxPx = minBBoxPx;
  }
  if (value.resizeFloor !== undefined) {
    leaf.resizeFloor = value.resizeFloor as TilingLeafNode["resizeFloor"];
  }
  if (value.collapsed !== undefined) {
    leaf.collapsed = value.collapsed as boolean;
  }
  if (collapsedRestore !== undefined) {
    leaf.collapsedRestore = collapsedRestore;
  }
  if (value.collapsedDimension !== undefined) {
    leaf.collapsedDimension = value.collapsedDimension as TilingLeafNode["collapsedDimension"];
  }
  return leaf;
}

function readNode(value: unknown, depth: number): TilingLayoutNode | null {
  if (depth > STORED_LAYOUT_MAX_DEPTH || !isRecord(value)) {
    return null;
  }
  if (value.kind === "leaf") {
    return readLeaf(value);
  }
  if (value.kind === "split") {
    if (
      typeof value.id !== "string" ||
      (value.axis !== "horizontal" && value.axis !== "vertical") ||
      !isFiniteNumber(value.ratio) ||
      !optionalNumberOk(value.gapPx) ||
      !optionalNumberOk(value.minPaneSizePx) ||
      !optionalNumberOk(value.masterCount) ||
      !optionalOneOf(value.layoutMode, ["dwindle", "master"]) ||
      !optionalOneOf(value.masterOrientation, ["left", "right", "top", "bottom"])
    ) {
      return null;
    }
    const sizing = readSizing(value.sizing);
    if (sizing === null) {
      return null;
    }
    const first: TilingLayoutNode | null = readNode(value.first, depth + 1);
    if (first === null) {
      return null;
    }
    const second: TilingLayoutNode | null = readNode(value.second, depth + 1);
    if (second === null) {
      return null;
    }
    const split: TilingSplitNode = {
      kind: "split",
      id: value.id,
      axis: value.axis,
      ratio: value.ratio,
      first,
      second,
    };
    if (value.gapPx !== undefined) {
      split.gapPx = value.gapPx as number;
    }
    if (value.minPaneSizePx !== undefined) {
      split.minPaneSizePx = value.minPaneSizePx as number;
    }
    if (sizing !== undefined) {
      split.sizing = sizing;
    }
    if (value.layoutMode !== undefined) {
      split.layoutMode = value.layoutMode as TilingSplitNode["layoutMode"];
    }
    if (value.masterCount !== undefined) {
      split.masterCount = value.masterCount as number;
    }
    if (value.masterOrientation !== undefined) {
      split.masterOrientation = value.masterOrientation as TilingSplitNode["masterOrientation"];
    }
    return split;
  }
  if (value.kind === "group") {
    if (
      typeof value.id !== "string" ||
      typeof value.activeMemberId !== "string" ||
      !Array.isArray(value.members) ||
      value.members.length === 0
    ) {
      return null;
    }
    const sizing = readSizing(value.sizing);
    if (sizing === null) {
      return null;
    }
    const members: TilingLeafNode[] = [];
    for (const member of value.members as ReadonlyArray<unknown>) {
      // A group holds leaves only: the set and tree walkers read members as leaves.
      if (!isRecord(member) || member.kind !== "leaf") {
        return null;
      }
      const leaf: TilingLeafNode | null = readLeaf(member);
      if (leaf === null) {
        return null;
      }
      members.push(leaf);
    }
    const group: TilingGroupNode = {
      kind: "group",
      id: value.id,
      members,
      activeMemberId: value.activeMemberId,
    };
    if (sizing !== undefined) {
      group.sizing = sizing;
    }
    return group;
  }
  return null;
}

/**
 * Read an unknown value (parsed JSON) as a layout tree: a copy holding only the
 * known fields, every one type-checked, or `null`. Shape only: tile coverage,
 * ratio range and geometry are the integrity and repair functions' job. Never
 * throws for JSON input; trees deeper than {@link STORED_LAYOUT_MAX_DEPTH} are
 * rejected.
 */
export function readStoredLayoutNode(value: unknown): TilingLayoutNode | null {
  return readNode(value, 1);
}

/** In-memory store, used when no DOM `localStorage` is available. */
export function createMemoryStorage(): TilingLayoutStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key: string): string | null => map.get(key) ?? null,
    setItem: (key: string, value: string): void => {
      map.set(key, value);
    },
    removeItem: (key: string): void => {
      map.delete(key);
    },
  };
}

/** `window.localStorage` when a DOM is present, else `fallback` (or a new memory store). */
export function resolveDefaultStorage(fallback?: TilingLayoutStorage): TilingLayoutStorage {
  if (typeof window !== "undefined" && window.localStorage != null) {
    return window.localStorage;
  }
  return fallback ?? createMemoryStorage();
}

/** The window's inner size, or 1280×800 without a DOM or for a degenerate size. */
export function resolveDefaultContainerSize(): TilingLayoutContainerSize {
  if (typeof window !== "undefined") {
    const width: number = window.innerWidth;
    const height: number = window.innerHeight;
    return {
      containerWidthPx: width > 1 ? width : DEFAULT_CONTAINER_WIDTH_PX,
      containerHeightPx: height > 1 ? height : DEFAULT_CONTAINER_HEIGHT_PX,
    };
  }
  return {
    containerWidthPx: DEFAULT_CONTAINER_WIDTH_PX,
    containerHeightPx: DEFAULT_CONTAINER_HEIGHT_PX,
  };
}
