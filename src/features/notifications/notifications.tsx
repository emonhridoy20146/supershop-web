"use client";

import type { NotificationDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  BellOff,
  Boxes,
  CheckCheck,
  ShieldAlert,
  Tag,
  Truck,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime, formatRelative } from "@/lib/format";
import {
  NOTIFICATION_TYPE_LABELS,
  notificationGroup,
  notificationKeys,
  useMarkRead,
  useUnreadCount,
  webLink,
} from "./api";

const GROUP_ICONS: Readonly<Record<ReturnType<typeof notificationGroup>, LucideIcon>> = {
  stock: Boxes,
  purchasing: Truck,
  pricing: Tag,
  pos: ShieldAlert,
  credit: WalletCards,
  system: AlertTriangle,
};

/** "9+" past nine, so the badge stays small. */
export function badgeCount(count: number): string {
  return count > 9 ? "9+" : String(count);
}

function NotificationLine({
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
  const Tag = onOpen ? "button" : "span";
  return (
    <Tag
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
    </Tag>
  );
}

function useOpenNotification() {
  const router = useRouter();
  const markRead = useMarkRead();
  return (notification: NotificationDto, after?: () => void) => {
    if (notification.readAt === null) markRead.mutate([notification.id]);
    const href = webLink(notification.link);
    after?.();
    if (href) router.push(href);
  };
}

/** NTF-03: the bell in the top bar with the unread count and the latest few. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();
  const markRead = useMarkRead();
  const openNotification = useOpenNotification();
  const latest = useQuery({
    queryKey: notificationKeys.list({ latest: true }),
    queryFn: () => api.list<NotificationDto>("/notifications", { query: { pageSize: 8 } }),
    enabled: open,
  });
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
          {latest.isPending ? (
            <div className="flex flex-col gap-2 p-2">
              {[0, 1, 2].map((key) => (
                <Skeleton key={key} className="h-12" />
              ))}
            </div>
          ) : latest.isError ? (
            <ErrorState error={latest.error} onRetry={() => void latest.refetch()} />
          ) : latest.data.data.length === 0 ? (
            <p className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted-foreground">
              <BellOff className="size-5" aria-hidden />
              Nothing new. Alerts about stock, orders and the counters arrive here.
            </p>
          ) : (
            <ul className="flex flex-col">
              {latest.data.data.map((notification) => (
                <li key={notification.id}>
                  <NotificationLine
                    notification={notification}
                    compact
                    onOpen={(entry) => openNotification(entry, () => setOpen(false))}
                  />
                </li>
              ))}
            </ul>
          )}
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

/** NTF-03: every notification for the user, unread first by default. */
export function NotificationCentre() {
  const markRead = useMarkRead();
  const openNotification = useOpenNotification();
  const unread = useUnreadCount();
  const screen = useListScreen<NotificationDto>({
    screen: "notifications",
    path: "/notifications",
    queryKey: (query) => notificationKeys.list(query),
    sort: "-createdAt",
    filters: { unread: "", type: "" },
  });
  const { state, update } = screen;
  const count = unread.data?.unread ?? 0;
  return (
    <>
      <PageHeader
        title="Notifications"
        description="Alerts the system raised for you: stock running out or expiring, what to reorder or mark down, unusual activity at the counters, and failed checks."
        primaryAction={
          <Button
            variant="outline"
            disabled={count === 0 || markRead.isPending}
            onClick={() =>
              markRead.mutate(undefined, {
                onSuccess: (result) =>
                  toast.success(
                    `${result.marked} notification${result.marked === 1 ? "" : "s"} marked read`,
                  ),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            <CheckCheck aria-hidden />
            Mark all read
          </Button>
        }
      />
      <DataTable
        {...screen.tableProps}
        // The row (Enter or a click) and the phone card open it; the line inside is plain.
        onOpen={(entry) => openNotification(entry)}
        columns={[
          {
            id: "title",
            header: "Notification",
            cell: ({ row }) => <NotificationLine notification={row.original} />,
            meta: { label: "Notification", csv: (entry) => entry.title },
          },
          {
            id: "state",
            header: "Status",
            cell: ({ row }) =>
              row.original.readAt ? (
                <Badge tone="neutral">Read</Badge>
              ) : (
                <Badge tone="primary">Unread</Badge>
              ),
            meta: { label: "Status", csv: (entry) => (entry.readAt ? "read" : "unread") },
          },
        ]}
        getRowId={(entry) => entry.id}
        caption="Notifications"
        exportName="notifications"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "unread",
                label: "Show",
                value: state.filters.unread || "any",
                options: [
                  { value: "any", label: "All" },
                  { value: "true", label: "Unread only" },
                  { value: "false", label: "Read only" },
                ],
                onChange: (value) => update({ unread: value === "any" ? "" : value }),
              },
              {
                key: "type",
                label: "Kind",
                value: state.filters.type || "any",
                options: [
                  { value: "any", label: "Every kind" },
                  ...Object.entries(NOTIFICATION_TYPE_LABELS).map(([value, label]) => ({
                    value,
                    label,
                  })),
                ],
                onChange: (value) => update({ type: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        // The card is the list's own button, so the line inside is plain content.
        renderCard={(entry) => <NotificationLine notification={entry} />}
        empty={
          <EmptyState
            icon={BellOff}
            title={screen.filtered ? "Nothing matches" : "No notifications"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Alerts about stock, orders and the counters arrive here."
            }
          />
        }
      />
    </>
  );
}
