"use client";

import {
  formatQty,
  milliQty,
  type BinDto,
  type MilliQty,
  type PutawayTaskDto,
} from "@supershop/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownToLine, ArrowLeft, CloudOff, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { QtyInput } from "@/components/qty-input";
import { ScanField } from "@/components/scan-field";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { itemName } from "@/features/inventory/item-name";
import { receiveScan } from "@/features/purchasing/receipt-lines";
import { fetchAllPages } from "@/features/settings/api";
import { errorMessage } from "@/features/settings/common";
import {
  putawaySource,
  stockLineText,
  SUGGESTION_LABELS,
  warehouseKeys,
} from "@/features/warehouse/api";
import { api } from "@/lib/api";
import { completePutaway, isOffline, usePutawayQueue } from "./putaway-queue";
import { binByCode, tasksBySku } from "./scan-match";
import { useBranchLock } from "./branch-lock";

const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";

type Message = { text: string; tone: "neutral" | "error" } | null;

/** One task: scan the bin, check the count, confirm with one big button. */
function TaskStep({
  task,
  onBack,
  onDone,
  onQueued,
}: {
  task: PutawayTaskDto;
  onBack: () => void;
  onDone: () => void;
  onQueued: (entry: { binId: string; binCode: string; qtyMilli?: number }) => void;
}) {
  const bins = useQuery({
    queryKey: [...warehouseKeys.all, "location-bins", task.location.id],
    queryFn: () =>
      fetchAllPages<BinDto>("/bins", {
        locationId: task.location.id,
        status: "active",
        sort: "sortOrder",
      }),
    staleTime: 5 * 60_000,
  });
  const [bin, setBin] = useState<BinDto | null>(null);
  const [qty, setQty] = useState<MilliQty | null>(milliQty(task.qtyMilli));
  const [message, setMessage] = useState<Message>(null);
  const [saving, setSaving] = useState(false);
  const unit = task.variant.unitCode;
  const qtyProblem =
    qty === null || qty <= 0
      ? "Enter how much"
      : qty > task.qtyMilli
        ? `At most ${formatQty(milliQty(task.qtyMilli))} ${unit}`
        : null;
  const scanBin = async (code: string) => {
    // A scan straight after opening the task waits for the location's bins.
    const list = bins.data ?? (await bins.refetch()).data;
    if (!list) {
      setMessage({
        text: "Could not load the bins. Check the signal and scan again.",
        tone: "error",
      });
      return;
    }
    const found = binByCode(list, code);
    if (!found) {
      setMessage({ text: `No bin ${code.toUpperCase()} in ${task.location.name}.`, tone: "error" });
      return;
    }
    setBin(found);
    setMessage({ text: `Bin ${found.code} scanned.`, tone: "neutral" });
  };
  const confirm = async () => {
    if (!bin || qtyProblem || qty === null) return;
    const entry = {
      binId: bin.id,
      binCode: bin.code,
      ...(qty !== task.qtyMilli ? { qtyMilli: qty } : {}),
    };
    setSaving(true);
    try {
      await completePutaway({ taskId: task.id, ...entry });
      toast.success(`Put ${formatQty(milliQty(qty))} ${unit} into ${bin.code}`);
      onDone();
    } catch (error) {
      if (isOffline(error)) {
        onQueued(entry);
      } else {
        setMessage({ text: errorMessage(error), tone: "error" });
      }
    } finally {
      setSaving(false);
    }
  };
  const suggested = task.suggestedBin;
  const offSuggestion = bin && suggested && bin.id !== suggested.id;
  const room = bin?.freeMilli ?? null;
  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="self-start" onClick={onBack}>
        <ArrowLeft aria-hidden />
        All tasks
      </Button>
      <section
        aria-labelledby="task-title"
        className="flex flex-col gap-1 rounded-xl border bg-card p-4"
      >
        <h2 id="task-title" className="text-lg font-semibold">
          {stockLineText(task)}
        </h2>
        <p className="font-mono text-sm text-muted-foreground">{task.variant.sku}</p>
        <p className="text-2xl font-semibold tabular-nums">
          {formatQty(milliQty(task.qtyMilli))} {unit}
        </p>
        <p className="text-sm text-muted-foreground">
          {putawaySource(task)} · at {task.location.name}
        </p>
      </section>
      <div className="flex flex-col gap-1 rounded-xl border border-primary/40 bg-primary/5 p-4">
        <span className="text-sm text-muted-foreground">Go to bin</span>
        {suggested ? (
          <>
            <span className="font-mono text-3xl font-semibold">{suggested.code}</span>
            <span className="text-sm text-muted-foreground">
              {task.suggestionReason ? SUGGESTION_LABELS[task.suggestionReason] : "suggested"}
              {suggested.freeMilli === null
                ? ""
                : ` · room for ${formatQty(milliQty(suggested.freeMilli))}`}
            </span>
          </>
        ) : (
          <span className="text-base">No free bin to suggest — scan any bin with room.</span>
        )}
      </div>
      {bins.isError ? <ErrorState error={bins.error} onRetry={() => void bins.refetch()} /> : null}
      <ScanField
        id="scan-bin"
        label="Scan the bin label"
        placeholder="Bin code"
        onCode={(code) => void scanBin(code)}
        message={message?.text}
        tone={message?.tone}
      />
      {bin ? (
        <section aria-label="Confirm" className="flex flex-col gap-4 rounded-xl border bg-card p-4">
          <p className="text-base">
            Into <span className="font-mono font-semibold">{bin.code}</span>
            {room === null ? "" : ` (room for ${formatQty(milliQty(room))})`}
          </p>
          {offSuggestion ? (
            <p className="flex gap-2 text-sm text-warning-strong">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              Not the suggested bin {suggested.code}. Fine if the goods fit.
            </p>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="handheld-qty" className="text-sm font-medium">
              How much
            </label>
            <QtyInput
              id="handheld-qty"
              value={qty}
              onChange={setQty}
              unit={unit}
              allowsFraction={isWeighed(unit)}
            />
            {qtyProblem ? (
              <p className="text-sm text-destructive-strong">{qtyProblem}</p>
            ) : qty !== null && qty < task.qtyMilli ? (
              <p className="text-sm text-muted-foreground">
                {formatQty(milliQty(task.qtyMilli - qty))} {unit} stay as a new task.
              </p>
            ) : null}
          </div>
          <Button
            size="lg"
            className="h-16 text-lg"
            disabled={saving || Boolean(qtyProblem)}
            aria-busy={saving}
            onClick={() => void confirm()}
          >
            <ArrowDownToLine aria-hidden />
            Put {qty !== null && !qtyProblem ? formatQty(qty) : ""} into {bin.code}
          </Button>
        </section>
      ) : null}
    </div>
  );
}

/** `/m/putaway` (WMS-03): open put-away tasks of the branch, one at a time, by scanning. */
export function HandheldPutaway() {
  const { activeBranch } = useSession();
  const queryClient = useQueryClient();
  const query = { status: "open", sort: "createdAt", pageSize: 100 } as const;
  const tasks = useQuery({
    queryKey: warehouseKeys.putaway({ ...query, branch: activeBranch?.id ?? null, handheld: true }),
    // Only the branch this handheld works in (the switcher in the header changes it).
    queryFn: () =>
      api.list<PutawayTaskDto>("/putaway-tasks", {
        query: { ...query, branchId: activeBranch?.id },
      }),
  });
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: warehouseKeys.all }),
      queryClient.invalidateQueries({ queryKey: ["inventory"] }),
    ]);
  const queue = usePutawayQueue(() => void refresh());
  const [taskId, setTaskId] = useState<string | null>(null);
  useBranchLock(
    taskId ? "A put-away is open. Finish it or go back to the list, then change branch." : null,
  );
  const [filter, setFilter] = useState<{ code: string; ids: readonly string[] } | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [looking, setLooking] = useState(false);
  const queued = new Set(queue.queue.map((entry) => entry.taskId));
  const open = (tasks.data?.data ?? []).filter((task) => !queued.has(task.id));
  const task = open.find((entry) => entry.id === taskId) ?? null;

  const scanProduct = async (code: string) => {
    let matches = tasksBySku(open, code);
    if (matches.length === 0) {
      setLooking(true);
      try {
        const found = await receiveScan(code);
        matches = found ? open.filter((entry) => entry.variant.id === found.variantId) : [];
        if (found && matches.length === 0) {
          setMessage({
            text: `No put-away waiting for ${found.productName}.`,
            tone: "error",
          });
          return;
        }
      } catch (error) {
        setMessage({
          text: isOffline(error)
            ? "No signal to look the barcode up. Tap the task instead."
            : `Could not look up ${code}. Tap the task instead.`,
          tone: "error",
        });
        return;
      } finally {
        setLooking(false);
      }
    }
    if (matches.length === 0) {
      setMessage({ text: `Nothing waiting for ${code}.`, tone: "error" });
    } else if (matches.length === 1 && matches[0]) {
      setMessage(null);
      setFilter(null);
      setTaskId(matches[0].id);
    } else {
      setMessage({ text: `${matches.length} tasks for this product.`, tone: "neutral" });
      setFilter({ code, ids: matches.map((entry) => entry.id) });
    }
  };

  if (task)
    return (
      <TaskStep
        key={task.id}
        task={task}
        onBack={() => setTaskId(null)}
        onDone={() => {
          setTaskId(null);
          setFilter(null);
          void refresh();
        }}
        onQueued={(entry) => {
          queue.add({
            taskId: task.id,
            ...entry,
            label: `${itemName(task.variant)} → ${entry.binCode}`,
            queuedAt: new Date().toISOString(),
          });
          toast.info("No signal: saved on this phone, sends when it is back");
          setTaskId(null);
          setFilter(null);
        }}
      />
    );

  const shown = filter ? open.filter((entry) => filter.ids.includes(entry.id)) : open;
  return (
    <div className="flex flex-col gap-4">
      {queue.queue.length > 0 ? (
        <section
          aria-label="Waiting to send"
          className="flex flex-col gap-2 rounded-xl border border-warning/50 bg-warning/10 p-4"
        >
          <p className="flex items-center gap-2 font-medium">
            <CloudOff className="size-5" aria-hidden />
            {queue.queue.length} put-away{queue.queue.length === 1 ? "" : "s"} waiting to send
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {queue.queue.map((entry) => (
              <li key={entry.taskId} className="flex items-start justify-between gap-2">
                <span>
                  {entry.label}
                  {entry.error ? (
                    <span className="block text-destructive-strong">Refused: {entry.error}</span>
                  ) : null}
                </span>
                {entry.error ? (
                  <Button variant="ghost" size="sm" onClick={() => queue.dismiss(entry.taskId)}>
                    Dismiss
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          <Button
            variant="outline"
            className="self-start"
            disabled={queue.sending}
            aria-busy={queue.sending}
            onClick={() => void queue.flush()}
          >
            <RefreshCw aria-hidden />
            Send now
          </Button>
        </section>
      ) : null}
      <ScanField
        id="scan-product"
        label="Scan a product to find its task"
        placeholder="Barcode or SKU"
        busy={looking}
        onCode={(code) => void scanProduct(code)}
        message={message?.text}
        tone={message?.tone}
      />
      {filter ? (
        <Button variant="outline" className="self-start" onClick={() => setFilter(null)}>
          Show every task
        </Button>
      ) : null}
      {tasks.isPending ? (
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      ) : tasks.isError ? (
        <ErrorState error={tasks.error} onRetry={() => void tasks.refetch()} />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={ArrowDownToLine}
          title="Nothing to put away"
          description="Goods received into a location with bins show up here to be shelved."
          as="h2"
        />
      ) : (
        <section aria-labelledby="putaway-list" className="flex flex-col gap-3">
          <h2 id="putaway-list" className="text-sm font-medium text-muted-foreground">
            {shown.length} to put away, oldest first
          </h2>
          <ul className="flex flex-col gap-3">
            {shown.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className="flex min-h-20 w-full flex-col gap-1 rounded-xl border bg-card p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                  onClick={() => {
                    setMessage(null);
                    setTaskId(entry.id);
                  }}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{stockLineText(entry)}</span>
                    <span className="shrink-0 text-lg font-semibold tabular-nums">
                      {formatQty(milliQty(entry.qtyMilli))} {entry.variant.unitCode}
                    </span>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {entry.suggestedBin ? (
                      <>
                        Bin <span className="font-mono">{entry.suggestedBin.code}</span> ·{" "}
                      </>
                    ) : (
                      "No bin suggested · "
                    )}
                    {putawaySource(entry)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
