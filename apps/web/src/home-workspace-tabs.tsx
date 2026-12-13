import * as React from "react";
import {
  useWorkspaceSwipe,
  type TilingWorkspaceTab,
  type TilingWorkspaceTablistElementProps,
  type TilingWorkspaceSwipeSnapshot,
} from "@n-uf/hypr-tiling";
import { LIBRARY_VERSION } from "./changelog";
import { SKIN_FOCUS_RING_ONLY } from "./focus-ring";
import { HOME_WORKSPACE_ID_CHANGELOG } from "./home-workspaces";
import type { HomeSkin } from "./page";

// Workspace tab strip for the homepage chrome. Spreads the headless
// `useTilingWorkspaceTabs` props (a11y + native drop targets) and paints the
// per-skin tokens plus a swipe-progress tick that follows `useWorkspaceSwipe`.
// Must render under `TilingWorkspaceSwipeScope` alongside the set-mode renderer.

interface WorkspaceTabChrome {
  readonly rail: string;
  readonly tabBase: string;
  readonly tabActive: string;
  readonly tabInactive: string;
  readonly tabDrop: string;
  readonly tabIndex: string;
  readonly swipeTick: string;
}

const WORKSPACE_TAB_CHROME: Record<HomeSkin, WorkspaceTabChrome> = {
  mosaic: {
    rail: "relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    tabBase:
      "relative flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] outline-none transition-colors",
    tabActive: "border-amber-300/55 bg-amber-300/10 text-amber-100",
    tabInactive:
      "border-white/[0.07] bg-white/[0.02] text-stone-400 hover:border-white/20 hover:text-stone-100",
    tabDrop: "border-amber-200 bg-amber-300/20 text-amber-50",
    tabIndex: "font-semibold opacity-70",
    swipeTick: "absolute bottom-0 left-0 h-0.5 rounded-full bg-amber-300/80",
  },
  editorial: {
    rail: "relative flex min-w-0 flex-1 items-center gap-3 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    tabBase:
      "relative flex shrink-0 items-baseline gap-1.5 border-b-2 pb-0.5 pt-1 font-mono text-[10px] uppercase tracking-[0.16em] outline-none transition-colors",
    tabActive: "border-b-[#241f17] text-[#241f17]",
    tabInactive: "border-b-transparent text-[#9c8f77] hover:text-[#241f17]",
    tabDrop: "border-b-[#241f17] text-[#241f17]",
    tabIndex: "text-[#b0a487]",
    swipeTick: "absolute bottom-0 left-0 h-px bg-[#241f17]",
  },
  canvas: {
    rail: "relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    tabBase:
      "relative flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] outline-none transition-colors",
    tabActive: "border-cyan-300 bg-cyan-50 text-cyan-700",
    tabInactive:
      "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800",
    tabDrop: "border-cyan-400 bg-cyan-100 text-cyan-800",
    tabIndex: "font-semibold text-slate-400",
    swipeTick: "absolute bottom-0 left-0 h-0.5 rounded-full bg-cyan-400",
  },
};

// The phone bar (Tiles mode): the rail takes what the bar leaves beside the
// Read and skin buttons, and the three tabs share it at the bar's height with
// 11px text and no index digit, so the panes below get the height. Only the
// layout differs from the desktop rail; the colours are the skin's own.
const PHONE_RAIL: string = "relative flex min-w-0 flex-1 items-stretch gap-0.5";

const PHONE_TAB_BASE: Record<HomeSkin, string> = {
  mosaic:
    "relative flex min-w-0 flex-1 items-center justify-center rounded-[4px] border px-1 font-mono text-[11px] uppercase tracking-[0.04em] outline-none transition-colors",
  editorial:
    "relative flex min-w-0 flex-1 items-center justify-center border-b-2 px-1 font-mono text-[11px] uppercase tracking-[0.04em] outline-none transition-colors",
  canvas:
    "relative flex min-w-0 flex-1 items-center justify-center rounded-[4px] border px-1 font-mono text-[11px] uppercase tracking-[0.04em] outline-none transition-colors",
};

function composeClassName(
  hookClassName: string | undefined,
  ...parts: ReadonlyArray<string>
): string {
  return [hookClassName, ...parts]
    .filter((part: string | undefined): part is string => part != null && part !== "")
    .join(" ");
}

function swipeTickStyle(
  tabs: ReadonlyArray<TilingWorkspaceTab>,
  swipe: TilingWorkspaceSwipeSnapshot,
): React.CSSProperties | null {
  if (tabs.length === 0) {
    return null;
  }
  if (swipe.phase === "idle") {
    return null;
  }
  const activeIndex: number = tabs.findIndex(
    (tab: TilingWorkspaceTab): boolean => tab.isActive,
  );
  if (activeIndex < 0) {
    return null;
  }
  const widthPercent: number = 100 / tabs.length;
  // The swipe's position: continuous through the commit (the active index
  // changes mid-settle; the position never jumps a whole workspace). It is set
  // whenever a swipe is not idle; at rest the active index is the position.
  const shift: number = swipe.position ?? activeIndex;
  return {
    width: `${widthPercent}%`,
    transform: `translateX(${shift * 100}%)`,
    opacity: Math.min(1, Math.abs(shift - activeIndex)),
  };
}

/** The dots' spacing (px), and one dot's size. */
const DOT_STEP_PX: number = 10;
const DOT_PX: number = 5;

/**
 * The position dots (the site's setting): one per workspace, the active one a
 * pill that stretches towards the workspace a swipe heads to, drawn from the
 * swipe's `position` (at rest, the active index).
 */
function PositionDots({ count, position }: { count: number; position: number }): React.ReactElement {
  const at: number = Math.min(count - 1, Math.max(0, position));
  const lo: number = Math.floor(at);
  const fraction: number = at - lo;
  // The pill grows towards the next dot over the first half, then its back follows.
  const left: number = lo * DOT_STEP_PX + (fraction > 0.5 ? (fraction - 0.5) * 2 * DOT_STEP_PX : 0);
  const right: number = lo * DOT_STEP_PX + DOT_PX + (fraction < 0.5 ? fraction * 2 * DOT_STEP_PX : DOT_STEP_PX);
  return (
    <span
      aria-hidden
      data-position-dots=""
      className="pointer-events-none absolute bottom-0.5 left-1/2 h-[5px] -translate-x-1/2"
      style={{ width: (count - 1) * DOT_STEP_PX + DOT_PX }}
    >
      {Array.from({ length: count }, (_unused: unknown, index: number): React.ReactElement => (
        <span
          key={index}
          className="absolute top-0 rounded-full bg-current opacity-30"
          style={{ left: index * DOT_STEP_PX, width: DOT_PX, height: DOT_PX }}
        />
      ))}
      <span
        className="absolute top-0 rounded-full bg-current"
        style={{ left, width: Math.max(DOT_PX, right - left), height: DOT_PX }}
      />
    </span>
  );
}

export function HomeWorkspaceTabStrip({
  skin,
  tabs,
  tablistProps,
  phone = false,
  dots = false,
  label = "workspaces",
}: {
  skin: HomeSkin;
  tabs: ReadonlyArray<TilingWorkspaceTab>;
  tablistProps: TilingWorkspaceTablistElementProps;
  /** The phone bar: equal tabs filling the bar beside its buttons, no index digit or version. */
  phone?: boolean;
  /** The position dots (the site's setting, off by default). */
  dots?: boolean;
  /** The tablist's name, where a page shows two. */
  label?: string;
}): React.ReactElement {
  const tokens: WorkspaceTabChrome = WORKSPACE_TAB_CHROME[skin];
  const swipe: TilingWorkspaceSwipeSnapshot = useWorkspaceSwipe();
  const tickStyle: React.CSSProperties | null = swipeTickStyle(tabs, swipe);
  const tabBase: string = phone ? `${PHONE_TAB_BASE[skin]} focus-visible:z-10 ${SKIN_FOCUS_RING_ONLY[skin]}` : tokens.tabBase;
  const activeIndex: number = tabs.findIndex((tab: TilingWorkspaceTab): boolean => tab.isActive);

  return (
    <div
      {...tablistProps}
      aria-label={label}
      className={composeClassName(tablistProps.className, phone ? PHONE_RAIL : tokens.rail)}
    >
      {tabs.map((tab: TilingWorkspaceTab, index: number): React.ReactElement => {
        const stateClass: string = tab.isDropTarget
          ? tokens.tabDrop
          : tab.isActive
            ? tokens.tabActive
            : tokens.tabInactive;
        return (
          <button
            key={tab.workspace.id}
            {...tab.tabProps}
            className={composeClassName(
              tab.tabProps.className,
              tabBase,
              stateClass,
            )}
          >
            {phone ? null : (
              <span aria-hidden className={tokens.tabIndex}>
                {index + 1}
              </span>
            )}
            <span className="truncate">
              {!phone && tab.workspace.id === HOME_WORKSPACE_ID_CHANGELOG
                ? `${tab.workspace.name} \u00b7 ${LIBRARY_VERSION}`
                : tab.workspace.name}
            </span>
          </button>
        );
      })}
      {tickStyle != null ? (
        <span aria-hidden className={tokens.swipeTick} style={tickStyle} />
      ) : null}
      {dots && tabs.length > 1 ? (
        <PositionDots count={tabs.length} position={swipe.position ?? Math.max(0, activeIndex)} />
      ) : null}
    </div>
  );
}
