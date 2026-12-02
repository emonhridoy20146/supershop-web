import {
  formatPercentBp,
  formatQty,
  milliQty,
  parsePercentBp,
  type ManualDiscount,
  type PosCatalogItemDto,
} from "@supershop/shared";
import { useState } from "react";
import { sellsInFractions } from "../cart/catalog";
import type { ScaleReading } from "../hardware/scale";
import type { CartLineState } from "../cart/cart";
import type { PosController } from "../use-pos";
import { qtyOf, takaOf } from "../ui/amount";
import { PosButton } from "../ui/button";
import { cn } from "../ui/cn";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";

/** F7: the quantity of the selected line; weighed items take decimals (POS-02). */
function QtyDialogBody({
  pos,
  line,
  item,
  open,
  onOpenChange,
  readScale,
}: {
  pos: PosController;
  line: CartLineState | null;
  item: PosCatalogItemDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The connected scale (POS-29): fills in the weight. */
  readScale?: () => Promise<ScaleReading | null>;
}) {
  const [text, setText] = useState(() =>
    line ? formatQty(milliQty(line.qtyMilli)).replace(/,/g, "") : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [weighing, setWeighing] = useState(false);
  if (!line || !item) return null;
  if (item.trackSerial)
    return (
      <PosDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Quantity"
        description={`${item.name} is sold by serial: one piece per serial / IMEI.`}
        footer={
          <>
            <PosButton onClick={() => onOpenChange(false)}>Cancel</PosButton>
            <PosButton
              variant="primary"
              onClick={() => {
                onOpenChange(false);
                pos.openSerialPrompt(item);
              }}
            >
              Scan or remove serials
            </PosButton>
          </>
        }
      />
    );
  const fractions = sellsInFractions(item);
  const weigh = async () => {
    if (!readScale) return;
    setWeighing(true);
    setError(null);
    try {
      const reading = await readScale();
      if (!reading) setError("The scale gave no weight; put the item on it and try again");
      else if (!reading.stable) setError("The weight is still moving; wait for it to settle");
      else setText(formatQty(milliQty(reading.qtyMilli)).replace(/,/g, ""));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The scale could not be read");
    } finally {
      setWeighing(false);
    }
  };
  const submit = () => {
    const qty = qtyOf(text);
    if (qty === null) return setError("Enter a quantity above zero");
    if (!fractions && qty % 1000 !== 0) return setError(`${item.name} is sold in whole pieces`);
    pos.dispatch({ type: "setQty", lineId: line.id, qtyMilli: qty });
    onOpenChange(false);
  };
  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Quantity"
      description={`${item.name} · ${fractions ? `in ${item.unitCode}, decimals allowed` : "whole pieces"}`}
      footer={
        <>
          <PosButton onClick={() => onOpenChange(false)}>Cancel</PosButton>
          <PosButton variant="primary" type="submit" form="pos-qty">
            Set quantity
          </PosButton>
        </>
      }
    >
      <form
        id="pos-qty"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <PosField id="pos-qty-input" label={`Quantity (${item.unitCode})`} error={error}>
          {fractions && readScale ? (
            <PosButton
              size="lg"
              onClick={() => void weigh()}
              disabled={weighing}
              aria-busy={weighing}
            >
              {weighing ? "Reading the scale…" : "Read the scale"}
            </PosButton>
          ) : null}
          <PosInput
            id="pos-qty-input"
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              setError(null);
              setText(event.target.value);
            }}
            className="h-14 text-right text-2xl tabular-nums"
          />
        </PosField>
      </form>
    </PosDialog>
  );
}

type DiscountTarget = "line" | "bill" | "price";

/**
 * F6: a manual discount on the line or the whole bill, or a new price for the line (PRC-06).
 * Above the cashier's limit the bill then waits for a manager's approval.
 */
function DiscountDialogBody({
  pos,
  line,
  item,
  open,
  onOpenChange,
}: {
  pos: PosController;
  line: CartLineState | null;
  item: PosCatalogItemDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [target, setTarget] = useState<DiscountTarget>(line ? "line" : "bill");
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const limits = pos.catalogDto?.rules.discountLimits;

  const submit = () => {
    setError(null);
    if (target === "price") {
      if (!line) return;
      const price = takaOf(value);
      if (price === null) return setError("Enter the new price");
      if (reason.trim() === "") return setError("Give a reason");
      pos.dispatch({
        type: "priceOverride",
        lineId: line.id,
        override: { pricePaisa: price, reason: reason.trim(), approvalId: null },
      });
      onOpenChange(false);
      return;
    }
    let discount: ManualDiscount;
    if (kind === "percent") {
      let bp: number;
      try {
        bp = parsePercentBp(value);
      } catch {
        return setError("Write a percentage, e.g. 5 or 7.5");
      }
      if (bp <= 0 || bp > 10_000) return setError("Between 0 and 100%");
      discount = {
        kind: "percent",
        percentBp: bp,
        reason: reason.trim() || null,
        approvalId: null,
      };
    } else {
      const amount = takaOf(value);
      if (amount === null || amount <= 0) return setError("Enter the amount off");
      discount = {
        kind: "amount",
        amountPaisa: amount,
        reason: reason.trim() || null,
        approvalId: null,
      };
    }
    if (target === "line" && line)
      pos.dispatch({ type: "lineDiscount", lineId: line.id, discount });
    else pos.dispatch({ type: "billDiscount", discount });
    onOpenChange(false);
  };

  const clear = () => {
    if (target === "line" && line)
      pos.dispatch({ type: "lineDiscount", lineId: line.id, discount: null });
    else if (target === "price" && line)
      pos.dispatch({ type: "priceOverride", lineId: line.id, override: null });
    else pos.dispatch({ type: "billDiscount", discount: null });
    onOpenChange(false);
  };

  const has =
    target === "line"
      ? Boolean(line?.manualDiscount)
      : target === "price"
        ? Boolean(line?.priceOverride)
        : Boolean(pos.cart.billDiscount);

  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Discount or price"
      description={
        limits
          ? `You may give up to ${formatPercentBp(limits.lineBp)}% on a line and ${formatPercentBp(limits.billBp)}% on the bill; more needs a manager.`
          : undefined
      }
      footer={
        <>
          {has ? (
            <PosButton variant="destructive" onClick={clear}>
              Remove it
            </PosButton>
          ) : null}
          <PosButton onClick={() => onOpenChange(false)}>Cancel</PosButton>
          <PosButton variant="primary" type="submit" form="pos-discount">
            Apply
          </PosButton>
        </>
      }
    >
      <form
        id="pos-discount"
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Apply to">
          {(
            [
              ["line", line && item ? `This line` : null],
              ["bill", "Whole bill"],
              ["price", line && item ? "New price" : null],
            ] as const
          ).map(([value, label]) =>
            label ? (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={target === value}
                onClick={() => setTarget(value)}
                className={cn(
                  "h-11 rounded-md border text-sm font-medium",
                  target === value
                    ? "border-primary bg-primary/10 text-primary"
                    : "hover:bg-accent",
                )}
              >
                {label}
              </button>
            ) : null,
          )}
        </div>
        {line && item && target !== "bill" ? (
          <p className="text-sm text-muted-foreground">
            {item.name} · {formatQty(milliQty(line.qtyMilli))} {item.unitCode}
          </p>
        ) : null}
        {target === "price" ? null : (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Kind">
            {(["percent", "amount"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={kind === value}
                onClick={() => setKind(value)}
                className={cn(
                  "h-11 rounded-md border text-sm font-medium",
                  kind === value ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent",
                )}
              >
                {value === "percent" ? "Percent off" : "Taka off"}
              </button>
            ))}
          </div>
        )}
        <PosField
          id="pos-discount-value"
          label={
            target === "price" ? "New unit price (৳)" : kind === "percent" ? "Percent" : "Taka off"
          }
        >
          <PosInput
            id="pos-discount-value"
            autoFocus
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="h-14 text-right text-2xl tabular-nums"
          />
        </PosField>
        <PosField
          id="pos-discount-reason"
          label={target === "price" ? "Reason" : "Reason (optional)"}
        >
          <PosInput
            id="pos-discount-reason"
            value={reason}
            maxLength={200}
            onChange={(event) => setReason(event.target.value)}
          />
        </PosField>
        {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
      </form>
    </PosDialog>
  );
}

const REMOVE_REASONS = [
  "Customer changed mind",
  "Scanned by mistake",
  "Wrong item",
  "Damaged item",
];

/** Del: removes the line with a reason (POS-02); the reasons go with the sale's notes. */
function RemoveLineDialogBody({
  pos,
  line,
  item,
  open,
  onOpenChange,
}: {
  pos: PosController;
  line: CartLineState | null;
  item: PosCatalogItemDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [other, setOther] = useState("");
  if (!line) return null;
  const remove = (reason: string) => {
    pos.removeLine(line.id, reason);
    onOpenChange(false);
  };
  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Remove line"
      description={
        item ? `${item.name} · ${formatQty(milliQty(line.qtyMilli))} ${item.unitCode}` : undefined
      }
    >
      <div className="grid grid-cols-2 gap-2">
        {REMOVE_REASONS.map((reason, index) => (
          <PosButton key={reason} size="lg" autoFocus={index === 0} onClick={() => remove(reason)}>
            {reason}
          </PosButton>
        ))}
      </div>
      <form
        noValidate
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (other.trim()) remove(other.trim());
        }}
      >
        <PosInput
          aria-label="Other reason"
          placeholder="Other reason"
          value={other}
          maxLength={100}
          onChange={(event) => setOther(event.target.value)}
        />
        <PosButton type="submit" variant="destructive" disabled={!other.trim()}>
          Remove
        </PosButton>
      </form>
    </PosDialog>
  );
}

/** Mounted only while open, so every opening starts from a clean form. */
export function QtyDialog(props: Parameters<typeof QtyDialogBody>[0]) {
  return props.open ? <QtyDialogBody {...props} /> : null;
}

/** Mounted only while open, so every opening starts from a clean form. */
export function DiscountDialog(props: Parameters<typeof DiscountDialogBody>[0]) {
  return props.open ? <DiscountDialogBody {...props} /> : null;
}

/** Mounted only while open, so every opening starts from a clean form. */
export function RemoveLineDialog(props: Parameters<typeof RemoveLineDialogBody>[0]) {
  return props.open ? <RemoveLineDialogBody {...props} /> : null;
}
