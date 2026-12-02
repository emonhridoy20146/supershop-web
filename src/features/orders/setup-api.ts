"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export const setupKeys = {
  all: ["online-setup"] as const,
  zones: (branchId: string | null) => ["online-setup", "zones", branchId] as const,
  slots: (branchId: string | null) => ["online-setup", "slots", branchId] as const,
  banners: ["online-setup", "banners"] as const,
  featured: ["online-setup", "featured"] as const,
};

/** A write to the online-shop set-up; every set-up list (and the storefront's cache) refreshes. */
export function useSetupMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      method: "post" | "patch" | "put" | "delete";
      path: string;
      body?: unknown;
    }) =>
      input.method === "post"
        ? api.post<unknown>(input.path, input.body ?? {})
        : input.method === "patch"
          ? api.patch<unknown>(input.path, input.body)
          : input.method === "put"
            ? api.put<unknown>(input.path, input.body)
            : api.delete<unknown>(input.path),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: setupKeys.all }),
        queryClient.invalidateQueries({ queryKey: ["store"] }),
      ]),
  });
}

/** One entry per line or comma, trimmed, blanks and repeats (any case) dropped. */
export function splitList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[\n,]+/)) {
    const value = part.trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
  }
  return out;
}

/** "45 min", "2 h", "1 h 30 min", "1 day" for a slot's cut-off. */
export function minutesText(minutes: number): string {
  if (minutes === 0) return "until it starts";
  if (minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** A `datetime-local` value (Dhaka time) as an instant, or null when empty. */
export function localToInstant(value: string): string | null {
  if (!value) return null;
  return new Date(`${value}:00+06:00`).toISOString();
}

/** An instant as a `datetime-local` value in Dhaka time. */
export function instantToLocal(value: string | null): string {
  if (!value) return "";
  const dhaka = new Date(Date.parse(value) + 6 * 3_600_000);
  return dhaka.toISOString().slice(0, 16);
}
