"use client";

import {
  MAX_SCALE_LABEL_NAME,
  type ScalePluAttributesDto,
  type VariantDto,
} from "@supershop/shared";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { ErrorState } from "@/components/states";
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
import { Skeleton } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/features/settings/common";
import { usePluDetails, useScaleMutation } from "./api";
import {
  defaultLabelName,
  detailsBody,
  detailsProblems,
  formFromDetails,
  type PluDetailsForm,
} from "./model";

/**
 * INT-12 (D-217): what a SKU's label-scale PLU carries beyond the catalog: the label's name line,
 * the tray's tare, the use-by days and the printed text. The price always comes from the till.
 */
export function PluDetailsDialog({
  variant,
  onClose,
}: {
  variant: Pick<VariantDto, "id" | "name" | "scaleCode">;
  onClose: () => void;
}) {
  const details = usePluDetails(variant.id);
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {details.data ? (
          <DetailsForm variant={variant} details={details.data} onClose={onClose} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Scale label for {variant.name}</DialogTitle>
              <DialogDescription>
                What the label scales print for PLU {variant.scaleCode ?? ""}.
              </DialogDescription>
            </DialogHeader>
            {details.isPending ? (
              <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : (
              <ErrorState error={details.error} onRetry={() => void details.refetch()} />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DetailsForm({
  variant,
  details,
  onClose,
}: {
  variant: Pick<VariantDto, "id" | "name" | "scaleCode">;
  details: ScalePluAttributesDto;
  onClose: () => void;
}) {
  const save = useScaleMutation<ScalePluAttributesDto>();
  const [form, setForm] = useState<PluDetailsForm>(() => formFromDetails(details));
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const problems = detailsProblems(form, details);
  const shown = (key: keyof PluDetailsForm) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<PluDetailsForm>) => setForm((current) => ({ ...current, ...patch }));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setFailure(null);
    if (Object.keys(problems).length > 0) return;
    save.mutate(
      {
        method: "put",
        path: `/label-scales/plu-details/${variant.id}`,
        body: detailsBody(form, details),
      },
      {
        onSuccess: () => {
          toast.success("Scale label saved");
          onClose();
        },
        onError: (error) => setFailure(errorMessage(error)),
      },
    );
  };
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Scale label for {variant.name}</DialogTitle>
        <DialogDescription>
          What the label scales print for PLU {details.scaleCode ?? variant.scaleCode ?? ""}. The
          price is always the till&apos;s regular price; scales get the change with their next list.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="plu-label-name"
        label="Name on the label"
        hint={`At most ${MAX_SCALE_LABEL_NAME} characters. Empty: "${defaultLabelName(variant.name)}".`}
        error={shown("labelName")}
      >
        <Input
          {...describedBy("plu-label-name", shown("labelName"))}
          value={form.labelName}
          placeholder={defaultLabelName(variant.name)}
          onChange={(event) => set({ labelName: event.target.value })}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="plu-tare"
          label="Tare (g)"
          hint="What the tray weighs; 0 for none."
          error={shown("tareGrams")}
        >
          <Input
            {...describedBy("plu-tare", shown("tareGrams"))}
            value={form.tareGrams}
            inputMode="numeric"
            onChange={(event) => set({ tareGrams: event.target.value })}
          />
        </Field>
        <Field
          id="plu-use-by"
          label="Use by (days)"
          hint="Days from packing. Empty: the product's shelf life, if set."
          error={shown("useByDays")}
        >
          <Input
            {...describedBy("plu-use-by", shown("useByDays"))}
            value={form.useByDays}
            inputMode="numeric"
            onChange={(event) => set({ useByDays: event.target.value })}
          />
        </Field>
      </div>
      <Field
        id="plu-label-text"
        label="Text on the label"
        hint="Ingredients, storage or other text the scale prints."
        error={shown("labelText")}
      >
        <Textarea
          {...describedBy("plu-label-text", shown("labelText"))}
          value={form.labelText}
          rows={3}
          onChange={(event) => set({ labelText: event.target.value })}
        />
      </Field>
      <FormError message={tried ? failure : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save the label"}
        </Button>
      </DialogFooter>
    </form>
  );
}
