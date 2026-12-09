"use client";

import { BACKUP_KIND_LABELS, type HealthArea, type SystemHealthDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { HeartPulse, RotateCw } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { DetailList } from "@/features/settings/detail-list";
import { TERMINAL_TYPE_LABELS } from "@/features/settings/terminal-labels";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import {
  areaLevel,
  BACKUP_STATUS_TEXT,
  formatBytes,
  formatUptime,
  HEALTH_AREA_LABELS,
  HEALTH_LEVEL_TEXT,
  latencyText,
  runTook,
  TERMINAL_STATE_TEXT,
} from "./health-model";
import { RetentionCard } from "./retention";
import { replicaText } from "./retention-model";

/** The page looks again on its own every minute (the API checks live on each read). */
const REFRESH_MS = 60_000;

function when(value: string | null, never = "Never"): string {
  return value ? formatRelative(value) : never;
}

function AreaCard({
  area,
  health,
  description,
  action,
  children,
}: {
  area: HealthArea;
  health: SystemHealthDto;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const level = HEALTH_LEVEL_TEXT[areaLevel(health.problems, area)];
  return (
    <Card id={`health-${area}`} className="scroll-mt-20">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <CardTitle>{HEALTH_AREA_LABELS[area]}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
        <Badge tone={level.tone}>{level.label}</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {children}
        {action}
      </CardContent>
    </Card>
  );
}

function Problems({ health }: { health: SystemHealthDto }) {
  if (health.problems.length === 0) {
    return (
      <Alert tone="success" title="Everything is working">
        The API, database, background jobs, backups and tills are within their limits.
      </Alert>
    );
  }
  return (
    <section aria-labelledby="health-problems" className="flex flex-col gap-2">
      <h2 id="health-problems" className="text-base font-semibold">
        {health.problems.length === 1 ? "1 problem" : `${health.problems.length} problems`}
      </h2>
      <ul className="flex flex-col gap-2">
        {health.problems.map((problem) => (
          <li key={`${problem.area}-${problem.code}`}>
            <Alert
              tone={problem.level === "critical" ? "destructive" : "warning"}
              title={problem.message}
            >
              <Link href={`#health-${problem.area}`} className="underline underline-offset-2">
                {HEALTH_AREA_LABELS[problem.area]}
              </Link>
            </Alert>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BackupCard({ health }: { health: SystemHealthDto }) {
  const { backup } = health;
  return (
    <AreaCard
      area="backup"
      health={health}
      description="Recorded by the backup script and the monthly restore drill."
    >
      <DetailList
        items={[
          { label: "Last successful backup", value: when(backup.lastSucceededAt) },
          { label: "Last restore test", value: when(backup.lastRestoreTestAt) },
        ]}
      />
      {backup.recent.length === 0 ? (
        <EmptyState
          className="py-6"
          title="No backup recorded yet"
          description="Each backup and restore test records itself here once the backup script is set up."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Run</TableHead>
              <TableHead>Result</TableHead>
              <TableHead>Finished</TableHead>
              <TableHead>Took</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead>Where, note</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {backup.recent.map((run) => {
              const status = BACKUP_STATUS_TEXT[run.status];
              return (
                <TableRow key={run.id}>
                  <TableCell>{BACKUP_KIND_LABELS[run.kind]}</TableCell>
                  <TableCell>
                    <Badge tone={status.tone}>{status.label}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatDateTime(run.finishedAt)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{runTook(run)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {run.sizeBytes === null ? "—" : formatBytes(run.sizeBytes)}
                  </TableCell>
                  <TableCell className="min-w-48">
                    {[run.destination, run.note].filter(Boolean).join(" · ") || "—"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </AreaCard>
  );
}

function TerminalsCard({ health }: { health: SystemHealthDto }) {
  const { can } = useSession();
  const { terminals } = health;
  return (
    <AreaCard
      area="terminals"
      health={health}
      description={`${terminals.total} tills in your branches: ${terminals.online} online, ${terminals.offline} offline, ${terminals.syncStale} behind on sync.`}
      action={
        can("terminal.view") ? (
          <Link href="/settings/terminals" className="text-sm text-primary hover:underline">
            Manage terminals
          </Link>
        ) : null
      }
    >
      {terminals.rows.length === 0 ? (
        <EmptyState className="py-6" title="No tills in your branches" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Till</TableHead>
              <TableHead>Branch</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Last seen</TableHead>
              <TableHead>Last sync</TableHead>
              <TableHead>Version</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {terminals.rows.map((terminal) => {
              const state = TERMINAL_STATE_TEXT[terminal.state];
              return (
                <TableRow key={terminal.id}>
                  <TableCell>
                    <span className="font-medium">
                      {terminal.code} · {terminal.name}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {TERMINAL_TYPE_LABELS[terminal.type]}
                    </span>
                  </TableCell>
                  <TableCell>{terminal.branch.code}</TableCell>
                  <TableCell>
                    <Badge tone={state.tone}>{state.label}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{when(terminal.lastSeenAt)}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {terminal.type === "desktop" ? when(terminal.lastSyncAt) : "Not needed"}
                    {terminal.syncStale ? (
                      <Badge tone="warning" className="ms-2">
                        Behind
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell>{terminal.appVersion ?? "—"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </AreaCard>
  );
}

function HealthBody({ health }: { health: SystemHealthDto }) {
  const { can } = useSession();
  const { api: server, database, worker } = health;
  const replica = replicaText(database.replica);
  return (
    <div className="flex flex-col gap-6">
      <Problems health={health} />
      <div className="grid gap-6 lg:grid-cols-3">
        <AreaCard area="api" health={health}>
          <DetailList
            items={[
              { label: "Release", value: server.version },
              { label: "Environment", value: server.environment },
              { label: "Running for", value: formatUptime(server.uptimeSeconds) },
              { label: "Started", value: formatDateTime(server.startedAt) },
            ]}
          />
        </AreaCard>
        <AreaCard area="database" health={health}>
          <DetailList
            items={[
              { label: "Round trip", value: latencyText(database.latencyMs) },
              { label: "Size", value: formatBytes(database.sizeBytes) },
              {
                label: "Migrations applied",
                value:
                  database.migrationsApplied === null
                    ? "Not readable by the API"
                    : database.migrationsApplied.toLocaleString("en-US"),
              },
              { label: "Last migration", value: when(database.lastMigrationAt, "—") },
              {
                label: "Reports replica",
                value: <Badge tone={replica.tone}>{replica.label}</Badge>,
              },
            ]}
          />
        </AreaCard>
        <AreaCard
          area="worker"
          health={health}
          action={
            can("job.view") ? (
              <Link href="/settings/jobs" className="text-sm text-primary hover:underline">
                Open background jobs
              </Link>
            ) : null
          }
        >
          <DetailList
            items={[
              { label: "Last job run", value: when(worker.lastRunAt) },
              { label: "Running now", value: worker.runningNow.toLocaleString("en-US") },
              { label: "Failed in 24 hours", value: worker.failedLast24h.toLocaleString("en-US") },
            ]}
          />
          {worker.failingJobs.length > 0 ? (
            <div className="flex flex-col gap-1 text-sm">
              <h3 className="font-medium">Last run failed</h3>
              <ul className="flex flex-col gap-1">
                {worker.failingJobs.map((job) => (
                  <li key={job.job} className="flex justify-between gap-2">
                    <span className="font-mono">{job.job}</span>
                    <span className="text-muted-foreground">{formatRelative(job.failedAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </AreaCard>
      </div>
      <BackupCard health={health} />
      <TerminalsCard health={health} />
      <RetentionCard />
      {can("settings.view") ? (
        <p className="text-sm text-muted-foreground">
          When a till counts as offline or behind, and how old a backup may be, are set under{" "}
          <Link href="/settings/rules#rules-security" className="text-primary hover:underline">
            Operating rules → Sign-in security
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}

/** ADM-05 (D-230): API, database, jobs, backups and tills in one place, worst problem first. */
export function SystemHealth() {
  const health = useQuery({
    queryKey: queryKeys.systemHealth,
    queryFn: () => api.get<SystemHealthDto>("/system/health"),
    refetchInterval: REFRESH_MS,
  });
  const level = health.data ? HEALTH_LEVEL_TEXT[health.data.level] : null;
  return (
    <>
      <PageHeader
        title="System health"
        description="Whether the system is working: the API, the database, background jobs, backups and the tills."
        meta={
          level && health.data ? (
            <>
              <Badge tone={level.tone}>
                <HeartPulse aria-hidden />
                {level.label}
              </Badge>
              <span className="text-xs text-muted-foreground">
                Checked {formatRelative(health.data.checkedAt)}
              </span>
            </>
          ) : null
        }
        primaryAction={
          <Button
            variant="outline"
            disabled={health.isFetching}
            onClick={() => void health.refetch()}
          >
            <RotateCw aria-hidden />
            {health.isFetching ? "Checking…" : "Check again"}
          </Button>
        }
      />
      <HealthState health={health} />
    </>
  );
}

function HealthState({ health }: { health: ReturnType<typeof useQuery<SystemHealthDto>> }) {
  if (health.isPending) return <PageSkeleton />;
  if (health.isError) {
    return <ErrorState error={health.error} onRetry={() => void health.refetch()} />;
  }
  return <HealthBody health={health.data} />;
}
