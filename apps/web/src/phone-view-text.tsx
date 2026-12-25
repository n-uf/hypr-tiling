import { motionSwipeSink } from "@n-uf/phone-sim/motion";
import { PhoneSim, type MouseSwipeSink, type PhoneSimProps } from "@n-uf/phone-sim/react";
import * as React from "react";
import { SKIN_FOCUS_RING } from "./focus-ring";
import { PaneExtraTextContext } from "./pane-metrics";
import type { HomeSkin } from "./skin";
import {
  PHONE_GESTURES,
  PHONE_GESTURES_COPY,
  PHONE_LAYOUT_COPY,
  PHONE_SECTION_TITLE,
  phoneSectionText,
  type PhoneGesture,
} from "./phone-view-copy";

// The words about the phone layout, drawn in each skin's own type and colours
// (the pane vocabulary of `docs.tsx`, `content-editorial.tsx` and
// `content-canvas.tsx`, on the page's own surface). They read from
// `phone-view-copy.ts` and show in two places:
//
//   - `PhoneViewColumn`: two columns in the gaps either side of the Phone
//     view's frame, in the prerendered HTML of the desktop home, shown while
//     the Phone view is on;
//   - `PhoneLayoutSection`: the "On a phone" section, shown wherever the
//     columns are not, so a visitor on any screen can read the same words
//     once: at the end of the Intro pane on a phone (the one pane the phone's
//     first paint, and so its prerendered HTML, carries: the other panes mount
//     after hydration), at the end of the Features pane on the desktop home
//     with the view off (also a window narrower than the view's switch).
//
// The columns draw nothing but text: they sit outside the renderer's box, so
// its pointer events, wheel and Cmd-swipe never reach them.

type Variant = "column" | "pane";

interface TextTokens {
  /** The section title (h2). */
  readonly title: string;
  /** Lead-in decoration drawn before the title (a tick), or null. */
  readonly titleMark: string | null;
  /** A rule under the title, or null. */
  readonly titleRule: string | null;
  /** A heading under the pane section's title. */
  readonly sub: string;
  /** The small caps heading ("Turn it on"). */
  readonly kicker: string;
  readonly body: string;
  readonly strong: string;
  readonly link: string;
  readonly pre: string;
  readonly list: string;
  readonly row: string;
  readonly does: string;
}

// Contrast on the skin's own page surface (the columns) and pane surface (the
// section): every text colour here is at least 4.5:1 on both. The panes' own
// kickers are lighter than that; these are the next step darker.
const TOKENS: Record<HomeSkin, TextTokens> = {
  mosaic: {
    title:
      "font-display text-[20px] font-medium leading-tight tracking-[-0.01em] text-stone-50",
    titleMark: "h-3.5 w-[2px] shrink-0 rounded-full bg-amber-300/70",
    titleRule: null,
    sub: "font-display text-[17px] font-medium leading-snug text-stone-100",
    kicker: "font-mono text-[10px] uppercase tracking-[0.32em] text-amber-300",
    body: "text-[15px] leading-[1.6] text-stone-300",
    strong: "font-semibold text-stone-100",
    link: "text-amber-200 underline decoration-amber-400/40 underline-offset-[3px] transition-colors hover:text-amber-100 hover:decoration-amber-300/70",
    pre: "overflow-x-auto rounded-md border border-white/[0.08] bg-[#0a0b0d] p-3 font-mono text-[12px] leading-relaxed text-stone-300",
    list: "flex flex-col divide-y divide-white/[0.06]",
    row: "flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0",
    does: "text-stone-400",
  },
  editorial: {
    title: "font-display text-[24px] font-normal leading-[1.1] tracking-[-0.01em] text-[#241f17]",
    titleMark: null,
    titleRule: "h-px w-full bg-[#ddd3bd]",
    sub: "font-display text-[19px] font-normal leading-[1.2] text-[#241f17]",
    kicker: "font-mono text-[10px] uppercase tracking-[0.34em] text-[#5f5646]",
    body: "text-[15px] leading-[1.7] text-[#4b4335]",
    strong: "font-semibold text-[#241f17]",
    link: "text-[#241f17] underline decoration-[#bcae90] underline-offset-[3px] transition-colors hover:decoration-[#241f17]",
    pre: "overflow-x-auto border-l-2 border-[#c9bd9f] bg-[#f3eede] py-3 pl-4 pr-3 font-mono text-[12px] leading-relaxed text-[#3a3327]",
    list: "flex flex-col",
    row: "flex flex-col gap-0.5 border-t border-[#d9cfb8] py-2.5 first:border-t-0 first:pt-0 last:pb-0",
    does: "text-[#4b4335]",
  },
  canvas: {
    title: "font-mono text-[13px] font-semibold uppercase leading-snug tracking-[0.16em] text-slate-800",
    titleMark: "mt-px h-2 w-2 shrink-0 rounded-[1px] bg-cyan-400 shadow-[0_0_5px_0_rgba(34,211,238,0.85)]",
    titleRule: "h-px w-full bg-slate-300",
    sub: "font-mono text-[12px] font-semibold uppercase leading-snug tracking-[0.12em] text-slate-800",
    kicker: "font-mono text-[10px] uppercase tracking-[0.28em] text-slate-600",
    body: "text-[15px] leading-[1.6] text-slate-600",
    strong: "font-semibold text-slate-900",
    link: "text-cyan-700 underline decoration-cyan-300 underline-offset-[3px] transition-colors hover:decoration-cyan-500",
    pre: "overflow-x-auto rounded-[1px] border border-slate-300 bg-slate-50 p-3 font-mono text-[12px] leading-relaxed text-slate-700",
    list: "flex flex-col divide-y divide-slate-300",
    row: "flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0",
    does: "text-slate-600",
  },
};

type HeadingTag = "h2" | "h3" | "h4";

function Heading({
  tag,
  className,
  children,
}: {
  tag: HeadingTag;
  className: string;
  children: React.ReactNode;
}): React.ReactElement {
  return React.createElement(tag, { className }, children);
}

// The section title: the skin's headline, with its mark or rule.
function Title({
  skin,
  tag,
  children,
}: {
  skin: HomeSkin;
  tag: HeadingTag;
  children: React.ReactNode;
}): React.ReactElement {
  const tokens: TextTokens = TOKENS[skin];
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2.5">
        {tokens.titleMark == null ? null : <span aria-hidden className={tokens.titleMark} />}
        <Heading tag={tag} className={tokens.title}>
          {children}
        </Heading>
      </div>
      {tokens.titleRule == null ? null : <span aria-hidden className={tokens.titleRule} />}
    </div>
  );
}

function SectionBlock({
  skin,
  variant,
  heading,
  children,
}: {
  skin: HomeSkin;
  variant: Variant;
  heading: string;
  children: React.ReactNode;
}): React.ReactElement {
  const tokens: TextTokens = TOKENS[skin];
  return (
    <div className="flex flex-col gap-3">
      {variant === "column" ? (
        <Title skin={skin} tag="h2">
          {heading}
        </Title>
      ) : (
        <Heading tag="h3" className={tokens.sub}>
          {heading}
        </Heading>
      )}
      {children}
    </div>
  );
}

// The first column's words: what the layout does, and how to turn it on.
function LayoutCopy({ skin, variant }: { skin: HomeSkin; variant: Variant }): React.ReactElement {
  const tokens: TextTokens = TOKENS[skin];
  return (
    <SectionBlock skin={skin} variant={variant} heading={PHONE_LAYOUT_COPY.heading}>
      <p className={tokens.body}>{PHONE_LAYOUT_COPY.paragraph}</p>
      <Heading tag={variant === "column" ? "h3" : "h4"} className={`${tokens.kicker} mt-1`}>
        {PHONE_LAYOUT_COPY.turnOnHeading}
      </Heading>
      <pre className={tokens.pre}>
        <code>{PHONE_LAYOUT_COPY.sample}</code>
      </pre>
      <p className={tokens.body}>{PHONE_LAYOUT_COPY.offNote}</p>
      <p className={`${tokens.body} max-[760px]:[&_a]:inline-flex max-[760px]:[&_a]:min-h-11 max-[760px]:[&_a]:items-center`}>
        <a
          href={PHONE_LAYOUT_COPY.guideHref}
          className={`${tokens.link} rounded-[2px] ${SKIN_FOCUS_RING[skin]}`}
        >
          {PHONE_LAYOUT_COPY.guideLabel}
        </a>
      </p>
    </SectionBlock>
  );
}

// The second column's words: the gestures, each in bold with what it does.
function GestureCopy({
  skin,
  variant,
  gestures,
}: {
  skin: HomeSkin;
  variant: Variant;
  gestures: ReadonlyArray<PhoneGesture>;
}): React.ReactElement {
  const tokens: TextTokens = TOKENS[skin];
  return (
    <SectionBlock skin={skin} variant={variant} heading={PHONE_GESTURES_COPY.heading}>
      <ul className={tokens.list}>
        {gestures.map(
          (item: PhoneGesture): React.ReactElement => (
            <li key={item.id} className={`${tokens.row} ${tokens.body}`}>
              <strong className={tokens.strong}>{item.gesture}</strong>{" "}
              <span className={tokens.does}>{item.does}</span>
            </li>
          ),
        )}
      </ul>
      {variant === "column" ? <p className={tokens.body}>{PHONE_GESTURES_COPY.pageNote}</p> : null}
    </SectionBlock>
  );
}

// The phone frame is 390 px wide, centred in the stage; each column's box runs
// from the stage's edge to 2rem from the frame, and the text sits against the
// frame (it hugs it on a wide window, so the three read as one group). The box
// is as tall as the stage and centres its text on the frame; a window too short
// for the text scrolls the text, not the page.
const COLUMN_BOX: string = "pointer-events-none absolute inset-y-0 items-center";
const COLUMN_TEXT: string =
  "pointer-events-auto max-h-full w-[19.5rem] max-w-full overflow-y-auto overscroll-contain px-1 py-1";

/**
 * One column beside the Phone view's frame: `"left"` holds what the layout
 * does and how to turn it on, `"right"` the gestures. Render it whenever the
 * desktop home is, so the prerendered HTML carries it (left before the frame
 * and right after it, so the tab order follows the page); `shown` (the Phone
 * view is on) decides whether it paints. It is positioned against the stage, so
 * the frame's size and place do not change when it appears.
 */
function PhoneViewColumn({
  skin,
  side,
  shown,
}: {
  skin: HomeSkin;
  side: "left" | "right";
  shown: boolean;
}): React.ReactElement {
  const display: string = shown ? "flex" : "hidden";
  return side === "left" ? (
    <div
      data-phone-view-column="left"
      className={`${COLUMN_BOX} ${display} left-0 right-[calc(50%+195px+2rem)] justify-end`}
    >
      <div className={COLUMN_TEXT}>
        <LayoutCopy skin={skin} variant="column" />
      </div>
    </div>
  ) : (
    <div
      data-phone-view-column="right"
      className={`${COLUMN_BOX} ${display} left-[calc(50%+195px+2rem)] right-0 justify-start`}
    >
      <div className={COLUMN_TEXT}>
        <GestureCopy skin={skin} variant="column" gestures={PHONE_GESTURES} />
      </div>
    </div>
  );
}

/** A sideways mouse drag over the frame's panes, handed to the library's swipe: it swipes as a finger does on a phone. */
const SWIPE_SINK: MouseSwipeSink = motionSwipeSink();

/** Drags that are something else's: a pane's title bar (in every skin), inline code and the frame's own parts. */
const SWIPE_EXCLUSIONS: PhoneSimProps["exclusions"] = {
  selector: ".cursor-grab, code, [data-phone-sim-status-bar], [data-phone-sim-header], [data-phone-sim-home-indicator]",
};

interface FrameLook {
  /** `"dark"` rings the island: it parts it from a page nearly as dark. */
  readonly surface: PhoneSimProps["surface"];
  readonly style: React.CSSProperties;
}

/** A skin's frame: `ink` is the time and the icons, on the page's own colour. The demo keeps the page's text colour. */
function frameLook(surface: PhoneSimProps["surface"], ink: string, border: string): FrameLook {
  const vars: Record<`--${string}`, string> = { "--phone-sim-ink": ink, "--phone-sim-border-color": border };
  return { surface, style: { ...vars, color: "inherit" } };
}

const FRAME_LOOK: Record<HomeSkin, FrameLook> = {
  mosaic: frameLook("dark", "rgb(245 245 244)", "rgb(255 255 255 / 0.2)"),
  editorial: frameLook("light", "#241f17", "rgb(0 0 0 / 0.2)"),
  canvas: frameLook("light", "rgb(30 41 59)", "rgb(0 0 0 / 0.2)"),
};

/**
 * The stage the home draws its demo in: the demo's box (`children`) fills it,
 * and, on the desktop home, the Phone view's two columns sit against it, left
 * before the demo and right after it in the tree (so the tab order follows
 * the page). A phone has no columns. With the Phone view on, the element
 * around the demo is a centred phone frame, from the top its status bar, the
 * phone home's `menuBar` and the demo; it is 390 × 844 px, shorter where the
 * stage is. The elements around the demo are the same in every layout, so it
 * is never remounted when the layout changes.
 */
export function PhoneStage({
  skin,
  phoneView,
  isMobile,
  menuBar,
  children,
}: {
  skin: HomeSkin;
  /** The Phone view is on: the columns and the frame paint. */
  phoneView: boolean;
  isMobile: boolean;
  /** The phone home's menu bar, for the frame. */
  menuBar?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    // The panes' footers count the section's words in the pane that shows it.
    <PaneExtraTextContext.Provider value={phoneSectionExtraText({ isMobile, phoneView })}>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {isMobile ? null : <PhoneViewColumn skin={skin} side="left" shown={phoneView} />}
        <PhoneSim
          active={phoneView}
          preset="iphone"
          orientation="portrait"
          fit="contain"
          surface={FRAME_LOOK[skin].surface}
          header={phoneView ? menuBar : undefined}
          sink={phoneView ? SWIPE_SINK : null}
          exclusions={SWIPE_EXCLUSIONS}
          overscroll="x"
          // The frame has its own height: `flex-1` would stretch it past that on a tall window.
          className={phoneView ? "my-auto self-center" : "flex min-h-0 min-w-0 flex-1 flex-col"}
          style={phoneView ? FRAME_LOOK[skin].style : undefined}
        >
          {children}
        </PhoneSim>
        {isMobile ? null : <PhoneViewColumn skin={skin} side="right" shown={phoneView} />}
      </div>
    </PaneExtraTextContext.Provider>
  );
}

/**
 * "On a phone": the same words as the columns, as a section that ends a pane,
 * for a screen the Phone view does not draw on. The page's own line about
 * clicking a strip is left out: it is about the frame, and a phone taps.
 */
export function PhoneLayoutSection({ skin }: { skin: HomeSkin }): React.ReactElement {
  return (
    <div data-phone-section="" className="flex flex-col gap-4 pt-2">
      <Title skin={skin} tag="h2">
        {PHONE_SECTION_TITLE}
      </Title>
      <LayoutCopy skin={skin} variant="pane" />
      <GestureCopy skin={skin} variant="pane" gestures={PHONE_GESTURES} />
    </div>
  );
}

/** Which pane ends with the "On a phone" section on a screen, or none (the columns carry the words). */
export type PhoneSectionPane = "intro" | "features" | null;

/**
 * The one decision, read by the panes and by their footers: a phone has the
 * section in the Intro pane (the pane its prerendered HTML carries); the
 * desktop home has it in Features, except while the Phone view is on, when the
 * same words are beside the frame. A screen shows them once.
 */
export function phoneSectionPane({
  isMobile,
  phoneView,
}: {
  isMobile: boolean;
  phoneView: boolean;
}): PhoneSectionPane {
  if (isMobile) {
    return "intro";
  }
  return phoneView ? null : "features";
}

const NO_EXTRA_TEXT: Readonly<Record<string, string>> = {};
const INTRO_EXTRA_TEXT: Readonly<Record<string, string>> = { intro: phoneSectionText() };
const FEATURES_EXTRA_TEXT: Readonly<Record<string, string>> = { features: phoneSectionText() };

/** The section's words by pane id, for the pane footers' counts (`PaneExtraTextContext`). */
export function phoneSectionExtraText(where: {
  isMobile: boolean;
  phoneView: boolean;
}): Readonly<Record<string, string>> {
  const pane: PhoneSectionPane = phoneSectionPane(where);
  return pane === "intro" ? INTRO_EXTRA_TEXT : pane === "features" ? FEATURES_EXTRA_TEXT : NO_EXTRA_TEXT;
}

/**
 * The Features pane's body, with the "On a phone" section after it where
 * {@link phoneSectionPane} puts it.
 */
export function FeaturesWithPhoneText({
  skin,
  isMobile,
  phoneView,
  children,
}: {
  skin: HomeSkin;
  isMobile: boolean;
  phoneView: boolean;
  children: React.ReactNode;
}): React.ReactElement {
  // One wrapper either way, so turning the view on or off doesn't remount the pane's body.
  return (
    <div className="flex flex-col gap-4">
      {children}
      {phoneSectionPane({ isMobile, phoneView }) === "features" ? <PhoneLayoutSection skin={skin} /> : null}
    </div>
  );
}

/** The end of the Intro pane: the "On a phone" section on a phone, nothing elsewhere. */
export function IntroPhoneText({
  skin,
  isMobile,
  phoneView,
}: {
  skin: HomeSkin;
  isMobile: boolean;
  phoneView: boolean;
}): React.ReactElement | null {
  return phoneSectionPane({ isMobile, phoneView }) === "intro" ? <PhoneLayoutSection skin={skin} /> : null;
}
