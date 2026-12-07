"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const messagingKeys = {
  all: ["messaging"] as const,
  messages: (query: object) => ["messaging", "messages", query] as const,
  channels: ["messaging", "channels"] as const,
  whatsappTemplates: ["messaging", "whatsapp-templates"] as const,
  consents: (customerId: string) => ["messaging", "consents", customerId] as const,
};

/** Messaging writes refresh the messaging screens, the customer and the audit trail. */
export function useMessagingMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown; method?: "post" | "put" }) =>
      api[input.method ?? "post"]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [messagingKeys.all, ["customers"], ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
