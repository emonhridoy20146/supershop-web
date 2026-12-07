"use client";

import {
  addBusinessDays,
  ANALYTICS_CHANNEL_LABELS,
  ANALYTICS_DATASET_LABELS,
  ANALYTICS_DATASETS,
  ANALYTICS_DIMENSION_LABELS,
  ANALYTICS_MAX_ROWS,
  analyticsPeriodRange,
  businessDateOf,
  measureDefinition,
  SALE_CHANNELS,
  type AnalyticsDataset,
  type AnalyticsDimension,
  type AnalyticsKeyDto,
  type RegionDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  DatabaseZap,
  FileSpreadsheet,
  Info,
  Plus,
  SearchX,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsString, useQueryStates } from "nuqs";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SavedViewsMenu } from "@/components/data-table/saved-views";
import { Field } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { useAllBrands, useAllCategories } from "@/features/catalog/api";
import { fetchAllPages } from "@/features/settings/api";
import { SelectControl } from "@/features/settings/form-controls";
import { formatDate, formatDateTime } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { cn } from "@/lib/cn";
import {
  useAnalyticsExport,
  useAnalyticsQuery,
  useAnalyticsRefresh,
  useAnalyticsStatus,
  useSchedule,
  useScheduleMutation,
} from "./api";
import { MultiPick } from "./multi-pick";
import { ResultsView } from "./results";
import {
  addDimension,
  allowedMeasures,
  clearFilters,
  dimensionsLeft,
  filterCount,
  moveDimension,
  narrowTo,
  parseWorkspace,
  queryBody,
  removeDimension,
  savedQueryOf,
  sortBy,
  switchDataset,
  toggleMeasure,
  WORKSPACE_PARAMS,
  workspaceFromSaved,
  workspaceParams,
  workspaceProblems,
  type Workspace,
  type WorkspaceParams,
} from "./workspace-model";

const STATE = {
  ...Object.fromEntries(WORKSPACE_PARAMS.map((param) => [param, parseAsString])),
  schedule: parseAsString,
} as Record<(typeof WORKSPACE_PARAMS)[number] | "schedule", typeof parseAsString>;

/** The address-bar state of the workspace, as a workspace and a setter. */
function useWorkspaceState(canSeeCost: boolean) {
  const today = businessDateOf(new Date());
  const [params, setParams] = useQueryStates(STATE, { history: "replace" });
  const present: WorkspaceParams = Object.fromEntries(
    WORKSPACE_PARAMS.flatMap((param) => {
      const value = params[param];
      return value === null ? [] : [[param, value]];
    }),
  );
  const workspace = parseWorkspace(present, today, canSeeCost);
  const write = (values: WorkspaceParams) =>
    void setParams(
      Object.fromEntries(WORKSPACE_PARAMS.map((param) => [param, values[param] ?? null])),
    );
  return {
    workspace,
    scheduleId: params.schedule ?? "",
    /** Whether the address already holds a question (a link from the app, not an email). */
    asked: params.dataset !== null,
    setWorkspace: (next: Workspace) => write(workspaceParams(next)),
    applyParams: write,
    today,
  };
}

/** BIZ-02: the analytics workspace — a pivot-style explorer over the reporting store. */
export function AnalyticsWorkspace() {
  const router = useRouter();
  const { can } = useSession();
  const canSeeCost = can("report.profit");
  const canManage = can("analytics.manage");
  const { workspace, scheduleId, asked, setWorkspace, applyParams, today } =
    useWorkspaceState(canSeeCost);
  const problems = workspaceProblems(workspace);
  const ready = Object.keys(problems).length === 0;
  const body = queryBody(workspace);
  const result = useAnalyticsQuery(body, ready);
  const exporter = useAnalyticsExport();
  const [refreshing, setRefreshing] = useState(false);

  const exportNow = () =>
    exporter.mutate(queryBody(workspace, ANALYTICS_MAX_ROWS), {
      onError: () => toast.error("The spreadsheet could not be made. Try again."),
    });
  const params = new URLSearchParams(Object.entries(workspaceParams(workspace)));

  return (
    <>
      <PageHeader
        title="Analytics"
        description="Ask the reporting store a question: what to measure, how to cut it and for which days."
        primaryAction={
          <SavedViewsMenu
            screen="analytics"
            current={{ query: workspaceParams(workspace), hiddenColumns: {} }}
            onApply={(view) =>
              applyParams(
                Object.fromEntries(
                  Object.entries(view.query).map(([key, value]) => [key, String(value)]),
                ),
              )
            }
          />
        }
        actions={[
          {
            label: exporter.isPending ? "Making the spreadsheet…" : "Export to Excel",
            icon: FileSpreadsheet,
            onSelect: exportNow,
            disabled: !ready || exporter.isPending,
          },
          ...(canManage
            ? [
                {
                  label: "Email this on a schedule",
                  icon: CalendarClock,
                  onSelect: () => router.push(`/analytics/schedules/new?${params.toString()}`),
                  disabled: !ready,
                },
                {
                  label: "Refresh the reporting store",
                  icon: DatabaseZap,
                  onSelect: () => setRefreshing(true),
                },
              ]
            : []),
        ]}
      />
      {scheduleId ? (
        <ScheduleBanner
          scheduleId={scheduleId}
          workspace={workspace}
          today={today}
          asked={asked}
          onOpen={setWorkspace}
          canManage={canManage}
        />
      ) : null}
      <div className="flex flex-col gap-4">
        <QuestionPanel
          workspace={workspace}
          onChange={setWorkspace}
          canSeeCost={canSeeCost}
          problems={problems}
        />
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>Results</CardTitle>
            {result.data ? (
              <Freshness
                refreshedThrough={result.data.refreshedThrough}
                to={workspace.to}
                canManage={canManage}
                onRefresh={() => setRefreshing(true)}
              />
            ) : null}
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <ResultsBody
              result={result}
              ready={ready}
              workspace={workspace}
              onSort={(key) => setWorkspace(sortBy(workspace, key))}
              onNarrow={(dimension, key) => setWorkspace(narrowTo(workspace, dimension, key))}
              onClearFilters={() => setWorkspace(clearFilters(workspace))}
            />
          </CardContent>
        </Card>
      </div>
      {canManage ? (
        <RefreshDialog open={refreshing} onOpenChange={setRefreshing} today={today} />
      ) : null}
    </>
  );
}

function ResultsBody({
  result,
  ready,
  workspace,
  onSort,
  onNarrow,
  onClearFilters,
}: {
  result: ReturnType<typeof useAnalyticsQuery>;
  ready: boolean;
  workspace: Workspace;
  onSort: (key: string) => void;
  onNarrow: (dimension: AnalyticsDimension, key: AnalyticsKeyDto) => void;
  onClearFilters: () => void;
}) {
  if (!ready)
    return (
      <p className="text-sm text-muted-foreground">Fix the question above to see the figures.</p>
    );
  if (result.isPending) return <PageSkeleton rows={6} />;
  if (result.isError)
    return <ErrorState error={result.error} onRetry={() => void result.refetch()} />;
  const data = result.data;
  if (data.rows.length === 0)
    return (
      <EmptyState
        icon={SearchX}
        title="No figures for this question"
        description="Nothing was sold or held for these days and filters, or the store has not been refreshed for them yet."
        action={
          filterCount(workspace) > 0 ? (
            <Button variant="outline" onClick={onClearFilters}>
              Clear the filters
            </Button>
          ) : undefined
        }
      />
    );
  return (
    <>
      {data.truncated ? (
        <p className="text-sm text-muted-foreground" role="status">
          Showing the first {data.rows.length.toLocaleString("en-US")} of{" "}
          {data.totalRows.toLocaleString("en-US")} rows; the totals cover them all. Export to Excel
          for up to {ANALYTICS_MAX_ROWS.toLocaleString("en-US")} rows, or narrow the question.
        </p>
      ) : (
        <p className="sr-only" role="status">
          {data.totalRows} rows
        </p>
      )}
      <div className={cn(result.isFetching && "opacity-70 transition-opacity")}>
        <ResultsView result={data} workspace={workspace} onSort={onSort} onNarrow={onNarrow} />
      </div>
    </>
  );
}

/** How fresh the store is for the period asked, with a way to refresh it. */
function Freshness({
  refreshedThrough,
  to,
  canManage,
  onRefresh,
}: {
  refreshedThrough: string | null;
  to: string;
  canManage: boolean;
  onRefresh: () => void;
}) {
  const behind = refreshedThrough === null || refreshedThrough < to;
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-2 text-sm",
        behind ? "text-warning-strong" : "text-muted-foreground",
      )}
    >
      <Info className="size-4" aria-hidden />
      {refreshedThrough
        ? `Figures up to ${formatDate(refreshedThrough)}`
        : "The store has not been filled yet"}
      {behind && canManage ? (
        <Button variant="link" size="sm" className="h-auto p-0" onClick={onRefresh}>
          Refresh now
        </Button>
      ) : null}
    </p>
  );
}

function QuestionPanel({
  workspace,
  onChange,
  canSeeCost,
  problems,
}: {
  workspace: Workspace;
  onChange: (next: Workspace) => void;
  canSeeCost: boolean;
  problems: ReturnType<typeof workspaceProblems>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Question</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
          <div className="w-full lg:w-72">
            <Field id="analytics-dataset" label="Look at">
              <SelectControl
                id="analytics-dataset"
                value={workspace.dataset}
                onChange={(next) =>
                  onChange(
                    switchDataset(
                      workspace,
                      ANALYTICS_DATASETS.find((dataset) => dataset === next) ?? "sales",
                      canSeeCost,
                    ),
                  )
                }
                placeholder="Choose what to look at"
                options={ANALYTICS_DATASETS.map((dataset: AnalyticsDataset) => ({
                  value: dataset,
                  label: ANALYTICS_DATASET_LABELS[dataset],
                }))}
              />
            </Field>
          </div>
          <PeriodFields
            from={workspace.from}
            to={workspace.to}
            stock={workspace.dataset === "stock"}
            onChange={(range) => onChange({ ...workspace, ...range })}
          />
        </div>
        {problems.from || problems.to ? (
          <p role="alert" className="text-sm font-medium text-destructive-strong">
            {problems.from ?? problems.to}
          </p>
        ) : null}
        <MeasurePicker
          workspace={workspace}
          onChange={onChange}
          canSeeCost={canSeeCost}
          problem={problems.measures}
        />
        <DimensionPicker workspace={workspace} onChange={onChange} />
        <FilterPickers workspace={workspace} onChange={onChange} />
      </CardContent>
    </Card>
  );
}

const MONTH_PREFIX = "YYYY-MM".length;
const LAST_7 = 6;
const LAST_30 = 29;
const LAST_90 = 89;

function periodPresets(today: string) {
  const yesterday = addBusinessDays(today, -1);
  const monthStart = `${today.slice(0, MONTH_PREFIX)}-01`;
  const lastMonthEnd = addBusinessDays(monthStart, -1);
  return [
    { value: "today", label: "Today", from: today, to: today },
    { value: "yesterday", label: "Yesterday", from: yesterday, to: yesterday },
    { value: "7", label: "Last 7 days", from: addBusinessDays(yesterday, -LAST_7), to: yesterday },
    {
      value: "30",
      label: "Last 30 days",
      from: addBusinessDays(yesterday, -LAST_30),
      to: yesterday,
    },
    {
      value: "90",
      label: "Last 90 days",
      from: addBusinessDays(yesterday, -LAST_90),
      to: yesterday,
    },
    { value: "month", label: "This month", from: monthStart, to: today },
    {
      value: "last-month",
      label: "Last month",
      from: `${lastMonthEnd.slice(0, MONTH_PREFIX)}-01`,
      to: lastMonthEnd,
    },
    {
      value: "year",
      label: "This year",
      from: `${today.slice(0, "YYYY".length)}-01-01`,
      to: today,
    },
  ];
}

/** The days asked about: two labelled dates and common periods. */
function PeriodFields({
  from,
  to,
  stock,
  onChange,
}: {
  from: string;
  to: string;
  stock: boolean;
  onChange: (range: { from: string; to: string }) => void;
}) {
  const presets = periodPresets(businessDateOf(new Date()));
  const current = presets.find((preset) => preset.from === from && preset.to === to);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[10rem_10rem_12rem]">
        <Field id="analytics-from" label="From">
          <Input
            id="analytics-from"
            type="date"
            value={from}
            max={to}
            onChange={(event) => event.target.value && onChange({ from: event.target.value, to })}
          />
        </Field>
        <Field id="analytics-to" label="To">
          <Input
            id="analytics-to"
            type="date"
            value={to}
            min={from}
            onChange={(event) => event.target.value && onChange({ from, to: event.target.value })}
          />
        </Field>
        <div className="col-span-2 sm:col-span-1">
          <Field id="analytics-period" label="Period">
            <SelectControl
              id="analytics-period"
              value={current?.value ?? ""}
              onChange={(value) => {
                const preset = presets.find((item) => item.value === value);
                if (preset) onChange({ from: preset.from, to: preset.to });
              }}
              placeholder="Your own dates"
              options={presets.map((preset) => ({ value: preset.value, label: preset.label }))}
            />
          </Field>
        </div>
      </div>
      {stock ? (
        <p className="text-xs text-muted-foreground">
          Stock is as it stood at the end of each day.
        </p>
      ) : null}
    </div>
  );
}

function MeasurePicker({
  workspace,
  onChange,
  canSeeCost,
  problem,
}: {
  workspace: Workspace;
  onChange: (next: Workspace) => void;
  canSeeCost: boolean;
  problem: string | undefined;
}) {
  const measures = allowedMeasures(workspace.dataset, canSeeCost);
  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-describedby={problem ? "analytics-measures-error" : undefined}
    >
      <legend className="mb-2 text-sm font-medium">Measures</legend>
      <div className="flex flex-wrap gap-2">
        {measures.map((measure) => {
          const on = workspace.measures.includes(measure);
          return (
            <Button
              key={measure}
              variant={on ? "default" : "outline"}
              size="sm"
              aria-pressed={on}
              onClick={() => onChange(toggleMeasure(workspace, measure))}
            >
              {measureDefinition(workspace.dataset, measure)?.label ?? measure}
            </Button>
          );
        })}
      </div>
      {canSeeCost ? null : (
        <p className="text-xs text-muted-foreground">
          Cost, margin and stock value need the “View profit” permission.
        </p>
      )}
      {problem ? (
        <p
          id="analytics-measures-error"
          role="alert"
          className="text-sm font-medium text-destructive-strong"
        >
          {problem}
        </p>
      ) : null}
    </fieldset>
  );
}

function DimensionPicker({
  workspace,
  onChange,
}: {
  workspace: Workspace;
  onChange: (next: Workspace) => void;
}) {
  const left = dimensionsLeft(workspace);
  const last = workspace.dimensions.length - 1;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Rows by (up to three, the first groups)</legend>
      <ol className="flex flex-wrap items-center gap-2" aria-label="Chosen dimensions">
        {workspace.dimensions.length === 0 ? (
          <li className="text-sm text-muted-foreground">The whole period on one line.</li>
        ) : null}
        {workspace.dimensions.map((dimension, index) => {
          const label = ANALYTICS_DIMENSION_LABELS[dimension];
          return (
            <li
              key={dimension}
              className="flex items-center gap-1 rounded-md border bg-muted/40 py-0.5 pl-3 pr-1 text-sm"
            >
              <span className="mr-1 font-medium">{label}</span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Move ${label} earlier`}
                disabled={index === 0}
                onClick={() => onChange(moveDimension(workspace, index, -1))}
              >
                <ArrowLeft aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Move ${label} later`}
                disabled={index === last}
                onClick={() => onChange(moveDimension(workspace, index, 1))}
              >
                <ArrowRight aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${label}`}
                onClick={() => onChange(removeDimension(workspace, dimension))}
              >
                <X aria-hidden />
              </Button>
            </li>
          );
        })}
      </ol>
      {left.length > 0 ? (
        <div className="flex items-center gap-2">
          <Plus className="size-4 text-muted-foreground" aria-hidden />
          <div className="w-full sm:w-64">
            <SelectControl
              id="analytics-add-dimension"
              ariaLabel="Add a dimension"
              value=""
              onChange={(next) => {
                const dimension = left.find((item) => item === next);
                if (dimension) onChange(addDimension(workspace, dimension));
              }}
              placeholder="Add a dimension"
              options={left.map((dimension) => ({
                value: dimension,
                label: ANALYTICS_DIMENSION_LABELS[dimension],
              }))}
            />
          </div>
        </div>
      ) : null}
    </fieldset>
  );
}

const LOOKUP_STALE_MS = 60_000;

function useRegions(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.regions({ every: "active" }),
    queryFn: () => fetchAllPages<RegionDto>("/regions", { status: "active", sort: "name" }),
    enabled,
    staleTime: LOOKUP_STALE_MS,
  });
}

function FilterPickers({
  workspace,
  onChange,
}: {
  workspace: Workspace;
  onChange: (next: Workspace) => void;
}) {
  const { me, can } = useSession();
  const categories = useAllCategories();
  const brands = useAllBrands();
  const regions = useRegions(can("branch.view"));
  const count = filterCount(workspace);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Filters{count > 0 ? ` (${count})` : ""}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field id="analytics-branches" label="Branches">
          <MultiPick
            id="analytics-branches"
            label="Branches"
            noun={{ one: "branch", many: "branches" }}
            options={me.branches.map((branch) => ({
              value: branch.id,
              label: branch.name,
              hint: branch.code,
            }))}
            value={workspace.branchIds}
            onChange={(branchIds) => onChange({ ...workspace, branchIds })}
          />
        </Field>
        {can("branch.view") ? (
          <Field id="analytics-regions" label="Regions">
            <MultiPick
              id="analytics-regions"
              label="Regions"
              noun={{ one: "region", many: "regions" }}
              options={(regions.data ?? []).map((region) => ({
                value: region.id,
                label: region.name,
              }))}
              loading={regions.isPending}
              value={workspace.regionIds}
              onChange={(regionIds) => onChange({ ...workspace, regionIds })}
            />
          </Field>
        ) : null}
        <Field id="analytics-categories" label="Categories (with those below them)">
          <MultiPick
            id="analytics-categories"
            label="Categories"
            noun={{ one: "category", many: "categories" }}
            options={(categories.data ?? []).map((category) => ({
              value: category.id,
              label: category.name,
              ...(category.parent ? { hint: category.path.join(" › ") } : {}),
            }))}
            loading={categories.isPending}
            value={workspace.categoryIds}
            onChange={(categoryIds) => onChange({ ...workspace, categoryIds })}
          />
        </Field>
        <Field id="analytics-brands" label="Brands">
          <MultiPick
            id="analytics-brands"
            label="Brands"
            noun={{ one: "brand", many: "brands" }}
            options={(brands.data ?? []).map((brand) => ({ value: brand.id, label: brand.name }))}
            loading={brands.isPending}
            value={workspace.brandIds}
            onChange={(brandIds) => onChange({ ...workspace, brandIds })}
          />
        </Field>
        {workspace.dataset === "stock" ? null : (
          <Field id="analytics-channels" label="Sales channels">
            <MultiPick
              id="analytics-channels"
              label="Sales channels"
              noun={{ one: "channel", many: "channels" }}
              options={SALE_CHANNELS.map((channel) => ({
                value: channel,
                label: ANALYTICS_CHANNEL_LABELS[channel],
              }))}
              value={workspace.channels}
              onChange={(chosen) =>
                onChange({
                  ...workspace,
                  channels: SALE_CHANNELS.filter((channel) => chosen.includes(channel)),
                })
              }
            />
          </Field>
        )}
      </div>
      {workspace.variantIds.length > 0 ? (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Only{" "}
          {workspace.variantIds.length === 1
            ? "one product"
            : `${workspace.variantIds.length} products`}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onChange({ ...workspace, variantIds: [] })}
          >
            <X aria-hidden />
            Every product
          </Button>
        </p>
      ) : null}
      {count > 0 ? (
        <div>
          <Button variant="ghost" size="sm" onClick={() => onChange(clearFilters(workspace))}>
            <X aria-hidden />
            Clear the filters
          </Button>
        </div>
      ) : null}
    </fieldset>
  );
}

/** Opened from a scheduled email's link: its question for the period as of today. */
function ScheduleBanner({
  scheduleId,
  workspace,
  today,
  asked,
  onOpen,
  canManage,
}: {
  scheduleId: string;
  workspace: Workspace;
  today: string;
  asked: boolean;
  onOpen: (workspace: Workspace) => void;
  canManage: boolean;
}) {
  const schedule = useSchedule(canManage ? scheduleId : "");
  const { update } = useScheduleMutation();
  // An email's link carries only the schedule: its question fills the workspace once, when it
  // arrives (not on every refetch). Links inside the app carry the question already.
  const opened = useRef(asked ? scheduleId : "");
  const data = schedule.data;
  useEffect(() => {
    if (!data || opened.current === data.id) return;
    opened.current = data.id;
    onOpen(workspaceFromSaved(data.query, analyticsPeriodRange(data.period, today)));
  }, [data, onOpen, today]);

  if (!canManage)
    return (
      <Alert className="mb-4" title="From a scheduled email">
        The email’s settings belong to someone who manages analytics; the figures below are your own
        question.
      </Alert>
    );
  if (schedule.isError)
    return (
      <div className="mb-4">
        <ErrorState
          title="The scheduled email could not be opened"
          error={schedule.error}
          onRetry={() => void schedule.refetch()}
        />
      </div>
    );
  if (!data) return null;
  return (
    <Alert className="mb-4" title={`From the scheduled email “${data.name}”`}>
      <span className="flex flex-col gap-2">
        <span>Change the question below, then keep it for the next emails.</span>
        <span className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={update.isPending}
            onClick={() =>
              update.mutate(
                { id: data.id, body: { query: savedQueryOf(workspace) } },
                {
                  onSuccess: () => toast.success(`“${data.name}” will send this question`),
                  onError: (error) =>
                    toast.error(error instanceof Error ? error.message : "Not saved. Try again."),
                },
              )
            }
          >
            Save this question to the email
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href={`/analytics/schedules/${data.id}`}>Email settings</Link>
          </Button>
        </span>
      </span>
    </Alert>
  );
}

/** Rebuilds the store for a range (after a correction or to see today's figures). */
function RefreshDialog({
  open,
  onOpenChange,
  today,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
}) {
  const status = useAnalyticsStatus();
  const refresh = useAnalyticsRefresh();
  const [from, setFrom] = useState(() => addBusinessDays(today, -1));
  const [to, setTo] = useState(today);
  const wrong = to < from ? "The period ends before it starts" : null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (wrong) return;
            refresh.mutate(
              { from, to },
              {
                onSuccess: (done) => {
                  toast.success(
                    `Refreshed ${done.days} ${done.days === 1 ? "day" : "days"}: ${done.salesRows} sales, ${done.basketRows} basket and ${done.stockRows} stock rows`,
                  );
                  onOpenChange(false);
                },
                onError: (error) =>
                  toast.error(error instanceof Error ? error.message : "Not refreshed. Try again."),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Refresh the reporting store</DialogTitle>
            <DialogDescription>
              The store refreshes every night at 02:30. Refresh days now to see today’s sales or a
              corrected day.
            </DialogDescription>
          </DialogHeader>
          <section aria-labelledby="store-status" className="flex flex-col gap-2">
            <h3 id="store-status" className="text-sm font-medium">
              What the store holds
            </h3>
            {status.isPending ? <PageSkeleton rows={3} /> : null}
            {status.isError ? (
              <ErrorState error={status.error} onRetry={() => void status.refetch()} />
            ) : null}
            {status.data ? (
              <ul className="flex flex-col gap-1 text-sm">
                {status.data.datasets.map((dataset) => (
                  <li key={dataset.dataset} className="flex flex-wrap justify-between gap-2">
                    <span>{dataset.label}</span>
                    <span className="text-muted-foreground">
                      {dataset.refreshedThrough
                        ? `to ${formatDate(dataset.refreshedThrough)}, ${dataset.rows.toLocaleString("en-US")} rows`
                        : "empty"}
                      {dataset.refreshedAt ? ` · ${formatDateTime(dataset.refreshedAt)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field id="refresh-from" label="From" required>
              <Input
                id="refresh-from"
                type="date"
                value={from}
                max={to}
                onChange={(event) => setFrom(event.target.value)}
                required
              />
            </Field>
            <Field id="refresh-to" label="To" required error={wrong ?? undefined}>
              <Input
                id="refresh-to"
                type="date"
                value={to}
                min={from}
                max={today}
                onChange={(event) => setTo(event.target.value)}
                required
              />
            </Field>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={refresh.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={refresh.isPending || wrong !== null}
              aria-busy={refresh.isPending}
            >
              {refresh.isPending ? "Refreshing…" : "Refresh"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
