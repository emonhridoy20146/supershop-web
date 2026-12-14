"use client";

import { formatQty, milliQty, type BinCountSheetDto, type StockCountDto } from "@supershop/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCheck, ClipboardCheck, CloudOff, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { QtyInput } from "@/components/qty-input";
import { ScanField } from "@/components/scan-field";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { receiveScan } from "@/features/purchasing/receipt-lines";
import { errorMessage } from "@/features/settings/common";
import { stockLineText } from "@/features/warehouse/api";
import { api } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import {
  countLinesBody,
  finishGroup,
  groupByBin,
  lineInGroupBySku,
  lineKey,
  nextGroup,
} from "./count-sheet";
import { isOffline } from "./putaway-queue";
import { useBranchLock } from "./branch-lock";

const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";
const draftKey = (countId: string) => `supershop.handheld.count.${countId}`;

function readCounts(countId: string): Record<string, number> {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(draftKey(countId)) ?? "{}");
    if (typeof value !== "object" || value === null) return {};
    return Object.fromEntries(
      Object.entries(value).filter((entry): entry is [string, number] =>
        Number.isInteger(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

function writeCounts(countId: string, counts: Record<string, number>) {
  try {
    window.localStorage.setItem(draftKey(countId), JSON.stringify(counts));
  } catch {
    // Storage blocked: the count lives only while the page is open.
  }
}

type Message = { text: string; tone: "neutral" | "error" } | null;

/** One count: bin after bin, scan or type what is there, then send it. */
function CountStep({ sheet, onBack }: { sheet: BinCountSheetDto; onBack: () => void }) {
  const queryClient = useQueryClient();
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    readCounts(sheet.stockCountId),
  );
  const [message, setMessage] = useState<Message>(null);
  const [looking, setLooking] = useState(false);
  const [sending, setSending] = useState(false);
  const groups = groupByBin(sheet.lines);
  const group = nextGroup(groups, counts);
  const done = groups.filter((entry) =>
    entry.lines.every((line) => counts[lineKey(line)] !== undefined),
  ).length;
  const update = (next: Record<string, number>) => {
    setCounts(next);
    writeCounts(sheet.stockCountId, next);
  };
  const scan = async (code: string) => {
    if (!group) return;
    let line = lineInGroupBySku(group, code);
    let step = 1000;
    if (!line) {
      setLooking(true);
      try {
        const found = await receiveScan(code);
        line = found
          ? (group.lines.find((entry) => entry.variant.id === found.variantId) ?? null)
          : null;
        if (found && found.packQtyMilli > 0) step = found.packQtyMilli;
      } catch (error) {
        setMessage({
          text: isOffline(error)
            ? "No signal to read that barcode: type the count instead."
            : errorMessage(error),
          tone: "error",
        });
        return;
      } finally {
        setLooking(false);
      }
    }
    if (!line) {
      setMessage({
        text: `${code} is not expected in ${group.code ?? "this place"}. Count it where it belongs, or tell a supervisor.`,
        tone: "error",
      });
      return;
    }
    const key = lineKey(line);
    const total = (counts[key] ?? 0) + step;
    update({ ...counts, [key]: total });
    setMessage({
      text: `${stockLineText(line)}: ${formatQty(milliQty(total))} counted`,
      tone: "neutral",
    });
  };
  const send = async () => {
    const lines = countLinesBody(sheet.lines, counts);
    if (lines.length === 0) return;
    setSending(true);
    try {
      await api.put(`/stock-counts/${sheet.stockCountId}/lines`, { lines });
      toast.success(`${lines.length} product${lines.length === 1 ? "" : "s"} counted and sent`);
      try {
        window.localStorage.removeItem(draftKey(sheet.stockCountId));
      } catch {
        // Nothing kept.
      }
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      onBack();
    } catch (error) {
      setMessage({
        text: isOffline(error)
          ? "No signal: the count is kept on this phone. Send it again when the signal is back."
          : errorMessage(error),
        tone: "error",
      });
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" className="self-start" onClick={onBack}>
        <ArrowLeft aria-hidden />
        All counts
      </Button>
      <p className="text-sm text-muted-foreground">
        {sheet.number} · {sheet.location.name} · {done} of {groups.length} places done
      </p>
      {group ? (
        <>
          <div className="flex flex-col gap-1 rounded-xl border border-primary/40 bg-primary/5 p-4">
            <span className="text-sm text-muted-foreground">Count everything in</span>
            <span className="font-mono text-3xl font-semibold">
              {group.code ?? "Stock outside bins"}
            </span>
            <span className="text-sm text-muted-foreground">
              {group.lines.length} product{group.lines.length === 1 ? "" : "s"} expected here
            </span>
          </div>
          <ScanField
            id="count-scan"
            label="Scan each item"
            placeholder="Barcode or SKU"
            busy={looking}
            onCode={(code) => void scan(code)}
            message={message?.text}
            tone={message?.tone}
          />
          <ul className="flex flex-col gap-3">
            {group.lines.map((line) => {
              const key = lineKey(line);
              const value = counts[key];
              return (
                <li key={key} className="flex flex-col gap-2 rounded-xl border bg-card p-4">
                  <span className="font-semibold">{stockLineText(line)}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {line.variant.sku}
                  </span>
                  <div className="w-40">
                    <QtyInput
                      aria-label={`Counted of ${line.variant.sku} in ${group.code ?? "stock outside bins"}`}
                      value={value === undefined ? null : milliQty(value)}
                      onChange={(next) => {
                        const rest = { ...counts };
                        if (next === null) delete rest[key];
                        else rest[key] = next;
                        update(rest);
                      }}
                      unit={line.variant.unitCode}
                      allowsFraction={isWeighed(line.variant.unitCode)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <Button
            size="lg"
            className="h-16 text-lg"
            onClick={() => {
              update(finishGroup(group, counts));
              setMessage(null);
            }}
          >
            <CheckCheck aria-hidden />
            {group.code ? `Done with ${group.code}` : "Done here"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Anything not scanned or typed in this place counts as none.
          </p>
        </>
      ) : (
        <section aria-label="Send" className="flex flex-col gap-3 rounded-xl border bg-card p-4">
          <p className="font-medium">Every place is counted.</p>
          {message ? (
            <p
              role="status"
              className={
                message.tone === "error" ? "flex gap-2 text-sm text-destructive-strong" : "text-sm"
              }
            >
              {message.tone === "error" ? (
                <CloudOff className="size-4 shrink-0" aria-hidden />
              ) : null}
              {message.text}
            </p>
          ) : null}
          <Button
            size="lg"
            className="h-16 text-lg"
            disabled={sending}
            aria-busy={sending}
            onClick={() => void send()}
          >
            <Send aria-hidden />
            Send the count
          </Button>
          <p className="text-xs text-muted-foreground">
            A supervisor reviews the differences and posts the count in the back office.
          </p>
        </section>
      )}
    </div>
  );
}

/** `/m/count` (WMS-10): open counts of the branch, counted bin by bin on the handheld. */
export function HandheldCount() {
  const { activeBranch } = useSession();
  const counts = useQuery({
    queryKey: ["inventory", "handheld-counts", activeBranch?.id ?? null],
    queryFn: () =>
      api.list<StockCountDto>("/stock-counts", {
        query: { status: "open", pageSize: 50, sort: "-createdAt" },
      }),
  });
  const [countId, setCountId] = useState<string | null>(null);
  useBranchLock(
    countId ? "A count is open. Send it or go back to the list, then change branch." : null,
  );
  const sheet = useQuery({
    queryKey: ["inventory", "handheld-sheet", countId],
    queryFn: () => api.get<BinCountSheetDto>(`/count-plans/sheets/${countId}`),
    enabled: countId !== null,
  });
  if (countId) {
    if (sheet.isPending)
      return (
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-xl" />
        </div>
      );
    if (sheet.isError)
      return <ErrorState error={sheet.error} onRetry={() => void sheet.refetch()} />;
    return <CountStep key={countId} sheet={sheet.data} onBack={() => setCountId(null)} />;
  }
  if (counts.isPending)
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  if (counts.isError)
    return <ErrorState error={counts.error} onRetry={() => void counts.refetch()} />;
  const open = counts.data.data;
  if (open.length === 0)
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No count to do"
        description="Cycle counts opened by the plans, or a stock count started in the back office, show up here."
        as="h2"
      />
    );
  return (
    <section aria-labelledby="count-list" className="flex flex-col gap-3">
      <h2 id="count-list" className="text-sm font-medium text-muted-foreground">
        {open.length} open count{open.length === 1 ? "" : "s"}
      </h2>
      <ul className="flex flex-col gap-3">
        {open.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              className="flex min-h-20 w-full flex-col gap-1 rounded-xl border bg-card p-4 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => setCountId(entry.id)}
            >
              <span className="font-mono font-semibold">{entry.number}</span>
              <span className="text-sm">
                {entry.type === "cycle" ? "Cycle count" : "Full count"} · {entry.location.name}
              </span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {entry.summary.counted} of {entry.summary.lines} counted · opened{" "}
                {formatRelative(entry.snapshotAt)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
