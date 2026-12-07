"use client";

import {
  APPROVAL_KIND_LABELS,
  APPROVAL_KINDS,
  paisa,
  type ApprovalInboxDto,
  type ApprovalItemDto,
  type ApprovalKind,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Inbox } from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryStates } from "nuqs";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime, formatRelative } from "@/lib/format";
import { WaitingRequestsNotice } from "@/features/workflow/approvals";

/** Oldest first: what has waited longest is done first. Own requests go last (someone else must act). */
export function sortInbox(items: readonly ApprovalItemDto[]): ApprovalItemDto[] {
  return [...items].sort(
    (a, b) =>
      Number(a.ownRequest) - Number(b.ownRequest) || a.requestedAt.localeCompare(b.requestedAt),
  );
}

export function useApprovalCount() {
  const { can } = useSession();
  return useQuery({
    queryKey: ["approvals", "count"],
    queryFn: async () => (await api.get<ApprovalInboxDto>("/approvals")).total,
    enabled: can("notification.view"),
    refetchInterval: 120_000,
  });
}

/** ADM-02: everything waiting for an approval the user may give, in one list. */
export function ApprovalInbox() {
  const { me } = useSession();
  const [filters, setFilters] = useQueryStates(
    { kind: parseAsString.withDefault(""), branch: parseAsString.withDefault("") },
    { history: "replace" },
  );
  const inbox = useQuery({
    queryKey: ["approvals", filters.kind, filters.branch],
    queryFn: () =>
      api.get<ApprovalInboxDto>("/approvals", {
        query: {
          ...(filters.kind ? { kind: filters.kind } : {}),
          ...(filters.branch ? { branchId: filters.branch } : {}),
        },
      }),
    refetchInterval: 60_000,
  });
  const all = useQuery({
    queryKey: ["approvals", "", filters.branch],
    queryFn: () =>
      api.get<ApprovalInboxDto>("/approvals", {
        query: filters.branch ? { branchId: filters.branch } : {},
      }),
    enabled: filters.kind !== "",
  });
  const counts = (filters.kind ? all.data : inbox.data)?.counts ?? {};
  const total = (filters.kind ? all.data : inbox.data)?.total ?? 0;
  const items = sortInbox(inbox.data?.items ?? []);
  const chip = (value: ApprovalKind | "", label: string, count: number) => (
    <button
      key={value || "all"}
      type="button"
      aria-pressed={filters.kind === value}
      onClick={() => void setFilters({ kind: value })}
      className={cn(
        "flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
        filters.kind === value && "border-primary bg-primary/10 font-medium text-foreground",
      )}
    >
      {label}
      <span className="tabular-nums text-muted-foreground">{count}</span>
    </button>
  );
  return (
    <>
      <PageHeader
        title="Approvals"
        description="Everything waiting for your approval: stock adjustments and destructions, counts to post, purchase orders, transfers and offline bills to review. Open one to approve or reject it on its own page."
      />
      <div className="flex flex-col gap-4">
        <WaitingRequestsNotice />
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Kind">
            {chip("", "All", total)}
            {APPROVAL_KINDS.map((kind) =>
              chip(kind, APPROVAL_KIND_LABELS[kind], counts[kind] ?? 0),
            )}
          </div>
          {me.branches.length > 1 ? (
            <div className="w-full sm:ml-auto sm:w-64">
              <SelectControl
                id="approvals-branch"
                ariaLabel="Branch"
                value={filters.branch}
                onChange={(value) => void setFilters({ branch: value })}
                placeholder="Every branch"
                noneLabel="Every branch"
                options={me.branches.map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                }))}
              />
            </div>
          ) : null}
        </div>
        {inbox.isPending ? (
          <PageSkeleton />
        ) : inbox.isError ? (
          <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="Nothing waiting"
            description={
              filters.kind
                ? "Nothing of this kind is waiting for an approval."
                : "Everything you can approve is done."
            }
          />
        ) : (
          <ul
            className="flex flex-col divide-y rounded-lg border bg-card"
            aria-label="Waiting for approval"
          >
            {items.map((item) => (
              <li key={`${item.kind}:${item.id}`}>
                <Link
                  href={item.link}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:px-5"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone="info">{APPROVAL_KIND_LABELS[item.kind]}</Badge>
                      {item.number ? (
                        <span className="font-mono text-sm">{item.number}</span>
                      ) : null}
                      <span className="text-xs text-muted-foreground">{item.branch.code}</span>
                      {item.ownRequest ? (
                        <Badge tone="neutral">Your request: someone else approves</Badge>
                      ) : null}
                    </span>
                    <span className="text-sm">{item.summary}</span>
                    <span className="text-xs text-muted-foreground">
                      {item.requestedBy ? `${item.requestedBy.name} · ` : ""}
                      <time dateTime={item.requestedAt} title={formatDateTime(item.requestedAt)}>
                        asked {formatRelative(item.requestedAt)}
                      </time>
                    </span>
                  </span>
                  {item.amountPaisa !== null ? (
                    <Money value={paisa(item.amountPaisa)} className="text-sm font-medium" />
                  ) : null}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
