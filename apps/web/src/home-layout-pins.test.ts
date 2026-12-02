/**
 * The three home workspaces drawn at seven sizes (three desktop, four phone), pinned: the pane rects the engine lays out and
 * the folds and rects the fold plan gives, to the hundredth of a pixel. A change to how the engine sizes panes moves these
 * numbers; the fixture says which pairs moved and by how much. `HOME_LAYOUT_PINS_WRITE=1` rewrites it.
 */
import { describe, expect, it } from "@jest/globals";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveFoldPlan, resolveLayoutGeometry, type TilingLayoutConfig } from "@n-uf/hypr-tiling/engine";
import { HOME_WORKSPACE_SEED } from "./home-workspaces";

const FILE = join(__dirname, "home-layout-pins.fixture.json");

// The two layout configs the home page draws with (`LAYOUT_CONFIG` and `PHONE_LAYOUT_CONFIG` in `page.tsx`).
const DESKTOP: TilingLayoutConfig = { gapPx: 14, minPaneSizePx: 180, handleSizePx: 8, fold: { minPanePx: 180, spineSizePx: 20 } };
const PHONE: TilingLayoutConfig = {
  ...DESKTOP,
  gapPx: 2,
  handleSizePx: 2,
  fold: { minPanePx: { width: 240, height: 180 }, spineSizePx: 14 },
};

const SIZES: ReadonlyArray<readonly [string, TilingLayoutConfig, number, number]> = [
  ["desktop 1440x900", DESKTOP, 1440, 900],
  ["desktop 1280x800", DESKTOP, 1280, 800],
  ["desktop 1024x700", DESKTOP, 1024, 700],
  ["phone 390x844", PHONE, 390, 844],
  ["phone 360x740", PHONE, 360, 740],
  ["phone sideways 844x390", PHONE, 844, 390],
  ["phone sideways 740x360", PHONE, 740, 360],
];

type Rect = { x: number; y: number; width: number; height: number };
type Pin = {
  /** `[leaf id, x, y, width, height]` of every pane the engine lays out. */
  geometry: Array<[string, number, number, number, number]>;
  fold: { folds: string[]; leaves: Array<[string, number, number, number, number]> };
};

const hundredth = (value: number): number => Math.round(value * 100) / 100;
const row = (id: string, rect: Rect): [string, number, number, number, number] => [
  id,
  hundredth(rect.x),
  hundredth(rect.y),
  hundredth(rect.width),
  hundredth(rect.height),
];

/** Every workspace at every size, keyed `<workspace id> <size name>`. */
function drawnPins(): Record<string, Pin> {
  const pins: Record<string, Pin> = {};
  for (const workspace of HOME_WORKSPACE_SEED.workspaces) {
    for (const [name, config, width, height] of SIZES) {
      if (workspace.layout == null) throw new Error(`workspace ${workspace.id} has no layout`);
      const area = { x: 0, y: 0, width, height };
      const geometry = resolveLayoutGeometry(workspace.layout, area, config);
      const plan = resolveFoldPlan(workspace.layout, area, config, null);
      pins[`${workspace.id} ${name}`] = {
        geometry: [...geometry.leaves].map(([id, rect]) => row(id, rect)),
        fold: {
          folds: plan.folds.map((fold) => `${fold.splitId}:${fold.openSide}`),
          leaves: [...plan.leaves].map(([id, rect]) => row(id, rect)),
        },
      };
    }
  }
  return pins;
}

describe("home workspaces drawn at the sizes the site is seen at", () => {
  it("draws every workspace at every size as pinned", () => {
    const drawn = drawnPins();
    if (process.env.HOME_LAYOUT_PINS_WRITE === "1") {
      writeFileSync(FILE, `${JSON.stringify(drawn, null, 1)}\n`);
      return;
    }
    const pinned = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, Pin>;
    expect(Object.keys(drawn)).toEqual(Object.keys(pinned));
    for (const key of Object.keys(pinned)) {
      expect({ key, ...drawn[key] }).toEqual({ key, ...pinned[key] });
    }
  });

  it("pins every workspace at every size", () => {
    expect(Object.keys(drawnPins())).toHaveLength(HOME_WORKSPACE_SEED.workspaces.length * SIZES.length);
    expect(HOME_WORKSPACE_SEED.workspaces.length * SIZES.length).toBe(21);
  });
});
