/**
 * The folded layout, drawn from placement: `layoutSplitTree(tree, area, { ...options, fold })` lays the tree out, so
 * what the renderer draws and what a drag hits come from one function. This barrel re-exports the split adapter under
 * `./fold-layout/`: floors (`./fold-layout/floors`), tree mapping (`./fold-layout/mapping`), and fold plan resolution
 * (`./fold-layout/plan`).
 */
export * from "./fold-layout/floors";
export * from "./fold-layout/mapping";
export * from "./fold-layout/plan";
