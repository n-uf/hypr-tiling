"use strict";
/**
 * One server-rendered scene, shared by the source tests and the built-package tests, so the HTML a server renders and
 * the tree a client hydrates come from the same code. Plain CommonJS: a child `node` process loads it next to
 * `dist/index.cjs`, and jest loads it next to the sources.
 *
 * `scene(React, hypr, options)` returns the element. `options.observations` (optional) is a Map from tile id to
 * `{ mounts, token }`, which each pane updates: `mounts` counts mount effects, `token` is the pane instance's ref
 * object, so a test can tell a remount from a re-render.
 */

const CONFIG = { gapPx: 8, minPaneSizePx: 100, handleSizePx: 6 };

function leaf(id, tileId) {
  return { kind: "leaf", id, tileId: tileId === undefined ? id : tileId };
}

function split(id, axis, first, second) {
  return { kind: "split", id, axis, ratio: 0.5, first, second };
}

/** a | (b / c), with c in a group with d (c shown). */
function defaultLayout() {
  return split(
    "root",
    "horizontal",
    leaf("a"),
    split("right", "vertical", leaf("b"), {
      kind: "group",
      id: "g",
      activeMemberId: "c",
      members: [leaf("c"), leaf("d")],
    }),
  );
}

const TILE_IDS = ["a", "b", "c", "d"];

function tiles() {
  return TILE_IDS.map((id) => ({ id, title: `title ${id}` }));
}

// One pane component per React and observation map: a new component type on every `scene()` call would make React
// remount every pane on every render.
const paneTypes = new Map();
const NO_OBSERVATIONS = {};

function paneType(React, hypr, observations, root) {
  const key = observations || NO_OBSERVATIONS;
  let byReact = paneTypes.get(key);
  if (byReact == null) {
    byReact = new Map();
    paneTypes.set(key, byReact);
  }
  let byRoot = byReact.get(React);
  if (byRoot == null) {
    byRoot = new Map();
    byReact.set(React, byRoot);
  }
  let Pane = byRoot.get(root);
  if (Pane == null) {
    Pane = definePane(React, hypr, observations, root);
    byRoot.set(root, Pane);
  }
  return Pane;
}

/**
 * `root`: "article" (a raw `<article data-leaf-id tabIndex={-1}>`, the default), "div" (a raw `<div data-leaf-id
 * tabIndex={-1}>`) or "primitive" (`TilingPaneRoot`).
 */
function definePane(React, hypr, observations, root) {
  return function Pane(props) {
    const args = props.args;
    const token = React.useRef({});
    React.useEffect(() => {
      if (observations != null) {
        const entry = observations.get(args.tile.id) || { mounts: 0, token: null };
        entry.mounts += 1;
        entry.token = token.current;
        observations.set(args.tile.id, entry);
      }
    }, []);
    const children = [
      React.createElement("header", { key: "h", onPointerDown: args.onHandlePointerDown }, args.tile.title),
      React.createElement("p", { key: "p", "data-body": args.tile.id }, `body of ${args.tile.id}`),
      React.createElement("input", { key: "i", "data-input": args.tile.id, "aria-label": `field ${args.tile.id}` }),
    ];
    if (root === "primitive") {
      return React.createElement(hypr.TilingPaneRoot, { pane: args, "data-tile-id": args.tile.id }, children);
    }
    return React.createElement(
      root === "div" ? "div" : "article",
      {
        "data-leaf-id": args.leafId,
        "data-tile-id": args.tile.id,
        tabIndex: -1,
        onFocus: args.onFocus,
      },
      children,
    );
  };
}

function scene(React, hypr, options) {
  const opts = options || {};
  const Pane = paneType(React, hypr, opts.observations || null, opts.root || "article");

  const rendererProps = {
    layout: opts.layout || defaultLayout(),
    tiles: tiles(),
    config: CONFIG,
    onLayoutChange: opts.onLayoutChange || (() => {}),
    renderTile: (args) => React.createElement(Pane, { key: args.tile.id, args }),
  };
  if (opts.paneIdentity !== undefined) {
    rendererProps.paneIdentity = opts.paneIdentity;
  }
  return React.createElement(
    "div",
    { "data-scene": "" },
    React.createElement(hypr.TilingRenderer, rendererProps),
    opts.after || null,
  );
}

module.exports = { scene, defaultLayout, leaf, split, TILE_IDS, CONFIG };
