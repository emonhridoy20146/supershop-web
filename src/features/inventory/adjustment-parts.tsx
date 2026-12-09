"use client";

import type { AdjustmentDto, AdjustmentStatus } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { StatusBadge, type Status } from "@/components/status-badge";
import { api } from "@/lib/api";
import { inventoryKeys } from "./api";

export const ADJUSTMENT_STATUS: Readonly<
  Record<AdjustmentStatus, { status: Status; label: string }>
> = {
  draft: { status: "draft", label: "Draft" },
  pending: { status: "pending", label: "Waiting for approval" },
  posted: { status: "posted", label: "Posted" },
  rejected: { status: "rejected", label: "Rejected" },
};

export function AdjustmentStatusBadge({ status }: { status: AdjustmentStatus }) {
  return (
    <StatusBadge
      status={ADJUSTMENT_STATUS[status].status}
      label={ADJUSTMENT_STATUS[status].label}
    />
  );
}

export function useAdjustment(id: string) {
  return useQuery({
    queryKey: inventoryKeys.document("adjustments", id),
    queryFn: () => api.get<AdjustmentDto>(`/adjustments/${id}`),
  });
}
