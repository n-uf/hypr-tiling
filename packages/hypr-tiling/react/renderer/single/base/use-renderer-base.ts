import { useChromeStyles } from "../../chrome-styles";
import type { RendererInputs } from "./renderer-props";
import { type CommandGates, useCommandGates } from "./use-command-gates";
import { type HostReports, useHostReports } from "./use-host-reports";
import { type InteractionSwitches, useInteractionSwitches } from "./use-interaction-switches";
import { type MeasuredSize, useMeasuredSize } from "./use-measured-size";
import { type PaneIdentity, usePaneIdentity } from "./use-pane-identity";
import { type PaneShortReports, usePaneShortReports } from "./use-pane-short-reports";
import { type RendererElements, useRendererElements } from "./use-renderer-elements";
import { type RendererRoot, useRendererRoot } from "./use-renderer-root";
import { type RendererTheme, useRendererTheme } from "./use-renderer-theme";
import { type RequestedLayout, useRequestedLayout } from "./use-requested-layout";
import { type StablePaneSlots, useStablePaneSlots } from "./use-stable-pane-slots";

/** What every later stage of the renderer reads: the host's props and requests, the switches, the size and the elements. */
export interface RendererBase extends RendererInputs {
  readonly requests: RequestedLayout;
  readonly paneShort: PaneShortReports;
  readonly host: HostReports;
  readonly look: RendererTheme;
  readonly identity: PaneIdentity;
  readonly stable: StablePaneSlots;
  readonly gates: CommandGates;
  readonly size: MeasuredSize;
  readonly switches: InteractionSwitches;
  readonly root: RendererRoot;
  readonly elements: RendererElements;
}

export function useRendererBase(inputs: RendererInputs): RendererBase {
  const requests: RequestedLayout = useRequestedLayout(inputs);
  const paneShort: PaneShortReports = usePaneShortReports(inputs);
  const host: HostReports = useHostReports({ ...inputs, requests, paneShort });
  const look: RendererTheme = useRendererTheme(inputs);
  const identity: PaneIdentity = usePaneIdentity(inputs);
  const stable: StablePaneSlots = useStablePaneSlots();
  const gates: CommandGates = useCommandGates(inputs);
  const size: MeasuredSize = useMeasuredSize(inputs);
  const switches: InteractionSwitches = useInteractionSwitches({ ...inputs, gates, size });
  const root: RendererRoot = useRendererRoot({ ...inputs, requests, identity, stable });
  useChromeStyles(root.rootRef, inputs.props.chromeFocusOutline, inputs.props.injectStyles);
  const elements: RendererElements = useRendererElements({ root });
  return { ...inputs, requests, paneShort, host, look, identity, stable, gates, size, switches, root, elements };
}
