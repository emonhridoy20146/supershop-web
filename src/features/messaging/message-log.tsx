"use client";

import {
  formatTakaPlain,
  MESSAGE_CHANNEL_LABELS,
  MESSAGE_CHANNELS,
  MESSAGE_STATUSES,
  paisa,
  SMS_PURPOSES,
  SMS_TEMPLATE_KEYS,
  type MessageChannel,
  type MessageLogDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { SMS_PURPOSE_LABELS, templateLabel } from "@/features/settings/sms-text";
import { docLink, docRefTypeOf } from "@/features/workflow/model";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { messagingKeys } from "./api";
import { MESSAGE_STATUS_LABELS, MESSAGE_STATUS_TONES, progressOf } from "./model";

/** Messages a customer's tab shows at a time. */
const CUSTOMER_PAGE_SIZE = 20;
const ANY = "any";

/** The document a message was about, when the back office has a page for it. */
function RelatedLink({ message }: { message: MessageLogDto }) {
  const type = message.relatedType ? docRefTypeOf(message.relatedType) : null;
  if (!type || !message.relatedId) return null;
  return (
    <Link
      href={docLink(type, message.relatedId)}
      className="text-sm underline-offset-4 hover:underline"
    >
      Open the {message.relatedType === "order" ? "order" : type.replaceAll("_", " ")}
    </Link>
  );
}

function StatusCell({ message }: { message: MessageLogDto }) {
  const progress = progressOf(message, formatDateTime);
  return (
    <span className="flex flex-col gap-0.5">
      <Badge tone={MESSAGE_STATUS_TONES[message.status]} className="self-start">
        {MESSAGE_STATUS_LABELS[message.status]}
      </Badge>
      {message.error ? (
        <span className="text-xs text-destructive-strong">{message.error}</span>
      ) : null}
      {progress ? <span className="text-xs text-muted-foreground">{progress}</span> : null}
      {message.fallbackOfId ? (
        <span className="text-xs text-muted-foreground">Sent instead of a failed attempt</span>
      ) : null}
    </span>
  );
}

function MessageText({ message }: { message: MessageLogDto }) {
  return (
    <span className="flex max-w-md flex-col gap-0.5">
      <span className="font-medium">{templateLabel(message.template)}</span>
      {message.subject ? <span className="text-sm">{message.subject}</span> : null}
      <span className="line-clamp-2 text-sm break-words text-muted-foreground">{message.body}</span>
    </span>
  );
}

/** One message as a card: the phone layout of the log and the customer's tab. */
function MessageCard({ message, showCustomer }: { message: MessageLogDto; showCustomer: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start justify-between gap-2">
        <span className="font-medium">
          {MESSAGE_CHANNEL_LABELS[message.channel]} · {templateLabel(message.template)}
        </span>
        <Badge tone={MESSAGE_STATUS_TONES[message.status]}>
          {MESSAGE_STATUS_LABELS[message.status]}
        </Badge>
      </div>
      {message.subject ? <span className="text-sm font-medium">{message.subject}</span> : null}
      <span className="text-sm break-words">{message.body}</span>
      {message.error ? (
        <span className="text-xs text-destructive-strong">{message.error}</span>
      ) : null}
      <span className="text-sm text-muted-foreground">
        {message.to} · {formatDateTime(message.createdAt)} · {message.provider} ·{" "}
        <Money value={paisa(message.costPaisa)} />
      </span>
      {showCustomer && message.customer ? (
        <Link href={`/customers/${message.customer.id}`} className="text-sm hover:underline">
          {message.customer.name}
        </Link>
      ) : null}
      <RelatedLink message={message} />
    </div>
  );
}

const columns: ColumnDef<MessageLogDto>[] = [
  {
    id: "createdAt",
    header: "When",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDateTime(row.original.createdAt)}</span>
    ),
    meta: { label: "When", sortField: "createdAt", csv: (entry) => entry.createdAt },
  },
  {
    id: "channel",
    header: "Channel",
    cell: ({ row }) => MESSAGE_CHANNEL_LABELS[row.original.channel],
    meta: { label: "Channel", csv: (entry) => MESSAGE_CHANNEL_LABELS[entry.channel] },
  },
  {
    id: "to",
    header: "To",
    cell: ({ row }) => (
      <span className="flex flex-col gap-0.5">
        <span className="font-mono text-sm">{row.original.to}</span>
        {row.original.customer ? (
          <Link href={`/customers/${row.original.customer.id}`} className="text-sm hover:underline">
            {row.original.customer.name}
          </Link>
        ) : null}
      </span>
    ),
    meta: {
      label: "To",
      csv: (entry) => (entry.customer ? `${entry.to} (${entry.customer.name})` : entry.to),
    },
  },
  {
    id: "message",
    header: "Message",
    cell: ({ row }) => (
      <span className="flex flex-col gap-1">
        <MessageText message={row.original} />
        <RelatedLink message={row.original} />
      </span>
    ),
    meta: {
      label: "Message",
      csv: (entry) => `${templateLabel(entry.template)}: ${entry.subject ?? ""} ${entry.body}`,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusCell message={row.original} />,
    meta: {
      label: "Status",
      csv: (entry) =>
        `${MESSAGE_STATUS_LABELS[entry.status]}${entry.error ? ` (${entry.error})` : ""}`,
    },
  },
  {
    id: "purpose",
    header: "Kind",
    cell: ({ row }) => SMS_PURPOSE_LABELS[row.original.purpose],
    meta: { label: "Kind", lowPriority: true, csv: (entry) => SMS_PURPOSE_LABELS[entry.purpose] },
  },
  {
    id: "provider",
    header: "Provider",
    cell: ({ row }) => row.original.provider,
    meta: { label: "Provider", lowPriority: true, csv: (entry) => entry.provider },
  },
  {
    id: "cost",
    header: "Cost",
    cell: ({ row }) => <Money value={paisa(row.original.costPaisa)} />,
    meta: {
      label: "Cost",
      align: "right",
      csv: (entry) => formatTakaPlain(paisa(entry.costPaisa)),
    },
  },
];

const anyOption = (label: string) => ({ value: ANY, label });
const fromAny = (value: string) => (value === ANY ? "" : value);

/** INT-04: every message sent on any channel, with its status, cost and what it was about. */
export function MessageLogScreen() {
  const screen = useListScreen<MessageLogDto>({
    screen: "settings.messages",
    path: "/messages",
    queryKey: (query) => messagingKeys.messages(query),
    sort: "-createdAt",
    filters: { channel: "", status: "", purpose: "", template: "", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Message log"
        description="Every SMS, e-mail, push notification and WhatsApp message, with its status and cost. Addresses are partly hidden. Skipped messages were held back on purpose: no consent, the channel is not set up, or the budget is spent."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Messages"
        exportName="message-log"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search address or text",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "channel",
                label: "Channel",
                value: state.filters.channel || ANY,
                options: [
                  anyOption("Every channel"),
                  ...MESSAGE_CHANNELS.map((channel) => ({
                    value: channel,
                    label: MESSAGE_CHANNEL_LABELS[channel],
                  })),
                ],
                onChange: (value) => update({ channel: fromAny(value) }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  anyOption("Any status"),
                  ...MESSAGE_STATUSES.map((status) => ({
                    value: status,
                    label: MESSAGE_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: fromAny(value) }),
              },
              {
                key: "template",
                label: "Message",
                value: state.filters.template || ANY,
                options: [
                  anyOption("Every message"),
                  ...SMS_TEMPLATE_KEYS.map((key) => ({ value: key, label: templateLabel(key) })),
                ],
                onChange: (value) => update({ template: fromAny(value) }),
              },
              {
                key: "purpose",
                label: "Kind",
                value: state.filters.purpose || ANY,
                options: [
                  anyOption("Every kind"),
                  ...SMS_PURPOSES.map((purpose) => ({
                    value: purpose,
                    label: SMS_PURPOSE_LABELS[purpose],
                  })),
                ],
                onChange: (value) => update({ purpose: fromAny(value) }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => <MessageCard message={entry} showCustomer />}
        empty={
          <EmptyState
            icon={MessagesSquare}
            title={screen.filtered ? "No messages match" : "No messages sent yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Receipts, order updates, reminders and campaigns appear here once sent."
            }
          />
        }
      />
    </>
  );
}

/** The customer 360 "Messages" tab: what was sent to this customer, newest first. */
export function CustomerMessages({ customerId }: { customerId: string }) {
  const { can } = useSession();
  const [page, setPage] = useState(1);
  const [channel, setChannel] = useState<MessageChannel | "">("");
  const query = { customerId, channel: channel || undefined, page, pageSize: CUSTOMER_PAGE_SIZE };
  const messages = useQuery({
    queryKey: messagingKeys.messages(query),
    queryFn: () =>
      api.list<MessageLogDto>("/messages", { query: { ...query, sort: "-createdAt" } }),
    placeholderData: (previous) => previous,
  });
  const pages = Math.max(1, Math.ceil((messages.data?.meta.total ?? 0) / CUSTOMER_PAGE_SIZE));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-56">
          <SelectControl
            id="customer-messages-channel"
            ariaLabel="Channel"
            value={channel || ANY}
            onChange={(value) => {
              setPage(1);
              setChannel(MESSAGE_CHANNELS.find((entry) => entry === value) ?? "");
            }}
            options={[
              anyOption("Every channel"),
              ...MESSAGE_CHANNELS.map((entry) => ({
                value: entry,
                label: MESSAGE_CHANNEL_LABELS[entry],
              })),
            ]}
            placeholder="Channel"
          />
        </div>
        {can("message.view") ? (
          <Button asChild variant="outline" size="sm">
            <Link href="/settings/messages">Open the full message log</Link>
          </Button>
        ) : null}
      </div>
      {messages.isPending ? (
        <PageSkeleton rows={3} />
      ) : messages.isError ? (
        <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
      ) : messages.data.data.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title={channel ? "Nothing on this channel" : "No messages to this customer yet"}
          description="Receipts, order updates, reminders and offers sent to them appear here."
        />
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Messages to this customer">
          {messages.data.data.map((message) => (
            <li key={message.id} className="rounded-lg border p-3">
              <MessageCard message={message} showCustomer={false} />
            </li>
          ))}
        </ul>
      )}
      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span className="tabular-nums">
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}
