"use client";

import { formatQty, milliQty, type ForecastRowDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Boxes, LineChart, Play } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/category-tree";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate, formatDateTime } from "@/lib/format";
import { FORECASTING, forecastKeys, useForecastDetail, useForecastRun } from "./forecast-api";
import {
  accuracyText,
  biasText,
  dayBars,
  dayReasons,
  FORECAST_DAY_CHOICES,
  hasHistory,
  historyBars,
  HISTORY_DAY_CHOICES,
  runsShort,
  totalMilli,
} from "./forecast-model";

export const FORECASTS = "/analytics/forecasts";

function qty(value: number): string {
  return formatQty(milliQty(value));
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "That did not work. Try again.";
}

function forecastHref(variantId: string, branchId: string): string {
  return `${FORECASTS}/${variantId}?${new URLSearchParams({ branch: branchId }).toString()}`;
}

function Cover({ row, days }: { row: ForecastRowDto; days: number }) {
  if (row.coverDays === null) return <span className="text-muted-foreground">No demand</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {row.coverDays.toLocaleString("en-US")} days
      {runsShort(row, days) ? <Badge tone="warning">Runs short</Badge> : null}
    </span>
  );
}

function forecastColumns(days: number): ColumnDef<ForecastRowDto>[] {
  return [
    {
      id: "name",
      header: "Product",
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{row.original.variant.name}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.variant.sku}
          </span>
        </span>
      ),
      meta: { label: "Product", sortField: "name", csv: (row) => row.variant.name },
    },
    {
      id: "category",
      header: "Category",
      cell: ({ row }) => row.original.category.name,
      meta: { label: "Category", lowPriority: true, csv: (row) => row.category.name },
    },
    {
      id: "forecast",
      header: `Next ${days} days`,
      cell: ({ row }) => qty(row.original.forecastMilli),
      meta: {
        label: `Next ${days} days`,
        sortField: "forecast",
        align: "right",
        csv: (row) => qty(row.forecastMilli),
      },
    },
    {
      id: "base",
      header: "Usual day",
      cell: ({ row }) => qty(row.original.baseDailyMilli),
      meta: {
        label: "Usual day",
        align: "right",
        lowPriority: true,
        csv: (row) => qty(row.baseDailyMilli),
      },
    },
    {
      id: "onHand",
      header: "On hand",
      cell: ({ row }) => qty(row.original.onHandMilli),
      meta: { label: "On hand", align: "right", csv: (row) => qty(row.onHandMilli) },
    },
    {
      id: "cover",
      header: "Lasts",
      cell: ({ row }) => <Cover row={row.original} days={days} />,
      meta: { label: "Lasts", csv: (row) => (row.coverDays === null ? "" : String(row.coverDays)) },
    },
    {
      id: "accuracy",
      header: "Accuracy",
      cell: ({ row }) =>
        accuracyText(row.original.accuracy.wapeBp) ?? (
          <span className="text-muted-foreground">Too few sales</span>
        ),
      meta: {
        label: "Accuracy",
        sortField: "accuracy",
        lowPriority: true,
        csv: (row) => accuracyText(row.accuracy.wapeBp) ?? "",
      },
    },
    {
      id: "bias",
      header: "Leans",
      cell: ({ row }) => biasText(row.original.accuracy.biasBp) ?? "—",
      meta: {
        label: "Leans",
        lowPriority: true,
        csv: (row) => biasText(row.accuracy.biasBp) ?? "",
      },
    },
  ];
}

/** The run button's toast: "Forecast for 412 products at 3 branches". */
function runMessage(result: { branches: number; variants: number }, what: string): string {
  const many = (count: number, one: string, more: string) =>
    `${count.toLocaleString("en-US")} ${count === 1 ? one : more}`;
  return `${what} for ${many(result.variants, "product", "products")} at ${many(result.branches, "branch", "branches")}`;
}

export function RunButton({
  what,
  branchId,
  label,
  done,
}: {
  what: "forecasts" | "assortment";
  branchId: string;
  label: string;
  done: string;
}) {
  const run = useForecastRun(what);
  return (
    <Button
      onClick={() =>
        run.mutate(branchId, {
          onSuccess: (result) => toast.success(runMessage(result, done)),
          onError: (caught) => toast.error(errorText(caught)),
        })
      }
      disabled={run.isPending}
      aria-busy={run.isPending}
    >
      <Play aria-hidden />
      {run.isPending ? "Working it out…" : label}
    </Button>
  );
}

/** The branch the screen opens on: the active one, else the first the person may see. */
export function useDefaultBranch(): string {
  const { me, activeBranch } = useSession();
  return activeBranch?.id ?? me.branches[0]?.id ?? "";
}

export function NoBranches() {
  return (
    <EmptyState
      icon={Boxes}
      title="No branch to show"
      description="You are not assigned to a branch. Ask an administrator to add you to one."
    />
  );
}

/** BIZ-03: what each product is expected to sell at a branch, and whether stock lasts. */
export function ForecastList() {
  const branchId = useDefaultBranch();
  if (branchId === "") return <NoBranches />;
  return <ForecastTable defaultBranch={branchId} />;
}

function ForecastTable({ defaultBranch }: { defaultBranch: string }) {
  const router = useRouter();
  const { me, can } = useSession();
  const categories = useAllCategories();
  const screen = useListScreen<ForecastRowDto>({
    screen: "analytics.forecasts",
    path: `${FORECASTING}/forecasts`,
    queryKey: (query) => forecastKeys.forecasts(query),
    sort: "-forecast",
    filters: { branchId: defaultBranch, categoryId: "", days: "7" },
  });
  const { state, update } = screen;
  const branchId = state.filters.branchId ?? defaultBranch;
  const days = Number(state.filters.days ?? "7");
  const run = can("forecast.manage") ? (
    <RunButton
      what="forecasts"
      branchId={branchId}
      label="Run the forecast now"
      done="Forecast worked out"
    />
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Demand forecast"
        description="What each product is expected to sell, from its weekday pattern, planned events and promotions. It is worked out each night; reorder suggestions use it."
        primaryAction={run}
      />
      <DataTable
        {...screen.tableProps}
        columns={forecastColumns(days)}
        getRowId={(row) => row.variant.id}
        onOpen={(row) => router.push(forecastHref(row.variant.id, branchId))}
        caption="Demand forecast"
        exportName="demand-forecast"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search products",
            }}
            filters={[
              {
                key: "branchId",
                label: "Branch",
                value: branchId,
                options: me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                onChange: (next) => update({ branchId: next }),
              },
              {
                key: "categoryId",
                label: "Category",
                value: state.filters.categoryId ?? "",
                options: [
                  { value: "", label: "Every category" },
                  ...categoryOptions(categories.data ?? []),
                ],
                onChange: (categoryId) => update({ categoryId }),
              },
              {
                key: "days",
                label: "Days ahead",
                value: String(days),
                options: FORECAST_DAY_CHOICES.map((choice) => ({
                  value: choice,
                  label: `Next ${choice} days`,
                })),
                onChange: (next) => update({ days: next }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <span className="font-medium">{row.variant.name}</span>
            <span className="text-sm text-muted-foreground">
              Next {days} days: {qty(row.forecastMilli)} · on hand {qty(row.onHandMilli)}
            </span>
            <Cover row={row} days={days} />
          </div>
        )}
        empty={
          <EmptyState
            icon={LineChart}
            title={screen.filtered ? "No forecasts match" : "No forecast yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "The forecast is worked out each night from the sales history. Run it now to see it today."
            }
            action={screen.filtered ? undefined : run}
          />
        }
      />
    </>
  );
}

/** BIZ-03: one product's forecast — the days ahead and why, and how it did lately. */
export function ForecastPage({ variantId }: { variantId: string }) {
  const search = useSearchParams();
  const router = useRouter();
  const { me } = useSession();
  const fallback = useDefaultBranch();
  const branchId = search.get("branch") ?? fallback;
  const historyDays = Number(search.get("history") ?? "28");
  const detail = useForecastDetail(variantId, branchId, historyDays);
  const branchName = me.branches.find((branch) => branch.id === branchId)?.name ?? "This branch";
  const go = (patch: Record<string, string>) => {
    const params = new URLSearchParams({
      branch: branchId,
      history: String(historyDays),
      ...patch,
    });
    router.replace(`${FORECASTS}/${variantId}?${params.toString()}`);
  };
  if (branchId === "") return <NoBranches />;
  if (detail.isPending) return <PageSkeleton rows={8} />;
  if (detail.isError)
    return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  const data = detail.data;
  const ahead = dayBars(data.days);
  const past = historyBars(data.history);
  return (
    <>
      <PageHeader
        title={data.variant.name}
        description={`${data.variant.sku} · ${branchName} · ${
          data.generatedAt ? `worked out ${formatDateTime(data.generatedAt)}` : "not worked out yet"
        }`}
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "Demand forecast", href: `${FORECASTS}?branchId=${branchId}` },
          { label: data.variant.name },
        ]}
        actions={[
          {
            label: "Open the stock card",
            icon: Boxes,
            onSelect: () => router.push(`/inventory/stock/${data.variant.id}`),
          },
        ]}
      />
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
          <SelectBox
            id="forecast-branch"
            label="Branch"
            value={branchId}
            options={me.branches.map((branch) => ({ value: branch.id, label: branch.name }))}
            onChange={(branch) => go({ branch })}
          />
          <SelectBox
            id="forecast-history"
            label="Days looked back"
            value={String(historyDays)}
            options={HISTORY_DAY_CHOICES.map((choice) => ({
              value: choice,
              label: `Last ${choice} days`,
            }))}
            onChange={(history) => go({ history })}
          />
        </div>
        <section aria-label="Forecast figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Figure label="Usual day" value={qty(data.baseDailyMilli)} />
          <Figure
            label={data.days.length > 0 ? `Next ${data.days.length} days` : "Days ahead"}
            value={data.days.length > 0 ? qty(totalMilli(data.days)) : "—"}
          />
          <Figure
            label="Accuracy (last 28 days)"
            value={accuracyText(data.accuracy.wapeBp) ?? "Too few sales"}
          />
          <Figure label="Leans" value={biasText(data.accuracy.biasBp) ?? "—"} />
        </section>
        <Card>
          <CardHeader>
            <CardTitle>Days ahead</CardTitle>
          </CardHeader>
          <CardContent>
            {ahead.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No forecast for this product here yet: it has too few sales, or tonight’s run has
                not reached it.
              </p>
            ) : (
              <ol className="flex flex-col gap-2" aria-label="Days ahead">
                {ahead.map((day) => (
                  <li
                    key={day.date}
                    className="grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-x-3 gap-y-1 text-sm"
                  >
                    <span>{formatDate(day.date)}</span>
                    <span className="h-3 rounded-sm bg-muted" aria-hidden>
                      <span
                        className="block h-full rounded-sm bg-chart-1"
                        // A dynamic chart size: the one place an inline style is allowed (05 §1).
                        style={{ width: `${day.percent}%` }}
                      />
                    </span>
                    <span className="text-right tabular-nums">{qty(day.qtyMilli)}</span>
                    {dayReasons(day).length > 0 ? (
                      <span className="col-span-3 text-xs text-muted-foreground sm:col-start-2 sm:col-end-4">
                        {dayReasons(day).join(" · ")}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Sold against the forecast</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <HistoryChart past={past} />
            <HistoryTable past={past} />
          </CardContent>
        </Card>
        <p className="text-xs text-muted-foreground">
          Model {data.model}. Planned events are on the{" "}
          <Link href="/analytics/events" className="underline underline-offset-2">
            events
          </Link>{" "}
          tab.
        </p>
      </div>
    </>
  );
}

function SelectBox({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <SelectControl
        id={id}
        value={value}
        onChange={onChange}
        placeholder={`Choose ${label.toLowerCase()}`}
        options={options}
      />
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
    </div>
  );
}

type PastDay = ReturnType<typeof historyBars>[number];

function HistoryChart({ past }: { past: readonly PastDay[] }) {
  if (!hasHistory(past))
    return <p className="text-sm text-muted-foreground">No sales history in these days.</p>;
  return (
    <figure className="flex flex-col gap-2" aria-hidden>
      <div className="flex h-40 items-end gap-px border-b border-chart-grid">
        {past.map((day) => (
          <div key={day.date} className="flex h-full min-w-0 flex-1 items-end gap-px">
            <span
              className="block w-1/2 rounded-t-sm bg-chart-1"
              // A dynamic chart size: the one place an inline style is allowed (05 §1).
              style={{ height: `${day.actualPercent}%` }}
            />
            <span
              className="block w-1/2 rounded-t-sm bg-chart-2"
              // A dynamic chart size: the one place an inline style is allowed (05 §1).
              style={{ height: `${day.forecastPercent ?? 0}%` }}
            />
          </div>
        ))}
      </div>
      <figcaption className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{formatDate(past[0]?.date ?? "")}</span>
        <span className="flex gap-3">
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-sm bg-chart-1" /> Sold
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-sm bg-chart-2" /> Forecast
          </span>
        </span>
        <span>{formatDate(past.at(-1)?.date ?? "")}</span>
      </figcaption>
    </figure>
  );
}

function HistoryTable({ past }: { past: readonly PastDay[] }) {
  if (!hasHistory(past)) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">The figures by day</summary>
      <div className="mt-2 max-h-80 overflow-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Sold against the forecast by day</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="py-1 font-medium">
                Day
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Sold
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Forecast
              </th>
            </tr>
          </thead>
          <tbody>
            {[...past].reverse().map((day) => (
              <tr key={day.date} className="border-b last:border-0">
                <td className="py-1">{formatDate(day.date)}</td>
                <td className="py-1 text-right tabular-nums">{qty(day.actualMilli)}</td>
                <td className="py-1 text-right tabular-nums">
                  {day.forecastMilli === null ? "—" : qty(day.forecastMilli)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
