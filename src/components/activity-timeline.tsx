"use client";

import { AUDIT_ACTIONS, type AuditEntryDetailDto, type AuditEntryDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/states";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { DocumentActivity } from "@/features/workflow/activity";
import { docRefTypeOf } from "@/features/workflow/model";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { queryKeys } from "@/lib/query";

const labels = AUDIT_ACTIONS as Record<string, string>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.length === 0 ? "none" : value.map(show).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export interface FieldChange {
  readonly field: string;
  readonly from: string;
  readonly to: string;
  /** A list changed: `from` holds the items removed and `to` the items added. */
  readonly list: boolean;
}

function isPlainList(value: unknown): value is (string | number)[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === "string" || typeof item === "number")
  );
}

/**
 * Fields whose value differs between the audit row's before and after snapshots. Lists (roles,
 * permissions, branches) are reduced to what was removed and what was added.
 */
export function changedFields(before: unknown, after: unknown): FieldChange[] {
  const left = isRecord(before) ? before : {};
  const right = isRecord(after) ? after : {};
  const fields = [...new Set([...Object.keys(left), ...Object.keys(right)])];
  return (
    fields
      .filter((field) => JSON.stringify(left[field]) !== JSON.stringify(right[field]))
      .map((field) => {
        const from = left[field];
        const to = right[field];
        if (isPlainList(from) && isPlainList(to)) {
          const removed = from.filter((item) => !to.includes(item));
          const added = to.filter((item) => !from.includes(item));
          return { field, from: show(removed), to: show(added), list: true };
        }
        return { field, from: show(from), to: show(to), list: false };
      })
      // null, "" and a missing key all mean "not set": that is not a change worth showing.
      .filter((change) => change.from !== change.to)
  );
}

function Entry({ entry }: { entry: AuditEntryDto }) {
  const detail = useQuery({
    queryKey: queryKeys.auditEntry(entry.id),
    queryFn: () => api.get<AuditEntryDetailDto>(`/audit/${entry.id}`),
  });
  const changes = detail.data ? changedFields(detail.data.before, detail.data.after) : [];
  return (
    <li className="relative flex flex-col gap-1 border-l pb-4 pl-4 last:pb-0">
      <span className="absolute -left-1 top-1.5 size-2 rounded-full bg-primary" aria-hidden />
      <span className="text-sm">
        <span className="font-medium">{entry.actor?.name ?? "System"}</span>{" "}
        <span className="text-muted-foreground">
          {(labels[entry.action] ?? entry.action).toLowerCase()}
        </span>
      </span>
      <time
        dateTime={entry.at}
        title={formatDateTime(entry.at)}
        className="text-xs text-muted-foreground"
      >
        {formatRelative(entry.at)}
      </time>
      {entry.reason ? <p className="text-xs">“{entry.reason}”</p> : null}
      {changes.length > 0 ? (
        <dl className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          {changes.slice(0, 6).map((change) => (
            <div key={change.field} className="break-words">
              <dt className="inline font-medium text-foreground">{change.field}: </dt>
              <dd className="inline">
                {change.list
                  ? `removed ${change.from}, added ${change.to}`
                  : `${change.from} → ${change.to}`}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </li>
  );
}

/**
 * The activity panel of a record (05 §6a document pattern). A commentable document (WFL-06) shows
 * its activity feed — audit trail, approval decisions, comments with mentions and attachments —
 * to people with `task.view`, and the field-by-field change history below it to `audit.view`.
 * Other records show the change history alone.
 */
export function ActivityTimeline({
  entityType,
  entityId,
}: {
  entityType: string;
  entityId: string;
}) {
  const { can } = useSession();
  const refType = docRefTypeOf(entityType);
  if (!refType || !can("task.view"))
    return <AuditHistory entityType={entityType} entityId={entityId} />;
  return (
    <div className="flex flex-col gap-4">
      <DocumentActivity refType={refType} refId={entityId} />
      {can("audit.view") ? (
        <details className="rounded-md border p-3 text-sm">
          <summary className="cursor-pointer font-medium">Field-by-field changes</summary>
          <div className="pt-3">
            <AuditHistory entityType={entityType} entityId={entityId} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

/** The audit history of a record with who, when, why and what changed (`audit.view`). */
export function AuditHistory({ entityType, entityId }: { entityType: string; entityId: string }) {
  const { can } = useSession();
  const allowed = can("audit.view");
  const history = useQuery({
    queryKey: queryKeys.audit({ entityType, entityId }),
    queryFn: () =>
      api.list<AuditEntryDto>("/audit", { query: { entityType, entityId, pageSize: 20 } }),
    enabled: allowed,
  });
  if (!allowed)
    return (
      <p className="text-sm text-muted-foreground">
        You can see this record’s history with access to the audit log.
      </p>
    );
  if (history.isError)
    return <ErrorState error={history.error} onRetry={() => void history.refetch()} />;
  if (history.isPending) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }
  if (history.data.data.length === 0) return <EmptyState icon={History} title="No history yet" />;
  return (
    <ol className="flex flex-col pl-1" aria-label="Activity">
      {history.data.data.map((entry) => (
        <Entry key={entry.id} entry={entry} />
      ))}
    </ol>
  );
}
