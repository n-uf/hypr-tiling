"use client";

import * as React from "react";
import { TILING_SWIPE_DEFAULTS } from "../../engine/swipe-config";
import { useTabStripSwipe } from "../use-tab-strip-swipe";
import { tabStripRenderedHeight } from "./strip-style";
import { TabStrip } from "./tab-strip";
import type { GroupTabStripMember, GroupTabStripProps, TabStripItem } from "./types";

/**
 * Built-in group tab strip. Tabs truncate, arrow keys move activation, and
 * the right end ejects the active member or ungroups. Theme tokens are CSS
 * custom properties on the strip element (same resolve-then-apply path as
 * `dragChrome`).
 */
export function GroupTabStrip(props: GroupTabStripProps): React.ReactElement {
  const {
    groupId,
    members,
    options,
    renderTabLabel = options.renderTabLabel,
    isGroupingEnabled,
    isMergeTarget,
    prefersReducedMotion,
    nested,
    setRef,
    onActivate,
    onEject,
    onUngroup,
    onStripPointerDown,
    onTabPointerDown,
    stripTouchDrag,
    swipe,
    onMultiSelectToggle,
  } = props;
  const theme = options.theme;
  const [hoveredControl, setHoveredControl] = React.useState<"eject" | "ungroup" | null>(null);
  const showEject: boolean = isGroupingEnabled && options.showEject;
  const showUngroup: boolean = isGroupingEnabled && options.showUngroup;
  const activeMember: GroupTabStripMember | undefined = members.find(
    (member: GroupTabStripMember): boolean => member.active,
  );
  const [stripElement, setStripElement] = React.useState<HTMLDivElement | null>(null);
  useTabStripSwipe({
    element: stripElement,
    enabled: swipe != null,
    blocked: swipe?.blocked === true,
    activeIndex: members.findIndex((member: GroupTabStripMember): boolean => member.active),
    count: members.length,
    config: swipe?.config ?? TILING_SWIPE_DEFAULTS,
    onSwitch: (index: number): void => onActivate(index + 1),
  });
  const items: ReadonlyArray<TabStripItem> = members.map(
    (member: GroupTabStripMember): TabStripItem => ({
      id: member.id,
      title: member.title,
      selected: member.active,
    }),
  );

  const trailing: React.ReactNode = (
    <>
      {showEject && activeMember != null ? (
        <button
          type="button"
          data-hpt-group-eject=""
          aria-label={`Eject ${activeMember.title}`}
          title={`Eject ${activeMember.title}`}
          onMouseEnter={(): void => {
            setHoveredControl("eject");
          }}
          onMouseLeave={(): void => {
            setHoveredControl((current: "eject" | "ungroup" | null): "eject" | "ungroup" | null =>
              current === "eject" ? null : current,
            );
          }}
          onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
            event.stopPropagation();
            onEject(activeMember.id);
          }}
          className="hpt-group-tab-eject shrink-0 px-1.5 outline-none"
          style={{
            color: hoveredControl === "eject" ? theme.controlHoverColor : theme.controlColor,
          }}
        >
          ×
        </button>
      ) : null}
      {showUngroup ? (
        <button
          type="button"
          data-hpt-group-ungroup=""
          aria-label="Ungroup"
          title="Ungroup"
          onMouseEnter={(): void => {
            setHoveredControl("ungroup");
          }}
          onMouseLeave={(): void => {
            setHoveredControl((current: "eject" | "ungroup" | null): "eject" | "ungroup" | null =>
              current === "ungroup" ? null : current,
            );
          }}
          onClick={(event: React.MouseEvent<HTMLButtonElement>): void => {
            event.stopPropagation();
            onUngroup();
          }}
          className="hpt-group-tab-ungroup shrink-0 px-1.5 outline-none"
          style={{
            color: hoveredControl === "ungroup" ? theme.controlHoverColor : theme.controlColor,
          }}
        >
          <UngroupGlyph />
        </button>
      ) : null}
    </>
  );

  return (
    <TabStrip
      items={items}
      theme={theme}
      height={tabStripRenderedHeight(options.height, nested)}
      prefersReducedMotion={prefersReducedMotion}
      ariaLabel={`group ${groupId} members`}
      className="hpt-group-tab-strip"
      placement={options.placement}
      placementAttrName="data-hpt-group-tab-placement"
      isMergeTarget={isMergeTarget}
      setRef={(element: HTMLDivElement | null): void => {
        // A new function each render, so React calls it with null in between: the element is the strip's for life.
        if (element != null) setStripElement(element);
        setRef(element);
      }}
      onActivate={(index: number): void => {
        onActivate(index + 1);
      }}
      onTabDoubleClick={null}
      renderItemLabel={(item: TabStripItem, index: number): React.ReactNode => {
        const member: GroupTabStripMember | undefined = members[index];
        if (member == null) {
          return item.title;
        }
        return renderTabLabel != null ? renderTabLabel(member) : member.title;
      }}
      trailing={trailing}
      tabIndexAttrName="data-member-index"
      nested={nested}
      onPointerDown={onStripPointerDown}
      // A drag takes every pan, a swipe the sideways one; two fingers zoom the page.
      touchAction={stripTouchDrag === true ? "pinch-zoom" : swipe != null ? "pan-y pinch-zoom" : undefined}
      onClickCapture={
        onMultiSelectToggle != null
          ? (event: React.MouseEvent<HTMLElement>): void => {
              // Alt/Opt+click selects the whole group; the tab or control under it does nothing.
              if (event.altKey) {
                event.stopPropagation();
                event.preventDefault();
                onMultiSelectToggle();
              }
            }
          : undefined
      }
      onTabPointerDown={
        onTabPointerDown != null
          ? (event: React.PointerEvent<HTMLElement>, index: number): boolean => {
              const member: GroupTabStripMember | undefined = members[index];
              return member != null && onTabPointerDown(event, member.id);
            }
          : undefined
      }
    />
  );
}

function UngroupGlyph(): React.ReactElement {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <rect x="1" y="1" width="4" height="4" fill="none" stroke="currentColor" strokeWidth="1" />
      <rect x="7" y="7" width="4" height="4" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
