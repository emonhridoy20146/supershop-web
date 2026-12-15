"use client";

import { ShownOnceCodes } from "./codes";
import { BATCH_MAX, firstProblem } from "./gift-cards";
import {
  paisa,
  uuidv7,
  type CustomerDto,
  type GiftCardBatchDto,
  type GiftCardSaleDto,
} from "@supershop/shared";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SwitchRow } from "@/features/settings/form-controls";
import { useStoredValueMutation } from "./api";
import {
  complimentaryBody,
  complimentaryProblems,
  emptyComplimentaryForm,
  type ComplimentaryForm,
} from "./model";
import { CustomerField } from "./shared-ui";

export function BatchDialog({ onClose }: { onClose: () => void }) {
  const mutation = useStoredValueMutation<GiftCardBatchDto>();
  const [id] = useState(uuidv7);
  const [count, setCount] = useState("50");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<GiftCardBatchDto | null>(null);
  const number = Number(count);
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        {made ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{made.count.toLocaleString("en-US")} card numbers made</DialogTitle>
              <DialogDescription>
                Send them to the printer. The cards hold nothing until they are sold at a counter.
              </DialogDescription>
            </DialogHeader>
            <ShownOnceCodes codes={made.codes ?? []} fileName={`gift-cards-${made.id}.csv`} />
            {made.codes ? null : (
              <p className="text-sm text-muted-foreground">
                This batch was already made; its numbers were shown the first time.
              </p>
            )}
            <DialogFooter>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!Number.isInteger(number) || number < 1 || number > BATCH_MAX) {
                setProblem(`Make between 1 and ${BATCH_MAX.toLocaleString("en-US")} cards`);
                return;
              }
              setProblem(null);
              mutation.mutate(
                {
                  path: "/gift-cards/batches",
                  body: { id, count: number, note: note.trim() || null },
                },
                {
                  onSuccess: (batch) => {
                    toast.success(`${batch.count.toLocaleString("en-US")} card numbers made`);
                    setMade(batch);
                  },
                  onError: (failure) => setProblem(firstProblem(failure)),
                },
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Make printed cards</DialogTitle>
              <DialogDescription>
                New card numbers for the printer. They are not active and hold no money until a
                counter sells them.
              </DialogDescription>
            </DialogHeader>
            <Field id="gc-batch-count" label="How many cards" required error={problem ?? undefined}>
              <Input
                {...describedBy("gc-batch-count", problem ?? undefined)}
                type="number"
                min={1}
                max={BATCH_MAX}
                value={count}
                onChange={(event) => setCount(event.target.value)}
              />
            </Field>
            <Field id="gc-batch-note" label="Note" hint="For example the design or the occasion.">
              <Input
                id="gc-batch-note"
                value={note}
                maxLength={200}
                onChange={(event) => setNote(event.target.value)}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                Make numbers
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Complimentary card -----------------------------------------------------------------------------

export function ComplimentaryDialog({ onClose }: { onClose: () => void }) {
  const mutation = useStoredValueMutation<GiftCardSaleDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<ComplimentaryForm>(emptyComplimentaryForm);
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [issued, setIssued] = useState<GiftCardSaleDto | null>(null);
  const set = (patch: Partial<ComplimentaryForm>) =>
    setForm((current) => ({ ...current, ...patch }));
  const codes = (issued?.cards ?? []).flatMap((card) => (card.code ? [card.code] : []));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        {issued ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Complimentary card issued</DialogTitle>
              <DialogDescription>
                <Money value={paisa(issued.amountPaisa)} /> on{" "}
                {issued.cards.map((card) => card.maskedCode).join(", ")} · {issued.number}
              </DialogDescription>
            </DialogHeader>
            <ShownOnceCodes codes={codes} fileName={`gift-card-${issued.number}.csv`} />
            <DialogFooter>
              <Button variant="outline" asChild>
                <Link href={`/gift-cards/sales/${issued.id}`}>Open the document</Link>
              </Button>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const found = complimentaryProblems(form, id);
              setProblems(found);
              setFailure(null);
              if (Object.keys(found).length > 0) return;
              mutation.mutate(
                { path: "/gift-cards/complimentary", body: complimentaryBody(form, id) },
                {
                  onSuccess: (sale) => {
                    toast.success("Complimentary card issued");
                    setIssued(sale);
                  },
                  onError: (error) => {
                    const fields = fieldErrorsOf(error);
                    setProblems({
                      ...(fields.code ? { code: fields.code } : {}),
                      ...(fields.amountPaisa ? { amount: fields.amountPaisa } : {}),
                      ...(fields.reason ? { reason: fields.reason } : {}),
                    });
                    setFailure(errorMessage(error));
                  },
                },
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Give a complimentary card</DialogTitle>
              <DialogDescription>
                A promotional voucher or a goodwill gesture: loaded without payment, booked as a
                marketing cost of this branch.
              </DialogDescription>
            </DialogHeader>
            <SwitchRow
              id="gc-free-printed"
              label="Use a printed card from stock"
              description="Off makes a new e-card; its number is shown once."
              checked={form.printed}
              onCheckedChange={(printed) => set({ printed })}
            />
            {form.printed ? (
              <Field id="gc-free-code" label="Card number" required error={problems.code}>
                <Input
                  {...describedBy("gc-free-code", problems.code)}
                  value={form.code}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={24}
                  className="font-mono"
                  onChange={(event) => set({ code: event.target.value })}
                />
              </Field>
            ) : null}
            <Field id="gc-free-amount" label="Amount" required error={problems.amount}>
              <MoneyInput
                {...describedBy("gc-free-amount", problems.amount)}
                value={form.amount}
                onChange={(amount) => set({ amount })}
              />
            </Field>
            <CustomerField
              id="gc-free-customer"
              label="Given to"
              hint="Optional: the card can be used by whoever holds it."
              value={customer}
              onChange={(picked) => {
                setCustomer(picked);
                set({ customerId: picked?.id ?? null });
              }}
            />
            <Field id="gc-free-reason" label="Reason" required error={problems.reason}>
              <Textarea
                {...describedBy("gc-free-reason", problems.reason)}
                value={form.reason}
                maxLength={300}
                rows={2}
                onChange={(event) => set({ reason: event.target.value })}
              />
            </Field>
            <FormError message={failure} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                Issue card
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
