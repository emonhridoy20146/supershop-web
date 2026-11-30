import { formatBDT, paisa, type SaleBuyer } from "@supershop/shared";
import { useState } from "react";
import { parseBuyer, type BuyerField } from "../buyer-model";
import type { PosController } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";

/**
 * POS-32: the buyer printed on a large tax invoice (Mushak-6.3). Opened from the bill, or by the
 * payment dialog when the server asks for it; saving keeps it on the bill (held bills too).
 */
function BuyerDialogBody({
  pos,
  open,
  onOpenChange,
  thresholdPaisa,
  onSaved,
}: {
  pos: PosController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Set when the server refused the sale without a buyer. */
  thresholdPaisa?: number | null;
  onSaved?: (buyer: SaleBuyer) => void;
}) {
  const current = pos.cart.buyer;
  const [name, setName] = useState(current?.name ?? "");
  const [address, setAddress] = useState(current?.address ?? "");
  const [bin, setBin] = useState(current?.bin ?? "");
  const [errors, setErrors] = useState<Partial<Record<BuyerField, string>>>({});

  const save = () => {
    const parsed = parseBuyer({ name, address, bin });
    if (!parsed.ok) return setErrors(parsed.errors);
    pos.dispatch({ type: "buyer", buyer: parsed.buyer });
    onOpenChange(false);
    onSaved?.(parsed.buyer);
  };

  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Buyer details"
      description="Printed on the tax invoice (Mushak-6.3). A registered business gives its BIN."
      footer={
        <>
          {current && !onSaved ? (
            <PosButton
              variant="ghost"
              onClick={() => {
                pos.dispatch({ type: "buyer", buyer: null });
                onOpenChange(false);
              }}
            >
              Remove
            </PosButton>
          ) : null}
          <PosButton onClick={() => onOpenChange(false)}>Cancel</PosButton>
          <PosButton variant="primary" type="submit" form="pos-buyer">
            {onSaved ? "Save and complete sale" : "Save"}
          </PosButton>
        </>
      }
    >
      <form
        id="pos-buyer"
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {thresholdPaisa != null ? (
          <PosAlert tone="info">
            Tax invoices above {formatBDT(paisa(thresholdPaisa))} must name the buyer.
          </PosAlert>
        ) : null}
        <PosField id="pos-buyer-name" label="Name" error={errors.name}>
          <PosInput
            id="pos-buyer-name"
            autoFocus
            autoComplete="off"
            maxLength={120}
            value={name}
            aria-invalid={errors.name ? true : undefined}
            onChange={(event) => setName(event.target.value)}
          />
        </PosField>
        <PosField id="pos-buyer-address" label="Address" error={errors.address}>
          <PosInput
            id="pos-buyer-address"
            autoComplete="off"
            maxLength={300}
            value={address}
            aria-invalid={errors.address ? true : undefined}
            onChange={(event) => setAddress(event.target.value)}
          />
        </PosField>
        <PosField
          id="pos-buyer-bin"
          label="BIN (optional)"
          error={errors.bin}
          hint="9 or 13 digits; empty for a person"
        >
          <PosInput
            id="pos-buyer-bin"
            inputMode="numeric"
            autoComplete="off"
            maxLength={16}
            value={bin}
            aria-invalid={errors.bin ? true : undefined}
            onChange={(event) => setBin(event.target.value)}
          />
        </PosField>
      </form>
    </PosDialog>
  );
}

/** Mounted only while open, so every opening starts from the bill's buyer. */
export function BuyerDialog(props: Parameters<typeof BuyerDialogBody>[0]) {
  return props.open ? <BuyerDialogBody {...props} /> : null;
}
