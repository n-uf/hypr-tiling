import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "@jest/globals";

import { DEAD_CONTROL_DIM } from "../react/theme";

// The dim of a dimmed title-bar control is one class string, read by a consumer's Tailwind. The renderer tests pin that
// string; this one compiles it, with the Tailwind the docs app builds with (3.4, a dev dependency of apps/web, resolved
// from there), next to a theme's own filter utilities, and reads the CSS it makes.

interface PostcssResult {
  readonly css: string;
}
interface Postcss {
  (plugins: ReadonlyArray<unknown>): { process(css: string, options: { from: undefined }): Promise<PostcssResult> };
}

const fromWeb = createRequire(resolve(__dirname, "../../../apps/web/package.json"));

async function compile(classes: string): Promise<string> {
  const postcss = fromWeb("postcss") as Postcss;
  const tailwind = fromWeb("tailwindcss") as (config: unknown) => unknown;
  const result: PostcssResult = await postcss([
    tailwind({ content: [{ raw: `<div class="${classes}"></div>`, extension: "html" }], corePlugins: { preflight: false } }),
  ]).process("@tailwind utilities;", { from: undefined });
  return result.css;
}

describe("the dim, compiled with Tailwind 3.4 next to a theme's filter utilities", () => {
  it("is Tailwind 3.4.17, the version the docs app builds with", () => {
    const version: string = (fromWeb("tailwindcss/package.json") as { version: string }).version;
    expect(version).toBe("3.4.17");
  });

  it("is an important filter that reads every filter variable, after the utilities' plain filter", async () => {
    const css: string = await compile(`drop-shadow-lg dark:brightness-110 ${DEAD_CONTROL_DIM}`);
    // Every `filter:` declaration in source order, with its value.
    const filters: string[] = [...css.matchAll(/(?:^|\n)\s*filter:\s*([^\n]*)/g)].map((match): string => match[1]!.trim());
    expect(filters).toHaveLength(3);
    const dimAt: number = filters.findIndex((value: string): boolean => value.includes("--hpt-control-dim"));
    expect(dimAt).toBeGreaterThan(-1);
    expect(filters[dimAt]!.endsWith("var(--tw-drop-shadow,) opacity(var(--hpt-control-dim,0.38)) !important")).toBe(true);
    // The utilities' own filter (`drop-shadow-lg`) is a plain declaration, written before the dim's.
    const plainAt: number = filters.findIndex((value: string): boolean => value.endsWith("var(--tw-drop-shadow)"));
    expect(plainAt).toBeGreaterThan(-1);
    expect(plainAt).toBeLessThan(dimAt);
    // The `dark:` filter comes later still and is not important, so the dim wins over it.
    const others: string[] = filters.filter((_value: string, index: number): boolean => index !== dimAt);
    expect(others).toHaveLength(2);
    for (const value of others) {
      expect(value.includes("!important")).toBe(false);
    }
  });
});
