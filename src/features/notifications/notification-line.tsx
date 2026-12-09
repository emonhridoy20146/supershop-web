"use client";

import type { NotificationDto } from "@supershop/shared";
import {
  AlertTriangle,
  Boxes,
  ShieldAlert,
  Tag,
  Truck,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import { formatDateTime, formatRelative } from "@/lib/format";
import { useMarkRead } from "./api";
import { NOTIFICATION_TYPE_LABELS, notificationGroup, webLink } from "./kinds";

const GROUP_ICONS: Readonly<Record<ReturnType<typeof notificationGroup>, LucideIcon>> = {
  stock: Boxes,
  purchasing: Truck,
  pricing: Tag,
  pos: ShieldAlert,
  credit: WalletCards,
  system: AlertTriangle,
};

/** One notification: its group icon, title, kind, branch and age. */
export function NotificationLine({
  notification,
  onOpen,
  compact = false,
}: {
  notification: NotificationDto;
  /** Absent when the line sits inside something that already opens it (a list card). */
  onOpen?: (notification: NotificationDto) => void;
  compact?: boolean;
}) {
  const Icon = GROUP_ICONS[notificationGroup(notification.type)];
  const unread = notification.readAt === null;
  const Wrapper = onOpen ? "button" : "span";
  return (
    <Wrapper
      {...(onOpen ? { type: "button" as const, onClick: () => onOpen(notification) } : {})}
      className={cn(
        "flex w-full items-start gap-3 rounded-md px-2 py-2.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
        unread && "bg-primary/5",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("text-sm", unread && "font-semibold")}>{notification.title}</span>
        {notification.body && !compact ? (
          <span className="text-sm text-muted-foreground">{notification.body}</span>
        ) : null}
        <span className="text-xs text-muted-foreground">
          {NOTIFICATION_TYPE_LABELS[notification.type] ?? notification.type}
          {notification.branch ? ` · ${notification.branch.code}` : ""} ·{" "}
          <time dateTime={notification.createdAt} title={formatDateTime(notification.createdAt)}>
            {formatRelative(notification.createdAt)}
          </time>
        </span>
      </span>
      {unread ? (
        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />
      ) : null}
    </Wrapper>
  );
}

/** Opening a notification marks it read and goes to its page, if it has one. */
export function useOpenNotification() {
  const router = useRouter();
  const markRead = useMarkRead();
  return (notification: NotificationDto, after?: () => void) => {
    if (notification.readAt === null) markRead.mutate([notification.id]);
    const href = webLink(notification.link);
    after?.();
    if (href) router.push(href);
  };
}
