import type { VatRateChangeStatus } from "@supershop/shared";
import { Badge } from "@/components/ui/badge";
import { REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES } from "./vat-rate-model";

export function RequestStatusBadge({ status }: { status: VatRateChangeStatus }) {
  return <Badge tone={REQUEST_STATUS_TONES[status]}>{REQUEST_STATUS_LABELS[status]}</Badge>;
}
