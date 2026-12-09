"use client";

import dynamic from "next/dynamic";
import {
  GIFT_CARD_MOVEMENT_KIND_LABELS,
  GIFT_CARD_SOURCE_LABELS,
  GIFT_CARD_SOURCES,
  GIFT_CARD_STATUS_LABELS,
  GIFT_CARD_STATUSES,
  formatTakaPlain,
  paisa,
  uuidv7,
  type CustomerDto,
  type GiftCardBatchDto,
  type GiftCardDto,
  type GiftCardEntryDto,
  type GiftCardSaleDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Ban,
  CreditCard,
  Gift,
  Layers,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader, type HeaderAction } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { storedValueKeys, useGiftCard, useStoredValueMutation } from "./api";
import { LedgerTable } from "./ledger";
import {
  cardAction,
  cardAdjustBody,
  cardAdjustProblems,
  complimentaryBody,
  complimentaryProblems,
  emptyAdjustForm,
  emptyComplimentaryForm,
  readCardNumber,
  type AdjustForm,
  type ComplimentaryForm,
} from "./model";
import { CardStatus, CustomerField } from "./shared-ui";

/** Shown only after cards are issued, so it loads then. */
const ShownOnceCodes = dynamic(async () => (await import("./codes")).ShownOnceCodes);

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
// Exactly four digits: "0421" matches, "042" and "04a1" do not.
const LAST4 = /^\d{4}$/;
const BATCH_MAX = 1000;
/** A dialog with one message line: the API's field message reads better than the generic one. */
const firstProblem = (failure: unknown) =>
  Object.values(fieldErrorsOf(failure))[0] ?? errorMessage(failure);

// Lookup by the full number ---------------------------------------------------------------------

/** Scan or type a card's full number to open it (the list only knows the last four digits). */
function LookupCard() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const open = async () => {
    const read = readCardNumber(text);
    if ("problem" in read) {
      setProblem(read.problem);
      return;
    }
    setPending(true);
    try {
      const card = await api.post<GiftCardDto>("/gift-cards/lookup", { code: read.code });
      router.push(`/gift-cards/${card.id}`);
    } catch (failure) {
      setProblem(firstProblem(failure));
      setPending(false);
    }
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-2 rounded-lg border p-4 sm:flex-row sm:items-end"
      aria-label="Find a card by its number"
      onSubmit={(event) => {
        event.preventDefault();
        void open();
      }}
    >
      <Field
        id="gc-lookup"
        label="Card number"
        hint="Scan the card or type its 16 digits."
        error={problem ?? undefined}
        className="min-w-0 flex-1"
      >
        <Input
          {...describedBy("gc-lookup", problem ?? undefined)}
          value={text}
          inputMode="numeric"
          autoComplete="off"
          maxLength={24}
          className="font-mono"
          onChange={(event) => {
            setText(event.target.value);
            setProblem(null);
          }}
        />
      </Field>
      <Button type="submit" variant="outline" disabled={pending} className="sm:mb-6">
        <Search aria-hidden />
        Open card
      </Button>
    </form>
  );
}

// Printed stock ----------------------------------------------------------------------------------

function BatchDialog({ onClose }: { onClose: () => void }) {
  const mutation = useStoredValueMutation<GiftCardBatchDto>();
  const [id] = useState(uuidv7);
  const [count, setCount] = useState("50");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<GiftCardBatchDto | null>(null);
  const number = Number(count);
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        {made ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{made.count.toLocaleString("en-US")} card numbers made</DialogTitle>
              <DialogDescription>
                Send them to the printer. The cards hold nothing until they are sold at a counter.
              </DialogDescription>
            </DialogHeader>
            <ShownOnceCodes codes={made.codes ?? []} fileName={`gift-cards-${made.id}.csv`} />
            {made.codes ? null : (
              <p className="text-sm text-muted-foreground">
                This batch was already made; its numbers were shown the first time.
              </p>
            )}
            <DialogFooter>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!Number.isInteger(number) || number < 1 || number > BATCH_MAX) {
                setProblem(`Make between 1 and ${BATCH_MAX.toLocaleString("en-US")} cards`);
                return;
              }
              setProblem(null);
              mutation.mutate(
                {
                  path: "/gift-cards/batches",
                  body: { id, count: number, note: note.trim() || null },
                },
                {
                  onSuccess: (batch) => {
                    toast.success(`${batch.count.toLocaleString("en-US")} card numbers made`);
                    setMade(batch);
                  },
                  onError: (failure) => setProblem(firstProblem(failure)),
                },
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Make printed cards</DialogTitle>
              <DialogDescription>
                New card numbers for the printer. They are not active and hold no money until a
                counter sells them.
              </DialogDescription>
            </DialogHeader>
            <Field id="gc-batch-count" label="How many cards" required error={problem ?? undefined}>
              <Input
                {...describedBy("gc-batch-count", problem ?? undefined)}
                type="number"
                min={1}
                max={BATCH_MAX}
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            </Field>
            <Field id="gc-batch-note" label="Note" hint="For example the design or the occasion.">
              <Input
                id="gc-batch-note"
                value={note}
                maxLength={200}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                Make numbers
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Complimentary card -----------------------------------------------------------------------------

function ComplimentaryDialog({ onClose }: { onClose: () => void }) {
  const mutation = useStoredValueMutation<GiftCardSaleDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<ComplimentaryForm>(emptyComplimentaryForm);
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [issued, setIssued] = useState<GiftCardSaleDto | null>(null);
  const set = (patch: Partial<ComplimentaryForm>) =>
    setForm((current) => ({ ...current, ...patch }));
  const codes = (issued?.cards ?? []).flatMap((card) => (card.code ? [card.code] : []));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        {issued ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Complimentary card issued</DialogTitle>
              <DialogDescription>
                <Money value={paisa(issued.amountPaisa)} /> on{" "}
                {issued.cards.map((card) => card.maskedCode).join(", ")} · {issued.number}
              </DialogDescription>
            </DialogHeader>
            <ShownOnceCodes codes={codes} fileName={`gift-card-${issued.number}.csv`} />
            <DialogFooter>
              <Button variant="outline" asChild>
                <Link href={`/gift-cards/sales/${issued.id}`}>Open the document</Link>
              </Button>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const found = complimentaryProblems(form, id);
              setProblems(found);
              setFailure(null);
              if (Object.keys(found).length > 0) return;
              mutation.mutate(
                { path: "/gift-cards/complimentary", body: complimentaryBody(form, id) },
                {
                  onSuccess: (sale) => {
                    toast.success("Complimentary card issued");
                    setIssued(sale);
                  },
                  onError: (error) => {
                    const fields = fieldErrorsOf(error);
                    setProblems({
                      ...(fields.code ? { code: fields.code } : {}),
                      ...(fields.amountPaisa ? { amount: fields.amountPaisa } : {}),
                      ...(fields.reason ? { reason: fields.reason } : {}),
                    });
                    setFailure(errorMessage(error));
                  },
                },
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Give a complimentary card</DialogTitle>
              <DialogDescription>
                A promotional voucher or a goodwill gesture: loaded without payment, booked as a
                marketing cost of this branch.
              </DialogDescription>
            </DialogHeader>
            <SwitchRow
              id="gc-free-printed"
              label="Use a printed card from stock"
              description="Off makes a new e-card; its number is shown once."
              checked={form.printed}
              onCheckedChange={(printed) => set({ printed })}
            />
            {form.printed ? (
              <Field id="gc-free-code" label="Card number" required error={problems.code}>
                <Input
                  {...describedBy("gc-free-code", problems.code)}
                  value={form.code}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={24}
                  className="font-mono"
                  onChange={(event) => set({ code: event.target.value })}
                />
              </Field>
            ) : null}
            <Field id="gc-free-amount" label="Amount" required error={problems.amount}>
              <MoneyInput
                {...describedBy("gc-free-amount", problems.amount)}
                value={form.amount}
                onChange={(amount) => set({ amount })}
              />
            </Field>
            <CustomerField
              id="gc-free-customer"
              label="Given to"
              hint="Optional: the card can be used by whoever holds it."
              value={customer}
              onChange={(picked) => {
                setCustomer(picked);
                set({ customerId: picked?.id ?? null });
              }}
            />
            <Field id="gc-free-reason" label="Reason" required error={problems.reason}>
              <Textarea
                {...describedBy("gc-free-reason", problems.reason)}
                value={form.reason}
                maxLength={300}
                rows={2}
                onChange={(event) => set({ reason: event.target.value })}
              />
            </Field>
            <FormError message={failure} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                Issue card
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// The list ---------------------------------------------------------------------------------------

/** MKT-05: every gift card, its balance and state, the full-number lookup and printed stock. */
export function GiftCardsList() {
  const router = useRouter();
  const { can } = useSession();
  const [dialog, setDialog] = useState<"batch" | "complimentary" | null>(null);
  const screen = useListScreen<GiftCardDto>({
    screen: "gift-cards",
    path: "/gift-cards",
    queryKey: (query) => [...storedValueKeys.cards, "list", query],
    sort: "-createdAt",
    filters: { status: "", source: "", last4: "" },
  });
  const { state, update } = screen;
  const last4 = state.filters.last4 ?? "";
  const [typed, setTyped] = useState(last4);
  // Clearing the filters empties the box too.
  const shownLast4 = LAST4.test(typed) && typed !== last4 ? last4 : typed;
  const columns: ColumnDef<GiftCardDto>[] = [
    {
      id: "card",
      header: "Card",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="font-mono whitespace-nowrap">{row.original.maskedCode}</span>
          {row.original.customer ? (
            <span className="text-xs text-muted-foreground">{row.original.customer.name}</span>
          ) : null}
        </span>
      ),
      meta: { label: "Card", csv: (card) => card.maskedCode },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <CardStatus status={row.original.status} />,
      meta: { label: "Status", csv: (card) => GIFT_CARD_STATUS_LABELS[card.status] },
    },
    {
      id: "source",
      header: "Source",
      cell: ({ row }) =>
        row.original.source ? GIFT_CARD_SOURCE_LABELS[row.original.source] : "Printed stock",
      meta: {
        label: "Source",
        lowPriority: true,
        csv: (card) => (card.source ? GIFT_CARD_SOURCE_LABELS[card.source] : "Printed stock"),
      },
    },
    {
      id: "balance",
      header: "Balance",
      cell: ({ row }) => <Money value={paisa(row.original.balancePaisa)} />,
      meta: {
        label: "Balance",
        align: "right",
        sortField: "balancePaisa",
        csv: (card) => formatTakaPlain(paisa(card.balancePaisa)),
      },
    },
    {
      id: "initial",
      header: "Loaded",
      cell: ({ row }) => <Money value={paisa(row.original.initialPaisa)} />,
      meta: {
        label: "Loaded",
        align: "right",
        lowPriority: true,
        csv: (card) => formatTakaPlain(paisa(card.initialPaisa)),
      },
    },
    {
      id: "sold",
      header: "Sold",
      cell: ({ row }) =>
        row.original.soldAt ? (
          <span className="flex flex-col gap-0.5">
            <span className="whitespace-nowrap">{formatDate(row.original.soldAt)}</span>
            {row.original.soldBranch ? (
              <span className="text-xs text-muted-foreground">{row.original.soldBranch.code}</span>
            ) : null}
          </span>
        ) : (
          "—"
        ),
      meta: { label: "Sold", lowPriority: true, csv: (card) => card.soldAt ?? "" },
    },
    {
      id: "expiresOn",
      header: "Expires",
      cell: ({ row }) => (row.original.expiresOn ? formatDate(row.original.expiresOn) : "—"),
      meta: { label: "Expires", sortField: "expiresOn", csv: (card) => card.expiresOn ?? "" },
    },
    {
      id: "createdAt",
      header: "Made",
      cell: ({ row }) => formatDateTime(row.original.createdAt),
      meta: {
        label: "Made",
        sortField: "createdAt",
        lowPriority: true,
        csv: (card) => card.createdAt,
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Gift cards"
        description="Prepaid cards sold at the counter or given free. A card pays any bill until its balance is used or it expires."
        primaryAction={
          can("gift_card.sell") ? (
            <Button asChild>
              <Link href="/gift-cards/sell">
                <Plus aria-hidden />
                Sell gift cards
              </Link>
            </Button>
          ) : undefined
        }
        actions={
          can("gift_card.manage")
            ? [
                {
                  label: "Make printed cards",
                  icon: Layers,
                  onSelect: () => setDialog("batch"),
                },
                {
                  label: "Give a complimentary card",
                  icon: Gift,
                  onSelect: () => setDialog("complimentary"),
                },
              ]
            : []
        }
      />
      <div className="flex flex-col gap-4">
        <LookupCard />
        <DataTable
          {...screen.tableProps}
          columns={columns}
          getRowId={(card) => card.id}
          caption="Gift cards"
          exportName="gift-cards"
          toolbar={
            <FilterBar
              search={{
                value: shownLast4,
                onChange: (text) => {
                  setTyped(text);
                  const digits = text.trim();
                  if (digits === "" || LAST4.test(digits)) update({ last4: digits });
                },
                placeholder: "Last four digits",
              }}
              filters={[
                {
                  key: "status",
                  label: "Status",
                  value: state.filters.status || ANY,
                  options: [
                    { value: ANY, label: "Any status" },
                    ...GIFT_CARD_STATUSES.map((status) => ({
                      value: status,
                      label: GIFT_CARD_STATUS_LABELS[status],
                    })),
                  ],
                  onChange: (value) => update({ status: fromAny(value) }),
                },
                {
                  key: "source",
                  label: "Source",
                  value: state.filters.source || ANY,
                  options: [
                    { value: ANY, label: "Any source" },
                    ...GIFT_CARD_SOURCES.map((source) => ({
                      value: source,
                      label: GIFT_CARD_SOURCE_LABELS[source],
                    })),
                  ],
                  onChange: (value) => update({ source: fromAny(value) }),
                },
              ]}
              activeCount={screen.activeCount}
              onClear={() => {
                setTyped("");
                screen.clearFilters();
              }}
              extra={screen.savedViews}
            />
          }
          onOpen={(card) => router.push(`/gift-cards/${card.id}`)}
          renderCard={(card) => (
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="font-mono">{card.maskedCode}</span>
                <CardStatus status={card.status} />
              </div>
              <span className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="text-muted-foreground">
                  {card.customer?.name ??
                    (card.source ? GIFT_CARD_SOURCE_LABELS[card.source] : "Printed stock")}
                </span>
                <Money value={paisa(card.balancePaisa)} />
              </span>
              {card.expiresOn ? (
                <span className="text-xs text-muted-foreground">
                  Expires {formatDate(card.expiresOn)}
                </span>
              ) : null}
            </div>
          )}
          empty={
            <EmptyState
              icon={CreditCard}
              title={screen.filtered ? "No cards match" : "No gift cards yet"}
              description={
                screen.filtered
                  ? "Try other filters or clear them."
                  : "Sell a card at the counter, or make printed cards for stock."
              }
            />
          }
        />
      </div>
      {dialog === "batch" ? <BatchDialog onClose={() => setDialog(null)} /> : null}
      {dialog === "complimentary" ? <ComplimentaryDialog onClose={() => setDialog(null)} /> : null}
    </>
  );
}

// One card ---------------------------------------------------------------------------------------

function AdjustCardDialog({ card, onClose }: { card: GiftCardDto; onClose: () => void }) {
  const mutation = useStoredValueMutation<GiftCardDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<AdjustForm>(emptyAdjustForm);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<AdjustForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = cardAdjustProblems(form, id);
            setProblems(found);
            setFailure(null);
            if (Object.keys(found).length > 0) return;
            mutation.mutate(
              { path: `/gift-cards/${card.id}/adjustments`, body: cardAdjustBody(form, id) },
              {
                onSuccess: () => {
                  toast.success("Card balance adjusted");
                  onClose();
                },
                onError: (error) => setFailure(firstProblem(error)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Adjust {card.maskedCode}</DialogTitle>
            <DialogDescription>
              A correction by hand, kept in the card&apos;s history with your name. The balance is{" "}
              <Money value={paisa(card.balancePaisa)} /> and never goes below zero.
            </DialogDescription>
          </DialogHeader>
          <Field id="gc-adj-direction" label="Change" required>
            <SelectControl
              id="gc-adj-direction"
              value={form.direction}
              onChange={(value) => set({ direction: value === "remove" ? "remove" : "add" })}
              options={[
                { value: "add", label: "Add to the balance" },
                { value: "remove", label: "Take off the balance" },
              ]}
              placeholder="Choose"
            />
          </Field>
          <Field id="gc-adj-amount" label="Amount" required error={problems.amount}>
            <MoneyInput
              {...describedBy("gc-adj-amount", problems.amount)}
              value={form.amount}
              onChange={(amount) => set({ amount })}
            />
          </Field>
          <Field id="gc-adj-reason" label="Reason" required error={problems.reason}>
            <Textarea
              {...describedBy("gc-adj-reason", problems.reason)}
              value={form.reason}
              maxLength={300}
              rows={2}
              onChange={(event) => set({ reason: event.target.value })}
            />
          </Field>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Adjust balance
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CardDetails({ card }: { card: GiftCardDto }) {
  const rows: { label: string; value: ReactNode }[] = [
    { label: "Card", value: <span className="font-mono">{card.maskedCode}</span> },
    { label: "Status", value: <CardStatus status={card.status} /> },
    ...(card.blockedReason ? [{ label: "Blocked because", value: card.blockedReason }] : []),
    {
      label: "Source",
      value: card.source ? GIFT_CARD_SOURCE_LABELS[card.source] : "Printed stock, not yet sold",
    },
    { label: "Loaded with", value: <Money value={paisa(card.initialPaisa)} /> },
    { label: "Balance", value: <Money value={paisa(card.balancePaisa)} /> },
    { label: "Expires", value: card.expiresOn ? formatDate(card.expiresOn) : "Does not expire" },
    {
      label: "Given to",
      value: card.customer ? (
        <Link href={`/customers/${card.customer.id}`} className="hover:underline">
          {card.customer.name}
        </Link>
      ) : (
        "Anyone holding the card"
      ),
    },
    {
      label: "Sold",
      value: card.soldAt
        ? `${formatDateTime(card.soldAt)}${card.soldBranch ? ` · ${card.soldBranch.name}` : ""}`
        : "—",
    },
    { label: "Made", value: formatDateTime(card.createdAt) },
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 rounded-lg border p-4 sm:grid-cols-[max-content_1fr]">
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-sm text-muted-foreground">{row.label}</dt>
          <dd className="min-w-0 text-sm break-words">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const STATE_ACTIONS = {
  block: (onSelect: () => void): HeaderAction => ({
    label: "Block card",
    icon: Ban,
    destructive: true,
    onSelect,
  }),
  unblock: (onSelect: () => void): HeaderAction => ({
    label: "Unblock card",
    icon: RotateCcw,
    onSelect,
  }),
};

/** MKT-05: one card, its history, and block, unblock and adjust for managers. */
export function GiftCardPage({ id }: { id: string }) {
  const { can } = useSession();
  const card = useGiftCard(id);
  const action = useStoredValueMutation<GiftCardDto>();
  const [confirming, setConfirming] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const crumbs = [{ label: "Gift cards", href: "/gift-cards" }];
  if (!card.data)
    return (
      <>
        <PageHeader title="Gift card" breadcrumbs={crumbs} />
        {card.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={card.error} onRetry={() => void card.refetch()} />
        )}
      </>
    );
  const data = card.data;
  const next = cardAction(data.status);
  const manage = can("gift_card.manage");
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.maskedCode}</span>}
        breadcrumbs={[...crumbs, { label: data.last4 }]}
        status={<CardStatus status={data.status} />}
        facts={[
          { label: "Balance", value: <Money value={paisa(data.balancePaisa)} /> },
          ...(data.expiresOn ? [{ label: "Expires", value: formatDate(data.expiresOn) }] : []),
          ...(data.customer ? [{ label: "Given to", value: data.customer.name }] : []),
        ]}
        actions={
          manage
            ? [
                ...(next ? [STATE_ACTIONS[next](() => setConfirming(true))] : []),
                ...(data.status === "active"
                  ? [
                      {
                        label: "Adjust balance",
                        icon: SlidersHorizontal,
                        onSelect: () => setAdjusting(true),
                      },
                    ]
                  : []),
              ]
            : []
        }
        tabs={[
          {
            value: "history",
            label: "History",
            content: (
              <LedgerTable<GiftCardEntryDto>
                title="Card history"
                path={`/gift-cards/${data.id}/entries`}
                queryKey={(query) => storedValueKeys.entries(data.id, query)}
                ledger="card"
                label={(entry) => GIFT_CARD_MOVEMENT_KIND_LABELS[entry.kind]}
                empty={{
                  icon: CreditCard,
                  title: "Nothing on this card yet",
                  description: "It is printed stock: selling it at a counter loads it.",
                }}
              />
            ),
          },
          { value: "details", label: "Details", content: <CardDetails card={data} /> },
        ]}
        timeline={{ entityType: "gift_card", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={next === "block" ? "Block this card?" : "Unblock this card?"}
        description={
          next === "block"
            ? "Nobody can pay with it until it is unblocked. Use this for a lost or stolen card."
            : "It can pay bills again with its balance."
        }
        confirmLabel={next === "block" ? "Block card" : "Unblock card"}
        destructive={next === "block"}
        requireReason
        pending={action.isPending}
        onConfirm={(reason) =>
          next
            ? action.mutate(
                { path: `/gift-cards/${data.id}/actions`, body: { action: next, reason } },
                {
                  onSuccess: () => {
                    toast.success(next === "block" ? "Card blocked" : "Card unblocked");
                    setConfirming(false);
                  },
                  onError: (failure) => toast.error(errorMessage(failure)),
                },
              )
            : undefined
        }
      />
      {adjusting ? <AdjustCardDialog card={data} onClose={() => setAdjusting(false)} /> : null}
    </>
  );
}
