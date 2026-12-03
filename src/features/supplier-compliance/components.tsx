"use client";

import {
  COMPLIANCE_ITEM_LABELS,
  type ComplianceItemDto,
  type ComplianceRequestDto,
  type ComplianceRequestStatus,
} from "@supershop/shared";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { changeRows, changeText, COMPLIANCE_STATE, REQUEST_STATUS } from "./model";

export function RequestStatusBadge({ status }: { status: ComplianceRequestStatus }) {
  const shown = REQUEST_STATUS[status];
  return <Badge tone={shown.tone}>{shown.label}</Badge>;
}

/** SUP-14: each registration and licence with its number, expiry and state. */
export function ComplianceItems({ items }: { items: readonly ComplianceItemDto[] }) {
  return (
    <ul
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
      aria-label="Registrations and licences"
    >
      {items.map((entry) => {
        const state = COMPLIANCE_STATE[entry.state];
        return (
          <li key={entry.item} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
            <span className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-medium">{COMPLIANCE_ITEM_LABELS[entry.item]}</span>
              <Badge tone={state.tone}>{state.label}</Badge>
            </span>
            {entry.item === "psr" ? null : (
              <span className="font-mono text-sm break-all">{entry.number ?? "—"}</span>
            )}
            <span className="text-sm text-muted-foreground">
              {entry.expiresOn
                ? `${entry.item === "psr" ? "Covers up to" : "Expires"} ${formatDate(entry.expiresOn)}`
                : entry.item === "bin" || entry.item === "tin"
                  ? "Does not expire"
                  : "No expiry date on record"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** A request's changes next to what was on record when it was sent. */
export function ChangesTable({
  request,
  compact = false,
}: {
  request: ComplianceRequestDto;
  /** A stacked list for narrow cards. */
  compact?: boolean;
}) {
  const rows = changeRows(request.changes, request.current);
  const list = (className: string) => (
    <dl className={`flex flex-col gap-2 text-sm ${className}`} aria-label="Requested changes">
      {rows.map((row) => (
        <div key={row.key} className="flex flex-col">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="break-words">
            <span className="text-muted-foreground">
              {changeText(row.key, row.before, formatDate)}
            </span>{" "}
            → <span className="font-medium">{changeText(row.key, row.after, formatDate)}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
  if (compact) return list("");
  return (
    <>
      {list("rounded-lg border bg-card p-4 sm:hidden")}
      <div className="hidden overflow-x-auto rounded-lg border bg-card sm:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Requested changes</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-medium">
                Item
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                On record
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Asked for
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b last:border-0">
                <th scope="row" className="px-4 py-2 text-left font-normal">
                  {row.label}
                </th>
                <td className="px-4 py-2 break-words text-muted-foreground">
                  {changeText(row.key, row.before, formatDate)}
                </td>
                <td className="px-4 py-2 font-medium break-words">
                  {changeText(row.key, row.after, formatDate)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
