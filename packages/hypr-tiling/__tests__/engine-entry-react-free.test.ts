/**
 * Built-artifact guard for the React-free ESM entries (`./engine`, `./dom`,
 * `./themes`; runs via `pnpm test:dist` after `pnpm build`).
 *
 * Two assertions, on the built output:
 *  1. STATIC — `dist/{engine,dom,themes}.mjs` and every local chunk they
 *     import contain no React marker (`createContext(`, `useState(`,
 *     `from "react"`, `require("react")`, react-dom, jsx-runtime), no
 *     `"use client"` directive, and `dist/` contains zero `.cjs` files.
 *  2. RUNTIME — a bare Node child process where `react` / `react-dom` are made
 *     unresolvable (module hooks + CJS resolver guard, plus the `react-server`
 *     export condition) can `import("dist/{engine,dom,themes}.mjs")` and call
 *     into them.
 */
import { describe, expect, it } from "@jest/globals";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const packageDir: string = resolve(__dirname, "..");
const distDir: string = resolve(packageDir, "dist");
const probeScript: string = resolve(
  __dirname,
  "fixtures",
  "import-engine-without-react.mjs",
);

interface ReactMarker {
  readonly label: string;
  readonly pattern: RegExp;
}

const REACT_MARKERS: ReadonlyArray<ReactMarker> = [
  { label: "createContext(", pattern: /createContext\s*\(/ },
  { label: "useState(", pattern: /\buseState\s*\(/ },
  { label: 'from "react"', pattern: /from\s*["']react["']/ },
  { label: 'from "react-dom"', pattern: /from\s*["']react-dom(\/[^"']*)?["']/ },
  { label: 'from "react/*"', pattern: /from\s*["']react\/[^"']*["']/ },
  { label: 'require("react")', pattern: /require\(\s*["']react["']\s*\)/ },
  {
    label: 'require("react-dom")',
    pattern: /require\(\s*["']react-dom(\/[^"']*)?["']\s*\)/,
  },
  { label: 'require("react/*")', pattern: /require\(\s*["']react\/[^"']*["']\s*\)/ },
];

/** Local (same-directory) module specifiers a built file pulls in. */
const LOCAL_ESM_IMPORT: RegExp = /(?:from|import)\s*["'](\.\/[^"']+)["']/g;

/** Walk a built entry + every local chunk it (transitively) imports. */
function collectBundleFiles(entryPath: string, specifierPattern: RegExp): ReadonlyArray<string> {
  const visited: Set<string> = new Set();
  const queue: Array<string> = [entryPath];
  while (queue.length > 0) {
    const file: string = queue.pop() as string;
    if (visited.has(file)) {
      continue;
    }
    visited.add(file);
    const text: string = readFileSync(file, "utf8");
    const matcher: RegExp = new RegExp(specifierPattern.source, "g");
    let match: RegExpExecArray | null;
    while ((match = matcher.exec(text)) !== null) {
      const spec: string = match[1] as string;
      queue.push(resolve(dirname(file), spec));
    }
  }
  return [...visited];
}

interface ProbeSurface {
  readonly exportCount: number;
  readonly accentHueCyanText: string;
  readonly workspaceTransitionDurationMs: number;
  readonly layoutReconcileIdleMs: number;
  readonly mainWorkspaceId: string;
  readonly hasBuildDefaultDwindleLayout: boolean;
  readonly hasCreateTilingController: boolean;
  readonly hasWorkspaceSetOps: boolean;
}

interface DomProbeSurface {
  readonly exportCount: number;
  readonly hasMountTiling: boolean;
  readonly hasCreateDomViewPort: boolean;
  readonly hasCreateContentSizes: boolean;
  readonly hasMountStyle: boolean;
  readonly styleId: string;
}

interface ThemesProbeSurface {
  readonly exportCount: number;
  readonly defaultThemeId: string;
  readonly resolvedThemeId: string;
  readonly accentHueCyanText: string;
}

interface ProbeReport {
  readonly ok: boolean;
  readonly error: string | null;
  readonly esm: ProbeSurface | null;
  readonly domEsm: DomProbeSurface | null;
  readonly themesEsm: ThemesProbeSurface | null;
}

describe("dist/engine, dist/dom, and dist/themes entries are React-free and ESM-only", () => {
  it("has a built ESM-only dist/ with zero .cjs files", () => {
    expect(existsSync(resolve(distDir, "engine.mjs"))).toBe(true);
    expect(existsSync(resolve(distDir, "dom.mjs"))).toBe(true);
    expect(existsSync(resolve(distDir, "themes.mjs"))).toBe(true);
    const cjsFiles: string[] = readdirSync(distDir).filter((name: string): boolean => name.endsWith(".cjs"));
    expect(cjsFiles).toEqual([]);
  });

  it.each(["engine.mjs", "dom.mjs", "themes.mjs"])(
    "dist/%s and every chunk it imports contain no React marker and no use client directive",
    (entryFile: string) => {
      const files: ReadonlyArray<string> = collectBundleFiles(
        resolve(distDir, entryFile),
        LOCAL_ESM_IMPORT,
      );
      expect(files.length).toBeGreaterThan(0);
      const offenders: Array<string> = [];
      for (const file of files) {
        const text: string = readFileSync(file, "utf8");
        const firstLine: string = text.split("\n").map((line: string): string => line.trim()).find((line: string): boolean => line.length > 0) ?? "";
        if (/^["']use client["'];?$/.test(firstLine)) {
          offenders.push(`${file.slice(packageDir.length + 1)} starts with "use client"`);
        }
        for (const marker of REACT_MARKERS) {
          if (marker.pattern.test(text)) {
            offenders.push(`${file.slice(packageDir.length + 1)} contains ${marker.label}`);
          }
        }
      }
      expect(offenders).toEqual([]);
    },
  );

  it.each(["engine.mjs", "dom.mjs", "themes.mjs"])(
    "dist/%s shares no chunk with dist/index.mjs, dist/devtools.mjs, or dist/workspaces.mjs",
    (entryFile: string) => {
      const standaloneFiles: Set<string> = new Set(
        collectBundleFiles(resolve(distDir, entryFile), LOCAL_ESM_IMPORT),
      );
      standaloneFiles.delete(resolve(distDir, entryFile));
      const reactSideFiles: Set<string> = new Set([
        ...collectBundleFiles(resolve(distDir, "index.mjs"), LOCAL_ESM_IMPORT),
        ...collectBundleFiles(resolve(distDir, "devtools.mjs"), LOCAL_ESM_IMPORT),
        ...collectBundleFiles(resolve(distDir, "workspaces.mjs"), LOCAL_ESM_IMPORT),
      ]);
      const shared: Array<string> = [...standaloneFiles].filter((file: string): boolean =>
        reactSideFiles.has(file),
      );
      expect(shared).toEqual([]);
    },
  );

  it("imports dist/{engine,dom,themes}.mjs in a bare Node process where react is unresolvable", () => {
    let stdout: string;
    try {
      stdout = execFileSync(
        process.execPath,
        ["--no-warnings", "--conditions=react-server", probeScript],
        { cwd: packageDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );
    } catch (error) {
      const failed: { stdout?: string; stderr?: string } = error as {
        stdout?: string;
        stderr?: string;
      };
      throw new Error(
        `engine/dom/themes probe exited non-zero.\nstdout: ${failed.stdout ?? ""}\nstderr: ${failed.stderr ?? ""}`,
        { cause: error },
      );
    }
    const report: ProbeReport = JSON.parse(stdout.trim().split("\n").pop() ?? "{}") as ProbeReport;
    expect(report.error).toBeNull();
    expect(report.ok).toBe(true);

    expect(report.esm).not.toBeNull();
    const s: ProbeSurface = report.esm as ProbeSurface;
    expect(s.exportCount).toBeGreaterThan(50);
    expect(s.accentHueCyanText).toBe("text-cyan-200");
    expect(s.workspaceTransitionDurationMs).toBe(200);
    expect(s.layoutReconcileIdleMs).toBe(150);
    expect(s.mainWorkspaceId).toBe("main");
    expect(s.hasBuildDefaultDwindleLayout).toBe(true);
    expect(s.hasCreateTilingController).toBe(true);
    expect(s.hasWorkspaceSetOps).toBe(true);

    expect(report.domEsm).not.toBeNull();
    const d: DomProbeSurface = report.domEsm as DomProbeSurface;
    expect(d.exportCount).toBeGreaterThanOrEqual(8);
    expect(d.hasMountTiling).toBe(true);
    expect(d.hasCreateDomViewPort).toBe(true);
    expect(d.hasCreateContentSizes).toBe(true);
    expect(d.hasMountStyle).toBe(true);
    expect(d.styleId).toBe("hypr-tiling");

    expect(report.themesEsm).not.toBeNull();
    const t: ThemesProbeSurface = report.themesEsm as ThemesProbeSurface;
    expect(t.exportCount).toBeGreaterThanOrEqual(10);
    expect(t.defaultThemeId).toBe("neon-terminal");
    expect(t.resolvedThemeId).toBe("neon-terminal");
    expect(t.accentHueCyanText).toBe("text-cyan-200");
  });
});

describe("the published manifest is ESM-only and doesn't force react on an engine-only consumer", () => {
  interface Manifest {
    type?: string;
    main?: string;
    exports?: Record<string, string | Record<string, string>>;
    peerDependencies?: Record<string, string>;
    peerDependenciesMeta?: Record<string, { optional?: boolean }>;
    dependencies?: Record<string, string>;
  }
  const manifest: Manifest = JSON.parse(readFileSync(resolve(packageDir, "package.json"), "utf8")) as Manifest;

  it("declares type=module with no main and no require export branches", () => {
    expect(manifest.type).toBe("module");
    expect(manifest.main).toBeUndefined();
    for (const target of Object.values(manifest.exports ?? {})) {
      if (typeof target === "object" && target !== null) {
        expect(target.require).toBeUndefined();
      }
    }
  });

  it("react and react-dom are the optional peers: installing the package for ./engine pulls no react", () => {
    const peers: string[] = Object.keys(manifest.peerDependencies ?? {}).sort();
    expect(peers).toEqual(["@n-uf/motion", "@n-uf/placement", "react", "react-dom"]);
    const optional: string[] = peers.filter((peer: string): boolean => manifest.peerDependenciesMeta?.[peer]?.optional === true);
    expect(optional).toEqual(["react", "react-dom"]);
  });

  it("nothing at all is a hard dependency", () => {
    expect(manifest.dependencies ?? {}).toEqual({});
  });
});
