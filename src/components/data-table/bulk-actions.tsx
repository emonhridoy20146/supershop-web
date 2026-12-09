"use client";

import { CheckCircle2, X, XCircle, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface BulkAction<T> {
  readonly label: string;
  readonly icon?: LucideIcon;
  readonly destructive?: boolean;
  readonly requireReason?: boolean;
  /** Rows the action does not apply to are skipped and reported. */
  readonly appliesTo?: (row: T) => boolean;
  readonly describe: (row: T) => string;
  readonly run: (row: T, reason: string) => Promise<unknown>;
  /**
   * One request for every applicable row (an API bulk endpoint), used instead of `run`. It
   * succeeds or fails as a whole; the summary says so for each row.
   */
  readonly runAll?: (rows: readonly T[], reason: string) => Promise<unknown>;
  /** What the reason field is called when `requireReason` ("Resolution note"). */
  readonly reasonLabel?: string;
  /** After the run, e.g. to refresh the list. */
  readonly onFinished?: () => void;
}

interface Outcome {
  readonly name: string;
  readonly ok: boolean;
  readonly message: string;
}

/**
 * Selected-rows bar and the bulk-action runner (05 §6a): confirm, run each row with visible
 * progress, then a summary of what worked and what did not (one failure never stops the rest).
 */
export function BulkActionBar<T>({
  rows,
  actions,
  onClear,
}: {
  rows: readonly T[];
  actions: readonly BulkAction<T>[];
  onClear: () => void;
}) {
  const [pending, setPending] = useState<BulkAction<T> | null>(null);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const [current, setCurrent] = useState<BulkAction<T> | null>(null);

  if (rows.length === 0 && !running && !outcomes) return null;

  const start = async (action: BulkAction<T>, reason: string) => {
    setPending(null);
    setCurrent(action);
    setRunning(true);
    setDone(0);
    setTotal(rows.length);
    const results: Outcome[] = [];
    if (action.runAll) {
      const applicable = rows.filter((row) => !action.appliesTo || action.appliesTo(row));
      for (const row of rows) {
        if (!applicable.includes(row)) {
          results.push({
            name: action.describe(row),
            ok: false,
            message: "Skipped: not applicable",
          });
        }
      }
      let failure: string | null = null;
      if (applicable.length > 0) {
        try {
          await action.runAll(applicable, reason);
        } catch (error) {
          failure = error instanceof Error ? error.message : "Failed";
        }
      }
      for (const row of applicable) {
        results.push({
          name: action.describe(row),
          ok: failure === null,
          message: failure ?? "Done",
        });
      }
      setDone(rows.length);
      setRunning(false);
      setOutcomes(results);
      action.onFinished?.();
      return;
    }
    for (const row of rows) {
      const name = action.describe(row);
      if (action.appliesTo && !action.appliesTo(row)) {
        results.push({ name, ok: false, message: "Skipped: not applicable" });
      } else {
        try {
          await action.run(row, reason);
          results.push({ name, ok: true, message: "Done" });
        } catch (error) {
          results.push({
            name,
            ok: false,
            message: error instanceof Error ? error.message : "Failed",
          });
        }
      }
      setDone((value) => value + 1);
    }
    setRunning(false);
    setOutcomes(results);
    action.onFinished?.();
  };

  const succeeded = outcomes?.filter((outcome) => outcome.ok).length ?? 0;

  return (
    <>
      {rows.length > 0 ? (
        <div
          role="region"
          aria-label="Bulk actions"
          className="flex flex-wrap items-center gap-2 rounded-lg border bg-accent px-3 py-2"
        >
          <span className="text-sm font-medium">{rows.length} selected</span>
          <div className="flex flex-1 flex-wrap gap-2">
            {actions.map((action) => (
              <Button
                key={action.label}
                size="sm"
                variant={action.destructive ? "destructive" : "outline"}
                onClick={() => setPending(action)}
              >
                {action.icon ? <action.icon aria-hidden /> : null}
                {action.label}
              </Button>
            ))}
          </div>
          <Button size="sm" variant="ghost" onClick={onClear}>
            <X aria-hidden />
            Clear
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={`${pending?.label ?? ""}: ${rows.length} row${rows.length === 1 ? "" : "s"}?`}
        description="Each row is processed in turn; you will see the result of every one."
        confirmLabel={pending?.label ?? "Run"}
        destructive={pending?.destructive ?? false}
        requireReason={pending?.requireReason ?? false}
        reasonLabel={pending?.reasonLabel}
        onConfirm={(reason) => pending && void start(pending, reason)}
      />
      <Dialog
        open={running || outcomes !== null}
        onOpenChange={(open) => {
          if (!open && !running) {
            setOutcomes(null);
            onClear();
          }
        }}
      >
        <DialogContent hideClose={running}>
          <DialogHeader>
            <DialogTitle>{running ? `${current?.label ?? "Working"}…` : "Finished"}</DialogTitle>
            <DialogDescription aria-live="polite">
              {running
                ? `${done} of ${total} done`
                : `${succeeded} of ${outcomes?.length ?? 0} succeeded`}
            </DialogDescription>
          </DialogHeader>
          <div
            className="h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
          >
            <div
              className="h-full bg-primary transition-transform duration-200"
              style={{ transform: `translateX(-${100 - (total ? (done / total) * 100 : 0)}%)` }}
            />
          </div>
          {outcomes ? (
            <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto text-sm">
              {outcomes.map((outcome, index) => (
                <li key={`${outcome.name}-${index}`} className="flex items-start gap-2">
                  {outcome.ok ? (
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-success-strong"
                      aria-label="Succeeded"
                    />
                  ) : (
                    <XCircle
                      className="mt-0.5 size-4 shrink-0 text-destructive-strong"
                      aria-label="Failed"
                    />
                  )}
                  <span className="min-w-0">
                    <span className="font-medium">{outcome.name}</span>
                    {outcome.ok ? null : (
                      <span className="block text-muted-foreground">{outcome.message}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {outcomes ? (
            <DialogFooter>
              <Button
                onClick={() => {
                  setOutcomes(null);
                  onClear();
                }}
              >
                Close
              </Button>
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
