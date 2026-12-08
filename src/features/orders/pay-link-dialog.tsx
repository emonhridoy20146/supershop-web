"use client";

import type { OrderDto, OrderPayLinkSentDto } from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Choices } from "@/components/form/choices";
import { describedBy, Field, FormError } from "@/components/form/field";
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
import { Input } from "@/components/ui/input";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api, ApiError } from "@/lib/api";
import { orderKeys } from "./api";
import {
  CHANNEL_CHOICES,
  emptyPayLink,
  EXTEND_CHOICES,
  payLinkBody,
  payLinkProblems,
  payLinkSentText,
  type ChannelChoice,
  type PayLinkForm,
} from "./pay-link-model";

/** PAY-12 (D-204): an order waiting for its online payment can be paid by a link staff send. */
export function canSendPayLink(order: Pick<OrderDto, "onlinePayment">): boolean {
  return order.onlinePayment?.status === "awaiting";
}

/** ONL-23 (D-206): packing was refused because the held amount could not be taken. */
export function isPaymentPending(failure: unknown): boolean {
  return failure instanceof ApiError && failure.rule === "ORDER_PAYMENT_PENDING";
}

async function copyLink(link: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(link);
    toast.success("Link copied");
  } catch {
    toast.error("Copy it by hand");
  }
}

function Sent({ sent, onClose }: { sent: OrderPayLinkSentDto; onClose: () => void }) {
  const { ok, text } = payLinkSentText(sent);
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{ok ? "Pay link sent" : "Pay link not sent"}</DialogTitle>
        <DialogDescription>
          The payer opens the link and pays by bKash, Nagad or card.
        </DialogDescription>
      </DialogHeader>
      <Alert tone={ok ? "success" : "warning"} title={ok ? "Sent" : "Send it yourself"}>
        {text}
      </Alert>
      <Field id="pl-link" label="Pay link">
        <div className="flex gap-2">
          <Input id="pl-link" value={sent.payUrl} readOnly className="font-mono text-xs" />
          <Button type="button" variant="outline" onClick={() => void copyLink(sent.payUrl)}>
            <Copy aria-hidden />
            Copy
          </Button>
        </div>
      </Field>
      <DialogFooter>
        <Button type="button" onClick={onClose}>
          Done
        </Button>
      </DialogFooter>
    </div>
  );
}

/** Sends the link again: the channels, another payer, more time to pay. */
export function PayLinkDialog({ order, onClose }: { order: OrderDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PayLinkForm>(emptyPayLink);
  const [problems, setProblems] = useState<{ phone?: string }>({});
  const send = useMutation({
    mutationFn: () =>
      api.post<OrderPayLinkSentDto>(
        `/orders/${encodeURIComponent(order.id)}/payment-link`,
        payLinkBody(form),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orderKeys.one(order.id) }),
  });
  const failure = send.error
    ? (Object.values(fieldErrorsOf(send.error))[0] ?? errorMessage(send.error))
    : null;
  const set = (patch: Partial<PayLinkForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        {send.data ? (
          <Sent sent={send.data} onClose={onClose} />
        ) : (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const found = payLinkProblems(form);
              setProblems(found);
              if (Object.keys(found).length > 0) return;
              send.mutate();
            }}
          >
            <DialogHeader>
              <DialogTitle>Send the pay link for {order.number}</DialogTitle>
              <DialogDescription>
                The same link goes again, to the order&apos;s contact or to whoever pays for it.
                Only the newest pay-by time counts.
              </DialogDescription>
            </DialogHeader>
            <Choices<ChannelChoice>
              name="pl-channels"
              legend="Send by"
              value={form.channels}
              columns="sm:grid-cols-2"
              options={CHANNEL_CHOICES}
              onChange={(channels) => set({ channels })}
            />
            <Field
              id="pl-phone"
              label="Another payer's mobile"
              hint="Leave empty to send it to the order's contact."
              error={problems.phone}
            >
              <Input
                {...describedBy("pl-phone", problems.phone)}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={form.phone}
                onChange={(event) => set({ phone: event.target.value })}
              />
            </Field>
            <Field id="pl-extend" label="Time to pay">
              <SelectControl
                id="pl-extend"
                value={form.extendMinutes}
                onChange={(extendMinutes) => set({ extendMinutes })}
                placeholder="Keep the pay-by time"
                noneLabel="Keep the pay-by time"
                options={EXTEND_CHOICES.filter((choice) => choice.value !== "")}
              />
            </Field>
            <FormError message={failure} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={send.isPending}>
                {send.isPending ? "Sending…" : "Send the link"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
