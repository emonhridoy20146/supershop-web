"use client";

import {
  CAMPAIGN_MESSAGE_STATUSES,
  MESSAGE_CHANNEL_LABELS,
  paisa,
  type CampaignMessageDto,
  type CampaignStatsDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field } from "@/components/form/field";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { marketingKeys } from "./api";
import { RECIPIENT_STATUS_LABELS, RECIPIENT_STATUS_TONES, recipientNote } from "./model";

const RECIPIENTS_PAGE_SIZE = 25;
const ALL = "all";

const count = (value: number) => value.toLocaleString("en-US");

/** MKT-09: how far a campaign or automation got and what it cost. */
export function StatsTiles({ stats, label }: { stats: CampaignStatsDto; label: string }) {
  const tiles = [
    { label: "Recipients", value: count(stats.recipients) },
    { label: "Sent", value: count(stats.sent) },
    { label: "Waiting", value: count(stats.queued) },
    { label: "Failed", value: count(stats.failed) },
    { label: "Skipped", value: count(stats.skipped) },
    { label: "Coupons used", value: count(stats.couponsRedeemed) },
    { label: "Cost", value: <Money value={paisa(stats.costPaisa)} /> },
  ];
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <h2 className="text-sm font-medium text-muted-foreground">{label}</h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {tiles.map((tile) => (
          <div key={tile.label} className="flex flex-col gap-1 rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">{tile.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{tile.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Every customer a campaign or automation wrote to, with why some were skipped. */
export function Recipients({
  kind,
  id,
  path,
  sort,
  emptyText,
}: {
  kind: string;
  id: string;
  path: string;
  sort: string;
  emptyText: string;
}) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(ALL);
  const query = {
    status: status === ALL ? undefined : status,
    page,
    pageSize: RECIPIENTS_PAGE_SIZE,
    sort,
  };
  const messages = useQuery({
    queryKey: marketingKeys.messages(kind, id, query),
    queryFn: () => api.list<CampaignMessageDto>(path, { query }),
    placeholderData: (previous) => previous,
  });
  const pages = Math.max(1, Math.ceil((messages.data?.meta.total ?? 0) / RECIPIENTS_PAGE_SIZE));
  return (
    <div className="flex flex-col gap-4">
      <Field id={`${kind}-recipient-status`} label="Show" className="w-full sm:w-56">
        <SelectControl
          id={`${kind}-recipient-status`}
          value={status}
          onChange={(value) => {
            setStatus(value || ALL);
            setPage(1);
          }}
          options={[
            { value: ALL, label: "Everyone" },
            ...CAMPAIGN_MESSAGE_STATUSES.map((entry) => ({
              value: entry,
              label: RECIPIENT_STATUS_LABELS[entry],
            })),
          ]}
          placeholder="Everyone"
        />
      </Field>
      {messages.isPending ? (
        <PageSkeleton rows={4} />
      ) : messages.isError ? (
        <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
      ) : messages.data.data.length === 0 ? (
        <EmptyState
          icon={Send}
          title={status === ALL ? "No messages yet" : "None with this status"}
          description={status === ALL ? emptyText : "Choose another status to see the rest."}
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Recipients">
          {messages.data.data.map((message) => {
            const note = recipientNote(message);
            return (
              <li
                key={message.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <Link
                    href={`/customers/${message.customer.id}`}
                    className="font-medium hover:underline"
                  >
                    {message.customer.name}
                  </Link>
                  <span className="text-sm text-muted-foreground">
                    {message.channel ? MESSAGE_CHANNEL_LABELS[message.channel] : "Not sent"}
                    {message.sentAt ? ` · ${formatDateTime(message.sentAt)}` : ""}
                    {message.couponCode ? (
                      <>
                        {" · coupon "}
                        <span className="font-mono">{message.couponCode}</span>
                      </>
                    ) : null}
                  </span>
                  {note ? <span className="text-sm break-words">{note}</span> : null}
                </span>
                <Badge tone={RECIPIENT_STATUS_TONES[message.status]}>
                  {RECIPIENT_STATUS_LABELS[message.status]}
                </Badge>
              </li>
            );
          })}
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
