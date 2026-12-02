"use client";

import {
  formatQty,
  milliQty,
  uuidv7,
  type MilliQty,
  type ReplenishmentDto,
  type ReplenishmentLineDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Check, PackagePlus, Pencil, Send, Sparkles, Truck, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { LineItemsEditor, lineErrors, type ItemLine } from "@/features/inventory/line-items";
import { itemName } from "@/features/inventory/stock-list";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { useWarehouseMutation, warehouseKeys } from "./api";
import { approveDefaults, approveProblems, REPLENISHMENT_STATUS } from "./distribution";
import { WarehouseNav } from "./nav";

const qty = (value: number, unit: string) => `${formatQty(milliQty(value))} ${unit}`;
const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";
const route = (id: string) => `/warehouse/replenishment/${id}`;

/** A draft's lines as the line editor holds them. */
function editorLines(lines: readonly ReplenishmentLineDto[]): ItemLine[] {
  return lines.map((line) => ({
    key: line.variant.id,
    item: {
      variantId: line.variant.id,
      sku: line.variant.sku,
      name: itemName(line.variant),
      unitCode: line.variant.unitCode,
      allowsFraction: isWeighed(line.variant.unitCode),
    },
    qty: milliQty(line.requestedMilli),
  }));
}

function useWarehouseBranches() {
  const branches = useAllBranches("active");
  return {
    ...branches,
    warehouses: (branches.data ?? []).filter((branch) => branch.type === "warehouse"),
  };
}

/** WMS-04: builds a draft from min/max and sales velocity, then opens it. */
function useGenerate() {
  const router = useRouter();
  const mutation = useWarehouseMutation<ReplenishmentDto>();
  return {
    pending: mutation.isPending,
    run: () =>
      mutation.mutate(
        { method: "post", path: "/replenishments/generate", body: { id: uuidv7() } },
        {
          onSuccess: (draft) => {
            toast.success(
              `Draft with ${draft.lines.length} product${draft.lines.length === 1 ? "" : "s"} — check it, then send it`,
            );
            router.push(route(draft.id));
          },
          onError: (failure) =>
            failure instanceof ApiError && failure.rule === "NOTHING_TO_REPLENISH"
              ? toast.info("Nothing needs topping up: every product is above its reorder point.")
              : toast.error(errorMessage(failure)),
        },
      ),
  };
}

/** WMS-04: requests between stores and their warehouse — to fill and to receive. */
export function ReplenishmentList() {
  const { can, activeBranch } = useSession();
  const router = useRouter();
  const generate = useGenerate();
  const screen = useListScreen<ReplenishmentDto>({
    screen: "warehouse.replenishment",
    path: "/replenishments",
    queryKey: (query) =>
      warehouseKeys.replenishments({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { direction: "all", status: "", source: "" },
  });
  const { state, update } = screen;
  const request = can("replenishment.request");
  const columns: ColumnDef<ReplenishmentDto>[] = [
    {
      id: "number",
      header: "Request",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
          {row.original.number ?? "Draft"}
        </Link>
      ),
      meta: { label: "Request", sortField: "number", csv: (entry) => entry.number ?? "" },
    },
    {
      id: "route",
      header: "From → to",
      cell: ({ row }) => (
        <span>
          {row.original.fromBranch.name} → {row.original.toBranch.name}
        </span>
      ),
      meta: {
        label: "From → to",
        csv: (entry) => `${entry.fromBranch.name} → ${entry.toBranch.name}`,
      },
    },
    {
      id: "lines",
      header: "Products",
      cell: ({ row }) => row.original.lines.length,
      meta: { label: "Products", align: "right", csv: (entry) => entry.lines.length },
    },
    {
      id: "source",
      header: "Made",
      cell: ({ row }) => (
        <Badge tone={row.original.source === "auto" ? "info" : "neutral"}>
          {row.original.source === "auto" ? "Suggested" : "By hand"}
        </Badge>
      ),
      meta: { label: "Made", lowPriority: true, csv: (entry) => entry.source },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = REPLENISHMENT_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (entry) => REPLENISHMENT_STATUS[entry.status].label },
    },
    {
      id: "createdAt",
      header: "Created",
      cell: ({ row }) => formatRelative(row.original.createdAt),
      meta: {
        label: "Created",
        sortField: "createdAt",
        lowPriority: true,
        csv: (entry) => entry.createdAt,
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Warehouse"
        description="Stores ask their warehouse for stock; the warehouse approves what it can send, and the approved lines become a transfer."
        primaryAction={
          request ? (
            <Button onClick={generate.run} disabled={generate.pending} aria-busy={generate.pending}>
              <Sparkles aria-hidden />
              Suggest a request
            </Button>
          ) : undefined
        }
        actions={
          request
            ? [
                {
                  label: "New request",
                  icon: PackagePlus,
                  onSelect: () => router.push("/warehouse/replenishment/new"),
                },
              ]
            : []
        }
      />
      <WarehouseNav />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Replenishment requests"
        exportName="replenishments"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "direction",
                label: "Direction",
                value: state.filters.direction || "all",
                options: [
                  { value: "all", label: "In and out" },
                  { value: "in", label: "Coming to this branch" },
                  { value: "out", label: "This warehouse sends" },
                ],
                onChange: (value) => update({ direction: value }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...Object.entries(REPLENISHMENT_STATUS).map(([value, style]) => ({
                    value,
                    label: style.label,
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "source",
                label: "Made",
                value: state.filters.source || "any",
                options: [
                  { value: "any", label: "Suggested or by hand" },
                  { value: "auto", label: "Suggested" },
                  { value: "manual", label: "By hand" },
                ],
                onChange: (value) => update({ source: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => {
          const style = REPLENISHMENT_STATUS[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{entry.number ?? "Draft"}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">
                {entry.fromBranch.name} → {entry.toBranch.name}
              </span>
              <span className="text-sm text-muted-foreground">
                {entry.lines.length} product{entry.lines.length === 1 ? "" : "s"} ·{" "}
                {formatRelative(entry.createdAt)}
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={Truck}
            title="No replenishment requests"
            description={
              request
                ? "Let the system suggest one from each product's minimum, maximum and sales, or make one by hand."
                : "Requests from stores to their warehouse appear here."
            }
            action={
              request ? (
                <Button onClick={generate.run} disabled={generate.pending}>
                  <Sparkles aria-hidden />
                  Suggest a request
                </Button>
              ) : undefined
            }
          />
        }
      />
    </>
  );
}

/** WMS-04: a request made by hand, saved as a draft to check before sending. */
export function ReplenishmentNew() {
  const router = useRouter();
  const branches = useWarehouseBranches();
  const mutation = useWarehouseMutation<ReplenishmentDto>();
  const [id] = useState(() => uuidv7());
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<ItemLine[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  return (
    <>
      <PageHeader
        title="New replenishment request"
        breadcrumbs={[
          { label: "Replenishment", href: "/warehouse/replenishment" },
          { label: "New" },
        ]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = { ...lineErrors(lines) };
          if (!from) problems.from = "Choose the warehouse";
          if (lines.length === 0) problems.lines = "Add at least one product";
          setErrors(problems);
          if (Object.keys(problems).length > 0) return;
          mutation.mutate(
            {
              method: "post",
              path: "/replenishments",
              body: {
                id,
                fromBranchId: from,
                note: note.trim() || null,
                lines: lines.map((line) => ({
                  variantId: line.item.variantId,
                  requestedMilli: line.qty,
                })),
              },
            },
            {
              onSuccess: () => {
                setSaved(true);
                toast.success("Draft saved — send it when it is right");
                router.push(route(id));
              },
            },
          );
        }}
        dirty={(lines.length > 0 || note !== "" || from !== "") && !saved}
        pending={mutation.isPending}
        submitLabel="Save draft"
        onCancel={() => router.push("/warehouse/replenishment")}
        error={<FormError message={mutation.error ? errorMessage(mutation.error) : null} />}
      >
        <FormSection
          title="Warehouse"
          description="The warehouse that sends the stock. This branch receives it."
        >
          <Field id="replenish-from" label="From warehouse" required error={errors.from}>
            <SelectControl
              id="replenish-from"
              value={from}
              onChange={setFrom}
              placeholder={branches.isPending ? "Loading…" : "Choose"}
              invalid={Boolean(errors.from)}
              options={branches.warehouses.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </Field>
          {!branches.isPending && branches.warehouses.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No branch is a warehouse yet. Set &quot;Kind of branch&quot; on the warehouse&apos;s
              branch settings first.
            </p>
          ) : null}
          <Field id="replenish-note" label="Note" className="md:col-span-2">
            <Textarea
              id="replenish-note"
              value={note}
              maxLength={500}
              rows={2}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </FormSection>
        <section className="flex flex-col gap-3">
          <LineItemsEditor
            id="replenish-add"
            label="Products needed"
            lines={lines}
            onChange={setLines}
            errors={errors}
            onError={(key, message) => setErrors((all) => ({ ...all, [key]: message }))}
          />
        </section>
      </FormLayout>
    </>
  );
}

/** Changes a draft's lines and note. */
function EditDraftForm({ draft, onDone }: { draft: ReplenishmentDto; onDone: () => void }) {
  const mutation = useWarehouseMutation<ReplenishmentDto>();
  const [lines, setLines] = useState<ItemLine[]>(() => editorLines(draft.lines));
  const [note, setNote] = useState(draft.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = { ...lineErrors(lines) };
        if (lines.length === 0) problems.lines = "Keep at least one product";
        setErrors(problems);
        if (Object.keys(problems).length > 0) return;
        mutation.mutate(
          {
            method: "patch",
            path: `/replenishments/${draft.id}`,
            body: {
              note: note.trim() || null,
              lines: lines.map((line) => ({
                variantId: line.item.variantId,
                requestedMilli: line.qty,
              })),
              ifUnmodifiedSince: draft.updatedAt,
            },
          },
          {
            onSuccess: () => {
              toast.success("Draft changed");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Change the draft</DialogTitle>
        <DialogDescription>Add, remove or change products before sending it.</DialogDescription>
      </DialogHeader>
      <LineItemsEditor
        id="draft-add"
        label="Products needed"
        lines={lines}
        onChange={setLines}
        errors={errors}
        onError={(key, message) => setErrors((all) => ({ ...all, [key]: message }))}
      />
      <Field id="draft-note" label="Note">
        <Textarea
          id="draft-note"
          value={note}
          maxLength={500}
          rows={2}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-04: the warehouse decides per line what it sends; the approved lines become a transfer. */
function ApproveForm({ request, onDone }: { request: ReplenishmentDto; onDone: () => void }) {
  const mutation = useWarehouseMutation<ReplenishmentDto>();
  const [amounts, setAmounts] = useState<Record<string, MilliQty | null>>(() =>
    Object.fromEntries(
      Object.entries(approveDefaults(request.lines)).map(([key, value]) => [key, milliQty(value)]),
    ),
  );
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const problems = approveProblems(request.lines, amounts);
  const sending = request.lines.filter((line) => (amounts[line.id] ?? 0) > 0).length;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        if (sending === 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/replenishments/${request.id}/approve`,
            body: {
              lines: request.lines.map((line) => ({
                itemId: line.id,
                approvedMilli: amounts[line.id] ?? 0,
              })),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: (approved) => {
              toast.success(
                approved.transfer
                  ? `Approved — transfer ${approved.transfer.number} made`
                  : "Approved",
              );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Approve {request.number}</DialogTitle>
        <DialogDescription>
          Each line starts at what was asked, capped at what {request.fromBranch.name} has free. 0
          declines a line.
        </DialogDescription>
      </DialogHeader>
      <ul className="flex flex-col divide-y rounded-md border">
        {request.lines.map((line) => {
          const unit = line.variant.unitCode;
          const problem = tried ? problems[line.id] : undefined;
          return (
            <li key={line.id} className="flex flex-wrap items-start gap-3 p-3">
              <span className="flex min-w-0 flex-1 basis-48 flex-col">
                <span className="text-sm font-medium">{itemName(line.variant)}</span>
                <span className="text-xs text-muted-foreground">
                  Asked {qty(line.requestedMilli, unit)} · free here{" "}
                  {qty(line.warehouseAvailableMilli, unit)}
                </span>
              </span>
              <div className="flex w-36 flex-col gap-0.5">
                <QtyInput
                  aria-label={`Approve ${line.variant.sku}`}
                  aria-invalid={problem ? true : undefined}
                  value={amounts[line.id] ?? null}
                  onChange={(value) => setAmounts((all) => ({ ...all, [line.id]: value }))}
                  unit={unit}
                  allowsFraction={isWeighed(unit)}
                />
                {problem ? <p className="text-xs text-destructive-strong">{problem}</p> : null}
              </div>
            </li>
          );
        })}
      </ul>
      {tried && sending === 0 ? (
        <p className="text-sm text-destructive-strong">
          Every line is 0. Reject the request instead.
        </p>
      ) : null}
      <Field id="approve-note" label="Note">
        <Textarea
          id="approve-note"
          value={note}
          maxLength={500}
          rows={2}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <Check aria-hidden />
          Approve {sending} line{sending === 1 ? "" : "s"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-04: one request — its lines with stock on both sides, and what can be done with it now. */
export function ReplenishmentPage({ id }: { id: string }) {
  const { can, activeBranch } = useSession();
  const mutation = useWarehouseMutation<ReplenishmentDto>();
  const request = useQuery({
    queryKey: warehouseKeys.replenishment(id),
    queryFn: () => api.get<ReplenishmentDto>(`/replenishments/${encodeURIComponent(id)}`),
  });
  const [dialog, setDialog] = useState<"edit" | "approve" | null>(null);
  const [confirm, setConfirm] = useState<"reject" | "cancel" | null>(null);
  const crumbs = [{ label: "Replenishment", href: "/warehouse/replenishment" }];
  if (request.isPending || request.isError)
    return (
      <>
        <PageHeader title="Replenishment request" breadcrumbs={crumbs} />
        {request.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={request.error} onRetry={() => void request.refetch()} />
        )}
      </>
    );
  const data = request.data;
  const style = REPLENISHMENT_STATUS[data.status];
  const requester = can("replenishment.request");
  const atWarehouse = activeBranch?.id === data.fromBranch.id;
  const approver = can("replenishment.approve") && atWarehouse;
  const showApproved = data.lines.some((line) => line.approvedMilli !== null);
  const send = () =>
    mutation.mutate(
      { method: "post", path: `/replenishments/${data.id}/submit` },
      {
        onSuccess: (sent) => toast.success(`${sent.number ?? "Request"} sent to the warehouse`),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const primary =
    data.status === "draft" && requester ? (
      <Button onClick={send} disabled={mutation.isPending} aria-busy={mutation.isPending}>
        <Send aria-hidden />
        Send to the warehouse
      </Button>
    ) : data.status === "requested" && approver ? (
      <Button onClick={() => setDialog("approve")}>
        <Check aria-hidden />
        Approve
      </Button>
    ) : undefined;
  const actions = [
    ...(data.status === "draft" && requester
      ? [{ label: "Change the draft", icon: Pencil, onSelect: () => setDialog("edit") }]
      : []),
    ...(data.status === "requested" && approver
      ? [{ label: "Reject", icon: X, destructive: true, onSelect: () => setConfirm("reject") }]
      : []),
    ...((data.status === "draft" || data.status === "requested") && requester
      ? [
          {
            label: "Cancel request",
            icon: Ban,
            destructive: true,
            onSelect: () => setConfirm("cancel"),
          },
        ]
      : []),
  ];
  const columns = [
    "Product",
    "Asked",
    ...(showApproved ? ["Approved"] : []),
    "Free at the warehouse",
    "On hand at the branch",
    "Why",
  ];
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number ?? "Draft request"}</span>}
        breadcrumbs={[...crumbs, { label: data.number ?? "Draft" }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={[
          { label: "From", value: data.fromBranch.name },
          { label: "To", value: data.toBranch.name },
          { label: "Made", value: data.source === "auto" ? "Suggested by the system" : "By hand" },
          ...(data.requestedAt
            ? [
                {
                  label: "Sent",
                  value: `${formatDateTime(data.requestedAt)}${data.requestedBy ? ` by ${data.requestedBy.name}` : ""}`,
                },
              ]
            : []),
          ...(data.approvedAt
            ? [
                {
                  label: "Approved",
                  value: `${formatDateTime(data.approvedAt)}${data.approvedBy ? ` by ${data.approvedBy.name}` : ""}`,
                },
              ]
            : []),
          ...(data.transfer
            ? [
                {
                  label: "Transfer",
                  value: (
                    <Link
                      href={`/inventory/transfers/${data.transfer.id}`}
                      className="font-mono hover:underline"
                    >
                      {data.transfer.number}
                    </Link>
                  ),
                },
              ]
            : []),
        ]}
        primaryAction={primary}
        actions={actions}
        tabs={[
          {
            value: "lines",
            label: `Products (${data.lines.length})`,
            content: (
              <div className="flex flex-col gap-3">
                {data.note ? <p className="text-sm">Note: {data.note}</p> : null}
                <div
                  role="region"
                  aria-label="Products, scrolls sideways"
                  tabIndex={0}
                  className="overflow-x-auto rounded-md border focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <table className="w-full min-w-160 text-sm">
                    <caption className="sr-only">Products on the request</caption>
                    <thead className="bg-muted/50 text-left">
                      <tr>
                        {columns.map((column, index) => (
                          <th
                            key={column}
                            scope="col"
                            className={`px-3 py-2 font-medium ${index > 0 && index < columns.length - 1 ? "text-right" : ""}`}
                          >
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.lines.map((line) => {
                        const unit = line.variant.unitCode;
                        const short = line.warehouseAvailableMilli < line.requestedMilli;
                        return (
                          <tr key={line.id}>
                            <td className="px-3 py-2">
                              <span className="flex flex-col">
                                <span className="font-medium">{itemName(line.variant)}</span>
                                <span className="font-mono text-xs text-muted-foreground">
                                  {line.variant.sku}
                                </span>
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {qty(line.requestedMilli, unit)}
                            </td>
                            {showApproved ? (
                              <td className="px-3 py-2 text-right tabular-nums">
                                {line.approvedMilli === null ? "—" : qty(line.approvedMilli, unit)}
                              </td>
                            ) : null}
                            <td className="px-3 py-2 text-right tabular-nums">
                              <span className={short ? "text-warning-strong" : undefined}>
                                {qty(line.warehouseAvailableMilli, unit)}
                              </span>
                              {short ? <span className="sr-only"> (less than asked)</span> : null}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {qty(line.branchOnHandMilli, unit)}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {line.reason ?? "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "replenishment", entityId: data.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent className="sm:max-w-2xl">
          {dialog === "edit" ? <EditDraftForm draft={data} onDone={() => setDialog(null)} /> : null}
          {dialog === "approve" ? (
            <ApproveForm request={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => (open ? null : setConfirm(null))}
        title={confirm === "reject" ? "Reject this request?" : "Cancel this request?"}
        description={
          confirm === "reject"
            ? `${data.toBranch.name} is told the warehouse will not send it. Say why.`
            : "Nothing is sent. Say why — the reason goes to the audit log."
        }
        confirmLabel={confirm === "reject" ? "Reject" : "Cancel request"}
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            {
              method: "post",
              path: `/replenishments/${data.id}/${confirm === "reject" ? "reject" : "cancel"}`,
              body: { reason },
            },
            {
              onSuccess: () => {
                toast.success(confirm === "reject" ? "Request rejected" : "Request cancelled");
                setConfirm(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}
