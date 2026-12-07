"use client";

import type {
  FiscalDeviceDto,
  FiscalReceiptDetailDto,
  FiscalReceiptDto,
  FiscalSummaryDto,
  TerminalDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

const ROOT = ["fiscal"] as const;

export const fiscalKeys = {
  all: ROOT,
  devices: [...ROOT, "devices"] as const,
  device: (id: string) => [...ROOT, "devices", id] as const,
  receipts: [...ROOT, "receipts"] as const,
  receipt: (id: string) => [...ROOT, "receipts", "one", id] as const,
  summary: (branchId: string | null) => [...ROOT, "summary", branchId] as const,
};

export const useFiscalDevice = (id: string) =>
  useQuery({
    queryKey: fiscalKeys.device(id),
    queryFn: () => api.get<FiscalDeviceDto>(`/fiscal/devices/${id}`),
  });

const DEVICE_CHOICES = 100;

/** Every device of the active branch, retired ones too, for the receipt filter. */
export const useFiscalDeviceChoices = (enabled: boolean) =>
  useQuery({
    queryKey: [...fiscalKeys.devices, "choices"],
    queryFn: () =>
      api.get<FiscalDeviceDto[]>("/fiscal/devices", {
        query: { status: "all", sort: "name", pageSize: DEVICE_CHOICES },
      }),
    enabled,
  });

export const useFiscalReceipt = (id: string) =>
  useQuery({
    queryKey: fiscalKeys.receipt(id),
    queryFn: () => api.get<FiscalReceiptDetailDto>(`/fiscal/receipts/${id}`),
  });

export const useFiscalSummary = (branchId: string | null) =>
  useQuery({
    queryKey: fiscalKeys.summary(branchId),
    queryFn: () =>
      api.get<FiscalSummaryDto>("/fiscal/summary", { query: branchId ? { branchId } : {} }),
    enabled: branchId !== null,
  });

/** Every write here changes devices, the queue and the counts. */
export function useFiscalMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: fiscalKeys.all }),
  });
}

export type { FiscalDeviceDto, FiscalReceiptDetailDto, FiscalReceiptDto };

const TERMINAL_CHOICES = 100;

/** The branch's counters in use, for placing a sales data controller. */
export const useTerminalChoices = (branchId: string | null) =>
  useQuery({
    queryKey: [...ROOT, "terminals", branchId],
    queryFn: () =>
      api.get<TerminalDto[]>("/terminals", {
        query: {
          branchId: branchId ?? undefined,
          status: "active",
          sort: "code",
          pageSize: TERMINAL_CHOICES,
        },
      }),
    enabled: branchId !== null,
  });
