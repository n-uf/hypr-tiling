import * as React from "react";
import type { DragMachineState } from "../../../../engine/drag-machine";
import { isSecondFinger } from "../../../second-finger";
import { isMultiSelectModifierActive } from "../../../../engine/multi-selection";
import { collectGroups } from "../../../../engine/state";
import type {
  TilingGroupMemberView,
  TilingGroupNode,
  TilingLeafNode,
  TilingRenderTileGroupContext,
} from "../../../types";
import { resolveDragPointerType, type TilingClientRectLike } from "../../drag-pointer";
import { resolveTile } from "../../tile-lookup";
import type { RendererCommands } from "../commands/use-renderer-commands";
import type { SpringLoadRearm } from "./use-spring-load-rearm";

/** The group context of each shown tab, and a press on a group's strip. */
export interface GroupPress {
  readonly groupContextByActiveLeafId: ReadonlyMap<
      string,
      TilingRenderTileGroupContext
    >;
  readonly beginGroupStripPress: (event: React.PointerEvent<HTMLElement>, group: TilingGroupNode, tabMemberId: string | null) => boolean;
}

export function useGroupPress(stage: RendererCommands & {
  readonly rearm: SpringLoadRearm;
}): GroupPress {
  const {
    props: { layout, tiles, onLiveHitLogChange },
    gates: { interactionCapabilities },
    size: { isLayoutFolded },
    switches: { isLeafRearrangeEligible, isMultiSelectGroupingEnabled },
    machine: { dispatchDrag, dragStateRef },
    gesture: { lastDragClientPointRef, pressHandleRef },
    slices: { drawnClientRectOf },
    focus: { setFocusedLeaf, clearMultiSelection },
    dispatch: { dispatchCommandRef },
    rearm: { groupFrameClientRect },
  } = stage;
  // Group context for renderTile args: one context
  // per group, keyed by the group's ACTIVE member leaf id — the only member
  // the leaf arm ever renders (the stacking contract), so a loose leaf misses
  // the map and gets `group: null`. Memoized on layout/tiles (NOT per frame,
  // nor per focus change) so the hot render path reuses stable member views and
  // callback closures; the callbacks route through the dispatch of the last
  // commit (`dispatchCommandRef`), the router the built-in strip and the
  // keyboard layer use, so a tile that holds one across renders acts on the
  // state of now, keeping capability
  // gating and observability uniform.
  const groupContextByActiveLeafId: ReadonlyMap<
    string,
    TilingRenderTileGroupContext
  > = React.useMemo((): ReadonlyMap<string, TilingRenderTileGroupContext> => {
    const contexts = new Map<string, TilingRenderTileGroupContext>();
    for (const groupNode of collectGroups(layout)) {
      const members: ReadonlyArray<TilingGroupMemberView> =
        groupNode.members.map(
          (
            member: TilingLeafNode,
            memberIndex: number,
          ): TilingGroupMemberView => ({
            leafId: member.id,
            tileId: member.tileId,
            tile: resolveTile(tiles, member.tileId) ?? null,
            memberNumber: memberIndex + 1,
            isActive: member.id === groupNode.activeMemberId,
          }),
        );
      // Every member reads the same context: the active one drawn, and the
      // inactive ones a stable renderer keeps mounted behind it.
      const context: TilingRenderTileGroupContext = {
        groupId: groupNode.id,
        members,
        activateMember: (memberNumber: number): void => {
          dispatchCommandRef.current({
            kind: "group-tab-jump",
            groupId: groupNode.id,
            memberNumber,
          });
        },
        removeMember: (leafId: string): void => {
          dispatchCommandRef.current({
            kind: "remove-from-group",
            groupId: groupNode.id,
            memberId: leafId,
          });
        },
        ungroup: (): void => {
          dispatchCommandRef.current({ kind: "ungroup", groupId: groupNode.id });
        },
      };
      for (const member of groupNode.members) {
        // eslint-disable-next-line react-hooks/refs -- stores the context's closures, which dispatch on a click, not in render
        contexts.set(member.id, context);
      }
    }
    return contexts;
  }, [layout, tiles, dispatchCommandRef]);

  /**
   * A press on a group's tab strip. On a tab: tear that pane off (a one-pane
   * drag held where the group's pane is; its home is the whole group, and a
   * click below the threshold still just switches tabs). On the empty part of
   * the strip: drag the whole group. Its eject / ungroup controls are left to
   * their own clicks. Returns whether the press began a drag (only then does
   * the strip keep it from reaching ancestors).
   */
  const beginGroupStripPress = React.useCallback(
    (
      event: React.PointerEvent<HTMLElement>,
      group: TilingGroupNode,
      tabMemberId: string | null,
    ): boolean => {
      // Alt/Opt+press on a strip is the group's multi-selection toggle (its
      // click), never a pickup; the native focus is kept off so no plain focus
      // clears the set.
      if (isMultiSelectGroupingEnabled && isMultiSelectModifierActive(event)) {
        event.preventDefault();
        return false;
      }
      const target: EventTarget | null = event.target;
      if (
        tabMemberId == null &&
        target instanceof Element &&
        target.closest("button") != null
      ) {
        return false;
      }
      const sourceLeafId: string = tabMemberId ?? group.activeMemberId;
      if (!isLeafRearrangeEligible(sourceLeafId)) {
        return false;
      }
      if (event.pointerType === "mouse" && event.button !== 0) {
        return false;
      }
      // A second finger picks nothing up, as on a title bar.
      if (event.pointerType === "touch" && (!interactionCapabilities.touchDrag.enable || isSecondFinger(event))) {
        return false;
      }
      const phase: DragMachineState["phase"] = dragStateRef.current.phase;
      if (phase === "armed" || phase === "dragging") {
        return false;
      }
      const section: Element | null = event.currentTarget.closest("[data-group-id]");
      const contentBox: Element | null =
        section?.querySelector("[data-hpt-group-content-box]") ?? null;
      const activeTileId: string | undefined = group.members.find(
        (member: TilingLeafNode): boolean => member.id === group.activeMemberId,
      )?.tileId;
      const paneRect: TilingClientRectLike | null =
        (activeTileId != null ? drawnClientRectOf(activeTileId) : null) ??
        contentBox?.getBoundingClientRect() ??
        null;
      if (paneRect == null) {
        return false;
      }
      const frameRect: TilingClientRectLike = groupFrameClientRect(paneRect);
      if (tabMemberId == null) {
        // The strip's own surface: no text selection, the group's pane focused.
        event.preventDefault();
        clearMultiSelection();
        setFocusedLeaf(group.activeMemberId);
      }
      onLiveHitLogChange?.(null);
      const anchor: TilingClientRectLike = tabMemberId == null ? frameRect : paneRect;
      lastDragClientPointRef.current = { x: event.clientX, y: event.clientY };
      pressHandleRef.current = {
        element: event.currentTarget,
        rect: event.currentTarget.getBoundingClientRect(),
      };
      dispatchDrag({
        type: "POINTER_DOWN",
        pointerId: event.nativeEvent.pointerId,
        pointerType: resolveDragPointerType(event.pointerType),
        // As on a title bar; and where a swipe along the strip switches tabs.
        holdOnly: event.pointerType === "touch" && (isLayoutFolded || interactionCapabilities.grouping.swipeTabs),
        sourceLeafId,
        subject: tabMemberId == null ? "group" : "pane",
        anchorFootprint: {
          left: anchor.left,
          top: anchor.top,
          width: anchor.width,
          height: anchor.height,
        },
        pointerAnchorOffset: {
          x: event.clientX - anchor.left,
          y: event.clientY - anchor.top,
        },
        originClient: { x: event.clientX, y: event.clientY },
      });
      return true;
    },
    [
      clearMultiSelection,
      dispatchDrag,
      drawnClientRectOf,
      groupFrameClientRect,
      interactionCapabilities.grouping.swipeTabs,
      interactionCapabilities.touchDrag.enable,
      isLayoutFolded,
      isLeafRearrangeEligible,
      isMultiSelectGroupingEnabled,
      onLiveHitLogChange,
      setFocusedLeaf,
      dragStateRef,
      lastDragClientPointRef,
      pressHandleRef,
    ],
  );
  return { groupContextByActiveLeafId, beginGroupStripPress };
}
