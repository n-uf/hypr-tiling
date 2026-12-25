/**
 * A small reader of style sheets for tests: jsdom applies neither `@layer` nor `:where()`, so what a browser would draw
 * is worked out here from the sheets' text. `parseSheet` lists a sheet's rules; `winning` picks, for one element and
 * property, the declaration the cascade picks (importance, then layer, then specificity, then order); `themeToken` and
 * `classDeclaration` read one value of the library's own theme sheet.
 */
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { HYPR_TILING_STYLES } from "../../dom";
import type { TilingThemeId } from "../../engine/types";

interface CssNode {
  readonly type: string;
  readonly name?: string;
  readonly params?: string;
  readonly selector?: string;
  readonly prop?: string;
  readonly value?: string;
  readonly important?: boolean;
  readonly nodes?: ReadonlyArray<CssNode>;
}

const fromWeb = createRequire(resolve(__dirname, "../../../../apps/web/package.json"));
const postcss = fromWeb("postcss") as { parse(css: string): CssNode };

export type Specificity = readonly [ids: number, classes: number, types: number];

export interface SheetRule {
  readonly selector: string;
  /** The cascade layer it is in, or `null` for none. */
  readonly layer: string | null;
  readonly specificity: Specificity;
  readonly declarations: ReadonlyMap<string, { readonly value: string; readonly important: boolean }>;
}

/** The parts of a selector list, split at its top level. */
export function selectorParts(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index <= list.length; index += 1) {
    const char: string | undefined = list[index];
    if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (char == null || (char === "," && depth === 0)) {
      parts.push(list.slice(start, index).trim());
      start = index + 1;
    }
  }
  return parts;
}

/** Enough of Selectors 4 for these sheets: `:where()` weighs nothing, `:is()` and `:not()` their heaviest argument. */
export function specificityOf(selector: string): Specificity {
  let rest: string = selector;
  const total: [number, number, number] = [0, 0, 0];
  for (;;) {
    const at: number = rest.search(/:(where|is|not)\(/);
    if (at < 0) break;
    const open: number = rest.indexOf("(", at);
    let depth = 0;
    let end: number = open;
    for (; end < rest.length; end += 1) {
      if (rest[end] === "(") depth += 1;
      else if (rest[end] === ")" && (depth -= 1) === 0) break;
    }
    if (!rest.startsWith(":where(", at)) {
      const heaviest: Specificity = selectorParts(rest.slice(open + 1, end))
        .map(specificityOf)
        .reduce((a: Specificity, b: Specificity): Specificity => (compareSpecificity(a, b) >= 0 ? a : b));
      heaviest.forEach((weight: number, index: number): void => void (total[index]! += weight));
    }
    rest = `${rest.slice(0, at)}${rest.slice(end + 1)}`;
  }
  const bare: string = rest.replace(/\\./g, "x");
  total[0] += (bare.match(/#[\w-]+/g) ?? []).length;
  total[1] += (bare.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!:)[\w-]+/g) ?? []).length;
  total[2] += (bare.replace(/\[[^\]]*\]|[.#:][\w-]+/g, " ").match(/(^|[\s>+~])[a-z][\w-]*/gi) ?? []).length;
  return total;
}

function compareSpecificity(a: Specificity, b: Specificity): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

export function parseSheet(css: string): ReadonlyArray<SheetRule> {
  const rules: SheetRule[] = [];
  const visit = (nodes: ReadonlyArray<CssNode>, layer: string | null): void => {
    for (const node of nodes) {
      if (node.type === "atrule") {
        visit(node.nodes ?? [], node.name === "layer" ? (node.params ?? null) : layer);
      } else if (node.type === "rule") {
        const declarations = new Map(
          (node.nodes ?? [])
            .filter((child: CssNode): boolean => child.type === "decl")
            .map((child: CssNode) => [child.prop!, { value: child.value!, important: child.important === true }] as const),
        );
        for (const selector of selectorParts(node.selector!)) {
          rules.push({ selector, layer, specificity: specificityOf(selector), declarations });
        }
      }
    }
  };
  visit(postcss.parse(css).nodes ?? [], null);
  return rules;
}

/** `selector` for `Element.matches` in jsdom: `:where(…)` unwrapped, a state it does not track taken as on. */
function matches(element: Element, selector: string): boolean {
  if (/::|:(hover|focus|active|disabled)/.test(selector)) return false;
  const plain: string = selector.startsWith(":where(") && selector.endsWith(")") ? selector.slice(7, -1) : selector.replaceAll(":where(:not(", ":not((").replaceAll("((", "(").replaceAll("))", ")");
  return element.matches(plain);
}

/**
 * The declaration of `property` a browser draws `element` with: the sheets' rules that match it, the layers from first
 * to last in `layers` and no layer over them all.
 */
export function winning(
  element: Element,
  property: string,
  rules: ReadonlyArray<SheetRule>,
  layers: ReadonlyArray<string>,
): { readonly value: string; readonly rule: SheetRule } | null {
  const layerOf = (rule: SheetRule): number => (rule.layer == null ? layers.length : layers.indexOf(rule.layer));
  let best: { value: string; important: boolean; rule: SheetRule } | null = null;
  for (const rule of rules) {
    const declaration = rule.declarations.get(property);
    if (declaration == null || !matches(element, rule.selector)) continue;
    const order: number =
      best == null
        ? 1
        : Number(declaration.important) - Number(best.important) ||
          (layerOf(rule) - layerOf(best.rule)) * (declaration.important ? -1 : 1) ||
          compareSpecificity(rule.specificity, best.rule.specificity);
    if (order >= 0) best = { ...declaration, rule };
  }
  return best;
}

export const THEME_RULES: ReadonlyArray<SheetRule> = parseSheet(HYPR_TILING_STYLES.css);

/** A built-in theme's own value of one custom property, as the sheet writes it. */
export function themeToken(themeId: TilingThemeId, name: `--hpt-${string}`): string | undefined {
  return THEME_RULES.filter((rule: SheetRule): boolean => rule.selector === `:where(.hpt-root[data-hpt-theme="${themeId}"])`)
    .map((rule: SheetRule): string | undefined => rule.declarations.get(name)?.value)
    .find((value: string | undefined): boolean => value != null);
}

/** What the theme sheet declares for `property` on one class of the library's (`state`: `:hover`, `:focus-visible`). */
export function classDeclaration(className: string, property: string, state: string = ""): string | undefined {
  const names: ReadonlyArray<string> = [`:where(.hpt-root .${className}${state})`, `:where(.${className}${state})`];
  return THEME_RULES.filter((rule: SheetRule): boolean => names.includes(rule.selector))
    .map((rule: SheetRule): string | undefined => rule.declarations.get(property)?.value)
    .reverse()
    .find((value: string | undefined): boolean => value != null);
}
