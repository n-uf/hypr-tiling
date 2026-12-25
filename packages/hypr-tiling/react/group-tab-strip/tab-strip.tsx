"use client";

import * as React from "react";
import { cn } from "../cn";
import { railThemeStyle, stripThemeStyle, TAB_MIN_WIDTH_PX } from "./strip-style";
import type { TabStripItem, TabStripProps } from "./types";

/**
 * Shared `role="tablist"` strip: theme tokens as `--hpt-group-tab-*` custom
 * properties, arrow / Home / End activation. Used by the group strip and the
 * top-level pane strip.
 */
export function TabStrip(props: TabStripProps): React.ReactElement {
  const {
    items,
    theme,
    height,
    prefersReducedMotion,
    ariaLabel,
    className,
    placement,
    placementAttrName,
    isMergeTarget,
    setRef,
    onActivate,
    onTabDoubleClick,
    renderItemLabel,
    trailing,
    tabIndexAttrName,
    nested,
    onPointerDown,
    onTabPointerDown,
    touchAction,
    onClickCapture,
  } = props;
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const pendingFocusIndex = React.useRef<number | null>(null);
  const selectedId: string =
    items.find((item: TabStripItem): boolean => item.selected)?.id ?? "";
  const [hoveredTabId, setHoveredTabId] = React.useState<string | null>(null);

  React.useEffect((): void => {
    const index: number | null = pendingFocusIndex.current;
    if (index == null) {
      return;
    }
    pendingFocusIndex.current = null;
    tabRefs.current[index]?.focus();
  }, [selectedId]);

  const indicatorTransition: string = prefersReducedMotion
    ? "none"
    : "color 160ms ease, background-color 160ms ease";

  function moveTo(index: number): void {
    if (items.length === 0) {
      return;
    }
    const wrapped: number = (index + items.length) % items.length;
    pendingFocusIndex.current = wrapped;
    onActivate(wrapped);
  }

  function onTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      event.stopPropagation();
      moveTo(index + 1);
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      event.stopPropagation();
      moveTo(index - 1);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      event.stopPropagation();
      moveTo(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      event.stopPropagation();
      moveTo(items.length - 1);
    }
  }

  const placementAttrs: Record<string, string> = {
    [placementAttrName]: placement,
  };

  const activeBackground: string = nested
    ? theme.nestedTabActiveBackground
    : theme.tabActiveBackground;
  const activeColor: string = nested ? theme.nestedTabActiveColor : theme.tabActiveColor;

  return (
    <div
      ref={setRef ?? undefined}
      role="tablist"
      aria-label={ariaLabel}
      data-hpt-reduced-motion={prefersReducedMotion ? "true" : "false"}
      data-nested={nested ? "true" : undefined}
      className={cn(
        "hpt-tab-strip flex shrink-0 items-center overflow-hidden",
        className,
        isMergeTarget ? "ring-2 ring-violet-400/50" : "",
      )}
      style={
        touchAction == null ? stripThemeStyle(theme, height, nested) : { ...stripThemeStyle(theme, height, nested), touchAction }
      }
      onPointerDown={onPointerDown}
      onClickCapture={onClickCapture}
      {...placementAttrs}
    >
      {nested ? (
        <span
          aria-hidden="true"
          data-hpt-tab-strip-nest-tick=""
          className="hpt-tab-strip-nest-tick shrink-0"
          style={{
            color: theme.controlColor,
            lineHeight: 1,
            userSelect: "none",
          }}
        >
          └
        </span>
      ) : null}
      <div className="hpt-tab-strip-rail" style={railThemeStyle(theme)}>
        {items.map((item: TabStripItem, index: number): React.ReactElement => {
          const hovered: boolean = hoveredTabId === item.id;
          const tabColor: string = item.selected
            ? activeColor
            : hovered
              ? theme.tabHoverColor
              : theme.tabColor;
          const indexAttrs: Record<string, number> =
            tabIndexAttrName != null ? { [tabIndexAttrName]: index } : {};
          return (
            <button
              key={item.id}
              ref={(element: HTMLButtonElement | null): void => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              aria-selected={item.selected}
              tabIndex={item.selected ? 0 : -1}
              title={item.title}
              onClick={(): void => {
                onActivate(index);
              }}
              onPointerDown={
                onTabPointerDown != null
                  ? (event: React.PointerEvent<HTMLButtonElement>): void => {
                      // A tab tears its own pane off; the strip's whole-group
                      // grip never sees that press. A press that begins no drag
                      // (another button, a gated pane) travels on untouched.
                      if (onTabPointerDown(event, index)) {
                        event.stopPropagation();
                      }
                    }
                  : undefined
              }
              onDoubleClick={
                onTabDoubleClick != null
                  ? (): void => {
                      onTabDoubleClick(index);
                    }
                  : undefined
              }
              onKeyDown={(event: React.KeyboardEvent<HTMLButtonElement>): void => {
                onTabKeyDown(event, index);
              }}
              onMouseEnter={(): void => {
                setHoveredTabId(item.id);
              }}
              onMouseLeave={(): void => {
                setHoveredTabId((current: string | null): string | null =>
                  current === item.id ? null : current,
                );
              }}
              className="hpt-group-tab flex min-w-0 items-center overflow-hidden outline-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--hpt-group-tab-accent)]"
              style={{
                flex: "0 1 auto",
                flexGrow: 0,
                minWidth: TAB_MIN_WIDTH_PX,
                maxWidth: "100%",
                color: tabColor,
                background: item.selected ? activeBackground : theme.tabBackground,
                borderRadius: theme.radius,
                opacity: 1,
                transition: indicatorTransition,
                paddingTop: 3,
                paddingBottom: 3,
                paddingLeft: 10,
                paddingRight: 10,
              }}
              {...indexAttrs}
            >
              <span
                className="hpt-group-tab-label min-w-0 overflow-hidden text-left"
                style={{ textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              >
                {renderItemLabel(item, index)}
              </span>
            </button>
          );
        })}
      </div>
      {trailing != null ? (
        <div className="hpt-tab-strip-trailing ml-auto flex shrink-0 items-center">{trailing}</div>
      ) : null}
    </div>
  );
}
