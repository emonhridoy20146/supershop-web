"use client";

import {
  formatQty,
  milliQty,
  type BinDto,
  type BinRefDto,
  type CatalogSearchResultDto,
  type DarkStoreSlotDto,
  type SetDarkStoreSlotsBody,
  type SlottingSuggestionDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, LayoutGrid, Plus, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { EntityPicker } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { darkStoreKeys } from "./board";
import { DARK_STORE, slotMoves } from "./model";

/**
 * ONL-27 (D-209): each product's pick bin in the active branch, and the suggested slotting —
 * fast movers into the bins nearest the start of the walk.
 */

const BIN_RESULTS = 20;
const SUGGESTION_ROWS = 50;

function binText(bin: BinRefDto): string {
  return `${bin.code} · zone ${bin.zone}`;
}

function useSlotMutation(branchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SetDarkStoreSlotsBody) => api.put("/dark-store/slots", body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: darkStoreKeys.slots(branchId) }),
        queryClient.invalidateQueries({ queryKey: darkStoreKeys.slotting(branchId) }),
        queryClient.invalidateQueries({ queryKey: ["dark-store", "pick-path"] }),
      ]),
  });
}

/** The product picked for a new slot, or the slot being changed. */
interface SlotProduct {
  readonly id: string;
  readonly name: string;
  readonly sku: string;
}

function SlotDialog({
  branchId,
  slot,
  onClose,
}: {
  branchId: string;
  slot: DarkStoreSlotDto | null;
  onClose: () => void;
}) {
  const [product, setProduct] = useState<SlotProduct | null>(slot?.variant ?? null);
  const [bin, setBin] = useState<BinRefDto | null>(slot?.bin ?? null);
  const [tried, setTried] = useState(false);
  const save = useSlotMutation(branchId);
  const binError = fieldErrorsOf(save.error)["slots.0.binId"];
  const searchBins = async (q: string) =>
    (
      await api.list<BinDto>("/bins", {
        query: { branchId, q, status: "active", pageSize: BIN_RESULTS, sort: "code" },
      })
    ).data;
  const send = (binId: string | null, done: string) => {
    if (!product) return;
    save.mutate(
      { branchId, slots: [{ variantId: product.id, binId }] },
      {
        onSuccess: () => {
          toast.success(done);
          onClose();
        },
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!product || !bin) return;
            send(bin.id, `${product.name} is picked from ${bin.code}`);
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {slot ? `Pick bin for ${slot.variant.name}` : "Put a product in a bin"}
            </DialogTitle>
            <DialogDescription>
              Pickers walk to this bin for the product. One product per bin.
            </DialogDescription>
          </DialogHeader>
          {slot ? null : (
            <Field
              id="slot-product"
              label="Product"
              required
              error={tried && !product ? "Choose the product" : undefined}
            >
              <EntityPicker<CatalogSearchResultDto>
                id="slot-product"
                value={null}
                onChange={(item) =>
                  setProduct(
                    item
                      ? { id: item.variantId, name: searchResultName(item), sku: item.sku }
                      : null,
                  )
                }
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
                placeholder={product ? product.name : "Search or scan a product"}
                queryKey={["catalog", "search"]}
                invalid={tried && !product}
              />
            </Field>
          )}
          <Field
            id="slot-bin"
            label="Bin"
            required
            error={tried && !bin ? "Choose the bin" : binError}
          >
            <EntityPicker<BinDto | BinRefDto>
              id="slot-bin"
              value={bin}
              onChange={(value) => setBin(value)}
              search={searchBins}
              onScan={async (code) => (await searchBins(code)).find((b) => b.code === code) ?? null}
              getKey={(item) => item.id}
              renderOption={(item) => <span className="font-mono">{binText(item)}</span>}
              renderValue={(item) => <span className="font-mono">{binText(item)}</span>}
              placeholder="Search or scan a bin"
              queryKey={["bins", "search", branchId]}
              invalid={tried && !bin}
            />
          </Field>
          <FormError message={save.isError && !binError ? errorMessage(save.error) : null} />
          <DialogFooter className="flex-wrap gap-2">
            {slot ? (
              <Button
                type="button"
                variant="outline"
                className="sm:mr-auto"
                disabled={save.isPending}
                onClick={() => send(null, `${slot.variant.name} is out of its bin`)}
              >
                Take out of bin
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
              Save slot
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SuggestionRow({ line }: { line: SlottingSuggestionDto["lines"][number] }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 px-6 py-2 text-sm">
      <span className="flex min-w-0 items-center gap-2">
        <Badge tone="neutral">#{line.rank}</Badge>
        <span className="min-w-0">
          <span className="block break-words">{line.variant.name}</span>
          <span className="font-mono text-xs text-muted-foreground">{line.variant.sku}</span>
        </span>
      </span>
      <span className="flex items-center gap-2 font-mono text-sm">
        <span className={line.currentBin ? undefined : "text-muted-foreground"}>
          {line.currentBin ? line.currentBin.code : "No bin"}
        </span>
        <ArrowRight className="size-4 text-muted-foreground" aria-label="to" />
        <span>{line.suggestedBin.code}</span>
      </span>
    </li>
  );
}

/** The suggestion with its moves; applying it changes every moved slot in one go. */
function SlottingCard({ branchId, canEdit }: { branchId: string; canEdit: boolean }) {
  const suggestion = useQuery({
    queryKey: darkStoreKeys.slotting(branchId),
    queryFn: () => api.get<SlottingSuggestionDto>("/dark-store/slotting", { query: { branchId } }),
  });
  const apply = useSlotMutation(branchId);
  const title = <CardTitle className="text-base">Suggested slotting</CardTitle>;
  if (suggestion.isPending)
    return (
      <Card>
        <CardHeader>{title}</CardHeader>
        <CardContent>
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    );
  if (suggestion.isError)
    return (
      <Card>
        <CardHeader>{title}</CardHeader>
        <CardContent>
          <ErrorState error={suggestion.error} onRetry={() => void suggestion.refetch()} />
        </CardContent>
      </Card>
    );
  const data = suggestion.data;
  const moves = data.lines.filter((line) => line.moves);
  const body = slotMoves(branchId, data);
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          {title}
          <CardDescription>
            By units sold online over the last {data.velocityDays} days: the fastest movers go
            nearest the start of the walk.
            {data.unplaced > 0
              ? ` ${data.unplaced} more product${data.unplaced === 1 ? "" : "s"} found no free bin.`
              : ""}
          </CardDescription>
        </div>
        {canEdit && body ? (
          <Button
            disabled={apply.isPending}
            aria-busy={apply.isPending}
            onClick={() =>
              apply.mutate(body, {
                onSuccess: () =>
                  toast.success(`${moves.length} product${moves.length === 1 ? "" : "s"} moved`),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            <Sparkles aria-hidden />
            Apply {moves.length} move{moves.length === 1 ? "" : "s"}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        {moves.length === 0 ? (
          <p className="border-t px-6 py-4 text-sm text-muted-foreground">
            Every fast mover is already in its best bin.
          </p>
        ) : (
          <ul className="divide-y border-t" aria-label="Suggested moves">
            {moves.slice(0, SUGGESTION_ROWS).map((line) => (
              <SuggestionRow key={line.variant.id} line={line} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const columns: ColumnDef<DarkStoreSlotDto>[] = [
  {
    id: "bin",
    header: "Bin",
    cell: ({ row }) => <span className="font-mono font-medium">{row.original.bin.code}</span>,
    meta: { label: "Bin", sortField: "bin", csv: (slot) => slot.bin.code },
  },
  {
    id: "zone",
    header: "Zone",
    cell: ({ row }) => row.original.bin.zone,
    meta: { label: "Zone", csv: (slot) => slot.bin.zone },
  },
  {
    id: "product",
    header: "Product",
    cell: ({ row }) => (
      <span className="flex min-w-0 flex-col">
        <span className="break-words">{row.original.variant.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{row.original.variant.sku}</span>
      </span>
    ),
    meta: {
      label: "Product",
      sortField: "sku",
      csv: (slot) => `${slot.variant.sku} ${slot.variant.name}`,
    },
  },
  {
    id: "sold",
    header: "Sold online",
    cell: ({ row }) => (
      <span className="tabular-nums">{formatQty(milliQty(row.original.soldMilli))}</span>
    ),
    meta: { label: "Sold online", csv: (slot) => formatQty(milliQty(slot.soldMilli)) },
  },
  {
    id: "updated",
    header: "Changed",
    cell: ({ row }) => formatDateTime(row.original.updatedAt),
    meta: { label: "Changed", lowPriority: true, csv: (slot) => slot.updatedAt },
  },
];

function SlotList({ branchId, canEdit }: { branchId: string; canEdit: boolean }) {
  const [editing, setEditing] = useState<DarkStoreSlotDto | "new" | null>(null);
  const screen = useListScreen<DarkStoreSlotDto>({
    screen: "dark-store.slots",
    path: "/dark-store/slots",
    queryKey: (query) => [...darkStoreKeys.slots(branchId), query],
    sort: "bin",
    fixedQuery: { branchId },
  });
  const { state, update } = screen;
  return (
    <>
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(slot) => slot.variant.id}
        onOpen={canEdit ? (slot) => setEditing(slot) : undefined}
        caption="Pick slots"
        exportName="pick-slots"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search bin, SKU or product",
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={
              <>
                {screen.savedViews}
                {canEdit ? (
                  <Button variant="outline" onClick={() => setEditing("new")}>
                    <Plus aria-hidden />
                    Put in a bin
                  </Button>
                ) : null}
              </>
            }
          />
        }
        renderCard={(slot) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="break-words">{slot.variant.name}</span>
              <span className="font-mono font-medium">{slot.bin.code}</span>
            </div>
            <span className="text-sm text-muted-foreground">
              <span className="font-mono">{slot.variant.sku}</span> · zone {slot.bin.zone} · sold{" "}
              {formatQty(milliQty(slot.soldMilli))}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={LayoutGrid}
            title={screen.filtered ? "No slots match" : "No products in pick bins yet"}
            description={
              screen.filtered
                ? "Try another search or clear it."
                : "Apply the suggested slotting or put products in bins one by one."
            }
          />
        }
      />
      {editing ? (
        <SlotDialog
          branchId={branchId}
          slot={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

/** `/online-orders/dark-store/slots`. */
export function DarkStoreSlotsPage() {
  const { can, activeBranch } = useSession();
  const branchId = activeBranch?.id ?? null;
  const canEdit = can("bin.manage");
  return (
    <>
      <PageHeader
        title="Pick slots"
        description="Which bin each product is picked from. The pick path walks the bins in order."
        breadcrumbs={[
          { label: "Online orders", href: "/online-orders" },
          { label: "Dark store", href: DARK_STORE },
          { label: "Pick slots" },
        ]}
      />
      {branchId ? (
        <div className="flex flex-col gap-4">
          <SlottingCard branchId={branchId} canEdit={canEdit} />
          <SlotList branchId={branchId} canEdit={canEdit} />
        </div>
      ) : (
        <EmptyState
          icon={LayoutGrid}
          title="Choose a branch"
          description="Slots belong to one branch. Pick the branch at the top of the screen."
        />
      )}
    </>
  );
}
