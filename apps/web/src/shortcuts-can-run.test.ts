/**
 * @jest-environment ../../packages/hypr-tiling/node_modules/jest-environment-jsdom
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  resolveInteractionCapabilities,
  type TilingCommand,
  type TilingCommandHandle,
  type TilingLayoutNode,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";
import { buildSections, HomeShortcuts } from "./shortcuts";

// The shortcut strip shows an entry exactly when the renderer's handle says its command would change something
// (`canRun`), and re-reads when the handle tells it to (`subscribe` / `version`). It keeps no reading of its own:
// a source scan below holds the helpers it used to have out.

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
const RESET_LABELS: ReadonlySet<string> = new Set(["Reset workspace", "Reset all"]);
const KEYMAP = resolveInteractionCapabilities({ keyBindings: { bindings: [] } }).keymap;

/** Every entry the strip can show, with the label its chip carries. */
const ALL_ENTRIES = buildSections({
  layout: LAYOUT,
  workspaceSet: SET,
  focusedLeafId: "a",
  keymap: KEYMAP,
  canRun: (): boolean => true,
}).flatMap((section) => section.entries);

/** A handle whose answer the test sets, and whose listeners it tells. */
interface HandleDouble extends TilingCommandHandle {
  answer: (command: TilingCommand) => boolean;
  readonly dispatched: TilingCommand[];
  notify: () => void;
}

function handleDouble(answer: (command: TilingCommand) => boolean): HandleDouble {
  const listeners: Set<() => void> = new Set<() => void>();
  let version = 0;
  const double: HandleDouble = {
    answer,
    dispatched: [],
    dispatch: (command: TilingCommand): void => {
      double.dispatched.push(command);
    },
    canRun: (command: TilingCommand): boolean => double.answer(command),
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    version: (): number => version,
    notify: (): void => {
      version += 1;
      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
  return double;
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach((): void => {
  act((): void => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function mountStrip(handle: TilingCommandHandle | null): void {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act((): void => {
    root!.render(
      React.createElement(HomeShortcuts, {
        commandHandleRef: { current: handle },
        layout: LAYOUT,
        workspaceSet: SET,
        focusedLeafId: "a",
        interaction: { keyBindings: { bindings: [] } },
        skin: "mosaic",
        onResetCommand: (): void => undefined,
      }),
    );
  });
}

function buttons(): HTMLButtonElement[] {
  return [...host!.querySelectorAll("button")];
}

/** The command chips the strip shows, by label (the reset chips aside). */
function commandChips(): ReadonlyArray<string> {
  return buttons()
    .map((button: HTMLButtonElement): string => button.getAttribute("aria-label") ?? "")
    .filter((label: string): boolean => !RESET_LABELS.has(label))
    .sort();
}

function resetsDisabled(): ReadonlyArray<boolean> {
  return buttons()
    .filter((button: HTMLButtonElement): boolean => RESET_LABELS.has(button.getAttribute("aria-label") ?? ""))
    .map((button: HTMLButtonElement): boolean => button.disabled);
}

function chipLabel(entry: { label: string; combo: string }): string {
  return `${entry.label} (${entry.combo})`;
}

describe("the shortcut strip shows what canRun allows", (): void => {
  it("nothing runs: no command chip, and both resets are disabled", (): void => {
    mountStrip(handleDouble((): boolean => false));
    expect(commandChips()).toEqual([]);
    expect(resetsDisabled()).toEqual([true, true]);
  });

  it("before the renderer has mounted its handle, nothing shows", (): void => {
    mountStrip(null);
    expect(commandChips()).toEqual([]);
    expect(resetsDisabled()).toEqual([true, true]);
  });

  it("everything runs: every entry shows, and both resets are enabled", (): void => {
    mountStrip(handleDouble((): boolean => true));
    expect(commandChips()).toEqual(ALL_ENTRIES.map(chipLabel).sort());
    expect(resetsDisabled()).toEqual([false, false]);
  });

  it("for any answer, the chips are exactly the entries whose command it allows", (): void => {
    let seed = 7;
    const random = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let run = 0; run < 20; run += 1) {
      const allowed: Set<string> = new Set(
        ALL_ENTRIES.filter((): boolean => random() < 0.5).map((entry) => JSON.stringify(entry.command)),
      );
      mountStrip(handleDouble((command: TilingCommand): boolean => allowed.has(JSON.stringify(command))));
      const expected: ReadonlyArray<string> = ALL_ENTRIES.filter((entry) => allowed.has(JSON.stringify(entry.command)))
        .map(chipLabel)
        .sort();
      expect(commandChips()).toEqual(expected);
      act((): void => root?.unmount());
      host?.remove();
    }
  });

  it("re-reads when the handle tells it, and a chip dispatches its own command", (): void => {
    const double: HandleDouble = handleDouble((): boolean => false);
    mountStrip(double);
    expect(commandChips()).toEqual([]);
    double.answer = (command: TilingCommand): boolean => command.kind === "restore";
    act((): void => double.notify());
    const restore = ALL_ENTRIES.find((entry) => entry.command.kind === "restore")!;
    expect(commandChips()).toEqual([chipLabel(restore)]);
    act((): void => {
      buttons()
        .find((button: HTMLButtonElement): boolean => button.getAttribute("aria-label") === chipLabel(restore))!
        .click();
    });
    expect(double.dispatched).toEqual([{ kind: "restore" }]);
  });

  it("the maximize chip asks for `maximize`, which runs nothing once the pane is maximized", (): void => {
    expect(ALL_ENTRIES.find((entry) => entry.id === "maximize")?.command).toEqual({ kind: "maximize" });
  });
});

describe("the strip keeps no reading of its own", (): void => {
  it("its source names none of the helpers that used to decide what shows", (): void => {
    const source: string = readFileSync(join(__dirname, "shortcuts.tsx"), "utf8");
    const forbidden: ReadonlyArray<string> = [
      "isCommandEnabled",
      "resolveCommandGates",
      "neighborLeafId",
      "hasMultiplePanes",
      "directionExists",
      "workspaceBindingVisible",
      "isVisible",
      "maximizedLeafId",
    ];
    expect(forbidden.filter((name: string): boolean => source.includes(name))).toEqual([]);
  });
});
