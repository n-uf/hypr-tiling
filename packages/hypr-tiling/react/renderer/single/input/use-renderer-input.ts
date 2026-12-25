import type { RendererCommands } from "../commands/use-renderer-commands";
import { type DragHost, useDragHost } from "./use-drag-host";
import { useDragInput } from "./use-drag-input";
import { useDragSettle } from "./use-drag-settle";
import { useDragWatchdog } from "./use-drag-watchdog";
import { type GroupPress, useGroupPress } from "./use-group-press";
import { type KeyDown, useKeyDown } from "./use-key-down";
import { useKeyboardListeners } from "./use-keyboard-listeners";
import { type LiveHitLog, useLiveHitLog } from "./use-live-hit-log";
import { type SpineDwell, useSpineDwell } from "./use-spine-dwell";
import { type SpringLoadRearm, useSpringLoadRearm } from "./use-spring-load-rearm";

/** The keyboard and the pointer: what each turns into commands and drag events. */
export interface RendererInput extends RendererCommands {
  readonly keys: KeyDown;
  readonly spine: SpineDwell;
  readonly driver: DragHost;
  readonly rearm: SpringLoadRearm;
  readonly hitLog: LiveHitLog;
  readonly group: GroupPress;
}

export function useRendererInput(stage: RendererCommands): RendererInput {
  const keys: KeyDown = useKeyDown(stage);
  useKeyboardListeners({ ...stage, keys });
  const spine: SpineDwell = useSpineDwell(stage);
  const driver: DragHost = useDragHost({ ...stage, spine });
  useDragInput({ ...stage, driver });
  useDragSettle({ ...stage, spine, driver });
  const rearm: SpringLoadRearm = useSpringLoadRearm({ ...stage, driver });
  useDragWatchdog({ ...stage, driver });
  const hitLog: LiveHitLog = useLiveHitLog(stage);
  const group: GroupPress = useGroupPress({ ...stage, rearm });
  return { ...stage, keys, spine, driver, rearm, hitLog, group };
}
