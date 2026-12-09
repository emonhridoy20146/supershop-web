"use client";

import {
  DATA_REQUEST_STATUS_LABELS,
  type DataRequestDto,
  type DataRequestStatus,
  type ErasureBlocker,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { ERASURE_BLOCKER_TEXT, isOpenRequest, privacyKeys } from "./model";

const STATUS_TONES: Readonly<
  Record<DataRequestStatus, "warning" | "info" | "success" | "neutral">
> = {
  received: "warning",
  verified: "info",
  fulfilled: "success",
  rejected: "neutral",
};

export function RequestStatusBadges({ request }: { request: DataRequestDto }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <Badge tone={STATUS_TONES[request.status]}>
        {DATA_REQUEST_STATUS_LABELS[request.status]}
      </Badge>
      {request.overdue && isOpenRequest(request) ? <Badge tone="destructive">Late</Badge> : null}
    </span>
  );
}

/** CUS-10: what stops the customer being erased now; nothing while the check loads. */
export function ErasureBlockers({ customerId }: { customerId: string }) {
  const check = useQuery({
    queryKey: privacyKeys.erasure(customerId),
    queryFn: () =>
      api.get<{ blockers: ErasureBlocker[] }>(`/privacy/customers/${customerId}/erasure-check`),
  });
  if (check.isPending) return <p className="text-sm text-muted-foreground">Checking erasure…</p>;
  if (check.isError) return <ErrorState error={check.error} onRetry={() => void check.refetch()} />;
  const { blockers } = check.data;
  if (blockers.length === 0)
    return (
      <Alert tone="success" title="Nothing stops erasure">
        No legal hold, balance or open order is on this customer.
      </Alert>
    );
  return (
    <Alert tone="warning" title="Erasure is not possible yet">
      <ul className="list-disc pl-5">
        {blockers.map((blocker) => (
          <li key={blocker}>{ERASURE_BLOCKER_TEXT[blocker]}</li>
        ))}
      </ul>
    </Alert>
  );
}
