import type { TilingRenderTileProps } from "@n-uf/hypr-tiling";

interface TileDropRingTokens {
  readonly invalid: string;
  readonly target: string;
  readonly hover: string;
  readonly eligible: string;
}

export function resolveTileDropRing(
  args: TilingRenderTileProps,
  rings: TileDropRingTokens,
): string {
  if (args.isInvalidDrop) {
    return rings.invalid;
  }
  if (args.preview?.mode === "group-merge" || args.isDropTarget) {
    return rings.target;
  }
  if (args.isHoveringDropCandidate) {
    return rings.hover;
  }
  if (args.isDropEligible) {
    return rings.eligible;
  }
  return "";
}
