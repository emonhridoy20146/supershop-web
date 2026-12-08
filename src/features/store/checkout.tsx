"use client";

import {
  checkoutQuoteBodySchema,
  DELIVERY_SPEED_LABELS,
  formatBDT,
  paisa,
  SUBSTITUTION_PREFERENCE_LABELS,
  SUBSTITUTION_PREFERENCES,
  uuidv7,
  type CheckoutProblem,
  type DeliverySpeed,
  type OrderFulfilment,
  type OrderPaymentMethod,
  type StoreOrderDto,
  type StoreAccountDto,
  type StoreQuoteDto,
  type StoreSlotDto,
  type StoreZoneDto,
  type SubstitutionPreference,
} from "@supershop/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, LogIn, ShoppingCart, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { EmptyState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/features/auth/api";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatEta } from "@/lib/format";
import {
  addressBody,
  AddressFields,
  addressProblems,
  EMPTY_ADDRESS,
  placeToAddress,
  type AddressInput,
} from "./address";
import { storeApi, storeKeys, useStoreAccount, useStoreSlots, useStoreZones } from "./api";
import { deliveryLabel, takesSlot } from "@/features/orders/api";
import { AddressSearch } from "./address-search";
import { payPath } from "@/features/orders/online-payment";
import { BranchGate } from "./catalog";
import { useStore } from "./store-state";
import {
  courierNote,
  courierUnsafeLines,
  defaultFulfilment,
  offersCourier,
} from "./membership-model";

export interface CheckoutForm {
  readonly fulfilment: OrderFulfilment;
  /** ONL-35: where to deliver. */
  readonly address: AddressInput;
  /** ONL-21: a time slot, express or next day (delivery only). */
  readonly speed: DeliverySpeed;
  readonly slot: string;
  readonly paymentMethod: OrderPaymentMethod;
  readonly couponCodes: readonly string[];
  readonly points: string;
  readonly note: string;
  readonly contactName: string;
  /** ONL-19: what the shop does when a product is out at picking. */
  readonly substitutionPreference: SubstitutionPreference;
}

/** ONL-21: the speeds the address's zone offers, with what each costs and means. */
export function speedOptions(
  zone: Pick<StoreZoneDto, "express" | "nextDay"> | null,
): { value: DeliverySpeed; label: string; note: string }[] {
  const options: { value: DeliverySpeed; label: string; note: string }[] = [
    { value: "scheduled", label: DELIVERY_SPEED_LABELS.scheduled, note: "Choose a time below" },
  ];
  if (zone?.express)
    options.push({
      value: "express",
      label: DELIVERY_SPEED_LABELS.express,
      note: `Within ${zone.express.minutes} minutes, ${formatBDT(paisa(zone.express.surchargePaisa))} extra`,
    });
  if (zone?.nextDay)
    options.push({
      value: "next_day",
      label: DELIVERY_SPEED_LABELS.next_day,
      note: "Any time tomorrow",
    });
  return options;
}

/** ONL-19: what each choice means for the shopper. */
export const SUBSTITUTION_NOTES: Readonly<Record<SubstitutionPreference, string>> = {
  call_me: "We phone you before replacing anything",
  send_similar: "We send a close match at its own price",
  skip: "We leave it out and you don't pay for it",
};

/** `slotId|date` as the slot radio keeps it. */
export function slotKey(slot: Pick<StoreSlotDto, "slotId" | "date">): string {
  return `${slot.slotId}|${slot.date}`;
}

/** The API body for the quote and the order from what the shopper filled in. */
export function checkoutBody(branchId: string, form: CheckoutForm) {
  const [slotId, slotDate] = form.slot ? form.slot.split("|") : [];
  const points = Number(form.points);
  return {
    branchId,
    fulfilment: form.fulfilment,
    ...(form.fulfilment === "pickup" ? {} : { address: addressBody(form.address) }),
    ...(form.fulfilment === "delivery" ? { speed: form.speed } : {}),
    ...(slotId && slotDate && takesSlot(form) ? { slotId, slotDate } : {}),
    paymentMethod: form.paymentMethod,
    couponCodes: [...form.couponCodes],
    pointsToRedeem: Number.isSafeInteger(points) && points > 0 ? points : 0,
    ...(form.note.trim() ? { note: form.note.trim() } : {}),
    ...(form.contactName.trim() ? { contactName: form.contactName.trim() } : {}),
    substitutionPreference: form.substitutionPreference,
  };
}

/** What still has to be filled in before a quote can be asked for, or null. */
export function formProblem(form: CheckoutForm): string | null {
  if (form.fulfilment !== "pickup") {
    const needDistrict = form.fulfilment === "courier";
    const [first] = Object.values(addressProblems(form.address, { needDistrict }));
    if (first) return first;
  }
  if (form.points.trim() && !/^\d+$/.test(form.points.trim())) return "Points are a whole number";
  return null;
}

/** Slots by day, the order the API gives them; full or closed ones are left out. */
export function slotsByDay(
  slots: readonly StoreSlotDto[],
  now: Date = new Date(),
): { date: string; slots: StoreSlotDto[] }[] {
  const days = new Map<string, StoreSlotDto[]>();
  for (const slot of slots) {
    if (slot.remaining <= 0 || new Date(slot.closesAt) <= now) continue;
    days.set(slot.date, [...(days.get(slot.date) ?? []), slot]);
  }
  return [...days].map(([date, entries]) => ({ date, slots: entries }));
}

/** Why the points typed cannot be used, or null: within the balance, in whole steps. */
export function pointsProblem(
  text: string,
  points: Pick<StoreAccountDto["points"], "balance" | "minRedeemPoints">,
): string | null {
  if (!text.trim()) return null;
  const wanted = Number(text);
  if (!Number.isSafeInteger(wanted) || wanted < 0) return "Points are a whole number";
  if (wanted > points.balance) return `You have ${points.balance} points`;
  if (points.minRedeemPoints > 0 && wanted % points.minRedeemPoints !== 0)
    return `Use points in steps of ${points.minRedeemPoints}`;
  return null;
}

/** Why paying on account is not offered, or null when it is. */
export function creditBlock(credit: StoreAccountDto["credit"]): string | null {
  if (!credit) return "For customers with a credit account at the shop";
  if (credit.onHold) return "Your account is on hold";
  if (credit.availablePaisa <= 0) return "Your credit limit is used up";
  return null;
}

/** The problems with the order from a refused checkout (422 CHECKOUT_BLOCKED). */
export function blockedProblems(
  error: unknown,
): { code: CheckoutProblem; message: string; variantId?: string }[] {
  if (!(error instanceof ApiError) || error.status !== 422) return [];
  const details = error.details as {
    problems?: { code: CheckoutProblem; message: string; variantId?: string }[];
  };
  return Array.isArray(details?.problems) ? details.problems : [];
}

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** ONL-02, ONL-11, PRC-07: one-page checkout — address, slot, payment, then the review. */
export function StoreCheckout() {
  const me = useMe();
  if (me.isPending) return <PageSkeleton rows={5} />;
  const customer = me.data?.user.type === "customer" ? (me.data.customer ?? null) : null;
  if (!customer)
    return (
      <EmptyState
        icon={LogIn}
        title="Sign in to order"
        description="Ordering needs your mobile number, so we can tell you about the delivery."
        action={
          <Button asChild>
            <Link href="/sign-in?next=/checkout">Sign in</Link>
          </Button>
        }
      />
    );
  return (
    <BranchGate>
      <Checkout contactName={customer.name} />
    </BranchGate>
  );
}

function Checkout({ contactName }: { contactName: string }) {
  const store = useStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const branch = store.branch;
  const zones = useStoreZones(branch?.id ?? null);
  const slots = useStoreSlots(branch?.id ?? null);
  const canDeliver = (branch?.zones ?? 0) > 0;
  const [form, setForm] = useState<CheckoutForm>({
    fulfilment: defaultFulfilment(branch),
    address: EMPTY_ADDRESS,
    speed: "scheduled",
    slot: "",
    paymentMethod: "cod",
    substitutionPreference: "call_me",
    couponCodes: [],
    points: "",
    note: "",
    contactName,
  });
  const [coupon, setCoupon] = useState("");
  const [orderId, setOrderId] = useState(() => uuidv7());
  const set = (patch: Partial<CheckoutForm>) => setForm((current) => ({ ...current, ...patch }));

  const account = useStoreAccount(true);
  const points = account.data?.points ?? null;
  const usesPoints = points !== null && points.enabled && points.balance >= points.minRedeemPoints;
  const creditOff = account.data ? creditBlock(account.data.credit) : null;
  const pointsError = points ? pointsProblem(form.points, points) : null;
  const problem = formProblem(form) ?? pointsError;
  const body = useMemo(() => (branch ? checkoutBody(branch.id, form) : null), [branch, form]);
  const settledBody = useDebounced(body, 400);
  const valid =
    settledBody !== null &&
    problem === null &&
    checkoutQuoteBodySchema.safeParse(settledBody).success;
  const quote = useQuery({
    queryKey: storeKeys.quote(settledBody ?? {}),
    queryFn: () => storeApi.quote(settledBody ?? {}),
    enabled: valid && store.count > 0,
    placeholderData: keepPreviousData,
  });
  const place = useMutation({
    mutationFn: () => storeApi.checkout({ id: orderId, ...body }),
    onSuccess: (order: StoreOrderDto) => {
      // The server emptied the cart with the order.
      store.clear();
      queryClient.removeQueries({ queryKey: ["store", "quote"] });
      // ONL-14: an order paid online goes straight to its pay page; the order page also links it.
      router.push(payPath(order.onlinePayment?.payUrl ?? null) ?? `/orders/${order.id}`);
    },
    onError: () => setOrderId(uuidv7()),
  });

  const areas = useMemo(
    () => [...new Set((zones.data ?? []).flatMap((zone) => zone.areas))].sort(),
    [zones.data],
  );
  const days = slotsByDay(slots.data ?? []);
  const refused = blockedProblems(place.error);
  const shown: StoreQuoteDto | undefined = quote.data;
  const speeds = speedOptions(shown?.zone ?? null);

  if (store.count === 0)
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">Checkout</h1>
        <EmptyState
          icon={ShoppingCart}
          title="Your cart is empty"
          description="Add products before checking out."
          action={
            <Button asChild>
              <Link href="/">Start shopping</Link>
            </Button>
          }
        />
      </div>
    );

  return (
    <form
      noValidate
      className="grid gap-4 lg:grid-cols-[1fr_22rem] lg:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        if (shown?.canPlace) place.mutate();
      }}
    >
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">Checkout</h1>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. How you get it</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <fieldset className="grid gap-2 sm:grid-cols-3">
              <legend className="sr-only">Delivery, pickup or courier</legend>
              {(
                [
                  {
                    value: "delivery",
                    label: "Home delivery",
                    note: canDeliver ? "To your door" : "Not offered by this shop yet",
                    off: !canDeliver,
                  },
                  {
                    value: "pickup",
                    label: "Pick up at the shop",
                    note: branch?.pickup ? (branch.address ?? branch.name) : "Not offered here",
                    off: !branch?.pickup,
                  },
                  {
                    value: "courier",
                    label: "Courier",
                    note: courierNote(branch),
                    off: !offersCourier(branch),
                  },
                ] as const
              ).map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
                    option.off && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name="fulfilment"
                    value={option.value}
                    checked={form.fulfilment === option.value}
                    disabled={option.off}
                    onChange={() => set({ fulfilment: option.value })}
                    className="mt-1 accent-primary"
                  />
                  <span className="flex flex-col">
                    <span className="font-medium">{option.label}</span>
                    <span className="text-xs text-muted-foreground">{option.note}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {form.fulfilment === "pickup" ? null : (
              <>
                <AddressSearch
                  prefix="address"
                  onPick={(place) => set({ address: placeToAddress(form.address, place) })}
                />
                <AddressFields
                  prefix="address"
                  value={form.address}
                  onChange={(address) => set({ address })}
                  problem={() => undefined}
                  areas={form.fulfilment === "delivery" ? areas : []}
                />
              </>
            )}
            <Field id="contact-name" label="Name for the order">
              <Input
                id="contact-name"
                autoComplete="name"
                value={form.contactName}
                onChange={(event) => set({ contactName: event.target.value })}
              />
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">If something runs out</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {SUBSTITUTION_PREFERENCES.map((value) => (
                  <label
                    key={value}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
                  >
                    <input
                      type="radio"
                      name="substitution"
                      value={value}
                      checked={form.substitutionPreference === value}
                      onChange={() => set({ substitutionPreference: value })}
                      className="mt-1 accent-primary"
                    />
                    <span className="flex flex-col">
                      <span className="font-medium">{SUBSTITUTION_PREFERENCE_LABELS[value]}</span>
                      <span className="text-xs text-muted-foreground">
                        {SUBSTITUTION_NOTES[value]}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                You can choose differently for a product in the cart.
              </p>
            </fieldset>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. When</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {form.fulfilment === "delivery" && speeds.length > 1 ? (
              <fieldset className="grid gap-2 sm:grid-cols-3">
                <legend className="mb-1 text-sm font-medium">How fast</legend>
                {speeds.map((option) => (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
                  >
                    <input
                      type="radio"
                      name="speed"
                      value={option.value}
                      checked={form.speed === option.value}
                      onChange={() => set({ speed: option.value })}
                      className="mt-1 accent-primary"
                    />
                    <span className="flex flex-col">
                      <span className="font-medium">{option.label}</span>
                      <span className="text-xs text-muted-foreground">{option.note}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : null}
            {form.fulfilment === "courier" ? (
              <p className="text-sm text-muted-foreground">
                The courier collects the parcel once it is packed and brings it in a few days. You
                can follow it from your order page.
              </p>
            ) : null}
            {!takesSlot(form) ? null : slots.isPending ? (
              <PageSkeleton rows={2} />
            ) : days.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {(slots.data ?? []).length === 0
                  ? "This shop has no fixed times: we bring it as soon as it is ready."
                  : "Every time for the next days is full or closed. Please try again later."}
              </p>
            ) : (
              <fieldset className="flex flex-col gap-3">
                <legend className="sr-only">Delivery time</legend>
                {days.map((day) => (
                  <div key={day.date} className="flex flex-col gap-2">
                    <span className="text-sm font-medium">{formatDate(day.date)}</span>
                    <div className="flex flex-wrap gap-2">
                      {day.slots.map((slot) => (
                        <label
                          key={slotKey(slot)}
                          className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
                        >
                          <input
                            type="radio"
                            name="slot"
                            value={slotKey(slot)}
                            checked={form.slot === slotKey(slot)}
                            onChange={() => set({ slot: slotKey(slot) })}
                            className="accent-primary"
                          />
                          {slot.startTime}–{slot.endTime}
                          {slot.remaining <= 3 ? (
                            <span className="text-xs text-warning-strong">
                              {slot.remaining} left
                            </span>
                          ) : null}
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </fieldset>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">3. Payment</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="sr-only">How you pay</legend>
              {[
                form.fulfilment === "pickup"
                  ? {
                      value: "cod" as const,
                      label: "Pay at the shop",
                      note: "Cash when you collect",
                    }
                  : {
                      value: "cod" as const,
                      label: "Cash on delivery",
                      note: "Pay when it arrives",
                    },
                {
                  value: "credit" as const,
                  label: "On my account (baki)",
                  note:
                    creditOff ??
                    (account.data?.credit
                      ? `${formatBDT(paisa(account.data.credit.availablePaisa))} available`
                      : "For approved customers"),
                  off: creditOff !== null,
                },
                {
                  value: "online" as const,
                  label: "Pay online now",
                  note: "bKash, Nagad or card, right after you place the order",
                },
              ].map((option) => (
                <label
                  key={option.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
                    "off" in option && option.off && "cursor-not-allowed opacity-60",
                  )}
                >
                  <input
                    type="radio"
                    name="payment"
                    value={option.value}
                    disabled={"off" in option && option.off}
                    checked={form.paymentMethod === option.value}
                    onChange={() => set({ paymentMethod: option.value })}
                    className="mt-1 accent-primary"
                  />
                  <span className="flex flex-col">
                    <span className="font-medium">{option.label}</span>
                    <span className="text-xs text-muted-foreground">{option.note}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="coupon" className="text-sm font-medium">
                  Coupon code
                </label>
                <div className="flex gap-2">
                  <Input
                    id="coupon"
                    autoCapitalize="characters"
                    value={coupon}
                    onChange={(event) => setCoupon(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      const code = coupon.trim().toUpperCase();
                      if (code && !form.couponCodes.includes(code) && form.couponCodes.length < 5)
                        set({ couponCodes: [...form.couponCodes, code] });
                      setCoupon("");
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!coupon.trim() || form.couponCodes.length >= 5}
                    onClick={() => {
                      const code = coupon.trim().toUpperCase();
                      if (!form.couponCodes.includes(code))
                        set({ couponCodes: [...form.couponCodes, code] });
                      setCoupon("");
                    }}
                  >
                    Apply
                  </Button>
                </div>
                {form.couponCodes.length > 0 ? (
                  <ul className="flex flex-wrap gap-2" aria-label="Coupons">
                    {form.couponCodes.map((code) => (
                      <li
                        key={code}
                        className="flex items-center gap-1 rounded-full border bg-muted px-2 py-0.5 font-mono text-xs"
                      >
                        {code}
                        <button
                          type="button"
                          aria-label={`Remove coupon ${code}`}
                          className="rounded-full p-0.5 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                          onClick={() =>
                            set({ couponCodes: form.couponCodes.filter((entry) => entry !== code) })
                          }
                        >
                          <X className="size-3" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              {usesPoints && points ? (
                <Field
                  id="points"
                  label="Points to use (optional)"
                  hint={`You have ${points.balance} points; use them ${points.minRedeemPoints} at a time.`}
                  error={pointsError ?? undefined}
                >
                  <Input
                    id="points"
                    inputMode="numeric"
                    value={form.points}
                    onChange={(event) => set({ points: event.target.value.replace(/\D/g, "") })}
                  />
                </Field>
              ) : null}
            </div>
            <Field id="note" label="Note for the shop (optional)">
              <Textarea
                id="note"
                rows={2}
                maxLength={300}
                value={form.note}
                onChange={(event) => set({ note: event.target.value })}
              />
            </Field>
          </CardContent>
        </Card>
      </div>

      <Card className="lg:sticky lg:top-20">
        <CardHeader>
          <CardTitle className="text-base">4. Review</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {problem ? (
            <p className="text-sm text-muted-foreground">{problem} to see your total.</p>
          ) : quote.isPending && !shown ? (
            <PageSkeleton rows={3} />
          ) : quote.isError && !shown ? (
            <FormError message={quote.error.message} />
          ) : shown ? (
            <Review
              quote={shown}
              refreshing={quote.isFetching}
              fulfilment={form.fulfilment}
              onCourier={offersCourier(branch) ? () => set({ fulfilment: "courier" }) : null}
              onInstead={[
                ...(canDeliver
                  ? [
                      {
                        label: "Deliver it home instead",
                        go: () => set({ fulfilment: "delivery" }),
                      },
                    ]
                  : []),
                ...(branch?.pickup
                  ? [{ label: "Pick it up instead", go: () => set({ fulfilment: "pickup" }) }]
                  : []),
              ]}
            />
          ) : null}
          {refused.length > 0 ? (
            <Alert tone="destructive" title="The order could not be placed">
              <ul className="list-disc pl-4">
                {refused.map((entry) => (
                  <li key={`${entry.code}-${entry.message}`}>{entry.message}</li>
                ))}
              </ul>
            </Alert>
          ) : place.error ? (
            <FormError message={place.error.message} />
          ) : null}
          <Button
            type="submit"
            size="lg"
            disabled={!shown?.canPlace || problem !== null || place.isPending || quote.isFetching}
            aria-busy={place.isPending}
          >
            <CheckCircle2 aria-hidden />
            {place.isPending ? "Placing your order…" : "Place order"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Placing the order accepts the shop&apos;s{" "}
            <Link href="/policies" className="underline hover:text-foreground">
              return, refund and delivery terms
            </Link>
            .
          </p>
          <Button variant="ghost" asChild>
            <Link href="/cart">Back to the cart</Link>
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}

function Review({
  quote,
  refreshing,
  fulfilment,
  onCourier,
  onInstead,
}: {
  quote: StoreQuoteDto;
  refreshing: boolean;
  fulfilment: OrderFulfilment;
  /** ONL-18: the address is outside the delivery areas; send it by courier instead (if one ships). */
  onCourier: (() => void) | null;
  /** CAT-23: the other ways to get an order a courier will not carry. */
  onInstead: readonly { label: string; go: () => void }[];
}) {
  const pickup = fulfilment === "pickup";
  const notByCourier = courierUnsafeLines(quote.problems);
  const outsideZones =
    fulfilment === "delivery" && quote.problems.some((entry) => entry.code === "zone_not_served");
  const rows: [string, number, boolean][] = [
    ["Items", quote.subtotalPaisa, false],
    ["Offers and coupons", quote.discountPaisa, true],
    ...(pickup
      ? []
      : ([
          [
            fulfilment === "courier"
              ? "Courier delivery"
              : deliveryLabel(quote.deliveryVatPaisa, quote.deliveryVatRateBp),
            quote.deliveryFeePaisa,
            false,
          ],
        ] as [string, number, boolean][])),
    ["Points", quote.pointsValuePaisa, true],
  ];
  return (
    <div className={cn("flex flex-col gap-3", refreshing && "opacity-70")} aria-busy={refreshing}>
      {quote.problems.length > 0 ? (
        <Alert tone="warning" title="Before you order">
          <ul className="list-disc pl-4">
            {quote.problems.map((entry) => (
              <li key={`${entry.code}-${entry.variantId ?? ""}`}>{entry.message}</li>
            ))}
          </ul>
          {notByCourier.size > 0 && onInstead.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {onInstead.map((option) => (
                <Button
                  key={option.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={option.go}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          ) : null}
          {outsideZones && onCourier ? (
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onCourier}>
              Send it by courier instead
            </Button>
          ) : null}
        </Alert>
      ) : null}
      <ul className="flex flex-col gap-1 text-sm">
        {quote.lines.map((line) => (
          <li key={line.variantId} className="flex justify-between gap-2">
            <span className="flex min-w-0 flex-col items-start gap-1">
              <span className="break-words text-muted-foreground">{line.name}</span>
              {notByCourier.has(line.variantId) ? (
                <Badge tone="warning">Not by courier</Badge>
              ) : null}
            </span>
            <span className="tabular-nums">
              <Money value={paisa(line.netPaisa)} />
            </span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-1 border-t pt-3 text-sm">
        {rows
          .filter(([, amount, discount]) => !discount || amount > 0)
          .map(([label, amount, discount]) => (
            <div key={label} className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className={cn("tabular-nums", discount && "text-success-strong")}>
                {discount ? "−" : ""}
                <Money value={paisa(amount)} />
              </dd>
            </div>
          ))}
        <div className="flex justify-between gap-2 border-t pt-2 text-base font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">
            <Money value={paisa(quote.totalPaisa)} />
          </dd>
        </div>
        <div className="flex justify-between gap-2 text-xs text-muted-foreground">
          <dt>VAT included</dt>
          <dd className="tabular-nums">
            <Money value={paisa(quote.vatPaisa)} />
          </dd>
        </div>
      </dl>
      {quote.etaAt ? (
        <p className="text-sm">
          {pickup ? "Ready by" : "Expected by"} {formatEta(quote.etaAt)}
        </p>
      ) : null}
      {quote.pointsEarned > 0 ? (
        <p className="text-xs text-muted-foreground">
          You earn {quote.pointsEarned} point{quote.pointsEarned === 1 ? "" : "s"} with this order.
        </p>
      ) : null}
    </div>
  );
}
