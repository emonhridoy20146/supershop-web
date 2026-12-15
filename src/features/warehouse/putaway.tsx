"use client";

import {
  formatQty,
  milliQty,
  uuidv7,
  type BinDto,
  type BinRefDto,
  type MilliQty,
  type PutawayStatus,
  type PutawayTaskDto,
  type PutawayZoneRuleDto,
  type UnbinnedStockLineDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowDownToLine, Map as MapIcon, PackagePlus, Plus, Trash2, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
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
import { useAllCategories } from "@/features/catalog/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import {
  binPlace,
  putawaySource,
  stockLineText,
  SUGGESTION_LABELS,
  suggestionText,
  untaskedMilli,
  useWarehouseMutation,
  warehouseKeys,
  zoneRuleProblems,
  zoneRulesBody,
} from "./api";
import { LocationSelect } from "./bin-parts";
import { WarehouseNav } from "./nav";

const TASK_STATUS: Readonly<Record<PutawayStatus, { status: Status; label: string }>> = {
  open: { status: "pending", label: "To put away" },
  done: { status: "completed", label: "Put away" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";

/** A bin from the search carries its place; the suggested bin only its code and zone. */
const hasPlace = (bin: BinRefDto): bin is BinDto => "location" in bin;

/** WMS-03: puts the task's goods (all, or part — the rest stays open) into a bin. */
function CompleteForm({ task, onDone }: { task: PutawayTaskDto; onDone: () => void }) {
  const mutation = useWarehouseMutation<PutawayTaskDto>();
  const [bin, setBin] = useState<BinRefDto | null>(task.suggestedBin);
  const [qty, setQty] = useState<MilliQty | null>(milliQty(task.qtyMilli));
  const [tried, setTried] = useState(false);
  const problems: Record<string, string> = {};
  if (!bin) problems.bin = "Scan or choose the bin";
  if (qty === null || qty <= 0) problems.qty = "Enter how much";
  else if (qty > task.qtyMilli) problems.qty = `At most ${formatQty(milliQty(task.qtyMilli))}`;
  const rest = qty !== null && qty > 0 && qty < task.qtyMilli ? task.qtyMilli - qty : 0;
  const searchBins = async (q: string) =>
    (
      await api.list<BinDto>("/bins", {
        query: { locationId: task.location.id, q, status: "active", pageSize: 20, sort: "code" },
      })
    ).data;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0 || !bin) return;
        mutation.mutate(
          {
            method: "post",
            path: `/putaway-tasks/${task.id}/complete`,
            body: { binId: bin.id, ...(qty !== task.qtyMilli ? { qtyMilli: qty } : {}) },
          },
          {
            onSuccess: () => {
              toast.success(`Put away into ${bin.code}`);
              onDone();
            },
          },
        );
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="putaway-bin" className="text-sm font-medium">
          Bin
        </label>
        <EntityPicker<BinRefDto>
          id="putaway-bin"
          value={bin}
          onChange={setBin}
          search={searchBins}
          onScan={async (code) =>
            (await searchBins(code)).find((entry) => entry.code === code.trim().toUpperCase()) ??
            null
          }
          getKey={(entry) => entry.id}
          renderOption={(entry) => (
            <span className="flex flex-col">
              <span className="font-mono">{entry.code}</span>
              <span className="text-xs text-muted-foreground">
                {hasPlace(entry) ? binPlace(entry) : `Zone ${entry.zone}`}
              </span>
            </span>
          )}
          renderValue={(entry) => entry.code}
          placeholder="Scan or type the bin code"
          queryKey={[...warehouseKeys.all, "bin-search", task.location.id]}
          invalid={Boolean(tried && problems.bin)}
        />
        {task.suggestedBin ? (
          <p className="text-xs text-muted-foreground">Suggested: {suggestionText(task)}</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            No bin to suggest: every bin of {task.location.name} is full or out of use.
          </p>
        )}
        {tried && problems.bin ? (
          <p className="text-sm text-destructive-strong">{problems.bin}</p>
        ) : null}
      </div>
      <Field
        id="putaway-qty"
        label="How much"
        required
        error={tried ? problems.qty : undefined}
        hint={
          rest > 0
            ? `${formatQty(milliQty(rest))} ${task.variant.unitCode} stay at the dock as a new task.`
            : undefined
        }
      >
        <QtyInput
          id="putaway-qty"
          value={qty}
          onChange={setQty}
          unit={task.variant.unitCode}
          allowsFraction={isWeighed(task.variant.unitCode)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <Button
        type="submit"
        className="self-end"
        disabled={mutation.isPending}
        aria-busy={mutation.isPending}
      >
        <ArrowDownToLine aria-hidden />
        Put away
      </Button>
    </form>
  );
}

/** One task: what, how much, from where; put it away or cancel it while it is open. */
function TaskDialog({ task, onDone }: { task: PutawayTaskDto; onDone: () => void }) {
  const { can } = useSession();
  const cancel = useWarehouseMutation<PutawayTaskDto>();
  const [confirm, setConfirm] = useState(false);
  const perform = can("putaway.perform") && task.status === "open";
  const style = TASK_STATUS[task.status];
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{stockLineText(task)}</DialogTitle>
        <DialogDescription>
          {formatQty(milliQty(task.qtyMilli))} {task.variant.unitCode} at {task.location.name} ·{" "}
          {putawaySource(task)}
        </DialogDescription>
      </DialogHeader>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <StatusBadge status={style.status} label={style.label} />
        </dd>
        <dt className="text-muted-foreground">Waiting since</dt>
        <dd>{formatDateTime(task.createdAt)}</dd>
        {task.doneBin ? (
          <>
            <dt className="text-muted-foreground">Put into</dt>
            <dd>
              <Link
                href={`/warehouse/bins/${task.doneBin.id}`}
                className="font-mono hover:underline"
              >
                {task.doneBin.code}
              </Link>
              {task.doneBy ? ` by ${task.doneBy.name}` : ""}
              {task.doneAt ? `, ${formatDateTime(task.doneAt)}` : ""}
            </dd>
          </>
        ) : null}
      </dl>
      {perform ? <CompleteForm task={task} onDone={onDone} /> : null}
      <DialogFooter>
        {perform ? (
          <Button type="button" variant="ghost" onClick={() => setConfirm(true)}>
            <XCircle aria-hidden />
            Cancel task
          </Button>
        ) : null}
        <Button type="button" variant="outline" onClick={onDone}>
          Close
        </Button>
      </DialogFooter>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Cancel this put-away?"
        description="The goods stay at the dock, outside any bin. Say why — the reason goes to the audit log."
        confirmLabel="Cancel task"
        destructive
        requireReason
        pending={cancel.isPending}
        onConfirm={(reason) =>
          cancel.mutate(
            { method: "post", path: `/putaway-tasks/${task.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Put-away cancelled");
                setConfirm(false);
                onDone();
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </div>
  );
}

/** WMS-03: a task for goods at the dock that no receipt brought (found stock, a return). */
function ManualTaskForm({ onDone }: { onDone: () => void }) {
  const mutation = useWarehouseMutation<PutawayTaskDto>();
  const [id] = useState(() => uuidv7());
  const [locationId, setLocationId] = useState("");
  const [lineKey, setLineKey] = useState("");
  const [qty, setQty] = useState<MilliQty | null>(null);
  const [tried, setTried] = useState(false);
  const dock = useQuery({
    queryKey: warehouseKeys.unbinned(locationId),
    queryFn: () =>
      api.list<UnbinnedStockLineDto>("/bins/unbinned", { query: { locationId, pageSize: 100 } }),
    enabled: Boolean(locationId),
  });
  const keyOf = (line: UnbinnedStockLineDto) => `${line.variant.id}:${line.batch?.id ?? ""}`;
  const lines = (dock.data?.data ?? []).filter((line) => untaskedMilli(line) > 0);
  const line = lines.find((entry) => keyOf(entry) === lineKey) ?? null;
  const problems: Record<string, string> = {};
  if (!locationId) problems.location = "Choose the location";
  if (!line) problems.line = "Choose what to put away";
  if (qty === null || qty <= 0) problems.qty = "Enter how much";
  else if (line && qty > untaskedMilli(line))
    problems.qty = `At most ${formatQty(milliQty(untaskedMilli(line)))}`;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0 || !line) return;
        mutation.mutate(
          {
            method: "post",
            path: "/putaway-tasks",
            body: {
              id,
              locationId,
              variantId: line.variant.id,
              batchId: line.batch?.id ?? null,
              qtyMilli: qty,
            },
          },
          {
            onSuccess: (task) => {
              const suggestion = suggestionText(task);
              toast.success(
                suggestion ? `Task added. Suggested bin: ${suggestion}` : "Put-away task added",
              );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Put away stock from the dock</DialogTitle>
        <DialogDescription>
          For goods in a location that are in no bin and came without a receipt — found stock, a
          customer return. Receipts make their own tasks.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="manual-location"
        label="Location"
        required
        error={tried ? problems.location : undefined}
      >
        <LocationSelect
          id="manual-location"
          value={locationId}
          onChange={(value) => {
            setLocationId(value);
            setLineKey("");
            setQty(null);
          }}
          invalid={Boolean(tried && problems.location)}
        />
      </Field>
      {locationId ? (
        dock.isPending ? (
          <Skeleton className="h-9 w-full" />
        ) : dock.isError ? (
          <ErrorState error={dock.error} onRetry={() => void dock.refetch()} />
        ) : lines.length === 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            Nothing to add: every unit at this location&apos;s dock is in a bin or already on a
            task.
          </p>
        ) : (
          <Field id="manual-line" label="What" required error={tried ? problems.line : undefined}>
            <SelectControl
              id="manual-line"
              value={lineKey}
              onChange={(value) => {
                setLineKey(value);
                const chosen = lines.find((entry) => keyOf(entry) === value);
                setQty(chosen ? milliQty(untaskedMilli(chosen)) : null);
              }}
              invalid={Boolean(tried && problems.line)}
              placeholder="Choose the product"
              options={lines.map((entry) => ({
                value: keyOf(entry),
                label: `${stockLineText(entry)} — ${formatQty(milliQty(untaskedMilli(entry)))} ${entry.variant.unitCode} at the dock, on no task`,
              }))}
            />
          </Field>
        )
      ) : null}
      {line ? (
        <Field id="manual-qty" label="How much" required error={tried ? problems.qty : undefined}>
          <QtyInput
            id="manual-qty"
            value={qty}
            onChange={setQty}
            unit={line.variant.unitCode}
            allowsFraction={isWeighed(line.variant.unitCode)}
          />
        </Field>
      ) : null}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <PackagePlus aria-hidden />
          Add task
        </Button>
      </DialogFooter>
    </form>
  );
}

type ZoneRow = { key: string; categoryId: string; zone: string };

/** WMS-03: which zone each category's goods go to; put-away suggests bins there. */
function ZoneRulesForm({
  rules,
  onDone,
}: {
  rules: readonly PutawayZoneRuleDto[];
  onDone: () => void;
}) {
  const { can, activeBranch } = useSession();
  const manage = can("bin.manage");
  const categories = useAllCategories();
  const mutation = useWarehouseMutation<PutawayZoneRuleDto[]>();
  const [rows, setRows] = useState<ZoneRow[]>(() =>
    rules.map((rule) => ({ key: rule.categoryId, categoryId: rule.categoryId, zone: rule.zone })),
  );
  const [tried, setTried] = useState(false);
  const problems = zoneRuleProblems(rows);
  const change = (key: string, patch: Partial<ZoneRow>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const options = (categories.data ?? []).map((category) => ({
    value: category.id,
    label: category.name,
  }));
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        mutation.mutate(
          {
            method: "put",
            path: `/putaway-tasks/zones${activeBranch ? `?branchId=${activeBranch.id}` : ""}`,
            body: zoneRulesBody(rows),
          },
          {
            onSuccess: () => {
              toast.success("Category zones saved");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Category zones</DialogTitle>
        <DialogDescription>
          Put-away first suggests a bin that already holds the product, then an empty bin in its
          category&apos;s zone, then any empty bin. Only for {activeBranch?.name ?? "this branch"}.
        </DialogDescription>
      </DialogHeader>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No category has a zone yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((row, index) => (
            <li key={row.key} className="flex flex-col gap-1">
              <div className="flex items-end gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <label htmlFor={`zone-cat-${row.key}`} className="text-sm font-medium">
                    Category
                  </label>
                  {manage ? (
                    <SelectControl
                      id={`zone-cat-${row.key}`}
                      value={row.categoryId}
                      onChange={(categoryId) => change(row.key, { categoryId })}
                      placeholder={categories.isPending ? "Loading…" : "Choose the category"}
                      options={options}
                      invalid={Boolean(tried && problems[index])}
                    />
                  ) : (
                    <span id={`zone-cat-${row.key}`}>
                      {rules.find((rule) => rule.categoryId === row.categoryId)?.categoryName}
                    </span>
                  )}
                </div>
                <div className="flex w-24 flex-col gap-1.5">
                  <label htmlFor={`zone-code-${row.key}`} className="text-sm font-medium">
                    Zone
                  </label>
                  <Input
                    id={`zone-code-${row.key}`}
                    value={row.zone}
                    readOnly={!manage}
                    maxLength={6}
                    className="font-mono uppercase"
                    aria-invalid={Boolean(tried && problems[index]) || undefined}
                    onChange={(event) => change(row.key, { zone: event.target.value })}
                  />
                </div>
                {manage ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove zone row ${index + 1}`}
                    onClick={() =>
                      setRows((current) => current.filter((entry) => entry.key !== row.key))
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </div>
              {tried && problems[index] ? (
                <p className="text-sm text-destructive-strong">{problems[index]}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {manage ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() =>
            setRows((current) => [...current, { key: uuidv7(), categoryId: "", zone: "" }])
          }
        >
          <Plus aria-hidden />
          Add a category
        </Button>
      ) : null}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {manage ? "Cancel" : "Close"}
        </Button>
        {manage ? (
          <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
            Save zones
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}

function ZoneRulesDialog({ onDone }: { onDone: () => void }) {
  const { activeBranch } = useSession();
  const branchId = activeBranch?.id ?? "";
  const rules = useQuery({
    queryKey: warehouseKeys.zones(branchId),
    queryFn: () =>
      api.get<PutawayZoneRuleDto[]>("/putaway-tasks/zones", {
        query: branchId ? { branchId } : {},
      }),
  });
  if (rules.isPending)
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <DialogTitle>Category zones</DialogTitle>
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </div>
    );
  if (rules.isError)
    return (
      <div className="flex flex-col gap-3">
        <DialogTitle>Category zones</DialogTitle>
        <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />
      </div>
    );
  return <ZoneRulesForm rules={rules.data} onDone={onDone} />;
}

/** WMS-03: goods waiting at the dock to be put into bins, and those already put away. */
export function PutawayScreen() {
  const { can, activeBranch } = useSession();
  const [dialog, setDialog] = useState<
    { kind: "task"; task: PutawayTaskDto } | { kind: "manual" } | { kind: "zones" } | null
  >(null);
  const screen = useListScreen<PutawayTaskDto>({
    screen: "warehouse.putaway",
    path: "/putaway-tasks",
    queryKey: (query) => warehouseKeys.putaway({ ...query, branch: activeBranch?.id ?? null }),
    sort: "createdAt",
    filters: { status: "open" },
  });
  const { state, update } = screen;
  const perform = can("putaway.perform");
  const columns: ColumnDef<PutawayTaskDto>[] = [
    {
      id: "item",
      header: "Product",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span className="font-medium">{stockLineText(row.original)}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.variant.sku}
          </span>
        </span>
      ),
      meta: { label: "Product", csv: (task) => stockLineText(task) },
    },
    {
      id: "qty",
      header: "Qty",
      cell: ({ row }) => (
        <span className="tabular-nums">
          {formatQty(milliQty(row.original.qtyMilli))} {row.original.variant.unitCode}
        </span>
      ),
      meta: { label: "Qty", align: "right", csv: (task) => task.qtyMilli / 1000 },
    },
    {
      id: "source",
      header: "From",
      cell: ({ row }) => {
        const task = row.original;
        return (
          <span className="flex flex-col">
            {task.goodsReceipt ? (
              <Link
                href={`/purchasing/receipts/${task.goodsReceipt.id}`}
                className="hover:underline"
              >
                {putawaySource(task)}
              </Link>
            ) : (
              <span>{putawaySource(task)}</span>
            )}
            <span className="text-xs text-muted-foreground">{task.location.name}</span>
          </span>
        );
      },
      meta: { label: "From", lowPriority: true, csv: (task) => putawaySource(task) },
    },
    {
      id: "bin",
      header: "Bin",
      cell: ({ row }) => {
        const task = row.original;
        if (task.doneBin) return <span className="font-mono">{task.doneBin.code}</span>;
        if (task.status !== "open") return <span className="text-muted-foreground">—</span>;
        return task.suggestedBin ? (
          <span className="flex flex-col">
            <span className="font-mono">{task.suggestedBin.code}</span>
            <span className="text-xs text-muted-foreground">
              {task.suggestionReason ? SUGGESTION_LABELS[task.suggestionReason] : "suggested"}
            </span>
          </span>
        ) : (
          <span className="text-muted-foreground">No free bin</span>
        );
      },
      meta: {
        label: "Bin",
        csv: (task) => task.doneBin?.code ?? task.suggestedBin?.code ?? "",
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = TASK_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (task) => TASK_STATUS[task.status].label },
    },
    {
      id: "createdAt",
      header: "Waiting since",
      cell: ({ row }) => formatRelative(row.original.createdAt),
      meta: {
        label: "Waiting since",
        sortField: "createdAt",
        lowPriority: true,
        csv: (task) => task.createdAt,
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Warehouse"
        description="Goods received into a location with bins wait at the dock until someone puts them away; each task suggests a bin."
        primaryAction={
          perform ? (
            <Button onClick={() => setDialog({ kind: "manual" })}>
              <PackagePlus aria-hidden />
              Put away from the dock
            </Button>
          ) : undefined
        }
        actions={[
          { label: "Category zones", icon: MapIcon, onSelect: () => setDialog({ kind: "zones" }) },
        ]}
      />
      <WarehouseNav />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(task) => task.id}
        onOpen={(task) => setDialog({ kind: "task", task })}
        caption="Put-away tasks"
        exportName="putaway-tasks"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Product or SKU",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "open", label: "To put away" },
                  { value: "done", label: "Put away" },
                  { value: "cancelled", label: "Cancelled" },
                  { value: "any", label: "Any status" },
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(task) => {
          const style = TASK_STATUS[task.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{stockLineText(task)}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm tabular-nums">
                {formatQty(milliQty(task.qtyMilli))} {task.variant.unitCode} · {putawaySource(task)}
              </span>
              <span className="text-sm text-muted-foreground">
                {task.doneBin
                  ? `In ${task.doneBin.code}`
                  : task.status === "open"
                    ? task.suggestedBin
                      ? `Suggested ${suggestionText(task)}`
                      : "No free bin to suggest"
                    : "Not put away"}
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={ArrowDownToLine}
            title={state.filters.status === "open" ? "Nothing to put away" : "No put-away tasks"}
            description="Receipts into a location laid out in bins make put-away tasks here."
          />
        }
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog?.kind === "task" ? (
            <TaskDialog task={dialog.task} onDone={() => setDialog(null)} />
          ) : null}
          {dialog?.kind === "manual" ? <ManualTaskForm onDone={() => setDialog(null)} /> : null}
          {dialog?.kind === "zones" ? <ZoneRulesDialog onDone={() => setDialog(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
