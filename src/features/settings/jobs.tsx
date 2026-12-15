"use client";

import { JOB_NAMES, type JobDefinitionDto, type JobRunDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Play, RotateCcw, Timer } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { errorMessage } from "./common";
import { useListScreen } from "./list-screen";

/** "Every minute", "Every hour at :05", "Daily at 02:30", "Daily at 07:40 and 15:40" (Dhaka time). */
export function cronText(schedule: string): string {
  const parts = schedule.trim().split(/\s+/);
  if (parts.length !== 5) return schedule;
  const [minute, hour, day, month, weekday] = parts as [string, string, string, string, string];
  if (day !== "*" || month !== "*" || weekday !== "*") return schedule;
  if (minute === "*" && hour === "*") return "Every minute";
  if (!/^\d+$/.test(minute)) return schedule;
  const mm = minute.padStart(2, "0");
  if (hour === "*") return `Every hour at :${mm}`;
  const hours = hour.split(",");
  if (!hours.every((value) => /^\d+$/.test(value))) return schedule;
  const times = hours.map((value) => `${value.padStart(2, "0")}:${mm}`);
  return `Daily at ${times.length > 1 ? `${times.slice(0, -1).join(", ")} and ${times.at(-1) ?? ""}` : times[0]}`;
}

/** A run's detail in a line: its counts ("created 3 · skipped 1") or why it failed. */
export function runDetail(detail: JobRunDto["detail"]): string {
  if (!detail) return "—";
  if (typeof detail.error === "string") return detail.error;
  const parts = Object.entries(detail)
    .filter(
      ([key, value]) => key !== "final" && (typeof value === "number" || typeof value === "string"),
    )
    .map(([key, value]) => `${key.replace(/([A-Z])/g, " $1").toLowerCase()} ${String(value)}`);
  return parts.length > 0 ? parts.join(" · ") : "—";
}

/** How long a run took, "1.2 s" or "3 min", or "running". */
export function runDuration(run: Pick<JobRunDto, "startedAt" | "finishedAt">): string {
  if (!run.finishedAt) return "running";
  const ms = new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime();
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.round(ms / 60_000)} min`;
}

function StatusBadge({ run }: { run: Pick<JobRunDto, "status" | "detail"> }) {
  if (run.status === "running") return <Badge tone="info">Running</Badge>;
  if (run.status === "succeeded") return <Badge tone="success">Done</Badge>;
  return run.detail?.final === true ? (
    <Badge tone="destructive">Failed, gave up</Badge>
  ) : (
    <Badge tone="warning">Failed, will retry</Badge>
  );
}

const jobsKey = ["jobs"] as const;

function useJobMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => api.post<unknown>(path, {}),
    onSuccess: () => {
      // The worker picks the job up within seconds; look again shortly.
      window.setTimeout(() => void queryClient.invalidateQueries({ queryKey: jobsKey }), 3000);
      return queryClient.invalidateQueries({ queryKey: jobsKey });
    },
  });
}

/** OPS-01, ADM-06: the background jobs, when they run, their run log and failed runs. */
export function BackgroundJobs() {
  const { can } = useSession();
  const manage = can("job.manage");
  const mutation = useJobMutation();
  const [busy, setBusy] = useState<string | null>(null);
  const jobs = useQuery({
    queryKey: [...jobsKey, "definitions"],
    queryFn: () => api.get<JobDefinitionDto[]>("/jobs"),
    refetchInterval: 30_000,
  });
  const labels = new Map((jobs.data ?? []).map((job) => [job.name, job.label]));
  const dead = useQuery({
    queryKey: [...jobsKey, "dead"],
    queryFn: () => api.list<JobRunDto>("/jobs/dead-letters", { query: { pageSize: 50 } }),
  });
  const screen = useListScreen<JobRunDto>({
    screen: "settings.job-runs",
    path: "/jobs/runs",
    queryKey: (query) => [...jobsKey, "runs", query],
    sort: "-startedAt",
    filters: { job: "", status: "" },
  });
  const { state, update } = screen;

  const run = (path: string, key: string, done: string) => {
    setBusy(key);
    mutation.mutate(path, {
      onSuccess: () => toast.success(done),
      onError: (error) => toast.error(errorMessage(error)),
      onSettled: () => setBusy(null),
    });
  };

  const columns: ColumnDef<JobRunDto>[] = [
    {
      id: "job",
      header: "Job",
      cell: ({ row }) =>
        labels.get(row.original.job as JobDefinitionDto["name"]) ?? row.original.job,
      meta: { label: "Job", csv: (entry) => entry.job },
    },
    {
      id: "status",
      header: "Result",
      cell: ({ row }) => <StatusBadge run={row.original} />,
      meta: { label: "Result", csv: (entry) => entry.status },
    },
    {
      id: "startedAt",
      header: "Started",
      cell: ({ row }) => (
        <span className="whitespace-nowrap">{formatDateTime(row.original.startedAt)}</span>
      ),
      meta: { label: "Started", sortField: "startedAt", csv: (entry) => entry.startedAt },
    },
    {
      id: "took",
      header: "Took",
      cell: ({ row }) => runDuration(row.original),
      meta: { label: "Took", lowPriority: true, csv: (entry) => runDuration(entry) },
    },
    {
      id: "attempt",
      header: "Attempt",
      cell: ({ row }) => row.original.attempt,
      meta: { label: "Attempt", align: "right", lowPriority: true, csv: (entry) => entry.attempt },
    },
    {
      id: "detail",
      header: "What it did",
      cell: ({ row }) => (
        <span className="line-clamp-2 max-w-md text-sm">{runDetail(row.original.detail)}</span>
      ),
      meta: { label: "What it did", csv: (entry) => runDetail(entry.detail) },
    },
    {
      id: "reference",
      header: "Reference",
      // 8.2b (D-233): the id on this run's log lines and error reports.
      cell: ({ row }) =>
        row.original.correlationId ? (
          <span className="font-mono text-xs break-all">{row.original.correlationId}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
      meta: {
        label: "Reference",
        lowPriority: true,
        csv: (entry) => entry.correlationId ?? "",
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Background jobs"
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Background jobs" }]}
        description="Work the system does on its own: price changes, alerts, suggestions, recurring expenses and the nightly checks. Times are Bangladesh time."
      />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Jobs</CardTitle>
            <CardDescription>When each runs and how its last run went</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {jobs.isPending ? (
              <div className="p-4">
                <PageSkeleton rows={4} />
              </div>
            ) : jobs.isError ? (
              <div className="p-4">
                <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} />
              </div>
            ) : (
              <ul className="divide-y">
                {jobs.data.map((job) => (
                  <li
                    key={job.name}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-6"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-medium">{job.label}</span>
                      <span className="text-sm text-muted-foreground">{job.description}</span>
                      <span className="text-xs text-muted-foreground">
                        {cronText(job.schedule)} · up to {job.retryLimit} retr
                        {job.retryLimit === 1 ? "y" : "ies"}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-sm sm:w-64 sm:justify-end">
                      {job.lastRun ? (
                        <>
                          <StatusBadge run={job.lastRun} />
                          <time
                            dateTime={job.lastRun.startedAt}
                            title={formatDateTime(job.lastRun.startedAt)}
                            className="text-muted-foreground"
                          >
                            {formatRelative(job.lastRun.startedAt)}
                          </time>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not run yet</span>
                      )}
                    </span>
                    {manage ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy !== null}
                        aria-busy={busy === job.name}
                        onClick={() =>
                          run(`/jobs/${job.name}/run`, job.name, `${job.label} started`)
                        }
                      >
                        <Play aria-hidden />
                        Run now
                        <span className="sr-only"> {job.label}</span>
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {dead.data && dead.data.data.length > 0 ? (
          <Card className="border-destructive/40">
            <CardHeader>
              <CardTitle>Gave up</CardTitle>
              <CardDescription>
                Runs that failed every retry. Fix the cause, then run them again.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y">
                {dead.data.data.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-6"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-medium">
                        {labels.get(entry.job as JobDefinitionDto["name"]) ?? entry.job}
                      </span>
                      <span className="text-sm text-destructive-strong">
                        {runDetail(entry.detail)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(entry.startedAt)} · attempt {entry.attempt}
                      </span>
                    </span>
                    {manage ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy !== null}
                        aria-busy={busy === entry.id}
                        onClick={() => run(`/jobs/runs/${entry.id}/retry`, entry.id, "Run again")}
                      >
                        <RotateCcw aria-hidden />
                        Run again
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        <section className="flex flex-col gap-3" aria-labelledby="job-runs">
          <h2 id="job-runs" className="text-base font-semibold">
            Run log
          </h2>
          <DataTable
            {...screen.tableProps}
            columns={columns}
            getRowId={(entry) => entry.id}
            caption="Run log"
            exportName="job-runs"
            toolbar={
              <FilterBar
                filters={[
                  {
                    key: "job",
                    label: "Job",
                    value: state.filters.job || "any",
                    options: [
                      { value: "any", label: "Every job" },
                      ...JOB_NAMES.map((name) => ({
                        value: name,
                        label: labels.get(name) ?? name,
                      })),
                    ],
                    onChange: (value) => update({ job: value === "any" ? "" : value }),
                  },
                  {
                    key: "status",
                    label: "Result",
                    value: state.filters.status || "any",
                    options: [
                      { value: "any", label: "Any result" },
                      { value: "succeeded", label: "Done" },
                      { value: "failed", label: "Failed" },
                      { value: "running", label: "Running" },
                    ],
                    onChange: (value) => update({ status: value === "any" ? "" : value }),
                  },
                ]}
                activeCount={screen.activeCount}
                onClear={screen.clearFilters}
                extra={screen.savedViews}
              />
            }
            renderCard={(entry) => (
              <div className="flex flex-col gap-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">
                    {labels.get(entry.job as JobDefinitionDto["name"]) ?? entry.job}
                  </span>
                  <StatusBadge run={entry} />
                </div>
                <span className="text-sm">{runDetail(entry.detail)}</span>
                <span className="text-sm text-muted-foreground">
                  {formatDateTime(entry.startedAt)} · {runDuration(entry)}
                </span>
              </div>
            )}
            empty={
              <EmptyState
                icon={Timer}
                title={screen.filtered ? "No runs match" : "No runs yet"}
                description={
                  screen.filtered
                    ? "Try other filters or clear them."
                    : "Runs appear once the worker process is started."
                }
              />
            }
          />
        </section>
      </div>
    </>
  );
}
