"use client";

import type { GoodsReceiptDto, GoodsReceiptStatus, SupplierBinStatus } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { StatusBadge } from "@/components/status-badge";
import { api } from "@/lib/api";
import { purchasingKeys } from "./api";

export function ReceiptStatusBadge({ status }: { status: GoodsReceiptStatus }) {
  return status === "posted" ? (
    <StatusBadge status="posted" label="Posted" />
  ) : (
    <StatusBadge status="draft" label="Draft" />
  );
}

export const receiptNumber = (receipt: { number: string | null }) => receipt.number ?? "Draft";

export function useReceipt(id: string) {
  return useQuery({
    queryKey: purchasingKeys.document("receipts", id),
    queryFn: () => api.get<GoodsReceiptDto>(`/goods-receipts/${id}`),
  });
}

export const BIN_STATUS: Readonly<
  Record<SupplierBinStatus, { tone: "success" | "warning"; label: string }>
> = {
  valid: { tone: "success", label: "BIN on record" },
  missing: { tone: "warning", label: "No BIN" },
  mismatch: { tone: "warning", label: "BIN differs from the supplier's" },
};
