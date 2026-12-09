"use client";

import { type WebhookDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Webhook } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useListScreen } from "@/features/settings/list-screen";
import { integrationKeys, WEBHOOKS } from "./api";
import { eventsSummary } from "./webhook-model";
import { lastDeliveryText, WebhookStatusBadge } from "./webhook-status";

/**
 * INT-05 (D-183): outbound webhooks. Chosen events are POSTed to another system's address, signed
 * with the endpoint's secret, retried for a day, and the endpoint is switched off after repeated
 * failures. Each delivery can be inspected and sent again. The list, new, page, form fields and
 * status badges are separate modules so each route loads only its own screen (8.5).
 */
// List ------------------------------------------------------------------------------------------

const columns: ColumnDef<WebhookDto>[] = [
  {
    id: "name",
    header: "Name",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Name", sortField: "name", csv: (webhook) => webhook.name },
  },
  {
    id: "url",
    header: "Address",
    cell: ({ row }) => (
      <span className="line-clamp-1 font-mono text-xs break-all">{row.original.url}</span>
    ),
    meta: { label: "Address", csv: (webhook) => webhook.url },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <WebhookStatusBadge webhook={row.original} />,
    meta: { label: "Status", csv: (webhook) => (webhook.isActive ? "on" : "off") },
  },
  {
    id: "events",
    header: "Events",
    cell: ({ row }) => eventsSummary(row.original.events),
    meta: { label: "Events", lowPriority: true, csv: (webhook) => webhook.events.join(" ") },
  },
  {
    id: "lastDeliveryAt",
    header: "Last sent",
    cell: ({ row }) => lastDeliveryText(row.original),
    meta: { label: "Last sent", csv: (webhook) => webhook.lastDeliveryAt ?? "" },
  },
  {
    id: "pending",
    header: "Queued",
    cell: ({ row }) => <span className="tabular-nums">{row.original.pending}</span>,
    meta: { label: "Queued", align: "right", lowPriority: true, csv: (webhook) => webhook.pending },
  },
];

function AddButton() {
  return (
    <Button asChild>
      <Link href={`${WEBHOOKS}/new`}>
        <Plus aria-hidden />
        Add webhook
      </Link>
    </Button>
  );
}

const STATUS_OPTIONS = [
  { value: "all", label: "On and off" },
  { value: "active", label: "On" },
  { value: "inactive", label: "Off" },
];

export function WebhooksList() {
  const router = useRouter();
  const screen = useListScreen<WebhookDto>({
    screen: "settings.webhooks",
    path: "/webhook-endpoints",
    queryKey: (query) => [...integrationKeys.webhooks, "list", query],
    sort: "-createdAt",
    filters: { status: "all" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Webhooks"
        description="Send events (a sale, an order placed, a price change…) to another system as they happen, signed so it can trust them."
        primaryAction={<AddButton />}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(webhook) => webhook.id}
        onOpen={(webhook) => router.push(`${WEBHOOKS}/${webhook.id}`)}
        caption="Webhooks"
        exportName="webhooks"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name or address",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "all",
                options: STATUS_OPTIONS,
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(webhook) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{webhook.name}</span>
              <WebhookStatusBadge webhook={webhook} />
            </div>
            <span className="font-mono text-xs break-all">{webhook.url}</span>
            <span className="text-xs text-muted-foreground">
              {eventsSummary(webhook.events)} · {lastDeliveryText(webhook)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Webhook}
            title={screen.filtered ? "No webhooks match" : "No webhooks"}
            description={
              screen.filtered
                ? "Try another status or clear the filters."
                : "Add one when another system should hear about sales, orders or stock as they happen."
            }
            action={screen.filtered ? undefined : <AddButton />}
          />
        }
      />
    </>
  );
}

// Form ------------------------------------------------------------------------------------------
