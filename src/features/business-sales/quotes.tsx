"use client";

import {
  businessDateOf,
  formatTakaPlain,
  paisa,
  QUOTE_STATUS_LABELS,
  QUOTE_STATUSES,
  uuidv7,
  type BusinessCustomerDto,
  type QuoteAction,
  type QuoteDto,
  type QuoteStatus,
  type SalesOrderDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { FileText, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { addressLine } from "@/features/store/address";
import { formatDate, formatDateTime } from "@/lib/format";
import { b2bKeys, useB2bMutation, useBusinessCustomer, useQuote } from "./api";
import {
  defaultAddressId,
  docLineProblems,
  docLinesBody,
  docLinesFrom,
  quoteMoves,
  type DocLine,
} from "./doc-model";
import { AddressSelect, CompanyPicker, DocLinesEditor, DocLinesTable } from "./doc-ui";
import { B2B_ROOT } from "./nav";

const LIST = `${B2B_ROOT}/quotes`;
/** A quote's prices hold for two weeks unless changed. */
const DEFAULT_VALID_DAYS = 14;
const MS_PER_DAY = 86_400_000;

const QUOTE_TONES: Readonly<
  Record<QuoteStatus, "neutral" | "info" | "warning" | "success" | "destructive">
> = {
  draft: "neutral",
  pending_approval: "warning",
  sent: "info",
  accepted: "success",
  rejected: "destructive",
  expired: "neutral",
  converted: "success",
  cancelled: "neutral",
};

export function QuoteStatusBadge({ status }: { status: QuoteStatus }) {
  return <Badge tone={QUOTE_TONES[status]}>{QUOTE_STATUS_LABELS[status]}</Badge>;
}

const columns: ColumnDef<QuoteDto>[] = [
  {
    id: "number",
    header: "Quote",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Quote", csv: (quote) => quote.number },
  },
  {
    id: "customer",
    header: "Company",
    cell: ({ row }) => row.original.customer.name,
    meta: { label: "Company", csv: (quote) => quote.customer.name },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <QuoteStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (quote) => QUOTE_STATUS_LABELS[quote.status] },
  },
  {
    id: "validUntil",
    header: "Valid until",
    cell: ({ row }) => formatDate(row.original.validUntil),
    meta: {
      label: "Valid until",
      sortField: "validUntil",
      lowPriority: true,
      csv: (quote) => quote.validUntil,
    },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
    meta: {
      label: "Total",
      align: "right",
      sortField: "totalPaisa",
      csv: (quote) => formatTakaPlain(paisa(quote.totalPaisa)),
    },
  },
  {
    id: "createdAt",
    header: "Made",
    cell: ({ row }) => formatDateTime(row.original.createdAt),
    meta: { label: "Made", sortField: "createdAt", lowPriority: true, csv: (q) => q.createdAt },
  },
];

/** B2B-04: price quotes to companies, approved when below their prices. */
export function QuotesList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<QuoteDto>({
    screen: "b2b.quotes",
    path: "/b2b/quotes",
    queryKey: (query) => [...b2bKeys.quotes, "list", query],
    sort: "-createdAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  const add = can("quote.create") ? (
    <Button asChild>
      <Link href={`${LIST}/new`}>
        <Plus aria-hidden />
        New quote
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Quotes"
        description="Prices offered to a company until a date. A price below the company's own waits for approval before it is sent; an accepted quote becomes a sales order."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(quote) => quote.id}
        onOpen={(quote) => router.push(`${LIST}/${quote.id}`)}
        caption="Quotes"
        exportName="quotes"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number or company",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...QUOTE_STATUSES.map((status) => ({
                    value: status,
                    label: QUOTE_STATUS_LABELS[status],
                  })),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(quote) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono">{quote.number}</span>
              <QuoteStatusBadge status={quote.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm">
              <span className="text-muted-foreground">{quote.customer.name}</span>
              <Money value={paisa(quote.totalPaisa)} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={FileText}
            title={screen.filtered ? "No quotes match" : "No quotes yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Quote a company its prices for a list of products."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

const inDays = (days: number) => businessDateOf(new Date(Date.now() + days * MS_PER_DAY));

function QuoteFormView({
  quote,
  company: initialCompany,
}: {
  quote?: QuoteDto;
  company: BusinessCustomerDto | null;
}) {
  const router = useRouter();
  const mutation = useB2bMutation<QuoteDto>();
  const [id] = useState(uuidv7);
  const [company, setCompany] = useState<BusinessCustomerDto | null>(initialCompany);
  const [addressId, setAddressId] = useState(
    quote?.address?.id ?? defaultAddressId(initialCompany),
  );
  const [validUntil, setValidUntil] = useState(quote?.validUntil ?? inDays(DEFAULT_VALID_DAYS));
  const [notes, setNotes] = useState(quote?.notes ?? "");
  const [lines, setLines] = useState<DocLine[]>(quote ? docLinesFrom(quote.lines) : []);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems: Record<string, string> = {
    ...docLineProblems(lines),
    ...(company ? {} : { company: "Choose the company" }),
    ...(validUntil ? {} : { validUntil: "Enter the last day the prices hold" }),
  };
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const touch = () => setTouched(true);

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0 || !company) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    const body = {
      validUntil,
      addressId: addressId || null,
      notes: notes.trim() || null,
      lines: docLinesBody(lines),
    };
    mutation.mutate(
      quote
        ? { method: "patch", path: `/b2b/quotes/${quote.id}`, body }
        : { method: "post", path: "/b2b/quotes", body: { id, customerId: company.id, ...body } },
      {
        onSuccess: (result) => {
          setSaved(true);
          toast.success(quote ? "Quote saved" : `Quote ${result.number} made`);
          router.push(`${LIST}/${result.id}`);
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={touched && !saved}
      pending={mutation.isPending}
      submitLabel={quote ? "Save quote" : "Make quote"}
      onCancel={() => router.push(quote ? `${LIST}/${quote.id}` : LIST)}
      error={<FormError message={formError} />}
    >
      <FormSection title="Company" description="Prices start from the company's price list.">
        <Field id="quote-company" label="Company" required error={shown("company")}>
          {quote ? (
            <p className="text-sm">{quote.customer.name}</p>
          ) : (
            <CompanyPicker
              id="quote-company"
              value={company}
              onChange={(next) => {
                touch();
                setCompany(next);
                setAddressId(defaultAddressId(next));
              }}
              invalid={Boolean(shown("company"))}
            />
          )}
        </Field>
        <Field id="quote-address" label="Deliver to">
          <AddressSelect
            id="quote-address"
            company={company}
            value={addressId}
            onChange={(value) => {
              touch();
              setAddressId(value);
            }}
          />
        </Field>
        <Field
          id="quote-valid"
          label="Valid until"
          required
          hint="The last day the prices hold."
          error={shown("validUntil")}
        >
          <Input
            id="quote-valid"
            type="date"
            value={validUntil}
            onChange={(event) => {
              touch();
              setValidUntil(event.target.value);
            }}
          />
        </Field>
      </FormSection>
      <FormSection
        title="Products"
        description="Leave the agreed price empty to quote the company's own price."
      >
        <div className="md:col-span-2">
          <DocLinesEditor
            lines={lines}
            onChange={(next) => {
              touch();
              setLines(next);
            }}
            problem={shown}
          />
        </div>
      </FormSection>
      <FormSection title="Notes">
        <Field
          id="quote-notes"
          label="Notes"
          hint="Printed on the quote."
          className="md:col-span-2"
        >
          <Textarea
            id="quote-notes"
            rows={2}
            value={notes}
            onChange={(event) => {
              touch();
              setNotes(event.target.value);
            }}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

export function QuoteNew() {
  const params = useSearchParams();
  const customerId = params.get("customerId") ?? "";
  return (
    <>
      <PageHeader
        title="New quote"
        breadcrumbs={[{ label: "Quotes", href: LIST }, { label: "New" }]}
      />
      {customerId ? <QuoteNewFor customerId={customerId} /> : <QuoteFormView company={null} />}
    </>
  );
}

function QuoteNewFor({ customerId }: { customerId: string }) {
  const company = useBusinessCustomer(customerId);
  if (company.isPending) return <PageSkeleton />;
  return <QuoteFormView company={company.data ?? null} />;
}

export function QuoteEdit({ id }: { id: string }) {
  const query = useQuote(id);
  const company = useBusinessCustomer(query.data?.customer.id ?? "");
  const crumbs = [{ label: "Quotes", href: LIST }];
  if (!query.data || company.isPending)
    return (
      <>
        <PageHeader title="Edit quote" breadcrumbs={crumbs} />
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title={`Edit quote ${query.data.number}`}
        breadcrumbs={[
          ...crumbs,
          { label: query.data.number, href: `${LIST}/${id}` },
          { label: "Edit" },
        ]}
      />
      <QuoteFormView quote={query.data} company={company.data ?? null} />
    </>
  );
}

export function QuotePage({ id }: { id: string }) {
  const query = useQuote(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Quote" breadcrumbs={[{ label: "Quotes", href: LIST }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <QuoteDocument quote={query.data} />;
}

interface Move {
  readonly action: QuoteAction;
  readonly label: string;
  readonly done: string;
  readonly reason?: boolean;
  readonly destructive?: boolean;
  readonly approver?: boolean;
}

const MOVES: Readonly<Record<QuoteAction, Move>> = {
  submit: { action: "submit", label: "Submit for approval", done: "sent for approval" },
  approve: { action: "approve", label: "Approve", done: "approved", approver: true },
  reject: {
    action: "reject",
    label: "Reject",
    done: "rejected",
    reason: true,
    destructive: true,
    approver: true,
  },
  send: { action: "send", label: "Mark as sent", done: "sent to the customer" },
  accept: { action: "accept", label: "Customer accepted", done: "accepted" },
  decline: {
    action: "decline",
    label: "Customer declined",
    done: "declined",
    reason: true,
    destructive: true,
  },
  cancel: {
    action: "cancel",
    label: "Cancel quote",
    done: "cancelled",
    reason: true,
    destructive: true,
  },
};

/** The moves a quote can make now (the API checks them again). */
const CONVERTIBLE: readonly QuoteStatus[] = ["sent", "accepted"];

function QuoteDocument({ quote }: { quote: QuoteDto }) {
  const { can } = useSession();
  const mutation = useB2bMutation<QuoteDto>();
  const [moving, setMoving] = useState<Move | null>(null);
  const [converting, setConverting] = useState(false);
  const moves = quoteMoves(quote)
    .map((action) => MOVES[action])
    .filter((move) => (move.approver ? can("quote.approve") : can("quote.create")));
  const run = (move: Move, reason: string) =>
    mutation.mutate(
      {
        method: "post",
        path: `/b2b/quotes/${quote.id}/${move.action}`,
        body: reason ? { reason } : {},
      },
      {
        onSuccess: () => {
          toast.success(`Quote ${quote.number} ${move.done}`);
          setMoving(null);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const editable = quote.status === "draft" && can("quote.create");
  const convert = CONVERTIBLE.includes(quote.status) && can("sales_order.manage");
  return (
    <>
      <DocumentPage
        title={`Quote ${quote.number}`}
        breadcrumbs={[{ label: "Quotes", href: LIST }, { label: quote.number }]}
        status={<QuoteStatusBadge status={quote.status} />}
        facts={[
          { label: "Company", value: quote.customer.name },
          { label: "Valid until", value: formatDate(quote.validUntil) },
          { label: "Total", value: <Money value={paisa(quote.totalPaisa)} /> },
          ...(quote.salesOrder
            ? [
                {
                  label: "Order",
                  value: (
                    <Link
                      href={`${B2B_ROOT}/orders/${quote.salesOrder.id}`}
                      className="font-mono hover:underline"
                    >
                      {quote.salesOrder.number}
                    </Link>
                  ),
                },
              ]
            : []),
        ]}
        primaryAction={
          <QuotePrimary
            quote={quote}
            convert={convert}
            editable={editable}
            onConvert={() => setConverting(true)}
          />
        }
        actions={moves.map((move) => ({
          label: move.label,
          destructive: move.destructive,
          onSelect: () => (move.reason ? setMoving(move) : run(move, "")),
        }))}
        tabs={[
          {
            value: "lines",
            label: `Lines (${quote.lines.length})`,
            content: (
              <div className="flex flex-col gap-4">
                <QuoteNotices quote={quote} />
                <DocLinesTable lines={quote.lines} totalPaisa={quote.totalPaisa} />
                {quote.address ? (
                  <p className="text-sm">
                    <span className="text-muted-foreground">Deliver to: </span>
                    {quote.address.label} · {addressLine(quote.address.address)}
                  </p>
                ) : null}
                {quote.notes ? <p className="text-sm whitespace-pre-line">{quote.notes}</p> : null}
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "quote", entityId: quote.id }}
      />
      <ConfirmDialog
        open={moving !== null}
        onOpenChange={(open) => (open ? null : setMoving(null))}
        title={moving ? `${moving.label}: ${quote.number}` : ""}
        description="Say why. The reason is kept on the quote."
        confirmLabel={moving?.label ?? "Confirm"}
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) => (moving ? run(moving, reason) : undefined)}
      />
      <Dialog open={converting} onOpenChange={setConverting}>
        <DialogContent>
          {converting ? <ConvertForm quote={quote} onDone={() => setConverting(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function QuotePrimary({
  quote,
  convert,
  editable,
  onConvert,
}: {
  quote: QuoteDto;
  convert: boolean;
  editable: boolean;
  onConvert: () => void;
}) {
  if (convert) return <Button onClick={onConvert}>Make a sales order</Button>;
  if (!editable) return null;
  return (
    <Button asChild>
      <Link href={`${LIST}/${quote.id}/edit`}>
        <Pencil aria-hidden />
        Edit
      </Link>
    </Button>
  );
}

function QuoteNotices({ quote }: { quote: QuoteDto }) {
  if (quote.rejectedReason && (quote.status === "rejected" || quote.status === "cancelled"))
    return (
      <Alert tone="destructive" title={QUOTE_STATUS_LABELS[quote.status]}>
        {quote.rejectedReason}
      </Alert>
    );
  if (quote.needsApproval && !quote.approvedBy)
    return (
      <Alert tone="warning" title="Below the company's prices">
        <Money value={paisa(quote.belowListPaisa)} /> below their prices in all: a person with quote
        approval approves it before it is sent.
      </Alert>
    );
  if (quote.approvedBy)
    return (
      <Alert tone="success" title="Approved">
        Approved by {quote.approvedBy.name}.
      </Alert>
    );
  return null;
}

/** B2B-04 → B2B-07: the quote becomes a sales order at its agreed prices. */
function ConvertForm({ quote, onDone }: { quote: QuoteDto; onDone: () => void }) {
  const mutation = useB2bMutation<SalesOrderDto>();
  const [salesOrderId] = useState(uuidv7);
  const [requestedDate, setRequestedDate] = useState("");
  const [customerRef, setCustomerRef] = useState("");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            method: "post",
            path: `/b2b/quotes/${quote.id}/convert`,
            body: {
              salesOrderId,
              requestedDate: requestedDate || null,
              customerRef: customerRef.trim() || null,
            },
          },
          {
            onSuccess: (order) => {
              toast.success(`Sales order ${order.number} made from quote ${quote.number}`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Make a sales order</DialogTitle>
        <DialogDescription>
          The order takes the quote&apos;s products and agreed prices and waits for its challan.
        </DialogDescription>
      </DialogHeader>
      <Field id="convert-date" label="Wanted on">
        <Input
          id="convert-date"
          type="date"
          value={requestedDate}
          onChange={(event) => setRequestedDate(event.target.value)}
        />
      </Field>
      <Field id="convert-ref" label="Their order number" hint="The buyer's own PO number, if any.">
        <Input
          id="convert-ref"
          value={customerRef}
          onChange={(event) => setCustomerRef(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Making the order…" : "Make the order"}
        </Button>
      </DialogFooter>
    </form>
  );
}
