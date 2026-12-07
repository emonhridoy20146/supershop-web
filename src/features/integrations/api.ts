"use client";

import type { ApiKeyDto, WebhookDto } from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { WebhookEventInfo } from "./webhook-model";

const ROOT = ["integrations"] as const;

/** INT-05 (D-183): query keys for API keys and outbound webhooks. */
export const integrationKeys = {
  all: ROOT,
  apiKeys: [...ROOT, "api-keys"] as const,
  apiKey: (id: string) => [...ROOT, "api-keys", id] as const,
  webhooks: [...ROOT, "webhooks"] as const,
  webhook: (id: string) => [...ROOT, "webhooks", id] as const,
  deliveries: (id: string) => [...ROOT, "webhooks", id, "deliveries"] as const,
  events: [...ROOT, "webhook-events"] as const,
};

export const API_KEYS = "/settings/api-keys";
export const WEBHOOKS = "/settings/webhooks";

export const useApiKey = (id: string) =>
  useQuery({
    queryKey: integrationKeys.apiKey(id),
    queryFn: () => api.get<ApiKeyDto>(`/api-keys/${id}`),
  });

export const useWebhook = (id: string) =>
  useQuery({
    queryKey: integrationKeys.webhook(id),
    queryFn: () => api.get<WebhookDto>(`/webhook-endpoints/${id}`),
  });

/** The events a webhook can subscribe to, with the permission each needs. */
export const useWebhookEvents = () =>
  useQuery({
    queryKey: integrationKeys.events,
    queryFn: () => api.get<WebhookEventInfo[]>("/webhook-endpoints/events"),
    staleTime: Infinity,
  });

/** Every API key and webhook write; keys, endpoints and their deliveries are read again. */
export function useIntegrationMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body?: unknown }) =>
      api[input.method]<T>(input.path, input.body ?? {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ROOT }),
  });
}
