import type { ReactElement } from "react";
import { ALERTS, type Alert } from "../data";

const SEVERITY: Record<Alert["severity"], { label: string; badge: string }> = {
  critical: { label: "Critical", badge: "border-bad/50 bg-bad/10 text-bad" },
  warning: { label: "Warning", badge: "border-warn/50 bg-warn/10 text-warn" },
  info: { label: "Info", badge: "border-line-strong bg-panel-2 text-muted" },
};

const STATE: Record<Alert["state"], string> = { open: "Open", acknowledged: "Acknowledged", resolved: "Resolved" };

export function AlertsPane(): ReactElement {
  return (
    <ul className="h-full divide-y divide-line/70 overflow-y-auto">
      {ALERTS.map((alert) => (
        <li key={alert.id} className="space-y-1 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className={`rounded border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${SEVERITY[alert.severity].badge}`}>{SEVERITY[alert.severity].label}</span>
            <span className="truncate text-xs font-medium">{alert.title}</span>
          </div>
          <p className="text-xs text-muted">{alert.detail}</p>
          <p className="text-[11px] text-muted">
            {STATE[alert.state]} · {alert.since}
          </p>
        </li>
      ))}
    </ul>
  );
}
