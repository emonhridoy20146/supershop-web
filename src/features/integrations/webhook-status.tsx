"use client";

import { type WebhookDeliveryDto, type WebhookDto } from "@supershop/shared";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import { DELIVERY_STATUS_LABELS, DELIVERY_STATUS_TONES } from "./webhook-model";

export function WebhookStatusBadge({
  webhook,
}: {
  webhook: Pick<WebhookDto, "isActive" | "disabledReason">;
}) {
  if (webhook.isActive) return <Badge tone="success">On</Badge>;
  if (webhook.disabledReason) return <Badge tone="destructive">Switched off</Badge>;
  return <Badge>Off</Badge>;
}

export function DeliveryStatusBadge({
  delivery,
}: {
  delivery: Pick<WebhookDeliveryDto, "status">;
}) {
  return (
    <Badge tone={DELIVERY_STATUS_TONES[delivery.status]}>
      {DELIVERY_STATUS_LABELS[delivery.status]}
    </Badge>
  );
}

export const lastDeliveryText = (webhook: Pick<WebhookDto, "lastDeliveryAt">) =>
  webhook.lastDeliveryAt ? formatDateTime(webhook.lastDeliveryAt) : "Nothing sent yet";
