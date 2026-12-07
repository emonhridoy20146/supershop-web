"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const workflowKeys = {
  all: ["workflow"] as const,
  list: (kind: string, query: object) => ["workflow", kind, query] as const,
  item: (kind: string, id: string) => ["workflow", kind, "item", id] as const,
};

/** Every workflow write refreshes approvals, tasks, comments, activity and the audit trail. */
export function useWorkflowMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body?: unknown; method?: "post" | "patch" | "put" }) => {
      const method = input.method ?? "post";
      return api[method]<T>(input.path, input.body ?? {});
    },
    onSuccess: () =>
      Promise.all(
        [workflowKeys.all, ["audit"], ["approvals"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
