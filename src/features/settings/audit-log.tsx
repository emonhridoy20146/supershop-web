"use client";

import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  type AuditChainProblem,
  type AuditEntryDetailDto,
  type AuditEntryDto,
  type AuditVerificationDto,
  type UserListItemDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Link2, ScrollText, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { changedFields } from "@/components/activity-timeline";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { describeUserAgent } from "@/lib/user-agent";
import { fetchAllPages, useVerifyAudit } from "./api";
import { errorMessage, useAllBranches } from "./common";
import { DetailList } from "./detail-list";
import { InvoiceChainResult, useInvoiceChainCheck } from "./invoice-chains";
import { useListScreen } from "./list-screen";

const actionLabels = AUDIT_ACTIONS as Readonly<Record<string, string>>;
const entityLabels = AUDIT_ENTITY_TYPES as Readonly<Record<string, string>>;

const ACTION_OPTIONS = [
  { value: "", label: "All actions" },
  ...Object.entries(AUDIT_ACTIONS)
    .map(([value, label]) => ({ value, label }))
    .sort((left, right) => left.label.localeCompare(right.label)),
];
const ENTITY_OPTIONS = [
  { value: "", label: "All records" },
  ...Object.entries(AUDIT_ENTITY_TYPES)
    .map(([value, label]) => ({ value, label }))
    .sort((left, right) => left.label.localeCompare(right.label)),
];

/** Records that have their own page. */
const ENTITY_LINKS: Readonly<Record<string, (id: string) => string>> = {
  user: (id) => `/settings/users/${id}`,
  role: (id) => `/settings/roles/${id}`,
  branch: (id) => `/settings/branches/${id}`,
};

const PROBLEM_TEXT: Readonly<Record<AuditChainProblem, string>> = {
  missing_row: "an entry is missing",
  broken_link: "an entry does not follow the one before it",
  altered_row: "an entry was changed after it was written",
  head_mismatch: "the newest entries were removed",
};

function actionLabel(entry: AuditEntryDto): string {
  return actionLabels[entry.action] ?? entry.action;
}

function When({ at }: { at: string }) {
  return (
    <time dateTime={at} title={formatDateTime(at)} className="whitespace-nowrap tabular-nums">
      {formatRelative(at)}
    </time>
  );
}

const columns: ColumnDef<AuditEntryDto>[] = [
  {
    id: "at",
    header: "When",
    cell: ({ row }) => <When at={row.original.at} />,
    meta: { label: "When", sortField: "at", csv: (entry) => entry.at },
  },
  {
    id: "actor",
    header: "Who",
    cell: ({ row }) => <span className="font-medium">{row.original.actor?.name ?? "System"}</span>,
    meta: { label: "Who", csv: (entry) => entry.actor?.name ?? "System" },
  },
  {
    id: "action",
    header: "What",
    cell: ({ row }) => (
      <div className="flex min-w-0 max-w-md flex-col">
        <span>{actionLabel(row.original)}</span>
        {row.original.reason ? (
          <span className="truncate text-xs text-muted-foreground">“{row.original.reason}”</span>
        ) : null}
      </div>
    ),
    meta: { label: "What", csv: (entry) => actionLabel(entry) },
  },
  {
    id: "entityType",
    header: "Record",
    cell: ({ row }) => entityLabels[row.original.entityType] ?? row.original.entityType,
    meta: {
      label: "Record",
      lowPriority: true,
      csv: (entry) => entityLabels[entry.entityType] ?? entry.entityType,
    },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) =>
      row.original.branch ? <span className="font-mono">{row.original.branch.code}</span> : "—",
    meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch?.code ?? "" },
  },
  {
    id: "ip",
    header: "IP address",
    cell: ({ row }) => <span className="font-mono text-xs">{row.original.ip ?? "—"}</span>,
    meta: { label: "IP address", lowPriority: true, csv: (entry) => entry.ip ?? "" },
  },
  {
    id: "reason",
    header: "Reason",
    cell: ({ row }) => row.original.reason ?? "—",
    meta: { label: "Reason", lowPriority: true, csv: (entry) => entry.reason ?? "" },
  },
];

function EntryDetail({ entry }: { entry: AuditEntryDto }) {
  const detail = useQuery({
    queryKey: queryKeys.auditEntry(entry.id),
    queryFn: () => api.get<AuditEntryDetailDto>(`/audit/${entry.id}`),
  });
  const link = entry.entityId ? ENTITY_LINKS[entry.entityType]?.(entry.entityId) : undefined;
  const changes = detail.data ? changedFields(detail.data.before, detail.data.after) : [];

  return (
    <div className="flex flex-col gap-5">
      <DetailList
        items={[
          { label: "When", value: formatDateTime(entry.at) },
          {
            label: "Who",
            value: entry.actor ? (
              <>
                {entry.actor.name}
                {entry.actorRole ? (
                  <span className="text-muted-foreground"> · {entry.actorRole}</span>
                ) : null}
              </>
            ) : (
              "System"
            ),
          },
          {
            label: "Record",
            value: (
              <>
                {entityLabels[entry.entityType] ?? entry.entityType}
                {link ? (
                  <>
                    {" · "}
                    <Link
                      href={link}
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      Open
                    </Link>
                  </>
                ) : null}
              </>
            ),
          },
          {
            label: "Branch",
            value: entry.branch ? `${entry.branch.code} · ${entry.branch.name}` : "—",
          },
          ...(entry.reason ? [{ label: "Reason", value: `“${entry.reason}”` }] : []),
          { label: "IP address", value: <span className="font-mono">{entry.ip ?? "—"}</span> },
          ...(detail.data
            ? [{ label: "Device", value: describeUserAgent(detail.data.userAgent, "web") }]
            : []),
          {
            label: "Request",
            value: <span className="font-mono text-xs">{entry.requestId ?? "—"}</span>,
          },
        ]}
      />

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">What changed</h3>
        {detail.isError ? (
          <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
        ) : detail.isPending ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : changes.length === 0 ? (
          <p className="text-sm text-muted-foreground">This action recorded no field changes.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-md border text-sm">
            {changes.map((change) => (
              <li key={change.field} className="flex flex-col gap-1 px-3 py-2">
                <span className="font-mono text-xs font-medium">{change.field}</span>
                <span className="grid grid-cols-1 gap-1 sm:grid-cols-2 sm:gap-3">
                  <span className="min-w-0 break-words">
                    <span className="text-xs text-muted-foreground">
                      {change.list ? "Removed " : "Before "}
                    </span>
                    <span className="text-destructive-strong">{change.from}</span>
                  </span>
                  <span className="min-w-0 break-words">
                    <span className="text-xs text-muted-foreground">
                      {change.list ? "Added " : "After "}
                    </span>
                    <span className="text-success-strong">{change.to}</span>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {detail.data ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Tamper seal</h3>
          <p className="text-xs text-muted-foreground">
            Each entry is sealed with the one before it, so a changed or removed entry breaks the
            chain.
          </p>
          <DetailList
            items={[
              { label: "Entry", value: <span className="tabular-nums">#{entry.seq}</span> },
              {
                label: "Seal",
                value: <span className="break-all font-mono text-xs">{detail.data.hash}</span>,
              },
              {
                label: "Previous seal",
                value: <span className="break-all font-mono text-xs">{detail.data.prevHash}</span>,
              },
            ]}
          />
        </section>
      ) : null}
    </div>
  );
}

function VerificationResult({ result }: { result: AuditVerificationDto }) {
  const rows = result.checkedRows.toLocaleString("en-US");
  if (result.ok)
    return (
      <Alert tone="success" title={`The audit log is intact: ${rows} entries checked`}>
        Checked {formatDateTime(result.verifiedAt)} up to entry #{result.lastSeq}. No entry has been
        changed or removed.
      </Alert>
    );
  return (
    <Alert tone="destructive" title="The audit log has been tampered with">
      {result.problem
        ? `At entry #${result.problem.seq}: ${PROBLEM_TEXT[result.problem.kind]}. `
        : null}
      Tell the owner now and keep the latest database backup. Checked{" "}
      {formatDateTime(result.verifiedAt)}.
    </Alert>
  );
}

/** ADM-01: who did what, when and from where, with before/after values and a tamper check. */
export function AuditLog() {
  const { can } = useSession();
  const branches = useAllBranches();
  const canSeeUsers = can("user.view");
  const users = useQuery({
    queryKey: queryKeys.users({ every: "all" }),
    queryFn: () => fetchAllPages<UserListItemDto>("/users", { status: "all", sort: "name" }),
    enabled: canSeeUsers,
    staleTime: 60_000,
  });
  const verify = useVerifyAudit();
  const chains = useInvoiceChainCheck();
  const [openId, setOpenId] = useState<string | null>(null);
  const screen = useListScreen<AuditEntryDto>({
    screen: "settings.audit",
    path: "/audit",
    queryKey: queryKeys.audit,
    sort: "-at",
    filters: { from: "", to: "", action: "", entityType: "", actorId: "", branchId: "" },
  });
  const { state, update } = screen;
  const opened = screen.result.data?.data.find((entry) => entry.id === openId) ?? null;

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every sign-in and every change, kept permanently. Entries cannot be edited or deleted."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Audit log" }]}
        primaryAction={
          can("audit.verify") ? (
            <Button
              variant="outline"
              onClick={() =>
                verify.mutate(undefined, { onError: (error) => toast.error(errorMessage(error)) })
              }
              disabled={verify.isPending}
              aria-busy={verify.isPending}
            >
              <ShieldCheck aria-hidden />
              {verify.isPending ? "Checking…" : "Check for tampering"}
            </Button>
          ) : undefined
        }
        actions={
          can("audit.verify")
            ? [
                {
                  label: chains.isPending ? "Checking invoices…" : "Check invoice chains",
                  icon: Link2,
                  disabled: chains.isPending,
                  onSelect: () =>
                    chains.mutate(undefined, {
                      onError: (error) => toast.error(errorMessage(error)),
                    }),
                },
              ]
            : []
        }
      />
      <div className="flex flex-col gap-4">
        {verify.data ? <VerificationResult result={verify.data} /> : null}
        {chains.data ? <InvoiceChainResult results={chains.data} /> : null}
        <DataTable
          {...screen.tableProps}
          hiddenColumns={{ ip: false, reason: false, ...screen.tableProps.hiddenColumns }}
          columns={columns}
          getRowId={(entry) => entry.id}
          onOpen={(entry) => setOpenId(entry.id)}
          caption="Audit log"
          exportName="audit-log"
          toolbar={
            <FilterBar
              search={{
                value: state.q,
                onChange: (q) => update({ q }),
                placeholder: "Search reason or request",
              }}
              dateRange={{
                from: state.filters.from ?? "",
                to: state.filters.to ?? "",
                onChange: ({ from, to }) => update({ from, to }),
              }}
              filters={[
                {
                  key: "action",
                  label: "Action",
                  value: state.filters.action ?? "",
                  options: ACTION_OPTIONS,
                  onChange: (action) => update({ action }),
                },
                {
                  key: "entityType",
                  label: "Record",
                  value: state.filters.entityType ?? "",
                  options: ENTITY_OPTIONS,
                  onChange: (entityType) => update({ entityType }),
                },
                ...(canSeeUsers
                  ? [
                      {
                        key: "actorId",
                        label: "Person",
                        value: state.filters.actorId ?? "",
                        options: [
                          { value: "", label: "Everyone" },
                          ...(users.data ?? []).map((user) => ({
                            value: user.id,
                            label: user.name,
                          })),
                        ],
                        onChange: (actorId: string) => update({ actorId }),
                      },
                    ]
                  : []),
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
              ]}
              activeCount={screen.activeCount}
              onClear={screen.clearFilters}
              extra={screen.savedViews}
            />
          }
          renderCard={(entry) => (
            <div className="flex flex-col gap-1">
              <span className="text-sm">
                <span className="font-medium">{entry.actor?.name ?? "System"}</span>{" "}
                <span className="text-muted-foreground">{actionLabel(entry).toLowerCase()}</span>
              </span>
              {entry.reason ? (
                <span className="truncate text-xs text-muted-foreground">“{entry.reason}”</span>
              ) : null}
              <span className="text-xs text-muted-foreground">
                <When at={entry.at} />
                {entry.branch ? ` · ${entry.branch.code}` : ""}
              </span>
            </div>
          )}
          empty={
            <EmptyState
              icon={ScrollText}
              title={screen.filtered ? "No entries match" : "Nothing recorded yet"}
              description={
                screen.filtered
                  ? "Try a wider date range or clear the filters."
                  : "Sign-ins and changes appear here as they happen."
              }
              action={
                screen.filtered ? (
                  <Button variant="outline" onClick={screen.clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          }
        />
      </div>
      <Sheet open={opened !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        <SheetContent side="right">
          {opened ? (
            <>
              <div className="flex flex-col gap-1 pr-10">
                <SheetTitle className="text-lg font-semibold leading-tight">
                  {actionLabel(opened)}
                </SheetTitle>
                <SheetDescription className="text-sm text-muted-foreground">
                  {opened.actor?.name ?? "System"} · {formatDateTime(opened.at)}
                </SheetDescription>
              </div>
              <EntryDetail key={opened.id} entry={opened} />
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
