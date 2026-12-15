"use client";

import {
  businessDateSchema,
  paisa,
  type Paisa,
  repackSplit,
  uuidv7,
  type CatalogSearchResultDto,
  type MilliQty,
  type RepackDto,
} from "@supershop/shared";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { useInventoryMutation, useLocations } from "./api";
import { itemRefOf, searchResultName, type ItemRef } from "./line-items";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

interface Output {
  readonly key: string;
  readonly item: ItemRef;
  readonly qty: MilliQty | null;
  readonly content: MilliQty | null;
  readonly batchNo: string;
  readonly expiryDate: string;
  /** MRP printed on the new packs; the SKU's MRP when empty (CAT-18, CAT-25). */
  readonly mrp: Paisa | null;
}

function ItemPicker({
  id,
  onPick,
  placeholder,
}: {
  id: string;
  onPick: (item: CatalogSearchResultDto) => void;
  placeholder: string;
}) {
  return (
    <EntityPicker<CatalogSearchResultDto>
      create={CREATE_PRODUCT}
      id={id}
      value={null}
      onChange={(item) => item && onPick(item)}
      search={searchCatalog}
      onScan={async (code) => (await searchCatalog(code))[0] ?? null}
      getKey={(item) => item.variantId}
      renderOption={(item) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{searchResultName(item)}</span>
          <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
        </span>
      )}
      renderValue={(item) => searchResultName(item)}
      placeholder={placeholder}
      queryKey={["catalog", "search"]}
    />
  );
}

/** CAT-10: one repack — take an amount of the input, make whole units of one or more outputs. */
export function RepackNew() {
  const router = useRouter();
  const { activeBranch } = useSession();
  const locations = useLocations(activeBranch?.id ?? null);
  const mutation = useInventoryMutation();
  const [id] = useState(() => uuidv7());
  const [locationId, setLocationId] = useState("");
  const [input, setInput] = useState<ItemRef | null>(null);
  const [inputQty, setInputQty] = useState<MilliQty | null>(null);
  const [outputs, setOutputs] = useState<Output[]>([]);
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const setOutput = (key: string, change: Partial<Output>) =>
    setOutputs((all) =>
      all.map((output) => (output.key === key ? { ...output, ...change } : output)),
    );
  const setError = (key: string, message: string) =>
    setErrors((all) => ({ ...all, [key]: message }));

  // Preview with the shared calculation (the server recomputes it when posting).
  const complete =
    outputs.length > 0 &&
    outputs.every(
      (output) =>
        output.qty !== null && output.qty > 0 && output.content !== null && output.content > 0,
    );
  let preview: { wastageMilli: MilliQty } | { problem: string } | null = null;
  if (inputQty !== null && inputQty > 0 && complete) {
    try {
      preview = repackSplit({
        inputQtyMilli: inputQty,
        inputValuePaisa: 0,
        outputs: outputs.map((output) => ({
          qtyMilli: output.qty ?? 0,
          contentMilli: output.content ?? 0,
        })),
      });
    } catch (error) {
      preview = {
        problem:
          error instanceof RangeError && error.message.includes("more than the input")
            ? "The products made need more than the amount used"
            : "Each product made must hold some of the amount used",
      };
    }
  }
  const overused = preview !== null && "problem" in preview;

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!input) problems.input = "Choose what is being repacked";
    if (inputQty === null || inputQty <= 0) problems.inputQty = "Enter how much is used";
    if (outputs.length === 0) problems.outputs = "Add at least one product made";
    for (const output of outputs) {
      if (output.qty === null || output.qty <= 0) problems[`qty-${output.key}`] = "Enter how many";
      if (output.content === null || output.content <= 0)
        problems[`content-${output.key}`] = "Enter the content";
      if (output.expiryDate && !businessDateSchema.safeParse(output.expiryDate).success)
        problems[`expiry-${output.key}`] = "Use a valid date";
    }
    setErrors(problems);
    if (Object.values(problems).some(Boolean) || overused || !input) return;
    setFormError(null);
    mutation.mutate(
      {
        method: "post",
        path: "/repacks",
        body: {
          id,
          locationId: locationId || null,
          input: { variantId: input.variantId, qtyMilli: inputQty },
          outputs: outputs.map((output) => ({
            variantId: output.item.variantId,
            qtyMilli: output.qty,
            contentMilli: output.content,
            batchNo: output.batchNo.trim() || null,
            expiryDate: output.expiryDate || null,
            mrpPaisa: output.mrp,
          })),
          notes: notes.trim() || null,
        },
      },
      {
        onSuccess: (result) => {
          setSaved(true);
          toast.success(`Repack ${(result as RepackDto).number} posted`);
          router.push(`/inventory/repacks/${id}`);
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <>
      <PageHeader
        title="Repack"
        breadcrumbs={[{ label: "Repacking", href: "/inventory/repacks" }, { label: "New" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        dirty={(input !== null || outputs.length > 0) && !saved}
        pending={mutation.isPending}
        submitLabel="Post repack"
        onCancel={() => router.push("/inventory/repacks")}
        error={<FormError message={formError} />}
      >
        <FormSection
          title="Used"
          description="The bulk stock taken out. Its whole cost moves to the products made; the rest is wastage."
        >
          <Field id="repack-input" label="Product" required error={errors.input}>
            {input ? (
              <div className="flex items-center justify-between gap-2 rounded-md border p-2">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{input.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{input.sku}</span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setInput(null);
                    setInputQty(null);
                  }}
                >
                  Change
                </Button>
              </div>
            ) : (
              <ItemPicker
                id="repack-input"
                onPick={(item) => setInput(itemRefOf(item))}
                placeholder="Search or scan the bulk product"
              />
            )}
          </Field>
          <Field id="repack-input-qty" label="Amount used" required error={errors.inputQty}>
            <QtyInput
              id="repack-input-qty"
              value={inputQty}
              onChange={(value) => {
                setInputQty(value);
                setError("inputQty", "");
              }}
              onInputError={(message) => setError("inputQty", message ?? "")}
              unit={input?.unitCode ?? ""}
              allowsFraction={input?.allowsFraction ?? true}
              disabled={!input}
            />
          </Field>
          <Field id="repack-location" label="Location">
            <WithQuickCreate entity="location" onCreated={(created) => setLocationId(created.id)}>
              <SelectControl
                id="repack-location"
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
        </FormSection>

        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold">Made</h2>
            <p className="text-sm text-muted-foreground">
              For each product made: how many whole units, and how much of the used product goes
              into one unit.
            </p>
          </div>
          <ItemPicker
            id="repack-output"
            placeholder="Search or scan a product made"
            onPick={(item) => {
              if (input && item.variantId === input.variantId)
                return toast.info("The product made must differ from the one used");
              if (outputs.some((output) => output.item.variantId === item.variantId))
                return toast.info(`${item.sku} is already on the list`);
              setOutputs([
                ...outputs,
                {
                  key: item.variantId,
                  item: itemRefOf(item),
                  qty: null,
                  content: null,
                  batchNo: "",
                  expiryDate: "",
                  mrp: item.mrpPaisa === null ? null : paisa(item.mrpPaisa),
                },
              ]);
            }}
          />
          {errors.outputs ? (
            <p role="alert" className="text-xs font-medium text-destructive-strong">
              {errors.outputs}
            </p>
          ) : null}
          {outputs.length > 0 ? (
            <ul className="flex flex-col divide-y rounded-md border" aria-label="Products made">
              {outputs.map((output) => (
                <li
                  key={output.key}
                  className="grid grid-cols-1 gap-3 p-3 md:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium">{output.item.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {output.item.sku}
                      </span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${output.item.sku}`}
                      onClick={() => setOutputs(outputs.filter((item) => item.key !== output.key))}
                      className="md:hidden"
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:flex md:items-start">
                    <Field
                      id={`qty-${output.key}`}
                      label="Units made"
                      error={errors[`qty-${output.key}`]}
                      className="md:w-32"
                    >
                      <QtyInput
                        id={`qty-${output.key}`}
                        value={output.qty}
                        onChange={(qty) => {
                          setOutput(output.key, { qty });
                          setError(`qty-${output.key}`, "");
                        }}
                        onInputError={(message) => setError(`qty-${output.key}`, message ?? "")}
                        unit={output.item.unitCode}
                        allowsFraction={output.item.allowsFraction}
                      />
                    </Field>
                    <Field
                      id={`content-${output.key}`}
                      label="Each holds"
                      error={errors[`content-${output.key}`]}
                      className="md:w-32"
                    >
                      <QtyInput
                        id={`content-${output.key}`}
                        value={output.content}
                        onChange={(content) => {
                          setOutput(output.key, { content });
                          setError(`content-${output.key}`, "");
                        }}
                        onInputError={(message) => setError(`content-${output.key}`, message ?? "")}
                        unit={input?.unitCode ?? ""}
                        allowsFraction={input?.allowsFraction ?? true}
                      />
                    </Field>
                    <Field id={`batch-${output.key}`} label="Batch" className="md:w-32">
                      <Input
                        id={`batch-${output.key}`}
                        value={output.batchNo}
                        onChange={(event) => setOutput(output.key, { batchNo: event.target.value })}
                        maxLength={40}
                        autoComplete="off"
                        className="font-mono"
                      />
                    </Field>
                    <Field
                      id={`expiry-${output.key}`}
                      label="Expiry"
                      error={errors[`expiry-${output.key}`]}
                      className="md:w-40"
                    >
                      <Input
                        id={`expiry-${output.key}`}
                        type="date"
                        value={output.expiryDate}
                        onChange={(event) =>
                          setOutput(output.key, { expiryDate: event.target.value })
                        }
                      />
                    </Field>
                    <Field
                      id={`mrp-${output.key}`}
                      label="MRP on pack"
                      error={errors[`mrp-${output.key}`]}
                      className="md:w-32"
                    >
                      <MoneyInput
                        id={`mrp-${output.key}`}
                        value={output.mrp}
                        onChange={(mrp) => {
                          setOutput(output.key, { mrp });
                          setError(`mrp-${output.key}`, "");
                        }}
                        onInputError={(message) => setError(`mrp-${output.key}`, message ?? "")}
                      />
                    </Field>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${output.item.sku}`}
                      onClick={() => setOutputs(outputs.filter((item) => item.key !== output.key))}
                      className="hidden self-end md:inline-flex"
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {preview && input ? (
            "problem" in preview ? (
              <Alert tone="destructive" title={preview.problem}>
                Check the units made and how much each holds.
              </Alert>
            ) : (
              <Alert
                tone={preview.wastageMilli > 0 ? "warning" : "success"}
                title={
                  preview.wastageMilli > 0
                    ? "Some is left over as wastage"
                    : "Everything used goes into the products made"
                }
              >
                Wastage <Qty value={preview.wastageMilli} unit={input.unitCode} />. Its cost is
                carried by the products made.
              </Alert>
            )
          ) : null}
        </section>
        <Field id="repack-notes" label="Notes">
          <Textarea
            id="repack-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={1000}
            rows={2}
          />
        </Field>
      </FormLayout>
    </>
  );
}
