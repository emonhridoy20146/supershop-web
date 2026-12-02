"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";

export const notificationKeys = {
  all: ["notifications"] as const,
  unread: ["notifications", "unread"] as const,
  list: (query: object) => ["notifications", "list", query] as const,
};

/** The unread count for the bell, kept fresh every minute. */
export function useUnreadCount() {
  const { can } = useSession();
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: () => api.get<{ unread: number }>("/notifications/unread-count"),
    enabled: can("notification.view"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids?: readonly string[]) =>
      api.post<{ marked: number }>("/notifications/read", ids ? { ids } : {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

const PATH_ALIASES: Readonly<Record<string, string>> = {
  "/reorder-suggestions": "/purchasing/reorder",
  "/markdown-suggestions": "/products/markdowns",
  "/pos-signals": "/shifts/signals",
};

/**
 * The web page for a notification's link. The API writes its own paths and `branchId`; the web
 * reports read `branch`, and a few lists live under other paths.
 */
export function webLink(link: string | null): string | null {
  if (!link || !link.startsWith("/")) return null;
  const [path = "", search = ""] = link.split("?");
  const target = PATH_ALIASES[path] ?? path;
  const params = new URLSearchParams(search);
  const branch = params.get("branchId");
  if (branch !== null) {
    params.delete("branchId");
    if (target.startsWith("/reports/") || target === "/shifts/signals")
      params.set("branch", branch);
  }
  const query = params.toString();
  return query ? `${target}?${query}` : target;
}

/** "stock.near_expiry" → its group, for the icon and the filter. */
export function notificationGroup(
  type: string,
): "stock" | "purchasing" | "pricing" | "pos" | "credit" | "system" {
  if (type.startsWith("stock.")) return "stock";
  if (type.startsWith("credit.")) return "credit";
  if (
    type.startsWith("purchasing.") ||
    type.startsWith("purchase_order.") ||
    type.startsWith("asn.") ||
    type.startsWith("supplier_document.")
  )
    return "purchasing";
  if (type.startsWith("pricing.")) return "pricing";
  if (type.startsWith("pos.")) return "pos";
  return "system";
}

export const NOTIFICATION_TYPE_LABELS: Readonly<Record<string, string>> = {
  "stock.out": "Out of stock",
  "stock.low": "Low stock",
  "stock.negative": "Negative stock",
  "stock.near_expiry": "Near expiry",
  "stock.expired": "Expired",
  "purchasing.reorder": "Reorder",
  "purchase_order.confirmed": "Order confirmed",
  "purchase_order.declined": "Order declined",
  "purchase_order.changes_proposed": "Order changes proposed",
  "asn.submitted": "Shipping notice",
  "supplier_document.expiring": "Document expiring",
  "supplier_document.expired": "Document expired",
  "pricing.markdown": "Markdown",
  "pos.signal": "Counter signal",
  "credit.auto_hold": "Credit held",
  "credit.auto_release": "Credit hold lifted",
  "integrity.failed": "Integrity check",
  "audit.chain_broken": "Audit log",
  "sms.budget": "SMS budget",
};
