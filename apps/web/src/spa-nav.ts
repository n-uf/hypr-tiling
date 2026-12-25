import type * as React from "react";

export function handleSpaAnchorClick(
  event: React.MouseEvent<HTMLAnchorElement>,
  href: string,
  navigate?: (to: string) => void,
): void {
  if (navigate == null || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return;
  }
  event.preventDefault();
  navigate(href);
}
