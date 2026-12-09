"use client";

import { type CreditAccountDto, type DueReminderSentDto, paisa } from "@supershop/shared";
import { useMutation } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import { dueReminderOutcome } from "./due-reminder-model";

/**
 * CRD-08 (D-228): staff send a credit customer a due reminder by SMS now — the amount due, the
 * earliest due date and the balance. The API allows three a day for one customer.
 */
export function DueReminderDialog({
  account,
  open,
  onOpenChange,
}: {
  account: CreditAccountDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { customer } = account;
  const send = useMutation({
    mutationFn: () =>
      api.post<DueReminderSentDto>(`/credit-accounts/${customer.id}/due-reminder`, {}),
    onSuccess: (sent) => {
      const outcome = dueReminderOutcome(sent);
      if (outcome.tone === "sent") toast.success(outcome.text);
      else toast.warning(outcome.text);
      onOpenChange(false);
    },
  });
  const problem = send.isError
    ? send.error instanceof ApiError
      ? send.error.message
      : "Could not send the reminder. Try again."
    : null;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) send.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send a due reminder</DialogTitle>
          <DialogDescription>
            {customer.name} gets an SMS with the amount due on their open bills, the earliest due
            date and the balance (now <Money value={paisa(account.balancePaisa)} />
            ). At most three a day for one customer.
          </DialogDescription>
        </DialogHeader>
        {customer.phone ? (
          <p className="text-sm">
            To <span className="font-medium tabular-nums">{formatPhone(customer.phone)}</span>
          </p>
        ) : (
          <FormError
            message={`${customer.name} has no mobile number. Add one on the customer page first.`}
          />
        )}
        <FormError message={problem} />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {customer.phone ? (
            <Button
              disabled={send.isPending}
              aria-busy={send.isPending}
              onClick={() => send.mutate()}
            >
              <BellRing aria-hidden />
              {send.isPending ? "Sending…" : "Send reminder"}
            </Button>
          ) : (
            <Button asChild>
              <Link href={`/customers/${customer.id}`}>Open the customer</Link>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
