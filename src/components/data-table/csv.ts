/**
 * CSV export of list rows (05 §6a). Cells that a spreadsheet would run as a formula
 * (starting with = + - @, tab or carriage return) are prefixed with an apostrophe
 * (docs/06-security.md §4, formula injection).
 */
import { saveBlob } from "@/lib/download";
export interface CsvColumn<T> {
  readonly header: string;
  readonly value: (row: T) => string | number | boolean | null | undefined;
}

function cell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  // A plain signed number ("-5.00", a refund or a short drawer) is not a formula: keep it a number.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text) && !/^-\d+(\.\d+)?$/.test(text))
    text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  const lines = [columns.map((column) => cell(column.header)).join(",")];
  for (const row of rows) lines.push(columns.map((column) => cell(column.value(row))).join(","));
  // Byte-order mark so Excel opens UTF-8 (৳, names) correctly.
  return `﻿${lines.join("\r\n")}\r\n`;
}

export function downloadText(
  filename: string,
  text: string,
  type = "text/csv;charset=utf-8",
): void {
  saveBlob(filename, new Blob([text], { type }));
}
