"use client";

import type { PurchaseOrderStatus } from "@supershop/shared";
import { StatusBadge, type Status } from "@/components/status-badge";

export const PO_STATUS: Readonly<Record<PurchaseOrderStatus, { status: Status; label: string }>> = {
  draft: { status: "draft", label: "Draft" },
  approved: { status: "approved", label: "Approved" },
  partial: { status: "pending", label: "Partly received" },
  received: { status: "completed", label: "Received" },
  closed: { status: "completed", label: "Closed" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

export function PurchaseOrderStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  return <StatusBadge status={PO_STATUS[status].status} label={PO_STATUS[status].label} />;
}

/** Drafts have no number until they are approved (D-042). */
export const orderNumber = (order: { number: string | null }) => order.number ?? "Draft";
