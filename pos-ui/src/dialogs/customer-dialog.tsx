import { uuidv7, type CustomerDto } from "@supershop/shared";
import { UserPlus, UserRound, UserX } from "lucide-react";
import { useState } from "react";
import { errorText, type PosController } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";

/** `01XXXXXXXXX` from what the cashier typed (spaces, dashes, +88). */
export function normalisePhone(text: string): string | null {
  const digits = text.replace(/[\s-]/g, "").replace(/^\+?88/, "");
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

/**
 * F3: attach a customer by phone or code (POS-04), or register one on the spot. Cashiers see
 * masked names and phones (D-083).
 */
function CustomerDialogBody({
  pos,
  open,
  onOpenChange,
}: {
  pos: PosController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<CustomerDto | null | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [loyalty, setLoyalty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const canCreate = pos.source.session.can("customer.create");

  const attach = async (customer: CustomerDto) => {
    setPending(true);
    try {
      await pos.setCustomer({
        id: customer.id,
        code: customer.code,
        name: customer.name,
        phone: customer.phone,
        groupName: customer.group?.name ?? null,
      });
      pos.notify("success", `${customer.name} is on the bill`);
      onOpenChange(false);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  const search = async () => {
    setError(null);
    setCreating(false);
    const phone = normalisePhone(query);
    const code = /^[A-Za-z]\d+$/.test(query.trim()) ? query.trim().toUpperCase() : null;
    if (!phone && !code) return setError("Enter a mobile number (01…) or a customer code");
    setPending(true);
    try {
      const customer = await pos.source.lookupCustomer(phone ? { phone } : { code: code ?? "" });
      setFound(customer);
      if (customer && customer.isActive) await attach(customer);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  const create = async () => {
    const phone = normalisePhone(query);
    if (!phone) return setError("Enter the customer's mobile number");
    if (name.trim() === "") return setError("Enter the customer's name");
    setPending(true);
    setError(null);
    try {
      const customer = await pos.source.createCustomer({
        id: uuidv7(),
        name: name.trim(),
        phone,
        loyaltyConsent: loyalty,
      });
      await attach(customer);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  const current = pos.cart.customer;
  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Customer"
      description="Find them by mobile number or customer code."
      footer={
        <>
          {current ? (
            <PosButton
              variant="destructive"
              onClick={() => {
                void pos.setCustomer(null);
                onOpenChange(false);
              }}
            >
              <UserX aria-hidden />
              Remove {current.name} from the bill
            </PosButton>
          ) : null}
          <PosButton onClick={() => onOpenChange(false)}>Close</PosButton>
        </>
      }
    >
      <form
        noValidate
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void (creating ? create() : search());
        }}
      >
        <PosInput
          aria-label="Mobile number or customer code"
          autoFocus
          inputMode="tel"
          autoComplete="off"
          placeholder="01XXXXXXXXX or C000123"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setFound(undefined);
          }}
          className="h-14 text-xl"
        />
        <PosButton size="lg" variant="primary" type="submit" disabled={pending} aria-busy={pending}>
          {creating ? "Register" : "Find"}
        </PosButton>
      </form>
      {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
      {found && !found.isActive ? (
        <PosAlert tone="warning">{found.name} is deactivated and cannot be put on a bill.</PosAlert>
      ) : null}
      {found === null ? (
        <div className="flex flex-col gap-3">
          <PosAlert tone="info">No customer has this number or code.</PosAlert>
          {canCreate && normalisePhone(query) ? (
            creating ? (
              <div className="flex flex-col gap-3">
                <PosField id="pos-new-customer-name" label="Name">
                  <PosInput
                    id="pos-new-customer-name"
                    autoFocus
                    value={name}
                    maxLength={120}
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void create();
                      }
                    }}
                  />
                </PosField>
                <label className="flex items-start gap-3 rounded-md border p-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-5 accent-primary"
                    checked={loyalty}
                    onChange={(event) => setLoyalty(event.target.checked)}
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">Joins the loyalty programme</span>
                    <span className="text-muted-foreground">
                      Tick only if the customer says yes: they earn points from this bill on.
                    </span>
                  </span>
                </label>
              </div>
            ) : (
              <PosButton size="lg" onClick={() => setCreating(true)}>
                <UserPlus aria-hidden />
                Register this number as a new customer
              </PosButton>
            )
          ) : null}
        </div>
      ) : null}
      {current ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <UserRound className="size-4" aria-hidden />
          On the bill now: {current.name} {current.code ? `(${current.code})` : ""}
        </p>
      ) : null}
    </PosDialog>
  );
}

/** Mounted only while open, so every opening starts from a clean form. */
export function CustomerDialog(props: Parameters<typeof CustomerDialogBody>[0]) {
  return props.open ? <CustomerDialogBody {...props} /> : null;
}
