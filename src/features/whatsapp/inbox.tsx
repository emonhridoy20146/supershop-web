"use client";

import {
  ORDER_STATUS_LABELS,
  paisa,
  uuidv7,
  WHATSAPP_CONVERSATION_STATUS_LABELS,
  WHATSAPP_MESSAGE_TYPE_LABELS,
  WHATSAPP_TEXT_MAX,
  type CustomerDto,
  type OrderStatus,
  type WhatsappConversationDetailDto,
  type WhatsappConversationDto,
  type WhatsappMessageDto,
  type WhatsappOrderSuggestionDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowRightLeft,
  CheckCircle2,
  FileText,
  Hand,
  LogOut,
  MapPin,
  MessageCircle,
  RotateCcw,
  Send,
  ShoppingCart,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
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
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import {
  chosenLines,
  conversationTitle,
  deliveryText,
  lastMessageText,
  locationUrl,
  orderFormPath,
  pickProblems,
  picksFrom,
  replyProblem,
  replyWindowText,
  type OrderPick,
} from "./model";

/**
 * ONL-26 (D-208): WhatsApp order intake in the agent console. Customers' WhatsApp messages
 * arrive as conversations; an agent claims one, reads it, replies, and keys the order from it.
 */

export const WHATSAPP_INBOX = "/online-orders/whatsapp";
const REFRESH_MS = 10_000;
const NOTE_MAX = 300;
const LEAVE_OUT = "";
const CUSTOMERS_SHOWN = 20;

export const inboxKeys = {
  all: ["whatsapp-inbox"] as const,
  one: (id: string) => ["whatsapp-inbox", id] as const,
  suggestions: (id: string) => ["whatsapp-inbox", id, "suggestions"] as const,
};

function StatusBadge({ conversation }: { conversation: WhatsappConversationDto }) {
  return (
    <Badge tone={conversation.status === "open" ? "success" : "neutral"}>
      {WHATSAPP_CONVERSATION_STATUS_LABELS[conversation.status]}
    </Badge>
  );
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <Badge tone="primary" aria-label={`${count} unread`}>
      {count}
    </Badge>
  );
}

const columns: ColumnDef<WhatsappConversationDto>[] = [
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <Link
          href={`${WHATSAPP_INBOX}/${row.original.id}`}
          className="flex items-center gap-2 font-medium hover:underline"
        >
          {conversationTitle(row.original)}
          <UnreadBadge count={row.original.unreadCount} />
        </Link>
        <span className="line-clamp-1 text-xs text-muted-foreground">
          {lastMessageText(row.original)}
        </span>
      </span>
    ),
    meta: { label: "Customer", csv: (row) => conversationTitle(row) },
  },
  {
    id: "assignedTo",
    header: "Agent",
    cell: ({ row }) =>
      row.original.assignedTo?.name ?? <span className="text-muted-foreground">Nobody yet</span>,
    meta: { label: "Agent", csv: (row) => row.assignedTo?.name ?? "" },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge conversation={row.original} />,
    meta: { label: "Status", csv: (row) => WHATSAPP_CONVERSATION_STATUS_LABELS[row.status] },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.name },
  },
  {
    id: "lastMessageAt",
    header: "Last message",
    cell: ({ row }) => formatDateTime(row.original.lastMessageAt),
    meta: {
      label: "Last message",
      sortField: "lastMessageAt",
      csv: (row) => row.lastMessageAt,
    },
  },
];

/** The queue: open conversations, newest message first. */
export function WhatsappInbox() {
  const router = useRouter();
  const screen = useListScreen<WhatsappConversationDto>({
    screen: "orders.whatsapp",
    path: "/whatsapp-inbox",
    queryKey: (query) => [...inboxKeys.all, "list", query],
    sort: "-lastMessageAt",
    filters: { status: "open", assigned: "", unread: "" },
    refetchInterval: REFRESH_MS,
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="WhatsApp orders"
        description="Customers' messages to the shop's WhatsApp number. Claim a conversation, read it, reply and key the order from it."
        breadcrumbs={[{ label: "Online orders", href: "/online-orders" }, { label: "WhatsApp" }]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(`${WHATSAPP_INBOX}/${row.id}`)}
        caption="WhatsApp conversations"
        exportName="whatsapp-conversations"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "open", label: "Open" },
                  { value: "closed", label: "Closed" },
                  { value: "any", label: "Open and closed" },
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "assigned",
                label: "Agent",
                value: state.filters.assigned || "any",
                options: [
                  { value: "any", label: "Any agent" },
                  { value: "me", label: "Mine" },
                  { value: "none", label: "Not claimed" },
                ],
                onChange: (value) => update({ assigned: value === "any" ? "" : value }),
              },
              {
                key: "unread",
                label: "Unread",
                value: state.filters.unread || "any",
                options: [
                  { value: "any", label: "Read or not" },
                  { value: "true", label: "Unread only" },
                ],
                onChange: (value) => update({ unread: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <span className="truncate">{conversationTitle(row)}</span>
                <UnreadBadge count={row.unreadCount} />
              </span>
              <StatusBadge conversation={row} />
            </div>
            <span className="line-clamp-2 text-sm">{lastMessageText(row)}</span>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(row.lastMessageAt)} · {row.assignedTo?.name ?? "Not claimed"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={MessageCircle}
            title={screen.filtered ? "No conversation matches" : "No WhatsApp messages yet"}
            description={
              screen.filtered
                ? "Try other filters."
                : "When a customer writes to the shop's WhatsApp number, the conversation appears here."
            }
          />
        }
      />
    </>
  );
}

function MessageMedia({ message }: { message: WhatsappMessageDto }) {
  const media = message.media;
  if (!media) return null;
  const label = WHATSAPP_MESSAGE_TYPE_LABELS[message.type];
  if (message.type === "image" || message.type === "sticker")
    return (
      <a href={media.url} target="_blank" rel="noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element -- a private file streamed by the API, not an optimisable asset */}
        <img
          src={media.url}
          alt={message.text ? `${label}: ${message.text}` : `${label} from the customer`}
          className="max-h-64 rounded-md border object-contain"
        />
      </a>
    );
  if (message.type === "audio")
    return <audio controls src={media.url} className="w-full max-w-xs" aria-label={label} />;
  return (
    <a
      href={media.url}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-2 text-primary underline-offset-4 hover:underline"
    >
      <FileText className="size-4" aria-hidden />
      Open the {label.toLowerCase()}
      {media.filename ? ` (${media.filename})` : ""}
    </a>
  );
}

function MessageBubble({ message }: { message: WhatsappMessageDto }) {
  const outbound = message.direction === "out";
  const delivery = outbound ? deliveryText(message) : null;
  const showText = message.text && message.type !== "location";
  return (
    <li className={cn("flex", outbound ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "flex max-w-[85%] flex-col gap-2 rounded-lg border px-3 py-2 text-sm sm:max-w-[70%]",
          outbound ? "bg-primary/10" : "bg-muted",
        )}
      >
        <span className="sr-only">{outbound ? "Sent by the shop" : "From the customer"}</span>
        {message.type === "template" ? (
          <span className="text-xs font-medium text-muted-foreground">Template message</span>
        ) : null}
        <MessageMedia message={message} />
        {message.location ? (
          <a
            href={locationUrl(message.location)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 text-primary underline-offset-4 hover:underline"
          >
            <MapPin className="size-4" aria-hidden />
            {message.text ?? "Shared location"}
          </a>
        ) : null}
        {showText ? <p className="break-words whitespace-pre-wrap">{message.text}</p> : null}
        {!message.text && !message.media && !message.location ? (
          <p className="text-muted-foreground">{WHATSAPP_MESSAGE_TYPE_LABELS[message.type]}</p>
        ) : null}
        <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
          <time dateTime={message.at}>{formatDateTime(message.at)}</time>
          {message.sentBy ? <span>{message.sentBy.name}</span> : null}
          {delivery ? (
            <span className={cn(message.error ? "text-destructive-strong" : undefined)}>
              {delivery}
            </span>
          ) : null}
          {message.orderId ? (
            <Link href={`/online-orders/${message.orderId}`} className="underline">
              Order
            </Link>
          ) : null}
        </span>
      </div>
    </li>
  );
}

function Thread({ conversation }: { conversation: WhatsappConversationDetailDto }) {
  const end = useRef<HTMLLIElement>(null);
  const newest = conversation.messages.at(-1)?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [newest]);
  if (conversation.messages.length === 0)
    return (
      <EmptyState
        icon={MessageCircle}
        title="No messages yet"
        description="The customer's messages appear here."
      />
    );
  return (
    <ol
      className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto rounded-lg border p-3"
      aria-label="Messages"
      aria-live="polite"
    >
      {conversation.messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
      <li ref={end} aria-hidden className="h-0" />
    </ol>
  );
}

function useConversationAction<T>(
  conversationId: string,
  path: string,
  done: (answer: WhatsappConversationDetailDto) => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: T) =>
      api.post<WhatsappConversationDetailDto>(`/whatsapp-inbox/${conversationId}/${path}`, body),
    onSuccess: async (answer) => {
      queryClient.setQueryData(inboxKeys.one(conversationId), answer);
      await queryClient.invalidateQueries({ queryKey: inboxKeys.all });
      done(answer);
    },
  });
}

function Composer({ conversation }: { conversation: WhatsappConversationDetailDto }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [now] = useState(() => new Date());
  const reply = useConversationAction<{ id: string; kind: "text" | "follow_up"; text?: string }>(
    conversation.id,
    "reply",
    () => setText(""),
  );
  if (conversation.status === "closed")
    return (
      <Alert tone="info" title="This conversation is closed">
        Reopen it to reply. A new message from the customer reopens it too.
      </Alert>
    );
  if (!conversation.replyWindowOpen)
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="warning" title="Free text can't be sent">
          {replyWindowText(conversation, now)}. WhatsApp allows only the approved follow-up message,
          which asks the customer to reply.
        </Alert>
        <FormError message={reply.error ? errorMessage(reply.error) : null} />
        <Button
          type="button"
          variant="outline"
          className="self-start"
          disabled={reply.isPending}
          aria-busy={reply.isPending}
          onClick={() => reply.mutate({ id: uuidv7(), kind: "follow_up" })}
        >
          <Send aria-hidden />
          Send the follow-up
        </Button>
      </div>
    );
  return (
    <form
      noValidate
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const found = replyProblem(text);
        setProblem(found);
        if (!found) reply.mutate({ id: uuidv7(), kind: "text", text: text.trim() });
      }}
    >
      <Field id="wa-reply" label="Reply" hint={replyWindowText(conversation, now)} error={problem}>
        <Textarea
          {...describedBy("wa-reply", problem)}
          rows={3}
          maxLength={WHATSAPP_TEXT_MAX}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <FormError message={reply.error ? errorMessage(reply.error) : null} />
      <Button
        type="submit"
        className="self-end"
        disabled={reply.isPending}
        aria-busy={reply.isPending}
      >
        <Send aria-hidden />
        {reply.isPending ? "Sending…" : "Send"}
      </Button>
    </form>
  );
}

/** The parser's reading of the customer's messages; the agent settles each line. */
function OrderFromMessages({ conversation }: { conversation: WhatsappConversationDetailDto }) {
  const router = useRouter();
  const suggestions = useQuery({
    queryKey: [...inboxKeys.suggestions(conversation.id), conversation.lastInboundAt],
    queryFn: () =>
      api.get<WhatsappOrderSuggestionDto>(`/whatsapp-inbox/${conversation.id}/suggestions`),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Order from the messages</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {suggestions.isPending ? <PageSkeleton rows={2} /> : null}
        {suggestions.isError ? (
          <ErrorState error={suggestions.error} onRetry={() => void suggestions.refetch()} />
        ) : null}
        {suggestions.data ? (
          <Picks
            key={suggestions.dataUpdatedAt}
            suggestion={suggestions.data}
            onOrder={(path) => router.push(path)}
            conversationId={conversation.id}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function Picks({
  suggestion,
  conversationId,
  onOrder,
}: {
  suggestion: WhatsappOrderSuggestionDto;
  conversationId: string;
  onOrder: (path: string) => void;
}) {
  const [picks, setPicks] = useState<OrderPick[]>(() => picksFrom(suggestion));
  const [tried, setTried] = useState(false);
  const problems = pickProblems(picks);
  const skus = new Map(
    suggestion.lines.flatMap((line) => line.matches.map((match) => [match.variantId, match.sku])),
  );
  const lines = chosenLines(picks, (variantId) => skus.get(variantId));
  const setPick = (index: number, patch: Partial<OrderPick>) =>
    setPicks((current) => current.map((pick, at) => (at === index ? { ...pick, ...patch } : pick)));
  if (suggestion.lines.length === 0)
    return (
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">
          Nothing in the messages reads like an order line. Start an order and add the products.
        </p>
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => onOrder(orderFormPath(conversationId, []))}
        >
          <ShoppingCart aria-hidden />
          Start an order
        </Button>
      </div>
    );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        onOrder(orderFormPath(conversationId, lines));
      }}
    >
      <ol className="flex flex-col gap-4" aria-label="Order lines read from the messages">
        {suggestion.lines.map((line, index) => {
          const pick = picks[index];
          if (!pick) return null;
          const error = tried ? problems[index] : undefined;
          return (
            <li
              key={`${index}-${line.text}`}
              className="flex flex-col gap-2 border-b pb-3 last:border-0"
            >
              <p className="text-sm break-words">“{line.text}”</p>
              <Field id={`wa-pick-${index}`} label="Product">
                <SelectControl
                  id={`wa-pick-${index}`}
                  value={pick.variantId}
                  onChange={(variantId) => setPick(index, { variantId })}
                  placeholder="Leave this line out"
                  noneLabel="Leave this line out"
                  options={line.matches.map((match) => ({
                    value: match.variantId,
                    label: `${match.name} · ${match.sku}`,
                  }))}
                />
              </Field>
              {pick.variantId !== LEAVE_OUT ? (
                <Field id={`wa-qty-${index}`} label="Quantity" error={error}>
                  <Input
                    {...describedBy(`wa-qty-${index}`, error)}
                    inputMode="decimal"
                    className="max-w-32"
                    value={pick.qty}
                    onChange={(event) => setPick(index, { qty: event.target.value })}
                  />
                </Field>
              ) : null}
              {line.matches.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No product matched. Add it on the order form.
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <Button type="submit" className="self-start">
        <ShoppingCart aria-hidden />
        Make the order ({lines.length} product{lines.length === 1 ? "" : "s"})
      </Button>
    </form>
  );
}

function CustomerCard({
  conversation,
  onLink,
}: {
  conversation: WhatsappConversationDetailDto;
  onLink: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Customer</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {conversation.customer ? (
          <Link href={`/customers/${conversation.customer.id}`} className="font-medium underline">
            {conversation.customer.name}
          </Link>
        ) : (
          <p className="text-muted-foreground">
            Not linked to a customer yet. The order links them, or link one now.
          </p>
        )}
        <span>
          WhatsApp: {conversation.phone}
          {conversation.profileName ? ` · “${conversation.profileName}”` : ""}
        </span>
        <span className="text-muted-foreground">Branch: {conversation.branch.name}</span>
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={onLink}>
          <UserPlus aria-hidden />
          {conversation.customer ? "Link another customer" : "Link a customer"}
        </Button>
      </CardContent>
    </Card>
  );
}

function OrdersCard({ conversation }: { conversation: WhatsappConversationDetailDto }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Orders from this chat</CardTitle>
      </CardHeader>
      <CardContent>
        {conversation.orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">No order yet.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm" aria-label="Orders from this chat">
            {conversation.orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/online-orders/${order.id}`} className="font-medium underline">
                  {order.number}
                </Link>
                <span className="flex items-center gap-2">
                  <span className="text-muted-foreground">
                    {ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status}
                  </span>
                  <Money value={paisa(order.totalPaisa)} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const searchCustomers = async (q: string) =>
  (
    await api.list<CustomerDto>("/customers", {
      query: { q, status: "active", pageSize: CUSTOMERS_SHOWN },
    })
  ).data;

function LinkCustomerDialog({
  conversation,
  onClose,
}: {
  conversation: WhatsappConversationDetailDto;
  onClose: () => void;
}) {
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const link = useConversationAction<{ customerId: string }>(
    conversation.id,
    "customer",
    (answer) => {
      toast.success(`Linked to ${answer.customer?.name ?? "the customer"}`);
      onClose();
    },
  );
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const missing = customer ? undefined : "Choose a customer";
            setProblem(missing);
            if (customer) link.mutate({ customerId: customer.id });
          }}
        >
          <DialogHeader>
            <DialogTitle>Link a customer</DialogTitle>
            <DialogDescription>
              The customer this WhatsApp number belongs to, for their orders, dues and points.
            </DialogDescription>
          </DialogHeader>
          <Field id="wa-customer" label="Customer" required error={problem}>
            <EntityPicker<CustomerDto>
              id="wa-customer"
              value={customer}
              onChange={setCustomer}
              search={searchCustomers}
              getKey={(entry) => entry.id}
              renderOption={(entry) => `${entry.name} · ${entry.phone ?? entry.code}`}
              renderValue={(entry) => entry.name}
              placeholder="Search name or phone"
              queryKey={["customers", "pick"]}
              invalid={problem !== undefined}
            />
          </Field>
          <FormError message={link.error ? errorMessage(link.error) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={link.isPending} aria-busy={link.isPending}>
              Link
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TransferDialog({
  conversation,
  onClose,
}: {
  conversation: WhatsappConversationDetailDto;
  onClose: () => void;
}) {
  const branches = useAllBranches("active");
  const [branchId, setBranchId] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const move = useConversationAction<{ branchId: string; note?: string }>(
    conversation.id,
    "transfer",
    (answer) => {
      toast.success(`Moved to ${answer.branch.name}`);
      onClose();
    },
  );
  const moveFailure = move.error ?? branches.error;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const missing = branchId ? undefined : "Choose a branch";
            setProblem(missing);
            if (branchId) move.mutate({ branchId, ...(note.trim() ? { note: note.trim() } : {}) });
          }}
        >
          <DialogHeader>
            <DialogTitle>Move to another branch</DialogTitle>
            <DialogDescription>
              The conversation leaves this branch&apos;s queue; nobody has it claimed there.
            </DialogDescription>
          </DialogHeader>
          <Field id="wa-branch" label="Branch" required error={problem}>
            <SelectControl
              id="wa-branch"
              value={branchId}
              onChange={setBranchId}
              placeholder={branches.isPending ? "Loading branches…" : "Choose a branch"}
              invalid={problem !== undefined}
              options={(branches.data ?? [])
                .filter((branch) => branch.id !== conversation.branch.id)
                .map((branch) => ({ value: branch.id, label: branch.name }))}
            />
          </Field>
          <Field id="wa-move-note" label="Note (optional)">
            <Textarea
              id="wa-move-note"
              rows={2}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <FormError message={moveFailure ? errorMessage(moveFailure) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={move.isPending} aria-busy={move.isPending}>
              Move
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Dialogs = "link" | "transfer" | null;

export function WhatsappConversationPage({ id }: { id: string }) {
  const { me, can } = useSession();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<Dialogs>(null);
  const query = useQuery({
    queryKey: inboxKeys.one(id),
    queryFn: () =>
      api.get<WhatsappConversationDetailDto>(`/whatsapp-inbox/${encodeURIComponent(id)}`),
    refetchInterval: REFRESH_MS,
  });
  const unread = query.data?.unreadCount ?? 0;
  const read = useMutation({
    mutationFn: () => api.post<WhatsappConversationDetailDto>(`/whatsapp-inbox/${id}/read`, {}),
    onSuccess: async (answer) => {
      queryClient.setQueryData(inboxKeys.one(id), answer);
      await queryClient.invalidateQueries({ queryKey: [...inboxKeys.all, "list"] });
    },
  });
  const markRead = read.mutate;
  const reading = read.isPending;
  useEffect(() => {
    if (unread > 0 && !reading) markRead();
  }, [unread, reading, markRead]);
  const assign = useConversationAction<{ userId: string | null }>(id, "assign", (answer) =>
    toast.success(answer.assignedTo ? "It is yours now" : "Released"),
  );
  const close = useConversationAction<Record<string, never>>(id, "close", () =>
    toast.success("Conversation closed"),
  );
  const reopen = useConversationAction<Record<string, never>>(id, "reopen", () =>
    toast.success("Conversation reopened"),
  );
  const crumbs = [
    { label: "Online orders", href: "/online-orders" },
    { label: "WhatsApp", href: WHATSAPP_INBOX },
  ];
  if (!query.data)
    return (
      <>
        <PageHeader title="WhatsApp conversation" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  const conversation = query.data;
  const mine = conversation.assignedTo?.id === me.user.id;
  const open = conversation.status === "open";
  const failure = [assign, close, reopen].find((action) => action.error)?.error;
  return (
    <>
      <PageHeader
        title={conversationTitle(conversation)}
        breadcrumbs={[...crumbs, { label: conversation.phone }]}
        meta={
          <>
            <StatusBadge conversation={conversation} />
            <span className="text-sm text-muted-foreground">
              Agent:{" "}
              <span className="text-foreground">
                {conversation.assignedTo?.name ?? "Nobody yet"}
              </span>
            </span>
          </>
        }
        primaryAction={
          open && !mine ? (
            <Button
              disabled={assign.isPending}
              aria-busy={assign.isPending}
              onClick={() => assign.mutate({ userId: me.user.id })}
            >
              <Hand aria-hidden />
              {conversation.assignedTo ? "Take over" : "Claim"}
            </Button>
          ) : undefined
        }
        actions={[
          ...(open && mine
            ? [{ label: "Release", icon: LogOut, onSelect: () => assign.mutate({ userId: null }) }]
            : []),
          ...(open && can("order.manage")
            ? [
                {
                  label: "Move to another branch",
                  icon: ArrowRightLeft,
                  onSelect: () => setDialog("transfer"),
                },
              ]
            : []),
          open
            ? { label: "Close", icon: CheckCircle2, onSelect: () => close.mutate({}) }
            : { label: "Reopen", icon: RotateCcw, onSelect: () => reopen.mutate({}) },
        ]}
      />
      {failure ? (
        <div className="mb-4">
          <FormError message={errorMessage(failure)} />
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <Thread conversation={conversation} />
          <Composer conversation={conversation} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <OrderFromMessages conversation={conversation} />
          <CustomerCard conversation={conversation} onLink={() => setDialog("link")} />
          <OrdersCard conversation={conversation} />
        </div>
      </div>
      {dialog === "link" ? (
        <LinkCustomerDialog conversation={conversation} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "transfer" ? (
        <TransferDialog conversation={conversation} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}
