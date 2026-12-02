/**
 * A flexbox layout model for jsdom, which lays nothing out: it resolves the boxes of a rendered subtree from the
 * inline styles and a fixed table of utility classes, by the CSS Flexible Box Layout algorithm (single line, no wrap,
 * `justify-content: flex-start`), so a test can compare what a renderer draws with the geometry it means to draw.
 *
 * What it reads:
 * - `display`: `flex` (class or style), `contents`, `none`, else block. `flex-row` / `flex-col` (or `flex-direction`).
 * - Flex items: `flex-basis` (`auto`, `Npx`, `N%`, `calc(P% ± Qpx)`), else the main size (`width` / `height`, or
 *   `w-full` / `h-full`); `flex-grow` (default 0), `flex-shrink` (default 1; `shrink-0`), `flex-1`; `min-w-0` /
 *   `min-h-0` as a zero minimum, `max-w-full` / `max-h-full`. An item with no basis and no main size is
 *   content-sized, which the model cannot know: it fails. So does an item without a zero minimum that the algorithm
 *   shrinks below its hypothetical size (its automatic minimum is its content).
 * - Cross axis: an explicit cross size, else `align-self: stretch` (the default) fills the line; `align-self:
 *   flex-start` with no cross size is content-sized and fails. Items sit at the cross start.
 * - Block containers: an in-flow child with an explicit or `w-full` width and an explicit or `h-full` height, stacked
 *   from the top; an `absolute` child at its `left` / `top` with an explicit width and height.
 * - `box-sizing: border-box` (style or `box-border`) with padding: the padding lives inside the box, which can't be
 *   smaller than it.
 *
 * Any other class that sets a size, a position, a margin, a padding or a border, any variant of one (`md:w-4`), and
 * any inline style outside the list above, fails: a size the model can't read is a size it would get wrong.
 */

export interface LayoutBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A length as `percent`% of a reference plus `px`. */
interface Length {
  readonly percent: number;
  readonly px: number;
}

interface Spec {
  display: "flex" | "block" | "contents" | "none";
  direction: "row" | "column";
  width: Length | null;
  height: Length | null;
  maxWidth: Length | null;
  maxHeight: Length | null;
  minWidthZero: boolean;
  minHeightZero: boolean;
  grow: number | null;
  shrink: number | null;
  /** null: `auto` (the main size, else content). */
  basis: Length | null;
  alignSelf: "stretch" | "flex-start";
  absolute: boolean;
  left: Length | null;
  top: Length | null;
  borderBox: boolean;
  padding: { left: number; right: number; top: number; bottom: number };
}

const FULL: Length = { percent: 100, px: 0 };
const ZERO: Length = { percent: 0, px: 0 };

/** The utility classes the model knows, and what each sets. */
const CLASS_TABLE: Readonly<Record<string, (spec: Spec) => void>> = {
  flex: (s) => {
    s.display = "flex";
  },
  "flex-row": (s) => {
    s.direction = "row";
  },
  "flex-col": (s) => {
    s.direction = "column";
  },
  "flex-1": (s) => {
    s.grow = 1;
    s.shrink = 1;
    s.basis = ZERO;
  },
  "shrink-0": (s) => {
    s.shrink = 0;
  },
  "w-full": (s) => {
    s.width = FULL;
  },
  "h-full": (s) => {
    s.height = FULL;
  },
  "min-w-0": (s) => {
    s.minWidthZero = true;
  },
  "min-h-0": (s) => {
    s.minHeightZero = true;
  },
  "max-w-full": (s) => {
    s.maxWidth = FULL;
  },
  "max-h-full": (s) => {
    s.maxHeight = FULL;
  },
  absolute: (s) => {
    s.absolute = true;
  },
  relative: () => undefined,
  "box-border": (s) => {
    s.borderBox = true;
  },
};

/** A class that sets a size, position, spacing, border or display (Tailwind's names), unless it is in the table. */
const SIZE_CLASS: RegExp =
  /^-?(w|h|min-w|min-h|max-w|max-h|size|basis|flex|grow|shrink|p|px|py|ps|pe|pt|pr|pb|pl|m|mx|my|ms|me|mt|mr|mb|ml|inset|inset-x|inset-y|top|right|bottom|left|start|end|gap|gap-x|gap-y|space-x|space-y|self|items|justify|place-content|place-items|place-self|content|order|border|border-x|border-y|border-t|border-r|border-b|border-l|aspect|absolute|fixed|sticky|static|block|inline|inline-block|inline-flex|grid|hidden|contents|table|columns|col|row|box-content|box-border|translate|translate-x|translate-y|scale|scale-x|scale-y|zoom|leading|text)(-|$)/;

/** Inline style properties with no effect on a box. */
const NEUTRAL_STYLE: RegExp =
  /^(--.*|z-index|touch-action|user-select|-webkit-user-select|-webkit-touch-callout|pointer-events|opacity|visibility|cursor|contain|will-change|isolation|background.*|color|outline.*|box-shadow|overflow.*)$/;

const fail = (element: Element, why: string): never => {
  const tag: string = element.tagName.toLowerCase();
  const cls: string = element.getAttribute("class") ?? "";
  throw new Error(`flex layout model: ${why} on <${tag} class="${cls}" style="${element.getAttribute("style") ?? ""}">`);
};

function parseLength(element: Element, raw: string): Length {
  const value: string = raw.trim();
  if (value === "0") return ZERO;
  let match: RegExpMatchArray | null = /^(-?[\d.]+(?:e-?\d+)?)px$/.exec(value);
  if (match != null) return { percent: 0, px: Number(match[1]) };
  match = /^(-?[\d.]+(?:e-?\d+)?)%$/.exec(value);
  if (match != null) return { percent: Number(match[1]), px: 0 };
  match = /^calc\(\s*(-?[\d.]+(?:e-?\d+)?)%\s*([+-])\s*(-?[\d.]+(?:e-?\d+)?)px\s*\)$/.exec(value);
  if (match != null) return { percent: Number(match[1]), px: (match[2] === "-" ? -1 : 1) * Number(match[3]) };
  return fail(element, `unreadable length "${raw}"`);
}

const pxOf = (element: Element, raw: string): number => {
  const length: Length = parseLength(element, raw);
  if (length.percent !== 0) fail(element, `a percentage where px is read: "${raw}"`);
  return length.px;
};

const resolve = (length: Length, reference: number): number => (length.percent / 100) * reference + length.px;

/**
 * jsdom's style parser keeps six significant digits of each number inside `calc()` (`calc(33.3333% - 11px)`), which
 * moves a box by up to a ten-thousandth of its container. {@link keepCalcPrecision} records each value a script
 * writes to these properties as written; the model reads that value where the parsed one is what jsdom made of it.
 */
const PRECISE_PROPERTIES: ReadonlyArray<readonly [camel: string, kebab: string]> = [
  ["flexBasis", "flex-basis"],
  ["width", "width"],
  ["height", "height"],
  ["left", "left"],
  ["top", "top"],
];
const writtenValues: WeakMap<CSSStyleDeclaration, Map<string, string>> = new WeakMap<CSSStyleDeclaration, Map<string, string>>();

/** Records the values written to `flexBasis`, `width`, `height`, `left` and `top` as written; returns the undo. */
export function keepCalcPrecision(): () => void {
  const prototype: CSSStyleDeclaration = CSSStyleDeclaration.prototype;
  const undo: Array<() => void> = [];
  for (const [camel, kebab] of PRECISE_PROPERTIES) {
    const descriptor: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(prototype, camel);
    if (descriptor?.set == null) continue;
    Object.defineProperty(prototype, camel, {
      ...descriptor,
      set(this: CSSStyleDeclaration, value: unknown): void {
        let written: Map<string, string> | undefined = writtenValues.get(this);
        if (written == null) writtenValues.set(this, (written = new Map<string, string>()));
        written.set(kebab, String(value));
        descriptor.set?.call(this, value);
      },
    });
    undo.push((): void => {
      Object.defineProperty(prototype, camel, descriptor);
    });
  }
  return (): void => {
    for (const step of undo) step();
  };
}

/** A style value as written, where jsdom's parsed value is what it makes of the written one; else the parsed value. */
function styleValue(element: Element, name: string): string {
  const style: CSSStyleDeclaration = (element as HTMLElement).style;
  const parsed: string = style.getPropertyValue(name);
  const written: string | undefined = writtenValues.get(style)?.get(name);
  if (written == null || written === parsed) return parsed;
  const probe: HTMLElement = element.ownerDocument.createElement("div");
  probe.style.setProperty(name, written);
  return probe.style.getPropertyValue(name) === parsed ? written : parsed;
}

function readSpec(element: Element): Spec {
  const spec: Spec = {
    display: "block",
    direction: "row",
    width: null,
    height: null,
    maxWidth: null,
    maxHeight: null,
    minWidthZero: false,
    minHeightZero: false,
    grow: null,
    shrink: null,
    basis: null,
    alignSelf: "stretch",
    absolute: false,
    left: null,
    top: null,
    borderBox: false,
    padding: { left: 0, right: 0, top: 0, bottom: 0 },
  };
  for (const name of Array.from(element.classList)) {
    const known: ((s: Spec) => void) | undefined = CLASS_TABLE[name];
    if (known != null) {
      known(spec);
      continue;
    }
    const base: string = name.slice(name.lastIndexOf(":") + 1);
    if (SIZE_CLASS.test(base)) fail(element, `a class that sets a size the model does not know: "${name}"`);
  }
  const style: CSSStyleDeclaration = (element as HTMLElement).style;
  for (let index = 0; index < style.length; index++) {
    const name: string = style.item(index);
    const value: string = styleValue(element, name);
    switch (name) {
      case "width":
        spec.width = parseLength(element, value);
        break;
      case "height":
        spec.height = parseLength(element, value);
        break;
      case "flex-grow":
        spec.grow = Number(value);
        break;
      case "flex-shrink":
        spec.shrink = Number(value);
        break;
      case "flex-basis":
        spec.basis = value === "auto" ? null : parseLength(element, value);
        break;
      case "align-self":
        if (value === "flex-start" || value === "start") spec.alignSelf = "flex-start";
        else if (value === "stretch" || value === "auto" || value === "normal") spec.alignSelf = "stretch";
        else fail(element, `align-self "${value}"`);
        break;
      case "display":
        if (value === "flex" || value === "block" || value === "contents" || value === "none") spec.display = value;
        else fail(element, `display "${value}"`);
        break;
      case "flex-direction":
        if (value === "row" || value === "column") spec.direction = value;
        else fail(element, `flex-direction "${value}"`);
        break;
      case "left":
        spec.left = parseLength(element, value);
        break;
      case "top":
        spec.top = parseLength(element, value);
        break;
      case "box-sizing":
        spec.borderBox = value === "border-box";
        break;
      case "padding-left":
      case "padding-right":
      case "padding-top":
      case "padding-bottom":
        spec.padding[name.slice("padding-".length) as "left" | "right" | "top" | "bottom"] = pxOf(element, value);
        break;
      default:
        if (!NEUTRAL_STYLE.test(name)) fail(element, `an inline style the model does not read: "${name}: ${value}"`);
    }
  }
  const padded: boolean = spec.padding.left + spec.padding.right + spec.padding.top + spec.padding.bottom > 0;
  if (padded && !spec.borderBox) fail(element, "padding on a content-box element");
  return spec;
}

interface FlexItem {
  readonly element: Element;
  readonly spec: Spec;
  readonly base: number;
  readonly hypothetical: number;
  readonly grow: number;
  readonly shrink: number;
  readonly floor: number;
  readonly max: number;
  readonly autoMin: boolean;
}

/** CSS Flexbox §9.7, Resolving Flexible Lengths, for one line. */
function resolveFlexibleLengths(items: readonly FlexItem[], mainSize: number): number[] {
  const growing: boolean = items.reduce((sum: number, item: FlexItem): number => sum + item.hypothetical, 0) < mainSize;
  const target: number[] = items.map((item: FlexItem): number => item.hypothetical);
  const frozen: boolean[] = items.map(
    (item: FlexItem): boolean =>
      (growing ? item.grow : item.shrink) === 0 || (growing && item.base > item.hypothetical) || (!growing && item.base < item.hypothetical),
  );
  const freeSpace = (): number =>
    mainSize - items.reduce((sum: number, item: FlexItem, k: number): number => sum + (frozen[k] ? target[k]! : item.base), 0);
  const initial: number = freeSpace();
  for (let round = 0; round <= items.length && frozen.some((f: boolean): boolean => !f); round++) {
    let remaining: number = freeSpace();
    const open: number[] = items.map((_: FlexItem, k: number): number => k).filter((k: number): boolean => !frozen[k]);
    const factors: number = open.reduce((sum: number, k: number): number => sum + (growing ? items[k]!.grow : items[k]!.shrink), 0);
    if (factors < 1 && Math.abs(initial * factors) < Math.abs(remaining)) remaining = initial * factors;
    if (growing) {
      for (const k of open) target[k] = items[k]!.base + (factors > 0 ? (remaining * items[k]!.grow) / factors : 0);
    } else {
      const scaled: number = open.reduce((sum: number, k: number): number => sum + items[k]!.shrink * items[k]!.base, 0);
      for (const k of open) target[k] = items[k]!.base + (scaled > 0 ? (remaining * items[k]!.shrink * items[k]!.base) / scaled : 0);
    }
    let violation: number = 0;
    const clamped: Array<"min" | "max" | null> = items.map((): null => null);
    for (const k of open) {
      const raw: number = target[k]!;
      const value: number = Math.min(Math.max(raw, items[k]!.floor), Math.max(items[k]!.floor, items[k]!.max));
      if (value > raw) clamped[k] = "min";
      if (value < raw) clamped[k] = "max";
      violation += value - raw;
      target[k] = value;
    }
    for (const k of open) {
      if (violation === 0 || (violation > 0 && clamped[k] === "min") || (violation < 0 && clamped[k] === "max")) frozen[k] = true;
    }
  }
  return target;
}

/**
 * The boxes of every element under `root`, `root` taken as a block container of the box `frame` (for a
 * `display: contents` root, the box its parent gives). Elements for which `stop` holds get their box but are not
 * entered.
 */
export function resolveLayoutBoxes(root: Element, frame: LayoutBox, stop: (element: Element) => boolean): Map<Element, LayoutBox> {
  const boxes: Map<Element, LayoutBox> = new Map<Element, LayoutBox>();
  const place = (element: Element, box: LayoutBox): void => {
    boxes.set(element, box);
    if (!stop(element)) layOutChildren(element, readSpec(element), box);
  };
  const layOutChildren = (parent: Element, spec: Spec, box: LayoutBox): void => {
    const children: Element[] = Array.from(parent.children).filter((child: Element): boolean => readSpec(child).display !== "none");
    if (spec.display === "flex") layOutFlex(children, spec.direction, box);
    else layOutBlock(children, box);
  };
  const layOutBlock = (children: readonly Element[], box: LayoutBox): void => {
    let cursor: number = box.y;
    for (const child of children) {
      const spec: Spec = readSpec(child);
      if (spec.display === "contents") fail(child, "a display: contents element inside the walk");
      if (spec.absolute) {
        if (spec.left == null || spec.top == null || spec.width == null || spec.height == null) fail(child, "an absolute box without left, top, width and height");
        place(child, {
          x: box.x + resolve(spec.left!, box.width),
          y: box.y + resolve(spec.top!, box.height),
          width: Math.max(0, resolve(spec.width!, box.width)),
          height: Math.max(0, resolve(spec.height!, box.height)),
        });
        continue;
      }
      if (spec.height == null) fail(child, "a block box with no height (content-sized)");
      const width: number = Math.min(spec.width == null ? box.width : resolve(spec.width, box.width), spec.maxWidth == null ? Infinity : resolve(spec.maxWidth, box.width));
      const height: number = Math.min(resolve(spec.height!, box.height), spec.maxHeight == null ? Infinity : resolve(spec.maxHeight, box.height));
      place(child, { x: box.x, y: cursor, width: Math.max(0, width), height: Math.max(0, height) });
      cursor += Math.max(0, height);
    }
  };
  const layOutFlex = (children: readonly Element[], direction: "row" | "column", box: LayoutBox): void => {
    const row: boolean = direction === "row";
    const mainSize: number = row ? box.width : box.height;
    const crossSize: number = row ? box.height : box.width;
    const items: FlexItem[] = children.map((element: Element): FlexItem => {
      const spec: Spec = readSpec(element);
      if (spec.display === "contents") fail(element, "a display: contents flex item");
      if (spec.absolute) fail(element, "an absolute flex item");
      const mainLength: Length | null = row ? spec.width : spec.height;
      const basisLength: Length | null = spec.basis ?? mainLength;
      if (basisLength == null) return fail(element, "a content-sized flex item (no basis, no main size)");
      const base: number = resolve(basisLength, mainSize);
      const maxLength: Length | null = row ? spec.maxWidth : spec.maxHeight;
      const max: number = maxLength == null ? Infinity : resolve(maxLength, mainSize);
      const paddingFloor: number = row ? spec.padding.left + spec.padding.right : spec.padding.top + spec.padding.bottom;
      const floor: number = Math.max(0, paddingFloor);
      const hypothetical: number = Math.min(Math.max(base, floor), Math.max(floor, max));
      return {
        element,
        spec,
        base,
        hypothetical,
        grow: spec.grow ?? 0,
        shrink: spec.shrink ?? 1,
        floor,
        max,
        autoMin: !(row ? spec.minWidthZero : spec.minHeightZero),
      };
    });
    const sizes: number[] = resolveFlexibleLengths(items, mainSize);
    let cursor: number = row ? box.x : box.y;
    items.forEach((item: FlexItem, k: number): void => {
      const main: number = sizes[k]!;
      if (item.autoMin && main < item.hypothetical - 1e-9) fail(item.element, "shrunk below its hypothetical size with an automatic (content) minimum");
      const crossLength: Length | null = row ? item.spec.height : item.spec.width;
      const crossMaxLength: Length | null = row ? item.spec.maxHeight : item.spec.maxWidth;
      const crossMax: number = crossMaxLength == null ? Infinity : resolve(crossMaxLength, crossSize);
      let cross: number;
      if (crossLength != null) cross = resolve(crossLength, crossSize);
      else if (item.spec.alignSelf === "stretch") cross = crossSize;
      else cross = fail(item.element, "align-self: flex-start with no cross size (content-sized)");
      cross = Math.max(0, Math.min(cross, crossMax));
      const crossStart: number = row ? box.y : box.x;
      place(item.element, row ? { x: cursor, y: crossStart, width: main, height: cross } : { x: crossStart, y: cursor, width: cross, height: main });
      cursor += main;
    });
  };
  const rootSpec: Spec = readSpec(root);
  layOutChildren(root, rootSpec.display === "contents" ? { ...rootSpec, display: "block" } : rootSpec, frame);
  return boxes;
}
