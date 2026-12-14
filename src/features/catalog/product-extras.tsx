"use client";

import {
  addPaisa,
  lineAmount,
  milliQty,
  paisa,
  subtractPaisa,
  type BundleDto,
  type CatalogSearchResultDto,
  type MilliQty,
  type Paisa,
  type PriceTierDto,
  type ProductDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers3, PackagePlus, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { Money, Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { ApiError, api } from "@/lib/api";

function variantChoices(product: ProductDto) {
  return product.variants.map((variant) => ({
    value: variant.id,
    label: `${variant.sku} · ${variant.name}`,
  }));
}

interface TierRow {
  readonly key: string;
  readonly qty: MilliQty | null;
  readonly price: Paisa | null;
}

let tierCounter = 0;
const rowKey = () => `tier-${(tierCounter += 1)}`;

/** Problems with a tier list, keyed by row (`qty-<key>`, `price-<key>`), as the API checks them. */
export function tierErrors(
  rows: readonly TierRow[],
  basePricePaisa: number,
  mrpPaisa: number | null,
): Record<string, string> {
  const errors: Record<string, string> = {};
  rows.forEach((row, index) => {
    const previous = rows[index - 1];
    if (row.qty === null || row.qty <= 0) errors[`qty-${row.key}`] = "Enter the quantity";
    else if (previous?.qty != null && row.qty <= previous.qty)
      errors[`qty-${row.key}`] = "More than the tier above";
    if (row.price === null) errors[`price-${row.key}`] = "Enter the price";
    else if (row.price >= basePricePaisa) errors[`price-${row.key}`] = "Below the normal price";
    else if (mrpPaisa !== null && row.price > mrpPaisa)
      errors[`price-${row.key}`] = "Above the MRP";
    else if (previous?.price != null && row.price > previous.price)
      errors[`price-${row.key}`] = "Not more than the tier above";
  });
  return errors;
}

/** PRC-08: quantity prices — buy more of a SKU, pay less per unit. */
export function QuantityPricesTab({ product }: { product: ProductDto }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const [variantId, setVariantId] = useState(
    product.variants.find((variant) => variant.isDefault)?.id ?? product.variants[0]?.id ?? "",
  );
  const variant = product.variants.find((entry) => entry.id === variantId);
  const tiers = useQuery({
    queryKey: ["products", "price-tiers", variantId],
    queryFn: () => api.get<PriceTierDto[]>(`/variants/${variantId}/price-tiers`),
    enabled: variantId !== "",
  });
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Wholesale-style prices: from a quantity on, every unit of the bill costs less. A promotion
        or member discount still applies when it saves more.
      </p>
      {product.variants.length > 1 ? (
        <Field id="tiers-variant" label="Variant">
          <SelectControl
            id="tiers-variant"
            value={variantId}
            onChange={setVariantId}
            placeholder="Choose"
            options={variantChoices(product)}
          />
        </Field>
      ) : null}
      {!variant ? null : tiers.isPending ? (
        <PageSkeleton />
      ) : tiers.isError ? (
        <ErrorState error={tiers.error} onRetry={() => void tiers.refetch()} />
      ) : (
        <TierEditor
          key={`${variantId}-${tiers.dataUpdatedAt}`}
          variantId={variantId}
          unitCode={product.baseUnit.code}
          allowsFraction={product.saleType !== "piece"}
          basePricePaisa={variant.pricePaisa}
          mrpPaisa={variant.mrpPaisa}
          tiers={tiers.data}
          loadedAt={new Date(tiers.dataUpdatedAt).toISOString()}
          canEdit={can("promotion.manage")}
          onSaved={(saved) =>
            queryClient.setQueryData(["products", "price-tiers", variantId], saved)
          }
        />
      )}
    </div>
  );
}

function TierEditor({
  variantId,
  unitCode,
  allowsFraction,
  basePricePaisa,
  mrpPaisa,
  tiers,
  loadedAt,
  canEdit,
  onSaved,
}: {
  variantId: string;
  unitCode: string;
  allowsFraction: boolean;
  basePricePaisa: number;
  mrpPaisa: number | null;
  tiers: readonly PriceTierDto[];
  loadedAt: string;
  canEdit: boolean;
  onSaved: (tiers: PriceTierDto[]) => void;
}) {
  const [rows, setRows] = useState<TierRow[]>(() =>
    tiers.map((tier) => ({
      key: rowKey(),
      qty: milliQty(tier.minQtyMilli),
      price: paisa(tier.pricePaisa),
    })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const save = useMutation({
    mutationFn: (body: unknown) =>
      api.put<PriceTierDto[]>(`/variants/${variantId}/price-tiers`, body),
  });
  const change = (key: string, patch: Partial<TierRow>) => {
    setDirty(true);
    setErrors((all) => ({ ...all, [`qty-${key}`]: "", [`price-${key}`]: "" }));
    setRows((all) => all.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  return (
    <div className="flex flex-col gap-3">
      <FormError message={formError} />
      <p className="text-sm">
        Normal price <Money value={paisa(basePricePaisa)} className="font-medium" /> per {unitCode}
        {mrpPaisa !== null ? (
          <>
            {" "}
            · MRP <Money value={paisa(mrpPaisa)} />
          </>
        ) : null}
      </p>
      {rows.length === 0 ? (
        <EmptyState
          icon={Layers3}
          title="No quantity prices"
          description="Every quantity sells at the normal price."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Quantity prices">
          {rows.map((row, index) => {
            const saving =
              row.price !== null ? subtractPaisa(paisa(basePricePaisa), row.price) : null;
            return (
              <li key={row.key} className="flex flex-wrap items-start gap-3 p-3">
                <div className="flex w-40 flex-col gap-1">
                  <label
                    htmlFor={`tier-qty-${row.key}`}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    From (tier {index + 1})
                  </label>
                  <QtyInput
                    id={`tier-qty-${row.key}`}
                    value={row.qty}
                    onChange={(qty) => change(row.key, { qty })}
                    unit={unitCode}
                    allowsFraction={allowsFraction}
                    disabled={!canEdit}
                    aria-invalid={errors[`qty-${row.key}`] ? true : undefined}
                  />
                  {errors[`qty-${row.key}`] ? (
                    <span role="alert" className="text-xs font-medium text-destructive-strong">
                      {errors[`qty-${row.key}`]}
                    </span>
                  ) : null}
                </div>
                <div className="flex w-40 flex-col gap-1">
                  <label
                    htmlFor={`tier-price-${row.key}`}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Price per {unitCode}
                  </label>
                  <MoneyInput
                    id={`tier-price-${row.key}`}
                    value={row.price}
                    onChange={(price) => change(row.key, { price })}
                    disabled={!canEdit}
                    aria-invalid={errors[`price-${row.key}`] ? true : undefined}
                  />
                  {errors[`price-${row.key}`] ? (
                    <span role="alert" className="text-xs font-medium text-destructive-strong">
                      {errors[`price-${row.key}`]}
                    </span>
                  ) : saving !== null && saving > 0 ? (
                    <span className="text-xs text-success-strong">
                      <Money value={saving} className="text-inherit" /> less
                    </span>
                  ) : null}
                </div>
                {canEdit ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="self-end"
                    aria-label={`Remove tier ${index + 1}`}
                    onClick={() => {
                      setDirty(true);
                      setRows((all) => all.filter((entry) => entry.key !== row.key));
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit ? (
        <div className="flex flex-wrap justify-between gap-2">
          <Button
            variant="outline"
            disabled={rows.length >= 10}
            onClick={() => {
              setDirty(true);
              setRows((all) => [...all, { key: rowKey(), qty: null, price: null }]);
            }}
          >
            <Plus aria-hidden />
            Add tier
          </Button>
          <Button
            disabled={!dirty || save.isPending}
            aria-busy={save.isPending}
            onClick={() => {
              const problems = tierErrors(rows, basePricePaisa, mrpPaisa);
              setErrors(problems);
              if (Object.keys(problems).length > 0) return;
              setFormError(null);
              save.mutate(
                {
                  tiers: rows.map((row) => ({
                    minQtyMilli: row.qty ?? 0,
                    pricePaisa: row.price ?? 0,
                  })),
                  ifUnmodifiedSince: loadedAt,
                },
                {
                  onSuccess: (saved) => {
                    toast.success("Quantity prices saved");
                    onSaved(saved);
                  },
                  onError: (error) =>
                    setFormError(
                      isStale(error)
                        ? "Someone else changed these prices. Choose the variant again to reload them."
                        : errorMessage(error),
                    ),
                },
              );
            }}
          >
            {save.isPending ? "Saving…" : "Save quantity prices"}
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Changing quantity prices needs the “Manage promotions” permission.
        </p>
      )}
    </div>
  );
}

// Bundles (CAT-09) -------------------------------------------------------------------------------------

interface ComponentRow {
  readonly variantId: string;
  readonly sku: string;
  readonly name: string;
  readonly unitCode: string;
  readonly pricePaisa: number;
  readonly allowsFraction: boolean;
  readonly qty: MilliQty | null;
}

/** CAT-09: a bundle SKU made of other SKUs; its components leave stock when it sells. */
export function BundleTab({ product }: { product: ProductDto }) {
  const { can } = useSession();
  const [variantId, setVariantId] = useState(
    product.variants.find((variant) => variant.isDefault)?.id ?? product.variants[0]?.id ?? "",
  );
  const bundle = useQuery({
    queryKey: ["products", "bundle", variantId],
    queryFn: () => api.get<BundleDto>(`/variants/${variantId}/bundle`),
    enabled: variantId !== "",
  });
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        A bundle (e.g. a tea set or an Eid pack) is sold as one item at its own price and holds no
        stock: each sale takes its components out of stock.
      </p>
      {product.variants.length > 1 ? (
        <Field id="bundle-variant" label="Variant">
          <SelectControl
            id="bundle-variant"
            value={variantId}
            onChange={setVariantId}
            placeholder="Choose"
            options={variantChoices(product)}
          />
        </Field>
      ) : null}
      {bundle.isPending ? (
        <PageSkeleton />
      ) : bundle.isError ? (
        <ErrorState error={bundle.error} onRetry={() => void bundle.refetch()} />
      ) : (
        <BundleEditor
          key={`${variantId}-${bundle.data.updatedAt ?? "new"}`}
          variantId={variantId}
          bundle={bundle.data}
          canEdit={can("product.update")}
        />
      )}
    </div>
  );
}

function BundleEditor({
  variantId,
  bundle,
  canEdit,
}: {
  variantId: string;
  bundle: BundleDto;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<ComponentRow[]>(() =>
    bundle.components.map((component) => ({
      variantId: component.variant.id,
      sku: component.variant.sku,
      name: component.variant.name,
      unitCode: component.variant.unitCode,
      pricePaisa: component.variant.pricePaisa,
      allowsFraction: component.qtyMilli % 1000 !== 0,
      qty: milliQty(component.qtyMilli),
    })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const save = useMutation({
    mutationFn: (body: unknown) => api.put<BundleDto>(`/variants/${variantId}/bundle`, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(["products", "bundle", variantId], saved);
      return queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
  const partsValue = rows.reduce<Paisa>(
    (sum, row) => (row.qty ? addPaisa(sum, lineAmount(paisa(row.pricePaisa), row.qty)) : sum),
    paisa(0),
  );

  const add = (result: CatalogSearchResultDto | null) => {
    if (!result) return;
    if (result.variantId === variantId) return toast.info("A bundle cannot contain itself");
    if (rows.some((row) => row.variantId === result.variantId))
      return toast.info(`${result.sku} is already in the bundle`);
    setDirty(true);
    setRows((all) => [
      ...all,
      {
        variantId: result.variantId,
        sku: result.sku,
        name: searchResultName(result),
        unitCode: result.unitCode,
        pricePaisa: result.pricePaisa,
        allowsFraction: result.saleType !== "piece",
        qty: milliQty(1000),
      },
    ]);
  };

  return (
    <div className="flex flex-col gap-3">
      <FormError message={formError} />
      {bundle.isBundle ? (
        <p className="text-sm">
          Sells for <Money value={paisa(bundle.pricePaisa)} className="font-medium" />; its parts
          cost <Money value={paisa(bundle.componentsValuePaisa)} /> one by one.
        </p>
      ) : (
        <Alert tone="info" title="Not a bundle">
          Add at least two components to make this SKU a bundle. A SKU with stock cannot become one.
        </Alert>
      )}
      {canEdit ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="bundle-add" className="text-sm font-medium">
            Add a component
          </label>
          <EntityPicker<CatalogSearchResultDto>
            create={CREATE_PRODUCT}
            id="bundle-add"
            value={null}
            onChange={add}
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
            placeholder="Search or scan"
            queryKey={["catalog", "search"]}
          />
        </div>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState
          icon={PackagePlus}
          title="No components"
          description="This SKU is sold on its own."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border" aria-label="Bundle components">
          {rows.map((row) => (
            <li key={row.variantId} className="flex flex-wrap items-start gap-3 p-3">
              <span className="flex min-w-0 flex-1 basis-40 flex-col">
                <span className="truncate text-sm font-medium">{row.name}</span>
                <span className="text-xs text-muted-foreground">
                  <span className="font-mono">{row.sku}</span> ·{" "}
                  <Money value={paisa(row.pricePaisa)} />/{row.unitCode}
                </span>
              </span>
              <div className="flex w-36 flex-col gap-0.5">
                <QtyInput
                  aria-label={`Quantity of ${row.sku} in the bundle`}
                  value={row.qty}
                  onChange={(qty) => {
                    setDirty(true);
                    setErrors((all) => ({ ...all, [row.variantId]: "" }));
                    setRows((all) =>
                      all.map((entry) =>
                        entry.variantId === row.variantId ? { ...entry, qty } : entry,
                      ),
                    );
                  }}
                  unit={row.unitCode}
                  allowsFraction={row.allowsFraction}
                  disabled={!canEdit}
                />
                {errors[row.variantId] ? (
                  <span role="alert" className="text-xs font-medium text-destructive-strong">
                    {errors[row.variantId]}
                  </span>
                ) : row.qty ? (
                  <span className="text-xs text-muted-foreground">
                    <Qty value={row.qty} unit={row.unitCode} /> ={" "}
                    <Money value={lineAmount(paisa(row.pricePaisa), row.qty)} />
                  </span>
                ) : null}
              </div>
              {canEdit ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${row.sku}`}
                  onClick={() => {
                    setDirty(true);
                    setRows((all) => all.filter((entry) => entry.variantId !== row.variantId));
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 ? (
        <p className="flex justify-end gap-2 text-sm">
          <span className="text-muted-foreground">Parts one by one</span>
          <Money value={partsValue} className="font-medium" />
        </p>
      ) : null}
      {canEdit ? (
        <div className="flex justify-end">
          <Button
            disabled={!dirty || save.isPending}
            aria-busy={save.isPending}
            onClick={() => {
              const problems: Record<string, string> = {};
              for (const row of rows)
                if (!row.qty || row.qty <= 0) problems[row.variantId] = "Enter a quantity";
              if (rows.length === 1) {
                setFormError(
                  "A bundle has at least two components (use a pack unit for several of one item)",
                );
                return;
              }
              setErrors(problems);
              if (Object.keys(problems).length > 0) return;
              setFormError(null);
              save.mutate(
                {
                  components: rows.map((row) => ({
                    variantId: row.variantId,
                    qtyMilli: row.qty ?? 0,
                  })),
                  ...(bundle.updatedAt ? { ifUnmodifiedSince: bundle.updatedAt } : {}),
                },
                {
                  onSuccess: () => {
                    setDirty(false);
                    toast.success(rows.length === 0 ? "No longer a bundle" : "Bundle saved");
                  },
                  onError: (error) =>
                    setFormError(
                      error instanceof ApiError && isStale(error)
                        ? "Someone else changed this bundle. Choose the variant again to reload it."
                        : errorMessage(error),
                    ),
                },
              );
            }}
          >
            {save.isPending
              ? "Saving…"
              : rows.length === 0 && bundle.isBundle
                ? "Stop being a bundle"
                : "Save bundle"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
