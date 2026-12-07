"use client";

import {
  paisa,
  type AnalyticsDimension,
  type AnalyticsKeyDto,
  type AnalyticsResultDto,
  type ReportColumnKind,
} from "@supershop/shared";
import { ArrowDown, ArrowUp, Filter } from "lucide-react";
import { useState } from "react";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCell } from "@/features/reports/report-cells";
import { SelectControl } from "@/features/settings/form-controls";
import { cn } from "@/lib/cn";
import {
  barsOf,
  canNarrow,
  CROSS_TAB_DIMENSIONS,
  crossTab,
  type Workspace,
  type WorkspaceSort,
} from "./workspace-model";

type Measure = AnalyticsResultDto["measures"][number];
type Row = AnalyticsResultDto["rows"][number];

/** A figure as the screen shows it: money through <Money>, the rest as the report cells do. */
export function MeasureValue({ kind, value }: { kind: ReportColumnKind; value: number | null }) {
  if (kind === "money" && value !== null) return <Money value={paisa(value)} />;
  return <>{formatCell(kind, value)}</>;
}

function SortIcon({ sort, column }: { sort: WorkspaceSort | null; column: string }) {
  if (sort?.key !== column) return null;
  return sort.direction === "asc" ? (
    <ArrowUp className="size-3.5" aria-hidden />
  ) : (
    <ArrowDown className="size-3.5" aria-hidden />
  );
}

function ariaSort(sort: WorkspaceSort | null, column: string) {
  if (sort?.key !== column) return "none" as const;
  return sort.direction === "asc" ? ("ascending" as const) : ("descending" as const);
}

function SortHeader({
  column,
  label,
  sort,
  onSort,
  numeric,
}: {
  column: string;
  label: string;
  sort: WorkspaceSort | null;
  onSort: (key: string) => void;
  numeric: boolean;
}) {
  return (
    <TableHead aria-sort={ariaSort(sort, column)} className={cn(numeric && "text-right")}>
      <Button
        variant="ghost"
        size="sm"
        className={cn("-mx-2 gap-1 px-2", numeric && "ml-auto flex")}
        onClick={() => onSort(column)}
      >
        {label}
        <SortIcon sort={sort} column={column} />
      </Button>
    </TableHead>
  );
}

/** A dimension value with "only this" beside it (the value becomes a filter). */
function KeyCell({
  dimension,
  value,
  onNarrow,
}: {
  dimension: AnalyticsDimension;
  value: AnalyticsKeyDto | undefined;
  onNarrow: (dimension: AnalyticsDimension, key: AnalyticsKeyDto) => void;
}) {
  return (
    <span className="flex items-center gap-1">
      <span className="min-w-0 truncate">{value?.label ?? "—"}</span>
      {canNarrow(value) ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0 text-muted-foreground"
          aria-label={`Only ${value.label}`}
          title={`Only ${value.label}`}
          onClick={() => onNarrow(dimension, value)}
        >
          <Filter aria-hidden />
        </Button>
      ) : null}
    </span>
  );
}

interface ViewProps {
  readonly result: AnalyticsResultDto;
  readonly workspace: Workspace;
  readonly onSort: (key: string) => void;
  readonly onNarrow: (dimension: AnalyticsDimension, key: AnalyticsKeyDto) => void;
}

function rowKey(row: Row, dimensions: readonly AnalyticsDimension[], index: number): string {
  return `${index}:${dimensions.map((dimension) => row.keys[dimension]?.id ?? "").join("|")}`;
}

function ResultTable({ result, workspace, onSort, onNarrow }: ViewProps) {
  const dimensions = result.dimensions.map((dimension) => dimension.key);
  return (
    <div className="hidden sm:block">
      <Table>
        <caption className="sr-only">Results, one row per {dimensionsCaption(result)}</caption>
        <TableHeader>
          <TableRow>
            {result.dimensions.map((dimension) => (
              <SortHeader
                key={dimension.key}
                column={dimension.key}
                label={dimension.label}
                sort={workspace.sort}
                onSort={onSort}
                numeric={false}
              />
            ))}
            {result.measures.map((measure) => (
              <SortHeader
                key={measure.key}
                column={measure.key}
                label={measure.label}
                sort={workspace.sort}
                onSort={onSort}
                numeric
              />
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {result.rows.map((row, index) => (
            <TableRow key={rowKey(row, dimensions, index)}>
              {dimensions.map((dimension) => (
                <TableCell key={dimension} className="max-w-64">
                  <KeyCell dimension={dimension} value={row.keys[dimension]} onNarrow={onNarrow} />
                </TableCell>
              ))}
              {result.measures.map((measure) => (
                <TableCell key={measure.key} className="text-right tabular-nums">
                  <MeasureValue kind={measure.kind} value={row.values[measure.key] ?? null} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
        <tfoot className="border-t-2 font-semibold">
          <TableRow>
            <TableCell colSpan={Math.max(1, dimensions.length)}>Total</TableCell>
            {result.measures.map((measure) => (
              <TableCell key={measure.key} className="text-right tabular-nums">
                <MeasureValue kind={measure.kind} value={result.totals[measure.key] ?? null} />
              </TableCell>
            ))}
          </TableRow>
        </tfoot>
      </Table>
    </div>
  );
}

function dimensionsCaption(result: AnalyticsResultDto): string {
  if (result.dimensions.length === 0) return "the whole period";
  return result.dimensions.map((dimension) => dimension.label.toLowerCase()).join(" and ");
}

function MeasureList({
  measures,
  values,
}: {
  measures: readonly Measure[];
  values: Readonly<Record<string, number | null>>;
}) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
      {measures.map((measure) => (
        <div key={measure.key} className="contents">
          <dt className="text-muted-foreground">{measure.label}</dt>
          <dd className="text-right tabular-nums">
            <MeasureValue kind={measure.kind} value={values[measure.key] ?? null} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Phones: one card per row, its values as a list. */
function ResultCards({ result, onNarrow }: ViewProps) {
  const dimensions = result.dimensions.map((dimension) => dimension.key);
  return (
    <ul className="flex flex-col gap-2 sm:hidden" aria-label="Results">
      {result.rows.map((row, index) => (
        <li key={rowKey(row, dimensions, index)} className="rounded-md border p-3">
          <div className="mb-2 flex flex-col gap-0.5 font-medium">
            {dimensions.length === 0 ? "Whole period" : null}
            {dimensions.map((dimension) => (
              <KeyCell
                key={dimension}
                dimension={dimension}
                value={row.keys[dimension]}
                onNarrow={onNarrow}
              />
            ))}
          </div>
          <MeasureList measures={result.measures} values={row.values} />
        </li>
      ))}
      <li className="rounded-md border border-primary/40 bg-primary/5 p-3">
        <p className="mb-2 font-semibold">Total</p>
        <MeasureList measures={result.measures} values={result.totals} />
      </li>
    </ul>
  );
}

function MeasureChoice({
  id,
  result,
  value,
  onChange,
}: {
  id: string;
  result: AnalyticsResultDto;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="w-full sm:w-72">
      <SelectControl
        id={id}
        ariaLabel="Measure to show"
        value={value}
        onChange={onChange}
        placeholder="Choose a measure"
        options={result.measures.map((measure) => ({ value: measure.key, label: measure.label }))}
      />
    </div>
  );
}

function CrossTabView({ result, measure }: { result: AnalyticsResultDto; measure: Measure }) {
  const table = crossTab(result, measure.key);
  const [down, across] = result.dimensions;
  if (!table || !down || !across) return null;
  return (
    <Table>
      <caption className="sr-only">
        {measure.label} by {down.label.toLowerCase()} down and {across.label.toLowerCase()} across
      </caption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">
            {down.label} / {across.label}
          </TableHead>
          {table.columns.map((column) => (
            <TableHead key={`${column.id}-${column.label}`} scope="col" className="text-right">
              {column.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {table.rows.map((row) => (
          <TableRow key={`${row.id}-${row.label}`}>
            <TableHead scope="row" className="font-medium">
              {row.label}
            </TableHead>
            {table.columns.map((column) => (
              <TableCell key={`${column.id}-${column.label}`} className="text-right tabular-nums">
                <MeasureValue kind={measure.kind} value={table.value(row, column)} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** The top rows of one measure as horizontal bars; the figures are written beside each bar. */
function BarChart({ result, measure }: { result: AnalyticsResultDto; measure: Measure }) {
  const bars = barsOf(result, measure.key);
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm text-muted-foreground">
        {measure.label}, the first {bars.length} rows in the current order
      </figcaption>
      <ol className="flex flex-col gap-2">
        {bars.map((bar, index) => (
          <li
            key={`${index}-${bar.label}`}
            className="grid grid-cols-1 gap-1 sm:grid-cols-[minmax(0,14rem)_1fr] sm:items-center sm:gap-3"
          >
            <span className="truncate text-sm">{bar.label}</span>
            <span className="flex items-center gap-2">
              <span className="h-5 flex-1 rounded-sm bg-chart-grid">
                <span
                  className={cn(
                    "block h-full rounded-sm",
                    bar.value < 0 ? "bg-destructive" : "bg-chart-1",
                  )}
                  // A dynamic chart size: the one place an inline style is allowed (05 §1).
                  style={{ width: `${bar.percent}%` }}
                />
              </span>
              <span className="w-32 shrink-0 text-right text-sm tabular-nums">
                <MeasureValue kind={measure.kind} value={bar.value} />
              </span>
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/** The answer as a table, a cross-tab (two dimensions) or a bar chart. */
export function ResultsView(props: ViewProps) {
  const { result } = props;
  const [chosen, setChosen] = useState("");
  const measure = result.measures.find((item) => item.key === chosen) ?? result.measures[0] ?? null;
  const canPivot = result.dimensions.length === CROSS_TAB_DIMENSIONS;
  return (
    <Tabs defaultValue="table" className="flex flex-col gap-3">
      <TabsList aria-label="Show the results as">
        <TabsTrigger value="table">Table</TabsTrigger>
        {canPivot ? <TabsTrigger value="pivot">Cross-tab</TabsTrigger> : null}
        {result.dimensions.length > 0 ? <TabsTrigger value="chart">Chart</TabsTrigger> : null}
      </TabsList>
      <TabsContent value="table">
        <ResultTable {...props} />
        <ResultCards {...props} />
      </TabsContent>
      {canPivot && measure ? (
        <TabsContent value="pivot" className="flex flex-col gap-3">
          <MeasureChoice
            id="pivot-measure"
            result={result}
            value={measure.key}
            onChange={setChosen}
          />
          <CrossTabView result={result} measure={measure} />
        </TabsContent>
      ) : null}
      {measure ? (
        <TabsContent value="chart" className="flex flex-col gap-3">
          <MeasureChoice
            id="chart-measure"
            result={result}
            value={measure.key}
            onChange={setChosen}
          />
          <BarChart result={result} measure={measure} />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}
