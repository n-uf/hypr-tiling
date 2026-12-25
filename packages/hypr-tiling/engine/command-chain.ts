/**
 * The requested state: what a host has been asked for and has not answered yet, held until the next commit or the
 * end of the synchronous run, whichever comes first. Commands in one handler read it, so each builds on the state the
 * one before asked for. No React: a host clears it at its commit; the holder clears itself in a microtask (when the
 * call stack is empty).
 *
 * It holds a sparse patch of what a host answers: the layout, the focus, the maximize, the workspace set and what each
 * workspace comes back with. Move mode, the focus history and document focus are read live by their owners and are
 * never held here, so a later live write is never shadowed.
 *
 * Not a mirror of state the component owns: a host may refuse what it was asked, so the patch dies at the commit (the
 * props then win) or at the end of the run. A command after an `await`, or in a later event, reads the committed state.
 *
 * @internal No entry exports this module.
 */

import type { TilingCommandState } from "./command-router";
import type { TilingLayoutNode } from "./types";
import type { TilingWorkspaceMemory } from "./workspace-memory";
import type { TilingWorkspaceSet } from "./workspace-set";

/** Every host has it; the engine compiles without the library that declares it. */
declare const queueMicrotask: (run: () => void) => void;

/** The values a host has been asked for and has not answered; each absent until asked. @internal */
export interface TilingRequestedPatch {
  readonly layout?: TilingLayoutNode;
  readonly focusedLeafId?: string | null;
  readonly maximizedLeafId?: string | null;
  readonly set?: TilingWorkspaceSet;
  readonly memory?: TilingWorkspaceMemory;
}

/** The holder of the requested state. @internal */
export interface TilingRequestedState {
  /** `committed` with the requested values laid over it (the same object when nothing is requested). */
  read(committed: TilingCommandState): TilingCommandState;
  /** Record the values `next` asks for. The first advance after a clear schedules the end-of-run clear. */
  advance(next: TilingCommandState): void;
  /**
   * Record only the values `patch` names: a report of one value pins that value and nothing else. Schedules the
   * end-of-run clear as {@link TilingRequestedState.advance} does.
   */
  request(patch: TilingRequestedPatch): void;
  /** Forget every requested value (a commit, or the end of the run). */
  clear(): void;
  /** The requested values held now (empty when none). */
  patch(): TilingRequestedPatch;
  /**
   * Record `layout` as the layout the renderer last reported to the host. Only a report calls this: a request or an
   * advance names a value the host was asked for, and a command that reports no layout leaves it alone.
   */
  noteReportedLayout(layout: TilingLayoutNode): void;
  /**
   * The layout the renderer last reported, or `null` before the first report. Unlike the requested values it
   * outlives a clear and the end of the run: the idle settle compares it with the layout the host holds, long after
   * the report.
   */
  lastReportedLayout(): TilingLayoutNode | null;
}

/** The requested values of a state: the fields a host answers, nothing read live. @internal */
export function requestedPatchOf(next: TilingCommandState): TilingRequestedPatch {
  return {
    layout: next.layout,
    focusedLeafId: next.focusedLeafId,
    maximizedLeafId: next.maximizedLeafId,
    ...(next.workspaces != null ? { set: next.workspaces.set, memory: next.workspaces.memory } : {}),
  };
}

const EMPTY: TilingRequestedPatch = {};

/**
 * A holder of the requested state. `schedule` runs the end-of-run clear (default `queueMicrotask`); each scheduled
 * clear carries the generation it was scheduled for, so one scheduled before a clear never clears a newer patch.
 * @internal
 */
export function createTilingRequestedState(
  schedule: (run: () => void) => void = queueMicrotask,
): TilingRequestedState {
  let held: TilingRequestedPatch = EMPTY;
  let generation: number = 0;
  let scheduledFor: number = -1;
  let reported: TilingLayoutNode | null = null;
  const clear = (): void => {
    held = EMPTY;
    generation += 1;
  };
  const holder: TilingRequestedState = {
    read(committed: TilingCommandState): TilingCommandState {
      if (held === EMPTY) {
        return committed;
      }
      const workspaces = committed.workspaces;
      return {
        ...committed,
        ...(held.layout !== undefined ? { layout: held.layout } : {}),
        ...(held.focusedLeafId !== undefined ? { focusedLeafId: held.focusedLeafId } : {}),
        ...(held.maximizedLeafId !== undefined ? { maximizedLeafId: held.maximizedLeafId } : {}),
        workspaces:
          workspaces == null
            ? null
            : {
                ...workspaces,
                ...(held.set !== undefined ? { set: held.set } : {}),
                ...(held.memory !== undefined ? { memory: held.memory } : {}),
              },
      };
    },
    advance(next: TilingCommandState): void {
      holder.request(requestedPatchOf(next));
    },
    request(patch: TilingRequestedPatch): void {
      held = { ...held, ...patch };
      if (scheduledFor !== generation) {
        const owner: number = generation;
        scheduledFor = owner;
        schedule((): void => {
          if (generation === owner) {
            clear();
          }
        });
      }
    },
    clear,
    patch: (): TilingRequestedPatch => held,
    noteReportedLayout(layout: TilingLayoutNode): void {
      reported = layout;
    },
    lastReportedLayout: (): TilingLayoutNode | null => reported,
  };
  return holder;
}
