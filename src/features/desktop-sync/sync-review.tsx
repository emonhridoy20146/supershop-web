"use client";

import {
  SYNC_DOCUMENT_TYPE_LABELS,
  SYNC_DOCUMENT_TYPES,
  SYNC_FLAG_KIND_LABELS,
  SYNC_FLAG_KINDS,
  type SyncFlagDto,
  type SyncFlagStatus,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCheck, CheckCircle2, ExternalLink, Flag, MonitorCog } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useDesktopCounters, useResolveFlags, useSyncFlag } from "./api";
import { When } from "./badges";
import {
  DESKTOP_COUNTERS_PATH,
  detailEntries,
  documentHref,
  documentText,
  desktopSyncKeys,
  SYNC_REVIEW_PATH,
  syncFlagRoute,
} from "./model";

const NOTE_MAX = 500;

function FlagStatusBadge({ status }: { status: SyncFlagStatus }) {
  return status === "open" ? (
    <Badge tone="warning">
      <Flag aria-hidden />
      Open
    </Badge>
  ) : (
    <Badge tone="success">
      <CheckCircle2 aria-hidden />
      Resolved
    </Badge>
  );
}

const counterText = (flag: SyncFlagDto): string =>
  `${flag.branch.code}-${flag.terminal.code} · ${flag.terminal.name}`;

function DocumentRef({ flag }: { flag: SyncFlagDto }) {
  const href = documentHref(flag);
  // The number stays on one line; only the space after the document type may wrap.
  const label = (
    <>
      {SYNC_DOCUMENT_TYPE_LABELS[flag.docType]}{" "}
      {flag.docRef ? <span className="font-mono whitespace-nowrap">{flag.docRef}</span> : null}
    </>
  );
  if (!href) return <span>{label}</span>;
  return (
    <Link href={href} className="text-primary hover:underline">
      {label}
    </Link>
  );
}

const columns: ColumnDef<SyncFlagDto>[] = [
  {
    id: "kind",
    header: "Flag",
    cell: ({ row }) => (
      <span className="flex max-w-md min-w-48 flex-col">
        <span className="font-medium">{SYNC_FLAG_KIND_LABELS[row.original.kind]}</span>
        {/* The message only says more when it is not the kind's own words again. */}
        {row.original.message.toLowerCase() !==
        SYNC_FLAG_KIND_LABELS[row.original.kind].toLowerCase() ? (
          <span className="text-sm break-words text-muted-foreground">{row.original.message}</span>
        ) : null}
      </span>
    ),
    meta: {
      label: "Flag",
      csv: (flag) => `${SYNC_FLAG_KIND_LABELS[flag.kind]}: ${flag.message}`,
    },
  },
  {
    id: "document",
    header: "Document",
    cell: ({ row }) => <DocumentRef flag={row.original} />,
    meta: { label: "Document", csv: (flag) => documentText(flag) },
  },
  {
    id: "counter",
    header: "Counter",
    cell: ({ row }) => (
      <span className="font-mono text-sm whitespace-nowrap">
        {row.original.branch.code}-{row.original.terminal.code}
        <span className="block font-sans text-xs text-muted-foreground">
          {row.original.terminal.name}
        </span>
      </span>
    ),
    meta: { label: "Counter", csv: (flag) => counterText(flag) },
  },
  {
    id: "cashier",
    header: "Cashier",
    cell: ({ row }) =>
      row.original.cashier?.name ?? <span className="text-muted-foreground">—</span>,
    meta: { label: "Cashier", lowPriority: true, csv: (flag) => flag.cashier?.name ?? "" },
  },
  {
    id: "createdAt",
    header: "When",
    cell: ({ row }) => (
      <span className="flex flex-col text-sm whitespace-nowrap">
        <When at={row.original.documentAt} />
        <span className="text-xs text-muted-foreground">
          Received <When at={row.original.createdAt} />
        </span>
      </span>
    ),
    meta: {
      label: "When",
      sortField: "createdAt",
      csv: (flag) => flag.documentAt,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <FlagStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (flag) => (flag.status === "open" ? "Open" : "Resolved") },
  },
];

/**
 * Task 9.10 (docs/08 §5–6): differences offline documents raised — prices, totals, stock, credit,
 * approvals given at the counter, refused documents — for a manager to settle with a note.
 */
export function SyncReviewList() {
  const router = useRouter();
  const branches = useAllBranches();
  const screen = useListScreen<SyncFlagDto>({
    screen: "sync-review",
    path: "/sync-flags",
    queryKey: desktopSyncKeys.flags,
    sort: "-createdAt",
    filters: {
      status: "open",
      kind: "",
      branchId: "",
      terminalId: "",
      docType: "",
      from: "",
      to: "",
    },
  });
  const { state, update } = screen;
  const counters = useDesktopCounters(state.filters.branchId ?? "");
  const resolve = useResolveFlags();

  return (
    <>
      <PageHeader
        title="Sync review"
        description="What offline counters did that the server would have stopped or priced differently. Check each with the cashier, put it right with the usual documents (a return, an adjustment), then resolve it with a note."
        actions={[
          {
            label: "Desktop counters",
            icon: MonitorCog,
            onSelect: () => router.push(DESKTOP_COUNTERS_PATH),
          },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(flag) => flag.id}
        onOpen={(flag) => router.push(syncFlagRoute(flag.id))}
        caption="Sync review flags"
        exportName="sync-review"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "open",
                options: [
                  { value: "open", label: "Open" },
                  { value: "resolved", label: "Resolved" },
                  { value: "all", label: "Open or resolved" },
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [
                  { value: "", label: "Every kind" },
                  ...SYNC_FLAG_KINDS.map((kind) => ({
                    value: kind,
                    label: SYNC_FLAG_KIND_LABELS[kind],
                  })),
                ],
                onChange: (kind) => update({ kind }),
              },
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
                onChange: (branchId) => update({ branchId, terminalId: "" }),
              },
              {
                key: "terminalId",
                label: "Counter",
                value: state.filters.terminalId ?? "",
                options: [
                  { value: "", label: "All counters" },
                  ...(counters.data ?? []).map((counter) => ({
                    value: counter.terminalId,
                    label: `${counter.branch.code}-${counter.code} · ${counter.name}`,
                  })),
                ],
                onChange: (terminalId) => update({ terminalId }),
              },
              {
                key: "docType",
                label: "Document",
                value: state.filters.docType ?? "",
                options: [
                  { value: "", label: "Every document" },
                  ...SYNC_DOCUMENT_TYPES.map((docType) => ({
                    value: docType,
                    label: SYNC_DOCUMENT_TYPE_LABELS[docType],
                  })),
                ],
                onChange: (docType) => update({ docType }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(flag) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium break-words">
                {SYNC_FLAG_KIND_LABELS[flag.kind]}
              </span>
              <FlagStatusBadge status={flag.status} />
            </div>
            <span className="text-sm break-words text-muted-foreground">{flag.message}</span>
            <span className="text-sm">
              {documentText(flag)} · {flag.branch.code}-{flag.terminal.code}
              {flag.cashier ? ` · ${flag.cashier.name}` : ""}
            </span>
            <span className="text-xs text-muted-foreground">
              <When at={flag.documentAt} />
            </span>
          </div>
        )}
        empty={
          screen.filtered ? (
            <EmptyState
              icon={Flag}
              title="No flags match"
              description="Try other filters or clear them."
              action={
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={CheckCheck}
              title="Nothing to review"
              description="Offline counters have raised no open flags. New ones appear here as counters sync."
            />
          )
        }
        bulkActions={[
          {
            label: "Resolve",
            icon: CheckCheck,
            requireReason: true,
            reasonLabel: "Resolution note",
            appliesTo: (flag) => flag.status === "open",
            describe: (flag) => `${SYNC_FLAG_KIND_LABELS[flag.kind]} · ${documentText(flag)}`,
            run: (flag, note) => resolve.mutateAsync({ ids: [flag.id], note }),
            runAll: (flags, note) =>
              resolve.mutateAsync({ ids: flags.map((flag) => flag.id), note }),
          },
        ]}
      />
    </>
  );
}

/** One flag: what differed, its details, and its resolution. */
export function SyncFlagPage({ id }: { id: string }) {
  const item = useSyncFlag(id);
  const crumbs = [{ label: "Sync review", href: SYNC_REVIEW_PATH }];
  if (item.isPending || item.isError) {
    return (
      <>
        <PageHeader title="Sync flag" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  }
  const flag = item.data;
  const entries = detailEntries(flag.details);
  const href = documentHref(flag);
  return (
    <DocumentPage
      title={SYNC_FLAG_KIND_LABELS[flag.kind]}
      breadcrumbs={[...crumbs, { label: documentText(flag) }]}
      status={<FlagStatusBadge status={flag.status} />}
      facts={[
        { label: "Counter", value: counterText(flag) },
        { label: "Document", value: <DocumentRef flag={flag} /> },
        { label: "Cashier", value: flag.cashier?.name ?? "—" },
        { label: "Made", value: formatDateTime(flag.documentAt) },
      ]}
      tabs={[
        {
          value: "flag",
          label: "Flag",
          content: (
            <div className="flex max-w-3xl flex-col gap-6">
              <section aria-labelledby="flag-message-title" className="flex flex-col gap-1">
                <h2 id="flag-message-title" className="font-semibold">
                  What happened
                </h2>
                <p className="text-sm break-words whitespace-pre-line">{flag.message}</p>
                <p className="text-sm text-muted-foreground">
                  Received {formatDateTime(flag.createdAt)} from {counterText(flag)} (
                  {flag.branch.name}).
                </p>
                {href ? (
                  <Link
                    href={href}
                    className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
                  >
                    <ExternalLink aria-hidden className="size-4" />
                    Open the sale
                  </Link>
                ) : null}
              </section>
              <section aria-labelledby="flag-details-title" className="flex flex-col gap-2">
                <h2 id="flag-details-title" className="font-semibold">
                  Details
                </h2>
                {entries.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No further details.</p>
                ) : (
                  <dl className="flex flex-col divide-y rounded-md border text-sm">
                    {entries.map((entry) => (
                      <div
                        key={entry.key}
                        className="flex flex-col gap-0.5 px-3 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                      >
                        <dt className="shrink-0 text-muted-foreground">{entry.label}</dt>
                        <dd
                          className={cn(
                            "min-w-0 break-words sm:text-right",
                            entry.mono && "font-mono",
                          )}
                        >
                          {entry.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>
              <section aria-labelledby="flag-resolution-title" className="flex flex-col gap-2">
                <h2 id="flag-resolution-title" className="font-semibold">
                  Resolution
                </h2>
                {flag.status === "resolved" ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      Resolved {flag.resolvedAt ? formatDateTime(flag.resolvedAt) : ""}
                      {flag.resolvedBy ? ` by ${flag.resolvedBy.name}` : ""}
                    </p>
                    <p className="text-sm break-words whitespace-pre-line">{flag.resolution}</p>
                  </>
                ) : (
                  <ResolveForm flag={flag} />
                )}
              </section>
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "sync_flag", entityId: flag.id }}
    />
  );
}

function ResolveForm({ flag }: { flag: SyncFlagDto }) {
  const { can } = useSession();
  const mutation = useResolveFlags();
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | undefined>();
  if (!can("sync.review")) {
    return <p className="text-sm text-muted-foreground">Open: not resolved yet.</p>;
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setProblem(null);
        if (!note.trim()) return setNoteError("Write what was checked or done");
        setNoteError(undefined);
        mutation.mutate(
          { ids: [flag.id], note: note.trim() },
          {
            onSuccess: () => toast.success("Flag resolved"),
            onError: (error) => setProblem(errorMessage(error)),
          },
        );
      }}
    >
      <Field
        id="flag-note"
        label="Resolution note"
        required
        hint="What you checked and what was done, e.g. “Price agreed by the manager; no refund due.”"
        error={noteError}
      >
        <Textarea
          id="flag-note"
          value={note}
          maxLength={NOTE_MAX}
          rows={3}
          aria-invalid={noteError ? true : undefined}
          aria-describedby={noteError ? "flag-note-error" : "flag-note-hint"}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem} />
      <div>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <CheckCheck aria-hidden />
          {mutation.isPending ? "Resolving…" : "Resolve flag"}
        </Button>
      </div>
    </form>
  );
}
