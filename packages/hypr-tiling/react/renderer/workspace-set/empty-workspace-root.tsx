"use client";

import * as React from "react";
import { ServerStyles } from "../../mounted-styles";
import { themeJoin, themeRootAttributes, themeRootStyle, type TilingTheme, useTilingTheme } from "../../theme";
import type { TilingChromeFocusOutline } from "../../types";
import { chromeSheets, useChromeStyles } from "../chrome-styles";

/** The renderer's root around a workspace with no layout: the theme's surface, and what the host draws there. */
export function EmptyWorkspaceRoot({
  rootRef,
  rootStyle,
  className,
  workspaceId,
  focusOutline,
  injectStyles,
  children,
}: {
  /** Told the root element (the swipe's host). */
  readonly rootRef: ((element: HTMLDivElement | null) => void) | undefined;
  readonly rootStyle: React.CSSProperties | undefined;
  readonly className: string | undefined;
  readonly workspaceId: string;
  readonly focusOutline: TilingChromeFocusOutline;
  readonly injectStyles: boolean | undefined;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const theme: TilingTheme = useTilingTheme();
  const elementRef = React.useRef<HTMLDivElement | null>(null);
  const assignRoot = React.useCallback(
    (element: HTMLDivElement | null): void => {
      elementRef.current = element;
      rootRef?.(element);
    },
    [rootRef],
  );
  useChromeStyles(elementRef, focusOutline, injectStyles);
  return (
    <div
      ref={assignRoot}
      tabIndex={-1}
      {...themeRootAttributes(theme)}
      style={themeRootStyle(theme, rootStyle)}
      className={themeJoin(theme)("hpt-root", theme.root.container, className)}
      data-hpt-workspace-id={workspaceId}
      data-hpt-workspace-empty=""
    >
      <ServerStyles sheets={chromeSheets(focusOutline)} injectStyles={injectStyles} />
      {children}
    </div>
  );
}
