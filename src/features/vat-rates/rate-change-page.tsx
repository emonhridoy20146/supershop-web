"use client";

import { CheckCircle2, Clock } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { useVatRateChange } from "./api";
import { VatRequestActions } from "./request-actions";
import { RequestStatusBadge } from "./status";
import { fromText, slotsOf, toText, VAT_RATE_CHANGES } from "./vat-rate-model";

/** One VAT-rate change request: what changes, why, and its two approvals (AUTH-16, D-189). */

const crumbs = [
  { label: "VAT", href: "/vat" },
  { label: "VAT rate changes", href: VAT_RATE_CHANGES },
];

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

export function VatRateChangePage({ id }: { id: string }) {
  const request = useVatRateChange(id);
  if (!request.data)
    return (
      <>
        <PageHeader title="VAT rate change" breadcrumbs={crumbs} />
        {request.isPending ? (
          <PageSkeleton rows={5} />
        ) : (
          <ErrorState error={request.error} onRetry={() => void request.refetch()} />
        )}
      </>
    );
  const change = request.data;
  return (
    <>
      <PageHeader
        title={change.product.name}
        description={`VAT ${fromText(change)} → ${toText(change)}`}
        breadcrumbs={[...crumbs, { label: change.product.name }]}
        meta={<RequestStatusBadge status={change.status} />}
      />
      <div className="flex flex-col gap-4">
        {change.status === "rejected" ? (
          <Alert tone="destructive" title={`Rejected by ${change.rejectedBy?.name ?? "someone"}`}>
            {change.rejectReason ?? "No reason was given."}
          </Alert>
        ) : change.status === "applied" ? (
          <Alert tone="success" title="Applied">
            The product has been at {toText(change)} since{" "}
            {change.appliedAt ? formatDateTime(change.appliedAt) : "the second approval"}.
          </Alert>
        ) : change.status === "cancelled" ? (
          <Alert tone="info" title={`Cancelled by ${change.cancelledBy?.name ?? "someone"}`}>
            The product kept its VAT rate.
          </Alert>
        ) : null}
        <VatRequestActions change={change} />
        <Card>
          <CardHeader>
            <CardTitle>Request</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Detail label="Product">
                <Link href={`/products/${change.product.id}`} className="underline">
                  {change.product.name}
                </Link>
              </Detail>
              <Detail label="From">{fromText(change)}</Detail>
              <Detail label="To">{toText(change)}</Detail>
              <Detail label="Reason">{change.reason}</Detail>
              <Detail label="Asked by">{change.createdBy?.name ?? "—"}</Detail>
              <Detail label="Asked">{formatDateTime(change.createdAt)}</Detail>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Approvals</CardTitle>
          </CardHeader>
          <CardContent>
            <ul aria-label="Approvals" className="grid gap-3 sm:grid-cols-2">
              {slotsOf(change).map((slot) => (
                <li key={slot.slot} className="flex items-start gap-3 rounded-md border p-3">
                  {slot.by ? (
                    <CheckCircle2 className="mt-0.5 size-5 text-success-strong" aria-hidden />
                  ) : (
                    <Clock className="mt-0.5 size-5 text-muted-foreground" aria-hidden />
                  )}
                  <span className="flex flex-col">
                    <span className="font-medium">{slot.label}</span>
                    <span className="text-sm text-muted-foreground">
                      {slot.by
                        ? `Approved by ${slot.by}${slot.at ? ` · ${formatDateTime(slot.at)}` : ""}`
                        : "Not approved yet"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
