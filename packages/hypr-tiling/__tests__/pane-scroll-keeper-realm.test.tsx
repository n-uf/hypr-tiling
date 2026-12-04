/**
 * @jest-environment jsdom
 *
 * The scroll keeper hears scrollers of another window's document: a renderer drawn into an iframe or a popup while
 * its code runs in the opener. Such an element is an `Element` of its own window, so `instanceof Element` (the
 * opener's) is false for it; the keeper reads the node type instead.
 *
 * The keeper runs here on its own, with a root inside a jsdom iframe's document and the scroll box model
 * (helpers/scroll-box-model.ts) installed on the iframe's window. A layout effect rendered before the keeper moves the
 * pane to another slot in the same commit, as the stable pane pool does.
 */
import { afterAll, beforeAll, expect, it } from "@jest/globals";
import * as React from "react";
import { act, render } from "@testing-library/react";
import { PaneScrollKeeper, STABLE_PANE_ATTRIBUTE } from "../react/pane-scroll-keeper";
import { installScrollBoxModel, type ScrollBoxModel } from "./helpers/scroll-box-model";

let frame: HTMLIFrameElement;
let view: Window & typeof globalThis;
let model: ScrollBoxModel;

beforeAll((): void => {
  frame = document.createElement("iframe");
  document.body.appendChild(frame);
  view = frame.contentWindow as Window & typeof globalThis;
  model = installScrollBoxModel(view);
});

afterAll((): void => {
  model.uninstall();
  frame.remove();
});

it("a scroller in an iframe's document keeps its offset through a move", (): void => {
  const doc: Document = view.document;
  const root: HTMLElement = doc.createElement("div");
  const slotA: HTMLElement = doc.createElement("div");
  const slotB: HTMLElement = doc.createElement("div");
  const pane: HTMLElement = doc.createElement("div");
  const scroller: HTMLElement = doc.createElement("article");
  pane.setAttribute(STABLE_PANE_ATTRIBUTE, "a");
  pane.appendChild(scroller);
  slotA.appendChild(pane);
  root.append(slotA, slotB);
  doc.body.appendChild(root);
  // The premise: an element of the iframe's window is no `Element` of this one.
  expect(scroller instanceof Element).toBe(false);

  const rootRef: React.RefObject<HTMLElement | null> = { current: root };
  const relocated: Set<Element> = new Set<Element>();
  const relocatedRef: React.RefObject<Set<Element>> = { current: relocated };
  function Mover({ tick }: { tick: number }): null {
    React.useLayoutEffect((): void => {
      if (tick > 0) {
        slotB.appendChild(pane);
        relocated.add(pane);
      }
    }, [tick]);
    return null;
  }
  function Host({ tick }: { tick: number }): React.ReactElement {
    return (
      <>
        <Mover tick={tick} />
        <PaneScrollKeeper rootRef={rootRef} moveKey={[tick]} relocatedRef={relocatedRef} />
      </>
    );
  }

  const view0 = render(<Host tick={0} />);
  act((): void => {
    model.userScroll(scroller, 400, 0);
  });
  view0.rerender(<Host tick={1} />);
  expect(slotB.contains(scroller)).toBe(true);
  expect(model.read(scroller)).toEqual({ top: 400, left: 0 });
  view0.unmount();
  root.remove();
});
