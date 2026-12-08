"use client";

import {
  formatQty,
  milliQty,
  uuidv7,
  type AllocationPlanDto,
  type AllocationSuggestionDto,
  type CatalogSearchResultDto,
  type MilliQty,
} from "@supershop/shared";
import { Trash2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { itemRefOf, searchResultName } from "@/features/inventory/line-items";
import { errorMessage, fieldErrorsOf, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { useAllocationMutation } from "./allocations";
import {
  ALLOCATION_PLANS,
  allocationHref,
  planLines,
  planProblem,
  skusOf,
  skuTotal,
  type PlanSku,
} from "./otb-model";

/** PUR-15 (D-194): write or change a draft allocation plan. */

const MILLI = 1000;
/** Days of sales the suggested split looks back over. */
const SUGGEST_DAYS = 30;

interface Unit {
  readonly unitCode: string;
  readonly allowsFraction: boolean;
}

/** Saved lines carry no unit: whole quantities read as pieces, others as weighed goods. */
function guessedUnit(qtyMilli: number): Unit {
  return { unitCode: "units", allowsFraction: qtyMilli % MILLI !== 0 };
}

function unitsOf(plan: AllocationPlanDto | null): Record<string, Unit> {
  return Object.fromEntries(
    (plan?.lines ?? []).map((line) => [line.variant.id, guessedUnit(line.qtyMilli)]),
  );
}

function saveError(error: unknown): string {
  return isStale(error)
    ? "Someone changed this plan meanwhile. Open it again to see their changes."
    : errorMessage(error);
}

export function AllocationPlanEditor({
  plan,
  onDone,
}: {
  plan: AllocationPlanDto | null;
  /** Editing a saved plan: called after saving or cancelling. */
  onDone?: () => void;
}) {
  const { me, activeBranch } = useSession();
  const router = useRouter();
  const save = useAllocationMutation();
  const [id] = useState(uuidv7);
  const [sourceBranchId, setSourceBranchId] = useState(
    plan?.sourceBranch.id ?? activeBranch?.id ?? "",
  );
  const [notes, setNotes] = useState(plan?.notes ?? "");
  const [skus, setSkus] = useState<PlanSku[]>(() => skusOf(plan?.lines ?? []));
  const [units, setUnits] = useState<Record<string, Unit>>(() => unitsOf(plan));
  const [problem, setProblem] = useState<string | null>(null);
  const destinations = me.branches.filter((branch) => branch.id !== sourceBranchId);

  const setSku = (variantId: string, next: PlanSku | null) => {
    setProblem(null);
    setSkus((rows) =>
      next === null
        ? rows.filter((row) => row.variant.id !== variantId)
        : rows.map((row) => (row.variant.id === variantId ? next : row)),
    );
  };

  const add = (item: CatalogSearchResultDto | null) => {
    if (!item) return;
    if (skus.some((sku) => sku.variant.id === item.variantId)) {
      toast.info(`${item.sku} is already in the plan`);
      return;
    }
    const ref = itemRefOf(item);
    setProblem(null);
    setUnits((all) => ({
      ...all,
      [item.variantId]: { unitCode: ref.unitCode, allowsFraction: ref.allowsFraction },
    }));
    setSkus((rows) => [
      ...rows,
      { variant: { id: item.variantId, sku: item.sku, name: ref.name }, split: {} },
    ]);
  };

  const submit = () => {
    const found = planProblem(sourceBranchId, skus);
    if (found) return setProblem(found);
    setProblem(null);
    const lines = planLines(skus);
    const trimmed = notes.trim() || null;
    if (plan)
      return save.mutate(
        {
          method: "patch",
          path: `/allocation-plans/${plan.id}`,
          body: { notes: trimmed, lines, ifUnmodifiedSince: plan.updatedAt },
        },
        {
          onSuccess: () => {
            toast.success("Plan saved");
            onDone?.();
          },
        },
      );
    save.mutate(
      {
        method: "post",
        path: "/allocation-plans",
        body: { id, sourceBranchId, notes: trimmed, lines },
      },
      {
        onSuccess: (saved) => {
          toast.success("Plan saved as a draft");
          router.push(allocationHref(saved.id));
        },
      },
    );
  };

  const server = fieldErrorsOf(save.error);
  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {plan ? null : (
        <PageHeader
          title="New allocation plan"
          description="Choose where the goods are, add the SKUs, and split each one between branches by hand or by what each branch sold."
          breadcrumbs={[
            { label: "Allocation plans", href: ALLOCATION_PLANS },
            { label: "New plan" },
          ]}
        />
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="plan-source" label="Goods come from" required error={server.sourceBranchId}>
          <SelectControl
            id="plan-source"
            value={sourceBranchId}
            onChange={(value) => {
              setProblem(null);
              setSourceBranchId(value);
            }}
            disabled={plan !== null}
            placeholder="Choose the branch holding the goods"
            options={me.branches.map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
        <Field id="plan-notes" label="Notes" hint="Optional" error={server.notes}>
          <Textarea
            id="plan-notes"
            value={notes}
            maxLength={500}
            rows={2}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="plan-add" className="text-sm font-medium">
          SKUs to send
        </label>
        <EntityPicker<CatalogSearchResultDto>
          id="plan-add"
          value={null}
          onChange={add}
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
          placeholder="Search or scan to add a SKU"
          queryKey={["catalog", "search"]}
        />
      </div>
      {skus.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
          No SKUs yet. Add the goods to send out.
        </p>
      ) : (
        <ul className="flex flex-col gap-4" aria-label="SKUs to send">
          {skus.map((sku) => (
            <SkuCard
              key={sku.variant.id}
              sku={sku}
              unit={units[sku.variant.id] ?? guessedUnit(skuTotal(sku))}
              sourceBranchId={sourceBranchId}
              destinations={destinations}
              onChange={(next) => setSku(sku.variant.id, next)}
            />
          ))}
        </ul>
      )}
      <FormError message={problem ?? (save.isError ? saveError(save.error) : null)} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => (onDone ? onDone() : router.push(ALLOCATION_PLANS))}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
          {save.isPending ? "Saving…" : "Save plan"}
        </Button>
      </div>
    </form>
  );
}

function SkuCard({
  sku,
  unit,
  sourceBranchId,
  destinations,
  onChange,
}: {
  sku: PlanSku;
  unit: Unit;
  sourceBranchId: string;
  destinations: readonly { id: string; code: string; name: string }[];
  onChange: (next: PlanSku | null) => void;
}) {
  const [total, setTotal] = useState<MilliQty | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const suggest = async () => {
    if (sourceBranchId === "") return setNote("Choose where the goods come from first");
    if (total === null || total <= 0) return setNote("Enter how much to split");
    if (destinations.length === 0) return setNote("There is no other branch to send to");
    setNote(null);
    setSuggesting(true);
    try {
      const rows = await api.get<AllocationSuggestionDto[]>("/allocation-plans/suggest", {
        query: {
          sourceBranchId,
          variantId: sku.variant.id,
          qtyMilli: total,
          branchIds: destinations.map((branch) => branch.id).join(","),
          days: SUGGEST_DAYS,
        },
      });
      onChange({
        ...sku,
        split: Object.fromEntries(rows.map((row) => [row.branch.id, row.qtyMilli])),
      });
      setNote(
        `Split by sales over the last ${SUGGEST_DAYS} days: ${rows
          .filter((row) => row.qtyMilli > 0)
          .map((row) => row.branch.name)
          .join(", ")}`,
      );
    } catch (error) {
      setNote(errorMessage(error));
    } finally {
      setSuggesting(false);
    }
  };
  return (
    <li className="flex flex-col gap-3 rounded-md border p-3">
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{sku.variant.name}</span>
          <span className="font-mono text-xs text-muted-foreground">{sku.variant.sku}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">
            Sends {formatQty(milliQty(skuTotal(sku)))}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove ${sku.variant.sku}`}
            onClick={() => onChange(null)}
          >
            <Trash2 aria-hidden />
          </Button>
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex w-40 flex-col gap-1">
          <label htmlFor={`total-${sku.variant.id}`} className="text-xs font-medium">
            Quantity to split
          </label>
          <QtyInput
            id={`total-${sku.variant.id}`}
            value={total}
            onChange={setTotal}
            unit={unit.unitCode}
            allowsFraction={unit.allowsFraction}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => void suggest()}
          disabled={suggesting}
          aria-busy={suggesting}
        >
          <Wand2 aria-hidden />
          {suggesting ? "Working it out…" : "Split by sales"}
        </Button>
      </div>
      {note ? (
        <p role="status" className="text-xs text-muted-foreground">
          {note}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {destinations.map((branch) => (
          <div key={branch.id} className="flex flex-col gap-1">
            <label htmlFor={`qty-${sku.variant.id}-${branch.id}`} className="text-xs font-medium">
              {branch.name}
            </label>
            <QtyInput
              id={`qty-${sku.variant.id}-${branch.id}`}
              value={sku.split[branch.id] === undefined ? null : milliQty(sku.split[branch.id])}
              onChange={(qty) => onChange({ ...sku, split: { ...sku.split, [branch.id]: qty ?? 0 } })}
              unit={unit.unitCode}
              allowsFraction={unit.allowsFraction}
            />
          </div>
        ))}
      </div>
    </li>
  );
}
