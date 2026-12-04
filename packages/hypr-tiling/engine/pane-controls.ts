/**
 * The pane title-bar controls as commands: each control of a pane's title bar is one {@link TilingCommand} for that
 * pane, so a press does what dispatching the command does (the same refusals, reports and chaining), and whether a
 * press would change anything is `canRun` of the same command. The default tile and a custom `renderTile`'s
 * callbacks both dispatch what this returns.
 *
 * @internal No entry exports this module.
 */

import type { TilingCommand, TilingFocusDirection, TilingTitleBarSizingMode } from "./types";

/** One control of a pane's title bar. @internal */
export type TilingPaneControl =
  | { readonly kind: "maximize" }
  | { readonly kind: "collapse" }
  | { readonly kind: "sizing"; readonly mode: TilingTitleBarSizingMode }
  | { readonly kind: "acquire-space"; readonly direction: TilingFocusDirection };

/** The command a press of `control` on the pane `leafId` dispatches. @internal */
export function paneControlCommand(leafId: string, control: TilingPaneControl): TilingCommand {
  switch (control.kind) {
    case "maximize":
      return { kind: "toggle-maximize", leafId };
    case "collapse":
      return { kind: "toggle-collapse", leafId };
    case "sizing":
      return { kind: "set-sizing", leafId, mode: control.mode };
    case "acquire-space":
      return { kind: "acquire-space", leafId, direction: control.direction };
  }
}
