"use client";

import * as React from "react";
import type { TilingSingleLayoutRendererProps } from "./renderer/inner-renderer-props";
import { TilingRendererComponent } from "./renderer/single/single-layout-renderer";
import { isWorkspaceSetProps } from "./renderer/workspace-set/set-props";
import { TilingWorkspaceSetRendererComponent } from "./renderer/workspace-set/workspace-set-renderer";
import type { TilingCommandHandle, TilingRendererModeProps, TilingRendererObservabilityProps } from "./types";

export {
  resolveDragPresentation,
  resolveInitialPaneContentVisible,
  resolvePaneBodyRenderMode,
} from "../engine/drag-presentation";
export {
  DEFAULT_TILING_LAYOUT_CONFIG,
  TILING_OBSERVABILITY_COLOR_DEFAULTS,
  TILING_OBSERVABILITY_COLOR_ENABLE_DEFAULTS,
} from "./renderer/defaults";
export { dragCursorToneClassName } from "./renderer/drag-cursor-overlay";
export { readDragHit } from "./renderer/drag-hit-read";
export { nextDragHitSession } from "./renderer/drag-hit-session";
export type * from "./renderer/drag-hit-types";
export { measureDragPartGeometry } from "./renderer/drag-part-geometry";
export { resolveRearmHandle } from "./renderer/drag-pointer";
export { DRAG_SPINE_ATTRIBUTE } from "./renderer/drag-spine-attribute";
export { railScrollOffsetOf, type SpineEdgeZone } from "./renderer/drag-spine-rail";
export { resolveLeafDropPreview, resolveLeafDropPreviewForMode } from "./renderer/drop-preview";
export { headerControlClasses, refusedControlClasses } from "./renderer/header-control-classes";
export * from "./renderer/is-leaf-node";
export {
  DEFAULT_DRAG_ANIMATION_SPEED_PERCENT,
  DRAG_ANIMATION_SPEED_MAX_PERCENT,
  DRAG_ANIMATION_SPEED_MIN_PERCENT,
  resolveLeafMotionOmega,
  usePrefersReducedMotion,
} from "./renderer/motion-settings";
export {
  resolvePaneIdentityMode,
  restingRetainedPaneEntry,
  type StablePaneEntry,
  type TilingRetainedPane,
} from "./renderer/pane-identity";
export * from "./renderer/pane-seat";
export { resolveSplitDividerRenderMode } from "./renderer/split-divider";
export {
  resolveWorkspaceSeatCensus,
  workspaceSetIssueFingerprint,
  type TilingWorkspaceSeatCensus,
} from "./renderer/workspace-set/seat-census";

/** The single-layout renderer, typed to also accept the observability props. */
const TilingSingleLayoutRenderer =
  TilingRendererComponent as React.ForwardRefExoticComponent<
    TilingSingleLayoutRendererProps & React.RefAttributes<TilingCommandHandle>
  >;

/**
 * Draws a workspace set or a single layout, by the props given. A named function of its own, not an argument of
 * `forwardRef`: the hooks lint checks a file only when it finds a component or hook declared at its top level.
 */
const RenderByMode = function TilingRenderer(
  props: TilingRendererModeProps & TilingRendererObservabilityProps,
  ref: React.ForwardedRef<TilingCommandHandle>,
): React.ReactElement {
  if (isWorkspaceSetProps(props)) {
    return (
      <TilingWorkspaceSetRendererComponent
        {...props}
        TilingSingleLayoutRenderer={TilingSingleLayoutRenderer}
        ref={ref}
      />
    );
  }
  return <TilingSingleLayoutRenderer {...props} ref={ref} />;
};

const TilingRendererModeSwitch = React.forwardRef<
  TilingCommandHandle,
  TilingRendererModeProps & TilingRendererObservabilityProps
>(RenderByMode);

/**
 * The controlled tiling renderer — the single component a consumer mounts.
 * Accepts either a controlled `layout` ({@link TilingRendererProps}) or a
 * controlled workspace set ({@link TilingRendererWorkspaceSetProps}); the
 * two are discriminated by the presence of `workspaces`. The public prop
 * surface is the curated, debug-free contract. The underlying component also
 * accepts the devtools-tier `TilingRendererObservabilityProps`; that widened
 * view is exported as `TilingRenderer` from `@n-uf/hypr-tiling/devtools` for
 * the observability panel.
 */
export const TilingRenderer =
  TilingRendererModeSwitch as React.ForwardRefExoticComponent<
    TilingRendererModeProps & React.RefAttributes<TilingCommandHandle>
  >;

/**
 * The observability-instrumented view of {@link TilingRenderer}: the SAME
 * component, typed to also accept {@link TilingRendererObservabilityProps} (the
 * drag/drop observability overlays, hit-zone visualizations, and telemetry
 * feeds). Exported through `@n-uf/hypr-tiling/devtools` for the observability
 * panel; consumers use the clean `.` renderer instead.
 */
export const TilingRendererWithObservability =
  TilingRendererModeSwitch as React.ForwardRefExoticComponent<
    TilingRendererModeProps &
      TilingRendererObservabilityProps &
      React.RefAttributes<TilingCommandHandle>
  >;
