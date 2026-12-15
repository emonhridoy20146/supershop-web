"use client";

import { CheckCheck } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PopoverContent } from "@/components/ui/popover";
import { useMarkRead } from "./api";
import { BellPanel } from "./bell-panel";

/** The bell's panel: the latest notifications, "Mark all read" and the way to all of them. */
export function BellContent({ count, onClose }: { count: number; onClose: () => void }) {
  const markRead = useMarkRead();
  return (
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
        <BellPanel onClose={onClose} />
      </div>
      <div className="border-t p-1">
        <Button variant="ghost" className="w-full" asChild>
          <Link href="/notifications" onClick={onClose}>
            See all notifications
          </Link>
        </Button>
      </div>
    </PopoverContent>
  );
}
