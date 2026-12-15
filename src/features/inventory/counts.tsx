"use client";

import {
  milliQty,
  paisa,
  STOCK_COUNT_STATUSES,
  uuidv7,
  type CatalogSearchResultDto,
  type MilliQty,
  type StockCountDto,
  type StockCountLineDto,
  type StockCountStatus,
  type UncountedPolicy,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Plus,
  Printer,
  RotateCcw,
  ScanBarcode,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { categoryOptions } from "@/features/catalog/category-tree";
import { errorMessage } from "@/features/settings/common";
import { CheckboxList, SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { api, ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { inventoryKeys, useFractionUnits, useInventoryMutation, useLocations } from "./api";
import { searchResultName } from "./line-items";
import { itemName } from "./item-name";
import { approvalByMaker } from "@/features/workflow/self-approval";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const STATUS: Readonly<Record<StockCountStatus, { status: Status; label: string }>> = {
  open: { status: "pending", label: "Counting" },
  review: { status: "approved", label: "In review" },
  posted: { status: "posted", label: "Posted" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

export function CountStatusBadge({ status }: { status: StockCountStatus }) {
  return <StatusBadge status={STATUS[status].status} label={STATUS[status].label} />;
}

function Progress({ count }: { count: StockCountDto }) {
  const { lines, counted } = count.summary;
  const percent = lines === 0 ? 0 : Math.floor((counted * 100) / lines);
  return (
    <span className="flex min-w-28 flex-col gap-1">
      <span className="text-sm tabular-nums">
        {counted} of {lines}
      </span>
      <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        {/* A dynamic width is the one allowed inline style (05 §2). */}
        <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </span>
    </span>
  );
}

const columns: ColumnDef<StockCountDto>[] = [
  {
    id: "number",
    header: "Count",
    cell: ({ row }) => (
      <Link
        href={`/inventory/counts/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {row.original.number}
      </Link>
    ),
    meta: { label: "Count", sortField: "number", csv: (count) => count.number },
  },
  {
    id: "type",
    header: "Kind",
    cell: ({ row }) => (row.original.type === "full" ? "Full count" : "Cycle count"),
    meta: { label: "Kind", csv: (count) => count.type },
  },
  {
    id: "location",
    header: "Location",
    cell: ({ row }) => <span className="font-mono">{row.original.location.code}</span>,
    meta: { label: "Location", lowPriority: true, csv: (count) => count.location.code },
  },
  {
    id: "progress",
    header: "Counted",
    cell: ({ row }) => <Progress count={row.original} />,
    meta: { label: "Counted", csv: (count) => `${count.summary.counted}/${count.summary.lines}` },
  },
  {
    id: "variance",
    header: "Differences",
    cell: ({ row }) => row.original.summary.varianceLines,
    meta: {
      label: "Differences",
      align: "right",
      lowPriority: true,
      csv: (count) => count.summary.varianceLines,
    },
  },
  {
    id: "createdAt",
    header: "Started",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">{formatDate(row.original.createdAt)}</span>
    ),
    meta: {
      label: "Started",
      sortField: "createdAt",
      lowPriority: true,
      csv: (count) => count.createdAt,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <CountStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (count) => STATUS[count.status].label },
  },
];

// Start a count -----------------------------------------------------------------------------------
function StartCountDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const locations = useLocations(activeBranch?.id ?? null);
  const categories = useAllCategories("active");
  const mutation = useInventoryMutation();
  const [id, setId] = useState(() => uuidv7());
  const [type, setType] = useState<"full" | "cycle">("cycle");
  const [locationId, setLocationId] = useState("");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [items, setItems] = useState<CatalogSearchResultDto[]>([]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const close = (next: boolean) => {
    if (!next) {
      setId(uuidv7());
      setCategoryIds([]);
      setItems([]);
      setNotes("");
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = () => {
    if (type === "cycle" && categoryIds.length === 0 && items.length === 0) {
      setError("Choose at least one category or product to count");
      return;
    }
    setError(null);
    mutation.mutate(
      {
        method: "post",
        path: "/stock-counts",
        body: {
          id,
          type,
          locationId: locationId || null,
          categoryIds: type === "cycle" ? categoryIds : [],
          variantIds: type === "cycle" ? items.map((item) => item.variantId) : [],
          notes: notes.trim() || null,
        },
      },
      {
        onSuccess: (result) => {
          toast.success(`Count ${(result as StockCountDto).number} started`);
          close(false);
          router.push(`/inventory/counts/${id}`);
        },
        onError: (caught) => setError(errorMessage(caught)),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="md:max-w-2xl">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Start a stock count</DialogTitle>
            <DialogDescription>
              The expected stock is frozen now. Sales may go on; posting corrects stock by what was
              found.
            </DialogDescription>
          </DialogHeader>
          <FormError message={error} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field id="count-type" label="Kind" required>
              <SelectControl
                id="count-type"
                value={type}
                onChange={(next) => setType(next as "full" | "cycle")}
                placeholder="Choose"
                options={[
                  { value: "cycle", label: "Cycle count (some products)" },
                  { value: "full", label: "Full count (everything here)" },
                ]}
              />
            </Field>
            <Field id="count-location" label="Location" hint="One location per count sheet.">
              <WithQuickCreate entity="location" onCreated={(created) => setLocationId(created.id)}>
                <SelectControl
                  id="count-location"
                  value={locationId}
                  onChange={setLocationId}
                  placeholder="The sales floor"
                  noneLabel="The sales floor"
                  options={(locations.data ?? []).map((location) => ({
                    value: location.id,
                    label: `${location.code} · ${location.name}`,
                  }))}
                />
              </WithQuickCreate>
            </Field>
          </div>
          {type === "cycle" ? (
            <>
              <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
                <span className="text-sm font-medium">Categories</span>
                <CheckboxList
                  id="count-categories"
                  legend="Categories"
                  columns
                  value={categoryIds}
                  onChange={setCategoryIds}
                  options={categoryOptions(categories.data ?? []).map((option) => ({
                    value: option.value,
                    label: option.label,
                  }))}
                  empty="No categories yet."
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="count-items" className="text-sm font-medium">
                  And single products
                </label>
                <EntityPicker<CatalogSearchResultDto>
                  create={CREATE_PRODUCT}
                  id="count-items"
                  value={null}
                  onChange={(item) => {
                    if (item && !items.some((existing) => existing.variantId === item.variantId))
                      setItems([...items, item]);
                  }}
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
                  placeholder="Search or scan to add a product"
                  queryKey={["catalog", "search"]}
                />
                {items.length > 0 ? (
                  <ul className="flex flex-wrap gap-2" aria-label="Products to count">
                    {items.map((item) => (
                      <li key={item.variantId}>
                        <Badge tone="outline" className="gap-1 py-1">
                          {item.sku}
                          <button
                            type="button"
                            aria-label={`Remove ${item.sku}`}
                            className="rounded-sm hover:text-destructive-strong"
                            onClick={() =>
                              setItems(
                                items.filter((existing) => existing.variantId !== item.variantId),
                              )
                            }
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        </Badge>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </>
          ) : (
            <Alert tone="info" title="Everything in the location is counted">
              Plan it for a quiet time; every product with stock here becomes a line.
            </Alert>
          )}
          <Field id="count-notes" label="Notes">
            <Textarea
              id="count-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1000}
              rows={2}
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              {mutation.isPending ? "Starting…" : "Start count"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** INV-06: full and cycle stock counts of the acting branch. */
export function CountsList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const [starting, setStarting] = useState(false);
  const screen = useListScreen<StockCountDto>({
    screen: "inventory.counts",
    path: "/stock-counts",
    queryKey: (query) =>
      inventoryKeys.documents("counts", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  const addButton = can("stock.count") ? (
    <Button onClick={() => setStarting(true)}>
      <Plus aria-hidden />
      Start count
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Stock counts"
        description="Count what is on the shelf, review the differences, then post them as corrections."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(count) => count.id}
        onOpen={(count) => router.push(`/inventory/counts/${count.id}`)}
        caption="Stock counts"
        exportName="stock-counts"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...STOCK_COUNT_STATUSES.map((value) => ({ value, label: STATUS[value].label })),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(count) => (
          <div className="flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{count.number}</span>
              <CountStatusBadge status={count.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {count.type === "full" ? "Full" : "Cycle"} · {count.location.code} ·{" "}
              {formatDate(count.createdAt)}
            </span>
            <Progress count={count} />
          </div>
        )}
        empty={
          <EmptyState
            icon={ClipboardCheck}
            title={screen.filtered ? "No counts match" : "No counts yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Start with a cycle count of a few fast-moving categories."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                addButton
              )
            }
          />
        }
      />
      <StartCountDialog open={starting} onOpenChange={setStarting} />
    </>
  );
}

// The count sheet -------------------------------------------------------------------------------
const LINE_PAGE = 50;
type LineFilter = "all" | "uncounted" | "counted" | "variance";

function ScanBox({
  countId,
  onCounted,
}: {
  countId: string;
  onCounted: (line: StockCountLineDto) => void;
}) {
  const mutation = useInventoryMutation();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [last, setLast] = useState<StockCountLineDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const scan = () => {
    const value = code.trim();
    if (!value) return;
    setError(null);
    mutation.mutate(
      { method: "post", path: `/stock-counts/${countId}/scan`, body: { code: value } },
      {
        onSuccess: (result) => {
          const line = result as StockCountLineDto;
          setLast(line);
          onCounted(line);
          setCode("");
          input.current?.focus();
        },
        onError: (caught) => {
          setError(
            caught instanceof ApiError && caught.status === 404
              ? `No product with barcode ${value}`
              : // The scan box has no fields to highlight, so show the field's own message.
                caught instanceof ApiError && caught.fieldErrors[0]
                ? caught.fieldErrors[0].message
                : errorMessage(caught),
          );
          setCode("");
          input.current?.focus();
        },
      },
    );
  };

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border bg-card p-4"
      aria-label="Scan to count"
    >
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          scan();
        }}
      >
        <div className="relative min-w-0 flex-1">
          <ScanBarcode
            className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            ref={input}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="Scan or type a barcode"
            aria-label="Barcode"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            className="h-12 pl-11 font-mono text-base"
          />
        </div>
        <Button
          type="submit"
          size="lg"
          className="h-12"
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          Count
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        Each scan adds the barcode’s quantity (a carton barcode adds the whole carton).
      </p>
      <div aria-live="polite">
        {error ? (
          <Alert tone="destructive" title={error} />
        ) : last ? (
          <div className="flex items-center justify-between gap-3 rounded-md bg-success-soft p-3 text-success-strong">
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{itemName(last.variant)}</span>
              <span className="text-xs">Counted so far</span>
            </span>
            <Qty
              value={milliQty(last.countedMilli ?? 0)}
              unit={last.variant.unitCode}
              className="text-2xl font-semibold"
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}

function LineRow({
  line,
  editable,
  showCost,
  allowsFraction,
  countId,
}: {
  line: StockCountLineDto;
  editable: boolean;
  showCost: boolean;
  allowsFraction: boolean;
  countId: string;
}) {
  const mutation = useInventoryMutation();
  const [value, setValue] = useState<MilliQty | null>(
    line.countedMilli === null ? null : milliQty(line.countedMilli),
  );
  const [error, setError] = useState<string | null>(null);
  const dirty = value !== line.countedMilli;
  const save = () => {
    if (value === null || value < 0) {
      setError("Enter what was found, 0 for none");
      return;
    }
    setError(null);
    mutation.mutate(
      {
        method: "put",
        path: `/stock-counts/${countId}/lines`,
        body: {
          lines: [
            { variantId: line.variant.id, batchId: line.batch?.id ?? null, countedMilli: value },
          ],
        },
      },
      { onError: (caught) => setError(errorMessage(caught)) },
    );
  };
  const variance = line.varianceMilli;
  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <span className="flex min-w-0 flex-1 basis-48 flex-col">
        <Link
          href={`/inventory/stock/${line.variant.id}`}
          className="truncate font-medium hover:underline"
        >
          {itemName(line.variant)}
        </Link>
        <span className="font-mono text-xs text-muted-foreground">
          {line.variant.sku}
          {line.batch?.batchNo ? ` · batch ${line.batch.batchNo}` : ""}
          {line.countedBy ? ` · ${line.countedBy.name}` : ""}
        </span>
      </span>
      <span className="flex w-24 flex-col text-right">
        <span className="text-xs text-muted-foreground">Expected</span>
        <Qty value={milliQty(line.expectedMilli)} unit={line.variant.unitCode} />
      </span>
      <div className="flex w-40 flex-col gap-0.5">
        <span className="text-xs text-muted-foreground">Found</span>
        <div className="flex gap-1">
          <QtyInput
            aria-label={`Found of ${line.variant.sku}`}
            value={value}
            onChange={setValue}
            onInputError={setError}
            unit={line.variant.unitCode}
            allowsFraction={allowsFraction}
            disabled={!editable || mutation.isPending}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                save();
              }
            }}
          />
          {editable && dirty ? (
            <Button
              variant="outline"
              size="icon"
              onClick={save}
              disabled={mutation.isPending}
              aria-label={`Save count of ${line.variant.sku}`}
            >
              <CheckCircle2 aria-hidden />
            </Button>
          ) : null}
        </div>
        {error ? (
          <span role="alert" className="text-xs font-medium text-destructive-strong">
            {error}
          </span>
        ) : null}
      </div>
      <span className="flex w-24 flex-col text-right">
        <span className="text-xs text-muted-foreground">Difference</span>
        {variance === null ? (
          <span className="text-muted-foreground">Not counted</span>
        ) : (
          <Qty
            value={milliQty(variance)}
            className={cn(
              "font-medium",
              variance > 0 && "text-success-strong",
              variance === 0 && "text-muted-foreground",
            )}
          />
        )}
        {showCost && line.varianceValuePaisa != null && line.varianceValuePaisa !== 0 ? (
          <Money value={paisa(line.varianceValuePaisa)} className="text-xs" />
        ) : null}
      </span>
    </li>
  );
}

function CountLines({ count, editable }: { count: StockCountDto; editable: boolean }) {
  const { can } = useSession();
  const allowsFraction = useFractionUnits();
  const [filter, setFilter] = useState<LineFilter>(count.status === "open" ? "all" : "variance");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim(), 250);
  const lines = useQuery({
    queryKey: inventoryKeys.documents("count-lines", { id: count.id, filter, q, page }),
    queryFn: () =>
      api.list<StockCountLineDto>(`/stock-counts/${count.id}/lines`, {
        query: { filter, q: q || undefined, page, pageSize: LINE_PAGE },
      }),
    placeholderData: (previous) => previous,
  });
  const total = lines.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / LINE_PAGE));

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Search name or SKU"
          aria-label="Search lines"
          className="basis-full sm:max-w-xs sm:basis-auto"
        />
        <div className="w-full sm:w-48">
          <SelectControl
            id="count-filter"
            value={filter}
            onChange={(next) => {
              setFilter(next as LineFilter);
              setPage(1);
            }}
            placeholder="All lines"
            ariaLabel="Show"
            options={[
              { value: "all", label: "All lines" },
              { value: "uncounted", label: "Not counted yet" },
              { value: "counted", label: "Counted" },
              { value: "variance", label: "With a difference" },
            ]}
          />
        </div>
      </div>
      {lines.isError ? (
        <div className="rounded-lg border">
          <ErrorState error={lines.error} onRetry={() => void lines.refetch()} />
        </div>
      ) : lines.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : lines.data.data.length === 0 ? (
        <div className="rounded-lg border">
          <EmptyState
            icon={ClipboardCheck}
            title={
              filter === "variance"
                ? "No differences"
                : filter === "uncounted"
                  ? "Everything is counted"
                  : "No lines match"
            }
          />
        </div>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border bg-card" aria-label="Count lines">
          {lines.data.data.map((line) => (
            <LineRow
              key={`${line.id}-${line.countedMilli ?? "x"}`}
              line={line}
              editable={editable}
              showCost={can("cost.view")}
              allowsFraction={allowsFraction(line.variant.unitCode)}
              countId={count.id}
            />
          ))}
        </ul>
      )}
      {total > LINE_PAGE ? (
        <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
          <span className="tabular-nums">
            {(page - 1) * LINE_PAGE + 1}–{Math.min(page * LINE_PAGE, total)} of {total}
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
    </section>
  );
}

type Confirming = "review" | "reopen" | "cancel" | "post" | null;

/** INV-06: one count sheet — scan or type what is found, review the differences, post them. */
export function CountPage({ id }: { id: string }) {
  const { can, me } = useSession();
  const router = useRouter();
  const mutation = useInventoryMutation();
  const count = useQuery({
    queryKey: inventoryKeys.document("counts", id),
    queryFn: () => api.get<StockCountDto>(`/stock-counts/${id}`),
  });
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [policy, setPolicy] = useState<UncountedPolicy>("skip");
  const crumbs = [{ label: "Stock counts", href: "/inventory/counts" }];

  if (count.isPending || count.isError)
    return (
      <>
        <PageHeader title="Stock count" breadcrumbs={crumbs} />
        {count.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={count.error} onRetry={() => void count.refetch()} />
        )}
      </>
    );
  const data = count.data;
  const editable = data.status === "open" && can("stock.count");
  /** Q-P2e (D-159): whoever started a count cannot post it; a second person does. */
  // D-272: the owner may post a count they started (a self-approval).
  const own = approvalByMaker(me, [data.createdBy?.id]);
  const startedByMe = own.self && !own.allowed;
  const { summary } = data;

  const run = (kind: Exclude<Confirming, null>, reason: string) =>
    mutation.mutate(
      {
        method: "post",
        path: `/stock-counts/${data.id}/${kind}`,
        body: kind === "cancel" ? { reason } : kind === "post" ? { uncounted: policy } : undefined,
      },
      {
        onSuccess: () => {
          setConfirming(null);
          toast.success(
            kind === "review"
              ? "Sent to review"
              : kind === "reopen"
                ? "Counting again"
                : kind === "post"
                  ? "Count posted; stock corrected"
                  : "Count cancelled",
          );
        },
        onError: (error) =>
          toast.error(
            error instanceof ApiError && error.rule === "SELF_APPROVAL"
              ? "You started this count: someone else must post it"
              : errorMessage(error),
          ),
      },
    );

  const text = {
    review: {
      title: "Send to review?",
      description: "Counting stops so a manager can check the differences.",
      label: "Send to review",
    },
    reopen: {
      title: "Count again?",
      description: "The sheet opens for counting; counts already entered stay.",
      label: "Reopen count",
    },
    cancel: {
      title: `Cancel ${data.number}?`,
      description: "Nothing changes in stock. The sheet stays on record as cancelled.",
      label: "Cancel count",
    },
    post: {
      title: `Post ${data.number}?`,
      description:
        "Stock is corrected by every counted difference, at average cost. This cannot be undone; a mistake needs an adjustment.",
      label: "Post count",
    },
  } as const;

  const primary =
    data.status === "open" && can("stock.count") ? (
      <Button onClick={() => setConfirming("review")}>
        <Send aria-hidden />
        Send to review
      </Button>
    ) : data.status === "review" && can("stock.count.post") && !startedByMe ? (
      <Button onClick={() => setConfirming("post")}>
        <CheckCircle2 aria-hidden />
        Post count
      </Button>
    ) : undefined;

  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<CountStatusBadge status={data.status} />}
        facts={[
          { label: "Kind", value: data.type === "full" ? "Full count" : "Cycle count" },
          { label: "Location", value: `${data.location.code} · ${data.location.name}` },
          { label: "Expected as of", value: formatDateTime(data.snapshotAt) },
        ]}
        primaryAction={primary}
        actions={[
          ...(data.status === "open" && can("warehouse.view") && can("stock.count")
            ? [
                {
                  label: "Bin count sheet",
                  icon: Printer,
                  onSelect: () => router.push(`/warehouse/count-plans/sheets/${data.id}`),
                },
              ]
            : []),
          ...(data.status === "review" && can("stock.count")
            ? [{ label: "Count again", icon: RotateCcw, onSelect: () => setConfirming("reopen") }]
            : []),
          ...((data.status === "open" || data.status === "review") && can("stock.count")
            ? [
                {
                  label: "Cancel count",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setConfirming("cancel"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "sheet",
            label: "Count sheet",
            content: (
              <div className="flex flex-col gap-4">
                {editable ? <ScanBox countId={data.id} onCounted={() => undefined} /> : null}
                <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  {[
                    ["Lines", summary.lines],
                    ["Counted", summary.counted],
                    ["Not counted", summary.uncounted],
                    ["With a difference", summary.varianceLines],
                  ].map(([label, value]) => (
                    <div key={label} className="flex flex-col gap-1 rounded-lg border bg-card p-3">
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
                {summary.varianceValuePaisa !== undefined && summary.varianceLines > 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Net value of the differences:{" "}
                    <Money value={paisa(summary.varianceValuePaisa)} className="font-medium" />
                  </p>
                ) : null}
                {data.status === "cancelled" ? (
                  <Alert tone="info" title="Cancelled">
                    {data.cancelReason}
                  </Alert>
                ) : null}
                {data.status === "review" ? (
                  <Alert tone="warning" title="In review">
                    {own.self && own.allowed
                      ? "You started this count. As the owner you may post it yourself; it is recorded as a self-approval. "
                      : startedByMe
                        ? "You started this count, so another person with the “post stock counts” permission checks and posts it. "
                        : "Check the differences. Posting needs the “post stock counts” permission and must be done by someone other than the person who started the count. "}
                    Send it back to counting if something looks wrong.
                  </Alert>
                ) : null}
                <CountLines count={data} editable={editable} />
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "stock_count", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={confirming ? text[confirming].title : ""}
        description={confirming ? text[confirming].description : undefined}
        confirmLabel={confirming ? text[confirming].label : ""}
        destructive={confirming === "cancel"}
        requireReason={confirming === "cancel"}
        pending={mutation.isPending}
        onConfirm={(reason) => confirming && run(confirming, reason)}
      >
        {confirming === "post" && summary.uncounted > 0 ? (
          <Field
            id="count-policy"
            label={`${summary.uncounted} line${summary.uncounted === 1 ? " was" : "s were"} not counted`}
          >
            <SelectControl
              id="count-policy"
              value={policy}
              onChange={(next) => setPolicy(next as UncountedPolicy)}
              placeholder="Leave them as they are"
              options={[
                { value: "skip", label: "Leave them as they are" },
                { value: "zero", label: "Treat them as zero (not found)" },
              ]}
            />
          </Field>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
