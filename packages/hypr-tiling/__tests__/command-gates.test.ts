/**
 * `resolveCommandGates`: the command gates from resolved capabilities and the renderer's mode.
 *
 * No test here restates which capability feeds which gate. The properties are metamorphic: flip one knob of a
 * random interaction and see which gates and which commands move. Agreement with the renderer is in
 * `command-gates-renderer.test.tsx`.
 */
import { describe, expect, it } from "@jest/globals";
import { commandRequiredCapability, isCommandEnabled, resolveCommandGates } from "../engine/commands";
import type { TilingCommandGates } from "../engine/commands";
import { resolveInteractionCapabilities } from "../engine/interaction-capabilities";
import type { TilingCommand, TilingInteractionCapabilities, TilingRendererMode } from "../engine/types";
import { seeded } from "./golden/cases";
import {
  ALL_COMMANDS,
  CAPABILITY_KNOBS,
  mergeInteraction,
  PROP_GATED_KINDS,
  type CapabilityKnob,
} from "./command-gates-fixture";

const MODES: ReadonlyArray<TilingRendererMode> = ["single-layout", "workspace-set"];
const RUNS = 200;

/** A random interaction: each knob on, off, or left to its default. */
function randomInteraction(random: () => number): TilingInteractionCapabilities {
  const parts: TilingInteractionCapabilities[] = [];
  for (const knob of CAPABILITY_KNOBS) {
    const roll: number = random();
    if (roll < 1 / 3) {
      parts.push(knob.on);
    } else if (roll < 2 / 3) {
      parts.push(knob.off);
    }
  }
  return mergeInteraction(parts);
}

function gatesOf(interaction: TilingInteractionCapabilities, mode: TilingRendererMode): TilingCommandGates {
  return resolveCommandGates(resolveInteractionCapabilities(interaction), mode);
}

function changedGates(a: TilingCommandGates, b: TilingCommandGates): ReadonlyArray<keyof TilingCommandGates> {
  return (Object.keys(a) as Array<keyof TilingCommandGates>).filter(
    (key: keyof TilingCommandGates): boolean => a[key] !== b[key],
  );
}

describe("resolveCommandGates", (): void => {
  it("gives every gate a boolean, and nothing else", (): void => {
    const random = seeded(7);
    for (let run = 0; run < RUNS; run += 1) {
      for (const mode of MODES) {
        const gates: TilingCommandGates = gatesOf(randomInteraction(random), mode);
        expect(Object.keys(gates).sort()).toEqual(Object.keys(gatesOf({}, mode)).sort());
        for (const value of Object.values(gates)) {
          expect(typeof value).toBe("boolean");
        }
      }
    }
  });

  it("turns workspace commands off in single-layout mode, for every interaction", (): void => {
    const random = seeded(11);
    for (let run = 0; run < RUNS; run += 1) {
      const interaction: TilingInteractionCapabilities = randomInteraction(random);
      const single: TilingCommandGates = gatesOf(interaction, "single-layout");
      const set: TilingCommandGates = gatesOf(interaction, "workspace-set");
      expect(single.workspacesEnabled).toBe(false);
      // The mode moves that one gate only.
      expect(changedGates(single, set).every((key): boolean => key === "workspacesEnabled")).toBe(true);
    }
  });

  it("flipping one knob moves at most one gate, and only the commands that require it", (): void => {
    const random = seeded(23);
    for (let run = 0; run < RUNS; run += 1) {
      const base: TilingInteractionCapabilities = randomInteraction(random);
      for (const knob of CAPABILITY_KNOBS) {
        for (const mode of MODES) {
          const on: TilingCommandGates = gatesOf(mergeInteraction([base, knob.on]), mode);
          const off: TilingCommandGates = gatesOf(mergeInteraction([base, knob.off]), mode);
          const moved: ReadonlyArray<keyof TilingCommandGates> = changedGates(on, off);
          expect(moved.length).toBeLessThanOrEqual(1);
          for (const command of ALL_COMMANDS) {
            const before: boolean = isCommandEnabled(command, on);
            const after: boolean = isCommandEnabled(command, off);
            // Turning a knob off never turns a command on.
            expect(before || !after).toBe(true);
            if (before !== after) {
              if (command.kind === "group-tab-cycle" || command.kind === "group-tab-jump") {
                // These also run on pane switching (see isCommandEnabled): either gate may be the one that moved.
                expect(["groupingEnabled", "paneSwitchingEnabled"]).toContain(moved[0]);
              } else {
                expect(moved).toEqual([commandRequiredCapability(command)]);
              }
            }
          }
        }
      }
    }
  });

  it("reaches every gate from some knob, and the two cosmetic knobs reach none", (): void => {
    const reached = new Set<keyof TilingCommandGates>();
    const allOn: TilingInteractionCapabilities = mergeInteraction(CAPABILITY_KNOBS.map((knob) => knob.on));
    for (const knob of CAPABILITY_KNOBS) {
      const moved = changedGates(
        gatesOf(allOn, "workspace-set"),
        gatesOf(mergeInteraction([allOn, knob.off]), "workspace-set"),
      );
      for (const key of moved) {
        reached.add(key);
      }
      if (knob.name === "customCursor" || knob.name === "resizeHandlesVisible") {
        expect(moved).toEqual([]);
      }
    }
    expect([...reached].sort()).toEqual(Object.keys(gatesOf({}, "workspace-set")).sort());
  });

  it("every command kind is reachable: all knobs on in a workspace set enable all but the kinds a prop turns on", (): void => {
    const allOn: TilingInteractionCapabilities = mergeInteraction(CAPABILITY_KNOBS.map((knob: CapabilityKnob) => knob.on));
    const gates: TilingCommandGates = gatesOf(allOn, "workspace-set");
    const refused = (given: TilingCommandGates): ReadonlyArray<TilingCommand["kind"]> =>
      ALL_COMMANDS.filter((command: TilingCommand): boolean => !isCommandEnabled(command, given)).map((command) => command.kind);
    expect(refused(gates)).toEqual(PROP_GATED_KINDS);
    expect(refused({ ...gates, hasFitToContent: true, hasDefaultLayout: true })).toEqual([]);
  });
});
