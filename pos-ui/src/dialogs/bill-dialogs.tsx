import { formatQty, milliQty, type HeldCartDto, type PosCatalogItemDto } from "@supershop/shared";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { resolveScan, searchCatalog } from "../cart/catalog";
import { errorText, type PosController } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";
import { PosMoney } from "../ui/money";

/** F4: puts the bill aside under a name (POS-07). */
function HoldDialogBody({
  pos,
  open,
  onOpenChange,
}: {
  pos: PosController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [label, setLabel] = useState(pos.cart.customer?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async () => {
    if (label.trim() === "") return setError("Give the bill a name you will recognise");
    setPending(true);
    try {
      await pos.hold(label.trim());
      onOpenChange(false);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Hold bill"
      description={`${pos.cart.lines.length} line${pos.cart.lines.length === 1 ? "" : "s"}; recall it with F5.`}
      footer={
        <>
          <PosButton onClick={() => onOpenChange(false)}>Cancel</PosButton>
          <PosButton
            variant="primary"
            type="submit"
            form="pos-hold"
            disabled={pending}
            aria-busy={pending}
          >
            Hold
          </PosButton>
        </>
      }
    >
      <form
        id="pos-hold"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <PosField
          id="pos-hold-label"
          label="Name"
          error={error}
          hint="e.g. blue shirt, the customer's name"
        >
          <PosInput
            id="pos-hold-label"
            autoFocus
            maxLength={60}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
        </PosField>
      </form>
    </PosDialog>
  );
}

/** F5: the bills held at this counter; recall one or throw it away (POS-07). */
function RecallDialogBody({
  pos,
  open,
  onOpenChange,
}: {
  pos: PosController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [held, setHeld] = useState<HeldCartDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    pos.source
      .listHeld()
      .then((list) => alive && setHeld(list))
      .catch((failure: unknown) => alive && setError(errorText(failure)));
    return () => {
      alive = false;
    };
  }, [open, pos.source]);
  const busy = pos.cart.lines.length > 0;
  return (
    <PosDialog open={open} onOpenChange={onOpenChange} title="Held bills" className="max-w-xl">
      {busy ? (
        <PosAlert tone="warning">
          Finish or hold the bill on the counter before recalling another.
        </PosAlert>
      ) : null}
      {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
      {held === null && !error ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {held && held.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No bills are on hold.</p>
      ) : null}
      {held && held.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {held.map((bill, index) => (
            <li key={bill.id} className="flex items-center justify-between gap-2 p-2 pl-3">
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{bill.label}</span>
                <span className="text-xs text-muted-foreground">
                  {bill.lineCount} line{bill.lineCount === 1 ? "" : "s"} · {bill.cashier.name} ·{" "}
                  {new Date(bill.createdAt).toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </span>
              <span className="flex gap-1">
                <PosButton
                  variant="ghost"
                  size="icon"
                  aria-label={`Discard ${bill.label}`}
                  disabled={pending !== null}
                  onClick={() => {
                    setPending(bill.id);
                    pos.source
                      .discardHeld(bill.id)
                      .then(() =>
                        setHeld((current) =>
                          (current ?? []).filter((entry) => entry.id !== bill.id),
                        ),
                      )
                      .catch((failure: unknown) => setError(errorText(failure)))
                      .finally(() => setPending(null));
                  }}
                >
                  <Trash2 aria-hidden />
                </PosButton>
                <PosButton
                  variant="primary"
                  autoFocus={index === 0}
                  disabled={busy || pending !== null}
                  aria-busy={pending === bill.id}
                  onClick={() => {
                    setPending(bill.id);
                    pos
                      .recall(bill)
                      .then(() => onOpenChange(false))
                      .catch((failure: unknown) => setError(errorText(failure)))
                      .finally(() => setPending(null));
                  }}
                >
                  Recall
                </PosButton>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </PosDialog>
  );
}

/** A coupon code typed or scanned onto the bill. */
function CouponDialogBody({
  pos,
  open,
  onOpenChange,
}: {
  pos: PosController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [code, setCode] = useState("");
  return (
    <PosDialog open={open} onOpenChange={onOpenChange} title="Coupons">
      <form
        noValidate
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void pos.addCoupon(code).then(() => setCode(""));
        }}
      >
        <PosInput
          aria-label="Coupon code"
          autoFocus
          autoComplete="off"
          placeholder="Coupon code"
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          className="font-mono uppercase"
        />
        <PosButton variant="primary" type="submit" disabled={!code.trim()}>
          Add
        </PosButton>
      </form>
      {pos.cart.couponCodes.length > 0 ? (
        <ul className="flex flex-col divide-y rounded-md border">
          {pos.cart.couponCodes.map((entry) => (
            <li key={entry} className="flex items-center justify-between gap-2 py-1 pr-1 pl-3">
              <span className="font-mono">{entry}</span>
              <PosButton
                variant="ghost"
                size="icon"
                aria-label={`Remove coupon ${entry}`}
                onClick={() => pos.dispatch({ type: "removeCoupon", code: entry })}
              >
                <Trash2 aria-hidden />
              </PosButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No coupons on this bill.</p>
      )}
    </PosDialog>
  );
}

/** Voids the bill before payment, with a reason (POS-10). */
function VoidBillDialogBody({
  pos,
  open,
  onOpenChange,
}: {
  pos: PosController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const reasons = ["Customer left", "Customer cannot pay", "Rung up by mistake"];
  const voidBill = (why: string) => {
    pos.cancelBill(why);
    pos.notify("info", `Bill voided: ${why}`);
    onOpenChange(false);
  };
  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Void this bill"
      description="Everything on the counter is cleared; nothing was paid yet."
    >
      <div className="grid gap-2 sm:grid-cols-3">
        {reasons.map((why) => (
          <PosButton key={why} size="lg" variant="destructive" onClick={() => voidBill(why)}>
            {why}
          </PosButton>
        ))}
      </div>
      <form
        noValidate
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason.trim()) voidBill(reason.trim());
        }}
      >
        <PosInput
          aria-label="Other reason"
          placeholder="Other reason"
          value={reason}
          maxLength={100}
          onChange={(event) => setReason(event.target.value)}
        />
        <PosButton type="submit" variant="destructive" disabled={!reason.trim()}>
          Void
        </PosButton>
      </form>
    </PosDialog>
  );
}

function ItemFacts({ item }: { item: PosCatalogItemDto }) {
  const shelf = item.branchPricePaisa ?? item.zonePricePaisa ?? item.basePricePaisa;
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      <p className="text-lg font-semibold">{item.name}</p>
      <p className="font-mono text-sm text-muted-foreground">{item.sku}</p>
      <PosMoney value={shelf} className="text-4xl font-bold" />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {item.mrpPaisa !== null ? (
          <>
            <dt className="text-muted-foreground">MRP</dt>
            <dd>
              <PosMoney value={item.mrpPaisa} />
            </dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Sold</dt>
        <dd>{item.saleType === "piece" ? "By the piece" : `By ${item.unitCode}`}</dd>
        {item.onHandMilli !== undefined ? (
          <>
            <dt className="text-muted-foreground">In stock</dt>
            <dd>
              {formatQty(milliQty(item.onHandMilli))} {item.unitCode}
            </dd>
          </>
        ) : null}
        {(item.tiers ?? []).map((tier) => (
          <div key={`${tier.minQtyMilli ?? 0}-${tier.pricePaisa}`} className="contents">
            <dt className="text-muted-foreground">
              From {formatQty(milliQty(tier.minQtyMilli ?? 0))}
            </dt>
            <dd>
              <PosMoney value={tier.pricePaisa} /> each
            </dd>
          </div>
        ))}
      </dl>
      {item.status !== "active" || item.saleBlockedReason ? (
        <PosAlert tone="destructive">{item.saleBlockedReason ?? "Not for sale"}</PosAlert>
      ) : null}
    </div>
  );
}

/** F8: look up a price without adding to the bill (POS-14). */
function PriceCheckDialogBody({
  pos,
  open,
  onOpenChange,
}: {
  pos: PosController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [items, setItems] = useState<PosCatalogItemDto[]>([]);
  const [chosen, setChosen] = useState<PosCatalogItemDto | null>(null);
  const look = () => {
    if (!pos.catalog) return;
    const scanned = resolveScan(pos.catalog, text);
    if (scanned.kind === "item") {
      setChosen(scanned.item);
      setItems([]);
    } else {
      const found = searchCatalog(pos.catalog, text, 12);
      setItems(found);
      setChosen(found.length === 1 ? (found[0] ?? null) : null);
    }
    setText("");
  };
  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Price check"
      description="Scan or type; nothing is added to the bill."
      footer={
        <>
          <PosButton onClick={() => onOpenChange(false)}>Close</PosButton>
          {chosen ? (
            <PosButton
              variant="primary"
              onClick={() => {
                pos.addItem(chosen, 1000);
                onOpenChange(false);
              }}
            >
              Add to the bill
            </PosButton>
          ) : null}
        </>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          look();
        }}
      >
        <PosInput
          aria-label="Scan or search"
          autoFocus
          autoComplete="off"
          placeholder="Scan a barcode or type a name"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="h-14 text-xl"
        />
      </form>
      {items.length > 1 ? (
        <ul className="flex max-h-60 flex-col divide-y overflow-y-auto rounded-md border">
          {items.map((item) => (
            <li key={item.variantId}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-accent"
                onClick={() => setChosen(item)}
              >
                <span className="min-w-0 truncate">{item.name}</span>
                <PosMoney
                  value={item.branchPricePaisa ?? item.zonePricePaisa ?? item.basePricePaisa}
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {chosen ? <ItemFacts item={chosen} /> : null}
    </PosDialog>
  );
}

/** Mounted only while open, so every opening starts from a clean form. */
export function HoldDialog(props: Parameters<typeof HoldDialogBody>[0]) {
  return props.open ? <HoldDialogBody {...props} /> : null;
}

/** Mounted only while open, so every opening starts from a clean form. */
export function RecallDialog(props: Parameters<typeof RecallDialogBody>[0]) {
  return props.open ? <RecallDialogBody {...props} /> : null;
}

/** Mounted only while open, so every opening starts from a clean form. */
export function CouponDialog(props: Parameters<typeof CouponDialogBody>[0]) {
  return props.open ? <CouponDialogBody {...props} /> : null;
}

/** Mounted only while open, so every opening starts from a clean form. */
export function VoidBillDialog(props: Parameters<typeof VoidBillDialogBody>[0]) {
  return props.open ? <VoidBillDialogBody {...props} /> : null;
}

/** Mounted only while open, so every opening starts from a clean form. */
export function PriceCheckDialog(props: Parameters<typeof PriceCheckDialogBody>[0]) {
  return props.open ? <PriceCheckDialogBody {...props} /> : null;
}
