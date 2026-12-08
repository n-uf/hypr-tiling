/**
 * @jest-environment jsdom
 *
 * The words for a pane that comes up short: `defaultPaneShortLabel` is the line the renderer shows, and
 * `statusContainer` is where the status line goes.
 *
 * - W1, words: for each expand that comes up short (opened smaller, refused) along each dimension, with a title, an
 *   empty title (told as `null`) and a blank one, the shown text without a label is `defaultPaneShortLabel(event,
 *   title)`; a drop's sentence is checked on the export. Floors: 20 per sentence branch, 10 each for empty and blank
 *   titles.
 * - W2, container: with a `statusContainer` the status element is its child, has no inline style and stays mounted
 *   while empty; without one it is inside the renderer, placed by the pane; switching the container at run time moves
 *   it; the words are in exactly one `role="status"` element. Floors: 10 each, 5 switches.
 * - W3, life: two equal reports in a row replace the words' node twice (a live region hears both); the words clear at
 *   the next `pointerdown`, the next `keydown`, and after `TILING_PANE_SHORT_MESSAGE_MS`. Floor: 10 each.
 *
 * Red controls (`scripts/status-line-mutants.mjs`): the node kept when the words are equal (W3); the absolute
 * placement kept in the host's container (W2); the line made by another function than the export (W1).
 */
import { describe, expect, it, jest } from "@jest/globals";
import { act } from "@testing-library/react";
import { defaultPaneShortLabel, TILING_PANE_SHORT_MESSAGE_MS } from "../engine/pane-short";
import { setLeafCollapsed } from "../engine/state";
import type { TilingLayoutNode, TilingLeafNode, TilingPaneShortEvent, TilingTile } from "../engine/types";
import { installProbeDom, resizeContainer } from "./helpers/probe-dom";
import { mountProbe, QUIET, type Probe } from "./helpers/probe-host";

installProbeDom();

const BAR = 28;
const CONFIG = { gapPx: 0, handleSizePx: 0, minPaneSizePx: 96, collapsedExtentPx: BAR };
const leaf = (id: string): TilingLeafNode => ({ kind: "leaf", id, tileId: id });
const INTERACTION = { ...QUIET, paneTitleBarControls: { collapse: true } };

/**
 * A (collapsed to its bar) then B then C along `axis`. Roomy (A's divider at a third): at 250 px A opens cramped.
 * Tight (A's divider at 5 %): at 70 px the stored layout gives A no more than its bar and B and C have nothing to
 * spare, so the expand is refused and A stays collapsed.
 */
function stack(axis: "horizontal" | "vertical", tight: boolean): TilingLayoutNode {
  return setLeafCollapsed(
    { kind: "split", id: "s0", axis, ratio: tight ? 0.05 : 1 / 3, first: leaf("A"), second: { kind: "split", id: "s1", axis, ratio: 0.5, first: leaf("B"), second: leaf("C") } },
    "A",
    true,
    BAR,
  );
}

function tiles(title: string): TilingTile[] {
  return [
    { id: "A", title },
    { id: "B", title: "Editor" },
    { id: "C", title: "Notes" },
  ];
}

function shortEvents(probe: Probe, into: TilingPaneShortEvent[]): void {
  probe.setProps({ onPaneShort: (event: TilingPaneShortEvent): void => void into.push(event) });
}

function statusElements(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="status"]')];
}

function wordsElements(): HTMLElement[] {
  return statusElements().filter((element: HTMLElement): boolean => (element.textContent ?? "").trim() !== "");
}

function expandA(probe: Probe): void {
  probe.dispatch({ kind: "set-collapsed", leafId: "A", collapsed: false });
}

/** A roomy stack at `size` (A opens cramped), or with `size` under 100 a tight one (the expand is refused). */
function scene(axis: "horizontal" | "vertical", size: number, title: string, statusContainer?: HTMLElement): Probe {
  resizeContainer(axis === "horizontal" ? size : 800, axis === "vertical" ? size : 800);
  return mountProbe({
    layout: stack(axis, size < 100),
    tiles: tiles(title),
    config: CONFIG,
    interaction: INTERACTION,
    builtInTile: true,
    props: statusContainer != null ? { statusContainer } : {},
  });
}

describe("W1, the shown words are defaultPaneShortLabel's", (): void => {
  it("for each expand branch, dimension and title", (): void => {
    const branches = new Map<string, number>();
    const titles = { empty: 0, blank: 0, text: 0 };
    for (let n = 0; n < 48; n += 1) {
      const axis = n % 2 === 0 ? "vertical" : "horizontal";
      const opens: boolean = Math.floor(n / 2) % 2 === 0;
      const title: string = ["Logs", "", "   "][Math.floor(n / 4) % 3];
      const probe: Probe = scene(axis, opens ? 250 + (n % 5) : 70 + (n % 3), title);
      const events: TilingPaneShortEvent[] = [];
      shortEvents(probe, events);
      expandA(probe);
      expect({ n, reports: events.length }).toEqual({ n, reports: 1 });
      const event: TilingPaneShortEvent = events[0];
      const told: string | null = title.trim() === "" ? null : title;
      const shown: string = wordsElements()
        .map((element: HTMLElement): string => element.textContent ?? "")
        .join("");
      expect({ n, shown }).toEqual({ n, shown: defaultPaneShortLabel(event, told) });
      branches.set(`${event.cause}:${String(event.applied)}`, (branches.get(`${event.cause}:${String(event.applied)}`) ?? 0) + 1);
      if (title === "") titles.empty += 1;
      else if (title.trim() === "") titles.blank += 1;
      else titles.text += 1;
      probe.unmount();
    }
    expect(branches.get("expand:true") ?? 0).toBeGreaterThanOrEqual(20);
    expect(branches.get("expand:false") ?? 0).toBeGreaterThanOrEqual(20);
    expect(titles.empty).toBeGreaterThanOrEqual(10);
    expect(titles.blank).toBeGreaterThanOrEqual(10);
  });

  it("the drop's sentence, on the export", (): void => {
    for (let n = 0; n < 20; n += 1) {
      const dimension = n % 2 === 0 ? "width" : "height";
      const title: string | null = n % 4 < 2 ? "Logs" : null;
      const event: TilingPaneShortEvent = {
        cause: "drop",
        leafId: "A",
        applied: n % 3 === 0,
        short: { code: "fit", pane: "A", dimension, needs: 120, gets: 40 + n },
      };
      expect(defaultPaneShortLabel(event, title)).toBe(`Not enough ${dimension} for ${title ?? "this pane"} here.`);
    }
  });
});

describe("W2, the status line in the host's element", (): void => {
  it("with a container: its child, no inline style, mounted while empty, the words in one status element", (): void => {
    for (let n = 0; n < 10; n += 1) {
      const host: HTMLElement = document.createElement("footer");
      document.body.appendChild(host);
      const probe: Probe = scene("vertical", 250, "Logs", host);
      const line: HTMLElement | null = host.querySelector<HTMLElement>(':scope > [role="status"]');
      expect(line).not.toBeNull();
      expect(line!.getAttribute("style")).toBeNull();
      expect(line!.textContent).toBe("");
      expect(statusElements()).toEqual([line]);
      expandA(probe);
      expect(host.querySelector<HTMLElement>(':scope > [role="status"]')).toBe(line);
      expect(line!.getAttribute("style")).toBeNull();
      expect(wordsElements()).toEqual([line]);
      probe.unmount();
      host.remove();
    }
  });

  it("without one: inside the renderer, placed by the pane, the words in one status element", (): void => {
    for (let n = 0; n < 10; n += 1) {
      const probe: Probe = scene("vertical", 250, "Logs");
      const line: HTMLElement | null = probe.container.querySelector<HTMLElement>('[role="status"]');
      expect(line).not.toBeNull();
      expect(line!.style.position).toBe("absolute");
      expandA(probe);
      expect(wordsElements()).toEqual([line]);
      expect(line!.style.position).toBe("absolute");
      probe.unmount();
    }
  });

  it("switching the container at run time moves the line", (): void => {
    for (let n = 0; n < 5; n += 1) {
      const first: HTMLElement = document.createElement("footer");
      const second: HTMLElement = document.createElement("aside");
      document.body.append(first, second);
      const probe: Probe = scene("vertical", 250, "Logs", first);
      expect(first.querySelector('[role="status"]')).not.toBeNull();
      probe.setProps({ statusContainer: (): HTMLElement => second });
      expect(first.querySelector('[role="status"]')).toBeNull();
      expect(second.querySelector(':scope > [role="status"]')).not.toBeNull();
      probe.setProps({ statusContainer: null });
      expect(second.querySelector('[role="status"]')).toBeNull();
      expect(probe.container.querySelector('[role="status"]')).not.toBeNull();
      expect(statusElements().length).toBe(1);
      probe.unmount();
      first.remove();
      second.remove();
    }
  });
});

describe("W3, the life of the words", (): void => {
  it("two equal reports replace the words' node twice; a press, a key or the time clears them", (): void => {
    jest.useFakeTimers();
    try {
      for (let n = 0; n < 10; n += 1) {
        const host: HTMLElement | undefined = n % 2 === 0 ? document.createElement("footer") : undefined;
        if (host != null) document.body.appendChild(host);
        const probe: Probe = scene("vertical", 70, "Logs", host);
        const line: HTMLElement = statusElements()[0];
        let added = 0;
        const observer = new MutationObserver((records: MutationRecord[]): void => {
          for (const record of records) added += record.addedNodes.length;
        });
        observer.observe(line, { childList: true, subtree: true });
        expandA(probe);
        const firstWords: Element | null = line.querySelector("span:last-of-type");
        expandA(probe);
        const secondWords: Element | null = line.querySelector("span:last-of-type");
        act((): void => {
          jest.advanceTimersByTime(0);
        });
        for (const record of observer.takeRecords()) added += record.addedNodes.length;
        observer.disconnect();
        expect({ n, sameText: firstWords?.textContent === secondWords?.textContent }).toEqual({ n, sameText: true });
        expect({ n, replaced: firstWords !== secondWords }).toEqual({ n, replaced: true });
        expect(added).toBeGreaterThanOrEqual(2);
        // Cleared by a press, a key, or the time.
        const end: "pointerdown" | "keydown" | "time" = (["pointerdown", "keydown", "time"] as const)[n % 3];
        act((): void => {
          if (end === "pointerdown") document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
          else if (end === "keydown") document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
          else jest.advanceTimersByTime(TILING_PANE_SHORT_MESSAGE_MS + 10);
        });
        expect({ n, end, words: wordsElements().length }).toEqual({ n, end, words: 0 });
        probe.unmount();
        host?.remove();
      }
      for (const end of ["pointerdown", "keydown", "time"] as const) {
        // Each end is met 10 times over the three runs below.
        for (let n = 0; n < 10; n += 1) {
          const probe: Probe = scene("vertical", 70, "Logs");
          expandA(probe);
          expect(wordsElements().length).toBe(1);
          act((): void => {
            if (end === "pointerdown") document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
            else if (end === "keydown") document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
            else jest.advanceTimersByTime(TILING_PANE_SHORT_MESSAGE_MS + 10);
          });
          expect({ end, n, words: wordsElements().length }).toEqual({ end, n, words: 0 });
          probe.unmount();
        }
      }
    } finally {
      jest.useRealTimers();
    }
  });
});
