/**
 * Thin persistence adapter around the engine's first-class integrity APIs.
 * Implementation lives under `./persisted-layout/`.
 */
export type { TilingLayoutContainerSize, TilingLayoutStorage } from "./types";
export * from "./persisted-layout/types";
export * from "./persisted-layout/adapter";
