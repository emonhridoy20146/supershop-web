import { businessDateOf, formatQty, milliQty } from "@supershop/shared";
import { FileSignature, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { checkPrescription, rxQuantities, type PosPrescription } from "../pharmacy-model";
import { errorText, type PosController } from "../use-pos";
import { PosButton } from "../ui/button";
import { cn } from "../ui/cn";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";

type Loaded =
  | { readonly state: "loading" }
  | { readonly state: "error"; readonly message: string }
  | { readonly state: "done"; readonly rows: readonly PosPrescription[] };

/** "12 Dec 2026" for a business date. */
function dayText(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * 7.X1 (D-161): the recorded prescription the bill's prescription-only medicines are sold
 * against. Lists the branch's open prescriptions (the customer's first) with what is left of
 * each medicine on the bill; the pharmacist records new ones in the back office.
 */
function PrescriptionDialogBody({
  pos,
  open,
  onOpenChange,
}: {
  pos: PosController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  /** The search sent; a new search (even of the same text) is a new attempt. */
  const [search, setSearch] = useState({ q: "", attempt: 0 });
  const [result, setResult] = useState<{ attempt: number; loaded: Loaded } | null>(null);
  const loaded: Loaded =
    result && result.attempt === search.attempt ? result.loaded : { state: "loading" };
  const customerId = pos.cart.customer?.id ?? null;
  const isPharmacist = pos.source.session.can("pharmacy.dispense");
  const drugClassOf = (variantId: string) => pos.catalog?.byVariant.get(variantId)?.drugClass;
  const nameOf = (variantId: string) => pos.catalog?.byVariant.get(variantId)?.name ?? "a medicine";
  const needed = rxQuantities(pos.cart, drugClassOf);
  const today = businessDateOf(new Date());

  useEffect(() => {
    let alive = true;
    const run = async () => {
      try {
        const rows = await pos.source.openPrescriptions({
          q: search.q.trim() || undefined,
          customerId,
        });
        if (alive) setResult({ attempt: search.attempt, loaded: { state: "done", rows } });
      } catch (failure) {
        if (alive)
          setResult({
            attempt: search.attempt,
            loaded: { state: "error", message: errorText(failure) },
          });
      }
    };
    void run();
    return () => {
      alive = false;
    };
  }, [customerId, pos.source, search]);
  const load = (q: string) => setSearch((current) => ({ q, attempt: current.attempt + 1 }));

  const choose = (prescription: PosPrescription) => {
    pos.dispatch({ type: "prescription", prescription });
    const check = checkPrescription(pos.cart, prescription, drugClassOf, nameOf, today);
    if (check.ok) {
      pos.notify("success", `Prescription for ${prescription.patientName} is on the bill`);
      onOpenChange(false);
    } else pos.notify("warning", check.message);
  };

  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Prescription"
      description="Prescription-only and controlled medicines are sold against a prescription a pharmacist recorded at this branch."
      className="max-w-2xl"
      footer={
        <>
          {pos.cart.prescription ? (
            <PosButton
              variant="ghost"
              onClick={() => {
                pos.dispatch({ type: "prescription", prescription: null });
                onOpenChange(false);
              }}
            >
              Remove from bill
            </PosButton>
          ) : null}
          <PosButton onClick={() => onOpenChange(false)}>Close</PosButton>
        </>
      }
    >
      {isPharmacist ? null : (
        <PosAlert tone="warning">
          Only a pharmacist can sell prescription-only medicines. Ask the pharmacist to take this
          bill.
        </PosAlert>
      )}
      {!pos.prescriptionCheck.ok && pos.cart.prescription ? (
        <PosAlert tone="destructive">{pos.prescriptionCheck.message}</PosAlert>
      ) : null}
      {needed.size > 0 ? (
        <div className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">On this bill</span>
          <ul className="flex flex-wrap gap-2">
            {[...needed].map(([variantId, qtyMilli]) => (
              <li key={variantId} className="rounded-md border px-2 py-0.5">
                {nameOf(variantId)} × {formatQty(milliQty(qtyMilli))}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          load(query);
        }}
      >
        <PosField id="pos-rx-q" label="Find a prescription" className="flex-1">
          <PosInput
            id="pos-rx-q"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Patient, doctor or BMDC no."
            autoComplete="off"
          />
        </PosField>
        <PosButton type="submit" aria-label="Search prescriptions">
          <Search aria-hidden className="size-4" />
          Search
        </PosButton>
      </form>
      <PrescriptionResults
        loaded={loaded}
        chosenId={pos.cart.prescription?.id ?? null}
        customerId={customerId}
        needed={needed}
        onChoose={choose}
        onRetry={() => load(query)}
      />
    </PosDialog>
  );
}

function PrescriptionResults({
  loaded,
  chosenId,
  customerId,
  needed,
  onChoose,
  onRetry,
}: {
  loaded: Loaded;
  chosenId: string | null;
  customerId: string | null;
  needed: ReadonlyMap<string, number>;
  onChoose: (prescription: PosPrescription) => void;
  onRetry: () => void;
}) {
  if (loaded.state === "loading")
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading prescriptions…
      </p>
    );
  if (loaded.state === "error")
    return (
      <PosAlert tone="destructive">
        {loaded.message}{" "}
        <button type="button" className="underline" onClick={onRetry}>
          Try again
        </button>
      </PosAlert>
    );
  if (loaded.rows.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 rounded-md border border-dashed p-6 text-center text-sm">
        <FileSignature aria-hidden className="size-6 text-muted-foreground" />
        <span className="font-medium">No open prescriptions</span>
        <span className="text-muted-foreground">
          The pharmacist records the doctor&apos;s prescription under Pharmacy → Prescriptions, then
          it appears here.
        </span>
      </div>
    );
  return (
    <ul className="flex flex-col gap-2" aria-label="Open prescriptions">
      {loaded.rows.map((row) => {
        const covered = [...needed].every(([variantId, qtyMilli]) => {
          const item = row.items.find((entry) => entry.variantId === variantId);
          return item !== undefined && item.remainingMilli >= qtyMilli;
        });
        return (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => onChoose(row)}
              aria-pressed={row.id === chosenId}
              className={cn(
                "flex w-full flex-col gap-1 rounded-md border p-3 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                row.id === chosenId && "border-primary bg-accent",
              )}
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {row.patientName}
                  {customerId && row.customerId === customerId ? (
                    <span className="ml-2 text-xs text-success-strong">This customer</span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    "text-xs font-medium",
                    covered ? "text-success-strong" : "text-warning-strong",
                  )}
                >
                  {covered ? "Covers this bill" : "Does not cover this bill"}
                </span>
              </span>
              <span className="text-muted-foreground">
                {row.prescriberName} · <span className="font-mono">{row.prescriberRegNo}</span> ·
                dated {dayText(row.issuedOn)}, valid until {dayText(row.validUntil)}
              </span>
              <span className="text-xs">
                {row.items
                  .map((item) => `${item.name}: ${formatQty(milliQty(item.remainingMilli))} left`)
                  .join(" · ")}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function PrescriptionDialog(props: Parameters<typeof PrescriptionDialogBody>[0]) {
  return props.open ? <PrescriptionDialogBody {...props} /> : null;
}
