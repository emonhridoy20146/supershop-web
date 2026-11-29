"use client";

import { ShieldCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { describedBy, Field, FormError } from "@/components/form/field";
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
import { ApiError } from "@/lib/api";

/**
 * Manager-PIN approval with a reason, used by every override (05 §6). The PIN is checked by the
 * API, never here (06 §3); this dialog only collects it and shows the API's answer.
 */
export function PinDialog({
  open,
  onOpenChange,
  title,
  description,
  approveLabel,
  requireReason = true,
  onApprove,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  approveLabel: string;
  requireReason?: boolean;
  onApprove: (approval: { pin: string; reason: string }) => Promise<void>;
  children?: ReactNode;
}) {
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<{ pin?: string; reason?: string; form?: string }>({});

  const reset = () => {
    setPin("");
    setReason("");
    setErrors({});
  };

  const submit = async () => {
    const next: typeof errors = {};
    if (!/^\d{4,6}$/.test(pin)) next.pin = "Enter the 4 to 6 digit PIN";
    if (requireReason && reason.trim().length === 0) next.reason = "Give a reason";
    setErrors(next);
    if (next.pin || next.reason) return;
    setPending(true);
    try {
      await onApprove({ pin, reason: reason.trim() });
      reset();
      onOpenChange(false);
    } catch (error) {
      setPin("");
      setErrors({
        form: error instanceof ApiError ? error.message : "The approval failed. Try again.",
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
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
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" aria-hidden />
              {title}
            </DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          {children}
          <FormError message={errors.form ?? null} />
          <Field id="approval-pin" label="Manager PIN" error={errors.pin}>
            <Input
              {...describedBy("approval-pin", errors.pin)}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
              className="font-mono tracking-widest"
              autoFocus
            />
          </Field>
          {requireReason ? (
            <Field id="approval-reason" label="Reason" required error={errors.reason}>
              <Textarea
                {...describedBy("approval-reason", errors.reason)}
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending} aria-busy={pending}>
              {pending ? "Checking…" : approveLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
