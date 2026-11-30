import { useState, useSyncExternalStore } from "react";
import type { OfflineQueueState, PosOfflineQueue, QueuedBill } from "../data-source";
import type { PosDevices } from "../devices";
import { errorText, type PosController } from "../use-pos";
import { PosButton } from "../ui/button";
import { PosDialog } from "../ui/dialog";
import { PosAlert } from "../ui/field";
import { PosMoney } from "../ui/money";

const NO_QUEUE: OfflineQueueState = { online: true, bills: [], uploading: false };
const noSubscribe = () => () => undefined;
const noSnapshot = () => NO_QUEUE;

/** The counter's offline bills (POS-28); an empty, online state when the host keeps none. */
export function useOfflineQueue(queue: PosOfflineQueue | undefined): OfflineQueueState {
  return useSyncExternalStore(
    queue ? queue.subscribe : noSubscribe,
    queue ? queue.snapshot : noSnapshot,
    noSnapshot,
  );
}

/** Counts for the header and the shift close: this cashier's waiting and refused bills. */
export function offlineCounts(state: OfflineQueueState, userId: string) {
  const mine = state.bills.filter((bill) => bill.userId === userId);
  return {
    waiting: mine.filter((bill) => !bill.refused).length,
    refused: state.bills.filter((bill) => bill.refused).length,
    others: state.bills.filter((bill) => bill.userId !== userId && !bill.refused).length,
  };
}

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

function BillRow({
  bill,
  mine,
  canDiscard,
  onPrint,
  onDiscard,
}: {
  bill: QueuedBill;
  mine: boolean;
  canDiscard: boolean;
  onPrint: () => void;
  onDiscard: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-mono text-sm">{bill.receipt.invoiceNo}</span>
        <PosMoney value={bill.totalPaisa} className="font-semibold" />
      </div>
      <p className="text-xs text-muted-foreground">
        Sold {time(bill.queuedAt)} · {bill.userName}
        {bill.attempts > 0 && !bill.refused ? ` · tried ${bill.attempts}×` : ""}
      </p>
      {bill.refused ? (
        <PosAlert tone="destructive">
          Refused: {bill.refused.message} A manager enters this bill by hand from the printed copy.
        </PosAlert>
      ) : !mine ? (
        <p className="text-xs text-warning-strong">
          Sent when {bill.userName} signs in at this counter (their shift must be open).
        </p>
      ) : bill.lastError ? (
        <p className="text-xs text-muted-foreground">Last try: {bill.lastError}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <PosButton size="sm" onClick={onPrint}>
          Print a copy
        </PosButton>
        {bill.refused && canDiscard ? (
          confirming ? (
            <>
              <PosButton size="sm" variant="destructive" onClick={onDiscard}>
                Entered by hand — remove
              </PosButton>
              <PosButton size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                Keep
              </PosButton>
            </>
          ) : (
            <PosButton size="sm" variant="ghost" onClick={() => setConfirming(true)}>
              Remove…
            </PosButton>
          )
        ) : null}
      </div>
    </li>
  );
}

/** POS-28: the bills kept in this browser while the server was out of reach. */
function OfflineBillsDialogBody({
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
  const queue = pos.source.offline;
  const state = useOfflineQueue(queue);
  const session = pos.source.session;
  const counts = offlineCounts(state, session.user.id);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setError(null);
    try {
      await queue?.uploadNow();
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  return (
    <PosDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Offline bills"
      description={
        state.online
          ? "Bills made while the server could not be reached. They are sent in the order they were sold."
          : "The server cannot be reached. Bills are kept in this browser and sent when the connection is back — keep this browser and do not clear its data."
      }
      footer={
        <>
          <PosButton onClick={() => onOpenChange(false)}>Close</PosButton>
          <PosButton
            variant="primary"
            disabled={counts.waiting === 0 || state.uploading}
            aria-busy={state.uploading}
            onClick={() => void send()}
          >
            {state.uploading ? "Sending…" : "Send now"}
          </PosButton>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {error ? <PosAlert tone="destructive">{error}</PosAlert> : null}
        {state.bills.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">
            No offline bills. Everything has reached the server.
          </p>
        ) : (
          <ul className="flex flex-col divide-y" aria-label="Offline bills">
            {state.bills.map((bill) => (
              <BillRow
                key={bill.id}
                bill={bill}
                mine={bill.userId === session.user.id}
                canDiscard={session.can("sale.review")}
                onPrint={() =>
                  void Promise.resolve(
                    devices.printReceipt({ ...bill.receipt, duplicate: true }, {}),
                  ).catch((failure: unknown) => setError(errorText(failure)))
                }
                onDiscard={() =>
                  void queue
                    ?.discard(bill.id)
                    .catch((failure: unknown) => setError(errorText(failure)))
                }
              />
            ))}
          </ul>
        )}
      </div>
    </PosDialog>
  );
}

export function OfflineBillsDialog(props: Parameters<typeof OfflineBillsDialogBody>[0]) {
  return props.open ? <OfflineBillsDialogBody {...props} /> : null;
}
