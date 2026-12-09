"use client";

import {
  EDI_DOCUMENT_TYPE_LABELS,
  EDI_FORMAT_LABELS,
  EDI_MESSAGE_STATUS_LABELS,
  type EdiMessageDetailDto,
  type EdiMessageDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowDownLeft, ArrowUpRight, Copy, FileStack, RotateCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import {
  ediKeys,
  useEdiMessage,
  useEdiMutation,
  useEdiSourceMessage,
  usePurchaseOrderEdiMessages,
} from "./api";
import {
  attemptText,
  canResend,
  connectionHref,
  DIRECTION_LABELS,
  DIRECTION_OPTIONS,
  DOCUMENT_TYPE_OPTIONS,
  EDI_MESSAGES_PATH,
  EDI_PATH,
  entityHref,
  entityText,
  MESSAGE_STATUS_OPTIONS,
  MESSAGE_STATUS_TONES,
  messageHref,
  payloadText,
} from "./model";

/**
 * SRM-12 (D-213): the EDI message log — every document sent to or received from a supplier's
 * system, what it created, and why one was refused or not delivered. Ours can be sent again.
 */

export function EdiMessageStatusBadge({ message }: { message: Pick<EdiMessageDto, "status"> }) {
  return (
    <Badge tone={MESSAGE_STATUS_TONES[message.status]}>
      {EDI_MESSAGE_STATUS_LABELS[message.status]}
    </Badge>
  );
}

function DirectionText({ message }: { message: Pick<EdiMessageDto, "direction"> }) {
  const Icon = message.direction === "out" ? ArrowUpRight : ArrowDownLeft;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon aria-hidden className="size-4 text-muted-foreground" />
      {DIRECTION_LABELS[message.direction]}
    </span>
  );
}

const referenceText = (message: Pick<EdiMessageDto, "controlRef" | "partnerDocumentNo">) =>
  message.partnerDocumentNo ?? message.controlRef;

function EntityLink({ message }: { message: Pick<EdiMessageDto, "entity"> }) {
  if (!message.entity) return <span className="text-muted-foreground">None</span>;
  return (
    <Link
      href={entityHref(message.entity)}
      className="hover:underline"
      onClick={(event) => event.stopPropagation()}
    >
      {entityText(message.entity)}
    </Link>
  );
}

const columns: ColumnDef<EdiMessageDto>[] = [
  {
    id: "createdAt",
    header: "When",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: { label: "When", sortField: "createdAt", csv: (row) => row.createdAt },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => row.original.supplier.name,
    meta: { label: "Supplier", csv: (row) => row.supplier.name },
  },
  {
    id: "direction",
    header: "Direction",
    cell: ({ row }) => <DirectionText message={row.original} />,
    meta: { label: "Direction", lowPriority: true, csv: (row) => row.direction },
  },
  {
    id: "documentType",
    header: "Document",
    cell: ({ row }) => EDI_DOCUMENT_TYPE_LABELS[row.original.documentType],
    meta: {
      label: "Document",
      csv: (row) => EDI_DOCUMENT_TYPE_LABELS[row.documentType],
    },
  },
  {
    id: "reference",
    header: "Reference",
    cell: ({ row }) => <span className="font-mono text-xs">{referenceText(row.original)}</span>,
    meta: { label: "Reference", lowPriority: true, csv: referenceText },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <EdiMessageStatusBadge message={row.original} />,
    meta: { label: "Status", csv: (row) => EDI_MESSAGE_STATUS_LABELS[row.status] },
  },
  {
    id: "entity",
    header: "Our document",
    cell: ({ row }) => <EntityLink message={row.original} />,
    meta: {
      label: "Our document",
      lowPriority: true,
      csv: (row) => (row.entity ? entityText(row.entity) : ""),
    },
  },
];

const ANY = "";

/** The message log; the connection page shows one supplier's with `fixedQuery`. */
export function EdiMessagesTable({
  screen: screenName,
  fixedQuery,
  exportName,
}: {
  screen: string;
  fixedQuery?: Record<string, string>;
  exportName: string;
}) {
  const router = useRouter();
  const screen = useListScreen<EdiMessageDto>({
    screen: screenName,
    path: "/edi/messages",
    queryKey: (query) => [...ediKeys.messages, "list", query],
    sort: "-createdAt",
    filters: { direction: ANY, documentType: ANY, status: ANY },
    fixedQuery,
  });
  const { state, update } = screen;
  return (
    <DataTable
      {...screen.tableProps}
      columns={columns}
      getRowId={(message) => message.id}
      onOpen={(message) => router.push(messageHref(message.id))}
      caption="EDI messages"
      exportName={exportName}
      toolbar={
        <FilterBar
          search={{
            value: state.q,
            onChange: (q) => update({ q }),
            placeholder: "Search reference or document number",
          }}
          filters={[
            {
              key: "direction",
              label: "Direction",
              value: state.filters.direction ?? ANY,
              options: [{ value: ANY, label: "Both ways" }, ...DIRECTION_OPTIONS],
              onChange: (direction) => update({ direction }),
            },
            {
              key: "documentType",
              label: "Document",
              value: state.filters.documentType ?? ANY,
              options: [{ value: ANY, label: "Any document" }, ...DOCUMENT_TYPE_OPTIONS],
              onChange: (documentType) => update({ documentType }),
            },
            {
              key: "status",
              label: "Status",
              value: state.filters.status ?? ANY,
              options: [{ value: ANY, label: "Any status" }, ...MESSAGE_STATUS_OPTIONS],
              onChange: (status) => update({ status }),
            },
          ]}
          activeCount={screen.activeCount}
          onClear={screen.clearFilters}
          extra={screen.savedViews}
        />
      }
      renderCard={(message) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="font-medium">{EDI_DOCUMENT_TYPE_LABELS[message.documentType]}</span>
            <EdiMessageStatusBadge message={message} />
          </div>
          <span className="text-sm">
            {message.supplier.name} · {DIRECTION_LABELS[message.direction]}
          </span>
          <span className="text-xs text-muted-foreground">
            {formatDateTime(message.createdAt)} ·{" "}
            <span className="font-mono">{referenceText(message)}</span>
          </span>
        </div>
      )}
      empty={
        <EmptyState
          icon={FileStack}
          title={screen.filtered ? "No messages match" : "No EDI messages yet"}
          description={
            screen.filtered
              ? "Try another direction, document or status, or clear the search."
              : "Orders sent to EDI suppliers and the documents they send back show here."
          }
        />
      }
    />
  );
}

export function EdiMessagesList() {
  return (
    <>
      <PageHeader
        title="EDI messages"
        breadcrumbs={[{ label: "Supplier EDI", href: EDI_PATH }, { label: "Messages" }]}
        description="Every document exchanged with suppliers' systems, newest first."
      />
      <EdiMessagesTable screen="purchasing.edi.messages" exportName="edi-messages" />
    </>
  );
}

// Message page ----------------------------------------------------------------------------------

export function EdiMessagePage({ id }: { id: string }) {
  const query = useEdiMessage(id);
  const crumbs = [
    { label: "Supplier EDI", href: EDI_PATH },
    { label: "Messages", href: EDI_MESSAGES_PATH },
  ];
  if (!query.data)
    return (
      <>
        <PageHeader title="EDI message" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <MessageDocument message={query.data} crumbs={crumbs} />;
}

function MessageDocument({
  message,
  crumbs,
}: {
  message: EdiMessageDetailDto;
  crumbs: readonly { label: string; href: string }[];
}) {
  const { can } = useSession();
  const resend = useEdiMutation<EdiMessageDto>();
  const [confirming, setConfirming] = useState(false);
  const title = EDI_DOCUMENT_TYPE_LABELS[message.documentType];
  const facts = [
    {
      label: "Supplier",
      value: (
        <Link href={connectionHref(message.connectionId)} className="hover:underline">
          {message.supplier.name}
        </Link>
      ),
    },
    { label: "Direction", value: <DirectionText message={message} /> },
    { label: "When", value: formatDateTime(message.createdAt) },
    { label: "Format", value: EDI_FORMAT_LABELS[message.format] },
    {
      label: "Reference",
      value: <span className="font-mono text-xs">{message.controlRef}</span>,
    },
    ...(message.partnerDocumentNo
      ? [{ label: "Supplier's number", value: message.partnerDocumentNo }]
      : []),
    { label: "Our document", value: <EntityLink message={message} /> },
    ...(message.direction === "out" ? [{ label: "Sending", value: attemptText(message) }] : []),
    ...(message.deliveredAt
      ? [{ label: "Delivered", value: formatDateTime(message.deliveredAt) }]
      : []),
    ...(message.acknowledgedAt
      ? [
          {
            label: "Acknowledged",
            value: `${formatDateTime(message.acknowledgedAt)}${
              message.acknowledgementRef ? ` · ${message.acknowledgementRef}` : ""
            }`,
          },
        ]
      : []),
    ...(message.nextAttemptAt && message.status === "failed"
      ? [{ label: "Next try", value: formatDateTime(message.nextAttemptAt) }]
      : []),
  ];
  return (
    <>
      <DocumentPage
        title={`${title} · ${message.controlRef}`}
        breadcrumbs={[...crumbs, { label: message.controlRef }]}
        status={<EdiMessageStatusBadge message={message} />}
        facts={facts}
        primaryAction={
          canResend(message) && can("supplier.edi.manage") ? (
            <Button variant="outline" onClick={() => setConfirming(true)}>
              <RotateCw aria-hidden />
              Send again
            </Button>
          ) : undefined
        }
        tabs={[
          {
            value: "payload",
            label: message.direction === "out" ? "As sent" : "As received",
            content: <PayloadView message={message} />,
          },
        ]}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Send ${message.controlRef} again?`}
        description={
          message.status === "delivered" || message.status === "acknowledged"
            ? "The supplier already has it. Send it again only when the supplier asks."
            : "It is queued and sent the same way as before."
        }
        confirmLabel="Send again"
        pending={resend.isPending}
        onConfirm={() =>
          resend.mutate(
            {
              method: "post",
              path: `/edi/messages/${encodeURIComponent(message.id)}/resend`,
            },
            {
              onSuccess: () => {
                setConfirming(false);
                toast.success(`${message.controlRef} is queued to send again`);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}

function PayloadView({ message }: { message: EdiMessageDetailDto }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.payload);
      toast.success("Copied");
    } catch {
      toast.error("Copy is blocked by the browser. Select the text and copy it by hand.");
    }
  };
  return (
    <div className="flex flex-col gap-3">
      {message.error ? (
        <Alert tone={message.status === "rejected" ? "destructive" : "warning"} title="Why">
          {message.error}
        </Alert>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">
          {EDI_FORMAT_LABELS[message.format]}, laid out one{" "}
          {message.format === "edifact" ? "segment" : "field"} a line
        </span>
        <Button variant="outline" size="sm" onClick={() => void copy()}>
          <Copy aria-hidden />
          Copy as sent
        </Button>
      </div>
      <pre
        className="max-h-[32rem] overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap break-all"
        aria-label="Message content"
        tabIndex={0}
      >
        {payloadText(message.payload, message.format)}
      </pre>
    </div>
  );
}

// On a purchase order ---------------------------------------------------------------------------

/** SRM-12: what went to and came from the supplier's system about one order. */
export function PurchaseOrderEdiMessages({ purchaseOrderId }: { purchaseOrderId: string }) {
  const query = usePurchaseOrderEdiMessages(purchaseOrderId);
  if (query.isPending) return <Skeleton className="h-32" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const messages = query.data.data;
  if (messages.length === 0)
    return (
      <EmptyState
        icon={FileStack}
        title="No EDI messages"
        description="When the supplier is connected by EDI, the order sent and the documents it sends back show here."
      />
    );
  return (
    <ul className="flex flex-col divide-y rounded-lg border" aria-label="EDI messages">
      {messages.map((message) => (
        <li key={message.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
          <span className="flex min-w-0 flex-col gap-0.5">
            <Link href={messageHref(message.id)} className="font-medium hover:underline">
              {EDI_DOCUMENT_TYPE_LABELS[message.documentType]}
            </Link>
            <span className="text-xs text-muted-foreground">
              <DirectionText message={message} /> · {formatDateTime(message.createdAt)}
            </span>
          </span>
          <EdiMessageStatusBadge message={message} />
        </li>
      ))}
    </ul>
  );
}

/** "By EDI · ASN-…" linking the message a document came in, when it came by EDI. */
export function EdiSourceLink({
  entityId,
  query,
  fallback = null,
}: {
  entityId: string;
  query: Record<string, string>;
  fallback?: ReactNode;
}) {
  const { can } = useSession();
  const source = useEdiSourceMessage(entityId, query, can("supplier.edi.view"));
  if (!source.data) return fallback;
  return (
    <Link href={messageHref(source.data.id)} className="hover:underline">
      By EDI ·{" "}
      <span className="font-mono">{source.data.partnerDocumentNo ?? source.data.controlRef}</span>
    </Link>
  );
}
