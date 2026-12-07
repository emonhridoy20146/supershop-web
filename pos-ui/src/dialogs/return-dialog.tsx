import {
  formatQty,
  milliQty,
  normalizeScannedCode,
  PAYMENT_METHOD_LABELS,
  returnableMilli,
  uuidv7,
  type PaymentMethod,
  type RefundChannelValue,
  type SaleDto,
  type SaleReturnDto,
} from "@supershop/shared";
import { useState } from "react";
import type { PosDevices } from "../devices";
import { PosDataError } from "../data-source";
import { returnLinesOf, returnValue, type ReturnLineState } from "../returns-model";
import { errorText, type PosController } from "../use-pos";
import { qtyOf } from "../ui/amount";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";
import { PosMoney } from "../ui/money";
import { PosSelect } from "../ui/select";
import { ApprovalDialog } from "./approval-dialog";

/** Where a refund went, as the cashier says it. */
const REFUND_TO: Readonly<Record<string, string>> = {
  cash: "Cash back",
  store_credit: "Store credit",
  original_method: "Send back by the same method",
  cod: "Off the cash to collect",
  // POS-23: what a gift card paid goes back onto the same card.
  gift_card: "Back onto the gift card",
};

const CHOOSABLE: readonly PaymentMethod[] = [
  "bkash",
  "nagad",
  "rocket",
  "card",
  "bangla_qr",
  "bank",
];

/**
 * F9: a return against the original invoice (POS-09) — scan the receipt's barcode, choose what
 * comes back, refund. Late returns need a manager's approval.
 */
function ReturnDialogBody({
  pos,
  devices,
  open,
  onOpenChange,
}: {
  pos: PosController;
  devices: PosDevices;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [invoice, setInvoice] = useState("");
  const [sale, setSale] = useState<SaleDto | null>(null);
  const [id] = useState(() => uuidv7());
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [damaged, setDamaged] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  /** "" = the branch's usual way; another way needs a manager's approval (D-159). */
  const [refundTo, setRefundTo] = useState<RefundChannelValue | "">("");
  const [usualWay, setUsualWay] = useState<RefundChannelValue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [late, setLate] = useState(false);
  const [done, setDone] = useState<SaleReturnDto | null>(null);
  const [serialTexts, setSerialTexts] = useState<Record<string, string>>({});
  const tracked = (variantId: string) =>
    Boolean(pos.catalog?.byVariant.get(variantId)?.trackSerial);

  const find = async () => {
    const code = normalizeScannedCode(invoice).toUpperCase();
    if (!code) return;
    setPending(true);
    setError(null);
    try {
      const found = await pos.source.findSale(code);
      if (!found) setError(`No sale ${code} was found`);
      else if (found.status === "voided")
        setError(`${found.invoiceNo} was voided; nothing to return`);
      else setSale(found);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  const state: Record<string, ReturnLineState> = Object.fromEntries(
    (sale?.lines ?? []).map((line) => [
      line.id,
      {
        qty: texts[line.id] ? qtyOf(texts[line.id] ?? "") : null,
        restock: !damaged[line.id],
        serials: serialTexts[line.id] ?? "",
      },
    ]),
  );
  const value = sale ? returnValue(sale.lines, state) : null;

  const submit = async (approvalId: string | null) => {
    if (!sale) return;
    const { lines, errors } = returnLinesOf(sale.lines, state, tracked);
    setLineErrors(errors);
    if (Object.keys(errors).length > 0) return;
    if (lines.length === 0) return setError("Enter how much of at least one item comes back");
    if (reason.trim() === "") return setError("Say why the goods came back");
    setPending(true);
    setError(null);
    try {
      const saved = await pos.source.createReturn(sale.id, {
        id,
        lines,
        reason: reason.trim(),
        ...(refundTo ? { nonCashRefundTo: refundTo } : {}),
        approvalId,
      });
      if (saved.refunds.some((refund) => refund.to === "cash" && refund.amountPaisa > 0)) {
        await devices.openDrawer();
      }
      setDone(saved);
    } catch (failure) {
      if (failure instanceof PosDataError && failure.rule === "RETURN_WINDOW") {
        setLate(true);
        return;
      }
      if (failure instanceof PosDataError && failure.rule === "APPROVAL_REQUIRED" && !approvalId) {
        const details = failure.details as { defaultChannel?: RefundChannelValue } | null;
        setUsualWay(details?.defaultChannel ?? "cash");
        setLate(true);
        return;
      }
      if (approvalId) throw failure;
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  const cashOut = done
    ? done.refunds.filter((refund) => refund.to === "cash").map((refund) => refund.amountPaisa)
    : [];

  return (
    <>
      <PosDialog
        open={open}
        onOpenChange={onOpenChange}
        title={done ? `Return ${done.number}` : sale ? `Return from ${sale.invoiceNo}` : "Return"}
        description={
          done
            ? "Recorded. Give the customer what is shown below."
            : sale
              ? `Sold ${new Date(sale.soldAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })} · ${sale.customer?.name ?? "walk-in"}`
              : "Scan the barcode on the customer's receipt, or type the invoice number."
        }
        className="max-w-2xl"
        footer={
          done ? (
            <PosButton variant="primary" size="lg" onClick={() => onOpenChange(false)}>
              Done
            </PosButton>
          ) : sale ? (
            <>
              <PosButton onClick={() => onOpenChange(false)}>Cancel</PosButton>
              <PosButton
                variant="primary"
                onClick={() => void submit(null)}
                disabled={pending}
                aria-busy={pending}
              >
                Take back and refund
              </PosButton>
            </>
          ) : undefined
        }
      >
        {done ? (
          <div className="flex flex-col gap-2">
            {done.refunds.map((refund, index) => (
              <div
                key={`${refund.againstMethod}-${index}`}
                className="flex justify-between text-lg"
              >
                <span>
                  {REFUND_TO[refund.to] ?? refund.to} for{" "}
                  {PAYMENT_METHOD_LABELS[refund.againstMethod]}
                </span>
                <PosMoney value={refund.amountPaisa} className="font-semibold" />
              </div>
            ))}
            {done.rewardDeductionPaisa ? (
              <div className="flex justify-between">
                <span>
                  {done.rewardDeductionPaisa > 0
                    ? "Free item kept: its value is taken off"
                    : "Free item back too: its value is given back"}
                </span>
                <PosMoney value={-done.rewardDeductionPaisa} />
              </div>
            ) : null}
            {done.refunds.some((refund) => refund.to === "original_method") ? (
              <PosAlert tone="info">
                Send the money marked &quot;same method&quot; back from the merchant account and
                keep the transaction ID.
              </PosAlert>
            ) : null}
            {done.creditReducedPaisa > 0 ? (
              <div className="flex justify-between">
                <span>Taken off their credit (baki)</span>
                <PosMoney value={done.creditReducedPaisa} />
              </div>
            ) : null}
            {cashOut.length > 0 ? (
              <PosAlert tone="success">Hand over the cash from the drawer.</PosAlert>
            ) : null}
          </div>
        ) : !sale ? (
          <form
            noValidate
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void find();
            }}
          >
            <PosInput
              aria-label="Invoice number"
              autoFocus
              autoComplete="off"
              placeholder="B49-01-2611-000123"
              value={invoice}
              onChange={(event) => setInvoice(event.target.value)}
              className="h-14 font-mono text-lg uppercase"
            />
            <PosButton
              size="lg"
              variant="primary"
              type="submit"
              disabled={pending}
              aria-busy={pending}
            >
              Find
            </PosButton>
          </form>
        ) : (
          <>
            <ul className="flex max-h-80 flex-col divide-y overflow-y-auto rounded-md border">
              {sale.lines
                .filter((line) => returnableMilli(line, line.returnedMilli) > 0)
                .map((line) => (
                  <li
                    key={line.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2 pl-3"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{line.variant.name}</span>
                      <span className="text-xs text-muted-foreground">
                        Sold {formatQty(milliQty(line.qtyMilli))} at{" "}
                        <PosMoney value={line.unitPricePaisa} />
                        {line.returnedMilli > 0
                          ? ` · ${formatQty(milliQty(line.returnedMilli))} back already`
                          : ""}
                      </span>
                      {lineErrors[line.id] ? (
                        <span role="alert" className="text-xs font-medium text-destructive-strong">
                          {lineErrors[line.id]}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-3">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-5 accent-destructive"
                          checked={Boolean(damaged[line.id])}
                          onChange={(event) =>
                            setDamaged((current) => ({
                              ...current,
                              [line.id]: event.target.checked,
                            }))
                          }
                        />
                        Damaged
                      </label>
                      <PosInput
                        aria-label={`Quantity of ${line.variant.name} coming back`}
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder={formatQty(milliQty(returnableMilli(line, line.returnedMilli)))}
                        value={texts[line.id] ?? ""}
                        onChange={(event) =>
                          setTexts((current) => ({ ...current, [line.id]: event.target.value }))
                        }
                        className="w-24 text-right tabular-nums"
                      />
                    </span>
                    {tracked(line.variant.id) ? (
                      <PosInput
                        aria-label={`Serials of ${line.variant.name} coming back`}
                        placeholder="Serial / IMEI of each piece, scan one after another"
                        autoComplete="off"
                        className="w-full font-mono uppercase"
                        value={serialTexts[line.id] ?? ""}
                        onChange={(event) =>
                          setSerialTexts((current) => ({
                            ...current,
                            [line.id]: event.target.value,
                          }))
                        }
                        onKeyDown={(event) => {
                          // A scanner's Enter separates serials instead of sending the form.
                          if (event.key === "Enter") {
                            event.preventDefault();
                            setSerialTexts((current) => ({
                              ...current,
                              [line.id]: `${(current[line.id] ?? "").trim()} `,
                            }));
                          }
                        }}
                      />
                    ) : null}
                  </li>
                ))}
            </ul>
            <PosField id="pos-return-reason" label="Reason">
              <PosInput
                id="pos-return-reason"
                value={reason}
                maxLength={300}
                onChange={(event) => setReason(event.target.value)}
              />
            </PosField>
            {sale.payments.some((payment) => CHOOSABLE.includes(payment.method)) ? (
              <PosField id="pos-return-refund" label="Wallet, card or bank money goes back as">
                <PosSelect
                  id="pos-return-refund"
                  value={refundTo}
                  onChange={(event) => setRefundTo(event.target.value as RefundChannelValue | "")}
                >
                  <option value="">As this branch refunds them</option>
                  <option value="cash">Cash from the drawer</option>
                  {sale.customer ? <option value="store_credit">Store credit</option> : null}
                  <option value="original_method">Back by the same method</option>
                </PosSelect>
              </PosField>
            ) : null}
            {value ? (
              <p className="text-right text-lg">
                Value of the items <PosMoney value={value.amountPaisa} className="font-semibold" />
              </p>
            ) : null}
          </>
        )}
        {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
      </PosDialog>
      <ApprovalDialog
        source={pos.source}
        open={late}
        onOpenChange={setLate}
        type={refundTo ? "return" : "return_window"}
        title={usualWay ? "Refund another way" : "Late return"}
        description={
          usualWay
            ? `This branch refunds wallet, card and bank payments as ${(REFUND_TO[usualWay] ?? usualWay).toLowerCase()}. A manager must approve another way.`
            : "This sale is past the return window. A manager must approve taking it back."
        }
        details={{ saleId: sale?.id ?? null, refundTo: refundTo || null }}
        onApproved={async (approval) => {
          await submit(approval.id);
        }}
      />
    </>
  );
}

/** Mounted only while open, so every opening starts from a clean form. */
export function ReturnDialog(props: Parameters<typeof ReturnDialogBody>[0]) {
  return props.open ? <ReturnDialogBody {...props} /> : null;
}
