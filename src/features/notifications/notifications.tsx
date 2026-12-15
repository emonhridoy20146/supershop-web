"use client";

import { Bell } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { useUnreadCount } from "./api";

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

// The panel's frame and list load when the bell first opens (05 §11).
const BellContent = lazy(async () => ({ default: (await import("./bell-content")).BellContent }));

/** "9+" past nine, so the badge stays small. */
export function badgeCount(count: number): string {
  return count > 9 ? "9+" : String(count);
}

/** NTF-03: the bell in the top bar with the unread count and the latest few. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();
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
      {open ? (
        <Suspense fallback={null}>
          <BellContent count={count} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </Popover>
  );
}
