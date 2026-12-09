/**
 * @jest-environment ../../packages/hypr-tiling/node_modules/jest-environment-jsdom
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "@jest/globals";
import * as React from "react";
import { act } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import {
  resolveInteractionCapabilities,
  type TilingCommand,
  type TilingCommandHandle,
  type TilingLayoutNode,
  type TilingMultiSelection,
  type TilingWorkspaceSet,
} from "@n-uf/hypr-tiling";
import { buildSections, HomeShortcuts } from "./shortcuts";
import { createWatchedRef, type WatchedRef } from "./watched-ref";

// The shortcut strip lists every entry, from the prerendered HTML on, and enables one exactly when the renderer's
// handle says its command would change something (`canRun`); it re-reads when the handle tells it to (`subscribe` /
// `version`). Nothing is added or taken away once the page hydrates, so nothing moves. It keeps no reading of its
// own: a source scan below holds the helpers it used to have out.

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
/** The most workspaces the page can hold: one more than `SET` has, so a visitor can add one. */
const MAX_WORKSPACES = 3;
const RESET_LABELS: ReadonlySet<string> = new Set(["Reset workspace", "Reset all"]);
const KEYMAP = resolveInteractionCapabilities({ keyBindings: { bindings: [] } }).keymap;

/** Every entry the strip can show, with the label its chip carries. */
const ALL_ENTRIES = buildSections({
  layout: LAYOUT,
  workspaceSet: SET,
  maxWorkspaces: MAX_WORKSPACES,
  focusedLeafId: "a",
  keymap: KEYMAP,
  canRun: (): boolean => true,
}).flatMap((section) => section.entries);

/** A handle whose answer the test sets, and whose listeners it tells. */
interface HandleDouble extends TilingCommandHandle {
  answer: (command: TilingCommand) => boolean;
  readonly dispatched: TilingCommand[];
  notify: () => void;
  /** How many listeners are subscribed now. */
  listening: () => number;
}

function handleDouble(answer: (command: TilingCommand) => boolean): HandleDouble {
  const listeners: Set<() => void> = new Set<() => void>();
  let version = 0;
  // The handle returns the same object until the selection changes; this double never selects anything.
  const noSelection: TilingMultiSelection = { entries: [], action: null };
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
    multiSelection: (): TilingMultiSelection => noSelection,
    notify: (): void => {
      version += 1;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    listening: (): number => listeners.size,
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

function mountStrip(handle: TilingCommandHandle | null | WatchedRef<TilingCommandHandle | null>): void {
  const commandHandleRef: WatchedRef<TilingCommandHandle | null> =
    handle != null && "watch" in handle ? handle : createWatchedRef<TilingCommandHandle | null>(handle);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act((): void => {
    root!.render(
      React.createElement(HomeShortcuts, {
        commandHandleRef,
        layout: LAYOUT,
        workspaceSet: SET,
        maxWorkspaces: MAX_WORKSPACES,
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

/** The command chips the strip lists, by label in their order (the reset chips aside). */
function listedChips(): ReadonlyArray<string> {
  return buttons()
    .map((button: HTMLButtonElement): string => button.getAttribute("aria-label") ?? "")
    .filter((label: string): boolean => !RESET_LABELS.has(label));
}

/** The command chips that can be pressed, by label (the reset chips aside). */
function commandChips(): ReadonlyArray<string> {
  return buttons()
    .filter((button: HTMLButtonElement): boolean => !button.disabled)
    .map((button: HTMLButtonElement): string => button.getAttribute("aria-label") ?? "")
    .filter((label: string): boolean => !RESET_LABELS.has(label))
    .sort();
}

/** The classes that size a chip's box (not its colours). */
function boxClasses(className: string): string {
  return className
    .split(/\s+/)
    .filter((token: string): boolean =>
      /^(relative|inline-flex|shrink-0|items-center|rounded(-\[[^\]]+\])?|border|px-.+|py-.+|text-\[\d+px\]|leading-.+|font-mono)$/.test(token),
    )
    .sort()
    .join(" ");
}

const noHandle = (): WatchedRef<TilingCommandHandle | null> => createWatchedRef<TilingCommandHandle | null>(null);

const STRIP_PROPS = {
  layout: LAYOUT,
  workspaceSet: SET,
  maxWorkspaces: MAX_WORKSPACES,
  focusedLeafId: "a",
  interaction: { keyBindings: { bindings: [] } },
  onResetCommand: (): void => undefined,
};

function resetsDisabled(): ReadonlyArray<boolean> {
  return buttons()
    .filter((button: HTMLButtonElement): boolean => RESET_LABELS.has(button.getAttribute("aria-label") ?? ""))
    .map((button: HTMLButtonElement): boolean => button.disabled);
}

function chipLabel(entry: { label: string; combo: string }): string {
  return `${entry.label} (${entry.combo})`;
}

/** Every chip label in the order the strip lists them. */
const LISTED: ReadonlyArray<string> = ALL_ENTRIES.map(chipLabel);

describe("the shortcut strip lists every command and enables what canRun allows", (): void => {
  it("nothing runs: every chip is listed and disabled, and both resets are disabled", (): void => {
    mountStrip(handleDouble((): boolean => false));
    expect(listedChips()).toEqual(LISTED);
    expect(commandChips()).toEqual([]);
    expect(resetsDisabled()).toEqual([true, true]);
  });

  it("before the renderer has mounted its handle, every chip is listed and disabled", (): void => {
    mountStrip(null);
    expect(listedChips()).toEqual(LISTED);
    expect(commandChips()).toEqual([]);
    expect(resetsDisabled()).toEqual([true, true]);
  });

  it("the prerendered HTML lists every command, each chip disabled until the page hydrates", (): void => {
    host = document.createElement("div");
    host.innerHTML = renderToString(
      React.createElement(HomeShortcuts, { ...STRIP_PROPS, skin: "mosaic", commandHandleRef: noHandle() }),
    );
    expect(listedChips()).toEqual(LISTED);
    expect(buttons().every((button: HTMLButtonElement): boolean => button.disabled)).toBe(true);
  });

  for (const skin of ["mosaic", "editorial", "canvas"] as const) {
    it(`${skin}: hydrating the prerendered strip moves nothing (the same chips and dividers, in the same order and boxes)`, (): void => {
      host = document.createElement("div");
      document.body.appendChild(host);
      host.innerHTML = renderToString(
        React.createElement(HomeShortcuts, { ...STRIP_PROPS, skin, commandHandleRef: noHandle() }),
      );
      const drawn = (): ReadonlyArray<string> =>
        [...host!.querySelector('[role="group"]')!.children].map(
          (element: Element): string =>
            `${element.tagName} ${element.getAttribute("aria-label") ?? element.textContent} ${boxClasses(element.className)}`,
        );
      const prerendered: ReadonlyArray<string> = drawn();
      const double: HandleDouble = handleDouble((command: TilingCommand): boolean => command.kind !== "restore");
      const recoverable: unknown[] = [];
      act((): void => {
        root = hydrateRoot(
          host!,
          React.createElement(HomeShortcuts, {
            ...STRIP_PROPS,
            skin,
            commandHandleRef: createWatchedRef<TilingCommandHandle | null>(double),
          }),
          {
            onRecoverableError: (error: unknown): void => {
              recoverable.push(error);
            },
          },
        );
      });
      expect(recoverable).toEqual([]);
      expect(commandChips()).toEqual(LISTED.filter((label: string): boolean => !label.startsWith("Restore")).sort());
      expect(drawn()).toEqual(prerendered);
    });
  }

  it("everything runs: every chip is enabled, and both resets are enabled", (): void => {
    mountStrip(handleDouble((): boolean => true));
    expect(listedChips()).toEqual(LISTED);
    expect(commandChips()).toEqual(ALL_ENTRIES.map(chipLabel).sort());
    expect(resetsDisabled()).toEqual([false, false]);
  });

  it("for any answer, every chip stays listed in its place and the enabled ones are exactly those it allows", (): void => {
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
      expect(listedChips()).toEqual(LISTED);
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

  it("a handle that arrives after the strip mounted is read and listened to", (): void => {
    const ref: WatchedRef<TilingCommandHandle | null> = createWatchedRef<TilingCommandHandle | null>(null);
    mountStrip(ref);
    expect(commandChips()).toEqual([]);
    const late: HandleDouble = handleDouble((command: TilingCommand): boolean => command.kind === "restore");
    act((): void => {
      ref.current = late;
    });
    const restore = ALL_ENTRIES.find((entry) => entry.command.kind === "restore")!;
    expect(commandChips()).toEqual([chipLabel(restore)]);
    expect(late.listening()).toBe(1);
    late.answer = (): boolean => false;
    act((): void => late.notify());
    expect(commandChips()).toEqual([]);
  });

  it("a new handle is read and listened to, and the old one is let go, even when both read the same version", (): void => {
    const first: HandleDouble = handleDouble((): boolean => false);
    const ref: WatchedRef<TilingCommandHandle | null> = createWatchedRef<TilingCommandHandle | null>(first);
    mountStrip(ref);
    expect(first.listening()).toBe(1);
    const second: HandleDouble = handleDouble((command: TilingCommand): boolean => command.kind === "restore");
    act((): void => {
      ref.current = second;
    });
    const restore = ALL_ENTRIES.find((entry) => entry.command.kind === "restore")!;
    expect(commandChips()).toEqual([chipLabel(restore)]);
    expect([first.listening(), second.listening()]).toEqual([0, 1]);
    second.answer = (command: TilingCommand): boolean => command.kind === "maximize";
    act((): void => second.notify());
    const maximize = ALL_ENTRIES.find((entry) => entry.command.kind === "maximize")!;
    expect(commandChips()).toEqual([chipLabel(maximize)]);
  });

  it("the handle going away disables every chip and lets it go", (): void => {
    const only: HandleDouble = handleDouble((): boolean => true);
    const ref: WatchedRef<TilingCommandHandle | null> = createWatchedRef<TilingCommandHandle | null>(only);
    mountStrip(ref);
    expect(commandChips().length).toBe(LISTED.length);
    act((): void => {
      ref.current = null;
    });
    expect(listedChips()).toEqual(LISTED);
    expect(commandChips()).toEqual([]);
    expect(resetsDisabled()).toEqual([true, true]);
    expect(only.listening()).toBe(0);
  });

  it("unmounting the strip lets the handle go", (): void => {
    const only: HandleDouble = handleDouble((): boolean => true);
    mountStrip(only);
    expect(only.listening()).toBe(1);
    act((): void => root?.unmount());
    root = null;
    expect(only.listening()).toBe(0);
  });

  it("a key that switches to a workspace the page can never hold is not listed; one for each it can hold is", (): void => {
    const switches = ALL_ENTRIES.filter((entry) => entry.command.kind === "switch-workspace").map(
      (entry) => entry.command,
    );
    expect(switches).toEqual(
      Array.from({ length: MAX_WORKSPACES }, (_, index: number) => ({ kind: "switch-workspace", index: index + 1 })),
    );
  });

  it("a workspace added after the first paint (a saved set, a new tab) adds no chip: the strip does not move", (): void => {
    mountStrip(handleDouble((): boolean => true));
    const combos = (): ReadonlyArray<string> =>
      buttons().map((button: HTMLButtonElement): string => button.textContent ?? "");
    const before: ReadonlyArray<string> = combos();
    const grown: TilingWorkspaceSet = {
      ...SET,
      workspaces: [...SET.workspaces, { id: "w3", name: "Three", layout: leaf("e") }],
    };
    act((): void => {
      root!.render(
        React.createElement(HomeShortcuts, {
          ...STRIP_PROPS,
          workspaceSet: grown,
          skin: "mosaic",
          commandHandleRef: createWatchedRef<TilingCommandHandle | null>(handleDouble((): boolean => true)),
        }),
      );
    });
    expect(combos()).toEqual(before);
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
