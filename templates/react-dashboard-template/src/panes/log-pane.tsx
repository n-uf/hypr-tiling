import { useEffect, useRef, type ReactElement } from "react";
import { useDashboardData } from "../dashboard-data";
import type { LogLevel } from "../data";

const LEVEL: Record<LogLevel, { label: string; text: string }> = {
  info: { label: "INFO ", text: "text-muted" },
  warn: { label: "WARN ", text: "text-warn" },
  error: { label: "ERROR", text: "text-bad" },
};

/** A scrolling log that sticks to the newest line unless you scroll up to read. */
export function LogPane(): ReactElement {
  const { logs } = useDashboardData();
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const element = scroller.current;
    if (element && pinned.current) element.scrollTop = element.scrollHeight;
  }, [logs]);

  return (
    <div
      ref={scroller}
      onScroll={(event) => {
        const element = event.currentTarget;
        pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
      }}
      role="log"
      aria-label="Live log (sample data)"
      className="h-full overflow-auto px-3 py-2 font-mono text-[11px] leading-5"
    >
      {logs.map((line) => (
        <div key={line.id} className="flex gap-2 whitespace-nowrap">
          <span className="text-muted">{line.time}</span>
          <span className={`font-semibold ${LEVEL[line.level].text}`}>{LEVEL[line.level].label}</span>
          <span className="w-12 shrink-0 text-muted">{line.source}</span>
          <span>{line.message}</span>
        </div>
      ))}
    </div>
  );
}
