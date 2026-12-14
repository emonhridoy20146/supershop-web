"use client";

import {
  addPaisa,
  formatBdPhone,
  formatQty,
  isBdMobile,
  lineAmount,
  milliQty,
  normalizeBdPhone,
  DELIVERY_SPEED_LABELS,
  DELIVERY_SPEEDS,
  ORDER_SOURCE_LABELS,
  paisa,
  STAFF_ORDER_SOURCES,
  SUBSTITUTION_PREFERENCE_LABELS,
  SUBSTITUTION_PREFERENCES,
  uuidv7,
  type CatalogSearchResultDto,
  type CustomerDto,
  type DeliverySpeed,
  type MilliQty,
  type OrderDto,
  type OrderFulfilment,
  type OrderPaymentMethod,
  type StoreSlotDto,
  type SubstitutionPreference,
} from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { PhoneCall, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_CUSTOMER, CREATE_PRODUCT } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import {
  addressBody,
  AddressFields,
  addressProblems,
  EMPTY_ADDRESS,
  placeToAddress,
  type AddressInput,
} from "@/features/store/address";
import { AddressSearch } from "@/features/store/address-search";
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { blockedProblems, slotKey, slotsByDay } from "@/features/store/checkout-model";
import { courierUnsafeLines } from "@/features/store/membership-model";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { takesSlot } from "./api";
import { formatDate } from "@/lib/format";

export interface PhoneOrderLine {
  readonly item: CatalogSearchResultDto;
  readonly qtyMilli: number | null;
  /** ONL-19: this product's own choice if it runs out; else the order's. */
  readonly substitution?: SubstitutionPreference;
}

export interface PhoneOrderForm {
  readonly source: (typeof STAFF_ORDER_SOURCES)[number];
  readonly customer: CustomerDto | null;
  readonly newPhone: string;
  readonly newName: string;
  readonly lines: readonly PhoneOrderLine[];
  readonly fulfilment: OrderFulfilment;
  /** ONL-35: where to deliver. */
  readonly address: AddressInput;
  /** ONL-21: a time slot, express or next day (delivery only). */
  readonly speed: DeliverySpeed;
  readonly slot: string;
  readonly paymentMethod: OrderPaymentMethod;
  /** ONL-19: what to do when a product is out at picking. */
  readonly substitutionPreference: SubstitutionPreference;
  readonly coupons: string;
  readonly points: string;
  readonly note: string;
}

/** What still needs filling in, by field, before the order can be sent. */
export function phoneOrderProblems(form: PhoneOrderForm): Partial<Record<string, string>> {
  const problems: Partial<Record<string, string>> = {};
  if (!form.customer) {
    const phone = normalizeBdPhone(form.newPhone);
    if (!phone || !isBdMobile(phone)) problems.newPhone = "Enter the caller's mobile number";
  }
  if (form.lines.length === 0) problems.lines = "Add at least one product";
  else if (form.lines.some((line) => !line.qtyMilli || line.qtyMilli <= 0))
    problems.lines = "Every product needs a quantity";
  if (form.fulfilment !== "pickup")
    Object.assign(
      problems,
      addressProblems(form.address, { needDistrict: form.fulfilment === "courier" }),
    );
  if (form.points.trim() && !/^\d+$/.test(form.points.trim()))
    problems.points = "Points are a whole number";
  return problems;
}

/** The POST /orders body (ONL-12); the server prices it and checks stock. */
export function phoneOrderBody(
  id: string,
  branchId: string,
  form: PhoneOrderForm,
  /** ONL-26 (D-208): the WhatsApp conversation the order is taken from. */
  conversationId?: string,
) {
  const [slotId, slotDate] = form.slot ? form.slot.split("|") : [];
  const coupons = form.coupons
    .split(/[\s,]+/)
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);
  return {
    id,
    branchId,
    source: form.source,
    ...(form.customer
      ? { customerId: form.customer.id }
      : {
          customer: {
            phone: normalizeBdPhone(form.newPhone) ?? form.newPhone,
            // D-276: the number is enough; the name can be added later.
            name: form.newName.trim() || null,
          },
        }),
    lines: form.lines.map((line) => ({
      variantId: line.item.variantId,
      qtyMilli: line.qtyMilli ?? 0,
      ...(line.substitution ? { substitution: line.substitution } : {}),
    })),
    substitutionPreference: form.substitutionPreference,
    fulfilment: form.fulfilment,
    ...(form.fulfilment === "pickup" ? {} : { address: addressBody(form.address) }),
    ...(form.fulfilment === "delivery" ? { speed: form.speed } : {}),
    ...(slotId && slotDate && takesSlot(form) ? { slotId, slotDate } : {}),
    paymentMethod: form.paymentMethod,
    couponCodes: [...new Set(coupons)],
    pointsToRedeem: form.points.trim() ? Number(form.points) : 0,
    ...(form.note.trim() ? { note: form.note.trim() } : {}),
    ...(conversationId ? { conversationId } : {}),
  };
}

/** A new order's form before anything is typed. */
export function emptyPhoneOrder(): PhoneOrderForm {
  return {
    source: "phone",
    customer: null,
    newPhone: "",
    newName: "",
    lines: [],
    fulfilment: "delivery",
    address: EMPTY_ADDRESS,
    speed: "scheduled",
    slot: "",
    paymentMethod: "cod",
    substitutionPreference: "call_me",
    coupons: "",
    points: "",
    note: "",
  };
}

/** ONL-26: an order keyed from a WhatsApp conversation, at the conversation's branch. */
export interface PhoneOrderStart {
  readonly conversationId: string;
  readonly branch: { readonly id: string; readonly name: string };
  readonly form: PhoneOrderForm;
  /** Lines chosen in the conversation that could not be found any more. */
  readonly missing: number;
}

/** Shelf price × quantity, before offers; the order shows the real total. */
export function phoneOrderEstimate(lines: readonly PhoneOrderLine[]): number {
  return addPaisa(
    paisa(0),
    ...lines.map((line) => lineAmount(paisa(line.item.pricePaisa), milliQty(line.qtyMilli ?? 0))),
  );
}

const searchCustomers = async (q: string) =>
  (await api.list<CustomerDto>("/customers", { query: { q, status: "active", pageSize: 20 } }))
    .data;

/** ONL-12: an order taken by phone, WhatsApp or Facebook, keyed by staff for the customer. */
export function PhoneOrderNew({ start }: { start?: PhoneOrderStart }) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const branch = start?.branch ?? activeBranch;
  const [id, setId] = useState(() => uuidv7());
  const [tried, setTried] = useState(false);
  const [form, setForm] = useState<PhoneOrderForm>(() => start?.form ?? emptyPhoneOrder());
  const set = (patch: Partial<PhoneOrderForm>) => setForm((current) => ({ ...current, ...patch }));
  const slots = useQuery({
    queryKey: ["store", "slots", branch?.id ?? ""],
    queryFn: () =>
      api.get<StoreSlotDto[]>("/store/slots", {
        branchId: null,
        query: { branchId: branch?.id },
      }),
    enabled: branch !== null,
  });
  const place = useMutation({
    mutationFn: () => {
      if (!branch) throw new Error("Choose a branch first");
      return api.post<OrderDto>(
        "/orders",
        phoneOrderBody(id, branch.id, form, start?.conversationId),
        start ? { branchId: branch.id } : {},
      );
    },
    onSuccess: (order) => {
      toast.success(
        start
          ? `Order ${order.number} placed. Tell the customer in the chat.`
          : `Order ${order.number} placed`,
      );
      router.push(
        start ? `/online-orders/whatsapp/${start.conversationId}` : `/online-orders/${order.id}`,
      );
    },
    onError: () => setId(uuidv7()),
  });
  const problems = phoneOrderProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const refused = blockedProblems(place.error);
  const notByCourier = courierUnsafeLines(refused);
  const days = slotsByDay(slots.data ?? []);

  return (
    <>
      <PageHeader
        title={start ? "Order from WhatsApp" : "Phone order"}
        breadcrumbs={
          start
            ? [
                { label: "WhatsApp", href: "/online-orders/whatsapp" },
                { label: "Conversation", href: `/online-orders/whatsapp/${start.conversationId}` },
                { label: "Order" },
              ]
            : [{ label: "Online orders", href: "/online-orders" }, { label: "Phone order" }]
        }
        description={`An order taken for a customer at ${branch?.name ?? "this branch"}. Prices, offers and stock are checked when it is placed.`}
      />
      {start && start.missing > 0 ? (
        <Alert tone="warning" title="Some lines are not here">
          {start.missing} product{start.missing === 1 ? "" : "s"} chosen in the conversation could
          not be found for sale at {start.branch.name}. Search for them below.
        </Alert>
      ) : null}
      <form
        noValidate
        className="grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (Object.keys(problems).length === 0) place.mutate();
        }}
      >
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Customer</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {start ? (
                <p className="text-sm">
                  Taken by: <span className="font-medium">{ORDER_SOURCE_LABELS.whatsapp}</span>
                </p>
              ) : (
                <Field id="order-source" label="Taken by">
                  <SelectControl
                    id="order-source"
                    value={form.source}
                    onChange={(value) => set({ source: value as PhoneOrderForm["source"] })}
                    placeholder="Source"
                    options={STAFF_ORDER_SOURCES.map((source) => ({
                      value: source,
                      label: ORDER_SOURCE_LABELS[source],
                    }))}
                  />
                </Field>
              )}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="order-customer" className="text-sm font-medium">
                  Known customer
                </label>
                <EntityPicker<CustomerDto>
                  create={CREATE_CUSTOMER}
                  id="order-customer"
                  value={form.customer}
                  onChange={(value) => set({ customer: value })}
                  search={searchCustomers}
                  getKey={(value) => value.id}
                  renderOption={(value) => (
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{value.name}</span>
                      <span className="text-xs text-muted-foreground">
                        <span className="font-mono">{value.code}</span>
                        {value.phone ? ` · ${formatBdPhone(value.phone)}` : ""}
                      </span>
                    </span>
                  )}
                  renderValue={(value) => value.name}
                  placeholder="Search name, phone or code"
                  queryKey={["customers", "search"]}
                />
              </div>
              {form.customer ? null : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <p className="text-sm text-muted-foreground sm:col-span-2">
                    Or a new caller (a customer record is made):
                  </p>
                  <Field id="new-phone" label="Mobile number" error={shown("newPhone")}>
                    <Input
                      id="new-phone"
                      type="tel"
                      inputMode="tel"
                      value={form.newPhone}
                      onChange={(event) => set({ newPhone: event.target.value })}
                    />
                  </Field>
                  <Field id="new-name" label="Name (optional)" error={shown("newName")}>
                    <Input
                      id="new-name"
                      value={form.newName}
                      onChange={(event) => set({ newName: event.target.value })}
                    />
                  </Field>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Products</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="order-add" className="text-sm font-medium">
                  Add a product
                </label>
                <EntityPicker<CatalogSearchResultDto>
                  create={CREATE_PRODUCT}
                  id="order-add"
                  value={null}
                  onChange={(item) => {
                    if (!item || form.lines.some((line) => line.item.variantId === item.variantId))
                      return;
                    set({
                      lines: [
                        ...form.lines,
                        { item, qtyMilli: item.saleType === "piece" ? 1000 : 500 },
                      ],
                    });
                  }}
                  search={async (q) => (await searchCatalog(q)).filter((item) => item.sellable)}
                  getKey={(item) => item.variantId}
                  renderOption={(item) => (
                    <span className="flex min-w-0 items-center justify-between gap-2">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{searchResultName(item)}</span>
                        <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
                      </span>
                      <Money value={paisa(item.pricePaisa)} />
                    </span>
                  )}
                  renderValue={(item) => searchResultName(item)}
                  placeholder="Search or scan"
                  queryKey={["catalog", "search"]}
                  invalid={Boolean(shown("lines"))}
                />
                {shown("lines") ? (
                  <p className="text-xs font-medium text-destructive-strong">{shown("lines")}</p>
                ) : null}
              </div>
              {form.lines.length > 0 ? (
                <ul className="flex flex-col divide-y rounded-lg border" aria-label="Order lines">
                  {form.lines.map((line, index) => (
                    <li key={line.item.variantId} className="flex flex-wrap items-center gap-3 p-3">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium">{searchResultName(line.item)}</span>
                        {notByCourier.has(line.item.variantId) ? (
                          <Badge tone="warning" className="w-fit">
                            Not by courier
                          </Badge>
                        ) : null}
                        <span className="text-xs text-muted-foreground">
                          <Money value={paisa(line.item.pricePaisa)} /> per {line.item.unitCode}
                          {line.item.onHandMilli !== undefined
                            ? ` · ${formatQty(milliQty(line.item.onHandMilli))} in stock`
                            : ""}
                        </span>
                      </span>
                      <div className="w-32">
                        <QtyInput
                          aria-label={`Quantity of ${searchResultName(line.item)}`}
                          value={line.qtyMilli === null ? null : milliQty(line.qtyMilli)}
                          onChange={(value: MilliQty | null) =>
                            set({
                              lines: form.lines.map((entry, at) =>
                                at === index ? { ...entry, qtyMilli: value } : entry,
                              ),
                            })
                          }
                          unit={line.item.unitCode}
                          allowsFraction={line.item.saleType !== "piece"}
                        />
                      </div>
                      <div className="w-full sm:w-52">
                        <SelectControl
                          id={`order-sub-${line.item.variantId}`}
                          ariaLabel={`If ${searchResultName(line.item)} runs out`}
                          value={line.substitution ?? ""}
                          onChange={(value) =>
                            set({
                              lines: form.lines.map((entry, at) => {
                                if (at !== index) return entry;
                                const rest = { item: entry.item, qtyMilli: entry.qtyMilli };
                                return value
                                  ? { ...rest, substitution: value as SubstitutionPreference }
                                  : rest;
                              }),
                            })
                          }
                          placeholder="As for the order"
                          noneLabel="As for the order"
                          options={SUBSTITUTION_PREFERENCES.map((value) => ({
                            value,
                            label: SUBSTITUTION_PREFERENCE_LABELS[value],
                          }))}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${searchResultName(line.item)}`}
                        onClick={() => set({ lines: form.lines.filter((_, at) => at !== index) })}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Delivery</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Field id="order-fulfilment" label="How">
                <SelectControl
                  id="order-fulfilment"
                  value={form.fulfilment}
                  onChange={(value) => set({ fulfilment: value as OrderFulfilment })}
                  placeholder="How"
                  options={[
                    { value: "delivery", label: "Home delivery" },
                    { value: "pickup", label: "Pickup at the shop" },
                    { value: "courier", label: "Courier (outside our delivery areas)" },
                  ]}
                />
              </Field>
              {form.fulfilment === "pickup" ? null : (
                <AddressSearch
                  prefix="order"
                  onPick={(place) => set({ address: placeToAddress(form.address, place) })}
                />
              )}
              {form.fulfilment !== "pickup" ? (
                <AddressFields
                  prefix="order"
                  value={form.address}
                  onChange={(address) => set({ address })}
                  problem={(key) => shown(key)}
                />
              ) : null}
              {form.fulfilment === "delivery" ? (
                <Field
                  id="order-speed"
                  label="How fast"
                  hint="Express and next day only where the zone offers them"
                >
                  <SelectControl
                    id="order-speed"
                    value={form.speed}
                    onChange={(value) => set({ speed: value as DeliverySpeed })}
                    placeholder="How fast"
                    options={DELIVERY_SPEEDS.map((value) => ({
                      value,
                      label: DELIVERY_SPEED_LABELS[value],
                    }))}
                  />
                </Field>
              ) : null}
              {!takesSlot(form) ? null : (
                <Field id="order-slot" label="When">
                  <SelectControl
                    id="order-slot"
                    value={form.slot}
                    onChange={(value) => set({ slot: value })}
                    placeholder={days.length === 0 ? "As soon as ready" : "Choose a time"}
                    noneLabel="As soon as ready"
                    options={days.flatMap((day) =>
                      day.slots.map((slot) => ({
                        value: slotKey(slot),
                        label: `${formatDate(day.date)}, ${slot.startTime}–${slot.endTime} (${slot.remaining} left)`,
                      })),
                    )}
                  />
                </Field>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="lg:sticky lg:top-20">
          <CardHeader>
            <CardTitle className="text-base">Payment</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Field id="order-payment" label="Pays by">
              <SelectControl
                id="order-payment"
                value={form.paymentMethod}
                onChange={(value) => set({ paymentMethod: value as OrderPaymentMethod })}
                placeholder="Payment"
                options={[
                  { value: "cod", label: "Cash on delivery" },
                  { value: "credit", label: "Customer's credit account" },
                  // ONL-14: the customer gets a pay link by SMS; unpaid in time, it is cancelled.
                  { value: "online", label: "Pay online (link sent by SMS)" },
                ]}
              />
            </Field>
            <Field
              id="order-substitution"
              label="If something runs out"
              hint="Ask the caller; a product can be set differently in its line"
            >
              <SelectControl
                id="order-substitution"
                value={form.substitutionPreference}
                onChange={(value) =>
                  set({ substitutionPreference: value as SubstitutionPreference })
                }
                placeholder="Choose"
                options={SUBSTITUTION_PREFERENCES.map((value) => ({
                  value,
                  label: SUBSTITUTION_PREFERENCE_LABELS[value],
                }))}
              />
            </Field>
            <Field id="order-coupons" label="Coupon codes (optional)">
              <Input
                id="order-coupons"
                autoCapitalize="characters"
                value={form.coupons}
                onChange={(event) => set({ coupons: event.target.value })}
              />
            </Field>
            <Field id="order-points" label="Points to use (optional)" error={shown("points")}>
              <Input
                id="order-points"
                inputMode="numeric"
                value={form.points}
                onChange={(event) => set({ points: event.target.value })}
              />
            </Field>
            <Field id="order-note" label="Note (optional)">
              <Textarea
                id="order-note"
                rows={2}
                maxLength={300}
                value={form.note}
                onChange={(event) => set({ note: event.target.value })}
              />
            </Field>
            <div className="flex items-baseline justify-between gap-2 border-t pt-3">
              <span className="text-sm text-muted-foreground">Shelf prices</span>
              <span className="text-lg font-semibold tabular-nums">
                <Money value={paisa(phoneOrderEstimate(form.lines))} />
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Offers, coupons, points and the delivery fee are applied when the order is placed.
            </p>
            {refused.length > 0 ? (
              <Alert tone="destructive" title="The order could not be placed">
                <ul className="list-disc pl-4">
                  {refused.map((entry) => (
                    <li key={`${entry.code}-${entry.message}`}>{entry.message}</li>
                  ))}
                </ul>
              </Alert>
            ) : place.error ? (
              <FormError message={errorMessage(place.error)} />
            ) : null}
            <Button type="submit" size="lg" disabled={place.isPending} aria-busy={place.isPending}>
              <PhoneCall aria-hidden />
              {place.isPending ? "Placing…" : "Place the order"}
            </Button>
          </CardContent>
        </Card>
      </form>
    </>
  );
}
