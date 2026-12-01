import type { ReactElement } from "react";
import { useDashboardData } from "../dashboard-data";
import type { EventRow, EventStatus } from "../data";
import { DataTable, type Column } from "../lib/data-table";

const STATUS: Record<EventStatus, { label: string; dot: string }> = {
  ok: { label: "OK", dot: "bg-good" },
  pending: { label: "Pending", dot: "bg-warn" },
  failed: { label: "Failed", dot: "bg-bad" },
};

const COLUMNS: ReadonlyArray<Column<EventRow>> = [
  { key: "time", header: "Time (UTC)", sortValue: (row) => row.id, render: (row) => <span className="text-muted">{row.time}</span> },
  { key: "type", header: "Event", sortValue: (row) => row.type, render: (row) => <span className="capitalize">{row.type}</span> },
  { key: "user", header: "User", sortValue: (row) => row.user, render: (row) => <span className="font-mono text-[11px] text-muted">{row.user}</span> },
  { key: "page", header: "Page", sortValue: (row) => row.page },
  {
    key: "value",
    header: "Value",
    align: "right",
    sortValue: (row) => row.value ?? 0,
    render: (row) => (row.value === null ? <span className="text-muted">-</span> : `${row.value < 0 ? "-" : ""}$${Math.abs(row.value)}`),
  },
  {
    key: "status",
    header: "Status",
    sortValue: (row) => row.status,
    render: (row) => (
      <span className="inline-flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${STATUS[row.status].dot}`} aria-hidden="true" />
        {STATUS[row.status].label}
      </span>
    ),
  },
];

export function EventsPane(): ReactElement {
  const { events } = useDashboardData();
  return <DataTable columns={COLUMNS} rows={events} rowKey={(row) => String(row.id)} initialSort={{ key: "time", direction: "desc" }} caption="Recent events (sample data)" />;
}
