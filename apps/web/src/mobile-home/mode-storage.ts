import * as React from "react";
import { useIsHydrating } from "../home-first-paint";
import { DEFAULT_MOBILE_HOME_MODE, type MobileHomeMode } from "./types";

// Namespaced so it never collides with another app's key sharing the origin
// (see the docs `save-restore` example's `STORAGE_KEY` convention).
const STORAGE_KEY: string = "hypr-tiling-web.home-mobile-mode";

// A mode stored before Tiles replaced Master, Swipe and Grid isn't valid any
// more, so it falls back to the default.
const VALID_MODES: ReadonlySet<string> = new Set<MobileHomeMode>(["tiles", "read"]);

function isMobileHomeMode(value: string): value is MobileHomeMode {
  return VALID_MODES.has(value);
}

/** Read the persisted mobile home mode, falling back to the default (`"tiles"`) when unset or invalid. */
export function readStoredMobileHomeMode(): MobileHomeMode {
  if (typeof window === "undefined") {
    return DEFAULT_MOBILE_HOME_MODE;
  }
  try {
    const raw: string | null = window.localStorage.getItem(STORAGE_KEY);
    if (raw != null && isMobileHomeMode(raw)) {
      return raw;
    }
  } catch {
    // Storage access can throw (private browsing, disabled storage); fall
    // back to the default rather than surfacing an error to the user.
  }
  return DEFAULT_MOBILE_HOME_MODE;
}

/** Persist the selected mobile home mode. A no-op when storage is unavailable. */
export function writeStoredMobileHomeMode(mode: MobileHomeMode): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore storage write failures — the mode still works for the session.
  }
}

/**
 * The mobile home mode and its setter (which persists the choice). The
 * prerendered mobile home is the default mode, so while hydrating it starts
 * there and applies the stored mode right after; a fresh client render reads
 * the stored mode straight away.
 */
export function useMobileHomeMode(): readonly [
  MobileHomeMode,
  (next: MobileHomeMode) => void,
] {
  const hydrating: boolean = useIsHydrating();
  const [mode, setMode] = React.useState<MobileHomeMode>(
    (): MobileHomeMode =>
      hydrating ? DEFAULT_MOBILE_HOME_MODE : readStoredMobileHomeMode(),
  );
  React.useEffect((): void => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the stored choice is read after hydration so the server HTML and the first client render agree
    setMode(readStoredMobileHomeMode());
  }, []);
  const changeMode = React.useCallback((next: MobileHomeMode): void => {
    setMode(next);
    writeStoredMobileHomeMode(next);
  }, []);
  return [mode, changeMode];
}
