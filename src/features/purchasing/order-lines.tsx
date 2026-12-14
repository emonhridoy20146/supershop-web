"use client";

import {
  addPaisa,
  lineAmount,
  milliQty,
  packsToBase,
  paisa,
  unitCostOf,
  wholePacksOf,
  type CatalogSearchResultDto,
  type MilliQty,
  type Paisa,
  type PurchaseOrderLineDto,
  type SupplierCostDto,
  type VariantDto,
  type VariantSupplierDto,
} from "@supershop/shared";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { Money, Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { QtyInput } from "@/components/qty-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { itemRefOf, searchResultName, type ItemRef } from "@/features/inventory/line-items";
import { itemName } from "@/features/inventory/item-name";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useSession } from "@/features/auth/session";

/** How a line's cost is entered: per base unit, or the line total exactly as on the bill. */
export type CostMode = "unit" | "total";

export interface OrderLine {
  readonly key: string;
  readonly item: ItemRef;
  /** The pack the line is ordered in; null for the base unit. */
  readonly packId: string | null;
  /** In the chosen pack (milli-packs) or in base milli-units. */
  readonly qty: MilliQty | null;
  readonly costMode: CostMode;
  /** The unit cost per base unit, or the line total, by `costMode`. */
  readonly cost: Paisa | null;
  readonly notes: string;
}

export interface PackOption {
  readonly id: string;
  readonly unitCode: string;
  readonly factorMilli: number;
}

const BASE = "base";

const variantKey = (variantId: string) => ["products", "variant", variantId] as const;
const termsKey = (variantId: string) => ["suppliers", "for-variant", variantId] as const;

const fetchVariant = (variantId: string) => api.get<VariantDto>(`/variants/${variantId}`);
const fetchTerms = (variantId: string) =>
  api.get<VariantSupplierDto[]>("/supplier-products", { query: { variantId, status: "active" } });

/** The line's quantity in base milli-units, or null when it is not entered. */
/**
 * SRM-11: what the supplier is expected to charge today, by product — the approved price list in
 * force, else what was paid last. Needs `cost.view`; without it the order falls back to the
 * last cost on the supplier's product list.
 */
function useSupplierCosts(supplierId: string | null) {
  const { can } = useSession();
  const allowed = supplierId !== null && can("cost.view") && can("supplier.view");
  const options = {
    queryKey: ["purchasing", "supplier-costs", supplierId],
    queryFn: () =>
      api.get<SupplierCostDto[]>("/supplier-price-lists/current", {
        query: { supplierId: supplierId ?? "" },
      }),
    staleTime: 60_000,
  };
  const queryClient = useQueryClient();
  const query = useQuery({ ...options, enabled: allowed });
  const costs = new Map((query.data ?? []).map((cost) => [cost.variant.id, cost]));
  /** The expected cost of one product, waiting for the list when it is still loading. */
  const costOf = async (variantId: string): Promise<SupplierCostDto | undefined> => {
    if (!allowed) return undefined;
    const all = await queryClient.fetchQuery(options).catch(() => []);
    return all.find((cost) => cost.variant.id === variantId);
  };
  return { costs, costOf };
}

/** The cost a new line starts with: the expected cost, else the last cost on the product list. */
export function startingCost(
  expected: SupplierCostDto | undefined,
  lastCostPaisa: number | null | undefined,
): Paisa | null {
  if (expected) return paisa(expected.costPaisa);
  return lastCostPaisa != null ? paisa(lastCostPaisa) : null;
}

export function baseQtyOf(line: OrderLine, packs: readonly PackOption[]): MilliQty | null {
  if (line.qty === null || line.qty <= 0) return null;
  if (!line.packId) return line.qty;
  const pack = packs.find((option) => option.id === line.packId);
  return pack ? packsToBase(line.qty, pack.factorMilli) : null;
}

/** The line total as the server will compute it (estimate for the form footer). */
export function lineTotalOf(line: OrderLine, baseQty: MilliQty | null): Paisa | null {
  if (line.cost === null || baseQty === null) return null;
  return line.costMode === "total" ? line.cost : lineAmount(line.cost, baseQty);
}

export function orderTotal(totals: readonly (Paisa | null)[]): Paisa {
  return addPaisa(paisa(0), ...totals.filter((total): total is Paisa => total !== null));
}

/** Problems a line has before it is sent, keyed `qty-<key>` and `cost-<key>`. */
export function orderLineErrors(lines: readonly OrderLine[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const line of lines) {
    if (line.qty === null || line.qty <= 0) errors[`qty-${line.key}`] = "Enter a quantity";
    if (line.cost === null)
      errors[`cost-${line.key}`] =
        line.costMode === "unit" ? "Enter the unit cost" : "Enter the line total";
  }
  return errors;
}

/** A saved purchase-order line back in the editor: in its pack when it is a whole number of them. */
export function orderLineOf(
  line: PurchaseOrderLineDto,
  allowsFraction: (unitCode: string) => boolean,
): OrderLine {
  const packs = line.pack ? wholePacksOf(line.qtyMilli, line.pack.factorMilli) : null;
  const total = line.lineTotalPaisa ?? null;
  const unit = line.costPaisa ?? null;
  // A total that is not the unit cost × quantity was typed from the bill; keep it that way.
  const typedTotal =
    total !== null && (unit === null || lineAmount(paisa(unit), milliQty(line.qtyMilli)) !== total);
  return {
    key: line.variant.id,
    item: {
      variantId: line.variant.id,
      sku: line.variant.sku,
      name: itemName(line.variant),
      unitCode: line.variant.unitCode,
      allowsFraction: allowsFraction(line.variant.unitCode),
    },
    packId: line.pack && packs !== null ? line.pack.id : null,
    qty: line.pack && packs !== null ? packs : milliQty(line.qtyMilli),
    costMode: typedTotal ? "total" : "unit",
    cost: typedTotal ? paisa(total) : unit === null ? null : paisa(unit),
    notes: line.notes ?? "",
  };
}

/** The request body of a line (`purchaseOrderLineSchema`). */
export function orderLineBody(line: OrderLine, packs: readonly PackOption[]) {
  return {
    variantId: line.item.variantId,
    qtyMilli: baseQtyOf(line, packs) ?? 0,
    packId: line.packId,
    notes: line.notes.trim() || null,
    ...(line.costMode === "unit"
      ? { costPaisa: line.cost ?? 0 }
      : { lineTotalPaisa: line.cost ?? 0 }),
  };
}

/** The packs of every line's variant, loaded once per variant and shared with the rows. */
export function usePackLookup(
  lines: readonly OrderLine[],
): (variantId: string) => readonly PackOption[] {
  const results = useQueries({
    queries: lines.map((line) => ({
      queryKey: variantKey(line.item.variantId),
      queryFn: () => fetchVariant(line.item.variantId),
      staleTime: 60_000,
    })),
  });
  const byVariant = new Map(
    lines.map((line, index) => [line.item.variantId, packOptionsOf(results[index]?.data)]),
  );
  return (variantId) => byVariant.get(variantId) ?? [];
}

export function packOptionsOf(variant: VariantDto | undefined): PackOption[] {
  return (variant?.packs ?? [])
    .filter((pack) => pack.isActive)
    .map((pack) => ({ id: pack.id, unitCode: pack.unit.code, factorMilli: pack.factorMilli }));
}

function TermsHint({
  terms,
  unitCode,
}: {
  terms: VariantSupplierDto | undefined;
  unitCode: string;
}) {
  if (!terms) return <span>Not on this supplier’s product list</span>;
  const parts: ReactNode[] = [];
  if (terms.supplierSku) parts.push(`Supplier SKU ${terms.supplierSku}`);
  if (terms.pack)
    parts.push(
      <>
        {terms.pack.unitCode} of <Qty value={milliQty(terms.pack.factorMilli)} unit={unitCode} />
      </>,
    );
  if (terms.minOrderMilli)
    parts.push(
      <>
        min <Qty value={milliQty(terms.minOrderMilli)} unit={unitCode} />
      </>,
    );
  if (terms.lastCostPaisa != null)
    parts.push(
      <>
        last <Money value={paisa(terms.lastCostPaisa)} />/{unitCode}
      </>,
    );
  if (parts.length === 0) return <span>No terms recorded</span>;
  return (
    <span>
      {parts.map((part, index) => (
        <span key={index}>
          {index > 0 ? " · " : ""}
          {part}
        </span>
      ))}
    </span>
  );
}

function LineRow({
  line,
  supplierId,
  expected,
  onChange,
  onRemove,
  errors,
  onError,
  disabled,
}: {
  line: OrderLine;
  supplierId: string | null;
  expected: SupplierCostDto | undefined;
  onChange: (line: OrderLine) => void;
  onRemove: () => void;
  errors: Readonly<Record<string, string>>;
  onError: (key: string, message: string) => void;
  disabled?: boolean;
}) {
  const variant = useQuery({
    queryKey: variantKey(line.item.variantId),
    queryFn: () => fetchVariant(line.item.variantId),
    staleTime: 60_000,
  });
  const terms = useQuery({
    queryKey: termsKey(line.item.variantId),
    queryFn: () => fetchTerms(line.item.variantId),
    staleTime: 60_000,
  });
  const packs = packOptionsOf(variant.data);
  const pack = packs.find((option) => option.id === line.packId) ?? null;
  const baseQty = baseQtyOf(line, packs);
  const total = lineTotalOf(line, baseQty);
  const supplierTerms = terms.data?.find((entry) => entry.supplier.id === supplierId);
  const qtyError = errors[`qty-${line.key}`];
  const costError = errors[`cost-${line.key}`];
  const packError = errors[`pack-${line.key}`];
  const sku = line.item.sku;

  return (
    <li className="grid gap-3 p-3 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{line.item.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{sku}</span>
        <span className="text-xs text-muted-foreground">
          {supplierId ? (
            terms.isPending ? (
              "Loading supplier terms…"
            ) : (
              <TermsHint terms={supplierTerms} unitCode={line.item.unitCode} />
            )
          ) : null}
        </span>
        {expected?.source === "price_list" ? (
          <span className="text-xs text-muted-foreground">
            Price list <Money value={paisa(expected.costPaisa)} />/{line.item.unitCode}
            {expected.effectiveFrom ? ` from ${formatDate(expected.effectiveFrom)}` : ""}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-start gap-2 md:justify-end">
        <div className="flex w-28 flex-col gap-0.5">
          <SelectControl
            id={`pack-${line.key}`}
            ariaLabel={`Unit of ${sku}`}
            value={line.packId ?? BASE}
            onChange={(value) => {
              onError(`pack-${line.key}`, "");
              onChange({ ...line, packId: value === BASE ? null : value, qty: null });
            }}
            placeholder="Unit"
            options={[
              { value: BASE, label: line.item.unitCode },
              ...packs.map((option) => ({ value: option.id, label: option.unitCode })),
            ]}
            disabled={disabled || variant.isPending}
            invalid={Boolean(packError)}
          />
          {packError ? (
            <span role="alert" className="text-xs font-medium text-destructive-strong">
              {packError}
            </span>
          ) : null}
        </div>
        <div className="flex w-32 flex-col gap-0.5">
          <QtyInput
            aria-label={`Quantity of ${sku}`}
            aria-invalid={qtyError ? true : undefined}
            value={line.qty}
            onChange={(qty) => {
              onError(`qty-${line.key}`, "");
              onChange({ ...line, qty });
            }}
            onInputError={(message) => onError(`qty-${line.key}`, message ?? "")}
            unit={pack ? pack.unitCode : line.item.unitCode}
            allowsFraction={pack ? false : line.item.allowsFraction}
            disabled={disabled}
          />
          {qtyError ? (
            <span role="alert" className="text-xs font-medium text-destructive-strong">
              {qtyError}
            </span>
          ) : pack && baseQty !== null ? (
            <span className="text-xs text-muted-foreground">
              = <Qty value={baseQty} unit={line.item.unitCode} />
            </span>
          ) : null}
        </div>
        <div className="flex w-32 flex-col gap-0.5">
          <SelectControl
            id={`cost-mode-${line.key}`}
            ariaLabel={`How the cost of ${sku} is entered`}
            value={line.costMode}
            onChange={(value) => {
              onError(`cost-${line.key}`, "");
              onChange({ ...line, costMode: value as CostMode, cost: null });
            }}
            placeholder="Cost"
            options={[
              { value: "unit", label: `Per ${line.item.unitCode}` },
              { value: "total", label: "Line total" },
            ]}
            disabled={disabled}
          />
        </div>
        <div className="flex w-32 flex-col gap-0.5">
          <MoneyInput
            aria-label={
              line.costMode === "unit"
                ? `Cost per ${line.item.unitCode} of ${sku}`
                : `Line total of ${sku}`
            }
            aria-invalid={costError ? true : undefined}
            value={line.cost}
            onChange={(cost) => {
              onError(`cost-${line.key}`, "");
              onChange({ ...line, cost });
            }}
            onInputError={(message) => onError(`cost-${line.key}`, message ?? "")}
            disabled={disabled}
          />
          {costError ? (
            <span role="alert" className="text-xs font-medium text-destructive-strong">
              {costError}
            </span>
          ) : line.costMode === "total" && line.cost !== null && baseQty !== null ? (
            <span className="text-xs text-muted-foreground">
              = <Money value={unitCostOf(line.cost, baseQty)} />/{line.item.unitCode}
            </span>
          ) : line.costMode === "unit" && total !== null ? (
            <span className="text-xs text-muted-foreground">
              Total <Money value={total} />
            </span>
          ) : null}
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Remove ${sku}`}
          disabled={disabled}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
      <Input
        aria-label={`Note for ${sku}`}
        placeholder="Note for the supplier (optional)"
        value={line.notes}
        onChange={(event) => onChange({ ...line, notes: event.target.value })}
        maxLength={300}
        disabled={disabled}
        className="md:col-span-2"
      />
    </li>
  );
}

/**
 * The lines of a purchase order (PUR-03): items by search or scan, each in its base unit or a
 * pack, with the cost per unit or the line total as on the supplier's bill. Defaults come from
 * the supplier's product list (pack, last cost) and the product's purchase pack.
 */
export function OrderLinesEditor({
  lines,
  onChange,
  supplierId,
  errors,
  onError,
  disabled,
}: {
  lines: readonly OrderLine[];
  onChange: (lines: OrderLine[]) => void;
  supplierId: string | null;
  errors: Readonly<Record<string, string>>;
  onError: (key: string, message: string) => void;
  disabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const packsOf = usePackLookup(lines);
  const expected = useSupplierCosts(supplierId);

  const add = async (result: CatalogSearchResultDto | null) => {
    if (!result) return;
    if (lines.some((line) => line.item.variantId === result.variantId)) {
      toast.info(`${result.sku} is already on the order`);
      return;
    }
    const item = itemRefOf(result);
    const [variant, terms, expectedCost] = await Promise.all([
      queryClient
        .fetchQuery({
          queryKey: variantKey(result.variantId),
          queryFn: () => fetchVariant(result.variantId),
          staleTime: 60_000,
        })
        .catch(() => undefined),
      queryClient
        .fetchQuery({
          queryKey: termsKey(result.variantId),
          queryFn: () => fetchTerms(result.variantId),
          staleTime: 60_000,
        })
        .catch(() => undefined),
      expected.costOf(result.variantId),
    ]);
    const supplierTerms = terms?.find((entry) => entry.supplier.id === supplierId);
    const packs = packOptionsOf(variant);
    const defaultPack =
      packs.find((pack) => pack.id === supplierTerms?.pack?.id) ??
      packs.find((pack) => variant?.packs.find((entry) => entry.id === pack.id)?.isPurchaseDefault);
    onChange([
      ...lines,
      {
        key: result.variantId,
        item,
        packId: defaultPack?.id ?? null,
        qty: null,
        costMode: "unit",
        cost: startingCost(expectedCost, supplierTerms?.lastCostPaisa),
        notes: "",
      },
    ]);
  };

  const totals = lines.map((line) => lineTotalOf(line, baseQtyOf(line, packsOf(line.key))));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="po-add" className="text-sm font-medium">
          Items
        </label>
        <EntityPicker<CatalogSearchResultDto>
          create={CREATE_PRODUCT}
          id="po-add"
          value={null}
          onChange={(result) => void add(result)}
          search={searchCatalog}
          onScan={async (code) => (await searchCatalog(code))[0] ?? null}
          getKey={(result) => result.variantId}
          renderOption={(result) => (
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{searchResultName(result)}</span>
              <span className="font-mono text-xs text-muted-foreground">{result.sku}</span>
            </span>
          )}
          renderValue={(result) => searchResultName(result)}
          placeholder="Search or scan to add an item"
          queryKey={["catalog", "search"]}
          disabled={disabled}
        />
        {errors.lines ? (
          <p role="alert" className="text-xs font-medium text-destructive-strong">
            {errors.lines}
          </p>
        ) : null}
      </div>
      {lines.length > 0 ? (
        <>
          <ul className="flex flex-col divide-y rounded-md border" aria-label="Order lines">
            {lines.map((line) => (
              <LineRow
                key={line.key}
                line={line}
                supplierId={supplierId}
                expected={expected.costs.get(line.item.variantId)}
                onChange={(next) =>
                  onChange(lines.map((entry) => (entry.key === line.key ? next : entry)))
                }
                onRemove={() => onChange(lines.filter((entry) => entry.key !== line.key))}
                errors={errors}
                onError={onError}
                disabled={disabled}
              />
            ))}
          </ul>
          <p className="flex items-baseline justify-end gap-2 text-sm">
            <span className="text-muted-foreground">
              {lines.length} line{lines.length === 1 ? "" : "s"} · order total
            </span>
            <Money value={orderTotal(totals)} className="text-base font-semibold" />
          </p>
        </>
      ) : null}
    </div>
  );
}
