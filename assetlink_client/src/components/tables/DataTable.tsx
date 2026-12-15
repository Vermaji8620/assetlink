"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  columnVisibilityFeature, createPaginatedRowModel, createSortedRowModel, flexRender, rowPaginationFeature, rowSelectionFeature,
  rowSortingFeature, sortFn_alphanumeric, sortFn_basic, sortFn_datetime, sortFn_text, tableFeatures, useTable,
  type ColumnDef, type ColumnVisibilityState, type RowSelectionState, type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from "@/components/icons";
import { cn } from "@/utils/format";
import { Select } from "@/components/ui";

/** Stable, explicitly registered feature set shared by every table in the app (TanStack Table v9). */
export const tableFeatureSet = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  columnVisibilityFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic, text: sortFn_text, datetime: sortFn_datetime },
});
export type AppTableFeatures = typeof tableFeatureSet;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AppColumnDef<T extends Record<string, any>> = ColumnDef<AppTableFeatures, T, any>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface DataTableProps<T extends Record<string, any>> {
  data: T[];
  columns: AppColumnDef<T>[];
  getRowId?: (row: T) => string;
  onRowClick?: (row: T) => void;
  selectable?: boolean;
  onSelectionChange?: (ids: string[]) => void;
  columnVisibility?: ColumnVisibilityState;
  pageSize?: number;
  empty?: ReactNode;
  initialSort?: SortingState;
  footer?: ReactNode;
  caption?: string;
  resetKey?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function DataTable<T extends Record<string, any>>({ data, columns, getRowId, onRowClick, selectable, onSelectionChange, columnVisibility, pageSize = 10, empty, initialSort = [], footer, caption, resetKey }: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSort);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize });
  const scrollRef = useRef<HTMLDivElement>(null);

  const allColumns: AppColumnDef<T>[] = selectable
    ? [
        {
          id: "_select",
          enableSorting: false,
          header: ({ table }) => (
            <input type="checkbox" aria-label="Select all rows on this page" className="h-4 w-4 accent-brand-500 cursor-pointer"
              checked={table.getIsAllPageRowsSelected()} ref={(el) => { if (el) el.indeterminate = table.getIsSomePageRowsSelected(); }}
              onChange={table.getToggleAllPageRowsSelectedHandler()} onClick={(e) => e.stopPropagation()} />
          ),
          cell: ({ row }) => (
            <input type="checkbox" aria-label={`Select row ${row.id}`} className="h-4 w-4 accent-brand-500 cursor-pointer" checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} onClick={(e) => e.stopPropagation()} />
          ),
        },
        ...columns,
      ]
    : columns;

  const table = useTable({
    features: tableFeatureSet,
    data,
    columns: allColumns,
    state: { sorting, rowSelection, pagination, columnVisibility: columnVisibility ?? {} },
    getRowId: getRowId ? (row: T) => getRowId(row) : undefined,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onPaginationChange: setPagination,
    enableRowSelection: !!selectable,
    autoResetPageIndex: false,
  });

  useEffect(() => { onSelectionChange?.(Object.keys(rowSelection).filter((k) => rowSelection[k])); }, [rowSelection]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPagination((p) => ({ ...p, pageIndex: 0 })); }, [resetKey, data.length]);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [pagination.pageIndex, pagination.pageSize, resetKey, sorting]);

  const rows = table.getRowModel().rows;
  const total = data.length;
  const from = total === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
  const to = Math.min(total, (pagination.pageIndex + 1) * pagination.pageSize);

  return (
    <div>
      <div ref={scrollRef} className="table-scroll max-h-[min(65dvh,36rem)] focus-visible:ring-inset" role="region" aria-label={caption ?? "Table"} tabIndex={0}>
        <table className="w-full border-separate border-spacing-0">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => {
                  const sortable = h.column.getCanSort();
                  const dir = h.column.getIsSorted();
                  const align = (h.column.columnDef.meta as { align?: string } | undefined)?.align === "right";
                  return (
                    <th key={h.id} className={cn("th", align && "text-right", h.column.id === "_select" && "w-10 pr-0")} aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined}>
                      {h.isPlaceholder ? null : sortable ? (
                        <button type="button" onClick={h.column.getToggleSortingHandler()} className={cn("inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink-900", align && "flex-row-reverse")}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {dir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : dir === "desc" ? <ArrowDown className="h-3.5 w-3.5" /> : <ChevronsUpDown className="h-3.5 w-3.5 opacity-40" />}
                        </button>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} onClick={onRowClick ? () => onRowClick(r.original) : undefined}
                className={cn("group transition-colors", onRowClick && "cursor-pointer hover:bg-brand-50/40", r.getIsSelected() && "bg-brand-50/60")}>
                {r.getVisibleCells().map((c) => {
                  const align = (c.column.columnDef.meta as { align?: string } | undefined)?.align === "right";
                  return <td key={c.id} className={cn("td", align && "text-right tabular", c.column.id === "_select" && "w-10 pr-0")}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>;
                })}
              </tr>
            ))}
          </tbody>
          {footer}
        </table>
      </div>
      {total === 0 && empty}
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px] text-ink-500">
          <div className="flex items-center gap-2">
            <span>Rows per page</span>
            <div className="w-[76px]">
              <Select aria-label="Rows per page" className="h-8 text-[13px]" value={pagination.pageSize} onChange={(e) => setPagination({ pageIndex: 0, pageSize: Number(e.target.value) })}>
                {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="tabular">{from}–{to} of {total}</span>
            <div className="flex gap-1">
              <button type="button" aria-label="Previous page" className="grid h-8 w-8 place-items-center rounded-full border border-line hover:bg-canvas disabled:opacity-40" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft className="h-4 w-4" /></button>
              <button type="button" aria-label="Next page" className="grid h-8 w-8 place-items-center rounded-full border border-line hover:bg-canvas disabled:opacity-40" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
