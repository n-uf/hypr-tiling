/**
 * @jest-environment jsdom
 *
 * Built-artifact guard (runs via `pnpm test:dist` after `pnpm build`): the built package hydrates a page a real
 * server rendered with it. A child `node` process (no `window`) renders the shared scene through `dist/index.cjs`;
 * this jsdom test hydrates that HTML with the same entry and the same scene, outside `act`.
 */
import { afterEach, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import * as React from "react";
import { hydrateRoot, type Root } from "react-dom/client";

const packageDir: string = resolve(__dirname, "..");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- the built CommonJS entry, as a host's bundler resolves it
const dist = require(resolve(packageDir, "dist", "index.cjs")) as typeof import("../index");
// eslint-disable-next-line @typescript-eslint/no-require-imports -- the scene is plain CommonJS, shared with the child process
const { scene } = require("./fixtures/hydration-scene.cjs") as {
  scene: (
    react: typeof React,
    lib: typeof dist,
    options?: { observations?: Map<string, { mounts: number; token: object | null }> },
  ) => React.ReactElement;
};

const actFlag = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let root: Root | null = null;

beforeAll((): void => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown };
  if (typeof scope.ResizeObserver === "undefined") {
    scope.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  }
});

afterEach((): void => {
  root?.unmount();
  root = null;
  document.body.innerHTML = "";
});

function serverHtml(): string {
  const stdout: string = execFileSync(
    process.execPath,
    ["--no-warnings", resolve(__dirname, "fixtures", "ssr-html.cjs")],
    { cwd: packageDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const report = JSON.parse(stdout.trim().split("\n").pop() ?? "{}") as { html: string | null; error: string | null };
  expect(report.error).toBeNull();
  return report.html ?? "";
}

describe("the built package warns about a pane root it can't find", (): void => {
  async function mountWrongRoot(expectWarning: boolean): Promise<string[]> {
    const warn = jest.spyOn(console, "warn").mockImplementation((): void => {});
    const saved: boolean | undefined = actFlag.IS_REACT_ACT_ENVIRONMENT;
    actFlag.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      const container: HTMLElement = document.createElement("div");
      document.body.appendChild(container);
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- the client entry, loaded next to the dist build
      const { createRoot } = require("react-dom/client") as typeof import("react-dom/client");
      const client = createRoot(container);
      root = client;
      client.render(
        React.createElement(dist.TilingRenderer, {
          layout: {
            kind: "split",
            id: "root",
            axis: "horizontal",
            ratio: 0.5,
            first: { kind: "leaf", id: "a", tileId: "a" },
            second: { kind: "leaf", id: "b", tileId: "b" },
          },
          tiles: [
            { id: "a", title: "alpha" },
            { id: "b", title: "bravo" },
          ],
          config: dist.DEFAULT_TILING_LAYOUT_CONFIG,
          onLayoutChange: (): void => {},
          renderTile: (args: { leafId: string; tile: { title: string } }): React.ReactNode =>
            args.leafId === "a"
              ? React.createElement("section", null, args.tile.title)
              : React.createElement("article", { "data-leaf-id": args.leafId }, args.tile.title),
        }),
      );
      const rootWarnings = (): string[] =>
        warn.mock.calls.map((call: unknown[]): string => String(call[0])).filter((text: string): boolean => text.includes("data-leaf-id"));
      const pause = (ms: number): Promise<void> =>
        new Promise<void>((done: () => void): void => {
          setTimeout(done, ms);
        });
      // Wait on the condition, not a fixed time (a CI runner can be slow): the wrong pane placed in its slot, then
      // (where a warning is expected) the warning, 3 s at most; then a margin, so a second warning, or in production
      // one that should not come, would be seen.
      const deadline: number = Date.now() + 3000;
      while (container.querySelector("[data-hpt-pane-slot] section") == null && Date.now() < deadline) {
        await pause(20);
      }
      expect(container.querySelector("[data-hpt-pane-slot] section")).not.toBeNull();
      while (expectWarning && rootWarnings().length === 0 && Date.now() < deadline) {
        await pause(20);
      }
      await pause(expectWarning ? 200 : 500);
      return rootWarnings();
    } finally {
      warn.mockRestore();
      actFlag.IS_REACT_ACT_ENVIRONMENT = saved;
    }
  }

  it("in development: one warning, naming the pane and TilingPaneRoot", async (): Promise<void> => {
    const warnings: string[] = await mountWrongRoot(true);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('pane "a"');
    expect(warnings[0]).toContain("TilingPaneRoot");
  }, 15000);

  it("in production: none", async (): Promise<void> => {
    const env: string | undefined = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      expect(await mountWrongRoot(false)).toEqual([]);
    } finally {
      process.env.NODE_ENV = env;
    }
  }, 15000);
});

describe("the built package hydrates a real server render", (): void => {
  it("logs no hydration error and mounts each drawn pane twice (slot, then stable)", async (): Promise<void> => {
    const html: string = serverHtml();
    for (const tileId of ["a", "b", "c"]) {
      expect(html).toContain(`body of ${tileId}`);
    }
    const saved: boolean | undefined = actFlag.IS_REACT_ACT_ENVIRONMENT;
    actFlag.IS_REACT_ACT_ENVIRONMENT = false;
    const errorSpy = jest.spyOn(console, "error").mockImplementation((): void => {});
    try {
      const container: HTMLElement = document.createElement("div");
      container.innerHTML = html;
      document.body.appendChild(container);
      const observations: Map<string, { mounts: number; token: object | null }> = new Map();
      root = hydrateRoot(container, scene(React, dist, { observations }));
      await new Promise<void>((done: () => void): void => {
        setTimeout(done, 30);
      });
      expect(errorSpy.mock.calls.filter((call: unknown[]): boolean => /hydrat|match/i.test(String(call[0])))).toEqual(
        [],
      );
      expect(["a", "b", "c"].map((id: string): number | undefined => observations.get(id)?.mounts)).toEqual([2, 2, 2]);
      for (const tileId of ["a", "b", "c"]) {
        expect(container.querySelector(`article[data-tile-id="${tileId}"]`)?.closest(`[data-hpt-pane-slot="${tileId}"]`)).not.toBeNull();
      }
    } finally {
      errorSpy.mockRestore();
      actFlag.IS_REACT_ACT_ENVIRONMENT = saved;
    }
  });
});
