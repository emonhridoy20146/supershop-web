"use client";

import {
  BEAT_WEEKDAY_LABELS,
  formatBDT,
  formatQty,
  milliQty,
  PAYMENT_METHOD_LABELS,
  paisa,
  uuidv7,
  VISIT_OUTCOME_LABELS,
  type CatalogSearchResultDto,
  type CollectionMethod,
  type GeoPoint,
  type MilliQty,
  type SalesOrderDto,
  type VisitOutcome,
} from "@supershop/shared";
import { MapPin, Phone, Store, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { Choices } from "@/components/form/choices";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { searchResultName } from "@/features/inventory/line-items";
import { dhakaToday } from "@/features/online-payments/model";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { addressLine } from "@/features/store/address";
import { searchCatalog } from "@/features/suppliers/api";
import { formatDate } from "@/lib/format";
import {
  useConfirmFieldOrder,
  useFieldCollection,
  useFieldDay,
  usePriceFieldOrder,
  useRecordVisit,
} from "./api";
import {
  addLine,
  collectionBody,
  collectionProblems,
  dayProgress,
  emptyCollection,
  FIELD_COLLECTION_METHODS,
  lastVisitText,
  linesKey,
  orderLines,
  orderProblems,
  phonePoint,
  QUIET_OUTCOME_HINTS,
  QUIET_OUTCOMES,
  visitBody,
  type CollectionForm,
  type FieldLine,
  type FieldStop,
} from "./model";
import { useBranchLock } from "@/features/handheld/branch-lock";

/** How long the phone may look for its position before the visit is saved without one. */
const FIX_WAIT_MS = 8_000;
/** A fix this recent is good enough for a visit. */
const FIX_MAX_AGE_MS = 120_000;

/** Where the phone is, or null when it cannot tell (location off, no signal, a bad fix). */
function currentPoint(): Promise<GeoPoint | null> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator))
    return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(phonePoint(position.coords)),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: FIX_WAIT_MS, maximumAge: FIX_MAX_AGE_MS },
    ),
  );
}

interface Visiting {
  readonly stop: FieldStop;
  readonly beatId: string;
}

/** B2B-06: the rep's day on the phone — today's beats and a visit form for each customer. */
export function FieldDay() {
  const [date, setDate] = useState(dhakaToday);
  const [visiting, setVisiting] = useState<Visiting | null>(null);
  useBranchLock(visiting ? "A visit is open. Save or close it, then change branch." : null);
  const day = useFieldDay(date);
  return (
    <div className="flex flex-col gap-4">
      <Field id="field-date" label="Day" className="max-w-48">
        <Input
          id="field-date"
          type="date"
          value={date}
          onChange={(event) => (event.target.value ? setDate(event.target.value) : null)}
        />
      </Field>
      {day.isPending ? <PageSkeleton rows={4} /> : null}
      {day.isError ? <ErrorState error={day.error} onRetry={() => void day.refetch()} /> : null}
      {day.data && day.data.beats.length === 0 ? (
        <EmptyState
          icon={Store}
          title={`No beat on ${BEAT_WEEKDAY_LABELS[day.data.weekday]}`}
          description="Beats are set in the back office under Business sales. Ask your manager to give you one for this day."
        />
      ) : null}
      {day.data && day.data.beats.length > 0 ? (
        <>
          <DaySummary done={dayProgress(day.data).done} total={dayProgress(day.data).total} />
          {day.data.beats.map((beat) => (
            <section key={beat.id} className="flex flex-col gap-2" aria-labelledby={beat.id}>
              <h2 id={beat.id} className="text-base font-semibold">
                {beat.name}
              </h2>
              {beat.stops.length === 0 ? (
                <p className="text-sm text-muted-foreground">No customers on this beat yet.</p>
              ) : (
                <ol className="flex flex-col gap-3" aria-label={`Customers on ${beat.name}`}>
                  {beat.stops.map((stop) => (
                    <StopCard
                      key={stop.customer.id}
                      stop={stop}
                      onVisit={() => setVisiting({ stop, beatId: beat.id })}
                    />
                  ))}
                </ol>
              )}
            </section>
          ))}
        </>
      ) : null}
      <Dialog open={visiting !== null} onOpenChange={(open) => (open ? null : setVisiting(null))}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          {visiting ? (
            <VisitForms
              key={visiting.stop.customer.id}
              stop={visiting.stop}
              beatId={visiting.beatId}
              onDone={() => setVisiting(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DaySummary({ done, total }: { done: number; total: number }) {
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {done} of {total} {total === 1 ? "customer" : "customers"} visited
    </p>
  );
}

function StopCard({ stop, onVisit }: { stop: FieldStop; onVisit: () => void }) {
  const address = addressLine(stop.address);
  return (
    <li>
      <Card>
        <CardContent className="flex flex-col gap-3 pt-4 sm:pt-6">
          <div className="flex items-start gap-3">
            <Badge tone="outline" aria-label={`Stop ${stop.position}`}>
              {stop.position}
            </Badge>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">{stop.customer.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{stop.customer.code}</span>
            </div>
            {stop.visitedToday ? <Badge tone="success">Visited today</Badge> : null}
          </div>
          {address ? (
            <p className="flex items-start gap-2 text-sm">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              {address}
            </p>
          ) : null}
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Owes</dt>
              <dd>
                <Money value={paisa(stop.outstandingPaisa)} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Overdue</dt>
              <dd className={stop.overduePaisa > 0 ? "font-medium text-destructive-strong" : ""}>
                <Money value={paisa(stop.overduePaisa)} />
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-muted-foreground">Last visit</dt>
              <dd>{lastVisitText(stop.lastVisit, formatDate)}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onVisit} aria-label={`Record a visit to ${stop.customer.name}`}>
              Record a visit
            </Button>
            {stop.customer.phone ? (
              <Button asChild variant="outline">
                <a href={`tel:${stop.customer.phone}`} aria-label={`Call ${stop.customer.name}`}>
                  <Phone aria-hidden />
                  Call
                </a>
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </li>
  );
}

interface FormProps {
  readonly stop: FieldStop;
  readonly beatId: string;
  readonly onDone: () => void;
}

function VisitForms({ stop, beatId, onDone }: FormProps) {
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Visit to {stop.customer.name}</DialogTitle>
        <DialogDescription>
          Owes <Money value={paisa(stop.outstandingPaisa)} />
          {stop.overduePaisa > 0 ? (
            <>
              , of which <Money value={paisa(stop.overduePaisa)} /> is overdue
            </>
          ) : null}
          .
        </DialogDescription>
      </DialogHeader>
      <Tabs defaultValue="order" className="flex flex-col gap-4">
        <TabsList className="w-full">
          <TabsTrigger value="order">Order</TabsTrigger>
          <TabsTrigger value="collection">Payment</TabsTrigger>
          <TabsTrigger value="quiet">No sale</TabsTrigger>
        </TabsList>
        <TabsContent value="order">
          <OrderForm stop={stop} beatId={beatId} onDone={onDone} />
        </TabsContent>
        <TabsContent value="collection">
          <CollectionFormView stop={stop} beatId={beatId} onDone={onDone} />
        </TabsContent>
        <TabsContent value="quiet">
          <QuietForm stop={stop} beatId={beatId} onDone={onDone} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function NoteField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field id={id} label="Note" hint="Optional. What the customer said, or what to do next time.">
      <Textarea id={id} rows={2} value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

/** Take an order: pick products, let the server price it at the customer's price, confirm. */
function OrderForm({ stop, beatId, onDone }: FormProps) {
  const [orderId] = useState(uuidv7);
  const [visitId] = useState(uuidv7);
  const [lines, setLines] = useState<FieldLine[]>([]);
  const [draft, setDraft] = useState<SalesOrderDto | null>(null);
  const [pricedKey, setPricedKey] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [locating, setLocating] = useState(false);
  const price = usePriceFieldOrder();
  const confirm = useConfirmFieldOrder();
  const problems = orderProblems(lines);
  const shown = tried ? problems.lines : undefined;
  const key = linesKey(lines);
  const priced = draft !== null && pricedKey === key;
  const busy = price.isPending || confirm.isPending || locating;
  const error = confirm.error ?? price.error;

  const submit = async () => {
    setTried(true);
    if (problems.lines) return;
    if (!priced || draft === null) {
      confirm.reset();
      price.mutate(
        { id: orderId, customerId: stop.customer.id, draft, lines: orderLines(lines) },
        {
          onSuccess: (order) => {
            setDraft(order);
            setPricedKey(key);
          },
        },
      );
      return;
    }
    price.reset();
    setLocating(true);
    const location = await currentPoint();
    setLocating(false);
    confirm.mutate(
      {
        order: draft,
        onConfirmed: setDraft,
        visit: visitBody({
          id: visitId,
          stop,
          beatId,
          outcome: "order",
          location,
          note,
          salesOrderId: draft.id,
        }),
      },
      {
        onSuccess: (order) => {
          toast.success(`Order ${order.number} taken: ${formatBDT(paisa(order.totalPaisa))}`);
          onDone();
        },
      },
    );
  };

  const setQty = (variantId: string, value: MilliQty | null) =>
    setLines((current) =>
      current.map((line) =>
        line.item.variantId === variantId ? { ...line, qtyMilli: value ?? 0 } : line,
      ),
    );

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="field-add" className="text-sm font-medium">
          Add a product
        </label>
        <EntityPicker<CatalogSearchResultDto>
          create={CREATE_PRODUCT}
          id="field-add"
          value={null}
          onChange={(item) => (item ? setLines((current) => addLine(current, item)) : null)}
          search={async (q) => (await searchCatalog(q)).filter((item) => item.sellable)}
          getKey={(item) => item.variantId}
          renderOption={(item) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{searchResultName(item)}</span>
              <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
            </span>
          )}
          renderValue={(item) => searchResultName(item)}
          placeholder="Search for a product"
          queryKey={["catalog", "search"]}
          invalid={Boolean(shown)}
        />
        {shown ? <p className="text-xs font-medium text-destructive-strong">{shown}</p> : null}
      </div>
      {lines.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Order lines">
          {lines.map((line) => (
            <li key={line.item.variantId} className="flex flex-wrap items-center gap-2 p-3">
              <span className="min-w-0 flex-1 truncate font-medium">
                {searchResultName(line.item)}
              </span>
              <div className="w-28">
                <QtyInput
                  aria-label={`Quantity of ${searchResultName(line.item)}`}
                  value={milliQty(line.qtyMilli)}
                  onChange={(value) => setQty(line.item.variantId, value)}
                  unit={line.item.unitCode}
                  allowsFraction={line.item.saleType !== "piece"}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove ${searchResultName(line.item)}`}
                onClick={() =>
                  setLines((current) =>
                    current.filter((entry) => entry.item.variantId !== line.item.variantId),
                  )
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {priced && draft ? <PricedOrder order={draft} /> : null}
      {draft !== null && !priced ? (
        <p className="text-sm text-muted-foreground">The lines changed: price the order again.</p>
      ) : null}
      <NoteField id="field-order-note" value={note} onChange={setNote} />
      <FormError message={error ? errorMessage(error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {submitLabel(priced, busy)}
        </Button>
      </DialogFooter>
    </form>
  );
}

function submitLabel(priced: boolean, busy: boolean): string {
  if (!priced) return busy ? "Pricing…" : "Price the order";
  return busy ? "Confirming…" : "Confirm the order";
}

/** The order as the server priced it, at this customer's prices today. */
function PricedOrder({ order }: { order: SalesOrderDto }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border p-3" aria-label="Priced order">
      <ul className="flex flex-col gap-1 text-sm">
        {order.lines.map((line) => (
          <li key={line.id} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0">
              {line.variant.productName}
              {line.variant.name === line.variant.productName ? "" : ` ${line.variant.name}`}
              <span className="text-muted-foreground">
                {" "}
                · {formatQty(milliQty(line.qtyMilli))} {line.variant.unitCode} at{" "}
                <Money value={paisa(line.unitPricePaisa)} />
              </span>
            </span>
            <Money value={paisa(line.lineTotalPaisa)} />
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-between border-t pt-2 font-semibold">
        <span>Total</span>
        <Money value={paisa(order.totalPaisa)} />
      </p>
    </section>
  );
}

/** Take a payment against what the customer owes (a receipt on their account). */
function CollectionFormView({ stop, beatId, onDone }: FormProps) {
  const [paymentId] = useState(uuidv7);
  const [visitId] = useState(uuidv7);
  const [form, setForm] = useState<CollectionForm>(emptyCollection);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [locating, setLocating] = useState(false);
  const collect = useFieldCollection();
  const problems = collectionProblems(form);
  const shown = (field: string) => (tried ? problems[field] : undefined);
  const busy = collect.isPending || locating;

  const submit = async () => {
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    setLocating(true);
    const location = await currentPoint();
    setLocating(false);
    collect.mutate(
      {
        payment: collectionBody(form, paymentId, stop.customer.id),
        visit: visitBody({
          id: visitId,
          stop,
          beatId,
          outcome: "collection",
          location,
          note,
          paymentId,
        }),
      },
      {
        onSuccess: (payment) => {
          toast.success(
            `Receipt ${payment.number}: ${formatBDT(paisa(payment.amountPaisa))} received`,
          );
          onDone();
        },
      },
    );
  };

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Field id="field-method" label="Paid by" required>
        <SelectControl
          id="field-method"
          value={form.method}
          onChange={(value) => setForm({ ...form, method: value as CollectionMethod })}
          placeholder="Choose how"
          options={FIELD_COLLECTION_METHODS.map((method) => ({
            value: method,
            label: PAYMENT_METHOD_LABELS[method],
          }))}
        />
      </Field>
      <Field id="field-amount" label="Amount received" required error={shown("amount")}>
        <MoneyInput
          id="field-amount"
          value={form.amount}
          onChange={(amount) => setForm({ ...form, amount })}
          aria-invalid={Boolean(shown("amount"))}
        />
      </Field>
      {form.method === "cash" ? null : (
        <Field id="field-reference" label="Transaction ID" required error={shown("reference")}>
          <Input
            id="field-reference"
            value={form.reference}
            onChange={(event) => setForm({ ...form, reference: event.target.value })}
            aria-invalid={Boolean(shown("reference"))}
          />
        </Field>
      )}
      <NoteField id="field-payment-note" value={note} onChange={setNote} />
      <FormError message={collect.error ? errorMessage(collect.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Take the payment"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** No order and no money: the customer did not order, the shop was shut, or it was not reached. */
function QuietForm({ stop, beatId, onDone }: FormProps) {
  const [visitId] = useState(uuidv7);
  const [outcome, setOutcome] = useState<VisitOutcome>("no_order");
  const [note, setNote] = useState("");
  const [locating, setLocating] = useState(false);
  const record = useRecordVisit();
  const busy = record.isPending || locating;

  const submit = async () => {
    setLocating(true);
    const location = await currentPoint();
    setLocating(false);
    record.mutate(visitBody({ id: visitId, stop, beatId, outcome, location, note }), {
      onSuccess: () => {
        toast.success(`${stop.customer.name}: ${VISIT_OUTCOME_LABELS[outcome].toLowerCase()}`);
        onDone();
      },
    });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Choices<VisitOutcome>
        name="field-outcome"
        legend="What happened"
        value={outcome}
        onChange={setOutcome}
        columns=""
        options={QUIET_OUTCOMES.map((value) => ({
          value,
          label: VISIT_OUTCOME_LABELS[value],
          note: QUIET_OUTCOME_HINTS[value] ?? "",
        }))}
      />
      <NoteField id="field-quiet-note" value={note} onChange={setNote} />
      <FormError message={record.error ? errorMessage(record.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Record the visit"}
        </Button>
      </DialogFooter>
    </form>
  );
}
