/**
 * @jest-environment jsdom
 *
 * `mountStyle` on a real document and shadow roots: one `<style>` per id and root while anything uses it, and the
 * server's sheets found again on the page.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { createElement, StrictMode, useInsertionEffect, type ReactElement } from "react";
import { cleanup, render } from "@testing-library/react";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { mountStyle, serverStyleTags, serverStyleText, STYLE_ID_ATTRIBUTE, type StyleSheetText } from "../dom";

const CORE: StyleSheetText = { id: "core", css: ".pane { display: grid; }" };
const THEME: StyleSheetText = { id: "theme", css: ".pane { color: red; }" };

function stylesIn(root: ParentNode = document): HTMLStyleElement[] {
  return [...root.querySelectorAll<HTMLStyleElement>(`style[${STYLE_ID_ATTRIBUTE}]`)];
}

const texts = (root?: ParentNode): Array<string | null> => stylesIn(root).map((style) => style.textContent);

afterEach(() => {
  cleanup();
  document.head.replaceChildren();
  document.body.replaceChildren();
});

describe("mountStyle", () => {
  it("inserts a sheet in the head with its first user and removes it with its last", () => {
    const first = mountStyle(CORE);
    const element = stylesIn()[0];
    expect(element?.parentNode).toBe(document.head);
    expect(element?.getAttribute(STYLE_ID_ATTRIBUTE)).toBe("core");
    expect(element?.textContent).toBe(CORE.css);
    const second = mountStyle(CORE);
    expect(stylesIn()).toEqual([element]);
    first();
    expect(stylesIn()).toEqual([element]);
    second();
    expect(stylesIn()).toEqual([]);
  });

  it("counts a release once however often it is called", () => {
    const first = mountStyle(CORE);
    const second = mountStyle(CORE);
    first();
    first();
    expect(stylesIn()).toHaveLength(1);
    second();
    const third = mountStyle(CORE);
    second();
    expect(stylesIn()).toHaveLength(1);
    third();
    expect(stylesIn()).toHaveLength(0);
  });

  it("keeps sheets apart by id, and the first text of an id", () => {
    const releases = [mountStyle(CORE), mountStyle(THEME), mountStyle({ id: "core", css: "other" })];
    expect(texts()).toEqual([CORE.css, THEME.css]);
    releases[0]!();
    expect(texts()).toEqual([CORE.css, THEME.css]);
    releases[2]!();
    expect(texts()).toEqual([THEME.css]);
    releases[1]!();
  });

  it("inserts nothing with injectStyles false, and that release takes nothing out", () => {
    const off = mountStyle(CORE, { injectStyles: false });
    expect(stylesIn()).toHaveLength(0);
    const on = mountStyle(CORE, { injectStyles: true });
    off();
    expect(stylesIn()).toHaveLength(1);
    on();
  });

  it("counts each document and shadow root apart, each in its own document", () => {
    const other = document.implementation.createHTMLDocument("other");
    const shadow = document.body.appendChild(document.createElement("div")).attachShadow({ mode: "open" });
    const releases = [mountStyle(CORE), mountStyle(CORE, { root: other }), mountStyle(CORE, { root: shadow })];
    expect([texts(), texts(other), texts(shadow)]).toEqual([[CORE.css], [CORE.css], [CORE.css]]);
    expect(stylesIn(other)[0]?.ownerDocument).toBe(other);
    expect(stylesIn(shadow)[0]?.parentNode).toBe(shadow);
    releases[1]!();
    expect([stylesIn().length, stylesIn(other).length, stylesIn(shadow).length]).toEqual([1, 0, 1]);
    releases[2]!();
    expect([stylesIn().length, stylesIn(shadow).length]).toEqual([1, 0]);
    releases[0]!();
  });

  it("puts the sheet back with the next user when something else emptied the head", () => {
    const first = mountStyle(CORE);
    document.head.replaceChildren();
    const second = mountStyle(CORE);
    expect(texts()).toEqual([CORE.css]);
    first();
    second();
    expect(stylesIn()).toHaveLength(0);
  });

  it("keeps the order of the sheets in a shadow root that is out of the page", () => {
    const shadow = document.createElement("div").attachShadow({ mode: "open" });
    const releases = [mountStyle(CORE, { root: shadow }), mountStyle(THEME, { root: shadow }), mountStyle(CORE, { root: shadow })];
    expect(texts(shadow)).toEqual([CORE.css, THEME.css]);
    for (const release of releases) release();
    expect(stylesIn(shadow)).toHaveLength(0);
  });

  it("uses the root element of a document without a head, and inserts nothing in an empty one", () => {
    const other = document.implementation.createHTMLDocument("other");
    other.head.remove();
    const release = mountStyle(CORE, { root: other });
    expect(stylesIn(other)[0]?.parentNode).toBe(other.documentElement);
    release();
    expect(stylesIn(other)).toHaveLength(0);

    other.documentElement.remove();
    expect(other.documentElement).toBeNull();
    const none = mountStyle(CORE, { root: other });
    expect(stylesIn(other)).toHaveLength(0);
    expect(none).not.toThrow();
  });

  it("shares the count with a second copy of the module", () => {
    const first = mountStyle(CORE);
    jest.isolateModules(() => {
      const copy = jest.requireActual<typeof import("../dom")>("../dom");
      expect(copy.mountStyle).not.toBe(mountStyle);
      const second = copy.mountStyle(CORE);
      expect(stylesIn()).toHaveLength(1);
      second();
    });
    expect(stylesIn()).toHaveLength(1);
    first();
    expect(stylesIn()).toHaveLength(0);
  });

  it("is a React effect's cleanup, under StrictMode's double run too", () => {
    function Pane(): ReactElement | null {
      useInsertionEffect(() => mountStyle(CORE), []);
      return null;
    }
    const view = render(createElement(StrictMode, null, createElement(Pane), createElement(Pane)));
    expect(stylesIn()).toHaveLength(1);
    view.rerender(createElement(StrictMode, null, createElement(Pane)));
    expect(stylesIn()).toHaveLength(1);
    view.unmount();
    expect(stylesIn()).toHaveLength(0);
  });
});

describe("the server's sheets", () => {
  it("writes one tag per id, which mountStyle uses and leaves in place", () => {
    document.head.innerHTML = serverStyleTags([CORE, THEME, { id: "core", css: "other" }]);
    const written = stylesIn();
    expect(texts()).toEqual([CORE.css, THEME.css]);
    const first = mountStyle(CORE);
    const second = mountStyle(CORE);
    expect(stylesIn()).toEqual(written);
    first();
    second();
    expect(stylesIn()).toEqual(written);
  });

  it("gives the same sheets as one CSS text", () => {
    expect(serverStyleText([CORE, THEME, CORE])).toBe(`${CORE.css}\n${THEME.css}`);
    expect(serverStyleText([])).toBe("");
    expect(serverStyleTags([])).toBe("");
  });

  it("no css or id ends its tag early", () => {
    const sheet: StyleSheetText = { id: `a"><b & c`, css: `.x::after { content: "</STYLE><script>1</script>"; }` };
    document.head.innerHTML = serverStyleTags([sheet]);
    expect(document.head.children).toHaveLength(1);
    expect(stylesIn()[0]?.getAttribute(STYLE_ID_ATTRIBUTE)).toBe(sheet.id);
    expect(serverStyleText([sheet])).toContain(`"<\\/STYLE>`);
    const release = mountStyle(sheet);
    expect(stylesIn()).toHaveLength(1);
    release();
  });
});

describe("on a server, with no page", () => {
  /** Runs a module's source where only the language's own globals exist. */
  function loadWithoutPage(file: string): Record<string, unknown> {
    const source: string = readFileSync(join(__dirname, "../dom", file), "utf8");
    const { outputText } = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 } });
    const exports: Record<string, unknown> = {};
    const require = (id: string): Record<string, unknown> => loadWithoutPage(`${id}.ts`);
    runInNewContext(outputText, { exports, require });
    return exports;
  }

  it("mountStyle inserts nothing and its release does nothing", () => {
    const server = loadWithoutPage("style-injector.ts") as unknown as typeof import("../dom/style-injector");
    expect(server.mountStyle(CORE)).not.toThrow();
    expect(server.serverStyleTags([CORE])).toBe(serverStyleTags([CORE]));
  });

  it("createContentSizes can be created, read and disposed", () => {
    const server = loadWithoutPage("content-sizes.ts") as unknown as typeof import("../dom/content-sizes");
    const sizes = server.createContentSizes<number>({ measure: () => 1 });
    sizes.remeasure();
    expect(sizes.get("a")).toBeUndefined();
    expect(sizes.snapshot().size).toBe(0);
    expect(() => sizes.dispose()).not.toThrow();
  });
});
