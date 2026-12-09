/**
 * Writes a list's rows to CSV and says what it did. Loaded on the first export, not with every
 * list.
 */
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { downloadText, toCsv } from "./csv";
import { exportedText } from "./export-text";

export function exportTable<T>(
  filename: string,
  rows: readonly T[],
  columns: readonly ColumnDef<T>[],
  total: number | undefined,
): void {
  const csvColumns = columns
    .filter((column) => column.meta?.csv)
    .map((column) => ({
      header: column.meta?.label ?? String(column.id),
      value: (row: T) => column.meta?.csv?.(row),
    }));
  downloadText(filename, toCsv(rows, csvColumns));
  const said = exportedText(rows.length, total);
  if (total !== undefined && rows.length < total) toast.warning(said);
  else toast.success(said);
}
