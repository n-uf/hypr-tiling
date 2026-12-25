/**
 * Minimal synchronous key/value store, structurally compatible with the Web
 * `Storage` API (`window.localStorage` / `sessionStorage`). Supply a custom
 * implementation for tests, SSR, or a non-`localStorage` backend.
 */
export interface TilingLayoutStorage {
  /** Read the serialized layout tree stored under `key`, or `null` if absent. */
  getItem(key: string): string | null;
  /** Write the serialized layout tree `value` under `key`. */
  setItem(key: string, value: string): void;
  /** Remove any serialized layout tree stored under `key`. */
  removeItem(key: string): void;
}

/** Container geometry for the integrity/repair pass performed on load/commit. */
export interface TilingLayoutContainerSize {
  /** Root container width in CSS pixels. */
  containerWidthPx: number;
  /** Root container height in CSS pixels. */
  containerHeightPx: number;
}
