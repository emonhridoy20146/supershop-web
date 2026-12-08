import {
  E_RECEIPT_CHANNEL_LABELS,
  E_RECEIPT_CHANNELS,
  uuidv7,
  type ReceiptCaptureDto,
} from "@supershop/shared";
import { useEffect, useRef, useState } from "react";
import type { PosEReceipts } from "../data-source";
import {
  captureText,
  eReceiptBody,
  eReceiptOutcome,
  eReceiptProblem,
  type ChannelChoice,
} from "../e-receipt-model";
import type { PaidBill } from "../offline";
import { errorText, type PosController } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosField, PosInput } from "../ui/field";
import { PosSelect } from "../ui/select";

/** How often the counter asks whether the customer has filled in the display QR page. */
const CAPTURE_POLL_MS = 2000;

/**
 * POS-33 (D-195): the paid bill's receipt link by WhatsApp, e-mail or SMS — to the bill's
 * customer, a number or address typed here, or one the customer leaves on the display's QR page.
 */
function EReceiptDialogBody({
  pos,
  eReceipts,
  bill,
  hasCustomer,
  open,
  onOpenChange,
  onDisplayQr,
}: {
  pos: PosController;
  eReceipts: PosEReceipts;
  bill: PaidBill;
  hasCustomer: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Puts the QR page's address on the customer display, or takes it off (null). */
  onDisplayQr: (url: string | null) => void;
}) {
  const [channel, setChannel] = useState<ChannelChoice>("auto");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [capture, setCapture] = useState<ReceiptCaptureDto | null>(null);

  const finish = (text: string) => {
    pos.notify("success", text);
    onDisplayQr(null);
    onOpenChange(false);
  };

  const send = async (request: Parameters<PosEReceipts["send"]>[1]) => {
    setPending(true);
    setError(null);
    try {
      const outcome = eReceiptOutcome(await eReceipts.send(bill.id, request));
      if (outcome.sent) finish(outcome.text);
      else setError(outcome.text);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  const submit = () => {
    const form = { channel, phone, email };
    const problem = eReceiptProblem(form, hasCustomer);
    if (problem) return setError(problem);
    void send(eReceiptBody(form));
  };

  const showQr = async () => {
    setPending(true);
    setError(null);
    try {
      const created = await eReceipts.createCapture(uuidv7());
      if (!created.url) throw new Error("The QR page could not be opened; try again");
      setCapture(created.capture);
      onDisplayQr(created.url);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  };

  // While the QR is up, follow it; once the customer has answered, send to what they left.
  // The latest `send` and `onDisplayQr` sit in a ref so the poll restarts only per capture.
  const latest = useRef({ send, onDisplayQr });
  useEffect(() => {
    latest.current = { send, onDisplayQr };
  });
  const captureId = capture?.id ?? null;
  const waiting = capture?.status === "open";
  useEffect(() => {
    if (!captureId || !waiting) return;
    const check = async () => {
      try {
        const next = await eReceipts.getCapture(captureId);
        setCapture(next);
        if (next.status !== "open") latest.current.onDisplayQr(null);
        if (next.status === "captured") await latest.current.send({ captureId });
      } catch (failure) {
        setError(errorText(failure));
      }
    };
    const timer = window.setInterval(() => void check(), CAPTURE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [captureId, waiting, eReceipts]);

  const close = (next: boolean) => {
    if (!next) onDisplayQr(null);
    onOpenChange(next);
  };

  return (
    <PosDialog
      open={open}
      onOpenChange={close}
      title="Send the receipt"
      description={`Bill ${bill.invoiceNo}: the customer gets a link to the receipt by WhatsApp, e-mail or SMS.`}
      footer={
        <>
          <PosButton onClick={() => close(false)}>Cancel</PosButton>
          <PosButton
            variant="primary"
            type="submit"
            form="pos-e-receipt"
            disabled={pending || waiting}
            aria-busy={pending}
          >
            {pending ? "Sending…" : "Send"}
          </PosButton>
        </>
      }
    >
      <form
        id="pos-e-receipt"
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <PosField id="pos-e-receipt-channel" label="Send by">
          <PosSelect
            id="pos-e-receipt-channel"
            value={channel}
            onChange={(event) => {
              setChannel(event.target.value as ChannelChoice);
              setError(null);
            }}
          >
            <option value="auto">The shop&apos;s usual order</option>
            {E_RECEIPT_CHANNELS.map((name) => (
              <option key={name} value={name}>
                {E_RECEIPT_CHANNEL_LABELS[name]}
              </option>
            ))}
          </PosSelect>
        </PosField>
        <PosField
          id="pos-e-receipt-phone"
          label="Mobile number"
          hint={hasCustomer ? "Leave empty to use the customer's number" : undefined}
        >
          <PosInput
            id="pos-e-receipt-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            autoFocus
            placeholder="01712-345678"
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              setError(null);
            }}
          />
        </PosField>
        <PosField id="pos-e-receipt-email" label="E-mail">
          <PosInput
            id="pos-e-receipt-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            placeholder="name@mail.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(null);
            }}
          />
        </PosField>
        <div className="flex flex-col gap-2 rounded-md border border-dashed p-3 text-sm">
          <p>
            Or let the customer type it on the customer display: they scan the QR with their phone.
          </p>
          {capture ? (
            <p role="status" className="font-medium">
              {captureText(capture)}
            </p>
          ) : null}
          <PosButton
            size="sm"
            className="self-start"
            onClick={() => void showQr()}
            disabled={pending || waiting}
          >
            {capture && !waiting ? "Show a new QR" : "Show a QR on the display"}
          </PosButton>
        </div>
        {error ? (
          <p role="alert" className="text-sm font-medium text-destructive-strong">
            {error}
          </p>
        ) : null}
      </form>
    </PosDialog>
  );
}

/** Mounted only while open, so every opening starts from a clean form. */
export function EReceiptDialog(props: Parameters<typeof EReceiptDialogBody>[0]) {
  return props.open ? <EReceiptDialogBody {...props} /> : null;
}
