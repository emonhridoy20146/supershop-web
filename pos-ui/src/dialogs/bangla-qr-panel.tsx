import { uuidv7, type PaymentIntentDto } from "@supershop/shared";
import { QrCode, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PosQrPayments } from "../data-source";
import { countdownText, qrOverText, qrPhase, qrSecondsLeft, QR_POLL_MS } from "../payment-model";
import { errorText } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosAlert, PosField, PosInput } from "../ui/field";
import { PosMoney } from "../ui/money";
import { QrSvg } from "../ui/qr-svg";

const TICK_MS = 1_000;
const TRANSACTION_ID_MAX = 60;

/**
 * POS-25 (D-170): one dynamic Bangla QR at a time. Shows it, asks the server every few seconds
 * whether the acquirer has reported it paid, and hands the paid QR to the bill once. A QR still
 * waiting when the payment screen closes is cancelled, so it cannot be paid by mistake later.
 */
export function useBanglaQr(
  qr: PosQrPayments | undefined,
  terminalId: string | null,
  onPaid: (intent: PaymentIntentDto) => void,
) {
  const [intent, setIntent] = useState<PaymentIntentDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const handed = useRef(new Set<string>());
  const waitingId = useRef<string | null>(null);
  const phase = intent ? qrPhase(intent, now) : null;

  /** The latest word on the QR: paid goes to the bill (once), anything else is shown. */
  const settle = useCallback(
    (latest: PaymentIntentDto) => {
      if (latest.status !== "paid") {
        setIntent(latest);
        return;
      }
      waitingId.current = null;
      setIntent(null);
      if (handed.current.has(latest.id)) return;
      handed.current.add(latest.id);
      onPaid(latest);
    },
    [onPaid],
  );

  useEffect(() => {
    waitingId.current = phase === "waiting" && intent ? intent.id : null;
  }, [intent, phase]);

  useEffect(() => {
    if (!qr || !intent || phase !== "waiting") return;
    let stopped = false;
    const id = intent.id;
    const ask = async () => {
      try {
        const latest = await qr.get(id);
        if (!stopped) settle(latest);
      } catch {
        // A missed answer is asked again at the next tick; the countdown keeps running.
      }
    };
    const poll = window.setInterval(() => void ask(), QR_POLL_MS);
    const tick = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => {
      stopped = true;
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [intent, phase, qr, settle]);

  useEffect(
    () => () => {
      const open = waitingId.current;
      if (!qr || !open) return;
      void (async () => {
        try {
          await qr.cancel(open);
        } catch {
          // Paid in the same moment, or the server is out of reach: the back office lists it.
        }
      })();
    },
    [qr],
  );

  const show = async (amountPaisa: number) => {
    if (!qr || !terminalId) return;
    setError(null);
    setBusy(true);
    try {
      const created = await qr.create({ id: uuidv7(), terminalId, amountPaisa, billRef: null });
      setNow(Date.now());
      settle(created);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!qr || !intent) return;
    setError(null);
    setBusy(true);
    try {
      await qr.cancel(intent.id);
      waitingId.current = null;
      setIntent(null);
    } catch (failure) {
      setError(errorText(failure));
      // It may have been paid meanwhile: take the server's word for it.
      try {
        settle(await qr.get(intent.id));
      } catch {
        // Still shown; the next try tells.
      }
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (transactionId: string): Promise<boolean> => {
    if (!qr || !intent) return false;
    setError(null);
    setBusy(true);
    try {
      settle(await qr.confirm(intent.id, transactionId));
      return true;
    } catch (failure) {
      setError(errorText(failure));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const dismiss = () => {
    setIntent(null);
    setError(null);
  };

  return {
    intent,
    phase,
    secondsLeft: intent ? qrSecondsLeft(intent.expiresAt, now) : 0,
    busy,
    error,
    show,
    cancel,
    confirm,
    dismiss,
  };
}

export type BanglaQrState = ReturnType<typeof useBanglaQr>;

/** The QR on the counter's screen, its countdown, and the cashier's ways out. */
export function BanglaQrPanel({ state }: { state: BanglaQrState }) {
  const [confirming, setConfirming] = useState(false);
  const [transactionId, setTransactionId] = useState("");
  const [missing, setMissing] = useState(false);
  const { intent, phase } = state;
  if (!intent) return state.error ? <PosAlert tone="destructive">{state.error}</PosAlert> : null;
  const waiting = phase === "waiting";

  const submit = async () => {
    const typed = transactionId.trim();
    setMissing(typed === "");
    if (typed === "") return;
    if (await state.confirm(typed)) {
      setConfirming(false);
      setTransactionId("");
    }
  };

  return (
    <section
      aria-label="Bangla QR payment"
      className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3"
    >
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
        {waiting && intent.qrPayload ? (
          <QrSvg
            text={intent.qrPayload}
            label={`Bangla QR code for ${intent.reference}`}
            className="size-44 shrink-0 rounded-md bg-paper p-1"
          />
        ) : (
          <span className="flex size-44 shrink-0 items-center justify-center rounded-md border border-dashed text-muted-foreground">
            <QrCode className="size-12" aria-hidden />
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-sm text-muted-foreground">Bangla QR</span>
          <PosMoney value={intent.amountPaisa} className="text-3xl font-bold" />
          <span className="font-mono text-xs break-all text-muted-foreground">
            {intent.reference}
          </span>
          {waiting ? (
            <p role="status" className="text-sm">
              Waiting for the customer to pay · good for{" "}
              <span className="font-mono tabular-nums">{countdownText(state.secondsLeft)}</span>
            </p>
          ) : (
            <PosAlert tone="warning">{qrOverText(intent)}</PosAlert>
          )}
        </div>
      </div>
      {confirming ? (
        <form
          noValidate
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <PosField
            id="pos-qr-transaction"
            label="Transaction ID from the customer's app"
            error={missing ? "Enter the transaction ID" : null}
            className="flex-1"
          >
            <PosInput
              id="pos-qr-transaction"
              autoComplete="off"
              maxLength={TRANSACTION_ID_MAX}
              value={transactionId}
              aria-invalid={missing || undefined}
              aria-describedby={missing ? "pos-qr-transaction-error" : undefined}
              onChange={(event) => setTransactionId(event.target.value)}
              className="font-mono"
              autoFocus
            />
          </PosField>
          <PosButton type="submit" variant="secondary" disabled={state.busy} aria-busy={state.busy}>
            {state.busy ? "Confirming…" : "Confirm payment"}
          </PosButton>
        </form>
      ) : null}
      {state.error ? <PosAlert tone="destructive">{state.error}</PosAlert> : null}
      <div className="flex flex-wrap gap-2">
        {!confirming && intent.status !== "cancelled" && intent.status !== "failed" ? (
          <PosButton onClick={() => setConfirming(true)}>The customer has paid</PosButton>
        ) : null}
        {waiting ? (
          <PosButton
            variant="ghost"
            onClick={() => void state.cancel()}
            disabled={state.busy}
            aria-busy={state.busy}
          >
            <X aria-hidden />
            Cancel the QR
          </PosButton>
        ) : (
          <PosButton variant="ghost" onClick={state.dismiss}>
            <X aria-hidden />
            Close
          </PosButton>
        )}
      </div>
    </section>
  );
}
