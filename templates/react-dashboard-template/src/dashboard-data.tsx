import { createContext, useContext, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { createSimulation, type Snapshot } from "./data";
import { useTicker } from "./lib/ticker";

// The panes are plain React elements held in the tile list, so they cannot take
// the data as props from App. They read it from this context instead.

const DataContext = createContext<Snapshot | null>(null);

/** Steps the simulated data every 2 seconds while `live`. */
export function DashboardDataProvider({ live, children }: { readonly live: boolean; readonly children: ReactNode }): ReactElement {
  const [simulation] = useState(() => createSimulation());
  const tick = useTicker(2_000, live);
  const snapshot = useMemo(() => simulation.advanceTo(tick), [simulation, tick]);
  return <DataContext.Provider value={snapshot}>{children}</DataContext.Provider>;
}

export function useDashboardData(): Snapshot {
  const snapshot = useContext(DataContext);
  if (!snapshot) throw new Error("useDashboardData must be used inside DashboardDataProvider");
  return snapshot;
}
