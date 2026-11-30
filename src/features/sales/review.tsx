"use client";

import { formatBDT, paisa, type SaleDto } from "@supershop/shared";
import { CheckCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/form/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { formatDateTime } from "@/lib/format";
import { useMoneyMutation } from "./api";

type Notes = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const money = (value: unknown) =>
  typeof value === "number" ? formatBDT(paisa(value)) : "an unknown amount";
const messages = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap((entry) =>
        isRecord(entry) && typeof entry.message === "string" ? [entry.message] : [],
      )
    : [];

/**
 * Why a sale is waiting for a manager (POS-28, D-093): stock sold below zero, and for a bill
 * uploaded from an offline counter, what the server found different at upload.
 */
export function reviewReasons(
  notes: Notes | null | undefined,
  lineName: (lineId: string) => string,
): string[] {
  if (!notes) return [];
  const reasons: string[] = [];
  if (notes.negativeStock)
    reasons.push("Sold with no stock on record: check the stock of the marked lines.");
  const offline = isRecord(notes.offline) ? notes.offline : null;
  if (offline) {
    for (const [key, value] of Object.entries(offline)) {
      if (key === "priceMismatch" && Array.isArray(value)) {
        for (const entry of value) {
          if (!isRecord(entry) || typeof entry.lineId !== "string") continue;
          reasons.push(
            `${lineName(entry.lineId)}: charged ${money(entry.counterPaisa)} at the offline counter; the price list said ${money(entry.serverPaisa)}.`,
          );
        }
      } else if (key === "totalMismatch" && isRecord(value)) {
        reasons.push(
          `The counter's total was ${money(value.expectedTotalPaisa)}; the server's is ${money(value.totalPaisa)}.`,
        );
      } else if (key === "futureTime" && isRecord(value)) {
        reasons.push(
          `The counter's clock was ahead: sold at ${typeof value.soldAt === "string" ? formatDateTime(value.soldAt) : "?"}, received ${typeof value.receivedAt === "string" ? formatDateTime(value.receivedAt) : "?"}.`,
        );
      } else if (key === "unapproved") {
        for (const message of messages(value))
          reasons.push(`Needed a manager's approval offline: ${message}`);
      } else if (key === "issues") {
        for (const message of messages(value)) reasons.push(`Pricing problem: ${message}`);
      } else if (key === "approvalsNotUsed") {
        reasons.push("A manager's approval given before the outage had lapsed by upload.");
      } else if (key === "credit") {
        reasons.push("The customer's credit was over the limit when the bill arrived.");
      } else {
        reasons.push(`Offline bill: ${key.replace(/([A-Z])/g, " $1").toLowerCase()}.`);
      }
    }
  }
  return reasons;
}

/** The last review of a sale: who cleared it, when, and their note. */
export function reviewOf(notes: Notes | null | undefined) {
  const review = notes && isRecord(notes.review) ? notes.review : null;
  return review && typeof review.at === "string" && typeof review.note === "string"
    ? { at: review.at, note: review.note }
    : null;
}

function ReviewForm({ sale, onDone }: { sale: SaleDto; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const review = useMoneyMutation<SaleDto>();
  const submit = async () => {
    if (note.trim() === "") return setError("Say what was checked or put right");
    try {
      await review.mutateAsync({ path: `/sales/${sale.id}/review`, body: { note: note.trim() } });
      toast.success(`${sale.invoiceNo} marked as reviewed`);
      onDone();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>Mark {sale.invoiceNo} as reviewed</DialogTitle>
        <DialogDescription>
          The sale stays as it is. Your note is kept with it and in the audit log.
        </DialogDescription>
      </DialogHeader>
      <Field id="review-note" label="What was checked" required error={error}>
        <Textarea
          id="review-note"
          rows={3}
          maxLength={500}
          value={note}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            setNote(event.target.value);
            setError(undefined);
          }}
          placeholder="e.g. Price was right at the counter; shelf label updated"
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={review.isPending} aria-busy={review.isPending}>
          Mark reviewed
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The review state on the sale page: what to check, who cleared it, and the action to clear. */
export function SaleReview({ sale }: { sale: SaleDto }) {
  const { can } = useSession();
  const [open, setOpen] = useState(false);
  const lineName = (lineId: string) =>
    sale.lines.find((line) => line.lineRef === lineId)?.variant.name ?? "A line";
  const reasons = reviewReasons(sale.reviewNotes, lineName);
  const done = reviewOf(sale.reviewNotes);
  const offline = sale.origin === "offline";
  return (
    <>
      {sale.needsReview ? (
        <Alert tone="warning" title={offline ? "Offline bill to review" : "Sale to review"}>
          <div className="flex flex-col gap-2">
            {reasons.length > 0 ? (
              <ul className="list-disc pl-5">
                {reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            ) : (
              <p>The server flagged this sale for a manager.</p>
            )}
            {can("sale.review") ? (
              <div>
                <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
                  <CheckCheck aria-hidden />
                  Mark reviewed
                </Button>
              </div>
            ) : null}
          </div>
        </Alert>
      ) : done ? (
        <Alert tone="info" title="Reviewed">
          {formatDateTime(done.at)}: {done.note}
          {reasons.length > 0 ? (
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : offline ? (
        <Alert tone="info" title="Sold at an offline counter">
          The counter could not reach the server; this bill was uploaded later and matched the price
          list.
        </Alert>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {open ? <ReviewForm sale={sale} onDone={() => setOpen(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
