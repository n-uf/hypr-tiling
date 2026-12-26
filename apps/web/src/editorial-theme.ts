import { resolveTilingTheme, type TilingTheme } from "@n-uf/hypr-tiling/themes";

/**
 * The library theme the Editorial skin draws with: the built-in `mosaic`, whose renderer-owned surfaces are transparent
 * over the paper, with the folded strips drawn as Editorial's own cards. Without `fold.spine` a strip takes Mosaic's
 * near-black pane surface and the page's dark ink, and its label can't be read.
 */
export const EDITORIAL_THEME: TilingTheme = {
  ...resolveTilingTheme("mosaic"),
  id: "editorial",
  label: "editorial",
  fold: {
    spine: "rounded-[4px] border border-[#e2dac6] bg-[#fbf9f2] text-[#4b4335]",
    spineEnabled:
      "transition-colors hover:border-[#d7ccb2] hover:bg-[#efe8d6] hover:text-[#241f17] focus-visible:text-[#241f17] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#241f17]/60",
  },
};
