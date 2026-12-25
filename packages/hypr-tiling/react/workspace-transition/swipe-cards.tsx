"use client";

import * as React from "react";

import { styleVariableRef, TILING_STYLE_VARIABLES } from "../../engine/style-variables";
import { WORKSPACE_TRANSITION_CARD_ATTR } from "../dom-view-capture";
import { resolveSurfaceInk, themeJoin, type useTilingTheme } from "../theme";

/**
 * What the incoming slot shows while a swipe is held: the workspace's name and its panes' titles, drawn from the set,
 * mounting no pane. A peek runs nothing.
 */
export interface TilingWorkspaceTransitionCard {
  /** The workspace's name. */
  readonly name: string;
  /** Its panes' titles, up to four. */
  readonly titles: ReadonlyArray<string>;
  /** How many more panes it has than `titles` lists (shown as "+N"). */
  readonly more: number;
}

/** The titles' and "+N"'s opacity under the card's name. */
const CARD_TITLE_OPACITY: number = 0.85;

/** Which of the card's custom properties the host set where the card is. */
interface CardHostColors {
  readonly surface: boolean;
  readonly text: boolean;
}

const NO_HOST_COLORS: CardHostColors = { surface: false, text: false };

/**
 * Reads, before the card paints, whether the host set `--hpt-swipe-card-surface` and `--hpt-swipe-card-text` where the
 * card is. An unset property can't fall back to a theme class from inline CSS, so the card uses each only when set.
 */
function useCardHostColors(ref: React.RefObject<HTMLElement | null>): CardHostColors {
  const [colors, setColors] = React.useState<CardHostColors>(NO_HOST_COLORS);
  React.useLayoutEffect((): void => {
    const element: HTMLElement | null = ref.current;
    if (element == null) return;
    const computed: CSSStyleDeclaration = getComputedStyle(element);
    const surface: boolean = computed.getPropertyValue(TILING_STYLE_VARIABLES.swipeCardSurface.name).trim() !== "";
    const text: boolean = computed.getPropertyValue(TILING_STYLE_VARIABLES.swipeCardText.name).trim() !== "";
    if (surface || text) setColors({ surface, text });
  }, [ref]);
  return colors;
}

/**
 * Makes the card inert before it paints. Set on the element: React 18 writes no `inert` prop (`inert={true}` is
 * dropped with a warning), and the attribute says it where the browser has no such property.
 */
function useInert(ref: React.RefObject<HTMLElement | null>): void {
  React.useLayoutEffect((): void => {
    const element: HTMLElement | null = ref.current;
    if (element == null) return;
    element.inert = true;
    if (!element.hasAttribute("inert")) element.setAttribute("inert", "");
  }, [ref]);
}

/**
 * The incoming slot's card: the workspace's name and its panes' titles, drawn from the set. It mounts no pane, takes
 * no input and is hidden from assistive tech (the tabs say where the swipe leads). It moves with the incoming layer.
 */
export function WorkspaceCard(props: {
  readonly card: TilingWorkspaceTransitionCard;
  readonly showName: boolean;
  readonly opacity: number;
  /** The `cards` frame while the tree is hidden (the card carries it then). */
  readonly frame: React.CSSProperties | null;
  /** The card's edge that comes into view first: its text sits there, so a short hold shows it. */
  readonly enteringEdge: "start" | "end";
  readonly theme: ReturnType<typeof useTilingTheme>;
}): React.ReactElement {
  const { card, theme } = props;
  const ref = React.useRef<HTMLDivElement | null>(null);
  useInert(ref);
  const host: CardHostColors = useCardHostColors(ref);
  // The host's pane colours, where it set them; else the theme's pane surface, with the text colour a built-in one
  // brings (not over a surface the host set), and the inherited one otherwise.
  const textStyle: React.CSSProperties | null = host.text ? { color: styleVariableRef("swipeCardText") } : null;
  return (
    <div
      ref={ref}
      {...{ [WORKSPACE_TRANSITION_CARD_ATTR]: "" }}
      aria-hidden="true"
      className={themeJoin(theme)(theme.paneShell.surface, host.surface ? undefined : resolveSurfaceInk(theme))}
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 2,
        visibility: "visible",
        opacity: props.opacity,
        pointerEvents: "none",
        display: "flex",
        flexDirection: "column",
        alignItems: props.enteringEdge === "end" ? "flex-end" : "flex-start",
        textAlign: props.enteringEdge === "end" ? "right" : "left",
        gap: 8,
        padding: 16,
        boxSizing: "border-box",
        overflow: "hidden",
        ...(host.surface ? { background: styleVariableRef("swipeCardSurface") } : null),
        ...textStyle,
        ...props.frame,
      }}
    >
      {props.showName ? <div className={theme.paneHeader.titleText} style={textStyle ?? undefined}>{card.name}</div> : null}
      {card.titles.map((title: string, index: number) => (
        // Dimmed a little under the name, and still at least 4.5:1 on the pane's own colours.
        <div key={index} className={theme.paneHeader.titleText} style={{ ...textStyle, opacity: CARD_TITLE_OPACITY }}>
          {title}
        </div>
      ))}
      {card.more > 0 ? (
        <div className={theme.paneHeader.titleText} style={{ ...textStyle, opacity: CARD_TITLE_OPACITY }}>
          +{card.more}
        </div>
      ) : null}
    </div>
  );
}
