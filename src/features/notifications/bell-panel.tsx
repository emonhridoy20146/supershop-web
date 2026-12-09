"use client";

import type { NotificationDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { BellOff } from "lucide-react";
import { ErrorState } from "@/components/states";
import { api } from "@/lib/api";
import { notificationKeys } from "./api";
import { NotificationLine, useOpenNotification } from "./notification-line";
import { BellPanelSkeleton } from "./notifications";

const LATEST_COUNT = 8;

// The bell's list loads only when the bell is first opened, so the top bar stays small (05 §11).
/** NTF-03: the latest few notifications inside the bell. */
export function BellPanel({ onClose }: { onClose: () => void }) {
  const openNotification = useOpenNotification();
  const latest = useQuery({
    queryKey: notificationKeys.list({ latest: true }),
    queryFn: () =>
      api.list<NotificationDto>("/notifications", { query: { pageSize: LATEST_COUNT } }),
  });
  if (latest.isPending) return <BellPanelSkeleton />;
  if (latest.isError)
    return <ErrorState error={latest.error} onRetry={() => void latest.refetch()} />;
  if (latest.data.data.length === 0)
    return (
      <p className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
        <BellOff className="size-5" aria-hidden />
        Nothing new. Alerts about stock, orders and the counters arrive here.
      </p>
    );
  return (
    <ul className="flex flex-col">
      {latest.data.data.map((notification) => (
        <li key={notification.id}>
          <NotificationLine
            notification={notification}
            compact
            onOpen={(entry) => openNotification(entry, onClose)}
          />
        </li>
      ))}
    </ul>
  );
}
