import {
  MASTER_DATA_AREA_LABELS,
  MASTER_DATA_AREAS,
  type MasterDataArea,
  type MasterDataExportFormat,
  type MasterDataPersonalMode,
  type MasterDataTable,
  type MasterDataTableDto,
} from "@supershop/shared";

/** ADM-03: the master tables of one area, in the order the workbook writes them. */
export interface MasterDataAreaGroup {
  readonly area: MasterDataArea;
  readonly label: string;
  readonly tables: readonly MasterDataTableDto[];
}

/** The tables grouped by area, areas in the catalogue's order; empty areas are left out. */
export function groupByArea(tables: readonly MasterDataTableDto[]): MasterDataAreaGroup[] {
  return MASTER_DATA_AREAS.map((area) => ({
    area,
    label: MASTER_DATA_AREA_LABELS[area],
    tables: tables.filter((table) => table.area === area),
  })).filter((group) => group.tables.length > 0);
}

/** Whether every, some or none of the area's tables are picked (for the area's checkbox). */
export function areaPicked(
  group: MasterDataAreaGroup,
  picked: ReadonlySet<MasterDataTable>,
): boolean | "indeterminate" {
  const count = group.tables.filter((table) => picked.has(table.key)).length;
  if (count === 0) return false;
  return count === group.tables.length ? true : "indeterminate";
}

/** The pick with the area's tables all added (or all taken out when `on` is false). */
export function withArea(
  picked: ReadonlySet<MasterDataTable>,
  group: MasterDataAreaGroup,
  on: boolean,
): Set<MasterDataTable> {
  const areaKeys = new Set<MasterDataTable>(group.tables.map((table) => table.key));
  const others = [...picked].filter((key) => !areaKeys.has(key));
  return new Set(on ? [...others, ...areaKeys] : others);
}

/** "12 tables · 4,512 rows" for the picked tables. */
export function pickSummary(
  tables: readonly MasterDataTableDto[],
  picked: ReadonlySet<MasterDataTable>,
): string {
  const chosen = tables.filter((table) => picked.has(table.key));
  const rows = chosen.reduce((sum, table) => sum + table.rows, 0);
  const tableWord = tables.length === 1 ? "table" : "tables";
  const rowWord = rows === 1 ? "row" : "rows";
  return `${chosen.length.toLocaleString("en-US")} of ${tables.length.toLocaleString("en-US")} ${tableWord} · ${rows.toLocaleString("en-US")} ${rowWord}`;
}

/** Why the export cannot start yet, or null. The API checks the same (D-230). */
export function exportProblem(
  picked: ReadonlySet<MasterDataTable>,
  format: MasterDataExportFormat,
): string | null {
  if (picked.size === 0) return "Choose at least one table";
  if (format === "csv" && picked.size !== 1) {
    return "A CSV file holds one table; choose exactly one, or export a workbook";
  }
  return null;
}

/**
 * The download's query. Every table in a workbook leaves `tables` out (the API's default), so
 * a table added to the catalogue later is in the file too; otherwise the picked keys in the
 * catalogue's order.
 */
export function exportQuery(
  tables: readonly MasterDataTableDto[],
  picked: ReadonlySet<MasterDataTable>,
  format: MasterDataExportFormat,
  personal: MasterDataPersonalMode,
): Record<string, string> {
  const everything = format === "xlsx" && tables.every((table) => picked.has(table.key));
  const keys = tables.filter((table) => picked.has(table.key)).map((table) => table.key);
  return {
    format,
    personal,
    ...(everything ? {} : { tables: keys.join(",") }),
  };
}

/** The file name used when the server sends none: `master-data-2026-12-09.xlsx`, `products.csv`. */
export function fallbackFileName(
  format: MasterDataExportFormat,
  picked: ReadonlySet<MasterDataTable>,
  today: string,
): string {
  const [only] = [...picked];
  return format === "csv" && only ? `${only}.csv` : `master-data-${today}.xlsx`;
}
