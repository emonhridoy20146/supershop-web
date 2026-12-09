"use client";

import { type ForecastEventRecurrence } from "@supershop/shared";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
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
import { fieldErrorsOf } from "@/features/settings/common";
import { useCalendarMutation } from "./forecast-api";
import { cycleText, datesProblem } from "./forecast-model";
import { errorText } from "./forecast-event-parts";

export type DatesTarget = { cycle: string; startsOn: string; endsOn: string; note: string };

/** Confirms or changes one cycle's dates (after the moon sighting, or this year's Puja). */
export function ConfirmDatesDialog({
  event,
  target,
  onClose,
}: {
  event: { id: string; name: string; recurrence: ForecastEventRecurrence };
  target: DatesTarget | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        {target ? (
          <ConfirmDatesForm key={target.cycle} event={event} target={target} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDatesForm({
  event,
  target,
  onClose,
}: {
  event: { id: string; name: string; recurrence: ForecastEventRecurrence };
  target: DatesTarget;
  onClose: () => void;
}) {
  const [form, setForm] = useState(target);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const { confirm } = useCalendarMutation();
  const problem = datesProblem(form.startsOn, form.endsOn);
  const submit = (submitted: FormEvent<HTMLFormElement>) => {
    submitted.preventDefault();
    setTried(true);
    if (problem) return;
    setError(null);
    setFieldErrors({});
    confirm.mutate(
      {
        id: event.id,
        cycle: target.cycle,
        body: {
          startsOn: form.startsOn,
          endsOn: form.endsOn,
          note: form.note.trim() === "" ? null : form.note.trim(),
        },
      },
      {
        onSuccess: () => {
          toast.success(
            `${event.name} ${cycleText(target.cycle, event.recurrence)}: dates confirmed`,
          );
          onClose();
        },
        onError: (caught) => {
          setFieldErrors(fieldErrorsOf(caught));
          setError(errorText(caught));
        },
      },
    );
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>
          Confirm the dates: {event.name} {cycleText(target.cycle, event.recurrence)}
        </DialogTitle>
        <DialogDescription>
          The forecast uses these days instead of the expected ones, with the same build-up and
          wind-down.
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          id="dates-starts"
          label="First day"
          required
          hint={
            target.cycle === "once" ? undefined : `In ${cycleText(target.cycle, event.recurrence)}.`
          }
          error={fieldErrors.startsOn}
        >
          <Input
            id="dates-starts"
            type="date"
            value={form.startsOn}
            onChange={(changed) => setForm({ ...form, startsOn: changed.target.value })}
          />
        </Field>
        <Field
          id="dates-ends"
          label="Last day"
          required
          error={tried ? (problem ?? fieldErrors.endsOn) : undefined}
        >
          <Input
            id="dates-ends"
            type="date"
            value={form.endsOn}
            onChange={(changed) => setForm({ ...form, endsOn: changed.target.value })}
          />
        </Field>
      </div>
      <Field id="dates-note" label="Note" hint="E.g. moon sighted on the evening of 29 Ramadan.">
        <Textarea
          id="dates-note"
          value={form.note}
          rows={2}
          onChange={(changed) => setForm({ ...form, note: changed.target.value })}
        />
      </Field>
      <FormError message={error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={confirm.isPending}>
          {confirm.isPending ? "Saving…" : "Confirm the dates"}
        </Button>
      </DialogFooter>
    </form>
  );
}
