import * as React from "react";
import type { HomeSkin } from "./page";

// The Phone view's status bar: the time, the Dynamic Island and three icons at the top of the frame, so the frame reads
// as a phone and the demo starts below its rounded corners. Decoration only: the page draws it while the Phone view is
// on, so neither the prerendered `/` nor a real phone has it.

/**
 * The Phone view's frame: 390 px wide and 844 at most, shorter where the window is. The status bar lies in the top
 * 60 px; below it and at the sides the phone home's own 2 px of padding, and 2 px between its menu bar and the panes.
 */
export const PHONE_FRAME: string =
  "relative my-auto max-h-[844px] w-[390px] max-w-full gap-0.5 self-center overflow-hidden rounded-[40px] border px-0.5 pb-0.5 pt-[62px]";

/**
 * The island, in the proportions the 14 to 17 Pro phones have: 126 × 37.33 pt, 11.33 pt below the top, on a screen 402
 * pt wide. The frame's screen is 388 px wide inside its 1 px border, so a point is 388 / 402 of a px: the island is
 * 122 × 36 px, 11 below the top, and its radius is half its height. The frame is 390 px wide at every window size (the bar is not scaled
 * when the window is short), so these numbers hold at all of them.
 */
const ISLAND: { readonly widthPx: number; readonly heightPx: number; readonly topPx: number } = { widthPx: 122, heightPx: 36, topPx: 11 };

interface BarTokens {
  /** The time and the icons. The bar has no colour of its own: like a phone's, it lies on the page's. */
  readonly ink: string;
  /** The island's edge: it parts the island from a page nearly as dark. */
  readonly islandEdge: string;
}

const TOKENS: Record<HomeSkin, BarTokens> = {
  mosaic: { ink: "text-stone-100", islandEdge: "ring-1 ring-inset ring-white/20" },
  editorial: { ink: "text-[#241f17]", islandEdge: "" },
  canvas: { ink: "text-slate-800", islandEdge: "" },
};

export function PhoneStatusBar({ skin }: { skin: HomeSkin }): React.ReactElement {
  const tokens: BarTokens = TOKENS[skin];
  return (
    <div
      aria-hidden
      data-phone-status-bar=""
      // The 2 px below put the time and the icons on the island's middle line (11 + 36 / 2 = 29 px from the top).
      className={`absolute inset-x-0 top-0 flex h-[60px] cursor-default select-none items-center justify-between pb-0.5 ${tokens.ink}`}
    >
      <span className="w-[119px] pl-2 text-center text-[15px] font-semibold tabular-nums leading-none">9:41</span>
      <span
        data-phone-island=""
        style={{ width: ISLAND.widthPx, height: ISLAND.heightPx, top: ISLAND.topPx, borderRadius: ISLAND.heightPx / 2 }}
        className={`absolute left-1/2 -translate-x-1/2 bg-[#050506] ${tokens.islandEdge}`}
      />
      <span className="flex w-[119px] items-center justify-center gap-[5px] pr-2">
        <svg width="17" height="11" viewBox="0 0 17 11" focusable="false" className="fill-current">
          <rect x="0" y="7" width="3" height="4" rx="0.8" />
          <rect x="4.6" y="5" width="3" height="6" rx="0.8" />
          <rect x="9.2" y="2.5" width="3" height="8.5" rx="0.8" />
          <rect x="13.8" y="0" width="3" height="11" rx="0.8" />
        </svg>
        <svg width="16" height="12" viewBox="0 0 16 12" focusable="false" className="fill-none stroke-current">
          <path d="M1.2 4.3A9.7 9.7 0 0 1 14.8 4.3M3.7 6.9A6.1 6.1 0 0 1 12.3 6.9" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="8" cy="9.8" r="1.5" className="fill-current stroke-none" />
        </svg>
        <svg width="26" height="12" viewBox="0 0 26 12" focusable="false" className="fill-current">
          <rect x="0.5" y="0.5" width="22" height="11" rx="3.2" className="fill-none stroke-current" strokeOpacity="0.45" />
          <rect x="2" y="2" width="19" height="8" rx="2" />
          <path d="M24 4V8C24.9 7.7 25.4 6.9 25.4 6S24.9 4.3 24 4Z" fillOpacity="0.5" />
        </svg>
      </span>
    </div>
  );
}
