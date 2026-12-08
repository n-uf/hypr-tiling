/**
 * A host for the suites that read what the renderer tells: it keeps the layout, focus and maximize in its own state
 * (as a controlled host does), records every pane's latest render args, every `subscribe` tell (with the reads taken
 * inside it), every host callback in order, and lets a test change any prop at run time.
 *
 * The tile is the host's own (`renderTile`): an `<article data-leaf-id>` with a `<header>` wired to
 * `onHandlePointerDown`, so a pointer drag starts on the header as it does on the built-in tile. `builtInTile: true`
 * leaves `renderTile` out (the built-in tile draws its own controls).
 */
import * as React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { TilingRenderer } from "../../react/tiling-renderer";
import type {
  TilingCommand,
  TilingCommandHandle,
  TilingInteractionCapabilities,
  TilingLayoutConfig,
  TilingLayoutNode,
  TilingRenderTileProps,
  TilingRendererProps,
  TilingTile,
} from "../../engine/types";

export const QUIET: TilingInteractionCapabilities = {
  customCursor: false,
  dragRecovery: { enable: false },
  paneSwitching: { showTabStrip: false, showSwitcherOverlay: false },
};

/** One host callback or tell, in the order they came. */
export type ProbeEvent =
  | { readonly kind: "layout"; readonly layout: TilingLayoutNode }
  | { readonly kind: "drag"; readonly active: boolean }
  | { readonly kind: "tell"; readonly version: number }
  | { readonly kind: "short" };

/** What a listener read inside one tell, through the handle. */
export interface TellReads {
  readonly version: number;
  /** The `Profiler` commit count when it was told: two tells of one commit have the same. */
  readonly commit: number;
  /** `canRun` of each sampled command, by its JSON. */
  readonly answers: ReadonlyMap<string, boolean>;
  readonly multiSelection: string;
}

export interface ProbeOptions {
  readonly layout: TilingLayoutNode;
  readonly tiles?: ReadonlyArray<TilingTile>;
  readonly config?: TilingLayoutConfig;
  readonly interaction?: TilingInteractionCapabilities;
  readonly focused?: string | null;
  readonly maximized?: string | null;
  /** Props passed as they are (the renderer's own win over the host's). */
  readonly props?: Partial<TilingRendererProps>;
  /** Leave `renderTile` out: the built-in tile. */
  readonly builtInTile?: boolean;
  /** Each tile also holds a text field, an editable region and a button (`data-probe`). */
  readonly fields?: boolean;
  /** The commands each tell's listener asks `canRun` of; default none. */
  readonly sample?: (layout: TilingLayoutNode) => ReadonlyArray<TilingCommand>;
}

export interface Probe {
  readonly container: HTMLElement;
  readonly handle: () => TilingCommandHandle;
  readonly layout: () => TilingLayoutNode;
  readonly focused: () => string | null;
  readonly maximized: () => string | null;
  /** The latest render args of a pane. */
  readonly args: (leafId: string) => TilingRenderTileProps | undefined;
  /** The leaves whose tile is in the page now. */
  readonly drawn: () => ReadonlyArray<string>;
  readonly events: () => ReadonlyArray<ProbeEvent>;
  readonly tells: () => ReadonlyArray<TellReads>;
  /** How many commits the renderer's subtree made (React `Profiler`). */
  readonly commits: () => number;
  /** How many times each pane's args were built (one per tile render). */
  readonly renders: () => number;
  readonly dispatch: (command: TilingCommand) => void;
  readonly setProps: (next: Partial<TilingRendererProps> & { layout?: TilingLayoutNode }) => void;
  readonly setConfig: (config: TilingLayoutConfig) => void;
  readonly setInteraction: (interaction: TilingInteractionCapabilities) => void;
  readonly setTiles: (tiles: ReadonlyArray<TilingTile>) => void;
  /** Re-render the host with nothing changed. */
  readonly rerender: () => void;
  readonly unmount: () => void;
  readonly header: (leafId: string) => HTMLElement;
  /** The pointer is over the layout (as a browser's `pointerenter` says). */
  readonly pointerIn: () => void;
  readonly pointerOut: () => void;
}

export function tilesOf(node: TilingLayoutNode, out: TilingTile[] = []): TilingTile[] {
  if (node.kind === "leaf") {
    out.push({ id: node.tileId, title: node.id });
  } else if (node.kind === "group") {
    for (const member of node.members) out.push({ id: member.tileId, title: member.id });
  } else {
    tilesOf(node.first, out);
    tilesOf(node.second, out);
  }
  return out;
}

export function mountProbe(options: ProbeOptions): Probe {
  const ref = React.createRef<TilingCommandHandle>();
  const args = new Map<string, TilingRenderTileProps>();
  const events: ProbeEvent[] = [];
  const tells: TellReads[] = [];
  let commits = 0;
  let renders = 0;
  let state = {
    layout: options.layout,
    focused: options.focused ?? null,
    maximized: options.maximized ?? null,
  };
  let setExtra: (next: Partial<TilingRendererProps> & { layout?: TilingLayoutNode }) => void = (): void => undefined;
  let setConfigOut: (config: TilingLayoutConfig) => void = (): void => undefined;
  let setInteractionOut: (interaction: TilingInteractionCapabilities) => void = (): void => undefined;
  let setTilesOut: (tiles: ReadonlyArray<TilingTile>) => void = (): void => undefined;
  let tick: () => void = (): void => undefined;

  const renderTile = (a: TilingRenderTileProps): React.ReactNode => {
    args.set(a.leafId, a);
    renders += 1;
    return (
      <article data-leaf-id={a.leafId} tabIndex={-1}>
        <header ref={a.groupDropTargetRef} onPointerDown={a.onHandlePointerDown} style={{ touchAction: "none" }}>
          {a.tile.title}
        </header>
        {options.fields === true ? (
          <>
            <input data-probe="input" aria-label="field" />
            <div data-probe="editable" contentEditable suppressContentEditableWarning tabIndex={-1}>
              text
            </div>
            <button type="button" data-probe="button">
              press
            </button>
          </>
        ) : null}
      </article>
    );
  };

  function Host(): React.ReactElement {
    const [layout, setLayout] = React.useState<TilingLayoutNode>(options.layout);
    const [focused, setFocused] = React.useState<string | null>(options.focused ?? null);
    const [maximized, setMaximized] = React.useState<string | null>(options.maximized ?? null);
    const [config, setConfig] = React.useState<TilingLayoutConfig>(
      options.config ?? { gapPx: 0, handleSizePx: 0, minPaneSizePx: 40 },
    );
    const [interaction, setInteraction] = React.useState<TilingInteractionCapabilities>(options.interaction ?? QUIET);
    const [tiles, setTiles] = React.useState<ReadonlyArray<TilingTile>>(options.tiles ?? tilesOf(options.layout));
    const [extra, setExtraState] = React.useState<Partial<TilingRendererProps>>(options.props ?? {});
    const [, setTick] = React.useState<number>(0);
    state = { layout, focused, maximized };
    setConfigOut = setConfig;
    setInteractionOut = setInteraction;
    setTilesOut = setTiles;
    tick = (): void => setTick((n: number): number => n + 1);
    setExtra = (next): void => {
      if (next.layout !== undefined) setLayout(next.layout);
      const { layout: _layout, ...rest } = next;
      void _layout;
      setExtraState((previous: Partial<TilingRendererProps>) => ({ ...previous, ...rest }));
    };
    const onLayoutChange = React.useCallback((next: TilingLayoutNode): void => {
      events.push({ kind: "layout", layout: next });
      setLayout(next);
    }, []);
    const onDragActiveChange = React.useCallback((active: boolean): void => {
      events.push({ kind: "drag", active });
    }, []);
    return (
      <React.Profiler
        id="probe"
        onRender={(): void => {
          commits += 1;
        }}
      >
        <TilingRenderer
          ref={ref}
          layout={layout}
          tiles={tiles}
          config={config}
          interaction={interaction}
          focusedLeafId={focused}
          onFocusedLeafChange={setFocused}
          maximizedLeafId={maximized}
          onMaximizedLeafChange={setMaximized}
          onLayoutChange={onLayoutChange}
          onDragActiveChange={onDragActiveChange}
          onPaneShort={(): void => {
            events.push({ kind: "short" });
          }}
          {...(options.builtInTile === true ? {} : { renderTile })}
          {...extra}
        />
      </React.Profiler>
    );
  }

  const view = render(<Host />);
  const handle = (): TilingCommandHandle => ref.current!;
  act((): void => {
    handle().subscribe((): void => {
      const h: TilingCommandHandle = handle();
      const answers = new Map<string, boolean>();
      for (const command of options.sample?.(state.layout) ?? []) {
        answers.set(JSON.stringify(command), h.canRun(command));
      }
      const version: number = h.version();
      tells.push({ version, commit: commits, answers, multiSelection: JSON.stringify(h.multiSelection()) });
      events.push({ kind: "tell", version });
    });
  });
  const root = (): HTMLElement => view.container.firstElementChild as HTMLElement;
  return {
    container: view.container,
    handle,
    layout: (): TilingLayoutNode => state.layout,
    focused: (): string | null => state.focused,
    maximized: (): string | null => state.maximized,
    args: (leafId: string): TilingRenderTileProps | undefined => args.get(leafId),
    drawn: (): ReadonlyArray<string> =>
      Array.from(view.container.querySelectorAll("[data-leaf-id]"), (element: Element): string => element.getAttribute("data-leaf-id") ?? ""),
    events: (): ReadonlyArray<ProbeEvent> => events,
    tells: (): ReadonlyArray<TellReads> => tells,
    commits: (): number => commits,
    renders: (): number => renders,
    dispatch: (command: TilingCommand): void => {
      act((): void => {
        handle().dispatch(command);
      });
    },
    setProps: (next): void => {
      act((): void => setExtra(next));
    },
    setConfig: (config: TilingLayoutConfig): void => {
      act((): void => setConfigOut(config));
    },
    setInteraction: (interaction: TilingInteractionCapabilities): void => {
      act((): void => setInteractionOut(interaction));
    },
    setTiles: (tiles: ReadonlyArray<TilingTile>): void => {
      act((): void => setTilesOut(tiles));
    },
    rerender: (): void => {
      act((): void => tick());
    },
    unmount: (): void => {
      view.unmount();
    },
    header: (leafId: string): HTMLElement => {
      const element: HTMLElement | null = view.container.querySelector<HTMLElement>(`[data-leaf-id="${leafId}"] header`);
      if (element == null) throw new Error(`no header for ${leafId}`);
      return element;
    },
    pointerIn: (): void => {
      act((): void => {
        fireEvent.pointerEnter(root());
      });
    },
    pointerOut: (): void => {
      act((): void => {
        fireEvent.pointerLeave(root());
      });
    },
  };
}
