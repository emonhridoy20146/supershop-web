"use client";

import { useState, type ReactNode } from "react";
import { Field } from "@/components/form/field";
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

/**
 * Confirms an action (05 §6). The button repeats the action ("Deactivate user"), never "OK".
 * `requireReason` asks for a reason, which destructive and financial actions record.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = false,
  requireReason = false,
  reasonLabel = "Reason",
  pending = false,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  requireReason?: boolean;
  /** The reason field's label, e.g. "Resolution note". */
  reasonLabel?: string;
  pending?: boolean;
  onConfirm: (reason: string) => void;
  children?: ReactNode;
}) {
  // Callers often clear what the text is built from as they close the dialog; keep showing the
  // last open content during the closing animation instead of an empty box.
  const [shown, setShown] = useState({ title, description, confirmLabel });
  if (
    open &&
    (shown.title !== title ||
      shown.description !== description ||
      shown.confirmLabel !== confirmLabel)
  ) {
    setShown({ title, description, confirmLabel });
  }
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const missing = requireReason && reason.trim().length === 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setReason("");
          setTouched(false);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{shown.title}</DialogTitle>
          {shown.description ? <DialogDescription>{shown.description}</DialogDescription> : null}
        </DialogHeader>
        {children}
        {requireReason ? (
          <Field
            id="confirm-reason"
            label={reasonLabel}
            required
            error={
              touched && missing
                ? reasonLabel === "Reason"
                  ? "Give a reason"
                  : `Enter the ${reasonLabel.toLowerCase()}`
                : undefined
            }
          >
            <Textarea
              id="confirm-reason"
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              onBlur={() => setTouched(true)}
              aria-invalid={touched && missing ? true : undefined}
            />
          </Field>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            aria-busy={pending}
            onClick={() => {
              setTouched(true);
              if (!missing) onConfirm(reason.trim());
            }}
          >
            {pending ? "Working…" : shown.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
