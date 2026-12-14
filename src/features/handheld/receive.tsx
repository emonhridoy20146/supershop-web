"use client";

import { formatQty, milliQty, type ShipmentDto } from "@supershop/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CloudOff, PackageCheck, Truck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { QtyInput } from "@/components/qty-input";
import { ScanField } from "@/components/scan-field";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { itemName } from "@/features/inventory/item-name";
import { receiveScan } from "@/features/purchasing/receipt-lines";
import { serialsRefusal } from "@/features/serials/serial-prompt";
import { errorMessage } from "@/features/settings/common";
import { warehouseKeys } from "@/features/warehouse/api";
import {
  driverText,
  previewDiscrepancies,
  receiveProblems,
  type ReceiveCount,
} from "@/features/warehouse/distribution";
import { api } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { isOffline } from "./putaway-queue";
import { addScan, draftKey, emptyCounts, lineBySku, parseDraft } from "./receive-count";
import { useBranchLock } from "./branch-lock";

const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";
const qty = (value: number, unit: string) => `${formatQty(milliQty(value))} ${unit}`;

type Message = { text: string; tone: "neutral" | "error" } | null;

function readDraft(shipment: ShipmentDto) {
  try {
    return parseDraft(window.localStorage.getItem(draftKey(shipment.id)), shipment.lines);
  } catch {
    return null;
  }
}

function writeDraft(
  shipmentId: string,
  counts: Record<string, ReceiveCount>,
  pendingSend: boolean,
) {
  try {
    window.localStorage.setItem(draftKey(shipmentId), JSON.stringify({ counts, pendingSend }));
  } catch {
    // Storage blocked: the count lives only while the page is open.
  }
}

function clearDraft(shipmentId: string) {
  try {
    window.localStorage.removeItem(draftKey(shipmentId));
  } catch {
    // Nothing kept.
  }
}

/** One shipment: scan everything in, mark damage, then receive it in one go. */
function CountStep({
  shipment,
  onBack,
  onDone,
}: {
  shipment: ShipmentDto;
  onBack: () => void;
  onDone: () => void;
}) {
  const [counts, setCounts] = useState<Record<string, ReceiveCount>>(
    () => readDraft(shipment)?.counts ?? emptyCounts(shipment.lines),
  );
  const [pending, setPending] = useState(() => readDraft(shipment)?.pendingSend ?? false);
  const [message, setMessage] = useState<Message>(null);
  const [looking, setLooking] = useState(false);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  const problems = receiveProblems(shipment.lines, counts);
  const discrepancies = previewDiscrepancies(shipment.lines, counts);
  const update = (next: Record<string, ReceiveCount>) => {
    setCounts(next);
    writeDraft(shipment.id, next, pending);
  };
  const send = useCallback(
    async (current: Record<string, ReceiveCount>) => {
      if (sending.current) return;
      sending.current = true;
      setSaving(true);
      try {
        const received = await api.post<ShipmentDto>(`/shipments/${shipment.id}/receive`, {
          lines: shipment.lines.map((line) => ({
            itemId: line.itemId,
            receivedMilli: current[line.itemId]?.receivedMilli ?? 0,
            damagedMilli: current[line.itemId]?.damagedMilli ?? 0,
            note: null,
          })),
          note: null,
        });
        clearDraft(shipment.id);
        toast.success(
          received.discrepancies.length > 0
            ? `Received; ${received.discrepancies.length} discrepanc${received.discrepancies.length === 1 ? "y" : "ies"} raised`
            : "Received in full",
        );
        onDone();
      } catch (error) {
        if (isOffline(error)) {
          writeDraft(shipment.id, current, true);
          setPending(true);
          setMessage({
            text: "No signal: the count is kept on this phone and sent when the signal is back.",
            tone: "neutral",
          });
        } else {
          writeDraft(shipment.id, current, false);
          setPending(false);
          setMessage({
            text: serialsRefusal(error)
              ? `${errorMessage(error)}. Less of a serial-tracked item arrived: receive this shipment on the back office (Warehouse → Shipments), where each serial is scanned.`
              : errorMessage(error),
            tone: "error",
          });
        }
      } finally {
        sending.current = false;
        setSaving(false);
      }
    },
    [onDone, shipment.id, shipment.lines],
  );
  useEffect(() => {
    if (!pending) return;
    const online = () => void send(counts);
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [pending, counts, send]);

  const scan = async (code: string) => {
    let line = lineBySku(shipment.lines, code);
    let step = 1000;
    if (!line) {
      setLooking(true);
      try {
        const found = await receiveScan(code);
        line = found
          ? (shipment.lines.find((entry) => entry.variant.id === found.variantId) ?? null)
          : null;
        if (found && found.packQtyMilli > 0) step = found.packQtyMilli;
        if (found?.gs1?.count) step = found.gs1.count * 1000;
      } catch (error) {
        setMessage({
          text: isOffline(error)
            ? "No signal to read that barcode. Scan the SKU label, or type the count."
            : errorMessage(error),
          tone: "error",
        });
        return;
      } finally {
        setLooking(false);
      }
    }
    if (!line) {
      setMessage({ text: `${code} is not on this shipment.`, tone: "error" });
      return;
    }
    const next = addScan(counts, line.itemId, step);
    update(next);
    const unit = line.variant.unitCode;
    setMessage({
      text: `+${qty(step, unit)} ${itemName(line.variant)}: ${qty(next[line.itemId]?.receivedMilli ?? 0, unit)} of ${qty(line.dispatchedMilli ?? 0, unit)}`,
      tone: "neutral",
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="self-start" onClick={onBack}>
        <ArrowLeft aria-hidden />
        All shipments
      </Button>
      <section
        aria-labelledby="receive-title"
        className="flex flex-col gap-1 rounded-xl border bg-card p-4"
      >
        <h2 id="receive-title" className="font-mono text-lg font-semibold">
          {shipment.number}
        </h2>
        <p className="text-sm text-muted-foreground">
          From {shipment.fromBranch.name} · {shipment.vehicle?.regNo ?? "no vehicle"} ·{" "}
          {driverText(shipment.driver)}
        </p>
      </section>
      {pending ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl border border-warning/50 bg-warning/10 p-3 text-sm"
        >
          <CloudOff className="size-5 shrink-0" aria-hidden />
          Waiting for a signal to send this count.
        </p>
      ) : null}
      <ScanField
        id="receive-scan"
        label="Scan each item as it comes off"
        placeholder="Barcode or SKU"
        busy={looking}
        onCode={(code) => void scan(code)}
        message={message?.text}
        tone={message?.tone}
      />
      <ul className="flex flex-col gap-3">
        {shipment.lines.map((line) => {
          const unit = line.variant.unitCode;
          const count = counts[line.itemId];
          const problem = problems[line.itemId];
          const received = count?.receivedMilli ?? 0;
          const sent = line.dispatchedMilli ?? 0;
          return (
            <li key={line.itemId} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
              <span className="flex items-start justify-between gap-2">
                <span className="font-semibold">{itemName(line.variant)}</span>
                <span
                  className={`shrink-0 tabular-nums ${received === sent ? "text-success-strong" : "text-muted-foreground"}`}
                >
                  {qty(received, unit)} / {qty(sent, unit)}
                </span>
              </span>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-muted-foreground">Counted</span>
                  <QtyInput
                    aria-label={`Counted of ${line.variant.sku}`}
                    value={
                      count?.receivedMilli === null || !count ? null : milliQty(count.receivedMilli)
                    }
                    onChange={(value) =>
                      update({
                        ...counts,
                        [line.itemId]: {
                          damagedMilli: count?.damagedMilli ?? 0,
                          receivedMilli: value,
                        },
                      })
                    }
                    unit={unit}
                    allowsFraction={isWeighed(unit)}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-muted-foreground">Of which damaged</span>
                  <QtyInput
                    aria-label={`Damaged of ${line.variant.sku}`}
                    value={milliQty(count?.damagedMilli ?? 0)}
                    onChange={(value) =>
                      update({
                        ...counts,
                        [line.itemId]: {
                          receivedMilli: count?.receivedMilli ?? 0,
                          damagedMilli: value ?? 0,
                        },
                      })
                    }
                    unit={unit}
                    allowsFraction={isWeighed(unit)}
                  />
                </div>
              </div>
              {problem && problem !== "Enter what arrived" ? (
                <p className="text-sm text-destructive-strong">{problem}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p role="status" className="rounded-xl bg-muted p-3 text-sm">
        {discrepancies.length === 0
          ? "Everything counted as sent."
          : `${discrepancies.length} line${discrepancies.length === 1 ? "" : "s"} will be raised as a discrepancy against ${shipment.fromBranch.name}.`}
      </p>
      <Button
        size="lg"
        className="h-16 text-lg"
        disabled={saving || Object.keys(problems).length > 0}
        aria-busy={saving}
        onClick={() => void send(counts)}
      >
        <PackageCheck aria-hidden />
        Receive the shipment
      </Button>
    </div>
  );
}

/** `/m/receive` (WMS-07): shipments on their way to this branch, counted in by scanning. */
export function HandheldReceive() {
  const { activeBranch } = useSession();
  const queryClient = useQueryClient();
  const shipments = useQuery({
    queryKey: warehouseKeys.shipments({ handheld: true, branch: activeBranch?.id ?? null }),
    queryFn: () =>
      api.list<ShipmentDto>("/shipments", {
        query: { direction: "in", status: "dispatched", pageSize: 100, sort: "dispatchedAt" },
      }),
  });
  const [shipmentId, setShipmentId] = useState<string | null>(null);
  useBranchLock(
    shipmentId ? "A receipt is open. Finish it or go back to the list, then change branch." : null,
  );
  const all = shipments.data?.data ?? [];
  const shipment = all.find((entry) => entry.id === shipmentId) ?? null;
  if (shipment)
    return (
      <CountStep
        key={shipment.id}
        shipment={shipment}
        onBack={() => setShipmentId(null)}
        onDone={() => {
          setShipmentId(null);
          void queryClient.invalidateQueries({ queryKey: warehouseKeys.all });
          void queryClient.invalidateQueries({ queryKey: ["inventory"] });
        }}
      />
    );
  if (shipments.isPending)
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  if (shipments.isError)
    return <ErrorState error={shipments.error} onRetry={() => void shipments.refetch()} />;
  if (all.length === 0)
    return (
      <EmptyState
        icon={Truck}
        title="Nothing on its way"
        description="Shipments dispatched to this branch show up here to be counted in."
        as="h2"
      />
    );
  return (
    <section aria-labelledby="receive-list" className="flex flex-col gap-3">
      <h2 id="receive-list" className="text-sm font-medium text-muted-foreground">
        {all.length} on the way here
      </h2>
      <ul className="flex flex-col gap-3">
        {all.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              className="flex min-h-20 w-full flex-col gap-1 rounded-xl border bg-card p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => setShipmentId(entry.id)}
            >
              <span className="font-mono font-semibold">{entry.number}</span>
              <span className="text-sm">
                From {entry.fromBranch.name} · {entry.lines.length} product
                {entry.lines.length === 1 ? "" : "s"}
              </span>
              <span className="text-sm text-muted-foreground">
                {entry.vehicle?.regNo ?? "No vehicle"} ·{" "}
                {entry.dispatchedAt ? `left ${formatRelative(entry.dispatchedAt)}` : "not left yet"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
