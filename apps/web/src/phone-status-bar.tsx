import * as React from "react";
import type { HomeSkin } from "./page";

// The Phone view's status bar: the time, a notch and three icons at the top of the frame, so the frame reads as a
// phone and the demo starts below its rounded corners. Decoration only: the page draws it while the Phone view is on,
// so neither the prerendered HTML nor a real phone has it.

/** The frame's room for the bar (44 px); the bar lies in it. */
export const PHONE_STATUS_BAR_ROOM: string = "relative pt-11";

interface BarTokens {
  readonly bar: string;
  /** The notch's edge: it parts the notch from a bar nearly as dark. */
  readonly notchEdge: string;
}

const TOKENS: Record<HomeSkin, BarTokens> = {
  mosaic: { bar: "bg-[#121316] text-stone-100", notchEdge: "stroke-white/25" },
  editorial: { bar: "bg-[#f3eede] text-[#241f17]", notchEdge: "stroke-transparent" },
  canvas: { bar: "bg-slate-50 text-slate-800", notchEdge: "stroke-transparent" },
};

/** `data-phone-status-bar`: a mouse drag from here swipes nothing (`phone-view-mouse-swipe.ts`). */
export function PhoneStatusBar({ skin }: { skin: HomeSkin }): React.ReactElement {
  const tokens: BarTokens = TOKENS[skin];
  return (
    <div
      aria-hidden
      data-phone-status-bar=""
      className={`absolute inset-x-0 top-0 flex h-11 cursor-default select-none items-center justify-between ${tokens.bar}`}
    >
      <span className="w-[119px] pl-2 text-center text-[15px] font-semibold tabular-nums leading-none">9:41</span>
      {/* 150 px wide, and 6 px more a side where it curves into the frame's edge. */}
      <svg
        data-phone-notch=""
        width="162"
        height="29"
        viewBox="0 0 162 29"
        focusable="false"
        className={`absolute left-1/2 top-0 -translate-x-1/2 fill-[#050506] ${tokens.notchEdge}`}
      >
        <path d="M0 0C4 0 6 2 6 6V12C6 21 13 28 22 28H140C149 28 156 21 156 12V6C156 2 158 0 162 0" />
      </svg>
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
