import * as React from "react";
import type { TilingSwipeCuesBetween, TilingSwipeCuesEnds } from "@n-uf/hypr-tiling";
import { useIsHydrating } from "../home-first-paint";

// The phone home's swipe cues: what a workspace swipe draws between two
// workspaces and at the first and last one (the library's
// `interaction.workspaces.switch.cues`), and the site's own position dots in the
// bar. Stored like the mode, under a namespaced key.

/** The site's swipe cue settings. */
export interface SwipeCueSettings {
  readonly between: TilingSwipeCuesBetween;
  readonly ends: TilingSwipeCuesEnds;
  /** The position dots in the bar (the site's; off by default). */
  readonly dots: boolean;
}

export const DEFAULT_SWIPE_CUE_SETTINGS: SwipeCueSettings = { between: "label", ends: "wall", dots: false };

/**
 * The options as the settings row lists them, with their short names. "Flush" and "Stretch" come closest to the look
 * before cues (the card and the band at the ends stay).
 */
export const BETWEEN_OPTIONS: ReadonlyArray<{ readonly id: TilingSwipeCuesBetween; readonly label: string }> = [
  { id: "none", label: "Flush" },
  { id: "gap", label: "Gap" },
  { id: "label", label: "Label" },
  { id: "cards", label: "Cards" },
];

export const ENDS_OPTIONS: ReadonlyArray<{ readonly id: TilingSwipeCuesEnds; readonly label: string }> = [
  { id: "band", label: "Stretch" },
  { id: "hatch", label: "Hatch" },
  { id: "wall", label: "Wall" },
];

/** The words a wall shows at each end, the site's. */
export const SWIPE_END_LABELS: { readonly first: string; readonly last: string } = { first: "Start", last: "End" };

const STORAGE_KEY: string = "hypr-tiling-web.home-swipe-cues";

/** Read stored settings, keeping only known values (anything else falls back to its default). */
export function readStoredSwipeCueSettings(): SwipeCueSettings {
  if (typeof window === "undefined") {
    return DEFAULT_SWIPE_CUE_SETTINGS;
  }
  try {
    const raw: string | null = window.localStorage.getItem(STORAGE_KEY);
    if (raw == null) {
      return DEFAULT_SWIPE_CUE_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Partial<Record<keyof SwipeCueSettings, unknown>>;
    const between = BETWEEN_OPTIONS.find((option) => option.id === parsed.between)?.id ?? DEFAULT_SWIPE_CUE_SETTINGS.between;
    const ends = ENDS_OPTIONS.find((option) => option.id === parsed.ends)?.id ?? DEFAULT_SWIPE_CUE_SETTINGS.ends;
    const dots: boolean = typeof parsed.dots === "boolean" ? parsed.dots : DEFAULT_SWIPE_CUE_SETTINGS.dots;
    return { between, ends, dots };
  } catch {
    return DEFAULT_SWIPE_CUE_SETTINGS;
  }
}

export function writeStoredSwipeCueSettings(settings: SwipeCueSettings): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // The settings still work for the session.
  }
}

/** The settings and their setter (which stores them). Like the mode: the default while hydrating, then the stored. */
export function useSwipeCueSettings(): readonly [SwipeCueSettings, (next: SwipeCueSettings) => void] {
  const hydrating: boolean = useIsHydrating();
  const [settings, setSettings] = React.useState<SwipeCueSettings>(
    (): SwipeCueSettings => (hydrating ? DEFAULT_SWIPE_CUE_SETTINGS : readStoredSwipeCueSettings()),
  );
  React.useEffect((): void => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the stored settings are read after hydration so the server HTML and the first client render agree
    setSettings(readStoredSwipeCueSettings());
  }, []);
  const update = React.useCallback((next: SwipeCueSettings): void => {
    setSettings(next);
    writeStoredSwipeCueSettings(next);
  }, []);
  return [settings, update] as const;
}
