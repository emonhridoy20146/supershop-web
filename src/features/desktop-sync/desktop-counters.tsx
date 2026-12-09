"use client";

import type { TerminalSyncDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Flag,
  KeyRound,
  KeySquare,
  ListChecks,
  MonitorCog,
  MoreHorizontal,
  Upload,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { useListState } from "@/components/data-table/use-list-state";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSession } from "@/features/auth/session";
import { useAllBranches } from "@/features/settings/common";
import { DetailList } from "@/features/settings/detail-list";
import { formatDateTime } from "@/lib/format";
import { useDesktopCounters } from "./api";
import { HealthBadge, LevelText, useNow, When } from "./badges";
import {
  clockLevel,
  clockText,
  counterFlagsHref,
  counterTitle,
  HEALTH_TEXT,
  SYNC_REVIEW_PATH,
  unsentLevel,
  unsentText,
} from "./model";

// Code-split (05 §11, D-229): the dialogs load when a counter action is first used.
const RegistrationCodeDialog = dynamic(
  async () => (await import("./counter-dialogs")).RegistrationCodeDialog,
);
const RevokeKeyDialog = dynamic(async () => (await import("./counter-dialogs")).RevokeKeyDialog);
const UploadExportDialog = dynamic(
  async () => (await import("./counter-dialogs")).UploadExportDialog,
);

const HEALTH_FILTERS = [
  { value: "", label: "Any health" },
  { value: "attention", label: "Needs attention" },
  { value: "alert", label: HEALTH_TEXT.alert.label },
  { value: "warn", label: HEALTH_TEXT.warn.label },
  { value: "ok", label: HEALTH_TEXT.ok.label },
  { value: "unregistered", label: HEALTH_TEXT.unregistered.label },
] as const;

/** Worst first, so the counters that need someone are at the top. */
const HEALTH_ORDER: Readonly<Record<TerminalSyncDto["health"], number>> = {
  alert: 0,
  warn: 1,
  unregistered: 2,
  ok: 3,
};

function matchesHealth(counter: TerminalSyncDto, filter: string): boolean {
  if (!filter) return true;
  if (filter === "attention") return counter.health === "alert" || counter.health === "warn";
  return counter.health === filter;
}

type Open = (kind: "details" | "code" | "revoke" | "upload", counter: TerminalSyncDto) => void;

function CounterActions({ counter, onOpen }: { counter: TerminalSyncDto; onOpen: Open }) {
  const { can } = useSession();
  const router = useRouter();
  const manage = can("terminal.manage");
  const review = can("sync.review");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Actions for ${counterTitle(counter)}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      {/* The menu renders in a portal, but React events still bubble to the row, which opens. */}
      <DropdownMenuContent
        align="end"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <DropdownMenuItem onSelect={() => onOpen("details", counter)}>
          <MonitorCog aria-hidden />
          Details
        </DropdownMenuItem>
        {manage && counter.isActive ? (
          <DropdownMenuItem onSelect={() => onOpen("code", counter)}>
            <KeyRound aria-hidden />
            Registration code
          </DropdownMenuItem>
        ) : null}
        {review && counter.registered ? (
          <DropdownMenuItem onSelect={() => onOpen("upload", counter)}>
            <Upload aria-hidden />
            Upload unsent export
          </DropdownMenuItem>
        ) : null}
        {review ? (
          <DropdownMenuItem onSelect={() => router.push(counterFlagsHref(counter.terminalId))}>
            <Flag aria-hidden />
            Open flags
          </DropdownMenuItem>
        ) : null}
        {manage && counter.registered ? (
          <DropdownMenuItem destructive onSelect={() => onOpen("revoke", counter)}>
            <KeySquare aria-hidden />
            Revoke key
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FlagsLink({ counter }: { counter: TerminalSyncDto }) {
  const { can } = useSession();
  if (counter.openFlags === 0) return <span className="text-muted-foreground">None</span>;
  const text = `${counter.openFlags} open`;
  if (!can("sync.review")) return <span>{text}</span>;
  return (
    <Link href={counterFlagsHref(counter.terminalId)} className="text-primary hover:underline">
      {text}
    </Link>
  );
}

function useColumns(now: Date, onOpen: Open): ColumnDef<TerminalSyncDto>[] {
  return useMemo(
    () => [
      {
        id: "counter",
        header: "Counter",
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="font-mono font-medium whitespace-nowrap">
              {row.original.branch.code}-{row.original.code}
            </span>
            <span className="truncate text-sm">{row.original.name}</span>
            <span className="truncate text-xs text-muted-foreground">
              {row.original.branch.name}
            </span>
          </span>
        ),
        meta: { label: "Counter", csv: (counter) => counterTitle(counter) },
      },
      {
        id: "health",
        header: "Health",
        cell: ({ row }) => (
          <span className="flex flex-wrap gap-1">
            <HealthBadge health={row.original.health} />
            {row.original.isActive ? null : <StatusBadge status="inactive" />}
          </span>
        ),
        meta: { label: "Health", csv: (counter) => HEALTH_TEXT[counter.health].label },
      },
      {
        id: "lastSyncAt",
        header: "Last sync",
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            <When at={row.original.lastSyncAt} />
          </span>
        ),
        meta: { label: "Last sync", csv: (counter) => counter.lastSyncAt ?? "" },
      },
      {
        id: "unsent",
        header: "Unsent",
        cell: ({ row }) => (
          <LevelText level={unsentLevel(row.original, now)}>
            {unsentText(row.original, now)}
          </LevelText>
        ),
        meta: { label: "Unsent", csv: (counter) => unsentText(counter, now) },
      },
      {
        id: "rejected",
        header: "Refused",
        cell: ({ row }) => {
          const count = row.original.rejectedCount;
          if (count === null) return <span className="text-muted-foreground">—</span>;
          return <LevelText level={count > 0 ? "alert" : "ok"}>{count}</LevelText>;
        },
        meta: { label: "Refused", align: "right", csv: (counter) => counter.rejectedCount },
      },
      {
        id: "clock",
        header: "Clock",
        // Server − counter, as the counter last measured it.
        cell: ({ row }) => (
          <LevelText level={clockLevel(row.original.clockOffsetMs)}>
            {clockText(row.original.clockOffsetMs)}
          </LevelText>
        ),
        meta: {
          label: "Clock",
          lowPriority: true,
          csv: (counter) => clockText(counter.clockOffsetMs),
        },
      },
      {
        id: "appVersion",
        header: "Version",
        cell: ({ row }) => <span className="font-mono">{row.original.appVersion ?? "—"}</span>,
        meta: { label: "Version", lowPriority: true, csv: (counter) => counter.appVersion },
      },
      {
        id: "deviceName",
        header: "Computer",
        cell: ({ row }) =>
          row.original.deviceName ?? <span className="text-muted-foreground">—</span>,
        meta: { label: "Computer", lowPriority: true, csv: (counter) => counter.deviceName },
      },
      {
        id: "openFlags",
        header: "Flags",
        cell: ({ row }) => (
          <span className="whitespace-nowrap">
            <FlagsLink counter={row.original} />
          </span>
        ),
        meta: { label: "Flags", csv: (counter) => counter.openFlags },
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row }) => <CounterActions counter={row.original} onOpen={onOpen} />,
        enableHiding: false,
        meta: { label: "Actions" },
      },
    ],
    [now, onOpen],
  );
}

/** One counter's sync facts and its actions (the row opens it). */
function CounterDetails({
  counter,
  onOpenChange,
  onOpen,
}: {
  counter: TerminalSyncDto | null;
  onOpenChange: (open: boolean) => void;
  onOpen: Open;
}) {
  const { can } = useSession();
  const now = useNow(30_000);
  return (
    <Dialog open={counter !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        {counter ? (
          <>
            <DialogHeader>
              <DialogTitle>{counterTitle(counter)}</DialogTitle>
              <DialogDescription>Desktop POS in {counter.branch.name}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-2">
              <HealthBadge health={counter.health} />
              {counter.isActive ? null : <StatusBadge status="inactive" />}
            </div>
            <DetailList
              items={[
                { label: "Computer", value: counter.deviceName ?? "—" },
                {
                  label: "Registered",
                  value: counter.registeredAt
                    ? formatDateTime(counter.registeredAt)
                    : "Not registered",
                },
                { label: "App version", value: counter.appVersion ?? "—" },
                { label: "Last seen", value: <When at={counter.lastSeenAt} /> },
                { label: "Last sync (pull)", value: <When at={counter.lastSyncAt} /> },
                { label: "Last upload (push)", value: <When at={counter.lastPushAt} /> },
                {
                  label: "Unsent on the counter",
                  value: (
                    <LevelText level={unsentLevel(counter, now)}>
                      {unsentText(counter, now)}
                    </LevelText>
                  ),
                },
                {
                  label: "Refused, still on the counter",
                  value:
                    counter.rejectedCount === null
                      ? "Not reported yet"
                      : String(counter.rejectedCount),
                },
                {
                  label: "Clock against the server",
                  value: (
                    <LevelText level={clockLevel(counter.clockOffsetMs)}>
                      {clockText(counter.clockOffsetMs)}
                    </LevelText>
                  ),
                },
                { label: "Open review flags", value: <FlagsLink counter={counter} /> },
                ...(counter.pendingCodeExpiresAt
                  ? [
                      {
                        label: "Unused registration code",
                        value: `Valid until ${formatDateTime(counter.pendingCodeExpiresAt)}`,
                      },
                    ]
                  : []),
              ]}
            />
            <DialogFooter className="flex-wrap">
              {can("terminal.manage") && counter.registered ? (
                <Button
                  variant="outline"
                  className="text-destructive-strong"
                  onClick={() => onOpen("revoke", counter)}
                >
                  <KeySquare aria-hidden />
                  Revoke key
                </Button>
              ) : null}
              {can("sync.review") && counter.registered ? (
                <Button variant="outline" onClick={() => onOpen("upload", counter)}>
                  <Upload aria-hidden />
                  Upload unsent export
                </Button>
              ) : null}
              {can("terminal.manage") && counter.isActive ? (
                <Button onClick={() => onOpen("code", counter)}>
                  <KeyRound aria-hidden />
                  Registration code
                </Button>
              ) : null}
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Task 9.10 (DSK-03, docs/08 §7): every desktop counter's sync state — health, last sync,
 * unsent documents and their age, refused ones, clock — with registration codes, key revoking
 * and the unsent-export upload.
 */
export function DesktopCounters() {
  const { can } = useSession();
  const router = useRouter();
  const now = useNow(30_000);
  const branches = useAllBranches();
  const list = useListState({ sort: "health", filters: { branchId: "", health: "" } });
  const { state, update, defaults } = list;
  const counters = useDesktopCounters(state.filters.branchId ?? "");
  const [details, setDetails] = useState<string | null>(null);
  const [coding, setCoding] = useState<TerminalSyncDto | null>(null);
  const [revoking, setRevoking] = useState<TerminalSyncDto | null>(null);
  const [uploading, setUploading] = useState<{ counter: TerminalSyncDto | null } | null>(null);

  const open = useMemo<Open>(
    () => (kind, counter) => {
      setDetails(null);
      if (kind === "details") setDetails(counter.terminalId);
      if (kind === "code") setCoding(counter);
      if (kind === "revoke") setRevoking(counter);
      if (kind === "upload") setUploading({ counter });
    },
    [],
  );
  const columns = useColumns(now, open);

  const all = useMemo(() => counters.data ?? [], [counters.data]);
  const matching = useMemo(
    () =>
      all
        .filter((counter) => matchesHealth(counter, state.filters.health ?? ""))
        .sort(
          (a, b) =>
            HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health] ||
            `${a.branch.code}-${a.code}`.localeCompare(`${b.branch.code}-${b.code}`),
        ),
    [all, state.filters.health],
  );
  const rows = matching.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
  const activeCount = Object.entries(state.filters).filter(
    ([key, value]) => value !== defaults.filters[key],
  ).length;
  const clear = () => update({ branchId: "", health: "" });
  const counts = all.reduce<Record<TerminalSyncDto["health"], number>>(
    (sum, counter) => ({ ...sum, [counter.health]: sum[counter.health] + 1 }),
    { alert: 0, warn: 0, ok: 0, unregistered: 0 },
  );
  const opened = all.find((counter) => counter.terminalId === details) ?? null;

  return (
    <>
      <PageHeader
        title="Desktop counters"
        description="Offline desktop POS counters: whether each one is syncing, what it still holds unsent, and its registration."
        breadcrumbs={[
          { label: "Settings", href: "/settings" },
          { label: "Terminals", href: "/settings/terminals" },
          { label: "Desktop counters" },
        ]}
        primaryAction={
          can("sync.review") ? (
            <Button variant="outline" onClick={() => setUploading({ counter: null })}>
              <Upload aria-hidden />
              Upload unsent export
            </Button>
          ) : undefined
        }
        actions={
          can("sync.review")
            ? [
                {
                  label: "Sync review queue",
                  icon: ListChecks,
                  onSelect: () => router.push(SYNC_REVIEW_PATH),
                },
              ]
            : []
        }
      />
      {all.length > 0 ? (
        <ul aria-label="Counters by health" className="mb-4 flex flex-wrap gap-2">
          {(["alert", "warn", "ok", "unregistered"] as const).map((health) => (
            <li key={health}>
              <button
                type="button"
                onClick={() => update({ health: state.filters.health === health ? "" : health })}
                aria-pressed={state.filters.health === health}
                className="flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm hover:bg-accent aria-pressed:border-primary"
              >
                <HealthBadge health={health} />
                <span className="font-semibold tabular-nums">{counts[health]}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <DataTable
        screen="settings.desktop-counters"
        columns={columns}
        rows={counters.isPending ? undefined : rows}
        total={matching.length}
        loading={counters.isPending}
        error={counters.error}
        onRetry={() => void counters.refetch()}
        page={state.page}
        pageSize={state.pageSize}
        sort="health"
        onPageChange={(page) => update({ page })}
        onPageSizeChange={(pageSize) => update({ pageSize })}
        onSortChange={() => undefined}
        getRowId={(counter) => counter.terminalId}
        onOpen={(counter) => open("details", counter)}
        caption="Desktop counters"
        exportName="desktop-counters"
        exportRows={() => Promise.resolve(matching)}
        toolbar={
          <FilterBar
            filters={[
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "All branches" },
                  ...(branches.data ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
              {
                key: "health",
                label: "Health",
                value: state.filters.health ?? "",
                options: HEALTH_FILTERS,
                onChange: (health) => update({ health }),
              },
            ]}
            activeCount={activeCount}
            onClear={clear}
          />
        }
        renderCard={(counter) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium break-words">{counterTitle(counter)}</span>
              <HealthBadge health={counter.health} />
            </div>
            <span className="text-sm text-muted-foreground">
              Last sync <When at={counter.lastSyncAt} />
            </span>
            <LevelText className="text-sm" level={unsentLevel(counter, now)}>
              {unsentText(counter, now)}
            </LevelText>
            {clockLevel(counter.clockOffsetMs) === "ok" ? null : (
              <LevelText className="text-sm" level="warn">
                {clockText(counter.clockOffsetMs)}
              </LevelText>
            )}
          </div>
        )}
        empty={
          activeCount > 0 ? (
            <EmptyState
              icon={MonitorCog}
              title="No desktop counters match"
              description="Try other filters or clear them."
              action={
                <Button variant="outline" onClick={clear}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={MonitorCog}
              title="No desktop counters yet"
              description="Add a terminal of type Desktop POS, then issue it a registration code here."
              action={
                can("terminal.manage") ? (
                  <Button asChild>
                    <Link href="/settings/terminals">Go to terminals</Link>
                  </Button>
                ) : undefined
              }
            />
          )
        }
      />
      <CounterDetails
        counter={opened}
        onOpenChange={(next) => !next && setDetails(null)}
        onOpen={open}
      />
      {coding ? (
        <RegistrationCodeDialog
          counter={coding}
          onOpenChange={(next) => !next && setCoding(null)}
        />
      ) : null}
      {revoking ? (
        <RevokeKeyDialog counter={revoking} onOpenChange={(next) => !next && setRevoking(null)} />
      ) : null}
      {uploading ? (
        <UploadExportDialog
          open
          counter={uploading.counter}
          counters={all}
          onOpenChange={(next) => !next && setUploading(null)}
        />
      ) : null}
    </>
  );
}
