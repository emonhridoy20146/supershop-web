"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/misc";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/cn";
import type { BulkAction } from "./bulk-actions";

// Code-split (05 §11): the column menu and the bulk-action bar load when they are first used.
const ColumnsMenu = lazy(async () => ({ default: (await import("./columns-menu")).ColumnsMenu }));
const BulkActionBar = lazy(async () => ({
  default: (await import("./bulk-actions")).BulkActionBar as ComponentType<{
    rows: readonly unknown[];
    actions: readonly BulkAction<unknown>[];
    onClear: () => void;
  }>,
}));

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the generics must match TanStack's declaration
  interface ColumnMeta<TData, TValue> {
    /** Column title in the column menu and the CSV header. */
    label?: string;
    align?: "left" | "right";
    /** API field to sort by; omit for unsortable columns. */
    sortField?: string;
    /** Hidden below 1024 px (05 §5: priority columns on tablets). */
    lowPriority?: boolean;
    /** The value written to CSV exports. */
    csv?: (row: TData) => string | number | boolean | null | undefined;
  }
}

export interface DataTableProps<T> {
  /** Stable screen key for column preferences and saved views. */
  readonly screen: string;
  readonly columns: ColumnDef<T>[];
  readonly rows: readonly T[] | undefined;
  readonly total: number | undefined;
  readonly loading: boolean;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly page: number;
  readonly pageSize: number;
  readonly sort: string;
  readonly onPageChange: (page: number) => void;
  readonly onPageSizeChange: (pageSize: number) => void;
  readonly onSortChange: (sort: string) => void;
  readonly getRowId: (row: T) => string;
  readonly onOpen?: (row: T) => void;
  /** Phone layout: one card per row with the key fields (05 §5). */
  readonly renderCard: (row: T) => ReactNode;
  readonly empty: ReactNode;
  readonly bulkActions?: readonly BulkAction<T>[];
  /** Every row matching the current filters, for CSV export. */
  readonly exportRows?: () => Promise<readonly T[]>;
  readonly exportName?: string;
  readonly toolbar?: ReactNode;
  readonly hiddenColumns?: VisibilityState;
  readonly onHiddenColumnsChange?: (state: VisibilityState) => void;
  readonly caption: string;
}

function sortIcon(sort: string, field: string) {
  if (sort === field) return <ArrowUp className="size-3.5" aria-hidden />;
  if (sort === `-${field}`) return <ArrowDown className="size-3.5" aria-hidden />;
  return <ArrowUpDown className="size-3.5 opacity-40" aria-hidden />;
}

/** A click on a link, button or field inside a row is the control's, not the row's. */
function fromControl(event: { target: EventTarget; currentTarget: Element }): boolean {
  const control =
    event.target instanceof Element
      ? event.target.closest("a,button,input,select,textarea,label,[role=checkbox]")
      : null;
  return control !== null && event.currentTarget.contains(control);
}

/**
 * The one table for every list (05 §6): server-side paging and sorting from URL state, column
 * visibility, selection with bulk actions, CSV export, skeleton rows, empty and error states, and
 * a card list on phones. Rows are reachable with ↑/↓ and open with Enter.
 */
export function DataTable<T>(props: DataTableProps<T>) {
  const {
    columns,
    rows,
    total,
    loading,
    error,
    page,
    pageSize,
    sort,
    getRowId,
    onOpen,
    bulkActions = [],
  } = props;
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [localHidden, setLocalHidden] = useState<VisibilityState>({});
  const hidden = props.hiddenColumns ?? localHidden;
  const setHidden = props.onHiddenColumnsChange ?? setLocalHidden;
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => setSelection({}), [page, pageSize, sort, rows]);

  const allColumns = useMemo<ColumnDef<T>[]>(() => {
    if (bulkActions.length === 0) return columns;
    return [
      {
        id: "select",
        enableHiding: false,
        header: ({ table }) => (
          <Checkbox
            aria-label="Select all rows on this page"
            checked={
              table.getIsAllPageRowsSelected()
                ? true
                : table.getIsSomePageRowsSelected()
                  ? "indeterminate"
                  : false
            }
            onCheckedChange={(value) => table.toggleAllPageRowsSelected(value === true)}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            aria-label="Select row"
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(value === true)}
            onClick={(event) => event.stopPropagation()}
          />
        ),
      },
      ...columns,
    ];
  }, [bulkActions.length, columns]);

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table 8 (allow-listed) returns unmemoizable functions; the compiler skips this component
  const table = useReactTable({
    data: (rows ?? []) as T[],
    columns: allColumns,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    enableRowSelection: bulkActions.length > 0,
    state: { rowSelection: selection, columnVisibility: hidden },
    onRowSelectionChange: setSelection,
    onColumnVisibilityChange: (updater) =>
      setHidden(typeof updater === "function" ? updater(hidden) : updater),
  });

  const selectedRows = table.getSelectedRowModel().rows.map((row) => row.original);
  const [columnsOpen, setColumnsOpen] = useState(false);
  // Once a row has been selected the bar stays, so its progress and result summary are kept.
  const [bulkUsed, setBulkUsed] = useState(false);
  useEffect(() => {
    if (selectedRows.length > 0) setBulkUsed(true);
  }, [selectedRows.length]);
  const pages = total === undefined ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total ?? 0);
  const visibleColumns = table.getVisibleLeafColumns();

  const onRowKey = (event: KeyboardEvent<HTMLTableRowElement>, row: T) => {
    // Keys on a link, button or field inside the row are theirs (Enter follows the link).
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" && onOpen) {
      event.preventDefault();
      onOpen(row);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const sibling =
        event.key === "ArrowDown"
          ? event.currentTarget.nextElementSibling
          : event.currentTarget.previousElementSibling;
      if (sibling instanceof HTMLElement) sibling.focus();
    }
  };

  const exportCsv = async () => {
    if (!props.exportRows) return;
    setExporting(true);
    try {
      // The CSV writer loads on the first export, not with every list.
      const [all, { exportTable }] = await Promise.all([
        props.exportRows(),
        import("./export-table"),
      ]);
      exportTable(`${props.exportName ?? props.screen}.csv`, all, columns, props.total);
    } catch (exportError) {
      toast.error(exportError instanceof Error ? exportError.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Below lg the filter bar's controls and these actions share one wrapping row (D-278 O1;
          the rule is in globals.css). */}
      <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap lg:items-start">
        <div data-slot="table-toolbar" className="min-w-0 flex-1">
          {props.toolbar}
        </div>
        <div className="flex items-center gap-2" data-print="hide">
          {props.exportRows ? (
            <Button
              variant="outline"
              onClick={() => void exportCsv()}
              disabled={exporting || !total}
              aria-busy={exporting}
            >
              <Download aria-hidden />
              <span className="max-sm:sr-only">{exporting ? "Exporting…" : "Export CSV"}</span>
            </Button>
          ) : null}
          <DropdownMenu open={columnsOpen} onOpenChange={setColumnsOpen}>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="hidden md:inline-flex">
                <Columns3 aria-hidden />
                Columns
              </Button>
            </DropdownMenuTrigger>
            {columnsOpen ? (
              <Suspense fallback={null}>
                <ColumnsMenu
                  columns={table
                    .getAllLeafColumns()
                    .filter((column) => column.getCanHide())
                    .map((column) => ({
                      id: column.id,
                      label: column.columnDef.meta?.label ?? column.id,
                      visible: column.getIsVisible(),
                      toggle: (show: boolean) => column.toggleVisibility(show),
                    }))}
                />
              </Suspense>
            ) : null}
          </DropdownMenu>
        </div>
      </div>

      {bulkActions.length > 0 && (bulkUsed || selectedRows.length > 0) ? (
        <Suspense fallback={null}>
          <BulkActionBar
            rows={selectedRows}
            actions={bulkActions as readonly BulkAction<unknown>[]}
            onClear={() => setSelection({})}
          />
        </Suspense>
      ) : null}

      {error ? (
        <div className="rounded-lg border">
          <ErrorState error={error} onRetry={props.onRetry} />
        </div>
      ) : (
        <>
          <div className="hidden max-h-(--table-max-height) overflow-auto rounded-lg border md:block">
            <Table className="[&_tr>*:first-child]:sticky [&_tr>*:first-child]:left-0 [&_tr>*:first-child]:bg-card">
              <caption className="sr-only">{props.caption}</caption>
              <TableHeader className="sticky top-0 z-10 bg-card">
                {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id} className="hover:bg-transparent">
                    {group.headers.map((header) => {
                      const meta = header.column.columnDef.meta;
                      const field = meta?.sortField;
                      return (
                        <TableHead
                          key={header.id}
                          aria-sort={
                            field
                              ? sort === field
                                ? "ascending"
                                : sort === `-${field}`
                                  ? "descending"
                                  : "none"
                              : undefined
                          }
                          className={cn(
                            meta?.align === "right" && "text-right",
                            meta?.lowPriority && "hidden lg:table-cell",
                          )}
                        >
                          {field ? (
                            <button
                              type="button"
                              className={cn(
                                "inline-flex items-center gap-1 hover:text-foreground",
                                meta?.align === "right" && "flex-row-reverse",
                              )}
                              onClick={() =>
                                props.onSortChange(sort === field ? `-${field}` : field)
                              }
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {sortIcon(sort, field)}
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </TableHead>
                      );
                    })}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody ref={bodyRef}>
                {loading
                  ? Array.from({ length: Math.min(pageSize, 8) }, (_, index) => (
                      <TableRow key={`skeleton-${index}`} aria-hidden>
                        {visibleColumns.map((column) => (
                          <TableCell
                            key={column.id}
                            className={cn(
                              column.columnDef.meta?.lowPriority && "hidden lg:table-cell",
                            )}
                          >
                            <Skeleton className="h-5 w-full max-w-40" />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  : table.getRowModel().rows.map((row) => (
                      <TableRow
                        key={row.id}
                        tabIndex={0}
                        data-state={row.getIsSelected() ? "selected" : undefined}
                        className={cn(
                          "outline-none focus-visible:bg-accent",
                          onOpen && "cursor-pointer",
                        )}
                        onClick={(event) => {
                          if (!fromControl(event)) onOpen?.(row.original);
                        }}
                        onKeyDown={(event) => onRowKey(event, row.original)}
                      >
                        {row.getVisibleCells().map((cell) => {
                          const meta = cell.column.columnDef.meta;
                          return (
                            <TableCell
                              key={cell.id}
                              className={cn(
                                meta?.align === "right" && "text-right tabular-nums",
                                meta?.lowPriority && "hidden lg:table-cell",
                              )}
                            >
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    ))}
              </TableBody>
            </Table>
            {!loading && rows?.length === 0 ? props.empty : null}
          </div>

          <ul className="flex flex-col gap-2 md:hidden" aria-label={props.caption}>
            {loading
              ? Array.from({ length: 4 }, (_, index) => (
                  <li key={index}>
                    <Skeleton className="h-24 w-full" />
                  </li>
                ))
              : (rows ?? []).map((row) => (
                  <li key={getRowId(row)}>
                    {onOpen ? (
                      <button
                        type="button"
                        className="w-full rounded-lg border bg-card p-4 text-left hover:bg-muted/50"
                        onClick={() => onOpen(row)}
                      >
                        {props.renderCard(row)}
                      </button>
                    ) : (
                      // Cards without onOpen hold their own links and buttons; a button may not nest them.
                      <div className="w-full rounded-lg border bg-card p-4 text-left">
                        {props.renderCard(row)}
                      </div>
                    )}
                  </li>
                ))}
            {!loading && rows?.length === 0 ? (
              <li className="rounded-lg border">{props.empty}</li>
            ) : null}
          </ul>
        </>
      )}

      <div
        className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"
        data-print="hide"
      >
        <span className="tabular-nums" aria-live="polite">
          {total === undefined ? "Loading…" : total === 0 ? "No rows" : `${from}–${to} of ${total}`}
        </span>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline">Rows per page</span>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => props.onPageSizeChange(Number(value))}
          >
            <SelectTrigger className="w-20" aria-label="Rows per page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[25, 50, 100].map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon"
            onClick={() => props.onPageChange(page - 1)}
            disabled={page <= 1 || loading}
            aria-label="Previous page"
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span className="min-w-16 text-center tabular-nums">
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            size="icon"
            onClick={() => props.onPageChange(page + 1)}
            disabled={page >= pages || loading}
            aria-label="Next page"
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}
