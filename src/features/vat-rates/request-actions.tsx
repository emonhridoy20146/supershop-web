"use client";

import {
  VAT_APPROVAL_SLOT_LABELS,
  uuidv7,
  type VatApprovalSlot,
  type VatRateChangeDto,
} from "@supershop/shared";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describedBy, Field } from "@/components/form/field";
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
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SwitchRow } from "@/features/settings/form-controls";
import { useHeldSlots, useVatRateAction } from "./api";
import {
  canCancelRequest,
  canRejectRequest,
  fromText,
  requestBody,
  requestFormOf,
  requestProblems,
  slotsFor,
  toText,
  vatText,
  type RequestForm,
} from "./vat-rate-model";

/** Ask for a product's VAT rate or exemption to change (AUTH-16, D-189). */
export function RequestVatChangeDialog({
  product,
  open,
  onOpenChange,
}: {
  product: { id: string; name: string; vatRateBp: number; vatExempt: boolean };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const action = useVatRateAction();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<RequestForm>(() => requestFormOf(product));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<RequestForm>) => setForm((current) => ({ ...current, ...patch }));
  const close = (next: boolean) => {
    if (!next) {
      setForm(requestFormOf(product));
      setProblems({});
      setFailure(null);
      setId(uuidv7());
    }
    onOpenChange(next);
  };
  const submit = async () => {
    const found = requestProblems(form, product);
    setProblems(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    try {
      await action.mutateAsync({ kind: "request", body: requestBody(form, id, product.id) });
      toast.success(
        "VAT change requested. It applies once a VAT officer and a finance head approve.",
      );
      close(false);
    } catch (caught) {
      setFailure(errorMessage(caught));
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Request a VAT change</DialogTitle>
            <DialogDescription>
              {product.name} is at {vatText(product.vatRateBp, product.vatExempt)} now. The change
              applies once a VAT officer and a finance head, two different people other than you,
              approve it.
            </DialogDescription>
          </DialogHeader>
          <Field id="vat-request-rate" label="New VAT rate (%)" required error={problems.rate}>
            <Input
              {...describedBy("vat-request-rate", problems.rate)}
              value={form.rate}
              onChange={(event) => set({ rate: event.target.value })}
              inputMode="decimal"
              className="tabular-nums"
            />
          </Field>
          <SwitchRow
            id="vat-request-exempt"
            label="VAT exempt"
            description="Exempt by law (VAT-17), not just 0 %."
            checked={form.exempt}
            onCheckedChange={(exempt) => set({ exempt })}
          />
          <Field
            id="vat-request-reason"
            label="Reason"
            required
            error={problems.reason}
            hint="e.g. the SRO or NBR order that changes the rate"
          >
            <Textarea
              {...describedBy("vat-request-reason", problems.reason)}
              value={form.reason}
              onChange={(event) => set({ reason: event.target.value })}
            />
          </Field>
          {failure ? (
            <p role="alert" className="text-sm text-destructive-strong">
              {failure}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={action.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={action.isPending}>
              Send for approval
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Confirming =
  { kind: "approve"; slot: VatApprovalSlot } | { kind: "reject" } | { kind: "cancel" };

/** The buttons a waiting request offers the signed-in person, with their dialogs. */
export function VatRequestActions({
  change,
  compact = false,
}: {
  change: VatRateChangeDto;
  compact?: boolean;
}) {
  const { can, me } = useSession();
  const held = useHeldSlots();
  const action = useVatRateAction();
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const userId = me.user.id;
  const slots = slotsFor(change, userId, held);
  const reject = canRejectRequest(change, userId, held.vat || held.finance);
  const cancel =
    can("product.update") && canCancelRequest(change) && change.createdBy?.id === userId;
  if (slots.length === 0 && !reject && !cancel) return null;
  const size = compact ? "sm" : "default";
  const done = (text: string) => () => {
    toast.success(text);
    setConfirming(null);
  };
  const fail = (caught: unknown) => toast.error(errorMessage(caught));
  const approving = confirming?.kind === "approve" ? confirming.slot : null;
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {slots.map((slot) => (
        <Button
          key={slot}
          size={size}
          onClick={() => setConfirming({ kind: "approve", slot })}
          disabled={action.isPending}
          aria-label={`Approve ${change.product.name} as ${VAT_APPROVAL_SLOT_LABELS[slot]}`}
        >
          <Check aria-hidden />
          Approve as {VAT_APPROVAL_SLOT_LABELS[slot]}
        </Button>
      ))}
      {reject ? (
        <Button
          size={size}
          variant="outline"
          onClick={() => setConfirming({ kind: "reject" })}
          disabled={action.isPending}
          aria-label={`Reject ${change.product.name}`}
        >
          <X aria-hidden />
          Reject
        </Button>
      ) : null}
      {cancel ? (
        <Button
          size={size}
          variant="ghost"
          onClick={() => setConfirming({ kind: "cancel" })}
          disabled={action.isPending}
          aria-label={`Cancel the request for ${change.product.name}`}
        >
          <X aria-hidden />
          Cancel request
        </Button>
      ) : null}
      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(open) => (open ? undefined : setConfirming(null))}
        title={`Approve as ${approving ? VAT_APPROVAL_SLOT_LABELS[approving] : ""}?`}
        description={`${change.product.name} goes from ${fromText(change)} to ${toText(change)}. Reason given: ${change.reason}. The change applies when both approvals are in.`}
        confirmLabel="Approve"
        pending={action.isPending}
        onConfirm={() => {
          if (!approving) return;
          action.mutate(
            { kind: "approve", id: change.id, as: approving },
            {
              onSuccess: (result) =>
                done(
                  result.status === "applied"
                    ? `Approved; ${change.product.name} is at ${toText(change)} now`
                    : "Approved; it waits for the other approval",
                )(),
              onError: fail,
            },
          );
        }}
      />
      <ConfirmDialog
        open={confirming?.kind === "reject"}
        onOpenChange={(open) => (open ? undefined : setConfirming(null))}
        title="Reject this VAT change?"
        description="The product keeps its VAT rate. The person who asked sees your reason."
        confirmLabel="Reject"
        destructive
        requireReason
        pending={action.isPending}
        onConfirm={(reason) =>
          action.mutate(
            { kind: "reject", id: change.id, reason },
            { onSuccess: done("VAT change rejected"), onError: fail },
          )
        }
      />
      <ConfirmDialog
        open={confirming?.kind === "cancel"}
        onOpenChange={(open) => (open ? undefined : setConfirming(null))}
        title="Cancel this VAT change request?"
        description="The product keeps its VAT rate. The request stays in the history."
        confirmLabel="Cancel request"
        destructive
        pending={action.isPending}
        onConfirm={() =>
          action.mutate(
            { kind: "cancel", id: change.id },
            { onSuccess: done("Request cancelled"), onError: fail },
          )
        }
      />
    </div>
  );
}
