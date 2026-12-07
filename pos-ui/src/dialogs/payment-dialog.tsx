import {
  formatBDT,
  giftCardCodeSchema,
  paisa,
  PAYMENT_METHOD_LABELS,
  uuidv7,
  type CartPayment,
  type PaymentMethod,
  type SaleBuyer,
} from "@supershop/shared";
import { Banknote, CreditCard, Gift, Smartphone, Trash2, Wallet } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { PayTo } from "../display";
import { buyerThresholdOf } from "../buyer-model";
import type { PaidBill } from "../offline";
import {
  cashDue,
  giftCardAmount,
  giftCardProblem,
  methodOptions,
  quickCashAmounts,
  referenceLabel,
  referenceMissing,
  referenceText,
} from "../payment-model";
import { PosDataError } from "../data-source";
import { errorText, type PosController } from "../use-pos";
import { takaOf } from "../ui/amount";
import { PosButton } from "../ui/button";
import { cn } from "../ui/cn";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";
import { PosMoney } from "../ui/money";
import { ApprovalDialog } from "./approval-dialog";
import { BuyerDialog } from "./buyer-dialog";

const ICONS: Partial<Record<PaymentMethod, typeof Banknote>> = {
  cash: Banknote,
  bkash: Smartphone,
  nagad: Smartphone,
  rocket: Smartphone,
  card: CreditCard,
  credit: Wallet,
  gift_card: Gift,
};

/**
 * Taking payment (POS-05, 06, 15, 16): method buttons, quick cash, split payments, the change
 * in large type. The engine works out rounding, change and what is still due.
 */
function PaymentDialogBody({
  pos,
  open,
  onOpenChange,
  onPaid,
  onQuote,
}: {
  pos: PosController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaid: (bill: PaidBill) => void;
  /** Paid so far, change due and where to pay, for the customer display (CFD-01, CFD-04). */
  onQuote?: (paying: { paid: number; change: number; payTo: PayTo | null }) => void;
}) {
  const [payments, setPayments] = useState<CartPayment[]>([]);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [cardBin, setCardBin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creditApproval, setCreditApproval] = useState(false);
  /** POS-23: a gift card number is being checked with the server. */
  const [checkingCard, setCheckingCard] = useState(false);
  /** POS-32: the server asked for the buyer; holds the threshold it named. */
  const [buyerNeeded, setBuyerNeeded] = useState<{ thresholdPaisa: number | null } | null>(null);

  const rules = pos.catalogDto?.rules;
  const options = useMemo(
    () =>
      rules
        ? methodOptions(pos.cart.customer, rules, pos.catalogDto?.payments?.enabledMethods ?? null)
        : [],
    [pos.cart.customer, pos.catalogDto?.payments?.enabledMethods, rules],
  );
  const quote = useMemo(() => pos.quote(payments), [payments, pos]);
  const totals = quote?.totals;
  const due = totals ? totals.balanceDuePaisa : 0;
  // Until some cash is taken, what is left to pay in cash is the cash total (rounded to the
  // taka, docs/07 §5) less what other methods already cover; after that the engine's own
  // balance already includes the rounding.
  const dueIfCash =
    totals && !payments.some((payment) => payment.method === "cash")
      ? cashDue(totals.cashTotalPaisa, totals.paidPaisa)
      : due;
  const shownDue = method === "cash" ? dueIfCash : due;
  const option = options.find((entry) => entry.method === method);
  const paymentIssues = (quote?.issues ?? []).filter(
    (issue) => issue.severity === "error" && !issue.lineId && issue.code !== "COUPON_INVALID",
  );

  /** POS-23: the card is checked with the server first; with no amount typed, what is due. */
  const addGiftCard = async (value: number | null) => {
    const parsed = giftCardCodeSchema.safeParse(reference);
    if (!parsed.success) return setError(referenceMissing("gift_card"));
    const code = parsed.data;
    if (payments.some((payment) => payment.method === "gift_card" && payment.reference === code))
      return setError("This card is already on the bill");
    const typed = value ?? (amount.trim() === "" ? null : takaOf(amount));
    if (typed !== null && typed <= 0) return setError("Enter the amount");
    setCheckingCard(true);
    try {
      const card = await pos.source.giftCardBalance(code);
      const paid = typed ?? giftCardAmount(card, due);
      const problem = giftCardProblem(card, paid);
      if (problem) {
        setError(problem);
        // Offer what the card holds; the rest goes on another method.
        if (card.status === "active" && card.balancePaisa > 0)
          setAmount(formatBDT(paisa(card.balancePaisa), { symbol: false }).replace(/,/g, ""));
        return;
      }
      if (paid <= 0) return setError("Nothing is left to pay");
      setPayments((current) => [
        ...current,
        { id: uuidv7(), method: "gift_card", amountPaisa: paid, reference: code, cardBin: null },
      ]);
      setAmount("");
      setReference("");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setCheckingCard(false);
    }
  };

  const add = (value: number | null) => {
    setError(null);
    if (!option || option.unavailable) return setError(option?.unavailable ?? "Choose a method");
    if (method === "gift_card") return void addGiftCard(value);
    if (method === "points") {
      const points = Number(amount.trim());
      if (!Number.isSafeInteger(points) || points <= 0) return setError("Enter the points to use");
      setPayments((current) => [...current, { id: uuidv7(), method: "points", points }]);
    } else {
      const paid = value ?? takaOf(amount);
      if (paid === null || paid <= 0) return setError("Enter the amount");
      if (option.needsReference && reference.trim() === "")
        return setError(referenceMissing(method));
      if (method === "card" && cardBin !== "" && !/^\d{4,8}$/.test(cardBin))
        return setError("Only the first 4 to 8 card digits");
      setPayments((current) => [
        ...current,
        {
          id: uuidv7(),
          method,
          amountPaisa: paid,
          reference: reference.trim() || null,
          cardBin: method === "card" && cardBin ? cardBin : null,
        },
      ]);
    }
    setAmount("");
    setReference("");
    setCardBin("");
  };

  const complete = async (list: CartPayment[], buyer?: SaleBuyer) => {
    setError(null);
    try {
      const sale = await pos.pay(list, buyer ? { buyer } : {});
      onPaid(sale);
    } catch (failure) {
      if (failure instanceof PosDataError && failure.rule === "BUYER_DETAILS_REQUIRED") {
        setError(failure.message);
        setBuyerNeeded({ thresholdPaisa: buyerThresholdOf(failure.details) });
        return;
      }
      if (
        failure instanceof PosDataError &&
        (failure.rule === "CREDIT_LIMIT" || failure.rule === "CREDIT_OVERDUE")
      ) {
        setError(failure.message);
        setCreditApproval(true);
        return;
      }
      setError(errorText(failure));
    }
  };

  const paidEnough = Boolean(quote?.status.fullyPaid) && payments.length > 0;
  const paidSoFar = totals?.paidPaisa ?? 0;
  const changeDue = totals?.changePaisa ?? 0;
  const account =
    (pos.catalogDto?.payments?.accounts ?? []).find((entry) => entry.method === method) ?? null;
  const qr =
    (pos.catalogDto?.payments?.qrImages ?? []).find((entry) => entry.method === method) ?? null;
  const payToKey =
    account || qr
      ? JSON.stringify({
          method: PAYMENT_METHOD_LABELS[method],
          label: account?.label ?? PAYMENT_METHOD_LABELS[method],
          number: account?.number ?? null,
          qrUrl: qr?.url ?? null,
        })
      : "";
  useEffect(() => {
    onQuote?.({
      paid: paidSoFar,
      change: changeDue,
      payTo: payToKey ? (JSON.parse(payToKey) as PayTo) : null,
    });
  }, [changeDue, onQuote, paidSoFar, payToKey]);

  return (
    <>
      <PosDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Take payment"
        className="max-w-3xl"
        footer={
          <>
            <PosButton size="lg" onClick={() => onOpenChange(false)} disabled={pos.paying}>
              Back to the bill
            </PosButton>
            <PosButton
              size="lg"
              variant="primary"
              shortcut="F12"
              disabled={!paidEnough || pos.paying}
              aria-busy={pos.paying}
              onClick={() => void complete(payments)}
            >
              {pos.paying ? "Saving…" : "Complete sale"}
            </PosButton>
          </>
        }
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById("pos-pay-amount")?.focus();
        }}
      >
        <div
          className="grid gap-4 md:grid-cols-[1fr_16rem]"
          onKeyDown={(event) => {
            if (event.key === "F12") {
              event.preventDefault();
              if (paidEnough) void complete(payments);
            }
          }}
        >
          <div className="flex flex-col gap-4">
            <div
              className="grid grid-cols-3 gap-2 sm:grid-cols-5"
              role="radiogroup"
              aria-label="Payment method"
            >
              {options.map((entry) => {
                const Icon = ICONS[entry.method] ?? Wallet;
                return (
                  <button
                    key={entry.method}
                    type="button"
                    role="radio"
                    aria-checked={method === entry.method}
                    disabled={entry.unavailable !== null}
                    title={entry.unavailable ?? undefined}
                    onClick={() => {
                      setMethod(entry.method);
                      setError(null);
                    }}
                    className={cn(
                      "flex h-16 flex-col items-center justify-center gap-1 rounded-md border text-sm font-medium disabled:opacity-40",
                      method === entry.method
                        ? "border-primary bg-primary/10 text-primary"
                        : "hover:bg-accent",
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                    {entry.label}
                  </button>
                );
              })}
            </div>
            <form
              noValidate
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (amount.trim() === "" && payments.length > 0 && paidEnough)
                  void complete(payments);
                else add(null);
              }}
            >
              <div className="flex gap-2">
                <PosField
                  id="pos-pay-amount"
                  label={
                    method === "points"
                      ? "Points to use"
                      : `${PAYMENT_METHOD_LABELS[method]} amount`
                  }
                  className="flex-1"
                  hint={
                    method === "points" && pos.cart.customer && rules?.loyalty
                      ? `${pos.cart.customer.pricing.pointsBalance ?? 0} points; 1 point = ${formatBDT(paisa(rules.loyalty.redeemValuePaisa))}`
                      : method === "credit" &&
                          pos.cart.customer?.pricing.creditAvailablePaisa != null
                        ? `Credit available ${formatBDT(paisa(pos.cart.customer.pricing.creditAvailablePaisa))}`
                        : method === "store_credit" && pos.cart.customer
                          ? `Store credit ${formatBDT(paisa(pos.cart.customer.storeCreditPaisa))}`
                          : undefined
                  }
                >
                  <PosInput
                    id="pos-pay-amount"
                    inputMode="decimal"
                    autoComplete="off"
                    value={amount}
                    placeholder={
                      method === "points" ? "Points" : formatBDT(paisa(shownDue), { symbol: false })
                    }
                    onChange={(event) => setAmount(event.target.value)}
                    className="h-14 text-right text-2xl tabular-nums"
                  />
                </PosField>
              </div>
              {account ? (
                <PosAlert tone="info">
                  Customer pays to {account.label}:{" "}
                  <span className="font-mono font-semibold">{account.number}</span>
                </PosAlert>
              ) : null}
              {option?.needsReference ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <PosField
                    id="pos-pay-reference"
                    label={referenceLabel(method)}
                    hint={
                      method === "gift_card"
                        ? "Scan the card or type its 16 digits; its balance is checked."
                        : undefined
                    }
                  >
                    <PosInput
                      id="pos-pay-reference"
                      autoComplete="off"
                      inputMode={method === "gift_card" ? "numeric" : undefined}
                      maxLength={method === "gift_card" ? 24 : 60}
                      value={reference}
                      onChange={(event) => setReference(event.target.value)}
                      className="font-mono"
                    />
                  </PosField>
                  {method === "card" ? (
                    <PosField id="pos-pay-bin" label="First card digits (offers)">
                      <PosInput
                        id="pos-pay-bin"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={8}
                        value={cardBin}
                        onChange={(event) => setCardBin(event.target.value.replace(/\D/g, ""))}
                        className="font-mono"
                      />
                    </PosField>
                  ) : null}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {method === "cash" ? (
                  quickCashAmounts(dueIfCash).map((value, index) => (
                    <PosButton key={value} size="lg" onClick={() => add(value)}>
                      {index === 0 ? "Exact " : ""}
                      {formatBDT(paisa(value))}
                    </PosButton>
                  ))
                ) : method !== "points" && due > 0 ? (
                  <PosButton
                    size="lg"
                    onClick={() =>
                      setAmount(formatBDT(paisa(due), { symbol: false }).replace(/,/g, ""))
                    }
                  >
                    Fill {formatBDT(paisa(due))}
                  </PosButton>
                ) : null}
                <PosButton
                  size="lg"
                  variant="secondary"
                  type="submit"
                  disabled={checkingCard}
                  aria-busy={checkingCard}
                >
                  {checkingCard ? "Checking the card…" : "Add payment"}
                </PosButton>
              </div>
            </form>
            {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
            {paymentIssues.map((issue) => (
              <PosAlert key={`${issue.code}-${issue.message}`} tone="destructive">
                {issue.message}
              </PosAlert>
            ))}
          </div>
          <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4">
            <div className="flex flex-col">
              <span className="text-sm text-muted-foreground">
                {payments.length > 0 ? "Still to pay" : "To pay"}
              </span>
              <PosMoney value={shownDue} className="text-4xl font-bold" />
              {totals && totals.roundingPaisa !== 0 ? (
                <span className="text-xs text-muted-foreground">
                  incl. cash rounding <PosMoney value={totals.roundingPaisa} />
                </span>
              ) : null}
            </div>
            {payments.length > 0 ? (
              <ul
                className="flex flex-col divide-y rounded-md border bg-background"
                aria-label="Payments"
              >
                {payments.map((payment, index) => (
                  <li
                    key={payment.id ?? index}
                    className="flex items-center justify-between gap-2 py-1 pr-1 pl-3 text-sm"
                  >
                    <span className="min-w-0 truncate">
                      {PAYMENT_METHOD_LABELS[payment.method]}
                      {payment.method !== "points" && payment.reference ? (
                        <span className="ml-1 font-mono text-xs text-muted-foreground">
                          {referenceText(payment.method, payment.reference)}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-1">
                      {payment.method === "points" ? (
                        <span className="tabular-nums">{payment.points} pts</span>
                      ) : (
                        <PosMoney value={payment.amountPaisa} />
                      )}
                      <PosButton
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${PAYMENT_METHOD_LABELS[payment.method]} payment`}
                        onClick={() =>
                          setPayments((current) => current.filter((_, at) => at !== index))
                        }
                      >
                        <Trash2 aria-hidden />
                      </PosButton>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {totals && totals.changePaisa > 0 ? (
              <div className="rounded-md bg-success-soft p-3 text-success-strong">
                <span className="text-sm font-medium">Change</span>
                <PosMoney value={totals.changePaisa} className="block text-4xl font-bold" />
              </div>
            ) : null}
            {totals && totals.creditPaisa > 0 ? (
              <p className="text-sm">
                On credit <PosMoney value={totals.creditPaisa} className="font-medium" />
              </p>
            ) : null}
          </div>
        </div>
      </PosDialog>
      <ApprovalDialog
        source={pos.source}
        open={creditApproval}
        onOpenChange={setCreditApproval}
        type="credit_limit"
        title="Approve credit over the limit"
        description="The customer is over their credit limit or has an overdue bill. A manager may allow this sale on credit."
        details={{
          customerId: pos.cart.customer?.id ?? null,
          creditPaisa: totals?.creditPaisa ?? 0,
        }}
        onApproved={async (approval) => {
          const approved = payments.map((payment) =>
            payment.method === "credit" ? { ...payment, approvalId: approval.id } : payment,
          );
          setPayments(approved);
          await complete(approved);
        }}
      />
      <BuyerDialog
        pos={pos}
        open={buyerNeeded !== null}
        onOpenChange={(next) => {
          if (!next) setBuyerNeeded(null);
        }}
        thresholdPaisa={buyerNeeded?.thresholdPaisa ?? null}
        onSaved={(buyer) => void complete(payments, buyer)}
      />
    </>
  );
}

/** Mounted only while open, so every opening starts from a clean form. */
export function PaymentDialog(props: Parameters<typeof PaymentDialogBody>[0]) {
  return props.open ? <PaymentDialogBody {...props} /> : null;
}
