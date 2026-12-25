/**
 * The folded layout, drawn from placement: `layoutSplitTree(tree, area, { ...options, fold })` lays the tree out, so
 * what the renderer draws and what a drag hits come from one function. This module is the adapter: it maps a layout
 * onto placement's split tree, answers placement's questions (floors, pins, weights, the order) from hypr's config, and
 * maps the result back to the fold plan the renderer reads ({@link TilingFoldPlan}).
 *
 * Three key spaces meet here: leaf ids (the focus and the plan's API), tile ids (placement's pane keys: a slot's shown
 * tile, the drag's keys too) and split ids (a layout split's own id, placement's split id).
 */
export * from "./fold-layout/floors";
export * from "./fold-layout/mapping";
export * from "./fold-layout/plan";
