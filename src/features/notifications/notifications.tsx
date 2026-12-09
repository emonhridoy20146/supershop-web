"use client";

import { Bell, CheckCheck } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMarkRead, useUnreadCount } from "./api";

const SKELETON_ROWS = [0, 1, 2];

/** The bell list while it loads. */
export function BellPanelSkeleton() {
  return (
    <div className="flex flex-col gap-2 p-2">
      {SKELETON_ROWS.map((key) => (
        <Skeleton key={key} className="h-12" />
      ))}
    </div>
  );
}

const BellPanel = dynamic(async () => (await import("./bell-panel")).BellPanel, {
  loading: () => <BellPanelSkeleton />,
});

/** "9+" past nine, so the badge stays small. */
export function badgeCount(count: number): string {
  return count > 9 ? "9+" : String(count);
}

/** NTF-03: the bell in the top bar with the unread count and the latest few. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();
  const markRead = useMarkRead();
  const count = unread.data?.unread ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
        >
          <Bell aria-hidden />
          {count > 0 ? (
            <span
              className="absolute top-1 right-1 grid min-w-4 place-content-center rounded-full bg-destructive px-1 text-xs leading-4 font-semibold text-destructive-foreground"
              aria-hidden
            >
              {badgeCount(count)}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Notifications"
        className="w-[min(24rem,calc(100vw-2rem))] p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          <Button
            variant="ghost"
            size="sm"
            disabled={count === 0 || markRead.isPending}
            onClick={() => markRead.mutate(undefined)}
          >
            <CheckCheck aria-hidden />
            Mark all read
          </Button>
        </div>
        <div className="max-h-[60dvh] overflow-auto p-1">
          {open ? <BellPanel onClose={() => setOpen(false)} /> : null}
        </div>
        <div className="border-t p-1">
          <Button variant="ghost" className="w-full" asChild>
            <Link href="/notifications" onClick={() => setOpen(false)}>
              See all notifications
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
