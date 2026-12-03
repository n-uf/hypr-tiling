import { describe, expect, it } from "@jest/globals";
import { runInNewContext } from "node:vm";
import { oldAnchorScript } from "./docs-head";

// The script in the head of /docs and /docs/api that forwards an old
// `/docs#anchor`: run it against a fake location and see where it sends us.

const SCRIPT: string = oldAnchorScript().replace(/^<script>/, "").replace(/<\/script>$/, "");

function forward(pathname: string, hash: string): ReadonlyArray<readonly [string, string]> {
  const calls: Array<readonly [string, string]> = [];
  runInNewContext(SCRIPT, {
    location: { pathname, hash, replace: (target: string): number => calls.push(["replace", target]) },
    history: { replaceState: (_state: unknown, _title: string, target: string): number => calls.push(["replaceState", target]) },
    Object,
    decodeURIComponent,
  });
  return calls;
}

describe("old-anchor script", (): void => {
  it("stays small enough to live in the head of two pages", (): void => {
    expect(SCRIPT.length).toBeLessThan(10_000);
  });

  it("sends a page id to the page that took it over", (): void => {
    expect(forward("/docs", "#howto-save-restore")).toEqual([["replace", "/docs/save-restore-layout"]]);
  });

  it("sends an API symbol straight to its group page", (): void => {
    expect(forward("/docs", "#api-tilingrenderer")).toEqual([["replace", "/docs/api/renderer#api-tilingrenderer"]]);
  });

  it("sends a release id by its prefix", (): void => {
    expect(forward("/docs", "#changelog-26-9-6")).toEqual([["replace", "/docs/changelog#changelog-26-9-6"]]);
  });

  it("leaves an unknown hash, a prototype name and a broken escape alone", (): void => {
    expect(forward("/docs", "#nowhere")).toEqual([]);
    expect(forward("/docs", "#constructor")).toEqual([]);
    expect(forward("/docs", "#api-%E0")).toEqual([]);
    expect(forward("/docs", "#api-")).toEqual([]);
  });

  it("drops the hash without a reload when the target is the page itself", (): void => {
    expect(forward("/docs/api", "#reference")).toEqual([["replaceState", "/docs/api"]]);
  });
});
