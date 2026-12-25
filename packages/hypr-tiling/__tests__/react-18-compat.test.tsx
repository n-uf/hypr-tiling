/**
 * @jest-environment jsdom
 * @jest-environment-options {"customExportConditions": ["node", "node-addons"]}
 *
 * The library on React 18.3, for real: `react` and `react-dom` are React 18 in this file, for the library and for
 * React's own packages. React 18 has no `<style precedence>` hoisting, drops an `inert={true}` prop and calls no ref
 * cleanup, and says so on `console.error` in development, so every test here also demands a silent console. (The `node`
 * export condition gives the Node build of `react-dom/server`, which jsdom alone cannot load.)
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import * as React from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { swapLeafTiles } from "../engine/state";
import type { TilingWorkspaceSet } from "../engine/workspace-set";
import { StyledCheckbox } from "../react/devtools/controls";
import { useMountedStyles } from "../react/mounted-styles";
import { TILING_THEMES, type TilingTheme } from "../react/theme";
import { TilingRenderer } from "../react/tiling-renderer";
import { TilingDragHandle } from "../react/tiling-pane-primitives";
import type { TilingLayoutNode, TilingTile } from "../react/types";
import { TilingLinearView } from "../react/workspace-page";
import { WorkspaceCard } from "../react/workspace-transition/swipe-cards";
import { installProbeDom, resizeContainer } from "./helpers/probe-dom";

jest.mock("react", () => jest.requireActual("react-18"));
jest.mock("react-dom", () => jest.requireActual("react-dom-18"));
jest.mock("react-dom/client", () => jest.requireActual("react-dom-18/client"));
jest.mock("react-dom/server", () => jest.requireActual("react-dom-18/server"));

installProbeDom();

const STYLE_IDS: ReadonlyArray<string> = [
  "hypr-tiling",
  "hypr-tiling-chrome-structure",
  "hypr-tiling-chrome-cursor",
  "hypr-tiling-chrome-focus",
];
const TILES: ReadonlyArray<TilingTile> = [
  { id: "a", title: "alpha", accent: "amber", rows: ["row a"] },
  { id: "b", title: "beta", rows: ["row b"] },
];
const LAYOUT: TilingLayoutNode = {
  kind: "split",
  id: "root",
  axis: "horizontal",
  ratio: 0.5,
  first: { kind: "leaf", id: "left", tileId: "a" },
  second: { kind: "leaf", id: "right", tileId: "b" },
};
const CONFIG = { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 };
const EMPTY_SET: TilingWorkspaceSet = { workspaces: [{ id: "w", name: "W", layout: null }], activeId: "w" };
const SET: TilingWorkspaceSet = { workspaces: [{ id: "w", name: "W", layout: LAYOUT }], activeId: "w" };

function Tiling({ layout = LAYOUT, ...props }: { layout?: TilingLayoutNode; theme?: TilingTheme; injectStyles?: boolean }): React.ReactElement {
  const tiles = TILES.filter(({ id }: TilingTile): boolean => JSON.stringify(layout).includes(`"tileId":"${id}"`));
  return <TilingRenderer layout={layout} tiles={tiles} config={CONFIG} onLayoutChange={(): void => {}} {...props} />;
}

/** The ids of the library's sheets in `root`, in order. */
function sheets(root: ParentNode = document): Array<string | null> {
  return [...root.querySelectorAll("style[data-hpt-style-id]")].map((style: Element): string | null => style.getAttribute("data-hpt-style-id"));
}

let roots: Root[] = [];
let errors: jest.SpiedFunction<typeof console.error>;
const act: (run: () => void) => void = (React as unknown as { readonly act: (run: () => void) => void }).act;

function mount(element: React.ReactElement, into: Element | DocumentFragment = document.body.appendChild(document.createElement("div"))): Root {
  const root: Root = createRoot(into);
  roots.push(root);
  act((): void => root.render(<React.StrictMode>{element}</React.StrictMode>));
  return root;
}

/** What React 18 said, less the one line it writes for every layout effect of a server render in development. */
function complaints(): ReadonlyArray<unknown> {
  return errors.mock.calls.map(([message]: unknown[]): unknown => message).filter((message: unknown): boolean => !String(message).includes("useLayoutEffect does nothing on the server"));
}

beforeEach((): void => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  errors = jest.spyOn(console, "error").mockImplementation((): void => undefined);
  resizeContainer(1000, 600);
});

afterEach((): void => {
  for (const root of roots) act((): void => root.unmount());
  roots = [];
  expect(complaints()).toEqual([]);
  errors.mockRestore();
  document.body.replaceChildren();
  // Every sheet went with the last component that used it.
  expect(sheets()).toEqual([]);
});

describe("on React 18", () => {
  it("is React 18", () => {
    expect(React.version).toBe("18.3.1");
  });

  it.each(TILING_THEMES.map((theme: TilingTheme): [string, TilingTheme] => [theme.id, theme]))("draws %s in StrictMode", (id: string, theme: TilingTheme) => {
    mount(<Tiling theme={theme} />);
    const root: HTMLElement = document.querySelector<HTMLElement>(".hpt-root")!;
    expect(root.getAttribute("data-hpt-theme")).toBe(id);
    expect([...root.querySelectorAll("article[data-leaf-id]")].map((pane: Element): string | null => pane.getAttribute("data-leaf-id"))).toEqual(["left", "right"]);
    expect(root.textContent).toContain("row a");
  });

  it("holds each sheet once however many renderers use it, and until the last one goes", () => {
    const first: Root = mount(<Tiling />);
    expect(sheets()).toEqual(STYLE_IDS);
    const second: Root = mount(<Tiling />);
    const third: Root = mount(<TilingRenderer workspaces={EMPTY_SET} tiles={TILES} config={CONFIG} onWorkspacesChange={(): void => {}} />);
    expect(sheets()).toEqual(STYLE_IDS);
    act((): void => first.unmount());
    act((): void => second.unmount());
    expect(sheets()).toEqual(STYLE_IDS);
    act((): void => third.unmount());
    expect(sheets()).toEqual([]);
  });

  it("`injectStyles={false}` puts none on the page, for a renderer, an empty workspace and a page", () => {
    mount(<Tiling injectStyles={false} />);
    mount(<TilingRenderer workspaces={EMPTY_SET} tiles={TILES} config={CONFIG} onWorkspacesChange={(): void => {}} injectStyles={false} />);
    const page = { workspaces: SET, tiles: TILES, onWorkspacesChange: (): void => {} };
    mount(<TilingLinearView {...page} injectStyles={false} />);
    expect(sheets()).toEqual([]);
    mount(<TilingLinearView {...page} />);
    expect(sheets()).toEqual(["hypr-tiling"]);
  });

  it("in a shadow root the sheets are in it, and none are left in the document", () => {
    const shadow: ShadowRoot = document.body.appendChild(document.createElement("div")).attachShadow({ mode: "open" });
    const root: Root = mount(<Tiling />, shadow.appendChild(document.createElement("div")));
    expect([sheets(shadow), sheets()]).toEqual([STYLE_IDS, []]);
    act((): void => root.unmount());
    expect(sheets(shadow)).toEqual([]);
  });

  it("the sheets are in before any layout effect measures", () => {
    const seen: Array<Array<string | null>> = [];
    const only = [{ id: "probe", css: ".probe{}" }];
    function Probe(): React.ReactElement {
      const ref = React.useRef<HTMLDivElement | null>(null);
      React.useLayoutEffect((): void => void seen.push(sheets()), []);
      useMountedStyles(ref, only);
      return <div ref={ref} />;
    }
    mount(<Probe />);
    expect(seen.length).toBeGreaterThan(0);
    for (const ids of seen) expect(ids).toEqual(["probe"]);
  });

  it("a stable pane keeps its element across a swap: the slots' refs hand it over with no ref cleanup", () => {
    const root: Root = mount(<Tiling />);
    const paneOf = (tile: string): Element => document.querySelector(`[data-hpt-pane="${tile}"]`)!;
    const before: ReadonlyArray<Element> = [paneOf("a"), paneOf("b")];
    act((): void => root.render(<React.StrictMode><Tiling layout={swapLeafTiles(LAYOUT, "left", "right")} /></React.StrictMode>));
    expect([paneOf("a"), paneOf("b")]).toEqual(before);
    expect(paneOf("a").closest("[data-hpt-pane-slot]")?.getAttribute("data-hpt-pane-slot")).toBe("a");
    // One pane left: the slot of the other goes, and its pane with it.
    act((): void => root.render(<React.StrictMode><Tiling layout={LAYOUT.kind === "split" ? LAYOUT.first : LAYOUT} /></React.StrictMode>));
    expect(paneOf("a")).toBe(before[0]);
    expect(document.querySelectorAll("[data-hpt-pane-slot]")).toHaveLength(1);
  });

  it("the card of the workspace ahead is inert", () => {
    mount(<WorkspaceCard card={{ name: "Ops", titles: ["one"], more: 0 }} showName opacity={1} frame={null} enteringEdge="start" theme={TILING_THEMES[0]!} />);
    const card: HTMLElement = document.querySelector<HTMLElement>("[data-hpt-workspace-card]")!;
    expect([card.hasAttribute("inert"), card.inert]).toEqual([true, true]);
  });

  it("the devtools' checkboxes share one sheet", () => {
    mount(
      <>
        <StyledCheckbox checked onChange={(): void => {}} />
        <StyledCheckbox checked={false} onChange={(): void => {}} />
      </>,
    );
    expect(sheets()).toEqual(["hypr-tiling-styled-checkbox"]);
    expect(document.querySelectorAll(".hpt-checkbox-box style")).toHaveLength(0);
  });

  it("hydrates its server HTML without a mismatch, styled from the first byte and with one copy of each sheet after", () => {
    const html: string = renderToString(<Tiling />);
    expect(html).toContain('<style data-hpt-server-styles="">');
    expect(html).toContain("@layer base");
    expect(renderToString(<Tiling injectStyles={false} />)).not.toContain("<style");
    const container: HTMLElement = document.body.appendChild(document.createElement("div"));
    container.innerHTML = html;
    act((): void => void roots.push(hydrateRoot(container, <Tiling />)));
    expect(sheets()).toEqual(STYLE_IDS);
    expect(container.querySelectorAll("style")).toHaveLength(0);
    expect(container.textContent).toContain("row b");
  });

  it("hydrates among a host's cascade layers with its own declared first, whatever its server HTML's inline sheets say", () => {
    const host: HTMLStyleElement = document.createElement("style");
    host.textContent = "@layer host.tokens, host.chrome;";
    document.head.prepend(host);
    const container: HTMLElement = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(<Tiling />);
    let root: Root | null = null;
    act((): void => void roots.push((root = hydrateRoot(container, <Tiling />))));
    expect(host.previousElementSibling?.outerHTML).toBe('<style data-hpt-style-layers="base">@layer base;</style>');
    expect(sheets()).toEqual(STYLE_IDS);
    act((): void => root?.unmount());
    expect(host.previousElementSibling).toBeNull();
    host.remove();
  });

  it("uses a sheet the host's server wrote, and leaves it there", () => {
    const own: HTMLStyleElement = document.head.appendChild(document.createElement("style"));
    own.setAttribute("data-hpt-style-id", "hypr-tiling");
    const root: Root = mount(<Tiling />);
    expect([...sheets()].sort()).toEqual([...STYLE_IDS].sort());
    act((): void => root.unmount());
    expect(sheets()).toEqual(["hypr-tiling"]);
    own.remove();
  });

  it("forwards a ref on TilingDragHandle without warnings", () => {
    const handleRef: React.RefObject<HTMLDivElement | null> = React.createRef<HTMLDivElement | null>();
    mount(
      <TilingDragHandle
        ref={handleRef}
        data-testid="r18-handle"
        pane={{
          onHandlePointerDown: (): void => {},
          isMultiSelectGroupingEnabled: false,
          onToggleMultiSelect: (): void => {},
        }}
      >
        title
      </TilingDragHandle>,
    );
    expect(handleRef.current).toBeInstanceOf(HTMLDivElement);
    expect(handleRef.current?.getAttribute("data-testid")).toBe("r18-handle");
  });
});

describe("the library's React code", () => {
  const REACT_DIR: string = join(__dirname, "..", "react");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name: string): string[] => {
      const path: string = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
    });
  const code = (path: string): string => readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

  it("uses nothing that only React 19 has", () => {
    const ONLY_19: ReadonlyArray<readonly [string, RegExp]> = [
      ["a hoisted <style> or <link>", /\bprecedence=/],
      ["an inert prop", /<[a-z][^<>]*\sinert(\s|=|>)|\sinert\n/],
      ["React.use", /\bReact\.use\(|import \{[^}]*\buse\b[^}]*\} from "react"/],
      ["a React 19 hook", /\buse(ActionState|Optimistic|FormStatus|EffectEvent)\(/],
      ["a context as its own provider", /<[A-Z]\w*Context\s/],
    ];
    const found: string[] = files(REACT_DIR).flatMap((path: string): string[] =>
      ONLY_19.filter(([, pattern]): boolean => pattern.test(code(path))).map(([what]): string => `${path}: ${what}`),
    );
    expect(files(REACT_DIR).length).toBeGreaterThan(150);
    expect(found).toEqual([]);
  });

  it("types no ref callback that returns a cleanup", () => {
    const found: string[] = files(REACT_DIR).filter((path: string): boolean => /\(element: \w+ \| null\)(:| =>) \(\(\) => void\)/.test(code(path)));
    expect(found).toEqual([]);
  });
});
