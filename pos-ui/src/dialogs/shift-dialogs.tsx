import {
  CASH_DENOMINATIONS_PAISA,
  CASH_MOVEMENT_TYPE_LABELS,
  denominationTotal,
  formatBDT,
  paisa,
  PAYMENT_METHOD_LABELS,
  uuidv7,
  type CashMovementType,
  type ShiftDto,
  type ShiftReportDto,
} from "@supershop/shared";
import { Lock, Store } from "lucide-react";
import { useEffect, useState } from "react";
import type { PosDevices } from "../devices";
import type { PosTerminal } from "../data-source";
import { errorText, type PosController } from "../use-pos";
import { takaOf } from "../ui/amount";
import { PosButton } from "../ui/button";
import { cn } from "../ui/cn";
import { PosDialog } from "../ui/dialog";
import { PosAlert, PosField, PosInput } from "../ui/field";
import { PosMoney } from "../ui/money";
import { PosSelect } from "../ui/select";
import { ApprovalDialog } from "./approval-dialog";
import { offlineCounts, useOfflineQueue } from "./offline-dialog";

type Counts = Record<string, string>;

/** Notes and coins counted one by one; the total is worked out with the shared helper. */
function DenominationGrid({
  counts,
  onChange,
}: {
  counts: Counts;
  onChange: (counts: Counts) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {CASH_DENOMINATIONS_PAISA.map((value) => {
        const key = String(value / 100);
        return (
          <label key={key} className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{formatBDT(paisa(value)).replace(".00", "")}</span>
            <PosInput
              aria-label={`Number of ${formatBDT(paisa(value)).replace(".00", "")}`}
              inputMode="numeric"
              autoComplete="off"
              value={counts[key] ?? ""}
              onChange={(event) =>
                onChange({ ...counts, [key]: event.target.value.replace(/\D/g, "") })
              }
              className="text-right tabular-nums"
            />
          </label>
        );
      })}
    </div>
  );
}

function countsOf(counts: Counts): Record<string, number> {
  return Object.fromEntries(
    Object.entries(counts)
      .filter(([, value]) => value !== "" && Number(value) > 0)
      .map(([key, value]) => [key, Number(value)]),
  );
}

/** No open shift: pick the counter and count the opening float (POS-11). */
export function OpenShiftScreen({
  pos,
  onOpened,
}: {
  pos: PosController;
  onOpened: (shift: ShiftDto) => void;
}) {
  const [terminals, setTerminals] = useState<PosTerminal[] | null>(null);
  const [terminalId, setTerminalId] = useState("");
  const [counts, setCounts] = useState<Counts>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const storageKey = `supershop.pos.terminal:${pos.source.session.branch.id}`;

  useEffect(() => {
    pos.source
      .terminals()
      .then((list) => {
        setTerminals(list);
        let remembered: string | null = null;
        try {
          remembered = window.localStorage.getItem(storageKey);
        } catch {
          remembered = null;
        }
        const pick =
          list.find((terminal) => terminal.id === remembered) ??
          (list.length === 1 ? list[0] : undefined);
        if (pick) setTerminalId(pick.id);
      })
      .catch((failure: unknown) => setError(errorText(failure)));
  }, [pos.source, storageKey]);

  const float = denominationTotal(countsOf(counts));
  const open = async () => {
    if (!terminalId) return setError("Choose this counter");
    setPending(true);
    setError(null);
    try {
      const shift = await pos.source.openShift({
        id: uuidv7(),
        terminalId,
        openingFloatPaisa: float,
        floatDenominations: countsOf(counts),
        note: note.trim() || null,
      });
      try {
        window.localStorage.setItem(storageKey, terminalId);
      } catch {
        // Remembering the counter is a convenience only.
      }
      onOpened(shift);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 p-6">
      <div className="flex items-center gap-3">
        <span className="grid size-12 place-content-center rounded-lg bg-primary text-primary-foreground">
          <Store className="size-6" aria-hidden />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">Open your shift</h1>
          <p className="text-sm text-muted-foreground">
            {pos.source.session.user.name} at {pos.source.session.branch.code} ·{" "}
            {pos.source.session.branch.name}
          </p>
        </div>
      </div>
      {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
      <PosField id="pos-terminal" label="Counter">
        <PosSelect
          id="pos-terminal"
          value={terminalId}
          onChange={(event) => setTerminalId(event.target.value)}
        >
          <option value="">
            {terminals === null
              ? "Loading…"
              : terminals.length === 0
                ? "No counters at this branch"
                : "Choose this counter"}
          </option>
          {(terminals ?? []).map((terminal) => (
            <option key={terminal.id} value={terminal.id}>
              {terminal.code} · {terminal.name}
            </option>
          ))}
        </PosSelect>
      </PosField>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Opening float, counted</legend>
        <DenominationGrid counts={counts} onChange={setCounts} />
        <p className="text-right text-lg">
          Float <PosMoney value={float} className="font-semibold" />
        </p>
      </fieldset>
      <PosField id="pos-open-note" label="Note (optional)">
        <PosInput
          id="pos-open-note"
          value={note}
          maxLength={200}
          onChange={(event) => setNote(event.target.value)}
        />
      </PosField>
      <PosButton
        size="lg"
        variant="primary"
        onClick={() => void open()}
        disabled={pending}
        aria-busy={pending}
      >
        Open shift and start selling
      </PosButton>
    </div>
  );
}

/** F10: cash in, cash out, a drop to the safe, or opening the drawer without a sale (POS-11, 17). */
function CashDialogBody({
  pos,
  shift,
  devices,
  open,
  onOpenChange,
}: {
  pos: PosController;
  shift: ShiftDto;
  devices: PosDevices;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [type, setType] = useState<"cash_in" | "cash_out" | "drop">("cash_in");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [noSale, setNoSale] = useState(false);
  const submit = async () => {
    const value = takaOf(amount);
    if (value === null || value <= 0) return setError("Enter the amount");
    if (reason.trim() === "") return setError("Give a reason");
    setPending(true);
    setError(null);
    try {
      await pos.source.cashMovement(shift.id, {
        id: uuidv7(),
        type,
        amountPaisa: value,
        reason: reason.trim(),
      });
      await devices.openDrawer();
      pos.notify(
        "success",
        `${CASH_MOVEMENT_TYPE_LABELS[type as CashMovementType]} of ${formatBDT(value)} recorded`,
      );
      onOpenChange(false);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <PosDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Cash drawer"
        footer={
          <>
            {/* Every no-sale opening goes through a logged manager approval (POS-17). */}
            <PosButton onClick={() => setNoSale(true)}>Open drawer (no sale)</PosButton>
            <PosButton onClick={() => onOpenChange(false)}>Cancel</PosButton>
            <PosButton
              variant="primary"
              type="submit"
              form="pos-cash"
              disabled={pending}
              aria-busy={pending}
            >
              Record
            </PosButton>
          </>
        }
      >
        <form
          id="pos-cash"
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Kind">
            {(["cash_in", "cash_out", "drop"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={type === value}
                onClick={() => setType(value)}
                className={cn(
                  "h-11 rounded-md border text-sm font-medium",
                  type === value ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent",
                )}
              >
                {CASH_MOVEMENT_TYPE_LABELS[value]}
              </button>
            ))}
          </div>
          <PosField id="pos-cash-amount" label="Amount (৳)">
            <PosInput
              id="pos-cash-amount"
              autoFocus
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="h-14 text-right text-2xl tabular-nums"
            />
          </PosField>
          <PosField id="pos-cash-reason" label="Reason">
            <PosInput
              id="pos-cash-reason"
              value={reason}
              maxLength={300}
              onChange={(event) => setReason(event.target.value)}
            />
          </PosField>
          {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
        </form>
      </PosDialog>
      <ApprovalDialog
        source={pos.source}
        open={noSale}
        onOpenChange={setNoSale}
        type="no_sale"
        title="Open the drawer without a sale"
        description="Recorded with who approved it and why."
        onApproved={async (_approval, reason) => {
          await devices.openDrawer();
          pos.recordNoSale(reason);
          pos.notify("info", "Drawer opened (no sale)");
          onOpenChange(false);
        }}
      />
    </>
  );
}

/** The X or Z report figures (POS-12). */
export function ReportSummary({ report }: { report: ShiftReportDto }) {
  const rows: [string, number][] = [
    [`Bills (${report.sales.count})`, report.sales.totalPaisa],
    ["On credit", report.sales.creditPaisa],
    [`Returns (${report.returns.count})`, report.returns.amountPaisa],
    [`Voids (${report.voids.count})`, report.voids.totalPaisa],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <dl className="flex flex-col gap-1 rounded-md border p-3 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>
              <PosMoney value={value} />
            </dd>
          </div>
        ))}
        {report.payments.map((payment) => (
          <div key={payment.method} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{PAYMENT_METHOD_LABELS[payment.method]}</dt>
            <dd>
              <PosMoney value={payment.amountPaisa} />
            </dd>
          </div>
        ))}
      </dl>
      <dl className="flex flex-col gap-1 rounded-md border p-3 text-sm">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Expected in the drawer</dt>
          <dd>
            <PosMoney value={report.cash.expectedPaisa} className="font-semibold" />
          </dd>
        </div>
        {report.cash.countedPaisa !== null ? (
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Counted</dt>
            <dd>
              <PosMoney value={report.cash.countedPaisa} />
            </dd>
          </div>
        ) : null}
        {report.cash.variancePaisa !== null ? (
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Over / short</dt>
            <dd
              className={cn(
                "font-semibold",
                report.cash.variancePaisa < 0
                  ? "text-destructive-strong"
                  : report.cash.variancePaisa > 0
                    ? "text-warning-strong"
                    : "text-success-strong",
              )}
            >
              <PosMoney value={report.cash.variancePaisa} />
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

/** The X report: the shift so far (POS-12). */
function XReportDialogBody({
  pos,
  shift,
  open,
  onOpenChange,
}: {
  pos: PosController;
  shift: ShiftDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [report, setReport] = useState<ShiftReportDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    pos.source
      .xReport(shift.id)
      .then(setReport)
      .catch((failure: unknown) => setError(errorText(failure)));
  }, [open, pos.source, shift.id]);
  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`X report · ${shift.number}`}
      className="max-w-2xl"
    >
      {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
      {report ? (
        <ReportSummary report={report} />
      ) : !error ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : null}
    </PosDialog>
  );
}

/** Blind close: count the drawer note by note; the Z report then shows over or short (POS-11). */
function CloseShiftDialogBody({
  pos,
  shift,
  open,
  onOpenChange,
  onClosed,
}: {
  pos: PosController;
  shift: ShiftDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onClosed: () => void;
}) {
  const [counts, setCounts] = useState<Counts>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [report, setReport] = useState<ShiftReportDto | null>(null);
  const counted = denominationTotal(countsOf(counts));
  const offline = offlineCounts(useOfflineQueue(pos.source.offline), pos.source.session.user.id);
  const close = async () => {
    if (pos.cart.lines.length > 0)
      return setError("Finish, hold or void the bill on the counter first");
    // POS-28: an offline bill is accepted only while its shift is open.
    if (offline.waiting > 0)
      return setError(
        `${offline.waiting} offline bill${offline.waiting === 1 ? " is" : "s are"} still waiting to be sent. Send ${offline.waiting === 1 ? "it" : "them"} before closing the shift (header → Offline bills).`,
      );
    setPending(true);
    setError(null);
    try {
      setReport(
        await pos.source.closeShift(shift.id, {
          denominations: countsOf(counts),
          note: note.trim() || null,
        }),
      );
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };
  return (
    <PosDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && report) onClosed();
        onOpenChange(next);
      }}
      title={report ? `Z report · ${shift.number}` : "Close shift"}
      description={
        report
          ? "The shift is closed."
          : "Count every note and coin in the drawer. The expected amount is shown after you close."
      }
      className="max-w-2xl"
      footer={
        report ? (
          <PosButton
            variant="primary"
            size="lg"
            onClick={() => {
              onOpenChange(false);
              onClosed();
            }}
          >
            Done
          </PosButton>
        ) : (
          <>
            <PosButton onClick={() => onOpenChange(false)}>Cancel</PosButton>
            <PosButton
              variant="destructive"
              onClick={() => void close()}
              disabled={pending}
              aria-busy={pending}
            >
              <Lock aria-hidden />
              Close with {formatBDT(counted)}
            </PosButton>
          </>
        )
      }
    >
      {report ? (
        <ReportSummary report={report} />
      ) : (
        <>
          <DenominationGrid counts={counts} onChange={setCounts} />
          <PosField id="pos-close-note" label="Note (optional)">
            <PosInput
              id="pos-close-note"
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
            />
          </PosField>
          {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
        </>
      )}
    </PosDialog>
  );
}

/** Mounted only while open, so every opening starts from a clean form. */
export function CashDialog(props: Parameters<typeof CashDialogBody>[0]) {
  return props.open ? <CashDialogBody {...props} /> : null;
}

/** Mounted only while open, so every opening starts from a clean form. */
export function XReportDialog(props: Parameters<typeof XReportDialogBody>[0]) {
  return props.open ? <XReportDialogBody {...props} /> : null;
}

/** Mounted only while open, so every opening starts from a clean form. */
export function CloseShiftDialog(props: Parameters<typeof CloseShiftDialogBody>[0]) {
  return props.open ? <CloseShiftDialogBody {...props} /> : null;
}
