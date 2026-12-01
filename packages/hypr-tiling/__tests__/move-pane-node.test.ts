/**
 * @jest-environment jsdom
 *
 * The one function that moves a stable pane's node: the browser's keeping move (`moveBefore`) where it exists and both
 * nodes are in the document, else a plain insert. jsdom has no `moveBefore`; `installKeepingMove` stands in for it with
 * the browser's rule (it throws unless both are connected).
 */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { canKeepOnMove, movePaneNode } from "../react/move-pane-node";
import { installKeepingMove, type KeepingMoveRecorder } from "./helpers/keeping-move";

let recorder: KeepingMoveRecorder | null = null;
afterEach((): void => {
  recorder?.uninstall();
  recorder = null;
  document.body.innerHTML = "";
});

function place(): { a: HTMLElement; b: HTMLElement; pane: HTMLElement } {
  document.body.innerHTML = `<div id="a"><div id="pane" data-hpt-pane="x"></div></div><div id="b"></div>`;
  return {
    a: document.getElementById("a") as HTMLElement,
    b: document.getElementById("b") as HTMLElement,
    pane: document.getElementById("pane") as HTMLElement,
  };
}

describe("movePaneNode", (): void => {
  it("without the keeping move, removes and inserts", (): void => {
    const { b, pane } = place();
    expect(canKeepOnMove(b, pane)).toBe(false);
    expect(movePaneNode(b, pane, null)).toBe("reinserted");
    expect(pane.parentElement).toBe(b);
  });

  it("with the keeping move and both nodes connected, keeps it (no remove and insert)", (): void => {
    recorder = installKeepingMove();
    const { b, pane } = place();
    recorder.watch([pane]);
    expect(movePaneNode(b, pane, null)).toBe("kept");
    expect(pane.parentElement).toBe(b);
    expect(recorder.kept).toEqual([pane]);
    expect(recorder.plain).toEqual([]);
  });

  it("keeps the position: before a given sibling", (): void => {
    recorder = installKeepingMove();
    const { b, pane } = place();
    const sibling: HTMLElement = document.createElement("span");
    b.appendChild(sibling);
    expect(movePaneNode(b, pane, sibling)).toBe("kept");
    expect(b.firstChild).toBe(pane);
  });

  it("a node already detached (its container removed first) falls back to an insert", (): void => {
    recorder = installKeepingMove();
    const { a, b, pane } = place();
    a.remove();
    expect(pane.isConnected).toBe(false);
    expect(canKeepOnMove(b, pane)).toBe(false);
    expect(movePaneNode(b, pane, null)).toBe("reinserted");
    expect(pane.parentElement).toBe(b);
  });

  it("a new parent that is not in the document falls back to an insert", (): void => {
    recorder = installKeepingMove();
    const { pane } = place();
    const loose: HTMLElement = document.createElement("div");
    expect(movePaneNode(loose, pane, null)).toBe("reinserted");
    expect(pane.parentElement).toBe(loose);
  });

  it("a keeping move that throws for a reason the check can't see falls back to an insert", (): void => {
    recorder = installKeepingMove();
    const { b, pane } = place();
    const proto = Element.prototype as unknown as { moveBefore: (node: Node, child: Node | null) => void };
    const keeping = proto.moveBefore;
    proto.moveBefore = (): void => {
      throw new DOMException("refused", "HierarchyRequestError");
    };
    const warn = jest.spyOn(console, "warn").mockImplementation((): void => {});
    try {
      expect(movePaneNode(b, pane, null)).toBe("reinserted");
      expect(pane.parentElement).toBe(b);
      // In development the refusal is said, once.
      expect(movePaneNode(b, pane, null)).toBe("reinserted");
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      proto.moveBefore = keeping;
      warn.mockRestore();
    }
  });

  it("never moves a node into itself", (): void => {
    recorder = installKeepingMove();
    const { pane } = place();
    const inner: HTMLElement = document.createElement("div");
    pane.appendChild(inner);
    expect(canKeepOnMove(inner, pane)).toBe(false);
  });
});
