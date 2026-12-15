"use client";

import {
  businessDateOf,
  formatQty,
  milliQty,
  paisa,
  PURCHASE_LIMIT_PERIODS,
  uuidv7,
  type CatalogSearchResultDto,
  type GovernmentPriceDto,
  type MilliQty,
  type Paisa,
  type PurchaseLimitDto,
  type PurchaseLimitPeriod,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Gavel, Plus, ShieldOff } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState } from "@/components/states";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";

const PERIOD_LABELS: Readonly<Record<PurchaseLimitPeriod, string>> = {
  bill: "per bill",
  day: "per day",
  week: "per week",
  month: "per month",
};

function SkuPicker({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: CatalogSearchResultDto | null;
  onChange: (value: CatalogSearchResultDto | null) => void;
  invalid?: boolean;
}) {
  return (
    <EntityPicker<CatalogSearchResultDto>
      id={id}
      value={value}
      onChange={onChange}
      search={searchCatalog}
      onScan={async (code) => (await searchCatalog(code))[0] ?? null}
      getKey={(result) => result.variantId}
      renderOption={(result) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{searchResultName(result)}</span>
          <span className="font-mono text-xs text-muted-foreground">{result.sku}</span>
        </span>
      )}
      renderValue={(result) => `${searchResultName(result)} (${result.sku})`}
      placeholder="Scan or search a product"
      queryKey={["catalog", "search"]}
      invalid={invalid}
    />
  );
}

function usePriceControlMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "put"; path: string; body: unknown }) =>
      api[input.method]<unknown>(input.path, input.body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["price-controls"] }),
        queryClient.invalidateQueries({ queryKey: ["pos"] }),
      ]),
  });
}

// Government prices (PRC-10) ----------------------------------------------------------------------

function GovernmentPriceDialog({ onClose }: { onClose: () => void }) {
  const [id] = useState(() => uuidv7());
  const [item, setItem] = useState<CatalogSearchResultDto | null>(null);
  const [price, setPrice] = useState<Paisa | null>(null);
  const [from, setFrom] = useState(() => businessDateOf(new Date()));
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = usePriceControlMutation();
  const submit = async () => {
    const next: Record<string, string> = {};
    if (!item) next.item = "Choose the product";
    if (price === null || price <= 0) next.price = "Enter the maximum price";
    if (!from) next.from = "Enter the date it applies from";
    if (reference.trim() === "") next.reference = "Give the gazette or order reference";
    setErrors(next);
    if (Object.keys(next).length > 0 || !item || price === null) return;
    try {
      await save.mutateAsync({
        method: "post",
        path: "/government-prices",
        body: {
          id,
          variantId: item.variantId,
          maxPricePaisa: price,
          effectiveFrom: from,
          reference: reference.trim(),
        },
      });
      toast.success(`Government price for ${item.sku} saved`);
      onClose();
    } catch (error) {
      setErrors({ form: errorMessage(error) });
    }
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>Add a government maximum price</DialogTitle>
        <DialogDescription>
          The counters cannot charge more than this from the date it applies (PRC-10).
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <Field id="gp-item" label="Product" required error={errors.item}>
          <SkuPicker id="gp-item" value={item} onChange={setItem} invalid={Boolean(errors.item)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="gp-price" label="Maximum price" required error={errors.price}>
            <MoneyInput id="gp-price" value={price} onChange={setPrice} />
          </Field>
          <Field id="gp-from" label="Applies from" required error={errors.from}>
            <Input
              id="gp-from"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
        </div>
        <Field
          id="gp-reference"
          label="Gazette or order reference"
          required
          error={errors.reference}
        >
          <Input
            id="gp-reference"
            value={reference}
            maxLength={200}
            onChange={(event) => setReference(event.target.value)}
          />
        </Field>
        <FormError message={errors.form ?? null} />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => void submit()} disabled={save.isPending} aria-busy={save.isPending}>
          Save
        </Button>
      </DialogFooter>
    </>
  );
}

function WithdrawDialog({ price, onClose }: { price: GovernmentPriceDto; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = usePriceControlMutation();
  const submit = async () => {
    if (reason.trim() === "") return setError("Say why it is withdrawn");
    try {
      await save.mutateAsync({
        method: "post",
        path: `/government-prices/${price.id}/deactivate`,
        body: { reason: reason.trim() },
      });
      toast.success("Government price withdrawn");
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>Withdraw the government price</DialogTitle>
        <DialogDescription>
          {price.variant?.name ?? price.variantId}: <Money value={paisa(price.maxPricePaisa)} />{" "}
          from {formatDate(price.effectiveFrom)}. It stays on record.
        </DialogDescription>
      </DialogHeader>
      <Field id="gp-withdraw-reason" label="Reason" required error={error ?? undefined}>
        <Textarea
          id="gp-withdraw-reason"
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="destructive"
          onClick={() => void submit()}
          disabled={save.isPending}
          aria-busy={save.isPending}
        >
          Withdraw
        </Button>
      </DialogFooter>
    </>
  );
}

function GovernmentPrices() {
  const { can } = useSession();
  const canEdit = can("product.price.update");
  const [adding, setAdding] = useState(0);
  const [withdrawing, setWithdrawing] = useState<GovernmentPriceDto | null>(null);
  const screen = useListScreen<GovernmentPriceDto>({
    screen: "catalog.government-prices",
    path: "/government-prices",
    queryKey: (query) => ["price-controls", "government", query],
    sort: "-effectiveFrom",
    filters: { status: "active" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<GovernmentPriceDto>[] = [
    {
      id: "sku",
      header: "Product",
      cell: ({ row }) => (
        <span className="flex min-w-44 flex-col">
          <span className="font-medium">{row.original.variant?.name ?? "—"}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.variant?.sku}
          </span>
        </span>
      ),
      meta: { label: "Product", csv: (price) => price.variant?.sku ?? price.variantId },
    },
    {
      id: "max",
      header: "Maximum price",
      cell: ({ row }) => (
        <Money value={paisa(row.original.maxPricePaisa)} className="font-medium" />
      ),
      meta: {
        label: "Maximum price",
        align: "right",
        sortField: "maxPricePaisa",
        csv: (price) => price.maxPricePaisa,
      },
    },
    {
      id: "from",
      header: "Applies from",
      cell: ({ row }) => formatDate(row.original.effectiveFrom),
      meta: {
        label: "Applies from",
        sortField: "effectiveFrom",
        csv: (price) => price.effectiveFrom,
      },
    },
    {
      id: "reference",
      header: "Reference",
      cell: ({ row }) => row.original.reference,
      meta: { label: "Reference", lowPriority: true, csv: (price) => price.reference },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) =>
        row.original.isActive === false ? (
          <Badge tone="neutral">Withdrawn</Badge>
        ) : (
          <Badge tone="success">In force</Badge>
        ),
      meta: {
        label: "Status",
        csv: (price) => (price.isActive === false ? "withdrawn" : "active"),
      },
    },
    ...(canEdit
      ? [
          {
            id: "actions",
            header: () => <span className="sr-only">Actions</span>,
            cell: ({ row }: { row: { original: GovernmentPriceDto } }) =>
              row.original.isActive === false ? null : (
                <Button variant="ghost" size="sm" onClick={() => setWithdrawing(row.original)}>
                  <ShieldOff aria-hidden />
                  Withdraw
                </Button>
              ),
            meta: { label: "Actions" },
          } satisfies ColumnDef<GovernmentPriceDto>,
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Prices fixed by the government; the counters refuse to charge more (PRC-10).
        </p>
        {canEdit ? (
          <Button onClick={() => setAdding((key) => key + 1)}>
            <Plus aria-hidden />
            Add government price
          </Button>
        ) : null}
      </div>
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(price) => price.id}
        caption="Government prices"
        exportName="government-prices"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: [
                  { value: "active", label: "In force" },
                  { value: "inactive", label: "Withdrawn" },
                  { value: "all", label: "Any status" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        }
        renderCard={(price) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{price.variant?.name}</span>
              <Money value={paisa(price.maxPricePaisa)} className="font-medium" />
            </div>
            <span className="text-sm text-muted-foreground">
              From {formatDate(price.effectiveFrom)} · {price.reference}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Gavel}
            title={screen.filtered ? "None match" : "No government prices"}
            description="When the government fixes the maximum price of an item, record it here."
          />
        }
      />
      <Dialog open={adding > 0} onOpenChange={(open) => !open && setAdding(0)}>
        <DialogContent>
          {adding > 0 ? <GovernmentPriceDialog key={adding} onClose={() => setAdding(0)} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={withdrawing !== null} onOpenChange={(open) => !open && setWithdrawing(null)}>
        <DialogContent>
          {withdrawing ? (
            <WithdrawDialog
              key={withdrawing.id}
              price={withdrawing}
              onClose={() => setWithdrawing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Purchase limits (PRC-20) ------------------------------------------------------------------------

function LimitDialog({ limit, onClose }: { limit: PurchaseLimitDto | null; onClose: () => void }) {
  const { activeBranch, me } = useSession();
  const [item, setItem] = useState<CatalogSearchResultDto | null>(null);
  const [scope, setScope] = useState<string>(
    limit ? (limit.branch?.id ?? "all") : (activeBranch?.id ?? "all"),
  );
  const [qty, setQty] = useState<MilliQty | null>(limit ? milliQty(limit.limitMilli) : null);
  const [period, setPeriod] = useState<PurchaseLimitPeriod>(limit?.period ?? "day");
  const [reason, setReason] = useState(limit?.reason ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = usePriceControlMutation();
  const variantId = limit?.variant.id ?? item?.variantId ?? null;
  const submit = async () => {
    const next: Record<string, string> = {};
    if (!variantId) next.item = "Choose the product";
    if (qty === null || qty <= 0) next.qty = "Enter the most one customer may buy";
    setErrors(next);
    if (Object.keys(next).length > 0 || !variantId) return;
    try {
      await save.mutateAsync({
        method: "put",
        path: `/purchase-limits/${variantId}${scope === "all" ? "" : `?branchId=${scope}`}`,
        body: { limitMilli: qty, period, reason: reason.trim() || null },
      });
      toast.success("Purchase limit saved");
      onClose();
    } catch (error) {
      setErrors({ form: errorMessage(error) });
    }
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {limit ? `Change the limit on ${limit.variant.name}` : "Limit purchases of an item"}
        </DialogTitle>
        <DialogDescription>
          During a shortage, how much one customer may buy (PRC-20). Walk-in customers are limited
          per bill.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        {limit ? null : (
          <Field id="limit-item" label="Product" required error={errors.item}>
            <SkuPicker
              id="limit-item"
              value={item}
              onChange={setItem}
              invalid={Boolean(errors.item)}
            />
          </Field>
        )}
        <Field id="limit-scope" label="Where">
          <SelectControl
            id="limit-scope"
            value={scope}
            onChange={setScope}
            placeholder="Where"
            options={[
              ...me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              })),
              { value: "all", label: "Every branch" },
            ]}
            disabled={Boolean(limit)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="limit-qty" label="Most one customer may buy" required error={errors.qty}>
            <QtyInput id="limit-qty" value={qty} onChange={setQty} unit="units" allowsFraction />
          </Field>
          <Field id="limit-period" label="Counted">
            <SelectControl
              id="limit-period"
              value={period}
              onChange={(value) => setPeriod(value as PurchaseLimitPeriod)}
              placeholder="Period"
              options={PURCHASE_LIMIT_PERIODS.map((value) => ({
                value,
                label: PERIOD_LABELS[value],
              }))}
            />
          </Field>
        </div>
        <Field id="limit-reason" label="Reason">
          <Input
            id="limit-reason"
            value={reason}
            maxLength={300}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. Onion shortage, Ramadan"
          />
        </Field>
        <FormError message={errors.form ?? null} />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => void submit()} disabled={save.isPending} aria-busy={save.isPending}>
          Save limit
        </Button>
      </DialogFooter>
    </>
  );
}

function PurchaseLimits() {
  const { can } = useSession();
  const canEdit = can("promotion.manage");
  const [editing, setEditing] = useState<{ key: number; limit: PurchaseLimitDto | null } | null>(
    null,
  );
  const switchOff = usePriceControlMutation();
  const screen = useListScreen<PurchaseLimitDto>({
    screen: "catalog.purchase-limits",
    path: "/purchase-limits",
    queryKey: (query) => ["price-controls", "limits", query],
    sort: "-updatedAt",
    filters: { status: "active" },
  });
  const { state, update } = screen;
  const off = (limit: PurchaseLimitDto) =>
    switchOff
      .mutateAsync({
        method: "put",
        path: `/purchase-limits/${limit.variant.id}${limit.branch ? `?branchId=${limit.branch.id}` : ""}`,
        body: { limitMilli: null, period: limit.period, reason: "Switched off" },
      })
      .then(() => toast.success(`Limit on ${limit.variant.sku} switched off`))
      .catch((error: unknown) => toast.error(errorMessage(error)));
  const columns: ColumnDef<PurchaseLimitDto>[] = [
    {
      id: "sku",
      header: "Product",
      cell: ({ row }) => (
        <span className="flex min-w-44 flex-col">
          <span className="font-medium">{row.original.variant.name}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.variant.sku}
          </span>
        </span>
      ),
      meta: { label: "Product", csv: (limit) => limit.variant.sku },
    },
    {
      id: "limit",
      header: "Limit",
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {formatQty(milliQty(row.original.limitMilli))} {PERIOD_LABELS[row.original.period]}
        </span>
      ),
      meta: { label: "Limit", csv: (limit) => `${limit.limitMilli} ${limit.period}` },
    },
    {
      id: "where",
      header: "Where",
      cell: ({ row }) => row.original.branch?.code ?? "Every branch",
      meta: { label: "Where", csv: (limit) => limit.branch?.code ?? "all" },
    },
    {
      id: "reason",
      header: "Reason",
      cell: ({ row }) => row.original.reason ?? "—",
      meta: { label: "Reason", lowPriority: true, csv: (limit) => limit.reason ?? "" },
    },
    {
      id: "updated",
      header: "Changed",
      cell: ({ row }) => (
        <span className="whitespace-nowrap">{formatDateTime(row.original.updatedAt)}</span>
      ),
      meta: { label: "Changed", lowPriority: true, csv: (limit) => limit.updatedAt },
    },
    ...(canEdit
      ? [
          {
            id: "actions",
            header: () => <span className="sr-only">Actions</span>,
            cell: ({ row }: { row: { original: PurchaseLimitDto } }) =>
              row.original.isActive ? (
                <span className="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing({ key: Date.now(), limit: row.original })}
                  >
                    Change
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => void off(row.original)}>
                    Switch off
                  </Button>
                </span>
              ) : (
                <Badge tone="neutral">Off</Badge>
              ),
            meta: { label: "Actions" },
          } satisfies ColumnDef<PurchaseLimitDto>,
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          How much one customer may buy during a shortage; the counter stops the bill above it.
        </p>
        {canEdit ? (
          <Button onClick={() => setEditing({ key: Date.now(), limit: null })}>
            <Plus aria-hidden />
            Limit an item
          </Button>
        ) : null}
      </div>
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(limit) => limit.id}
        caption="Purchase limits"
        exportName="purchase-limits"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: [
                  { value: "active", label: "In force" },
                  { value: "inactive", label: "Switched off" },
                  { value: "all", label: "Any status" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        }
        renderCard={(limit) => (
          <div className="flex flex-col gap-1">
            <span className="font-medium">{limit.variant.name}</span>
            <span className="text-sm">
              {formatQty(milliQty(limit.limitMilli))} {PERIOD_LABELS[limit.period]} ·{" "}
              {limit.branch?.code ?? "Every branch"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ShieldOff}
            title={screen.filtered ? "None match" : "No purchase limits"}
            description="Limit an item when stock is short, so every customer gets some."
          />
        }
      />
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {editing ? (
            <LimitDialog key={editing.key} limit={editing.limit} onClose={() => setEditing(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** PRC-10, PRC-20: government maximum prices and purchase limits. */
export function PriceControls() {
  return (
    <>
      <PageHeader
        title="Price rules"
        description="Government maximum prices and limits on how much one customer may buy."
      />
      <Tabs defaultValue="government">
        <TabsList>
          <TabsTrigger value="government">Government prices</TabsTrigger>
          <TabsTrigger value="limits">Purchase limits</TabsTrigger>
        </TabsList>
        <TabsContent value="government">
          <GovernmentPrices />
        </TabsContent>
        <TabsContent value="limits">
          <PurchaseLimits />
        </TabsContent>
      </Tabs>
    </>
  );
}
