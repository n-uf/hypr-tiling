/**
 * The one wiring from a workspace swipe (and every other switch) to the transition stage: when the stage arms, what
 * it scrubs, when it settles, the band past an end, and the swipe's position through the settle. The set-mode
 * renderer and the page stage (`workspace-page.tsx`) both draw through it, so a swipe looks the same on both.
 *
 * @internal
 */
export * from "./workspace-swipe-stage/cards";
export * from "./workspace-swipe-stage/commit-wait";
export * from "./workspace-swipe-stage/switch-sentinel";
export type * from "./workspace-swipe-stage/types";
export { useWorkspaceSwipeStage } from "./workspace-swipe-stage/use-workspace-swipe-stage";
