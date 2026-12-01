import { useMemo, useState, type ReactElement, type ReactNode } from "react";

export interface Column<Row> {
  readonly key: string;
  readonly header: string;
  readonly align?: "left" | "right";
  /** What a cell shows; defaults to the sort value. */
  readonly render?: (row: Row) => ReactNode;
  /** What the column sorts by. A column without one cannot be sorted. */
  readonly sortValue?: (row: Row) => string | number;
}

export interface Sort {
  readonly key: string;
  readonly direction: "asc" | "desc";
}

/**
 * A sortable table that fills its pane and scrolls inside it, with a sticky
 * header. Click a header to sort, click again to reverse.
 */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  initialSort,
  caption,
}: {
  readonly columns: ReadonlyArray<Column<Row>>;
  readonly rows: ReadonlyArray<Row>;
  readonly rowKey: (row: Row) => string;
  readonly initialSort?: Sort;
  /** Read by screen readers; not shown. */
  readonly caption: string;
}): ReactElement {
  const [sort, setSort] = useState<Sort | undefined>(initialSort);

  const sorted = useMemo(() => {
    const column = columns.find((candidate) => candidate.key === sort?.key);
    const valueOf = column?.sortValue;
    if (!sort || !valueOf) return rows;
    const factor = sort.direction === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const left = valueOf(a);
      const right = valueOf(b);
      if (typeof left === "number" && typeof right === "number") return (left - right) * factor;
      return String(left).localeCompare(String(right)) * factor;
    });
  }, [columns, rows, sort]);

  return (
    <div className="h-full overflow-auto">
      <table className="w-full border-collapse text-left text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10 bg-panel">
          <tr className="border-b border-line">
            {columns.map((column) => {
              const active = sort?.key === column.key;
              const ariaSort = active ? (sort.direction === "asc" ? "ascending" : "descending") : "none";
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={column.sortValue ? ariaSort : undefined}
                  className={`px-3 py-2 font-medium text-muted ${column.align === "right" ? "text-right" : ""}`}
                >
                  {column.sortValue ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSort(active && sort.direction === "asc" ? { key: column.key, direction: "desc" } : { key: column.key, direction: "asc" });
                      }}
                      className={`inline-flex items-center gap-1 rounded outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-accent/60 ${active ? "text-fg" : ""}`}
                    >
                      {column.header}
                      <span aria-hidden="true" className="w-2 text-[9px]">
                        {active ? (sort.direction === "asc" ? "▲" : "▼") : ""}
                      </span>
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={rowKey(row)} className="border-b border-line/60 last:border-0 hover:bg-panel-2">
              {columns.map((column) => (
                <td key={column.key} className={`px-3 py-1.5 tabular-nums ${column.align === "right" ? "text-right" : ""}`}>
                  {column.render ? column.render(row) : column.sortValue ? column.sortValue(row) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
