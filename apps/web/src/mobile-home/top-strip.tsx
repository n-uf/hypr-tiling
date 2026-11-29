import * as React from "react";
import type { HomeSkin } from "../page";
import { MOBILE_BAR_ATTRIBUTE } from "./read-swipe";
import { MOBILE_HOME_SKIN_TOKENS, type MobileHomeSkinTokens } from "./skin-tokens";
import type { MobileHomeMode } from "./types";

// The phone home's top chrome, replacing the desktop's stacked wordmark /
// tab-rail / skin card: one thin bar (30px) in both modes — the logo, the
// workspace tabs, a button to the other mode, and the skin menu as a glyph.

interface MobileSkinOption {
  readonly id: HomeSkin;
  readonly label: string;
}

const MOBILE_SKIN_OPTIONS: ReadonlyArray<MobileSkinOption> = [
  { id: "mosaic", label: "Mosaic" },
  { id: "editorial", label: "Editorial" },
  { id: "canvas", label: "Canvas" },
];

// The skin switch, tucked into a single overflow control ("Mosaic ▾") so it
// costs one button's width instead of a full second row of pills. Opens a small
// floating panel of the three skins; closes on select, outside pointer, or Esc.
function MobileSkinMenu({
  skin,
  onSkinChange,
  compact = false,
}: {
  skin: HomeSkin;
  onSkinChange: (next: HomeSkin) => void;
  /** The Tiles bar's button: the bar's height, a glyph instead of the word. */
  compact?: boolean;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
  const [open, setOpen] = React.useState<boolean>(false);
  const rootRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect((): void | (() => void) => {
    if (!open) {
      return;
    }
    const onDocPointerDown = (event: PointerEvent): void => {
      if (rootRef.current != null && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDocPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return (): void => {
      document.removeEventListener("pointerdown", onDocPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const activeLabel: string =
    MOBILE_SKIN_OPTIONS.find((option): boolean => option.id === skin)?.label ?? skin;

  return (
    <div ref={rootRef} className={compact ? "relative flex shrink-0" : "relative shrink-0"}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`skin: ${activeLabel}`}
        onClick={(): void => setOpen((prev: boolean): boolean => !prev)}
        className={compact ? barButtonClass(tokens) : tokens.menuButton}
      >
        {compact ? (
          <span aria-hidden>{"\u25d0"}</span>
        ) : (
          <>
            <span>Skin</span>
            <span aria-hidden className="opacity-60">
              {"\u25be"}
            </span>
          </>
        )}
      </button>
      {open ? (
        <div role="menu" aria-label="Site skin" className={tokens.menuPanel}>
          {MOBILE_SKIN_OPTIONS.map((option): React.ReactElement => {
            const active: boolean = option.id === skin;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={(): void => {
                  onSkinChange(option.id);
                  setOpen(false);
                }}
                className={active ? tokens.menuItemActive : tokens.menuItem}
              >
                <span>{option.label}</span>
                {active ? <span aria-hidden>{"\u2713"}</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

// The Tiles bar's buttons: the skin's menu button at the bar's height, with
// 11px text and tighter padding.
function barButtonClass(tokens: MobileHomeSkinTokens): string {
  return `${tokens.menuButton} !h-full !px-2 !text-[11px]`;
}

interface MobileBarProps {
  skin: HomeSkin;
  onSkinChange: (next: HomeSkin) => void;
  onModeChange: (mode: MobileHomeMode) => void;
  /** What fills the bar: the workspace tabs. */
  children: React.ReactNode;
}

const OTHER_MODE: Record<MobileHomeMode, { mode: MobileHomeMode; label: string; title: string }> = {
  tiles: { mode: "read", label: "Read", title: "Read every pane as one page" },
  read: { mode: "tiles", label: "Tiles", title: "Show the panes as tiles" },
};

/**
 * The phone's one thin bar (30px), the same component and the same box in both
 * modes, so the content gets the height: the logo, the workspace tabs
 * (`children`), a button to the other mode and the skin menu as a glyph. Read
 * scrolls the page, so there it is pinned on the skin's backdrop; neither
 * changes its size.
 */
export function MobileBar({
  skin,
  onSkinChange,
  onModeChange,
  children,
  mode,
}: MobileBarProps & {
  /** The mode on show; the bar's button switches to the other. */
  mode: MobileHomeMode;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
  const otherMode = OTHER_MODE[mode];
  return (
    <div
      {...{ [MOBILE_BAR_ATTRIBUTE]: "" }}
      className={`z-30 flex h-[30px] shrink-0 items-stretch gap-0.5 ${
        mode === "read" ? `sticky top-0 ${tokens.barBackdrop}` : "relative"
      }`}
    >
      <span className="flex shrink-0 items-center px-0.5">
        {/* The mosaic mark in the skin's accent: one tall tile, two stacked at falling strength. */}
        <svg role="img" aria-label="hypr tiling" width={20} height={20} viewBox="0 0 20 20" className="block">
          <rect x={1} y={1} width={8} height={18} rx={2} fill={tokens.logoColor} />
          <rect x={11} y={1} width={8} height={8} rx={2} fill={tokens.logoColor} opacity={0.6} />
          <rect x={11} y={11} width={8} height={8} rx={2} fill={tokens.logoColor} opacity={0.35} />
        </svg>
      </span>
      {children}
      <button
        type="button"
        title={otherMode.title}
        onClick={(): void => onModeChange(otherMode.mode)}
        // One width for "Read" and "Tiles", so the tabs don't shift between modes.
        className={`${barButtonClass(tokens)} !w-[3.25rem] justify-center`}
      >
        {otherMode.label}
      </button>
      <MobileSkinMenu skin={skin} onSkinChange={onSkinChange} compact />
    </div>
  );
}

