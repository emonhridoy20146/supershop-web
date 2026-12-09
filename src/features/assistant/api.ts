"use client";

import type {
  AskAssistantResultDto,
  AssistantConversationDetailDto,
  AssistantStatusDto,
  SopDocumentDto,
  VariantDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** AIA-01, AIA-02 (D-226): the staff assistant, its conversations and the SOP library. */

const ROOT = ["assistant"] as const;
const SOP_ROOT = ["sops"] as const;

export const assistantKeys = {
  all: ROOT,
  status: [...ROOT, "status"] as const,
  conversations: (query: unknown) => [...ROOT, "conversations", query] as const,
  conversation: (id: string) => [...ROOT, "conversation", id] as const,
};

export const sopKeys = {
  all: SOP_ROOT,
  list: (query: unknown) => [...SOP_ROOT, "list", query] as const,
  one: (id: string) => [...SOP_ROOT, "one", id] as const,
};

export const useAssistantStatus = () =>
  useQuery({
    queryKey: assistantKeys.status,
    queryFn: () => api.get<AssistantStatusDto>("/assistant/status"),
  });

export const useConversation = (id: string) =>
  useQuery({
    queryKey: assistantKeys.conversation(id),
    queryFn: () => api.get<AssistantConversationDetailDto>(`/assistant/conversations/${id}`),
  });

/** Asking changes the day's count, the thread and the history list: refresh them all. */
export function useAsk() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { conversationId?: string; question: string }) =>
      api.post<AskAssistantResultDto>("/assistant/ask", body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: assistantKeys.all }),
  });
}

export const useSop = (id: string) =>
  useQuery({ queryKey: sopKeys.one(id), queryFn: () => api.get<SopDocumentDto>(`/sops/${id}`) });

export function useSopMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body?: unknown }) =>
      api[input.method]<SopDocumentDto>(input.path, input.body ?? {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sopKeys.all }),
  });
}

/** A product source names a variant; its page is the product's. */
export const useVariant = (variantId: string, enabled: boolean) =>
  useQuery({
    queryKey: ["variants", "one", variantId],
    queryFn: () => api.get<VariantDto>(`/variants/${variantId}`),
    enabled,
    staleTime: Infinity,
  });
