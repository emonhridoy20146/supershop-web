"use client";

import {
  paisa,
  TICKET_ACTION_REFS,
  TICKET_ACTION_TYPE_LABELS,
  TICKET_ACTION_TYPES,
  TICKET_CATEGORIES,
  TICKET_CATEGORY_LABELS,
  TICKET_CHANNEL_LABELS,
  TICKET_CHANNELS,
  TICKET_MESSAGE_KIND_LABELS,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABELS,
  TICKET_RESOLUTION_LABELS,
  TICKET_RESOLUTIONS,
  TICKET_STATUS_LABELS,
  TICKET_STATUSES,
  uuidv7,
  WARRANTY_SERVICE_STATUS_LABELS,
  type PaymentRefundDto,
  type SaleReturnDto,
  type SupplierClaimDto,
  type TicketActionRefType,
  type TicketActionType,
  type TicketCategory,
  type TicketChannel,
  type TicketDetailDto,
  type TicketDto,
  type TicketMessageDto,
  type TicketPriority,
  type TicketResolution,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { FileBarChart, LifeBuoy, Plus, Wrench } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useCustomer } from "@/features/customers/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { canFindPeople, PersonPicker, type PersonRef } from "@/features/workflow/people";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { serviceKeys, useServiceMutation, useTicket } from "./api";
import { TICKETS, WARRANTY } from "./nav";
import { PriorityBadge, RefPicker, SlaBadges, TicketStatusBadge, useNow } from "./service-ui";
import {
  ACTION_REF_LABELS,
  actionBody,
  actionProblems,
  actionRefHref,
  contactText,
  EMPTY_TICKET,
  needsLegalReply,
  ticketBody,
  ticketMoves,
  ticketProblems,
  type ActionForm,
  type Ref,
  type TicketForm,
  type TicketMove,
} from "./ticket-model";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

/**
 * SVC-01…03, 07 (D-182): the service desk. Every complaint, return request or question becomes a
 * ticket with SLA clocks, a conversation (internal notes and replies the customer receives),
 * linked actions (refund, replacement, wallet credit, supplier claim) and warranty jobs.
 */

const PICKER_SIZE = 20;

const options = <T extends string>(
  values: readonly T[],
  labels: Readonly<Record<T, string>>,
): { value: string; label: string }[] => values.map((value) => ({ value, label: labels[value] }));

// List ------------------------------------------------------------------------------------------

const QUEUES = [
  { value: "", label: "All tickets" },
  { value: "open", label: "Still open" },
  { value: "mine", label: "Assigned to me" },
  { value: "unassigned", label: "Not assigned" },
  { value: "overdue", label: "Overdue" },
] as const;

/** SVC-06: online complaints under the legal reply deadline (`statutory`). */
const LEGAL_FILTERS = [
  { value: "", label: "Every ticket" },
  { value: "any", label: "Online complaints" },
  { value: "due", label: "Waiting for a legal reply" },
  { value: "breached", label: "Legal reply late" },
] as const;

export const STATUTORY_REPORT = `${TICKETS}/report`;

function useTicketColumns(): ColumnDef<TicketDto>[] {
  const now = useNow();
  return [
    {
      id: "number",
      header: "Ticket",
      cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
      meta: { label: "Ticket", sortField: "number", csv: (ticket) => ticket.number },
    },
    {
      id: "subject",
      header: "Subject",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span className="font-medium">{row.original.subject}</span>
          <span className="text-xs text-muted-foreground">{contactText(row.original)}</span>
        </span>
      ),
      meta: {
        label: "Subject",
        csv: (ticket) => `${ticket.subject} (${contactText(ticket)})`,
      },
    },
    {
      id: "category",
      header: "Category",
      cell: ({ row }) => TICKET_CATEGORY_LABELS[row.original.category],
      meta: {
        label: "Category",
        lowPriority: true,
        csv: (ticket) => TICKET_CATEGORY_LABELS[ticket.category],
      },
    },
    {
      id: "priority",
      header: "Priority",
      cell: ({ row }) => <PriorityBadge priority={row.original.priority} />,
      meta: {
        label: "Priority",
        sortField: "priority",
        csv: (ticket) => TICKET_PRIORITY_LABELS[ticket.priority],
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <TicketStatusBadge status={row.original.status} />,
      meta: { label: "Status", csv: (ticket) => TICKET_STATUS_LABELS[ticket.status] },
    },
    {
      id: "sla",
      header: "Service level",
      cell: ({ row }) => <SlaBadges ticket={row.original} now={now} />,
      meta: {
        label: "Service level",
        sortField: "resolutionDueAt",
        csv: (ticket) => ticket.sla.resolutionDueAt,
      },
    },
    {
      id: "assignedTo",
      header: "Assigned to",
      cell: ({ row }) => row.original.assignedTo?.name ?? "—",
      meta: {
        label: "Assigned to",
        lowPriority: true,
        csv: (ticket) => ticket.assignedTo?.name ?? "",
      },
    },
    {
      id: "createdAt",
      header: "Opened",
      cell: ({ row }) => formatDateTime(row.original.createdAt),
      meta: {
        label: "Opened",
        sortField: "createdAt",
        lowPriority: true,
        csv: (ticket) => ticket.createdAt,
      },
    },
  ];
}

function NewTicketButton({ customerId }: { customerId?: string }) {
  const { can } = useSession();
  if (!can("ticket.manage")) return null;
  const href = customerId ? `${TICKETS}/new?customerId=${customerId}` : `${TICKETS}/new`;
  return (
    <Button asChild>
      <Link href={href}>
        <Plus aria-hidden />
        New ticket
      </Link>
    </Button>
  );
}

/** SVC-01/02: the desk's queue of tickets with their SLA clocks. */
export function TicketsList() {
  const router = useRouter();
  const { me } = useSession();
  const columns = useTicketColumns();
  const now = useNow();
  const screen = useListScreen<TicketDto>({
    screen: "service.tickets",
    path: "/tickets",
    queryKey: (query) => [...serviceKeys.tickets, "list", query],
    sort: "-createdAt",
    filters: {
      queue: "open",
      statutory: "",
      status: "",
      priority: "",
      category: "",
      channel: "",
      branchId: "",
    },
  });
  const { state, update } = screen;
  const add = <NewTicketButton />;
  return (
    <>
      <PageHeader
        title="Tickets"
        description="Complaints, return requests and questions from customers, with the time left to the first reply and to resolution. Online complaints must have a reply within the legal deadline."
        primaryAction={add}
        actions={[
          {
            label: "Online complaints report",
            icon: FileBarChart,
            onSelect: () => router.push(STATUTORY_REPORT),
          },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(ticket) => ticket.id}
        onOpen={(ticket) => router.push(`${TICKETS}/${ticket.id}`)}
        caption="Tickets"
        exportName="tickets"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number, subject or customer",
            }}
            filters={[
              {
                key: "queue",
                label: "Queue",
                value: state.filters.queue ?? "",
                options: QUEUES,
                onChange: (queue) => update({ queue }),
              },
              {
                key: "statutory",
                label: "Legal deadline",
                value: state.filters.statutory ?? "",
                options: LEGAL_FILTERS,
                onChange: (statutory) => update({ statutory }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...options(TICKET_STATUSES, TICKET_STATUS_LABELS),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "priority",
                label: "Priority",
                value: state.filters.priority ?? "",
                options: [
                  { value: "", label: "Any priority" },
                  ...options(TICKET_PRIORITIES, TICKET_PRIORITY_LABELS),
                ],
                onChange: (priority) => update({ priority }),
              },
              {
                key: "category",
                label: "Category",
                value: state.filters.category ?? "",
                options: [
                  { value: "", label: "Any category" },
                  ...options(TICKET_CATEGORIES, TICKET_CATEGORY_LABELS),
                ],
                onChange: (category) => update({ category }),
              },
              {
                key: "channel",
                label: "Came in by",
                value: state.filters.channel ?? "",
                options: [
                  { value: "", label: "Any channel" },
                  ...options(TICKET_CHANNELS, TICKET_CHANNEL_LABELS),
                ],
                onChange: (channel) => update({ channel }),
              },
              ...(me.branches.length > 1
                ? [
                    {
                      key: "branchId",
                      label: "Branch",
                      value: state.filters.branchId ?? "",
                      options: [
                        { value: "", label: "Every branch" },
                        ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                      ],
                      onChange: (branchId: string) => update({ branchId }),
                    },
                  ]
                : []),
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(ticket) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono">{ticket.number}</span>
              <TicketStatusBadge status={ticket.status} />
            </div>
            <span className="font-medium">{ticket.subject}</span>
            <span className="text-sm text-muted-foreground">{contactText(ticket)}</span>
            <span className="flex flex-wrap gap-1">
              <PriorityBadge priority={ticket.priority} />
              <SlaBadges ticket={ticket} now={now} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={LifeBuoy}
            title={screen.filtered ? "No tickets match" : "No tickets yet"}
            description={
              screen.filtered
                ? "Try another queue or clear the filters."
                : "Open a ticket when a customer complains, asks for a refund or brings a unit for warranty."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

/** SVC-01 on the customer page: the customer's tickets, newest first. */
export function CustomerTickets({ customerId }: { customerId: string }) {
  const router = useRouter();
  const columns = useTicketColumns();
  const screen = useListScreen<TicketDto>({
    screen: "customer.tickets",
    path: "/tickets",
    queryKey: (query) => [...serviceKeys.tickets, "customer", customerId, query],
    sort: "-createdAt",
    filters: { customerId, status: "" },
  });
  const { state, update } = screen;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <NewTicketButton customerId={customerId} />
      </div>
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(ticket) => ticket.id}
        onOpen={(ticket) => router.push(`${TICKETS}/${ticket.id}`)}
        caption="The customer's tickets"
        exportName="customer-tickets"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...options(TICKET_STATUSES, TICKET_STATUS_LABELS),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
          />
        }
        renderCard={(ticket) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono">{ticket.number}</span>
              <TicketStatusBadge status={ticket.status} />
            </div>
            <span>{ticket.subject}</span>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(ticket.createdAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={LifeBuoy}
            title="No tickets for this customer"
            description="Complaints and requests from this customer show here."
          />
        }
      />
    </div>
  );
}

// New ticket ------------------------------------------------------------------------------------

export function TicketNew() {
  const params = useSearchParams();
  const customerId = params.get("customerId") ?? "";
  const crumbs = [{ label: "Tickets", href: TICKETS }, { label: "New" }];
  return (
    <>
      <PageHeader title="New ticket" breadcrumbs={crumbs} />
      {customerId ? <TicketNewFor customerId={customerId} /> : <TicketFormView customer={null} />}
    </>
  );
}

function TicketNewFor({ customerId }: { customerId: string }) {
  const customer = useCustomer(customerId);
  if (customer.isPending) return <PageSkeleton />;
  return (
    <TicketFormView
      customer={customer.data ? { id: customer.data.id, label: customer.data.name } : null}
    />
  );
}

function TicketFormView({ customer }: { customer: Ref | null }) {
  const router = useRouter();
  const { activeBranch, me, can } = useSession();
  const mutation = useServiceMutation<TicketDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<TicketForm>({ ...EMPTY_TICKET, customer });
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me.branches[0]?.id ?? "");
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems: Record<string, string> = {
    ...ticketProblems(form),
    ...(branchId ? {} : { branch: "Choose the branch" }),
  };
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<TicketForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  const assignee: PersonRef | null = form.assignedTo
    ? { id: form.assignedTo.id, name: form.assignedTo.label }
    : null;

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    mutation.mutate(
      { method: "post", path: "/tickets", body: ticketBody(id, branchId, form) },
      {
        onSuccess: (ticket) => {
          setSaved(true);
          toast.success(`Ticket ${ticket.number} opened`);
          router.push(`${TICKETS}/${ticket.id}`);
        },
        onError: (error) => {
          setId(uuidv7());
          setFormError(errorMessage(error));
        },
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
      submitLabel="Open ticket"
      onCancel={() => router.push(TICKETS)}
      error={<FormError message={formError} />}
    >
      <FormSection
        title="Who it is from"
        description="Choose a registered customer, or give the name and phone number to reply to."
      >
        <Field id="ticket-customer" label="Customer" error={shown("customer")}>
          <RefPicker
            id="ticket-customer"
            kind="customer"
            value={form.customer}
            onChange={(next) => set({ customer: next })}
            invalid={Boolean(shown("customer"))}
          />
        </Field>
        {me.branches.length > 1 ? (
          <Field id="ticket-branch" label="Branch" required error={shown("branch")}>
            <SelectControl
              id="ticket-branch"
              value={branchId}
              onChange={(next) => {
                setTouched(true);
                setBranchId(next);
              }}
              options={me.branches.map((branch) => ({ value: branch.id, label: branch.name }))}
              placeholder="Choose the branch"
            />
          </Field>
        ) : null}
        {form.customer ? null : (
          <>
            <Field id="ticket-contact-name" label="Name">
              <Input
                id="ticket-contact-name"
                value={form.contactName}
                onChange={(event) => set({ contactName: event.target.value })}
              />
            </Field>
            <Field
              id="ticket-contact-phone"
              label="Phone"
              hint="Replies go to this number by SMS."
              error={shown("contactPhone")}
            >
              <Input
                id="ticket-contact-phone"
                type="tel"
                inputMode="tel"
                value={form.contactPhone}
                onChange={(event) => set({ contactPhone: event.target.value })}
              />
            </Field>
          </>
        )}
      </FormSection>
      <FormSection title="The request">
        <Field id="ticket-channel" label="Came in by" required>
          <SelectControl
            id="ticket-channel"
            value={form.channel}
            onChange={(channel) => set({ channel: channel as TicketChannel })}
            options={options(TICKET_CHANNELS, TICKET_CHANNEL_LABELS)}
            placeholder="Choose"
          />
        </Field>
        <Field id="ticket-category" label="Category" required>
          <SelectControl
            id="ticket-category"
            value={form.category}
            onChange={(category) => set({ category: category as TicketCategory })}
            options={options(TICKET_CATEGORIES, TICKET_CATEGORY_LABELS)}
            placeholder="Choose"
          />
        </Field>
        <Field
          id="ticket-priority"
          label="Priority"
          required
          hint="Sets how soon the first reply and the resolution are due."
        >
          <SelectControl
            id="ticket-priority"
            value={form.priority}
            onChange={(priority) => set({ priority: priority as TicketPriority })}
            options={options(TICKET_PRIORITIES, TICKET_PRIORITY_LABELS)}
            placeholder="Choose"
          />
        </Field>
        {can("ticket.manage") && canFindPeople(can) ? (
          <Field id="ticket-assignee" label="Assign to" hint="Leave empty to put it in the queue.">
            <PersonPicker
              id="ticket-assignee"
              value={assignee}
              onChange={(person) =>
                set({ assignedTo: person ? { id: person.id, label: person.name } : null })
              }
            />
          </Field>
        ) : null}
        <Field
          id="ticket-subject"
          label="Subject"
          required
          error={shown("subject")}
          className="md:col-span-2"
        >
          <Input
            id="ticket-subject"
            value={form.subject}
            onChange={(event) => set({ subject: event.target.value })}
          />
        </Field>
        <Field
          id="ticket-description"
          label="What happened"
          required
          error={shown("description")}
          className="md:col-span-2"
        >
          <Textarea
            id="ticket-description"
            rows={4}
            value={form.description}
            onChange={(event) => set({ description: event.target.value })}
          />
        </Field>
      </FormSection>
      <FormSection
        title="What it is about"
        description="Optional. Link the receipt, order, product, batch or serial number so the desk can act on it."
      >
        <Field id="ticket-sale" label="Receipt">
          <RefPicker
            id="ticket-sale"
            kind="sale"
            value={form.sale}
            onChange={(sale) => set({ sale })}
          />
        </Field>
        <Field id="ticket-order" label="Online order">
          <RefPicker
            id="ticket-order"
            kind="order"
            value={form.order}
            onChange={(order) => set({ order })}
          />
        </Field>
        <Field id="ticket-product" label="Product" error={shown("variant")}>
          <RefPicker
            id="ticket-product"
            kind="product"
            value={form.variant}
            onChange={(variant) => set({ variant })}
            invalid={Boolean(shown("variant"))}
          />
        </Field>
        <Field id="ticket-batch" label="Batch number">
          <Input
            id="ticket-batch"
            value={form.batchNo}
            onChange={(event) => set({ batchNo: event.target.value })}
          />
        </Field>
        <Field id="ticket-serial" label="Serial number" hint="For a unit sold with a serial.">
          <Input
            id="ticket-serial"
            value={form.serialNo}
            onChange={(event) => set({ serialNo: event.target.value })}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

// Ticket page -----------------------------------------------------------------------------------

export function TicketPage({ id }: { id: string }) {
  const query = useTicket(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Ticket" breadcrumbs={[{ label: "Tickets", href: TICKETS }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <TicketDocument ticket={query.data} />;
}

function TicketDocument({ ticket }: { ticket: TicketDetailDto }) {
  const holdActions = useLegalHoldActions();
  const { can } = useSession();
  const now = useNow();
  const mutation = useServiceMutation<TicketDto>();
  const [resolving, setResolving] = useState(false);
  const manage = can("ticket.manage");
  const moves = manage ? ticketMoves(ticket.status) : [];
  const move = (next: TicketMove) => {
    if (next.needsResolution) {
      setResolving(true);
      return;
    }
    mutation.mutate(
      { method: "post", path: `/tickets/${ticket.id}/status`, body: { status: next.to } },
      {
        onSuccess: () =>
          toast.success(`Ticket ${ticket.number}: ${TICKET_STATUS_LABELS[next.to].toLowerCase()}`),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };
  const primary = moves.find((entry) => entry.to !== "waiting_customer");
  const others = moves.filter((entry) => entry !== primary);
  return (
    <>
      <DocumentPage
        title={`Ticket ${ticket.number}`}
        breadcrumbs={[{ label: "Tickets", href: TICKETS }, { label: ticket.number }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <TicketStatusBadge status={ticket.status} />
            <PriorityBadge priority={ticket.priority} />
            <LegalHoldBadge subjectType="document" subjectId={ticket.id} />
          </span>
        }
        facts={[
          {
            label: "From",
            value: ticket.customer ? (
              <Link href={`/customers/${ticket.customer.id}`} className="hover:underline">
                {ticket.customer.name}
              </Link>
            ) : (
              contactText(ticket)
            ),
          },
          { label: "Category", value: TICKET_CATEGORY_LABELS[ticket.category] },
          { label: "Assigned to", value: ticket.assignedTo?.name ?? "Nobody yet" },
          ...(ticket.statutory
            ? [{ label: "Legal reply by", value: formatDateTime(ticket.statutory.dueAt) }]
            : []),
        ]}
        primaryAction={
          primary ? (
            <Button onClick={() => move(primary)} disabled={mutation.isPending}>
              {primary.label}
            </Button>
          ) : undefined
        }
        actions={[
          ...others.map((entry) => ({ label: entry.label, onSelect: () => move(entry) })),
          ...holdActions({
            subjectType: "document",
            documentType: "ticket",
            subject: { id: ticket.id, label: ticket.number },
          }),
        ]}
        tabs={[
          {
            value: "conversation",
            label: `Conversation (${ticket.messages.length})`,
            content: <Conversation ticket={ticket} now={now} />,
          },
          { value: "details", label: "Details", content: <TicketDetails ticket={ticket} /> },
          {
            value: "actions",
            label: `Actions (${ticket.actions.length})`,
            content: <TicketActions ticket={ticket} />,
          },
          {
            value: "warranty",
            label: `Warranty (${ticket.warrantyServices.length})`,
            content: <TicketWarranty ticket={ticket} />,
          },
        ]}
        timeline={{ entityType: "ticket", entityId: ticket.id }}
      />
      <Dialog open={resolving} onOpenChange={setResolving}>
        <DialogContent>
          {resolving ? <ResolveForm ticket={ticket} onDone={() => setResolving(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ResolveForm({ ticket, onDone }: { ticket: TicketDto; onDone: () => void }) {
  const mutation = useServiceMutation<TicketDto>();
  const [code, setCode] = useState<TicketResolution | "">("");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const problem = tried && !code ? "Choose how it was resolved" : undefined;
  const replyFirst = needsLegalReply(ticket);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!code || replyFirst) return;
        mutation.mutate(
          {
            method: "post",
            path: `/tickets/${ticket.id}/status`,
            body: { status: "resolved", resolutionCode: code, note: note.trim() || null },
          },
          {
            onSuccess: () => {
              toast.success(`Ticket ${ticket.number} resolved`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Resolve {ticket.number}</DialogTitle>
        <DialogDescription>
          The customer is told. A new message from them, or Reopen, brings it back.
        </DialogDescription>
      </DialogHeader>
      {replyFirst ? (
        <Alert tone="warning" title="Reply to the customer first">
          This is an online complaint: it cannot be resolved before the customer has had a reply.
          Send one from the conversation.
        </Alert>
      ) : null}
      <Field id="resolve-code" label="How it was resolved" required error={problem}>
        <SelectControl
          id="resolve-code"
          value={code}
          onChange={(next) => setCode(next as TicketResolution)}
          options={options(TICKET_RESOLUTIONS, TICKET_RESOLUTION_LABELS)}
          placeholder="Choose"
          invalid={Boolean(problem)}
        />
      </Field>
      <Field id="resolve-note" label="Note" hint="Kept on the ticket.">
        <Textarea
          id="resolve-note"
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending || replyFirst}>
          {mutation.isPending ? "Resolving…" : "Resolve"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function MessageBubble({ message }: { message: TicketMessageDto }) {
  const tone = { note: "warning", reply: "info", customer: "neutral" } as const;
  return (
    <li className="flex flex-col gap-1 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium">
          {message.author?.name ?? "Customer"}
          <Badge tone={tone[message.kind]}>{TICKET_MESSAGE_KIND_LABELS[message.kind]}</Badge>
        </span>
        <span className="text-xs text-muted-foreground">{formatDateTime(message.createdAt)}</span>
      </div>
      <p className="text-sm whitespace-pre-line">{message.body}</p>
    </li>
  );
}

function Conversation({ ticket, now }: { ticket: TicketDetailDto; now: number }) {
  const { can } = useSession();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-md border p-3">
        <span className="text-xs text-muted-foreground">Service level</span>
        <SlaBadges ticket={ticket} now={now} />
        {ticket.statutory ? (
          <p className="text-sm text-muted-foreground">
            An online complaint: the law wants a reply to the customer by{" "}
            {formatDateTime(ticket.statutory.dueAt)}. An internal note does not count, and the clock
            does not stop while waiting for the customer.
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-1 rounded-md border p-3">
        <span className="font-medium">{ticket.subject}</span>
        <p className="text-sm whitespace-pre-line">{ticket.description}</p>
        <span className="text-xs text-muted-foreground">
          {TICKET_CHANNEL_LABELS[ticket.channel]} · {formatDateTime(ticket.createdAt)}
          {ticket.createdBy ? ` · by ${ticket.createdBy.name}` : ""}
        </span>
      </div>
      {ticket.messages.length > 0 ? (
        <ul className="flex flex-col gap-2" aria-label="Messages">
          {ticket.messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No replies or notes yet.</p>
      )}
      {can("ticket.manage") && ticket.status !== "closed" ? <Composer ticket={ticket} /> : null}
    </div>
  );
}

function Composer({ ticket }: { ticket: TicketDetailDto }) {
  const mutation = useServiceMutation<TicketDetailDto>();
  const [id, setId] = useState(uuidv7);
  const [kind, setKind] = useState<"reply" | "note">("reply");
  const [body, setBody] = useState("");
  const [notify, setNotify] = useState(true);
  const [tried, setTried] = useState(false);
  const reachable = ticket.customer !== null || ticket.contactPhone !== null;
  const problem = tried && !body.trim() ? "Write the message" : undefined;
  return (
    <form
      className="flex flex-col gap-3 rounded-md border p-3"
      aria-label="Write a message"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!body.trim()) return;
        mutation.mutate(
          {
            method: "post",
            path: `/tickets/${ticket.id}/messages`,
            body: {
              id,
              kind,
              body: body.trim(),
              fileIds: [],
              notifyCustomer: kind === "reply" && notify,
            },
          },
          {
            onSuccess: () => {
              toast.success(kind === "reply" ? "Reply sent" : "Note added");
              setBody("");
              setTried(false);
              setId(uuidv7());
            },
            onError: (error) => toast.error(errorMessage(error)),
          },
        );
      }}
    >
      <Field id="message-kind" label="Message">
        <SelectControl
          id="message-kind"
          value={kind}
          onChange={(next) => setKind(next === "note" ? "note" : "reply")}
          options={[
            { value: "reply", label: TICKET_MESSAGE_KIND_LABELS.reply },
            { value: "note", label: "Internal note (the customer does not see it)" },
          ]}
          placeholder="Choose"
        />
      </Field>
      <Field id="message-body" label="Text" required error={problem}>
        <Textarea
          id="message-body"
          rows={3}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </Field>
      {kind === "reply" ? (
        <SwitchRow
          id="message-notify"
          label="Send it to the customer"
          description={
            reachable
              ? "By SMS, and in the web shop or app when they have an account."
              : "No phone number on the ticket: the reply is kept but cannot be sent."
          }
          checked={notify && reachable}
          disabled={!reachable}
          onCheckedChange={setNotify}
        />
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={mutation.isPending}>
          {kind === "reply" ? "Send reply" : "Add note"}
        </Button>
      </div>
    </form>
  );
}

function TicketDetails({ ticket }: { ticket: TicketDetailDto }) {
  const { can } = useSession();
  return (
    <div className="flex flex-col gap-4">
      {ticket.resolutionCode ? (
        <Alert
          tone="success"
          title={`Resolved: ${TICKET_RESOLUTION_LABELS[ticket.resolutionCode]}`}
        >
          {ticket.resolutionNote ?? "No note."}
          {ticket.reopenedCount > 0 ? ` Reopened ${ticket.reopenedCount} time(s) before.` : ""}
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>What it is about</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Fact label="Branch">{ticket.branch.name}</Fact>
            <Fact label="Came in by">{TICKET_CHANNEL_LABELS[ticket.channel]}</Fact>
            <Fact label="Reply to">
              {ticket.customer?.phone ?? ticket.contactPhone ?? "No phone number"}
            </Fact>
            <Fact label="Receipt">
              {ticket.sale ? (
                <Link href={`/sales/${ticket.sale.id}`} className="font-mono hover:underline">
                  {ticket.sale.number}
                </Link>
              ) : (
                "—"
              )}
            </Fact>
            <Fact label="Online order">
              {ticket.order ? (
                <Link
                  href={`/online-orders/${ticket.order.id}`}
                  className="font-mono hover:underline"
                >
                  {ticket.order.number}
                </Link>
              ) : (
                "—"
              )}
            </Fact>
            <Fact label="Product">
              {ticket.variant ? (
                <span>
                  {ticket.variant.name}{" "}
                  <span className="font-mono text-xs text-muted-foreground">
                    {ticket.variant.sku}
                  </span>
                </span>
              ) : (
                "—"
              )}
            </Fact>
            <Fact label="Batch">{ticket.batchNo ?? "—"}</Fact>
            <Fact label="Serial number">
              {ticket.serial ? <span className="font-mono">{ticket.serial.serialNo}</span> : "—"}
            </Fact>
          </dl>
        </CardContent>
      </Card>
      {can("ticket.manage") && ticket.status !== "closed" ? <EditTicket ticket={ticket} /> : null}
    </div>
  );
}

/** Priority (re-times both clocks), category, subject and who handles it. */
function EditTicket({ ticket }: { ticket: TicketDetailDto }) {
  const { can } = useSession();
  const mutation = useServiceMutation<TicketDto>();
  const [priority, setPriority] = useState<TicketPriority>(ticket.priority);
  const [category, setCategory] = useState<TicketCategory>(ticket.category);
  const [subject, setSubject] = useState(ticket.subject);
  const [assignee, setAssignee] = useState<PersonRef | null>(ticket.assignedTo);
  const changes = {
    ...(priority !== ticket.priority ? { priority } : {}),
    ...(category !== ticket.category ? { category } : {}),
    ...(subject.trim() !== ticket.subject ? { subject: subject.trim() } : {}),
    ...((assignee?.id ?? null) !== (ticket.assignedTo?.id ?? null)
      ? { assignedTo: assignee?.id ?? null }
      : {}),
  };
  const changed = Object.keys(changes).length > 0;
  const findPeople = canFindPeople(can);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Handling</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 md:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!changed || !subject.trim()) return;
            mutation.mutate(
              { method: "patch", path: `/tickets/${ticket.id}`, body: changes },
              {
                onSuccess: () => toast.success("Ticket saved"),
                onError: (error) => toast.error(errorMessage(error)),
              },
            );
          }}
        >
          <Field
            id="edit-priority"
            label="Priority"
            hint="A new priority sets both service-level clocks again."
          >
            <SelectControl
              id="edit-priority"
              value={priority}
              onChange={(next) => setPriority(next as TicketPriority)}
              options={options(TICKET_PRIORITIES, TICKET_PRIORITY_LABELS)}
              placeholder="Choose"
            />
          </Field>
          <Field id="edit-category" label="Category">
            <SelectControl
              id="edit-category"
              value={category}
              onChange={(next) => setCategory(next as TicketCategory)}
              options={options(TICKET_CATEGORIES, TICKET_CATEGORY_LABELS)}
              placeholder="Choose"
            />
          </Field>
          <Field
            id="edit-subject"
            label="Subject"
            error={subject.trim() ? undefined : "Say in a line what it is about"}
          >
            <Input
              id="edit-subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            />
          </Field>
          <Field id="edit-assignee" label="Assigned to">
            {findPeople ? (
              <PersonPicker id="edit-assignee" value={assignee} onChange={setAssignee} />
            ) : (
              <p className="text-sm">{assignee?.name ?? "Nobody yet"}</p>
            )}
          </Field>
          <div className="flex flex-wrap justify-end gap-2 md:col-span-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAssignee(null)}
              disabled={assignee === null}
            >
              Unassign
            </Button>
            <Button type="submit" disabled={!changed || mutation.isPending}>
              Save changes
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// Linked actions (SVC-03) -----------------------------------------------------------------------

function TicketActions({ ticket }: { ticket: TicketDetailDto }) {
  const { can } = useSession();
  const [adding, setAdding] = useState(false);
  const manage = can("ticket.manage") && ticket.status !== "closed";
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        What was done for the customer. A refund, replacement or supplier claim is made on its own
        screen and linked here; a wallet credit is posted from here.
      </p>
      {manage ? (
        <div className="flex justify-end">
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Add an action
          </Button>
        </div>
      ) : null}
      {ticket.actions.length === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title="No actions yet"
          description="Refunds, replacements, wallet credits and supplier claims for this ticket show here."
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Actions">
          {ticket.actions.map((action) => (
            <li
              key={action.id}
              className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3"
            >
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">{TICKET_ACTION_TYPE_LABELS[action.type]}</span>
                <span className="text-sm">{action.note}</span>
                <span className="text-xs text-muted-foreground">
                  {action.createdBy.name} · {formatDateTime(action.createdAt)}
                </span>
              </span>
              {action.amountPaisa !== null ? <Money value={paisa(action.amountPaisa)} /> : null}
              {action.refType && action.refId ? (
                <Link
                  href={actionRefHref(action.refType, action.refId)}
                  className="text-sm hover:underline"
                >
                  {ACTION_REF_LABELS[action.refType]} {action.refNumber ?? ""}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          {adding ? <ActionFormView ticket={ticket} onDone={() => setAdding(false)} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const searchDocuments = async (refType: TicketActionRefType, q: string): Promise<Ref[]> => {
  const query = { q, pageSize: PICKER_SIZE };
  if (refType === "sale_return")
    return (await api.list<SaleReturnDto>("/sale-returns", { query, branchId: null })).data.map(
      (doc) => ({ id: doc.id, label: `${doc.number} · ${doc.sale.invoiceNo}` }),
    );
  if (refType === "supplier_claim")
    return (await api.list<SupplierClaimDto>("/supplier-claims", { query })).data.map((doc) => ({
      id: doc.id,
      label: doc.number,
    }));
  if (refType === "payment_refund")
    return (await api.list<PaymentRefundDto>("/online-payments/refunds", { query })).data.map(
      (doc) => ({
        id: doc.id,
        label: [doc.order?.number ?? "Refund", formatDateTime(doc.createdAt)].join(" · "),
      }),
    );
  if (refType === "online_order")
    return (await api.list<{ id: string; number: string }>("/orders", { query })).data.map(
      (doc) => ({ id: doc.id, label: doc.number }),
    );
  return (
    await api.list<{ id: string; invoiceNo: string }>("/sales", { query, branchId: null })
  ).data.map((doc) => ({ id: doc.id, label: doc.invoiceNo }));
};

function ActionFormView({ ticket, onDone }: { ticket: TicketDetailDto; onDone: () => void }) {
  const { can } = useSession();
  const mutation = useServiceMutation<TicketDetailDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<ActionForm>({
    type: "wallet_credit",
    refType: null,
    ref: null,
    amountPaisa: null,
    note: "",
  });
  const [tried, setTried] = useState(false);
  const problems = actionProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const refTypes: readonly TicketActionRefType[] = TICKET_ACTION_REFS[form.type];
  const noCustomer = form.type === "wallet_credit" && ticket.customer === null;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0 || noCustomer) return;
        mutation.mutate(
          { method: "post", path: `/tickets/${ticket.id}/actions`, body: actionBody(id, form) },
          {
            onSuccess: () => {
              toast.success(`${TICKET_ACTION_TYPE_LABELS[form.type]} added to ${ticket.number}`);
              onDone();
            },
            onError: () => setId(uuidv7()),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Add an action</DialogTitle>
        <DialogDescription>
          {can("wallet.adjust")
            ? "Wallet credits post at once."
            : "Wallet credits post at once, up to the goodwill limit per ticket."}
        </DialogDescription>
      </DialogHeader>
      <Field id="action-type" label="Action" required>
        <SelectControl
          id="action-type"
          value={form.type}
          onChange={(next) => {
            const type = next as TicketActionType;
            setForm((current) => ({
              ...current,
              type,
              refType: TICKET_ACTION_REFS[type][0] ?? null,
              ref: null,
            }));
          }}
          options={options(TICKET_ACTION_TYPES, TICKET_ACTION_TYPE_LABELS)}
          placeholder="Choose"
        />
      </Field>
      {form.type === "wallet_credit" ? (
        <Field id="action-amount" label="Amount" required error={shown("amount")}>
          <MoneyInput
            id="action-amount"
            value={form.amountPaisa === null ? null : paisa(form.amountPaisa)}
            onChange={(amountPaisa) => setForm((current) => ({ ...current, amountPaisa }))}
            aria-invalid={Boolean(shown("amount"))}
          />
        </Field>
      ) : (
        <>
          {refTypes.length > 1 ? (
            <Field id="action-ref-type" label="Document" required>
              <SelectControl
                id="action-ref-type"
                value={form.refType ?? ""}
                onChange={(next) =>
                  setForm((current) => ({
                    ...current,
                    refType: next as TicketActionRefType,
                    ref: null,
                  }))
                }
                options={refTypes.map((refType) => ({
                  value: refType,
                  label: ACTION_REF_LABELS[refType],
                }))}
                placeholder="Choose"
              />
            </Field>
          ) : null}
          {form.refType ? (
            <Field
              id="action-ref"
              label={ACTION_REF_LABELS[form.refType]}
              required
              hint="Make it on its own screen first, then find it here."
              error={shown("ref")}
            >
              <DocumentPicker
                key={form.refType}
                refType={form.refType}
                value={form.ref}
                onChange={(ref) => setForm((current) => ({ ...current, ref }))}
                invalid={Boolean(shown("ref"))}
              />
            </Field>
          ) : null}
        </>
      )}
      <Field id="action-note" label="Why" required error={shown("note")}>
        <Textarea
          id="action-note"
          rows={2}
          value={form.note}
          onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
        />
      </Field>
      {noCustomer ? (
        <Alert tone="warning" title="No customer on this ticket">
          A wallet credit needs a registered customer.
        </Alert>
      ) : null}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending || noCustomer}>
          {mutation.isPending ? "Adding…" : "Add action"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DocumentPicker({
  refType,
  value,
  onChange,
  invalid,
}: {
  refType: TicketActionRefType;
  value: Ref | null;
  onChange: (value: Ref | null) => void;
  invalid: boolean;
}) {
  return (
    <EntityPicker<Ref>
      id="action-ref"
      value={value}
      onChange={onChange}
      search={(q) => searchDocuments(refType, q)}
      getKey={(ref) => ref.id}
      renderOption={(ref) => ref.label}
      renderValue={(ref) => ref.label}
      placeholder="Search number"
      queryKey={["service", "documents", refType]}
      invalid={invalid}
    />
  );
}

// Warranty jobs on a ticket (SVC-04) ------------------------------------------------------------

function TicketWarranty({ ticket }: { ticket: TicketDetailDto }) {
  const { can } = useSession();
  const start =
    can("ticket.manage") && ticket.status !== "closed"
      ? `${WARRANTY}/new?ticketId=${ticket.id}${ticket.serial ? `&serialNo=${encodeURIComponent(ticket.serial.serialNo)}` : ""}`
      : null;
  return (
    <div className="flex flex-col gap-3">
      {start ? (
        <div className="flex justify-end">
          <Button asChild>
            <Link href={start}>
              <Wrench aria-hidden />
              Take in for warranty service
            </Link>
          </Button>
        </div>
      ) : null}
      {ticket.warrantyServices.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="No warranty jobs"
          description="A serialised unit taken in for repair or replacement shows here."
        />
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Warranty jobs">
          {ticket.warrantyServices.map((job) => (
            <li key={job.id} className="flex items-center justify-between rounded-md border p-3">
              <Link href={`${WARRANTY}/${job.id}`} className="font-mono hover:underline">
                {job.number}
              </Link>
              <Badge>{WARRANTY_SERVICE_STATUS_LABELS[job.status]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
