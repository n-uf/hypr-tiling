import * as React from "react";
import type { HomeSkin } from "../page";
import { MobileModeSwitcher } from "./mode-switcher";
import { MOBILE_HOME_SKIN_TOKENS, type MobileHomeSkinTokens } from "./skin-tokens";
import type { MobileHomeMode } from "./types";

// The phone home's top chrome, replacing the desktop's stacked wordmark /
// tab-rail / skin card. Read: one status-bar row (~44px) — wordmark · mode
// segments · skin menu. Tiles: one thin bar (`MobileTilesBar`, 30px) of the
// workspace tabs, a Read button and the skin glyph. The skin pills fold into
// the overflow menu in both.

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

/**
 * The phone home's chrome in Tiles: ONE thin bar (30px), so the panes get the
 * height. The workspace tabs (`children`) fill it, then a Read button (the
 * other mode) and the skin menu as a glyph. The wordmark stays in Read's strip;
 * in Tiles the first pane carries the name.
 */
export function MobileTilesBar({
  skin,
  onSkinChange,
  onModeChange,
  children,
}: {
  skin: HomeSkin;
  onSkinChange: (next: HomeSkin) => void;
  onModeChange: (mode: MobileHomeMode) => void;
  children: React.ReactNode;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
  return (
    <div className="relative z-30 flex h-[30px] shrink-0 items-stretch gap-1">
      {children}
      <button
        type="button"
        aria-pressed={false}
        title="Read every pane as one page"
        onClick={(): void => onModeChange("read")}
        className={barButtonClass(tokens)}
      >
        Read
      </button>
      <MobileSkinMenu skin={skin} onSkinChange={onSkinChange} compact />
    </div>
  );
}

export function MobileTopStrip({
  skin,
  onSkinChange,
  mode,
  onModeChange,
  sticky = false,
}: {
  skin: HomeSkin;
  onSkinChange: (next: HomeSkin) => void;
  mode: MobileHomeMode;
  onModeChange: (mode: MobileHomeMode) => void;
  /** Pin the strip to the top while the page scrolls (Read mode). */
  sticky?: boolean;
}): React.ReactElement {
  const tokens: MobileHomeSkinTokens = MOBILE_HOME_SKIN_TOKENS[skin];
  return (
    <div className={sticky ? `sticky top-1.5 ${tokens.topStrip}` : tokens.topStrip}>
      <div aria-label="hypr tiling" className={tokens.wordmark}>
        hypr
      </div>
      <MobileModeSwitcher mode={mode} onModeChange={onModeChange} skin={skin} />
      <MobileSkinMenu skin={skin} onSkinChange={onSkinChange} />
    </div>
  );
}
