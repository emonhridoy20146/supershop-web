"use client";

import {
  LABEL_SCALE_VENDOR_LABELS,
  LABEL_SCALE_VENDORS,
  uuidv7,
  type LabelScaleDto,
  type LabelScaleVendor,
} from "@supershop/shared";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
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
import { MultiPick } from "@/features/analytics/multi-pick";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/category-tree";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { formatDate } from "@/lib/format";
import { useScaleMutation, useWeighingScales } from "./api";
import {
  createBody,
  EMPTY_SCALE,
  formFromScale,
  patchBody,
  scaleProblems,
  type ScaleForm,
  type ScaleProblems,
} from "./model";

const VENDOR_OPTIONS = LABEL_SCALE_VENDORS.map((vendor) => ({
  value: vendor,
  label: LABEL_SCALE_VENDOR_LABELS[vendor],
}));

/** The register entries a label scale may be linked to, with their verification. */
function WeighingScalePick({
  branchId,
  value,
  onChange,
  error,
}: {
  branchId: string;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
}) {
  const { can } = useSession();
  const allowed = can("compliance.view");
  const scales = useWeighingScales(branchId, allowed);
  if (!allowed) {
    return (
      <p className="text-sm text-muted-foreground">
        Someone who may see the weighing scale register links it to its verification.
      </p>
    );
  }
  return (
    <SelectControl
      id="scale-weighing"
      value={value}
      onChange={onChange}
      noneLabel="Not linked"
      invalid={Boolean(error)}
      placeholder={scales.isPending ? "Loading…" : "Choose the weighing scale"}
      options={(scales.data ?? []).map((scale) => ({
        value: scale.id,
        label: `${scale.serialNo}${scale.location ? ` · ${scale.location}` : ""} · verified until ${formatDate(scale.expiresOn)}`,
      }))}
    />
  );
}

/** INT-12: add a label-printing scale at the active branch, or change one. */
export function ScaleDialog({
  scale,
  onClose,
  onSaved,
}: {
  scale: LabelScaleDto | null;
  onClose: () => void;
  onSaved?: (scale: LabelScaleDto) => void;
}) {
  const { activeBranch } = useSession();
  const branchId = scale?.branchId ?? activeBranch?.id ?? null;
  const categories = useAllCategories();
  const save = useScaleMutation<LabelScaleDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<ScaleForm>(() => (scale ? formFromScale(scale) : EMPTY_SCALE));
  const [tried, setTried] = useState(false);
  const [apiProblems, setApiProblems] = useState<ScaleProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const problems = { ...apiProblems, ...scaleProblems(form) };
  const shown = (key: keyof ScaleForm) => (tried ? problems[key] : undefined);
  const submitLabel = scale ? "Save the scale" : "Add the scale";
  const set = (patch: Partial<ScaleForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setApiProblems({});
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setFailure(null);
    if (Object.keys(scaleProblems(form)).length > 0) return;
    if (!branchId) {
      setFailure("Choose a branch first.");
      return;
    }
    save.mutate(
      scale
        ? { method: "patch", path: `/label-scales/${scale.id}`, body: patchBody(form, scale) }
        : { method: "post", path: "/label-scales", body: createBody(form, id, branchId) },
      {
        onSuccess: (saved) => {
          toast.success(scale ? `${saved.code} saved` : `${saved.code} added`);
          onSaved?.(saved);
          onClose();
        },
        onError: (error) => {
          setApiProblems(fieldErrorsOf(error));
          setFailure(errorMessage(error));
        },
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{scale ? `Change ${scale.code}` : "Add a label scale"}</DialogTitle>
            <DialogDescription>
              {scale || activeBranch
                ? "The scale gets every SKU with a scale code that the till sells here, at the till's regular price. Nothing is keyed in on the scale."
                : "Choose a branch first."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="scale-code"
              label="Code"
              required
              hint="Capitals, digits and dashes, e.g. FISH-1"
              error={shown("code")}
            >
              <Input
                {...describedBy("scale-code", shown("code"))}
                value={form.code}
                autoCapitalize="characters"
                autoComplete="off"
                className="font-mono"
                onChange={(event) => set({ code: event.target.value.toUpperCase() })}
              />
            </Field>
            <Field id="scale-name" label="Name" required error={shown("name")}>
              <Input
                {...describedBy("scale-name", shown("name"))}
                value={form.name}
                placeholder="e.g. Fish counter"
                onChange={(event) => set({ name: event.target.value })}
              />
            </Field>
            <Field id="scale-vendor" label="Make" required error={shown("vendor")}>
              <SelectControl
                id="scale-vendor"
                value={form.vendor}
                onChange={(vendor) => set({ vendor: vendor as LabelScaleVendor })}
                options={VENDOR_OPTIONS}
                placeholder="Choose"
                invalid={Boolean(shown("vendor"))}
              />
            </Field>
            <Field id="scale-model" label="Model" error={shown("model")}>
              <Input
                {...describedBy("scale-model", shown("model"))}
                value={form.model}
                onChange={(event) => set({ model: event.target.value })}
              />
            </Field>
            <Field
              id="scale-host"
              label="Network address"
              hint="Where the bridge reaches it. Empty: its PLU file is imported by hand."
              error={shown("host")}
            >
              <Input
                {...describedBy("scale-host", shown("host"))}
                value={form.host}
                autoComplete="off"
                placeholder="192.168.1.40"
                className="font-mono"
                onChange={(event) => set({ host: event.target.value })}
              />
            </Field>
            <Field id="scale-port" label="Port" error={shown("port")}>
              <Input
                {...describedBy("scale-port", shown("port"))}
                value={form.port}
                inputMode="numeric"
                autoComplete="off"
                className="font-mono"
                onChange={(event) => set({ port: event.target.value })}
              />
            </Field>
            <Field
              id="scale-categories"
              label="Categories"
              hint="Only SKUs in these categories (and those under them). None: every SKU with a scale code."
              className="sm:col-span-2"
            >
              <MultiPick
                id="scale-categories"
                label="Categories"
                noun={{ one: "category", many: "categories" }}
                loading={categories.isPending}
                options={categoryOptions(categories.data ?? [])}
                value={form.categoryIds}
                onChange={(categoryIds) => set({ categoryIds })}
              />
            </Field>
            <Field
              id="scale-capacity"
              label="PLUs it holds"
              required
              hint="A longer list is refused rather than cut, so no SKU goes missing."
              error={shown("pluCapacity")}
            >
              <Input
                {...describedBy("scale-capacity", shown("pluCapacity"))}
                value={form.pluCapacity}
                inputMode="numeric"
                onChange={(event) => set({ pluCapacity: event.target.value })}
              />
            </Field>
            <Field
              id="scale-weighing"
              label="Weighing scale register entry"
              hint="Its BSTI verification lets the scale print prices for sale."
              error={shown("weighingScaleId")}
            >
              {branchId ? (
                <WeighingScalePick
                  branchId={branchId}
                  value={form.weighingScaleId}
                  onChange={(weighingScaleId) => set({ weighingScaleId })}
                  error={shown("weighingScaleId")}
                />
              ) : null}
            </Field>
            <Field id="scale-note" label="Note" error={shown("note")} className="sm:col-span-2">
              <Textarea
                {...describedBy("scale-note", shown("note"))}
                value={form.note}
                rows={2}
                onChange={(event) => set({ note: event.target.value })}
              />
            </Field>
          </div>
          <FormError message={tried ? failure : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || !branchId}>
              {save.isPending ? "Saving…" : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
