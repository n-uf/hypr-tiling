import { useCallback, useEffect, useState, type ReactElement } from "react";

export type ColorScheme = "light" | "dark";

function readStored(storageKey: string): ColorScheme | null {
  try {
    const value = window.localStorage.getItem(storageKey);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function systemScheme(): ColorScheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * The page's light or dark scheme: the saved choice, else the system's.
 * It sets `data-theme` on <html>, which lib/tokens.css reads. The inline script
 * in index.html does the same before first paint, so there is no flash.
 */
export function useColorScheme(storageKey: string): readonly [ColorScheme, (next: ColorScheme) => void] {
  const [scheme, setScheme] = useState<ColorScheme>(() => readStored(storageKey) ?? systemScheme());

  useEffect(() => {
    document.documentElement.dataset.theme = scheme;
  }, [scheme]);

  const choose = useCallback(
    (next: ColorScheme): void => {
      setScheme(next);
      try {
        window.localStorage.setItem(storageKey, next);
      } catch {
        // Storage is blocked: the choice lasts until the page closes.
      }
    },
    [storageKey],
  );

  return [scheme, choose];
}

/** A two-state switch, a plain button with an accessible name. */
export function ColorSchemeSwitch({
  scheme,
  onChange,
}: {
  readonly scheme: ColorScheme;
  readonly onChange: (next: ColorScheme) => void;
}): ReactElement {
  const next: ColorScheme = scheme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => {
        onChange(next);
      }}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line bg-panel text-muted transition-colors hover:border-line-strong hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
    >
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
        {scheme === "dark" ? (
          <>
            <circle cx="10" cy="10" r="3.4" />
            <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
          </>
        ) : (
          <path d="M16.5 11.6A6.7 6.7 0 0 1 8.4 3.5a6.7 6.7 0 1 0 8.1 8.1Z" />
        )}
      </svg>
    </button>
  );
}
