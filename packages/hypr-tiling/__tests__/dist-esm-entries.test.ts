/**
 * Built-artifact guard for the ESM-only entries (runs via `pnpm test:dist`
 * after `pnpm build`). Verifies zero `.cjs` files are emitted, peer imports
 * (`@n-uf/motion`, `@n-uf/placement`) stay external ESM imports, client
 * entries preserve `"use client"`, and a bare Node ESM process imports and
 * server-renders `dist/index.mjs`.
 */
import { describe, expect, it } from "@jest/globals";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const packageDir: string = resolve(__dirname, "..");
const distDir: string = resolve(packageDir, "dist");

describe("dist ESM-only entries", () => {
  it("emits zero .cjs files in dist/", () => {
    const cjsFiles: string[] = readdirSync(distDir).filter((file: string): boolean => file.endsWith(".cjs"));
    expect(cjsFiles).toEqual([]);
  });

  it.each(["index.mjs", "devtools.mjs", "workspaces.mjs"])(
    'dist/%s begins with a "use client" directive',
    (entryFile: string) => {
      const firstLine: string =
        readFileSync(resolve(distDir, entryFile), "utf8")
          .split("\n")
          .map((line: string): string => line.trim())
          .find((line: string): boolean => line.length > 0) ?? "";
      expect(firstLine).toMatch(/^["']use client["'];?$/);
    },
  );

  it("dist/index.mjs keeps @n-uf/motion an external import", () => {
    const files: string[] = ["index.mjs", ...readdirSync(distDir).filter((f: string): boolean => /^chunk-.*\.mjs$/.test(f))];
    const text: string = files.map((file: string): string => readFileSync(resolve(distDir, file), "utf8")).join("\n");
    expect(text).toMatch(/from\s*["']@n-uf\/motion/);
  });

  it("dist/index.mjs and dist/engine.mjs keep @n-uf/placement an external import", () => {
    const files: string[] = ["index.mjs", ...readdirSync(distDir).filter((f: string): boolean => /^chunk-.*\.mjs$/.test(f))];
    const text: string = files.map((file: string): string => readFileSync(resolve(distDir, file), "utf8")).join("\n");
    expect(text).toMatch(/from\s*["']@n-uf\/placement\/tiling["']/);
    expect(readFileSync(resolve(distDir, "engine.mjs"), "utf8")).toMatch(/from\s*["']@n-uf\/placement\/tiling["']/);
  });

  it("imports and server-renders through dist/index.mjs in Node ESM", () => {
    const stdout: string = execFileSync(
      process.execPath,
      ["--no-warnings", resolve(__dirname, "fixtures", "import-index-esm.mjs")],
      { cwd: packageDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    const report = JSON.parse(stdout.trim().split("\n").pop() ?? "{}") as {
      ok: boolean;
      error: string | null;
      leaves: number;
      frames: number;
    };
    expect(report.error).toBeNull();
    expect(report).toMatchObject({ ok: true, leaves: 2, frames: 2 });
  });
});
