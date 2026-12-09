"use client";

import {
  formatBDT,
  milliQty,
  paisa,
  parsePercentBp,
  percentOf,
  addPaisa,
  uuidv7,
  type MilliQty,
  type Paisa,
  type PriceChangeDto,
  type ProductDto,
  type ProductListItemDto,
  type VariantDto,
} from "@supershop/shared";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Grid3x3, Percent, RotateCcw, Undo2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { useList } from "@/features/settings/api";
import { useListState } from "@/components/data-table/use-list-state";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { queryKeys } from "@/lib/query";
import { useAllCategories } from "./api";
import { categoryOptions } from "./category-tree";
import { canCancel, savedPricesText } from "./price-change-model";

const PAGE_SIZE = 25;

interface Row {
  readonly product: ProductDto;
  readonly variant: VariantDto;
}

/** What the person has typed but not saved, per variant. `undefined` = untouched. */
interface Draft {
  price?: Paisa | null;
  branchPrice?: Paisa | null;
  min?: MilliQty | null;
  max?: MilliQty | null;
  reorder?: MilliQty | null;
}

type DraftKey = keyof Draft;

function original(row: Row, key: DraftKey): number | null {
  const branch = row.variant.branch;
  if (key === "price") return row.variant.pricePaisa;
  if (key === "branchPrice") return branch?.overridePricePaisa ?? null;
  if (key === "min") return branch?.minQtyMilli ?? null;
  if (key === "max") return branch?.maxQtyMilli ?? null;
  return branch?.reorderQtyMilli ?? null;
}

function current(row: Row, draft: Draft | undefined, key: DraftKey): number | null {
  return draft && draft[key] !== undefined ? (draft[key] ?? null) : original(row, key);
}

function changed(row: Row, draft: Draft | undefined, key: DraftKey): boolean {
  return draft !== undefined && draft[key] !== undefined && draft[key] !== original(row, key);
}

/** Problems with a row's typed values, shown under the cell and blocking the save. */
export function rowIssues(row: Row, draft: Draft | undefined): Partial<Record<DraftKey, string>> {
  const issues: Partial<Record<DraftKey, string>> = {};
  const mrp = row.variant.mrpPaisa;
  const price = current(row, draft, "price");
  const branchPrice = current(row, draft, "branchPrice");
  if (price === null) issues.price = "Enter a price";
  else if (mrp !== null && price > mrp) issues.price = "Above the MRP";
  if (branchPrice !== null && mrp !== null && branchPrice > mrp)
    issues.branchPrice = "Above the MRP";
  const min = current(row, draft, "min");
  const max = current(row, draft, "max");
  if (min !== null && max !== null && max < min) issues.max = "Below the minimum";
  return issues;
}

function Cell({
  invalid,
  dirty,
  message,
  children,
}: {
  invalid: boolean;
  dirty: boolean;
  message?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-28 flex-col gap-0.5 rounded-md", dirty && "bg-warning-soft/60")}>
      {children}
      {invalid && message ? (
        <span role="alert" className="text-xs font-medium text-destructive-strong">
          {message}
        </span>
      ) : null}
    </div>
  );
}

function AdjustDialog({
  open,
  onOpenChange,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: (basisPoints: number) => void;
}) {
  const [text, setText] = useState("");
  const [down, setDown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            try {
              const bp = parsePercentBp(text);
              setError(null);
              onApply(down ? -bp : bp);
              setText("");
              onOpenChange(false);
            } catch {
              setError("Enter a percentage from 0 to 100, e.g. 5 or 2.5");
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Change base prices by a percentage</DialogTitle>
            <DialogDescription>
              Applies to every row on this page. Results are rounded to the paisa and never go above
              the MRP; you can still edit each row before saving.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Button
              variant={down ? "outline" : "secondary"}
              aria-pressed={!down}
              onClick={() => setDown(false)}
            >
              Raise
            </Button>
            <Button
              variant={down ? "secondary" : "outline"}
              aria-pressed={down}
              onClick={() => setDown(true)}
            >
              Lower
            </Button>
          </div>
          <Field id="adjust-percent" label="By (%)" required error={error ?? undefined}>
            <Input
              id="adjust-percent"
              value={text}
              onChange={(event) => setText(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              className="tabular-nums"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Apply to this page</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The bulk edit grid (05 §6a inline edit): base prices, this branch's price and its stock
 * levels for a page of products, edited in place with validation, saved together, and undoable.
 */
export function BulkEditGrid() {
  const { can, activeBranch } = useSession();
  const queryClient = useQueryClient();
  const categories = useAllCategories("active");
  const list = useListState({ sort: "name", pageSize: PAGE_SIZE, filters: { categoryId: "" } });
  const { state, update } = list;
  const products = useList<ProductListItemDto>(queryKeys.products, "/products", {
    ...list.query,
    status: "active",
  });
  const ids = (products.data?.data ?? []).map((product) => product.id);
  const details = useQueries({
    queries: ids.map((id) => ({
      queryKey: [...queryKeys.product(id), activeBranch?.id ?? "none"],
      queryFn: () => api.get<ProductDto>(`/products/${id}`),
      staleTime: 30_000,
    })),
  });
  const loadingDetails = details.some((query) => query.isPending);
  const detailError = details.find((query) => query.isError)?.error;
  const rows: Row[] = details.flatMap((query) =>
    query.data
      ? query.data.variants
          .filter((variant) => variant.status !== "blocked")
          .map((variant) => ({ product: query.data, variant }))
      : [],
  );

  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [adjusting, setAdjusting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [lastSaved, setLastSaved] = useState<PriceChangeDto[] | null>(null);

  const canPrice = can("product.price.update");
  const canLevels = can("product.update") && activeBranch !== null;
  const set = (variantId: string, key: DraftKey, value: number | null) =>
    setDrafts((all) => ({ ...all, [variantId]: { ...all[variantId], [key]: value } }));

  const dirtyRows = rows.filter((row) =>
    (["price", "branchPrice", "min", "max", "reorder"] as const).some((key) =>
      changed(row, drafts[row.variant.id], key),
    ),
  );
  const invalid = dirtyRows.some(
    (row) => Object.keys(rowIssues(row, drafts[row.variant.id])).length > 0,
  );

  const applyPercent = (basisPoints: number) => {
    setDrafts((all) => {
      const next = { ...all };
      for (const row of rows) {
        const base = current(row, all[row.variant.id], "price");
        if (base === null) continue;
        let value = addPaisa(paisa(base), percentOf(paisa(base), basisPoints));
        if (value < 0) value = paisa(0);
        if (row.variant.mrpPaisa !== null && value > row.variant.mrpPaisa)
          value = paisa(row.variant.mrpPaisa);
        next[row.variant.id] = { ...next[row.variant.id], price: value };
      }
      return next;
    });
  };

  const refresh = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey: queryKeys.products() })]);

  const save = async () => {
    setFormError(null);
    setSaving(true);
    try {
      const priceLines = dirtyRows.flatMap((row) => {
        const draft = drafts[row.variant.id];
        const lines: Record<string, unknown>[] = [];
        if (changed(row, draft, "price"))
          lines.push({
            id: uuidv7(),
            variantId: row.variant.id,
            branchId: null,
            newPricePaisa: current(row, draft, "price"),
          });
        if (activeBranch && changed(row, draft, "branchPrice"))
          lines.push({
            id: uuidv7(),
            variantId: row.variant.id,
            branchId: activeBranch.id,
            newPricePaisa: current(row, draft, "branchPrice"),
          });
        return lines;
      });
      let saved: PriceChangeDto[] = [];
      if (priceLines.length > 0)
        saved = await api.post<PriceChangeDto[]>("/price-changes/bulk", {
          changes: priceLines,
          reason: reason.trim() || "Bulk price edit",
        });
      const levelRows = dirtyRows.filter((row) =>
        (["min", "max", "reorder"] as const).some((key) =>
          changed(row, drafts[row.variant.id], key),
        ),
      );
      const failures: string[] = [];
      for (const row of levelRows) {
        const draft = drafts[row.variant.id];
        try {
          await api.put(`/variants/${row.variant.id}/branches/${activeBranch?.id}`, {
            isListed: row.variant.branch?.isListed ?? true,
            minQtyMilli: current(row, draft, "min"),
            maxQtyMilli: current(row, draft, "max"),
            reorderQtyMilli: current(row, draft, "reorder"),
            ...(row.variant.branch?.updatedAt
              ? { ifUnmodifiedSince: row.variant.branch.updatedAt }
              : {}),
          });
        } catch (error) {
          failures.push(
            `${row.variant.sku}: ${error instanceof Error ? error.message : "not saved"}`,
          );
        }
      }
      setDrafts({});
      setLastSaved(saved.length > 0 ? saved : null);
      await refresh();
      if (failures.length > 0)
        setFormError(`Prices saved. Stock levels not saved for ${failures.join("; ")}`);
      else
        toast.success(
          `${saved.length > 0 ? savedPricesText(saved) : "Saved 0 prices"} and ${levelRows.length} stock level row${levelRows.length === 1 ? "" : "s"}`,
        );
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Nothing was saved. Try again.");
    } finally {
      setSaving(false);
    }
  };

  /** Undo of the last save: the old prices go back as new, recorded changes (never deleted). */
  const undo = async () => {
    if (!lastSaved) return;
    setSaving(true);
    try {
      // A change still waiting for approval never moved the price: withdraw it instead.
      const waiting = lastSaved.filter(
        (change) => canCancel(change) && change.status !== "applied",
      );
      const applied = lastSaved.filter((change) => change.status === "applied");
      for (const change of waiting) await api.post(`/price-changes/${change.id}/cancel`);
      if (applied.length > 0)
        await api.post("/price-changes/bulk", {
          changes: applied.map((change) => ({
            id: uuidv7(),
            variantId: change.variant.id,
            branchId: change.branch?.id ?? null,
            newPricePaisa: change.oldPricePaisa,
          })),
          reason: "Undo of a bulk price edit",
        });
      setLastSaved(null);
      await refresh();
      toast.success(
        applied.length > 0 ? "The previous prices are back" : "The price requests are withdrawn",
      );
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "The undo failed. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const total = products.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Bulk edit"
        description={
          activeBranch
            ? `Base prices for every branch, and the price and stock levels of ${activeBranch.code} · ${activeBranch.name}.`
            : "Base prices for every branch."
        }
        breadcrumbs={[{ label: "Products", href: "/products" }, { label: "Bulk edit" }]}
      />
      <div className="flex flex-col gap-3">
        <FilterBar
          search={{
            value: state.q,
            onChange: (q) => update({ q }),
            placeholder: "Search name, SKU or barcode",
          }}
          filters={[
            {
              key: "categoryId",
              label: "Category",
              value: state.filters.categoryId ?? "",
              options: [
                { value: "", label: "All categories" },
                ...categoryOptions(categories.data ?? []),
              ],
              onChange: (categoryId) => update({ categoryId }),
            },
          ]}
          extra={
            canPrice ? (
              <Button
                variant="outline"
                onClick={() => setAdjusting(true)}
                disabled={rows.length === 0}
              >
                <Percent aria-hidden />
                Change by %
              </Button>
            ) : null
          }
        />
        {dirtyRows.length > 0 ? (
          <Alert
            tone="warning"
            title={`${dirtyRows.length} row${dirtyRows.length === 1 ? "" : "s"} changed, not saved`}
          >
            Save or discard them before you change the page, the search or the category.
          </Alert>
        ) : null}
        {lastSaved ? (
          <Alert
            tone="success"
            title={`${lastSaved.length} price${lastSaved.length === 1 ? "" : "s"} saved`}
          >
            <Button variant="outline" size="sm" onClick={() => void undo()} disabled={saving}>
              <Undo2 aria-hidden />
              Undo these price changes
            </Button>
          </Alert>
        ) : null}
        <FormError message={formError} />

        {products.isError || detailError ? (
          <div className="rounded-lg border">
            <ErrorState
              error={products.error ?? detailError}
              onRetry={() => {
                void products.refetch();
                void refresh();
              }}
            />
          </div>
        ) : products.isPending || loadingDetails ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-lg border">
            <EmptyState
              icon={Grid3x3}
              title="No products to edit"
              description="Active products that match the search appear here."
            />
          </div>
        ) : (
          <div className="max-h-(--table-max-height) overflow-auto rounded-lg border">
            <Table className="[&_tr>*:first-child]:sticky [&_tr>*:first-child]:left-0 [&_tr>*:first-child]:z-10 [&_tr>*:first-child]:bg-card">
              <caption className="sr-only">Bulk edit</caption>
              <TableHeader className="sticky top-0 z-20 bg-card">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="min-w-48">Item</TableHead>
                  <TableHead className="text-right">MRP</TableHead>
                  <TableHead>Base price</TableHead>
                  {activeBranch ? (
                    <>
                      <TableHead>{activeBranch.code} price</TableHead>
                      <TableHead>Minimum</TableHead>
                      <TableHead>Maximum</TableHead>
                      <TableHead>Reorder qty</TableHead>
                    </>
                  ) : null}
                  <TableHead className="sr-only">Undo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const draft = drafts[row.variant.id];
                  const issues = rowIssues(row, draft);
                  const unit = row.product.baseUnit;
                  const rowDirty = (
                    ["price", "branchPrice", "min", "max", "reorder"] as const
                  ).some((key) => changed(row, draft, key));
                  const label =
                    row.variant.name && row.variant.name !== row.product.name
                      ? `${row.product.name} · ${row.variant.name}`
                      : row.product.name;
                  const money = (key: "price" | "branchPrice", placeholder?: string) => {
                    const value = current(row, draft, key);
                    return (
                      <Cell
                        invalid={Boolean(issues[key])}
                        dirty={changed(row, draft, key)}
                        message={issues[key]}
                      >
                        <MoneyInput
                          aria-label={`${key === "price" ? "Base price" : `${activeBranch?.code} price`} of ${label}`}
                          value={value === null ? null : paisa(value)}
                          onChange={(next) => set(row.variant.id, key, next)}
                          disabled={!canPrice || saving}
                          placeholder={placeholder}
                          aria-invalid={issues[key] ? true : undefined}
                        />
                      </Cell>
                    );
                  };
                  const qty = (key: "min" | "max" | "reorder", name: string) => {
                    const value = current(row, draft, key);
                    return (
                      <Cell
                        invalid={Boolean(issues[key])}
                        dirty={changed(row, draft, key)}
                        message={issues[key]}
                      >
                        <QtyInput
                          aria-label={`${name} of ${label}`}
                          value={value === null ? null : milliQty(value)}
                          onChange={(next) => set(row.variant.id, key, next)}
                          unit={unit.code}
                          allowsFraction={unit.allowsFraction}
                          disabled={!canLevels || saving}
                        />
                      </Cell>
                    );
                  };
                  return (
                    <TableRow key={row.variant.id} data-state={rowDirty ? "selected" : undefined}>
                      <TableCell>
                        <div className="flex min-w-0 flex-col">
                          <span className="font-medium">{label}</span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {row.variant.sku}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.variant.mrpPaisa === null
                          ? "—"
                          : formatBDT(paisa(row.variant.mrpPaisa))}
                      </TableCell>
                      <TableCell>{money("price")}</TableCell>
                      {activeBranch ? (
                        <>
                          <TableCell>{money("branchPrice", "Base")}</TableCell>
                          <TableCell>{qty("min", "Minimum stock")}</TableCell>
                          <TableCell>{qty("max", "Maximum stock")}</TableCell>
                          <TableCell>{qty("reorder", "Reorder quantity")}</TableCell>
                        </>
                      ) : null}
                      <TableCell>
                        {rowDirty ? (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Undo changes to ${label}`}
                            onClick={() =>
                              setDrafts((all) => {
                                const next = { ...all };
                                delete next[row.variant.id];
                                return next;
                              })
                            }
                          >
                            <RotateCcw aria-hidden />
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span className="tabular-nums" aria-live="polite">
            {total === 0
              ? "No products"
              : `Products ${(state.page - 1) * PAGE_SIZE + 1}–${Math.min(state.page * PAGE_SIZE, total)} of ${total}`}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => update({ page: state.page - 1 })}
              disabled={state.page <= 1 || dirtyRows.length > 0}
              aria-label="Previous page"
            >
              <ChevronLeft aria-hidden />
            </Button>
            <span className="min-w-16 text-center tabular-nums">
              {state.page} / {pages}
            </span>
            <Button
              variant="outline"
              size="icon"
              onClick={() => update({ page: state.page + 1 })}
              disabled={state.page >= pages || dirtyRows.length > 0}
              aria-label="Next page"
            >
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </div>

        {canPrice || canLevels ? (
          <div className="sticky bottom-16 z-20 -mx-4 flex flex-col gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur md:bottom-0 md:mx-0 md:flex-row md:items-end md:justify-end md:px-0">
            <Field id="bulk-reason" label="Reason for the price changes" className="md:w-80">
              <Input
                id="bulk-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={300}
                placeholder="e.g. Supplier price rise"
                autoComplete="off"
              />
            </Field>
            <Button
              variant="outline"
              onClick={() => setDrafts({})}
              disabled={dirtyRows.length === 0 || saving}
            >
              Discard changes
            </Button>
            <Button
              onClick={() => void save()}
              disabled={dirtyRows.length === 0 || invalid || saving}
              aria-busy={saving}
            >
              {saving
                ? "Saving…"
                : dirtyRows.length > 0
                  ? `Save ${dirtyRows.length} row${dirtyRows.length === 1 ? "" : "s"}`
                  : "Save"}
            </Button>
          </div>
        ) : null}
      </div>
      <AdjustDialog open={adjusting} onOpenChange={setAdjusting} onApply={applyPercent} />
    </>
  );
}
