"use client";

import {
  formatQty,
  milliQty,
  paisa,
  type CatalogSearchResultDto,
  type MilliQty,
  type ProductDto,
  type SupplierProductDto,
  type VariantDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Package,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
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
import { useSession } from "@/features/auth/session";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { searchCatalog, useSupplierProductMutation, useSupplierProducts } from "./api";

const PAGE_SIZE = 25;

interface Target {
  readonly variantId: string;
  readonly sku: string;
  readonly title: string;
  readonly existing: SupplierProductDto | null;
}

function variantTitle(productName: string, variantName: string): string {
  return variantName && variantName !== productName
    ? `${productName} · ${variantName}`
    : productName;
}

/** The SKU's base unit and pack units, needed to enter a minimum order and choose a pack. */
function useVariantUnits(variantId: string) {
  return useQuery({
    queryKey: ["catalog", "variant-units", variantId],
    queryFn: async () => {
      const variant = await api.get<VariantDto>(`/variants/${variantId}`);
      const product = await api.get<ProductDto>(`/products/${variant.productId}`);
      return { packs: variant.packs.filter((pack) => pack.isActive), unit: product.baseUnit };
    },
    staleTime: 60_000,
  });
}

function TermsForm({
  supplierId,
  target,
  onClose,
}: {
  supplierId: string;
  target: Target;
  onClose: () => void;
}) {
  const units = useVariantUnits(target.variantId);
  const mutation = useSupplierProductMutation(supplierId);
  const existing = target.existing;
  const [supplierSku, setSupplierSku] = useState(existing?.supplierSku ?? "");
  const [packId, setPackId] = useState(existing?.pack?.id ?? "");
  const [minOrder, setMinOrder] = useState<MilliQty | null>(
    existing?.minOrderMilli == null ? null : milliQty(existing.minOrderMilli),
  );
  const [leadTime, setLeadTime] = useState(
    existing?.leadTimeDays == null ? "" : String(existing.leadTimeDays),
  );
  const [preferred, setPreferred] = useState(existing?.isPreferred ?? false);
  const [qtyError, setQtyError] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const submit = () => {
    setFormError(null);
    const days = leadTime.trim();
    if (days !== "" && (!/^\d{1,3}$/.test(days) || Number(days) > 365)) {
      setLeadError("Use a whole number of days from 0 to 365");
      return;
    }
    setLeadError(null);
    if (qtyError) return;
    if (minOrder !== null && minOrder <= 0) {
      setQtyError("The minimum order must be more than zero");
      return;
    }
    mutation.mutate(
      {
        variantId: target.variantId,
        put: {
          supplierSku: supplierSku.trim() === "" ? null : supplierSku.trim(),
          packId: packId === "" ? null : packId,
          minOrderMilli: minOrder,
          leadTimeDays: days === "" ? null : Number(days),
          isPreferred: preferred,
          ...(existing ? { ifUnmodifiedSince: existing.updatedAt } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(existing ? "Supplier terms saved" : `${target.sku} added to the list`);
          onClose();
        },
        onError: (error) =>
          setFormError(
            isStale(error)
              ? "Someone else changed these terms. Close this and open it again."
              : errorMessage(error),
          ),
      },
    );
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{target.title}</DialogTitle>
        <DialogDescription>
          <span className="font-mono">{target.sku}</span> · this supplier’s terms for the product.
          The last cost is updated by goods receipts.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      {units.isError ? (
        <ErrorState error={units.error} onRetry={() => void units.refetch()} />
      ) : units.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <>
          <Field
            id="sp-sku"
            label="Supplier’s item code"
            hint="The code the supplier uses on their invoice."
          >
            <Input
              id="sp-sku"
              aria-describedby="sp-sku-hint"
              value={supplierSku}
              onChange={(event) => setSupplierSku(event.target.value)}
              maxLength={40}
              autoComplete="off"
              className="font-mono"
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field id="sp-pack" label="Sold by the supplier in">
              <SelectControl
                id="sp-pack"
                value={packId}
                onChange={setPackId}
                placeholder={`Single ${units.data.unit.code}`}
                noneLabel={`Single ${units.data.unit.code}`}
                options={units.data.packs.map((pack) => ({
                  value: pack.id,
                  label: `${pack.unit.name} of ${formatQty(milliQty(pack.factorMilli))} ${units.data.unit.code}`,
                }))}
              />
            </Field>
            <Field
              id="sp-min"
              label="Minimum order"
              hint={`In ${units.data.unit.name.toLowerCase()}; leave empty for none.`}
              error={qtyError ?? undefined}
            >
              <QtyInput
                id="sp-min"
                aria-describedby={qtyError ? "sp-min-error" : "sp-min-hint"}
                aria-invalid={qtyError ? true : undefined}
                value={minOrder}
                onChange={(value) => {
                  setMinOrder(value);
                  setQtyError(null);
                }}
                onInputError={setQtyError}
                unit={units.data.unit.code}
                allowsFraction={units.data.unit.allowsFraction}
              />
            </Field>
          </div>
          <Field
            id="sp-lead"
            label="Lead time (days)"
            hint="Days from order to delivery; used for reorder suggestions."
            error={leadError ?? undefined}
          >
            <Input
              id="sp-lead"
              aria-describedby={leadError ? "sp-lead-error" : "sp-lead-hint"}
              aria-invalid={leadError ? true : undefined}
              value={leadTime}
              onChange={(event) => setLeadTime(event.target.value)}
              inputMode="numeric"
              autoComplete="off"
              className="tabular-nums"
            />
          </Field>
          <SwitchRow
            id="sp-preferred"
            label="Preferred supplier for this product"
            description="Suggested first on purchase orders. A product has one preferred supplier."
            checked={preferred}
            onCheckedChange={setPreferred}
          />
        </>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={mutation.isPending || !units.isSuccess}
          aria-busy={mutation.isPending}
        >
          {mutation.isPending ? "Saving…" : existing ? "Save terms" : "Add to list"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function terms(item: SupplierProductDto): string {
  return [
    item.pack ? `per ${item.pack.unitCode}` : null,
    item.minOrderMilli == null ? null : `min ${formatQty(milliQty(item.minOrderMilli))}`,
    item.leadTimeDays == null
      ? null
      : `${item.leadTimeDays} day${item.leadTimeDays === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** PUR-02, PUR-10: what this supplier sells — its item codes, pack, minimum order, lead time. */
export function SupplierProductsTab({
  supplierId,
  canManage,
}: {
  supplierId: string;
  canManage: boolean;
}) {
  const { can } = useSession();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim(), 250);
  const products = useSupplierProducts(supplierId, {
    q: q || undefined,
    page,
    pageSize: PAGE_SIZE,
    sort: "name",
    status: "all",
  });
  const mutation = useSupplierProductMutation(supplierId);
  const [target, setTarget] = useState<Target | null>(null);
  const [picked, setPicked] = useState<CatalogSearchResultDto | null>(null);
  const [removing, setRemoving] = useState<SupplierProductDto | null>(null);
  const canPick = canManage && can("product.view");

  const rows = products.data?.data ?? [];
  const total = products.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const title = (item: SupplierProductDto) =>
    variantTitle(item.variant.productName, item.variant.name);

  return (
    <div className="flex flex-col gap-3">
      {canPick ? (
        <div className="flex flex-col gap-1.5 rounded-lg border bg-card p-4">
          <label htmlFor="sp-add" className="text-sm font-medium">
            Add a product this supplier sells
          </label>
          <EntityPicker<CatalogSearchResultDto>
            create={CREATE_PRODUCT}
            id="sp-add"
            value={picked}
            onChange={(item) => {
              setPicked(null);
              if (!item) return;
              const existing = rows.find((row) => row.variant.id === item.variantId) ?? null;
              setTarget({
                variantId: item.variantId,
                sku: item.sku,
                title: variantTitle(item.productName, item.variantName),
                existing,
              });
            }}
            search={searchCatalog}
            onScan={async (code) => (await searchCatalog(code))[0] ?? null}
            getKey={(item) => item.variantId}
            renderOption={(item) => (
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{variantTitle(item.productName, item.variantName)}</span>
                <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
              </span>
            )}
            renderValue={(item) => variantTitle(item.productName, item.variantName)}
            placeholder="Search by name or SKU, or scan a barcode"
            queryKey={["catalog", "search"]}
          />
        </div>
      ) : null}

      <div className="relative sm:max-w-sm">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Search this supplier’s products"
          aria-label="Search this supplier’s products"
          className="pl-9"
        />
      </div>

      {products.isError ? (
        <div className="rounded-lg border">
          <ErrorState error={products.error} onRetry={() => void products.refetch()} />
        </div>
      ) : products.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border">
          <EmptyState
            icon={Package}
            title={q ? "No products match" : "No products listed yet"}
            description={
              q
                ? "Try another name or SKU."
                : "List what this supplier sells to speed up purchase orders and track their last cost."
            }
          />
        </div>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border bg-card" aria-label="Products">
          {rows.map((item) => (
            <li key={item.variant.id} className="flex items-center gap-3 p-3 sm:p-4">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{title(item)}</span>
                  {item.isPreferred ? (
                    <Badge tone="primary">
                      <Star aria-hidden />
                      Preferred
                    </Badge>
                  ) : null}
                </span>
                <span className="text-sm text-muted-foreground">
                  <span className="font-mono">{item.variant.sku}</span>
                  {item.supplierSku ? (
                    <>
                      {" · their code "}
                      <span className="font-mono">{item.supplierSku}</span>
                    </>
                  ) : null}
                  {terms(item) ? ` · ${terms(item)}` : ""}
                </span>
              </div>
              {item.lastCostPaisa === undefined ? null : (
                <div className="flex shrink-0 flex-col items-end">
                  {item.lastCostPaisa === null ? (
                    <span className="text-sm text-muted-foreground">No receipt yet</span>
                  ) : (
                    <Money value={paisa(item.lastCostPaisa)} className="font-medium" />
                  )}
                  <span className="text-xs text-muted-foreground">
                    {item.lastCostAt ? `last cost, ${formatDate(item.lastCostAt)}` : "last cost"}
                  </span>
                </div>
              )}
              {canManage ? (
                <div className="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit terms for ${title(item)}`}
                    onClick={() =>
                      setTarget({
                        variantId: item.variant.id,
                        sku: item.variant.sku,
                        title: title(item),
                        existing: item,
                      })
                    }
                  >
                    <Pencil aria-hidden />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${title(item)} from the list`}
                    onClick={() => setRemoving(item)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {total > PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span className="tabular-nums" aria-live="polite">
            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setPage(page - 1)}
              disabled={page <= 1}
              aria-label="Previous page"
            >
              <ChevronLeft aria-hidden />
            </Button>
            <span className="min-w-16 text-center tabular-nums">
              {page} / {pages}
            </span>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setPage(page + 1)}
              disabled={page >= pages}
              aria-label="Next page"
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent>
          {target ? (
            <TermsForm
              key={target.variantId}
              supplierId={supplierId}
              target={target}
              onClose={() => setTarget(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={removing ? `Remove ${title(removing)} from this supplier?` : ""}
        description="Only the listing and its terms are removed. Purchase history and costs stay."
        confirmLabel="Remove from list"
        destructive
        pending={mutation.isPending}
        onConfirm={() => {
          if (!removing) return;
          mutation.mutate(
            { variantId: removing.variant.id },
            {
              onSuccess: () => {
                toast.success("Removed from the list");
                setRemoving(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
      {canManage && !canPick ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Plus className="size-4" aria-hidden />
          Adding products needs access to the catalog.
        </p>
      ) : null}
    </div>
  );
}
