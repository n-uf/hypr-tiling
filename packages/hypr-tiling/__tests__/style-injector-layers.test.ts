/**
 * @jest-environment jsdom
 *
 * Where `mountStyle` places its sheets' cascade layers among the host's: declared ahead of the host's sheets when the
 * host doesn't name them, left where the host put them when it does. (What a browser then paints:
 * apps/web/scripts/structural-css-spec.mjs.)
 */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { HYPR_TILING_STYLES, mountStyle, serverStyleTags, STYLE_ID_ATTRIBUTE, type StyleSheetText } from "../dom";
import { extractTopLevelLayers, rootDeclaresLayer, STYLE_LAYERS_ATTRIBUTE } from "../dom/style-layers";
import { TILING_CHROME_CURSOR_CSS, TILING_CHROME_FOCUS_CSS } from "../react/renderer/chrome-interaction-css";
import { TILING_CHROME_STRUCTURE_CSS } from "../react/renderer/chrome-structure-css";

const CORE: StyleSheetText = { id: "core", css: ".pane { display: grid; }" };

afterEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
});

/** Cascade layers rank by first declaration: the host's come first in `document.head`, the library's sheets last. */
describe("the layers of a sheet, among the host's", () => {
  const LAYERED: StyleSheetText = { id: "layered", css: "@layer base { .pane { display: grid; } }" };
  const STRUCTURE: StyleSheetText = { id: "structure", css: "@layer base { .pane { overflow: hidden; } }" };
  const HOST_WITHOUT_BASE = "@layer host.tokens, host.chrome;";
  const ANCHOR = `<style ${STYLE_LAYERS_ATTRIBUTE}="base">@layer base;</style>`;

  function hostStyle(css: string, parent: ParentNode = document.head): HTMLStyleElement {
    const style = document.createElement("style");
    style.textContent = css;
    parent.append(style);
    return style;
  }

  function hostLink(rel: string): HTMLLinkElement {
    const link = document.createElement("link");
    link.setAttribute("rel", rel);
    link.setAttribute("href", "data:text/css,");
    document.head.append(link);
    return link;
  }

  /** What is right inside `parent`, in order: "anchor", a sheet's id, or the host's tag name. */
  function order(parent: ParentNode = document.head): string[] {
    return [...parent.children].map((child) =>
      child.hasAttribute(STYLE_LAYERS_ATTRIBUTE) ? "anchor" : (child.getAttribute(STYLE_ID_ATTRIBUTE) ?? child.localName),
    );
  }

  /** Runs `check` with the document's sheets replaced: jsdom's CSSOM drops `@layer`. */
  function withSheets(sheets: ReadonlyArray<object>, check: () => void): void {
    Object.defineProperty(document, "styleSheets", { configurable: true, get: () => sheets });
    try {
      check();
    } finally {
      Reflect.deleteProperty(document, "styleSheets");
    }
  }

  it.each<[string, () => Element]>([
    ["<style>", () => hostStyle(HOST_WITHOUT_BASE)],
    ["<link>", () => hostLink("stylesheet")],
    ["<link> with more in its rel", () => hostLink("preload  STYLESHEET")],
  ])("are declared ahead of the host's first %s, and its rules stay after", (_name, addHostSheet) => {
    hostLink("icon");
    const host = addHostSheet();
    const release = mountStyle(LAYERED);
    expect(order()).toEqual(["link", "anchor", host.localName, "layered"]);
    expect(host.previousElementSibling?.outerHTML).toBe(ANCHOR);
    release();
    expect(order()).toEqual(["link", host.localName]);
  });

  it.each([
    "@layer theme, base, components, utilities;",
    "@layer reset, base; @layer reset { * { border: 0; } }",
    "@layer base { * { border: 0; } }",
    "@LAYER base.reset;",
    '@import "x.css" layer(base);',
    '@import url(x.css)layer( base.reset ) screen;',
    "@media screen { @layer base { * { border: 0; } } }",
  ])("stay where the host put them: %s", (css) => {
    hostStyle(css);
    const release = mountStyle(LAYERED);
    expect(order()).toEqual(["style", "layered"]);
    release();
  });

  it.each([
    "@keyframes base { from { opacity: 0; } }",
    "@layer app { @layer base { .x { color: red; } } }",
    "@layer app.base, database, base-2;",
    "/* @layer base; */ .x::after { content: '@layer base;'; }",
    '@import "x.css" layer(app); @import "layer(base).css" layer;',
  ])("are the host's only where it names them itself: %s", (css) => {
    hostStyle(css);
    const release = mountStyle(LAYERED);
    expect(order()).toEqual(["anchor", "style", "layered"]);
    release();
  });

  it("need no anchor without a host sheet, without layers, or with injectStyles false", () => {
    hostLink("icon");
    const alone = mountStyle(LAYERED);
    expect(order()).toEqual(["link", "layered"]);
    alone();
    hostStyle(HOST_WITHOUT_BASE);
    const plain = mountStyle(CORE);
    const off = mountStyle(LAYERED, { injectStyles: false });
    expect(order()).toEqual(["link", "style", "core"]);
    plain();
    off();
  });

  it("aren't the host's in the inline sheets of server HTML", () => {
    hostStyle(HOST_WITHOUT_BASE);
    hostStyle(LAYERED.css, document.body).setAttribute("data-hpt-server-styles", "");
    const release = mountStyle(LAYERED);
    expect(order()).toEqual(["anchor", "style", "layered"]);
    release();
  });

  it("share one anchor, which goes with the last sheet that uses it", () => {
    hostStyle(HOST_WITHOUT_BASE);
    const first = mountStyle(LAYERED);
    const again = mountStyle(LAYERED);
    const second = mountStyle(STRUCTURE);
    expect(order()).toEqual(["anchor", "style", "layered", "structure"]);
    first();
    first();
    again();
    expect(order()).toEqual(["anchor", "style", "structure"]);
    second();
    expect(order()).toEqual(["style"]);
  });

  it("share the anchor with a second copy of the module", () => {
    hostStyle(HOST_WITHOUT_BASE);
    const first = mountStyle(LAYERED);
    jest.isolateModules(() => {
      const copy = jest.requireActual<typeof import("../dom")>("../dom");
      const second = copy.mountStyle(STRUCTURE);
      expect(order()).toEqual(["anchor", "style", "layered", "structure"]);
      first();
      expect(order()).toEqual(["anchor", "style", "structure"]);
      second();
    });
    expect(order()).toEqual(["style"]);
  });

  it("are held in a shadow root apart from the page", () => {
    const shadow = document.body.appendChild(document.createElement("div")).attachShadow({ mode: "open" });
    hostStyle(HOST_WITHOUT_BASE);
    hostStyle(HOST_WITHOUT_BASE, shadow);
    const release = mountStyle(LAYERED, { root: shadow });
    expect([order(shadow), order()]).toEqual([["anchor", "style", "layered"], ["style"]]);
    shadow.host.remove();
    const second = mountStyle(LAYERED, { root: shadow });
    expect(order(shadow)).toEqual(["anchor", "style", "layered"]);
    release();
    second();
    expect(order(shadow)).toEqual(["style"]);
  });

  it("are placed anew when something else emptied the head", () => {
    hostStyle(HOST_WITHOUT_BASE);
    const releases = [mountStyle(LAYERED), mountStyle(STRUCTURE)];
    document.head.replaceChildren();
    hostStyle(HOST_WITHOUT_BASE);
    releases.push(mountStyle(LAYERED), mountStyle(STRUCTURE));
    expect(order()).toEqual(["anchor", "style", "layered", "structure"]);

    document.head.replaceChildren();
    hostStyle("@layer reset, base;");
    releases.push(mountStyle(LAYERED), mountStyle(STRUCTURE));
    expect(order()).toEqual(["style", "layered", "structure"]);

    for (const release of releases) release();
    expect(order()).toEqual(["style"]);
  });

  it("are declared ahead of a host sheet that a wrapper in the shadow root holds", () => {
    const shadow = document.body.appendChild(document.createElement("div")).attachShadow({ mode: "open" });
    const wrapper = shadow.appendChild(document.createElement("div"));
    const inner = wrapper.appendChild(document.createElement("section"));
    hostStyle(HOST_WITHOUT_BASE, inner);
    const release = mountStyle(LAYERED, { root: shadow });
    expect(order(shadow)).toEqual(["anchor", "div", "layered"]);
    release();
    expect(order(shadow)).toEqual(["div"]);

    // A server's sheet in the same wrapper, ahead of the host's, still declares its layers itself.
    inner.insertAdjacentHTML("afterbegin", serverStyleTags([LAYERED]));
    const ahead = mountStyle(LAYERED, { root: shadow });
    expect(order(shadow)).toEqual(["div"]);
    ahead();
  });

  it("don't hold an anchor that went with the head when the new host names them", () => {
    hostStyle(HOST_WITHOUT_BASE);
    const first = mountStyle(LAYERED);
    document.head.replaceChildren();
    hostStyle("@layer reset, base;");
    const unanchored = mountStyle(STRUCTURE);
    expect(order()).toEqual(["style", "structure"]);

    // `first` still counts on the anchor it holds; `unanchored` never does.
    document.head.replaceChildren();
    hostStyle(HOST_WITHOUT_BASE);
    const third = mountStyle({ ...LAYERED, id: "third" });
    expect(order()).toEqual(["anchor", "style", "third"]);
    first();
    expect(order()).toEqual(["anchor", "style", "third"]);
    third();
    expect(order()).toEqual(["style"]);
    unanchored();
  });

  it("need no anchor for a server's sheet ahead of the host's, and get one for a sheet after them", () => {
    document.head.innerHTML = serverStyleTags([LAYERED]);
    hostStyle(HOST_WITHOUT_BASE);
    const ahead = mountStyle(LAYERED);
    expect(order()).toEqual(["layered", "style"]);
    ahead();

    document.head.replaceChildren();
    hostStyle(HOST_WITHOUT_BASE);
    document.head.insertAdjacentHTML("beforeend", serverStyleTags([LAYERED]));
    const after = mountStyle(LAYERED);
    expect(order()).toEqual(["anchor", "style", "layered"]);
    after();
    expect(order()).toEqual(["style", "layered"]);
  });

  it("let a sheet go that a copy of the package without anchors mounted", () => {
    hostStyle(HOST_WITHOUT_BASE);
    const first = mountStyle(CORE);
    const mounts = (globalThis as unknown as Record<symbol, WeakMap<Document, Map<string, object>>>)[Symbol.for("@n-uf/hypr-tiling/style-mounts@1")];
    Reflect.deleteProperty(mounts.get(document)!.get("core")!, "anchorReleases");
    document.head.replaceChildren();
    const second = mountStyle(CORE);
    first();
    second();
    expect(order()).toEqual([]);
  });

  describe("read from the CSSOM", () => {
    const statement = (...nameList: string[]): object => ({ cssText: `@layer ${nameList.join(", ")};`, nameList });
    const block = (head: string, cssRules: ReadonlyArray<object> = [], name?: string): object => ({ cssText: `${head} { }`, cssRules, name });
    const sheet = (cssRules: ReadonlyArray<object>, more: object = {}): object => ({ disabled: false, ownerNode: null, cssRules, ...more });
    const imported = (layerName: string | null, styleSheet: object | null): object => ({ cssText: "@import url(x.css);", layerName, styleSheet });
    /** Another origin's sheet. */
    const unreadable: object = {
      disabled: false,
      ownerNode: null,
      get cssRules(): never {
        throw new DOMException("Cannot access rules", "SecurityError");
      },
    };
    const looped: { cssRules: object[] } = { cssRules: [] };
    looped.cssRules.push(imported(null, looped));

    it.each<[string, object]>([
      ["a statement", sheet([statement("reset", "base.reset")])],
      ["a block", sheet([block("@layer base", [], "base")])],
      ["a block in a condition", sheet([block("@media screen", [block("@supports (gap: 1px)", [block("@layer base", [], "base")])])])],
      ["an import's layer", sheet([imported("base.reset", null)])],
      ["an imported sheet", sheet([imported(null, sheet([statement("base")]))])],
      ["a rule after an import that can't be read", sheet([imported(null, unreadable), statement("base")])],
    ])("%s names a layer", (_name, host) => {
      withSheets([unreadable, host], () => expect(rootDeclaresLayer(document, "base")).toBe(true));
    });

    it.each<[string, object]>([
      ["a sheet of another origin", unreadable],
      ["a disabled sheet", sheet([statement("base")], { disabled: true })],
      ["other layers", sheet([statement("app.base", "database"), block("@layer app", [block("@layer base", [], "base")], "app")])],
      ["keyframes of that name", sheet([block("@keyframes base", [], "base")])],
      ["a style rule's nested rules", sheet([{ ...block(".x", [block("@layer base", [], "base")]), selectorText: ".x" }])],
      ["an import into another layer", sheet([imported("app", sheet([statement("base")])), imported("", sheet([statement("base")]))])],
      ["an import with no sheet, or of itself", sheet([imported(null, null), imported(null, looped)])],
    ])("%s doesn't", (_name, host) => {
      withSheets([host], () => expect(rootDeclaresLayer(document, "base")).toBe(false));
    });

    it("adopted sheets count, and the library's own sheets don't", () => {
      const own = hostStyle("");
      own.setAttribute(STYLE_ID_ATTRIBUTE, "layered");
      withSheets([sheet([statement("base")], { ownerNode: own })], () => expect(rootDeclaresLayer(document, "base")).toBe(false));
      Object.defineProperty(document, "adoptedStyleSheets", { configurable: true, value: [sheet([statement("base")])] });
      expect(rootDeclaresLayer(document, "base")).toBe(true);
      Reflect.deleteProperty(document, "adoptedStyleSheets");
    });

    it("a sheet of another origin gets the anchor ahead of it", () => {
      hostLink("stylesheet");
      withSheets([unreadable], () => {
        const release = mountStyle(LAYERED);
        expect(order()).toEqual(["anchor", "link", "layered"]);
        release();
      });
    });
  });

  it.each<[string, ReadonlyArray<string>]>([
    [HYPR_TILING_STYLES.css, ["base"]],
    [TILING_CHROME_STRUCTURE_CSS, ["base"]],
    [TILING_CHROME_CURSOR_CSS, []],
    [TILING_CHROME_FOCUS_CSS, []],
    ["@layer b, a.x; @layer a, c.y { @layer d; } @layer { @layer e; } @layer f", ["b", "a", "c", "f"]],
    [String.raw`.w-\[calc\(1px\)\] { width: 1px } .\{ { color: red } @layer a;`, ["a"]],
    [".x { background: url(data:image/svg+xml;utf8,<svg>{'}</svg>) } @layer a;", ["a"]],
    [`.x { content: "}\\"" } @supports (content: "{") { @layer/**/a{} } @layer b;`, ["a", "b"]],
    ["@layer a { .x { color: red", ["a"]],
  ])("extractTopLevelLayers %#", (css, layers) => {
    expect(extractTopLevelLayers(css)).toEqual(layers);
  });
});
