"use client";

import {
  TICKET_CATEGORIES,
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  uuidv7,
  type StoreOrderDto,
  type StoreTicketDto,
  type TicketCategory,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, LifeBuoy, MessageSquarePlus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCustomerGate } from "@/features/schedules/customer";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { TICKET_STATUS_TONES } from "./ticket-model";

/**
 * SVC-01 (D-182): the customer opens and follows their own help requests from the web shop.
 * They see the replies sent to them, never the desk's internal notes or staff names.
 */

const NO_BRANCH = { branchId: null } as const;
const HOME = "/my-account";
const REQUESTS = `${HOME}/requests`;
const LIST_SIZE = 10;
const ORDER_CHOICES = 20;
const SUBJECT_MAX = 160;

const myKeys = {
  all: ["store", "my-tickets"] as const,
  one: (id: string) => ["store", "my-tickets", id] as const,
};

function useMyTickets(enabled: boolean) {
  return useQuery({
    queryKey: myKeys.all,
    queryFn: () =>
      api.list<StoreTicketDto>("/store/tickets", {
        ...NO_BRANCH,
        query: { pageSize: LIST_SIZE },
      }),
    enabled,
  });
}

function useMyTicketMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: { path: string; body: unknown }) =>
      api.post<StoreTicketDto>(request.path, request.body, NO_BRANCH),
    onSuccess: (ticket) => {
      queryClient.setQueryData(myKeys.one(ticket.id), ticket);
      return queryClient.invalidateQueries({ queryKey: myKeys.all });
    },
  });
}

function StatusBadge({ ticket }: { ticket: Pick<StoreTicketDto, "status"> }) {
  return (
    <Badge tone={TICKET_STATUS_TONES[ticket.status]}>{TICKET_STATUS_LABELS[ticket.status]}</Badge>
  );
}

function BackLink() {
  return (
    <Link href={HOME} className="text-sm text-muted-foreground hover:underline">
      My account
    </Link>
  );
}

/** The customer's requests, on their account page. */
export function MyTickets() {
  const tickets = useMyTickets(true);
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Help requests</CardTitle>
        <Button asChild variant="outline" size="sm">
          <Link href={`${REQUESTS}/new`}>
            <MessageSquarePlus aria-hidden />
            Ask for help
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {tickets.isPending ? <PageSkeleton rows={2} /> : null}
        {tickets.isError ? (
          <ErrorState error={tickets.error} onRetry={() => void tickets.refetch()} />
        ) : null}
        {tickets.data && tickets.data.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            A problem with an order or a product? Ask us and follow the answer here.
          </p>
        ) : null}
        {tickets.data && tickets.data.data.length > 0 ? (
          <ul className="divide-y" aria-label="Help requests">
            {tickets.data.data.map((ticket) => (
              <li key={ticket.id}>
                <Link
                  href={`${REQUESTS}/${ticket.id}`}
                  className="flex items-center justify-between gap-3 py-3 hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-medium break-words">{ticket.subject}</span>
                    <span className="text-sm text-muted-foreground">
                      {ticket.number} · {formatDateTime(ticket.updatedAt)}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <StatusBadge ticket={ticket} />
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Categories a shopper picks from, "Other" last (the desk may change it). */
const SHOPPER_CATEGORIES: readonly TicketCategory[] = [
  ...TICKET_CATEGORIES.filter((category) => category !== "other"),
  "other",
];

export function MyTicketNew() {
  const params = useSearchParams();
  const gate = useCustomerGate(`${REQUESTS}/new`);
  const router = useRouter();
  const send = useMyTicketMutation();
  const orders = useQuery({
    queryKey: ["store", "my-orders", "for-help"],
    queryFn: () =>
      api.list<StoreOrderDto>("/store/orders", {
        ...NO_BRANCH,
        query: { page: 1, pageSize: ORDER_CHOICES },
      }),
    enabled: gate.customer !== null,
  });
  const [id, setId] = useState(uuidv7);
  const [category, setCategory] = useState<TicketCategory>(
    params.get("orderId") ? "order_issue" : "product_quality",
  );
  const [orderId, setOrderId] = useState(params.get("orderId") ?? "");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [tried, setTried] = useState(false);
  if (gate.loading) return <PageSkeleton rows={4} />;
  if (gate.me.isError && !(gate.me.error instanceof ApiError))
    return <ErrorState error={gate.me.error} onRetry={() => void gate.me.refetch()} />;
  const problems: Record<string, string> = {
    ...(subject.trim() ? {} : { subject: "Say in a line what it is about" }),
    ...(subject.trim().length > SUBJECT_MAX
      ? { subject: `At most ${SUBJECT_MAX} characters` }
      : {}),
    ...(description.trim() ? {} : { description: "Tell us what happened" }),
  };
  const shown = (key: string) => (tried ? problems[key] : undefined);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <BackLink />
        <h1 className="text-2xl font-semibold">Ask for help</h1>
        <p className="text-sm text-muted-foreground">We reply by SMS and here in your account.</p>
      </div>
      <form
        className="flex max-w-2xl flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (Object.keys(problems).length > 0) return;
          send.mutate(
            {
              path: "/store/tickets",
              body: {
                id,
                channel: "storefront",
                category,
                subject: subject.trim(),
                description: description.trim(),
                orderId: orderId || null,
                fileIds: [],
              },
            },
            {
              onSuccess: (ticket) => {
                toast.success(`Request ${ticket.number} sent`);
                router.push(`${REQUESTS}/${ticket.id}`);
              },
              onError: () => setId(uuidv7()),
            },
          );
        }}
      >
        <Field id="help-category" label="What is it about" required>
          <SelectControl
            id="help-category"
            value={category}
            onChange={(next) => setCategory(next as TicketCategory)}
            options={SHOPPER_CATEGORIES.map((value) => ({
              value,
              label: TICKET_CATEGORY_LABELS[value],
            }))}
            placeholder="Choose"
          />
        </Field>
        <Field id="help-order" label="Order" hint="If it is about one of your orders.">
          <SelectControl
            id="help-order"
            value={orderId}
            onChange={setOrderId}
            noneLabel="Not about an order"
            options={(orders.data?.data ?? []).map((order) => ({
              value: order.id,
              label: `${order.number} · ${formatDateTime(order.placedAt)}`,
            }))}
            placeholder={orders.isPending ? "Loading your orders…" : "Not about an order"}
          />
        </Field>
        <Field id="help-subject" label="Subject" required error={shown("subject")}>
          <Input
            id="help-subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </Field>
        <Field id="help-description" label="What happened" required error={shown("description")}>
          <Textarea
            id="help-description"
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <FormError message={send.error ? errorMessage(send.error) : null} />
        <Button type="submit" className="self-start" disabled={send.isPending}>
          {send.isPending ? "Sending…" : "Send request"}
        </Button>
      </form>
    </div>
  );
}

export function MyTicketPage({ id }: { id: string }) {
  const gate = useCustomerGate(`${REQUESTS}/${id}`);
  const ticket = useQuery({
    queryKey: myKeys.one(id),
    queryFn: () => api.get<StoreTicketDto>(`/store/tickets/${encodeURIComponent(id)}`, NO_BRANCH),
    enabled: gate.customer !== null,
  });
  if (gate.loading || (gate.customer && ticket.isPending)) return <PageSkeleton rows={4} />;
  if (ticket.isError)
    return <ErrorState error={ticket.error} onRetry={() => void ticket.refetch()} />;
  if (!ticket.data)
    return (
      <EmptyState
        icon={LifeBuoy}
        title="Sign in as a customer"
        description="Your help requests show when you are signed in."
      />
    );
  const data = ticket.data;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <BackLink />
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold break-words">{data.subject}</h1>
          <StatusBadge ticket={data} />
        </div>
        <p className="text-sm text-muted-foreground">
          {data.number} · {TICKET_CATEGORY_LABELS[data.category]}
          {data.order ? ` · order ${data.order.number}` : ""} · sent{" "}
          {formatDateTime(data.createdAt)}
        </p>
      </div>
      <ol className="flex max-w-2xl flex-col gap-2" aria-label="Messages">
        <li className="flex flex-col gap-1 rounded-md border p-3">
          <span className="text-xs text-muted-foreground">You wrote</span>
          <p className="text-sm whitespace-pre-line">{data.description}</p>
        </li>
        {data.messages.map((message) => (
          <li
            key={message.id}
            className={
              message.fromCustomer
                ? "flex flex-col gap-1 rounded-md border p-3"
                : "flex flex-col gap-1 rounded-md border bg-accent/40 p-3"
            }
          >
            <span className="text-xs text-muted-foreground">
              {message.fromCustomer ? "You" : "Our reply"} · {formatDateTime(message.createdAt)}
            </span>
            <p className="text-sm whitespace-pre-line">{message.body}</p>
          </li>
        ))}
      </ol>
      {data.status === "closed" ? (
        <Alert tone="info" title="This request is closed">
          Ask for help again if something is still wrong.
        </Alert>
      ) : (
        <ReplyForm ticket={data} />
      )}
    </div>
  );
}

function ReplyForm({ ticket }: { ticket: StoreTicketDto }) {
  const send = useMyTicketMutation();
  const [id, setId] = useState(uuidv7);
  const [body, setBody] = useState("");
  const [tried, setTried] = useState(false);
  const problem = tried && !body.trim() ? "Write your message" : undefined;
  return (
    <form
      className="flex max-w-2xl flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!body.trim()) return;
        send.mutate(
          {
            path: `/store/tickets/${ticket.id}/messages`,
            body: { id, body: body.trim(), fileIds: [] },
          },
          {
            onSuccess: () => {
              toast.success("Message sent");
              setBody("");
              setTried(false);
              setId(uuidv7());
            },
            onError: () => setId(uuidv7()),
          },
        );
      }}
    >
      <Field
        id="help-reply"
        label="Write to us"
        hint={ticket.status === "resolved" ? "Writing opens the request again." : undefined}
        error={problem}
      >
        <Textarea
          id="help-reply"
          rows={3}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </Field>
      <FormError message={send.error ? errorMessage(send.error) : null} />
      <Button type="submit" className="self-start" disabled={send.isPending}>
        {send.isPending ? "Sending…" : "Send"}
      </Button>
    </form>
  );
}
