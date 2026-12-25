/** The start and the end of a leaf's move: its chrome goes to the frame layer and comes back. */
/** The chrome properties the frame layer takes over from the tile root while a leaf moves. */
const FRAME_CHROME_PROPERTIES: ReadonlyArray<string> = [
  "background-color",
  "background-image",
  "background-size",
  "background-position",
  "background-repeat",
  "background-origin",
  "background-clip",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
  "box-shadow",
  "backdrop-filter",
  "-webkit-backdrop-filter",
];

/** What the tile root draws itself while the frame draws its chrome. */
const CONTENT_NEUTRAL_CHROME: ReadonlyArray<readonly [string, string]> = [
  ["background-color", "transparent"],
  ["background-image", "none"],
  ["box-shadow", "none"],
  ["border-top-color", "transparent"],
  ["border-right-color", "transparent"],
  ["border-bottom-color", "transparent"],
  ["border-left-color", "transparent"],
  ["backdrop-filter", "none"],
  ["-webkit-backdrop-filter", "none"],
  ["clip-path", ""],
];

/** One inline property leaf motion overrides on the tile root. */
export interface OverriddenProperty {
  readonly property: string;
  /** The root's own inline value and priority before the move ("" when it had none). */
  readonly savedValue: string;
  readonly savedPriority: string;
  /** What leaf motion last wrote, as the browser serialises it. */
  written: string;
}

/** A leaf in motion: the tile root it took the chrome from and that root's own inline values. */
export interface MovingLeaf {
  readonly content: HTMLElement;
  readonly overrides: ReadonlyArray<OverriddenProperty>;
  /** Content box inset inside the wrapper (the frame is drawn over the content's box). */
  readonly insetLeft: number;
  readonly insetTop: number;
  readonly insetWidth: number;
  readonly insetHeight: number;
  readonly radius: string;
}

export const movingLeaves: WeakMap<HTMLElement, MovingLeaf> = new WeakMap<HTMLElement, MovingLeaf>();

/** The wrapper's frame layer (rendered by the renderer as its first child). */
export function frameLayerOf(wrapper: HTMLElement): HTMLElement | null {
  for (const child of Array.from(wrapper.children)) {
    if (child instanceof HTMLElement && child.hasAttribute("data-hpt-leaf-frame")) {
      return child;
    }
  }
  return null;
}

/**
 * The tile root inside a leaf wrapper: its first element child that is neither
 * the frame layer nor a renderer affordance, looking through a stable-identity
 * host (`display: contents`).
 */
export function resolveLeafContent(wrapper: HTMLElement): HTMLElement | null {
  for (const child of Array.from(wrapper.children)) {
    if (!(child instanceof HTMLElement)) {
      continue;
    }
    if (child.hasAttribute("data-hpt-leaf-frame") || child.hasAttribute("data-hpt-leaf-affordance")) {
      continue;
    }
    if (child.hasAttribute("data-hpt-pane")) {
      const inner: Element | null = child.firstElementChild;
      return inner instanceof HTMLElement ? inner : null;
    }
    return child;
  }
  return null;
}

/**
 * Run `change` on `element`'s inline style with its transitions off, so the
 * consumer's own CSS transitions (a `transition: box-shadow …` on the pane) do
 * not replay when leaf motion swaps the chrome between the pane and the frame
 * layer: transitions off, the change, a style flush, then the pane's own
 * `transition` back.
 */
function withoutTransitions(element: HTMLElement, change: () => void): void {
  const value: string = element.style.getPropertyValue("transition");
  const priority: string = element.style.getPropertyPriority("transition");
  element.style.setProperty("transition", "none", "important");
  change();
  // Reading a computed value applies the change with transitions off.
  void getComputedStyle(element).getPropertyValue("box-shadow");
  if (value === "") {
    element.style.removeProperty("transition");
  } else {
    element.style.setProperty("transition", value, priority);
  }
}

export function beginMove(wrapper: HTMLElement, frame: HTMLElement | null): MovingLeaf | null {
  const content: HTMLElement | null = resolveLeafContent(wrapper);
  if (content == null) {
    return null;
  }
  wrapper.style.position = "relative";
  wrapper.style.isolation = "isolate";
  const computed: CSSStyleDeclaration = getComputedStyle(content);
  if (frame != null) {
    for (const property of FRAME_CHROME_PROPERTIES) {
      frame.style.setProperty(property, computed.getPropertyValue(property));
    }
  }
  const radius: string = [
    computed.getPropertyValue("border-top-left-radius"),
    computed.getPropertyValue("border-top-right-radius"),
    computed.getPropertyValue("border-bottom-right-radius"),
    computed.getPropertyValue("border-bottom-left-radius"),
  ]
    .map((value: string): string => value.trim().split(" ")[0] || "0px")
    .join(" ");
  const overrides: OverriddenProperty[] = [];
  withoutTransitions(content, (): void => {
    for (const [property, value] of CONTENT_NEUTRAL_CHROME) {
      const override: OverriddenProperty = {
        property,
        savedValue: content.style.getPropertyValue(property),
        savedPriority: content.style.getPropertyPriority(property),
        written: "",
      };
      if (value !== "") {
        content.style.setProperty(property, value);
        override.written = content.style.getPropertyValue(property);
      }
      overrides.push(override);
    }
  });
  const moving: MovingLeaf = {
    content,
    overrides,
    insetLeft: content.offsetLeft,
    insetTop: content.offsetTop,
    insetWidth: wrapper.offsetWidth - content.offsetWidth,
    insetHeight: wrapper.offsetHeight - content.offsetHeight,
    radius,
  };
  movingLeaves.set(wrapper, moving);
  return moving;
}

export function endMove(wrapper: HTMLElement): void {
  const moving: MovingLeaf | undefined = movingLeaves.get(wrapper);
  movingLeaves.delete(wrapper);
  if (moving != null) {
    const style: CSSStyleDeclaration = moving.content.style;
    withoutTransitions(moving.content, (): void => {
      for (const override of moving.overrides) {
        // Someone else (React re-rendering the pane's `style`) wrote this
        // property mid-glide: theirs wins, leave it alone.
        if (style.getPropertyValue(override.property) !== override.written) {
          continue;
        }
        if (override.savedValue === "") {
          style.removeProperty(override.property);
        } else {
          style.setProperty(override.property, override.savedValue, override.savedPriority);
        }
      }
    });
  }
  const frame: HTMLElement | null = frameLayerOf(wrapper);
  if (frame != null) {
    frame.removeAttribute("style");
    frame.style.display = "none";
  }
  for (const property of ["transform", "transform-origin", "opacity", "position", "isolation"]) {
    wrapper.style.removeProperty(property);
  }
}
