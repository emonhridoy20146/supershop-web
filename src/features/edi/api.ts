"use client";

import type {
  EdiConnectionDto,
  EdiMessageDetailDto,
  EdiMessageDto,
  SupplierUserDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

const ROOT = ["edi"] as const;

/** SRM-12 (D-213): query keys for EDI connections and messages. */
export const ediKeys = {
  all: ROOT,
  connections: [...ROOT, "connections"] as const,
  connection: (id: string) => [...ROOT, "connections", id] as const,
  bySupplier: (supplierId: string) => [...ROOT, "connections", "supplier", supplierId] as const,
  messages: [...ROOT, "messages"] as const,
  message: (id: string) => [...ROOT, "messages", id] as const,
  forOrder: (purchaseOrderId: string) => [...ROOT, "messages", "order", purchaseOrderId] as const,
};

export const useEdiConnection = (id: string) =>
  useQuery({
    queryKey: ediKeys.connection(id),
    queryFn: () => api.get<EdiConnectionDto>(`/edi/connections/${encodeURIComponent(id)}`),
  });

/** The supplier's connection, if it has one (at most one a supplier). */
export const useSupplierEdiConnection = (supplierId: string) =>
  useQuery({
    queryKey: ediKeys.bySupplier(supplierId),
    queryFn: async () =>
      (
        await api.list<EdiConnectionDto>("/edi/connections", {
          query: { supplierId, status: "all", pageSize: 1 },
        })
      ).data[0] ?? null,
  });

export const useEdiMessage = (id: string) =>
  useQuery({
    queryKey: ediKeys.message(id),
    queryFn: () => api.get<EdiMessageDetailDto>(`/edi/messages/${encodeURIComponent(id)}`),
  });

const ORDER_MESSAGES_SHOWN = 50;

/** Every message about one purchase order, newest first. */
export const usePurchaseOrderEdiMessages = (purchaseOrderId: string) =>
  useQuery({
    queryKey: ediKeys.forOrder(purchaseOrderId),
    queryFn: () =>
      api.list<EdiMessageDto>("/edi/messages", {
        query: { purchaseOrderId, pageSize: ORDER_MESSAGES_SHOWN, sort: "-createdAt" },
      }),
  });

/** The supplier's portal users, for the one its system acts as. */
export const useSupplierPortalUsers = (supplierId: string) =>
  useQuery({
    queryKey: ["suppliers", supplierId, "portal-users"],
    queryFn: () => api.get<SupplierUserDto[]>(`/suppliers/${encodeURIComponent(supplierId)}/users`),
    enabled: supplierId !== "",
  });

/** Every EDI write; connections and messages are read again. */
export function useEdiMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body?: unknown }) =>
      api[input.method]<T>(input.path, input.body ?? {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ROOT }),
  });
}

const SOURCE_SEARCH_SIZE = 100;

/**
 * The inbound message that created a document (a shipping notice, a supplier invoice), found among
 * the messages narrowed by `query` (its order, or its supplier and document type). Null when the
 * document did not come by EDI or the viewer may not see EDI.
 */
export const useEdiSourceMessage = (
  entityId: string,
  query: Record<string, string>,
  enabled: boolean,
) =>
  useQuery({
    queryKey: [...ediKeys.messages, "source", entityId, query],
    queryFn: async () =>
      (
        await api.list<EdiMessageDto>("/edi/messages", {
          query: { ...query, direction: "in", pageSize: SOURCE_SEARCH_SIZE, sort: "-createdAt" },
        })
      ).data.find((message) => message.entity?.id === entityId) ?? null,
    enabled,
  });
