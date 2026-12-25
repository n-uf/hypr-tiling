"use client";

import * as React from "react";
import { findGroupContainingLeaf } from "../../../../engine/state";
import type { ResolvedTilingGroupTabStripOptions, TilingGroupNode, TilingLeafNode, TilingTile } from "../../../types";
import { cn } from "../../../cn";
import { GroupTabStrip, type GroupTabStripMember, tabStripRenderedHeight } from "../../../group-tab-strip";
import { themeJoin } from "../../../theme";
import { LEAF_MOTION_OVERFLOW_CLASS } from "../../chrome-interaction-css";
import { HeldSlotReservation } from "../../held-slot-reservation";
import { LIFTED_MEMBERS_PLACE, membersInFirstDrawnOrder } from "../../layout-places";
import { isUndrawnPlace, UNDRAWN_PLACE_ATTRIBUTE } from "../../pane-visibility";
import { resolveTile } from "../../tile-lookup";
import type { BranchInputs, BranchPlace } from "./branch-types";

/** Draws a group: its tab strip and its members in the one content box, the active one shown. */
export function drawGroup(
  {
    layout, tiles, renderGroupTabLabel, observabilityColors, observabilityColorEnables, theme, paneIdentityMode,
    keptOrderKeys, interactionCapabilities, isLeafRearrangeEligible, keepGroupTabStrip, isGroupingEnabled,
    showGroupTabStrip, isMultiSelectGroupingEnabled, dragState, dragSubject, dropState, activeMaximizedLeafId,
    dragShownTabLeafId, showPaneTabStrip, maximizePathIds, keptOrderPlaces, heldSlotLeafId,
    isLeafMotionOverflowWindow, prefersReducedMotion, setSplitContainerRef, setGroupTabStripRef, toggleMultiSelect,
    dispatchCommandRef, beginGroupStripPress, renderBranch,
  }: BranchInputs,
  { paneEntries, containerWidthPx, containerHeightPx, restWidthPx, restHeightPx, isLiftedPane, lookup, hidden }: BranchPlace,
  node: TilingGroupNode,
): React.ReactElement {
  // A group that holds the maximized pane shows it, whichever tab is
  // active in the layout (the layout is not written).
  const maximizedMemberId: string | null =
    !isLiftedPane && maximizePathIds.has(node.id) ? activeMaximizedLeafId : null;
  // While a drag owns the frame, the tab the lift took the maximize from
  // stays shown.
  const shownMemberId: string | null =
    maximizedMemberId ??
    (dragShownTabLeafId != null &&
    node.members.some((member: TilingLeafNode): boolean => member.id === dragShownTabLeafId)
      ? dragShownTabLeafId
      : null);
  const groupNode: TilingGroupNode =
    shownMemberId != null ? { ...node, activeMemberId: shownMemberId } : node;
  const activeMember: TilingLeafNode =
    groupNode.members.find(
      (member: TilingLeafNode): boolean =>
        member.id === groupNode.activeMemberId,
    ) ?? groupNode.members[0];
  const isGroupMergeTarget: boolean =
    dropState?.action === "group-merge" &&
    findGroupContainingLeaf(layout, dropState.leafId)?.id ===
      groupNode.id;
  const groupTabStrip: ResolvedTilingGroupTabStripOptions =
    interactionCapabilities.grouping.groupTabStrip;
  // The maximized pane keeps its group's strip only where
  // `maximize.keepGroupTabStrip` says so.
  const showStrip: boolean =
    showGroupTabStrip &&
    groupNode.members.length >= 2 &&
    (maximizedMemberId == null || keepGroupTabStrip);
  // Nested tier: this group is painted at viewport size under the pane
  // strip (maximized member of a group). Standalone group strips stay
  // full-height and unindented.
  const isNestedGroupStrip: boolean =
    showPaneTabStrip &&
    keepGroupTabStrip &&
    activeMaximizedLeafId != null &&
    groupNode.members.some(
      (member: TilingLeafNode): boolean => member.id === activeMaximizedLeafId,
    );
  const stripHeightPx: number = showStrip
    ? tabStripRenderedHeight(groupTabStrip.height, isNestedGroupStrip)
    : 0;
  const memberHeightPx: number = Math.max(
    0,
    containerHeightPx - stripHeightPx,
  );
  // The strip a tab sits under at rest: what a tab the maximized one
  // covers keeps, whatever strip the maximized state draws.
  const restStripHeightPx: number =
    showGroupTabStrip && groupNode.members.length >= 2
      ? tabStripRenderedHeight(groupTabStrip.height, false)
      : 0;
  const groupStripPlacement: "top" | "bottom" = groupTabStrip.placement;
  const stripMembers: ReadonlyArray<GroupTabStripMember> =
    groupNode.members.map(
      (member: TilingLeafNode, memberIndex: number): GroupTabStripMember => {
        const memberTile: TilingTile | undefined = resolveTile(
          tiles,
          member.tileId,
        );
        return {
          index: memberIndex,
          id: member.id,
          tileId: member.tileId,
          title: memberTile?.title ?? member.tileId,
          active: member.id === groupNode.activeMemberId,
        };
      },
    );
  // A whole group held elsewhere keeps its slot here as one empty place
  // (strip included), so the group shows only once, where it is held.
  if (
    !isLiftedPane &&
    dragSubject === "group" &&
    heldSlotLeafId != null &&
    groupNode.members.some(
      (member: TilingLeafNode): boolean => member.id === heldSlotLeafId,
    )
  ) {
    return (
      <div
        className="h-full max-h-full min-h-0 w-full min-w-0"
        data-drag-held-slot-leaf={heldSlotLeafId}
        data-drag-held-slot-group={groupNode.id}
      >
        <HeldSlotReservation
          observabilityColors={observabilityColors}
          observabilityColorEnables={observabilityColorEnables}
        />
      </div>
    );
  }
  // Presses on the strip only mean a drag when some member can be
  // rearranged; otherwise the strip is plain (a touch on it still scrolls).
  const isStripDraggable: boolean =
    !isLiftedPane &&
    groupNode.members.some((member: TilingLeafNode): boolean =>
      isLeafRearrangeEligible(member.id),
    );
  const groupStrip: React.ReactElement | null = showStrip ? (
    <GroupTabStrip
      groupId={groupNode.id}
      members={stripMembers}
      options={groupTabStrip}
      renderTabLabel={renderGroupTabLabel}
      isGroupingEnabled={isGroupingEnabled}
      isMergeTarget={isGroupMergeTarget}
      prefersReducedMotion={prefersReducedMotion}
      nested={isNestedGroupStrip}
      setRef={(element: HTMLDivElement | null): void => {
        // A group drawn where the frame doesn't show it (under a
        // maximized pane, an inactive tab) doesn't register.
        if (!isUndrawnPlace(hidden)) setGroupTabStripRef(groupNode.id, element);
      }}
      onActivate={(memberNumber: number): void => {
        dispatchCommandRef.current({
          kind: "group-tab-jump",
          groupId: groupNode.id,
          memberNumber,
        });
      }}
      onEject={(memberId: string): void => {
        dispatchCommandRef.current({
          kind: "remove-from-group",
          groupId: groupNode.id,
          memberId,
        });
      }}
      onUngroup={(): void => {
        dispatchCommandRef.current({
          kind: "ungroup",
          groupId: groupNode.id,
        });
      }}
      stripTouchDrag={isStripDraggable && interactionCapabilities.touchDrag.enable}
      swipe={
        interactionCapabilities.grouping.swipeTabs && !isLiftedPane && !isUndrawnPlace(hidden)
          ? { config: interactionCapabilities.swipe, blocked: dragState.phase === "dragging" || dragState.phase === "settling" }
          : undefined
      }
      onMultiSelectToggle={
        isMultiSelectGroupingEnabled
          ? (): void => {
              toggleMultiSelect(groupNode.activeMemberId);
            }
          : undefined
      }
      onStripPointerDown={
        isStripDraggable
          ? (event: React.PointerEvent<HTMLElement>): void => {
              beginGroupStripPress(event, groupNode, null);
            }
          : undefined
      }
      // Dragging one tab out of its group breaks the group: only with
      // grouping on. The whole group still drags by its strip.
      onTabPointerDown={
        isStripDraggable && isGroupingEnabled
          ? (event: React.PointerEvent<HTMLElement>, memberId: string): boolean =>
              beginGroupStripPress(event, groupNode, memberId)
          : undefined
      }
    />
  ) : null;
  return (
    <section
      ref={
        isUndrawnPlace(hidden)
          ? undefined
          : (element: HTMLDivElement | null): void => setSplitContainerRef(groupNode.id, element)
      }
      data-group-id={groupNode.id}
      {...(isLeafMotionOverflowWindow ? { "data-hpt-overflow": "visible" } : {})}
      className={themeJoin(theme)(
        "hpt-group relative flex h-full max-h-full min-h-0 w-full min-w-0 flex-col",
        isLeafMotionOverflowWindow
          ? "overflow-visible"
          : LEAF_MOTION_OVERFLOW_CLASS,
        // The theme's group frame: border, radius, background, shadow. Omitted: nothing added.
        theme.group?.frame,
      )}
    >
      {groupStripPlacement === "top" ? groupStrip : null}
      <div
        // A lifted group's pane is translated where the pointer holds
        // it: its content box must not clip it (as a live drag opens
        // every structural box).
        {...(isLiftedPane || isLeafMotionOverflowWindow
          ? { "data-hpt-overflow": "visible" }
          : {})}
        className={cn(
          "hpt-group-active hpt-motion-overflow relative min-h-0 w-full flex-1",
          isLiftedPane || isLeafMotionOverflowWindow ? "overflow-visible" : "overflow-hidden",
        )}
        data-hpt-group-content-box=""
        style={{
          height:
            stripHeightPx > 0
              ? `calc(100% - ${stripHeightPx}px)`
              : "100%",
        }}
      >
        {paneIdentityMode === "stable"
          ? // Stable mode: every member keeps its own place, the inactive
            // ones hidden by display, so a tab switch moves no pane. The
            // places keep the order they were first drawn in at the
            // group's place in the tree, never the tab order: neither a
            // reorder of the tabs nor a new group id moves a place.
            membersInFirstDrawnOrder(
              groupNode,
              isLiftedPane
                ? LIFTED_MEMBERS_PLACE
                : (keptOrderPlaces.get(groupNode.id) ?? `id:${groupNode.id}/members`),
              keptOrderKeys,
            ).map((member: TilingLeafNode): React.ReactElement => {
              const isActiveMember: boolean = member.id === activeMember.id;
              return (
                <div
                  key={member.id}
                  data-hpt-group-member={member.id}
                  style={{ display: isActiveMember ? "contents" : "none" }}
                  {...(isActiveMember ? {} : { [UNDRAWN_PLACE_ATTRIBUTE]: "" })}
                >
                  {renderBranch(
                    paneEntries,
                    member,
                    // A tab the maximized one covers keeps its size at rest.
                    isActiveMember ? containerWidthPx : restWidthPx,
                    isActiveMember ? memberHeightPx : Math.max(0, restHeightPx - restStripHeightPx),
                    isLiftedPane,
                    lookup,
                    isActiveMember ? hidden : "undrawn",
                  )}
                </div>
              );
            })
          : renderBranch(
              paneEntries,
              activeMember,
              containerWidthPx,
              memberHeightPx,
              isLiftedPane,
              lookup,
              hidden,
            )}
      </div>
      {groupStripPlacement === "bottom" ? groupStrip : null}
    </section>
  );
}
