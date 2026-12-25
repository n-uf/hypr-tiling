/**
 * The command router as a pure function: a renderer's command state and a {@link TilingCommand} in, the change the
 * command makes out, or `null` when it would change nothing. The implementation lives by area under `./command-router/`.
 *
 * @internal Its inputs are measured by a mounted renderer (fold, sizes, document focus); the public question is the
 * renderer handle's `canRun`.
 */
export type {
  TilingCommandMeasure,
  TilingCommandRefusal,
  TilingCommandSize,
  TilingCommandState,
  TilingCommandStep,
  TilingCommandVerdict,
  TilingWorkspaceCommandState,
  TilingWorkspaceStep,
} from "./command-router/types";
export * from "./command-router/router";
export * from "./command-router/workspace";
