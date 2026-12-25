"use client";

import * as React from "react";
import type { TilingRenderTileProps } from "../types";
import { DefaultTilingTile } from "./default-tile";
import type { StablePaneEntry } from "./pane-identity";
import { StablePaneHost, type StablePaneSlotRegistry } from "./stable-pane-host";

const objectIds: WeakMap<object, number> = new WeakMap<object, number>();
let nextObjectId: number = 1;
/** A number per object identity, for a signature. */
function objectId(value: object | null | undefined): number {
  if (value == null) return 0;
  let id: number | undefined = objectIds.get(value);
  if (id == null) {
    id = nextObjectId;
    nextObjectId += 1;
    objectIds.set(value, id);
  }
  return id;
}

/**
 * What an undrawn pane shows: while it is unchanged, the pane is not rendered
 * again. Every plain field of its props (state flags, where it sits, its
 * collapse, `isHidden`), the tile payload by identity (so an update reaches
 * the pane), its group by members and active tab, any other object by value.
 * Left out on purpose: the pane's width (a resize elsewhere would re-render
 * every hidden pane; it is current again when shown), the group context's
 * identity (rebuilt on every layout edit) and the callbacks (an undrawn pane
 * can't be clicked; it keeps the ones from its last render, and a new
 * `renderTile` reaches it when it is shown).
 */
function hiddenPaneSignature(args: TilingRenderTileProps): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(args) as Array<[string, unknown]>) {
    if (key === "paneWidthPx" || typeof value === "function" || key === "groupDropTargetRef") {
      continue;
    }
    if (key === "tile") {
      parts.push(`tile=${objectId(args.tile)}`);
    } else if (key === "group") {
      parts.push(
        `group=${
          args.group == null
            ? ""
            : `${args.group.groupId}[${args.group.members
                .map((member): string => `${member.leafId}${member.isActive ? "*" : ""}#${objectId(member.tile)}`)
                .join(",")}]`
        }`,
      );
    } else if (typeof value === "object" && value !== null) {
      let text: string;
      try {
        text = JSON.stringify(value);
      } catch {
        // Not plain data: by identity.
        text = `#${objectId(value)}`;
      }
      parts.push(`${key}=${text}`);
    } else {
      parts.push(`${key}=${String(value)}`);
    }
  }
  return parts.join("|");
}

/**
 * The hidden, tile-keyed pane pool (stable mode). Children are ordered by
 * FIRST APPEARANCE and only ever appended / removed — never reordered — so
 * React's reconciler never issues an `insertBefore` against a sibling node that
 * has been relocated out of the pool.
 */
export function StablePanePool({
  entries,
  order,
  poolRef,
  slotRegistry,
  relocatedRef,
  renderTile,
  onPlaced,
  registerWrapper,
}: {
  entries: ReadonlyMap<string, StablePaneEntry>;
  order: ReadonlyArray<string>;
  poolRef: React.RefObject<HTMLDivElement | null>;
  slotRegistry: React.RefObject<StablePaneSlotRegistry>;
  relocatedRef: React.RefObject<Set<Element>>;
  renderTile: ((args: TilingRenderTileProps) => React.ReactNode) | undefined;
  onPlaced: (tileId: string, leafId: string, wrapper: HTMLElement) => void;
  registerWrapper: (tileId: string, wrapper: HTMLElement | null) => void;
}): React.ReactElement {
  return (
    <div
      ref={poolRef}
      style={{ display: "none" }}
      data-hpt-pane-pool
      aria-hidden
    >
      {order.map((tileId: string): React.ReactElement | null => {
        const entry: StablePaneEntry | undefined = entries.get(tileId);
        if (entry == null) {
          return null;
        }
        return (
          <StablePaneHost
            key={tileId}
            tileId={tileId}
            leafId={entry.tileArgs.leafId}
            slotRegistry={slotRegistry}
            poolRef={poolRef}
            relocatedRef={relocatedRef}
            onPlaced={onPlaced}
            registerWrapper={registerWrapper}
            frozenKey={entry.undrawn === true ? hiddenPaneSignature(entry.tileArgs) : null}
            renderPane={(): React.ReactNode =>
              renderTile == null ? <DefaultTilingTile {...entry.defaultTileArgs} /> : renderTile(entry.tileArgs)
            }
          />
        );
      })}
    </div>
  );
}
