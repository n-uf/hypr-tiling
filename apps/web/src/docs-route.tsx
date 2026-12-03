import * as React from "react";
import { isDocsPath } from "./docs-pages";

// Code-split `/docs` routes (every docs page shares one chunk). Kept off
// `app.tsx` so the homepage can preload the chunk (timeline →
// /docs/changelog#release) without an app↔page import cycle.

export interface RouteProps {
  readonly navigate?: (to: string) => void;
  /** The docs page's path (`/docs`, `/docs/quickstart`). */
  readonly path?: string;
}

type RouteComponent = React.ComponentType<RouteProps>;

export interface PreloadableRoute {
  (props: RouteProps): React.ReactElement;
  readonly preload: () => Promise<void>;
  readonly isLoaded: () => boolean;
}

/**
 * A route whose component loads on demand. A failed load (offline, a chunk gone
 * after a redeploy) is not kept: `preload` rejects with its error, the next
 * render throws that error once (for an error boundary), and a later render or
 * `preload` loads again.
 */
export function preloadableRoute(
  load: () => Promise<{ default: RouteComponent }>,
): PreloadableRoute {
  let Loaded: RouteComponent | null = null;
  let pending: Promise<void> | null = null;
  let failure: { readonly error: unknown } | null = null;
  const preload = (): Promise<void> => {
    if (pending == null) {
      failure = null;
      pending = load().then(
        (module): void => {
          Loaded = module.default;
        },
        (error: unknown): never => {
          pending = null;
          failure = { error };
          throw error;
        },
      );
    }
    return pending;
  };
  const Route = (props: RouteProps): React.ReactElement => {
    const Resolved: RouteComponent | null = Loaded;
    if (Resolved == null) {
      if (failure != null) {
        const { error } = failure;
        failure = null;
        throw error;
      }
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- Suspense: a render that is not ready throws the promise it waits for
      throw preload();
    }
    return <Resolved {...props} />;
  };
  const route: PreloadableRoute = Object.assign(Route, {
    preload,
    isLoaded: (): boolean => Loaded != null,
  });
  return route;
}

export const DocsRoute: PreloadableRoute = preloadableRoute(
  (): Promise<{ default: RouteComponent }> =>
    import("./docs-page").then(
      (module): { default: RouteComponent } => ({ default: module.DocsPage }),
    ),
);

export function normalizePath(pathname: string): string {
  const hashIndex: number = pathname.indexOf("#");
  const withoutHash: string =
    hashIndex >= 0 ? pathname.slice(0, hashIndex) : pathname;
  const searchIndex: number = withoutHash.indexOf("?");
  const pathOnly: string =
    searchIndex >= 0 ? withoutHash.slice(0, searchIndex) : withoutHash;
  const trimmed: string = pathOnly.replace(/\/+$/, "");
  return trimmed.length === 0 ? "/" : trimmed;
}

export function splitHref(to: string): {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
} {
  const hashIndex: number = to.indexOf("#");
  const withoutHash: string = hashIndex >= 0 ? to.slice(0, hashIndex) : to;
  const hash: string = hashIndex >= 0 ? to.slice(hashIndex) : "";
  const searchIndex: number = withoutHash.indexOf("?");
  const pathname: string = normalizePath(
    searchIndex >= 0 ? withoutHash.slice(0, searchIndex) : withoutHash,
  );
  const search: string = searchIndex >= 0 ? withoutHash.slice(searchIndex) : "";
  return { pathname, search, hash };
}

export function preloadRoute(path: string): Promise<void> {
  const normalized: string = normalizePath(path);
  if (isDocsPath(normalized)) {
    return DocsRoute.preload();
  }
  return Promise.resolve();
}
