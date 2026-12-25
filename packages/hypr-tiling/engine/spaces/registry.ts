import type { TilingLayoutNode } from "../types";
import type { AnySpaceDriver, SpaceDriver, SpaceRegistry } from "./driver";

/** What {@link createSpaceRegistry} takes. */
export interface CreateSpaceRegistryOptions {
  /** The driver of workspaces with a `layout` tree. */
  readonly layout: SpaceDriver<TilingLayoutNode>;
  /** Every other kind. */
  readonly spaces?: ReadonlyArray<AnySpaceDriver>;
}

/** The registry of a host's kinds: a value the host passes on, never global. Throws on an empty kind or one given twice. */
export function createSpaceRegistry(options: CreateSpaceRegistryOptions): SpaceRegistry {
  const { layout, spaces = [] } = options;
  const drivers: Map<string, AnySpaceDriver> = new Map<string, AnySpaceDriver>();
  for (const driver of [layout as AnySpaceDriver, ...spaces]) {
    if (driver.kind.length === 0 || drivers.has(driver.kind)) {
      throw new Error(`createSpaceRegistry: the kind "${driver.kind}" is ${driver.kind.length === 0 ? "empty" : "given twice"}`);
    }
    drivers.set(driver.kind, driver);
  }
  return {
    layout,
    kinds: [...drivers.keys()],
    get: (kind: string): AnySpaceDriver | null => drivers.get(kind) ?? null,
  };
}
