import { GUARDIAN_RELATIONSHIPS, uuidv7, type CustomerDto } from "@supershop/shared";
import { BadgePlus, UserPlus, UserRound, UserX } from "lucide-react";
import { useState } from "react";
import { errorText, type PosController } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";
import { PosSelect } from "../ui/select";
import {
  emptyGuardian,
  GUARDIAN_RELATIONSHIP_OPTIONS,
  guardianOf,
  guardianProblems,
  isGuardianRequired,
  type GuardianForm,
} from "../guardian-model";

/** `01XXXXXXXXX` from what the cashier typed (spaces, dashes, +88). */
export function normalisePhone(text: string): string | null {
  const digits = text.replace(/[\s-]/g, "").replace(/^\+?88/, "");
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

/**
 * F3: attach a customer by phone or code (POS-04), or register one on the spot. Cashiers see
 * masked names and phones (D-083). A new customer needs only the mobile number (D-276): type it,
 * Enter finds it, and when nobody has it a second Enter adds it; the name can wait.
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
  const canEnrol = pos.source.session.can("customer.loyalty_enrol");
  /** CUS-07: an attached customer not yet in the loyalty programme, offered to join. */
  const [enrolling, setEnrolling] = useState<CustomerDto | null>(null);
  const [enrolId] = useState(uuidv7);
  const [askGuardian, setAskGuardian] = useState(false);
  const [guardian, setGuardian] = useState<GuardianForm>(emptyGuardian);
  const [guardianErrors, setGuardianErrors] = useState<Partial<Record<keyof GuardianForm, string>>>(
    {},
  );

  const enrol = async (customer: CustomerDto) => {
    const missing = askGuardian ? guardianProblems(guardian) : {};
    setGuardianErrors(missing);
    if (Object.keys(missing).length > 0) return;
    setPending(true);
    setError(null);
    try {
      await pos.source.enrolLoyalty(customer.id, {
        id: enrolId,
        guardian: askGuardian ? guardianOf(guardian) : null,
      });
      pos.notify("success", `${customer.name} joined the loyalty programme`);
      onOpenChange(false);
    } catch (failure) {
      if (isGuardianRequired(failure)) setAskGuardian(true);
      setError(
        isGuardianRequired(failure)
          ? "Under the guardian age: a parent or guardian must agree. Enter their details."
          : errorText(failure),
      );
    } finally {
      setPending(false);
    }
  };

  const attach = async (customer: CustomerDto, close = true) => {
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
      if (close) onOpenChange(false);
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
      // Nobody has this number: the next Enter adds it (D-276).
      if (customer === null && phone && canCreate) setCreating(true);
      if (customer && customer.isActive) {
        const offer = canEnrol && customer.loyaltyConsent === false;
        await attach(customer, !offer);
        if (offer) setEnrolling(customer);
      }
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  const create = async () => {
    const phone = normalisePhone(query);
    if (!phone) return setError("Enter the customer's mobile number");
    setPending(true);
    setError(null);
    try {
      const customer = await pos.source.createCustomer({
        id: uuidv7(),
        name: name.trim() || null,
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
            setCreating(false);
          }}
          className="h-14 text-xl"
        />
        <PosButton size="lg" variant="primary" type="submit" disabled={pending} aria-busy={pending}>
          {creating ? "Add" : "Find"}
        </PosButton>
      </form>
      {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
      {enrolling ? (
        <div className="flex flex-col gap-3 rounded-md border p-3">
          <p className="text-sm">
            <span className="font-medium">{enrolling.name}</span> is on the bill and is not in the
            loyalty programme. Ask if they want to join and earn points.
          </p>
          {askGuardian ? (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-2 text-sm font-medium">
                Parent or guardian giving consent
              </legend>
              <PosField id="pos-guardian-name" label="Guardian's name" error={guardianErrors.name}>
                <PosInput
                  id="pos-guardian-name"
                  autoFocus
                  autoComplete="off"
                  maxLength={120}
                  value={guardian.name}
                  onChange={(event) => setGuardian({ ...guardian, name: event.target.value })}
                />
              </PosField>
              <PosField
                id="pos-guardian-phone"
                label="Guardian's mobile"
                error={guardianErrors.phone}
              >
                <PosInput
                  id="pos-guardian-phone"
                  inputMode="tel"
                  autoComplete="off"
                  maxLength={20}
                  placeholder="01XXXXXXXXX"
                  value={guardian.phone}
                  onChange={(event) => setGuardian({ ...guardian, phone: event.target.value })}
                />
              </PosField>
              <PosField
                id="pos-guardian-relationship"
                label="Relationship"
                error={guardianErrors.relationship}
              >
                <PosSelect
                  id="pos-guardian-relationship"
                  value={guardian.relationship}
                  onChange={(event) =>
                    setGuardian({
                      ...guardian,
                      relationship:
                        GUARDIAN_RELATIONSHIPS.find((entry) => entry === event.target.value) ?? "",
                    })
                  }
                >
                  <option value="">Choose</option>
                  {GUARDIAN_RELATIONSHIP_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </PosSelect>
              </PosField>
            </fieldset>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <PosButton
              variant="primary"
              disabled={pending}
              aria-busy={pending}
              onClick={() => void enrol(enrolling)}
            >
              <BadgePlus aria-hidden />
              {askGuardian ? "Join with guardian consent" : "Join the loyalty programme"}
            </PosButton>
            <PosButton onClick={() => onOpenChange(false)}>Not now</PosButton>
          </div>
        </div>
      ) : null}
      {found && !found.isActive ? (
        <PosAlert tone="warning">{found.name} is deactivated and cannot be put on a bill.</PosAlert>
      ) : null}
      {found === null ? (
        <div className="flex flex-col gap-3">
          <PosAlert tone="info">
            {creating
              ? "No customer has this number. Press Enter to add them; the name can wait."
              : "No customer has this number or code."}
          </PosAlert>
          {canCreate && normalisePhone(query) ? (
            creating ? (
              <div className="flex flex-col gap-3">
                <PosField
                  id="pos-new-customer-name"
                  label="Name (optional)"
                  hint="Can be added later on the customer's page."
                >
                  <PosInput
                    id="pos-new-customer-name"
                    autoComplete="off"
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
