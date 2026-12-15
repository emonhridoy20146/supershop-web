"use client";

import type { NotificationDto } from "@supershop/shared";
import { BellOff, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { notificationKeys, useMarkRead, useUnreadCount } from "./api";
import { NOTIFICATION_TYPE_LABELS } from "./kinds";
import { NotificationLine, useOpenNotification } from "./notification-line";

// The page lives apart from the bell so the top bar does not load the list screen (05 §11).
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
                  { value: "any", label: "Read or unread" },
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
