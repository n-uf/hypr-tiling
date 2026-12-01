/**
 * @jest-environment ../../packages/hypr-tiling/node_modules/jest-environment-jsdom
 */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type {
  TilingCommandGates,
  TilingCommandHandle,
  TilingLayoutNode,
  TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";

// The shortcut strip takes its gates from the library (`resolveCommandGates`), not from a copy of the mapping.
// With the function forced to say "everything off", the strip shows no command chip; the two reset chips are the
// site's own and stay.

let mockGates: TilingCommandGates | null = null;

jest.mock("@n-uf/hypr-tiling", () => {
  const actual = jest.requireActual<typeof import("@n-uf/hypr-tiling")>("@n-uf/hypr-tiling");
  return {
    ...actual,
    resolveCommandGates: (...args: Parameters<typeof actual.resolveCommandGates>): TilingCommandGates =>
      mockGates ?? actual.resolveCommandGates(...args),
  };
});

// Imported after the mock is registered.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { HomeShortcuts } = require("./shortcuts") as typeof import("./shortcuts");

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const leaf = (id: string) => ({ kind: "leaf" as const, id, tileId: `t${id}` });
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: leaf("a"),
  second: { kind: "split", id: "col", axis: "vertical", ratio: 0.5, first: leaf("b"), second: leaf("c") },
};
const SET: TilingWorkspaceSet = {
  activeId: "w1",
  workspaces: [
    { id: "w1", name: "One", layout: LAYOUT },
    { id: "w2", name: "Two", layout: leaf("d") },
  ],
};
const ALL_OFF: TilingCommandGates = {
  maximizeEnabled: false,
  paneSwitchingEnabled: false,
  focusEnabled: false,
  rearrangeEnabled: false,
  sizingEnabled: false,
  acquireSpaceEnabled: false,
  collapseEnabled: false,
  resizeEnabled: false,
  layoutEnabled: false,
  groupingEnabled: false,
  workspacesEnabled: false,
};
const RESET_LABELS: ReadonlySet<string> = new Set(["Reset workspace", "Reset all"]);

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach((): void => {
  act((): void => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  mockGates = null;
});

/** The command chips the strip shows (its buttons other than the two reset chips). */
function commandChips(): ReadonlyArray<string> {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act((): void => {
    root!.render(
      React.createElement(HomeShortcuts, {
        commandHandleRef: React.createRef<TilingCommandHandle>(),
        layout: LAYOUT,
        workspaceSet: SET,
        focusedLeafId: "a",
        maximizedLeafId: null,
        interaction: { keyBindings: { bindings: [] } },
        skin: "mosaic",
        resetWorkspaceDisabled: false,
        resetAllDisabled: false,
        onResetCommand: (): void => undefined,
      }),
    );
  });
  return [...host.querySelectorAll("button")]
    .map((button: HTMLButtonElement): string => button.getAttribute("aria-label") ?? "")
    .filter((label: string): boolean => !RESET_LABELS.has(label));
}

describe("the shortcut strip's gates come from resolveCommandGates", (): void => {
  it("control: with the library's gates the strip shows command chips", (): void => {
    expect(commandChips().length).toBeGreaterThan(0);
  });

  it("with the function saying everything is off, the strip shows no command chip", (): void => {
    mockGates = ALL_OFF;
    expect(commandChips()).toEqual([]);
  });
});
