/**
 * The engine's types: one import path for every engine module. They live by area in `./types/`, and none names React
 * or the DOM; the ones that do (the tile with its content, the renderer's props) are in `react/types.ts`.
 *
 * A module that a file in `./types/` imports (`swipe-config`, `workspace-spring-load`) imports its types from the area
 * file, not from here, or the two would form a cycle.
 */
export * from "./types/index";
