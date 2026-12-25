import * as React from "react";
import { resolveCommandGates, type TilingCommandGates } from "../../../../engine/commands";
import { type ResolvedTilingInteractionCapabilities, resolveInteractionCapabilities } from "../../../types";
import { resolveLeafMotionOmega } from "../../motion-settings";
import type { RendererInputs } from "./renderer-props";

/** The resolved interaction capabilities and the command gates they give. */
export interface CommandGates {
  readonly projectedOverlayBackgroundAlphaSafe: number;
  readonly leafMotionOmega: number;
  readonly interactionCapabilities: ResolvedTilingInteractionCapabilities;
  readonly commandGates: TilingCommandGates;
}

export function useCommandGates(stage: RendererInputs): CommandGates {
  const {
    props: {
      interaction, fitToContent, defaultLayout, projectedOverlayBackgroundAlpha, survivorReflowSpeedPercent,
      workspaceCommandsEnabled,
    },
  } = stage;
  const projectedOverlayBackgroundAlphaSafe: number = Math.min(
    Math.max(projectedOverlayBackgroundAlpha, 0),
    1,
  );
  // Every layout change (open, close, swap, move, maximize, a drag's reflow
  // and drop) glides on the leaf-motion settle at the tempo
  // `survivorReflowSpeedPercent` maps to; the master gate makes the leaves snap.
  const leafMotionOmega: number = resolveLeafMotionOmega(
    survivorReflowSpeedPercent,
  );
  const interactionCapabilities: ResolvedTilingInteractionCapabilities =
    React.useMemo(
      (): ResolvedTilingInteractionCapabilities =>
        resolveInteractionCapabilities(interaction),
      [interaction],
    );
  // The command gates, from the same function a host calls
  // (`resolveCommandGates`). Both the keyboard path and the imperative
  // `dispatch` consult them, so a command whose capability is off stays a safe
  // no-op. The capability switches below read them too. Kept by value: equal
  // gates are the same object, so a host passing an inline `interaction` does
  // not make a new `dispatchCommand` (and new listeners) on every render. The
  // two gates that are props, not capabilities, are added here: whether there
  // is a `fitToContent`, and (single layout only) a `defaultLayout`.
  const hasFitToContent: boolean = fitToContent != null;
  const hasDefaultLayout: boolean = defaultLayout != null && !workspaceCommandsEnabled;
  const resolvedCommandGates: TilingCommandGates = resolveCommandGates(
    interactionCapabilities,
    workspaceCommandsEnabled ? "workspace-set" : "single-layout",
  );
  const commandGates: TilingCommandGates = React.useMemo(
    (): TilingCommandGates => ({ ...resolvedCommandGates, hasFitToContent, hasDefaultLayout }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the thirteen values, so equal gates keep one identity
    [
      hasFitToContent,
      hasDefaultLayout,
      resolvedCommandGates.maximizeEnabled,
      resolvedCommandGates.paneSwitchingEnabled,
      resolvedCommandGates.focusEnabled,
      resolvedCommandGates.rearrangeEnabled,
      resolvedCommandGates.sizingEnabled,
      resolvedCommandGates.acquireSpaceEnabled,
      resolvedCommandGates.collapseEnabled,
      resolvedCommandGates.resizeEnabled,
      resolvedCommandGates.layoutEnabled,
      resolvedCommandGates.groupingEnabled,
      resolvedCommandGates.workspacesEnabled,
    ],
  );
  return { projectedOverlayBackgroundAlphaSafe, leafMotionOmega, interactionCapabilities, commandGates };
}
