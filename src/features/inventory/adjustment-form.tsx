"use client";

import {
  ADJUSTMENT_REASON_DIRECTION,
  ADJUSTMENT_REASON_LABELS,
  ADJUSTMENT_REASONS,
  milliQty,
  uuidv7,
  type AdjustmentDto,
  type AdjustmentReason,
} from "@supershop/shared";
import { FileText, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { ImageUploadButton } from "@/components/image-upload";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { serialsRefusal, useSerialPrompt } from "@/features/serials/serial-prompt";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useFractionUnits, useInventoryMutation, useLocations } from "./api";
import { LineItemsEditor, lineErrors, type ItemLine } from "./line-items";
import { itemName } from "./item-name";
import { useAdjustment } from "./adjustment-parts";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

type Direction = "out" | "in";

/** INV-05: an adjustment draft. Quantities are entered as positive; the reason sets the sign. */
export function AdjustmentForm({ adjustment }: { adjustment?: AdjustmentDto }) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const locations = useLocations(activeBranch?.id ?? null);
  const allowsFraction = useFractionUnits();
  const mutation = useInventoryMutation();
  const current = adjustment ?? null;
  const [id] = useState(() => current?.id ?? uuidv7());
  const [reason, setReason] = useState<AdjustmentReason>(current?.reason ?? "damage");
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [locationId, setLocationId] = useState(current?.lines[0]?.location.id ?? "");
  const [attachment, setAttachment] = useState(current?.attachment ?? null);
  const [directions, setDirections] = useState<Record<string, Direction>>(() =>
    Object.fromEntries(
      (current?.lines ?? []).map((line) => [line.variant.id, line.qtyMilli > 0 ? "in" : "out"]),
    ),
  );
  const [lines, setLines] = useState<ItemLine[]>(() =>
    (current?.lines ?? []).map((line) => ({
      key: line.variant.id,
      item: {
        variantId: line.variant.id,
        sku: line.variant.sku,
        name: itemName(line.variant),
        unitCode: line.variant.unitCode,
        allowsFraction: allowsFraction(line.variant.unitCode),
      },
      qty: milliQty(Math.abs(line.qtyMilli)),
    })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** Q-SER1: one serial per piece of a serial-tracked line, checked when the draft is saved. */
  const serials = useSerialPrompt(
    "adjustment",
    (current?.lines ?? [])
      .filter((line) => (line.serialNos ?? []).length > 0)
      .map((line) => ({
        key: line.variant.id,
        label: itemName(line.variant),
        required: (line.serialNos ?? []).length,
        serialNos: line.serialNos ?? [],
      })),
  );
  const [saved, setSaved] = useState(false);
  const fixed = ADJUSTMENT_REASON_DIRECTION[reason];
  const directionOf = (key: string): Direction =>
    fixed === "either" ? (directions[key] ?? "out") : fixed;

  /** Q-SER1: the API names the draft line that needs serials; its field is added below. */
  const askSerials = (error: unknown) => {
    const refusal = serialsRefusal(error);
    const line = refusal?.lineNo ? lines[refusal.lineNo - 1] : undefined;
    if (!refusal || !line) return false;
    serials.ask({ key: line.key, label: line.item.name, required: refusal.required });
    setFormError("Scan the serial of each piece of the serial-tracked items");
    return true;
  };

  const submit = () => {
    const problems: Record<string, string> = { ...lineErrors(lines) };
    if (lines.length === 0) problems.lines = "Add at least one item";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    if (!serials.complete) {
      setFormError("Scan the serial of every piece first");
      return;
    }
    setFormError(null);
    const body = {
      reason,
      notes: notes.trim() || null,
      attachmentFileId: attachment?.id ?? null,
      lines: lines.map((line) => ({
        variantId: line.item.variantId,
        serialNos: serials.serialsOf(line.key),
        locationId: locationId || null,
        qtyMilli: directionOf(line.key) === "out" ? -(line.qty ?? 0) : (line.qty ?? 0),
      })),
    };
    mutation.mutate(
      current
        ? {
            method: "patch",
            path: `/adjustments/${current.id}`,
            body: { ...body, ifUnmodifiedSince: current.updatedAt },
          }
        : { method: "post", path: "/adjustments", body: { id, ...body } },
      {
        onSuccess: () => {
          setSaved(true);
          toast.success(current ? "Draft saved" : "Adjustment saved as a draft");
          router.push(`/inventory/adjustments/${id}`);
        },
        onError: (error) => {
          if (askSerials(error)) return;
          setFormError(
            isStale(error)
              ? "Someone else changed this draft. Reload the page and try again."
              : errorMessage(error),
          );
        },
      },
    );
  };

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={!saved}
      pending={mutation.isPending}
      submitLabel="Save draft"
      onCancel={() =>
        router.push(current ? `/inventory/adjustments/${current.id}` : "/inventory/adjustments")
      }
      error={<FormError message={formError} />}
    >
      <FormSection
        title="Why"
        description="Nothing changes in stock until the adjustment is submitted (and approved when it is large)."
      >
        <Field id="adjustment-reason" label="Reason" required>
          <SelectControl
            id="adjustment-reason"
            value={reason}
            onChange={(next) => setReason(next as AdjustmentReason)}
            placeholder="Choose"
            options={ADJUSTMENT_REASONS.filter(
              (value) => value !== "transit_loss" || reason === "transit_loss",
            ).map((value) => ({
              value,
              label: ADJUSTMENT_REASON_LABELS[value],
            }))}
          />
        </Field>
        <Field id="adjustment-location" label="Location" hint="Where the stock is (or is found).">
          <WithQuickCreate entity="location" onCreated={(created) => setLocationId(created.id)}>
            <SelectControl
              id="adjustment-location"
              value={locationId}
              onChange={setLocationId}
              placeholder="The default location"
              noneLabel="The default location"
              options={(locations.data ?? []).map((location) => ({
                value: location.id,
                label: `${location.code} · ${location.name}`,
              }))}
            />
          </WithQuickCreate>
        </Field>
        <Field
          id="adjustment-notes"
          label="Notes"
          hint="What happened; approvers read this."
          className="md:col-span-2"
        >
          <Textarea
            id="adjustment-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
            rows={2}
          />
        </Field>
        <div className="flex flex-col gap-2 md:col-span-2">
          <span className="text-sm font-medium">Evidence</span>
          <div className="flex flex-wrap items-center gap-3">
            {attachment ? (
              <a
                href={attachment.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                <FileText className="size-4" aria-hidden />
                Attached file
              </a>
            ) : null}
            <ImageUploadButton
              purpose="document_attachment"
              onUploaded={(file) => setAttachment({ id: file.id, url: file.url })}
            >
              {attachment ? "Replace file" : "Attach photo or report"}
            </ImageUploadButton>
            {attachment ? (
              <Button variant="ghost" onClick={() => setAttachment(null)}>
                <Trash2 aria-hidden />
                Remove
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            A photo of the damage or a police report; JPEG, PNG or PDF up to 10 MB.
          </p>
        </div>
      </FormSection>
      <section className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          {fixed === "out"
            ? "Enter how much is lost; it is taken out of stock."
            : fixed === "in"
              ? "Enter how much was found; it is added to stock."
              : "Choose for each item whether it goes out or comes in."}
        </p>
        <LineItemsEditor
          id="adjustment-add"
          label="Items"
          lines={lines}
          onChange={setLines}
          errors={errors}
          onError={(key, message) => setErrors((all) => ({ ...all, [key]: message }))}
          extra={
            fixed === "either"
              ? (line) => (
                  <div className="w-28">
                    <SelectControl
                      id={`direction-${line.key}`}
                      value={directionOf(line.key)}
                      onChange={(next) =>
                        setDirections((all) => ({ ...all, [line.key]: next as Direction }))
                      }
                      placeholder="Out"
                      ariaLabel={`Direction for ${line.item.sku}`}
                      options={[
                        { value: "out", label: "Out" },
                        { value: "in", label: "In" },
                      ]}
                    />
                  </div>
                )
              : undefined
          }
        />
        {serials.fields}
      </section>
    </FormLayout>
  );
}

export function AdjustmentNew() {
  return (
    <>
      <PageHeader
        title="New adjustment"
        breadcrumbs={[{ label: "Adjustments", href: "/inventory/adjustments" }, { label: "New" }]}
      />
      <AdjustmentForm />
    </>
  );
}

export function AdjustmentEdit({ id }: { id: string }) {
  const adjustment = useAdjustment(id);
  // Whether each unit takes decimals must be known before the draft's lines are filled in.
  const units = useFractionUnits();
  const crumbs = [{ label: "Adjustments", href: "/inventory/adjustments" }];
  if (adjustment.isPending || adjustment.isError || !units.ready)
    return (
      <>
        <PageHeader title="Edit adjustment" breadcrumbs={crumbs} />
        {!adjustment.isError ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={adjustment.error} onRetry={() => void adjustment.refetch()} />
        )}
      </>
    );
  return (
    <>
      <PageHeader title="Edit draft adjustment" breadcrumbs={[...crumbs, { label: "Edit" }]} />
      {adjustment.data.status === "draft" ? (
        <AdjustmentForm key={adjustment.data.updatedAt} adjustment={adjustment.data} />
      ) : (
        <Alert tone="info" title="Only drafts can be edited">
          This adjustment has been submitted. A posted adjustment is corrected with a new one.
        </Alert>
      )}
    </>
  );
}

// Document page ---------------------------------------------------------------------------------------
