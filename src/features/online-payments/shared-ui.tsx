"use client";

import {
  PAYMENT_INTENT_STATUS_LABELS,
  PAYMENT_REFUND_STATUS_LABELS,
  PAYMENT_SETTLEMENT_STATUS_LABELS,
  SETTLEMENT_LINE_MATCH_LABELS,
  type PaymentIntentStatus,
  type PaymentRefundStatus,
  type PaymentSettlementStatus,
  type SettlementLineMatch,
} from "@supershop/shared";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import {
  INTENT_STATUS_TONES,
  LINE_MATCH_TONES,
  REFUND_STATUS_TONES,
  SETTLEMENT_STATUS_TONES,
} from "./model";

export function IntentStatus({ status }: { status: PaymentIntentStatus }) {
  return <Badge tone={INTENT_STATUS_TONES[status]}>{PAYMENT_INTENT_STATUS_LABELS[status]}</Badge>;
}

export function RefundStatus({ status }: { status: PaymentRefundStatus }) {
  return <Badge tone={REFUND_STATUS_TONES[status]}>{PAYMENT_REFUND_STATUS_LABELS[status]}</Badge>;
}

export function SettlementStatus({ status }: { status: PaymentSettlementStatus }) {
  return (
    <Badge tone={SETTLEMENT_STATUS_TONES[status]}>{PAYMENT_SETTLEMENT_STATUS_LABELS[status]}</Badge>
  );
}

export function LineMatch({ match }: { match: SettlementLineMatch }) {
  return <Badge tone={LINE_MATCH_TONES[match]}>{SETTLEMENT_LINE_MATCH_LABELS[match]}</Badge>;
}

/** Label and value pairs for a document's details tab. */
export function DetailList({ rows }: { rows: readonly { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-lg border p-4 sm:grid-cols-[max-content_1fr]">
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-sm text-muted-foreground">{row.label}</dt>
          <dd className="min-w-0 text-sm break-words">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
