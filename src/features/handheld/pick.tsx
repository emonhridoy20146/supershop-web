"use client";

import {
  formatQty,
  milliQty,
  type MilliQty,
  type PickLineDto,
  type PickListDto,
} from "@supershop/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCheck,
  ClipboardList,
  CloudOff,
  PackageCheck,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { QtyInput } from "@/components/qty-input";
import { ScanField } from "@/components/scan-field";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { itemName } from "@/features/inventory/item-name";
import { errorMessage } from "@/features/settings/common";
import { stockLineText, warehouseKeys } from "@/features/warehouse/api";
import { PICK_LIST_STATUS, pickProgress } from "@/features/warehouse/distribution";
import { api, ApiError } from "@/lib/api";
import { usePickQueue, sendPick } from "./pick-queue";
import { isOffline } from "./putaway-queue";
import { useBranchLock } from "./branch-lock";

const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";
const qty = (value: number, unit: string) => `${formatQty(milliQty(value))} ${unit}`;

/** The next line to walk to: the first not yet picked (nor waiting to send), in walking order. */
export function nextLine<T extends Pick<PickLineDto, "id" | "lineNo" | "pickedMilli">>(
  lines: readonly T[],
  queued: ReadonlySet<string>,
): T | null {
  return (
    [...lines]
      .sort((a, b) => a.lineNo - b.lineNo)
      .find((line) => line.pickedMilli === null && !queued.has(line.id)) ?? null
  );
}

type Message = { text: string; tone: "neutral" | "error" } | null;

/** One line: scan the bin, scan the product, confirm the count. */
function LineStep({
  list,
  line,
  done,
  onPicked,
  onQueued,
}: {
  list: PickListDto;
  line: PickLineDto;
  done: number;
  onPicked: () => void;
  onQueued: (body: { pickedMilli: number; binCode?: string; productCode: string }) => void;
}) {
  const unit = line.variant.unitCode;
  const [binOk, setBinOk] = useState(line.bin === null);
  const [productCode, setProductCode] = useState<string | null>(null);
  const [picked, setPicked] = useState<MilliQty | null>(milliQty(line.qtyMilli));
  const [message, setMessage] = useState<Message>(null);
  const [saving, setSaving] = useState(false);
  const problem =
    picked === null
      ? "Enter how many you took"
      : picked > line.qtyMilli
        ? `At most ${qty(line.qtyMilli, unit)}`
        : null;
  const confirm = async () => {
    if (!productCode || picked === null || problem) return;
    const body = {
      pickedMilli: picked,
      ...(line.bin ? { binCode: line.bin.code } : {}),
      productCode,
    };
    setSaving(true);
    try {
      await sendPick({ listId: list.id, lineId: line.id, body });
      toast.success(
        picked < line.qtyMilli ? `Short pick: ${qty(picked, unit)}` : `Line ${line.lineNo} picked`,
      );
      onPicked();
    } catch (error) {
      if (isOffline(error)) onQueued(body);
      else if (error instanceof ApiError && error.rule === "PICK_SCAN_MISMATCH") {
        setProductCode(null);
        setMessage({ text: error.message, tone: "error" });
      } else setMessage({ text: errorMessage(error), tone: "error" });
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Line {done + 1} of {list.lines.length} · {list.number}
      </p>
      <div className="flex flex-col gap-1 rounded-xl border border-primary/40 bg-primary/5 p-4">
        <span className="text-sm text-muted-foreground">Go to</span>
        <span className="font-mono text-3xl font-semibold">{line.bin?.code ?? "Floor stock"}</span>
        <span className="text-lg font-semibold">{stockLineText(line)}</span>
        <span className="font-mono text-sm text-muted-foreground">{line.variant.sku}</span>
        <span className="text-2xl font-semibold tabular-nums">Take {qty(line.qtyMilli, unit)}</span>
      </div>
      {!binOk && line.bin ? (
        <ScanField
          id="pick-scan-bin"
          label="Scan the bin label"
          placeholder="Bin code"
          onCode={(code) => {
            if (code.toUpperCase() === line.bin?.code.toUpperCase()) {
              setBinOk(true);
              setMessage({ text: `Bin ${line.bin.code} — now scan the product.`, tone: "neutral" });
            } else
              setMessage({
                text: `That is ${code.toUpperCase()}; this line is in ${line.bin?.code}.`,
                tone: "error",
              });
          }}
          message={message?.text}
          tone={message?.tone}
        />
      ) : !productCode ? (
        <ScanField
          id="pick-scan-product"
          label="Scan the product"
          placeholder="Barcode or SKU"
          onCode={(code) => {
            setProductCode(code);
            setMessage({ text: `Scanned ${code}.`, tone: "neutral" });
          }}
          message={message?.text}
          tone={message?.tone}
        />
      ) : (
        <section aria-label="Confirm" className="flex flex-col gap-4 rounded-xl border bg-card p-4">
          <p
            role="status"
            className={
              message?.tone === "error"
                ? "text-destructive-strong"
                : "text-sm text-muted-foreground"
            }
          >
            {message?.text}
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pick-count" className="text-sm font-medium">
              How many did you take?
            </label>
            <QtyInput
              id="pick-count"
              value={picked}
              onChange={setPicked}
              unit={unit}
              allowsFraction={isWeighed(unit)}
            />
            {problem ? (
              <p className="text-sm text-destructive-strong">{problem}</p>
            ) : picked !== null && picked < line.qtyMilli ? (
              <p className="text-sm text-warning-strong">
                Short by {qty(line.qtyMilli - picked, unit)}: the store gets what you took.
              </p>
            ) : null}
          </div>
          <Button
            size="lg"
            className="h-16 text-lg"
            disabled={saving || Boolean(problem)}
            aria-busy={saving}
            onClick={() => void confirm()}
          >
            <CheckCheck aria-hidden />
            Confirm {picked !== null && !problem ? qty(picked, unit) : ""}
          </Button>
          <Button variant="ghost" onClick={() => setProductCode(null)}>
            Scan the product again
          </Button>
        </section>
      )}
    </div>
  );
}

/** One pick list on the handheld: line after line, then complete and pack. */
function ListStep({
  list,
  queuedLines,
  onBack,
  onChanged,
  onQueued,
}: {
  list: PickListDto;
  queuedLines: ReadonlySet<string>;
  onBack: () => void;
  onChanged: () => void;
  onQueued: (
    line: PickLineDto,
    body: { pickedMilli: number; binCode?: string; productCode: string },
  ) => void;
}) {
  const [busy, setBusy] = useState(false);
  const line = nextLine(list.lines, queuedLines);
  const done =
    list.lines.length -
    (line
      ? list.lines.filter((entry) => entry.pickedMilli === null && !queuedLines.has(entry.id))
          .length
      : 0);
  const step = async (path: "complete" | "pack", words: string) => {
    setBusy(true);
    try {
      await api.post(`/pick-lists/${list.id}/${path}`);
      toast.success(words);
      onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const style = PICK_LIST_STATUS[list.status];
  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="self-start" onClick={onBack}>
        <ArrowLeft aria-hidden />
        All pick lists
      </Button>
      {line && (list.status === "open" || list.status === "picking") ? (
        <LineStep
          key={line.id}
          list={list}
          line={line}
          done={done}
          onPicked={onChanged}
          onQueued={(body) => onQueued(line, body)}
        />
      ) : (
        <section className="flex flex-col gap-4 rounded-xl border bg-card p-4" aria-label="Finish">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-semibold">{list.number}</span>
            <StatusBadge status={style.status} label={style.label} />
          </div>
          <p className="text-sm text-muted-foreground">
            For {list.transfer?.toBranch.name ?? "—"} · {list.lines.length} line
            {list.lines.length === 1 ? "" : "s"} scanned
          </p>
          {queuedLines.size > 0 ? (
            <p className="text-sm text-warning-strong">
              Some lines are waiting to send. Finish once they are sent.
            </p>
          ) : list.status === "open" || list.status === "picking" ? (
            <Button
              size="lg"
              className="h-16 text-lg"
              disabled={busy}
              aria-busy={busy}
              onClick={() => void step("complete", "Picking complete")}
            >
              <CheckCheck aria-hidden />
              Complete picking
            </Button>
          ) : list.status === "picked" ? (
            <Button
              size="lg"
              className="h-16 text-lg"
              disabled={busy}
              aria-busy={busy}
              onClick={() => void step("pack", "Packed — ready to ship")}
            >
              <PackageCheck aria-hidden />
              Mark packed
            </Button>
          ) : (
            <p className="text-sm">Nothing more to do here.</p>
          )}
        </section>
      )}
    </div>
  );
}

/** `/m/pick` (WMS-05): pick lists to walk, the person's own first; scan-confirm every line. */
export function HandheldPick() {
  const { activeBranch, me } = useSession();
  const queryClient = useQueryClient();
  const lists = useQuery({
    queryKey: warehouseKeys.pickLists({ handheld: true, branch: activeBranch?.id ?? null }),
    queryFn: async () => {
      const [open, picking, picked] = await Promise.all(
        (["open", "picking", "picked"] as const).map((status) =>
          api.list<PickListDto>("/pick-lists", {
            // Only the branch this handheld works in (the switcher in the header changes it).
            query: { status, branchId: activeBranch?.id, pageSize: 100, sort: "createdAt" },
          }),
        ),
      );
      return [...(picking?.data ?? []), ...(open?.data ?? []), ...(picked?.data ?? [])];
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: warehouseKeys.all });
  const queue = usePickQueue(() => void refresh());
  const [listId, setListId] = useState<string | null>(null);
  useBranchLock(
    listId ? "A pick list is open. Finish it or go back to the lists, then change branch." : null,
  );
  const queuedLines = new Set(queue.queue.map((entry) => entry.lineId));
  const all = lists.data ?? [];
  const mine = all.filter((list) => list.assignedTo?.id === me.user.id);
  const others = all.filter((list) => list.assignedTo?.id !== me.user.id);
  const list = all.find((entry) => entry.id === listId) ?? null;

  if (list)
    return (
      <ListStep
        list={list}
        queuedLines={
          new Set([...queuedLines].filter((id) => list.lines.some((line) => line.id === id)))
        }
        onBack={() => setListId(null)}
        onChanged={() => void refresh()}
        onQueued={(line, body) => {
          queue.add({
            listId: list.id,
            lineId: line.id,
            body,
            label: `${list.number} line ${line.lineNo}: ${itemName(line.variant)}`,
            queuedAt: new Date().toISOString(),
          });
          toast.info("No signal: saved on this phone, sends when it is back");
        }}
      />
    );

  const card = (entry: PickListDto) => {
    const progress = pickProgress(entry);
    const style = PICK_LIST_STATUS[entry.status];
    return (
      <li key={entry.id}>
        <button
          type="button"
          className="flex min-h-20 w-full flex-col gap-1 rounded-xl border bg-card p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          onClick={() => setListId(entry.id)}
        >
          <span className="flex items-start justify-between gap-2">
            <span className="font-mono font-semibold">
              {entry.number}
              {entry.waveNo === null ? "" : ` · wave #${entry.waveNo}`}
            </span>
            <StatusBadge status={style.status} label={style.label} />
          </span>
          <span className="text-sm">For {entry.transfer?.toBranch.name ?? "—"}</span>
          <span className="text-sm text-muted-foreground tabular-nums">
            {progress.linesDone} / {progress.lineCount} lines picked
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {queue.queue.length > 0 ? (
        <section
          aria-label="Waiting to send"
          className="flex flex-col gap-2 rounded-xl border border-warning/50 bg-warning/10 p-4"
        >
          <p className="flex items-center gap-2 font-medium">
            <CloudOff className="size-5" aria-hidden />
            {queue.queue.length} pick{queue.queue.length === 1 ? "" : "s"} waiting to send
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {queue.queue.map((entry) => (
              <li key={entry.lineId} className="flex items-start justify-between gap-2">
                <span>
                  {entry.label}
                  {entry.error ? (
                    <span className="block text-destructive-strong">Refused: {entry.error}</span>
                  ) : null}
                </span>
                {entry.error ? (
                  <Button variant="ghost" size="sm" onClick={() => queue.dismiss(entry.lineId)}>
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
      {lists.isPending ? (
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      ) : lists.isError ? (
        <ErrorState error={lists.error} onRetry={() => void lists.refetch()} />
      ) : all.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Nothing to pick"
          description="Pick lists planned in the back office show up here."
          as="h2"
        />
      ) : (
        <>
          {mine.length > 0 ? (
            <section aria-labelledby="pick-mine" className="flex flex-col gap-3">
              <h2 id="pick-mine" className="text-sm font-medium text-muted-foreground">
                Yours
              </h2>
              <ul className="flex flex-col gap-3">{mine.map(card)}</ul>
            </section>
          ) : null}
          {others.length > 0 ? (
            <section aria-labelledby="pick-others" className="flex flex-col gap-3">
              <h2 id="pick-others" className="text-sm font-medium text-muted-foreground">
                {mine.length > 0 ? "Others" : "To pick"}
              </h2>
              <ul className="flex flex-col gap-3">{others.map(card)}</ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
