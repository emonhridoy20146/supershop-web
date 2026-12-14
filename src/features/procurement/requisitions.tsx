"use client";

import {
  formatQty,
  milliQty,
  paisa,
  uuidv7,
  type ConsolidationResultDto,
  type MilliQty,
  type Paisa,
  type RequisitionDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Check, ClipboardList, Pencil, Plus, Send, ShoppingCart, X } from "lucide-react";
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
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { approvedText, DocumentApprovalPanel } from "@/features/workflow/approvals";
import { stillAwaiting } from "@/features/workflow/model";
import { useSession } from "@/features/auth/session";
import { LineItemsEditor, lineErrors, type ItemLine } from "@/features/inventory/line-items";
import { itemName } from "@/features/inventory/item-name";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatRelative } from "@/lib/format";
import { procurementKeys, useActiveSuppliers, useProcurementMutation } from "./api";
import {
  consolidateBody,
  consolidationRows,
  REQUISITION_STATUS,
  type ConsolidationChoice,
} from "./model";
import { approvalByMaker, SelfApprovalNote } from "@/features/workflow/self-approval";

const qty = (value: number, unit: string) => `${formatQty(milliQty(value))} ${unit}`;
const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";
const route = (id: string) => `/purchasing/requisitions/${id}`;

/** SRM-01: puts the approved lines of requisitions on draft purchase orders. */
function ConsolidateForm({
  preselected,
  onDone,
}: {
  preselected: readonly string[];
  onDone: () => void;
}) {
  const router = useRouter();
  const mutation = useProcurementMutation<ConsolidationResultDto>();
  const suppliers = useActiveSuppliers();
  const waiting = useQuery({
    queryKey: procurementKeys.toOrder,
    queryFn: () =>
      api.list<RequisitionDto>("/requisitions", {
        query: { toOrder: true, pageSize: 100, sort: "neededBy" },
      }),
  });
  const [chosen, setChosen] = useState<readonly string[]>(preselected);
  const [choices, setChoices] = useState<Record<string, ConsolidationChoice>>({});
  const [expectedDate, setExpectedDate] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const requisitions = (waiting.data?.data ?? []).filter((entry) => chosen.includes(entry.id));
  const rows = consolidationRows(requisitions);
  const choose = (variantId: string, patch: Partial<ConsolidationChoice>) =>
    setChoices((all) => ({
      ...all,
      [variantId]: { ...(all[variantId] ?? { supplierId: "", costPaisa: null }), ...patch },
    }));
  const supplierOptions = (suppliers.data ?? []).map((supplier) => ({
    value: supplier.id,
    label: `${supplier.code} · ${supplier.name}`,
  }));
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen.length === 0) return setProblem("Choose at least one requisition");
        const body = consolidateBody(chosen, rows, choices, expectedDate);
        if ("missing" in body)
          return setProblem("Choose a supplier for every product without a preferred one");
        setProblem(null);
        mutation.mutate(
          { method: "post", path: "/requisitions/consolidate", body },
          {
            onSuccess: (result) => {
              toast.success(
                `${result.purchaseOrders.length} draft purchase order${result.purchaseOrders.length === 1 ? "" : "s"} made`,
              );
              onDone();
              const [first] = result.purchaseOrders;
              if (result.purchaseOrders.length === 1 && first)
                router.push(`/purchasing/orders/${first.id}`);
              else router.push("/purchasing/orders?status=draft");
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Make purchase orders</DialogTitle>
        <DialogDescription>
          Approved lines not yet ordered go on draft purchase orders, one per branch and supplier,
          quantities added up. A cost left empty comes from the supplier&apos;s approved price list,
          else what was paid last.
        </DialogDescription>
      </DialogHeader>
      {waiting.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : waiting.isError ? (
        <ErrorState error={waiting.error} onRetry={() => void waiting.refetch()} />
      ) : waiting.data.data.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          No approved requisition is waiting to be ordered.
        </p>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Requisitions</legend>
          <ul className="flex max-h-48 flex-col divide-y overflow-y-auto rounded-md border">
            {waiting.data.data.map((entry) => (
              <li key={entry.id}>
                <label className="flex cursor-pointer items-start gap-3 p-3 hover:bg-accent">
                  <Checkbox
                    checked={chosen.includes(entry.id)}
                    onCheckedChange={(value) =>
                      setChosen((current) =>
                        value === true
                          ? [...current, entry.id]
                          : current.filter((id) => id !== entry.id),
                      )
                    }
                  />
                  <span className="flex flex-col text-sm">
                    <span className="font-mono font-medium">{entry.number ?? "Draft"}</span>
                    <span className="text-muted-foreground">
                      {entry.branch.name}
                      {entry.neededBy ? ` · needed by ${formatDate(entry.neededBy)}` : ""}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {rows.length > 0 ? (
        <section aria-labelledby="consolidate-products" className="flex flex-col gap-2">
          <h3 id="consolidate-products" className="text-sm font-medium">
            {rows.length} product{rows.length === 1 ? "" : "s"} to order
          </h3>
          <ul className="flex flex-col divide-y rounded-md border">
            {rows.map((row) => (
              <li key={row.variant.id} className="flex flex-col gap-2 p-3">
                <span className="text-sm font-medium">
                  {itemName(row.variant)} ·{" "}
                  <span className="tabular-nums">{qty(row.qtyMilli, row.variant.unitCode)}</span>
                  {row.requisitionCount > 1 ? (
                    <span className="text-muted-foreground">
                      {" "}
                      from {row.requisitionCount} requisitions
                    </span>
                  ) : null}
                </span>
                <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
                  <SelectControl
                    id={`consolidate-supplier-${row.variant.id}`}
                    ariaLabel={`Supplier for ${row.variant.sku}`}
                    value={choices[row.variant.id]?.supplierId || row.preferredSupplier?.id || ""}
                    onChange={(supplierId) => choose(row.variant.id, { supplierId })}
                    placeholder="Choose the supplier"
                    options={supplierOptions}
                  />
                  <MoneyInput
                    aria-label={`Cost of ${row.variant.sku}`}
                    placeholder="From price list"
                    value={(() => {
                      const cost = choices[row.variant.id]?.costPaisa;
                      return cost === null || cost === undefined ? null : paisa(cost);
                    })()}
                    onChange={(value: Paisa | null) => choose(row.variant.id, { costPaisa: value })}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <Field id="consolidate-date" label="Expected delivery">
        <Input
          id="consolidate-date"
          type="date"
          value={expectedDate}
          onChange={(event) => setExpectedDate(event.target.value)}
          className="w-44"
        />
      </Field>
      <FormError message={problem ?? (mutation.error ? errorMessage(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={mutation.isPending || rows.length === 0}
          aria-busy={mutation.isPending}
        >
          <ShoppingCart aria-hidden />
          Make draft orders
        </Button>
      </DialogFooter>
    </form>
  );
}

/** SRM-01: what branches asked to buy, and what is waiting to be ordered. */
export function RequisitionsList() {
  const { can, activeBranch } = useSession();
  const router = useRouter();
  const [consolidating, setConsolidating] = useState(false);
  const screen = useListScreen<RequisitionDto>({
    screen: "purchasing.requisitions",
    path: "/requisitions",
    queryKey: (query) =>
      procurementKeys.list("requisitions", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", toOrder: "" },
  });
  const { state, update } = screen;
  const order = can("requisition.approve") && can("po.create");
  const columns: ColumnDef<RequisitionDto>[] = [
    {
      id: "number",
      header: "Requisition",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
          {row.original.number ?? "Draft"}
        </Link>
      ),
      meta: { label: "Requisition", sortField: "number", csv: (entry) => entry.number ?? "" },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.name,
      meta: { label: "Branch", csv: (entry) => entry.branch.name },
    },
    {
      id: "lines",
      header: "Products",
      cell: ({ row }) => row.original.lines.length,
      meta: { label: "Products", align: "right", csv: (entry) => entry.lines.length },
    },
    {
      id: "neededBy",
      header: "Needed by",
      cell: ({ row }) => (row.original.neededBy ? formatDate(row.original.neededBy) : "—"),
      meta: { label: "Needed by", sortField: "neededBy", csv: (entry) => entry.neededBy ?? "" },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = REQUISITION_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (entry) => REQUISITION_STATUS[entry.status].label },
    },
    {
      id: "requestedBy",
      header: "Asked by",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{row.original.requestedBy.name}</span>
          <span className="text-xs text-muted-foreground">
            {formatRelative(row.original.createdAt)}
          </span>
        </span>
      ),
      meta: { label: "Asked by", lowPriority: true, csv: (entry) => entry.requestedBy.name },
    },
  ];
  return (
    <>
      <PageHeader
        title="Requisitions"
        description="Branches ask for what they need; someone else approves each line, then approved lines become purchase orders."
        primaryAction={
          can("requisition.create") ? (
            <Button asChild>
              <Link href="/purchasing/requisitions/new">
                <Plus aria-hidden />
                New requisition
              </Link>
            </Button>
          ) : undefined
        }
        actions={
          order
            ? [
                {
                  label: "Make purchase orders",
                  icon: ShoppingCart,
                  onSelect: () => setConsolidating(true),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Requisitions"
        exportName="requisitions"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...Object.entries(REQUISITION_STATUS).map(([value, style]) => ({
                    value,
                    label: style.label,
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "toOrder",
                label: "To order",
                value: state.filters.toOrder || "any",
                options: [
                  { value: "any", label: "Ordered or not" },
                  { value: "true", label: "Approved, not ordered" },
                ],
                onChange: (value) => update({ toOrder: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => {
          const style = REQUISITION_STATUS[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{entry.number ?? "Draft"}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">
                {entry.branch.name} · {entry.lines.length} product
                {entry.lines.length === 1 ? "" : "s"}
              </span>
              <span className="text-sm text-muted-foreground">
                {entry.neededBy ? `Needed by ${formatDate(entry.neededBy)} · ` : ""}
                {entry.requestedBy.name}
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={ClipboardList}
            title="No requisitions"
            description="A branch asks for goods with a requisition; approved ones are turned into purchase orders."
            action={
              can("requisition.create") ? (
                <Button asChild>
                  <Link href="/purchasing/requisitions/new">
                    <Plus aria-hidden />
                    New requisition
                  </Link>
                </Button>
              ) : undefined
            }
          />
        }
      />
      <Dialog open={consolidating} onOpenChange={setConsolidating}>
        <DialogContent className="sm:max-w-2xl">
          {consolidating ? (
            <ConsolidateForm preselected={[]} onDone={() => setConsolidating(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** A requisition's lines as the line editor holds them, with each line's note. */
function editorLines(requisition: RequisitionDto | null): {
  lines: ItemLine[];
  notes: Record<string, string>;
} {
  if (!requisition) return { lines: [], notes: {} };
  return {
    lines: requisition.lines.map((line) => ({
      key: line.variant.id,
      item: {
        variantId: line.variant.id,
        sku: line.variant.sku,
        name: itemName(line.variant),
        unitCode: line.variant.unitCode,
        allowsFraction: isWeighed(line.variant.unitCode),
      },
      qty: milliQty(line.qtyMilli),
    })),
    notes: Object.fromEntries(requisition.lines.map((line) => [line.variant.id, line.note ?? ""])),
  };
}

/** SRM-01: a new requisition, or a draft changed. */
export function RequisitionForm({ requisition }: { requisition: RequisitionDto | null }) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const mutation = useProcurementMutation<RequisitionDto>();
  const [id] = useState(() => requisition?.id ?? uuidv7());
  const [initial] = useState(() => editorLines(requisition));
  const [lines, setLines] = useState<ItemLine[]>(initial.lines);
  const [notes, setNotes] = useState<Record<string, string>>(initial.notes);
  const [neededBy, setNeededBy] = useState(requisition?.neededBy ?? "");
  const [note, setNote] = useState(requisition?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const crumbs = [{ label: "Requisitions", href: "/purchasing/requisitions" }];
  return (
    <>
      <PageHeader
        title={requisition ? `Change ${requisition.number ?? "draft"}` : "New requisition"}
        breadcrumbs={[...crumbs, { label: requisition ? "Change" : "New" }]}
        description={`For ${requisition?.branch.name ?? activeBranch?.name ?? "this branch"}. Saved as a draft; send it when it is right.`}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = { ...lineErrors(lines) };
          if (lines.length === 0) problems.lines = "Add at least one product";
          setErrors(problems);
          if (Object.keys(problems).length > 0) return;
          const body = {
            neededBy: neededBy || null,
            note: note.trim() || null,
            lines: lines.map((line) => ({
              variantId: line.item.variantId,
              qtyMilli: line.qty,
              note: notes[line.key]?.trim() || null,
            })),
          };
          mutation.mutate(
            requisition
              ? {
                  method: "patch",
                  path: `/requisitions/${requisition.id}`,
                  body: { ...body, ifUnmodifiedSince: requisition.updatedAt },
                }
              : { method: "post", path: "/requisitions", body: { id, ...body } },
            {
              onSuccess: () => {
                setSaved(true);
                toast.success(
                  requisition ? "Draft changed" : "Draft saved — send it when it is right",
                );
                router.push(route(id));
              },
            },
          );
        }}
        dirty={!saved && (lines.length > 0 || note !== (requisition?.note ?? ""))}
        pending={mutation.isPending}
        submitLabel={requisition ? "Save" : "Save draft"}
        onCancel={() =>
          router.push(requisition ? route(requisition.id) : "/purchasing/requisitions")
        }
        error={<FormError message={mutation.error ? errorMessage(mutation.error) : null} />}
      >
        <FormSection title="When and why">
          <Field id="requisition-needed" label="Needed by">
            <Input
              id="requisition-needed"
              type="date"
              value={neededBy}
              onChange={(event) => setNeededBy(event.target.value)}
              className="w-44"
            />
          </Field>
          <Field id="requisition-note" label="Note" className="md:col-span-2">
            <Textarea
              id="requisition-note"
              value={note}
              maxLength={1000}
              rows={2}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </FormSection>
        <section className="flex flex-col gap-3">
          <LineItemsEditor
            id="requisition-add"
            label="Products needed"
            lines={lines}
            onChange={setLines}
            errors={errors}
            onError={(key, message) => setErrors((all) => ({ ...all, [key]: message }))}
            extra={(line) => (
              <Input
                aria-label={`Note on ${line.item.sku}`}
                placeholder="Note (brand, size…)"
                maxLength={300}
                className="w-full sm:w-48"
                value={notes[line.key] ?? ""}
                onChange={(event) =>
                  setNotes((all) => ({ ...all, [line.key]: event.target.value }))
                }
              />
            )}
          />
        </section>
      </FormLayout>
    </>
  );
}

/** SRM-01: the approver decides per line; 0 declines a line. */
function ApproveForm({ requisition, onDone }: { requisition: RequisitionDto; onDone: () => void }) {
  const mutation = useProcurementMutation<RequisitionDto>();
  const [amounts, setAmounts] = useState<Record<string, MilliQty | null>>(() =>
    Object.fromEntries(requisition.lines.map((line) => [line.id, milliQty(line.qtyMilli)])),
  );
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const missing = requisition.lines.filter(
    (line) => amounts[line.id] === null || amounts[line.id] === undefined,
  );
  const approving = requisition.lines.filter((line) => (amounts[line.id] ?? 0) > 0).length;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (missing.length > 0 || approving === 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/requisitions/${requisition.id}/approve`,
            body: {
              lines: requisition.lines.map((line) => ({
                itemId: line.id,
                approvedMilli: amounts[line.id] ?? 0,
              })),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: (result) => {
              toast.success(approvedText("Requisition", stillAwaiting(result, "submitted")));
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Approve {requisition.number}</DialogTitle>
        <DialogDescription>
          Each line starts at what was asked; lower it, or 0 to decline.
        </DialogDescription>
      </DialogHeader>
      <ul className="flex flex-col divide-y rounded-md border">
        {requisition.lines.map((line) => (
          <li key={line.id} className="flex flex-wrap items-center gap-3 p-3">
            <span className="flex min-w-0 flex-1 basis-48 flex-col">
              <span className="text-sm font-medium">{itemName(line.variant)}</span>
              <span className="text-xs text-muted-foreground">
                Asked {qty(line.qtyMilli, line.variant.unitCode)}
                {line.note ? ` · ${line.note}` : ""}
              </span>
            </span>
            <div className="w-36">
              <QtyInput
                aria-label={`Approve ${line.variant.sku}`}
                value={amounts[line.id] ?? null}
                onChange={(value) => setAmounts((all) => ({ ...all, [line.id]: value }))}
                unit={line.variant.unitCode}
                allowsFraction={isWeighed(line.variant.unitCode)}
              />
            </div>
          </li>
        ))}
      </ul>
      {tried && missing.length > 0 ? (
        <p className="text-sm text-destructive-strong">
          Enter a quantity on every line (0 declines it).
        </p>
      ) : tried && approving === 0 ? (
        <p className="text-sm text-destructive-strong">
          Every line is 0: reject the requisition instead.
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
          Approve
        </Button>
      </DialogFooter>
    </form>
  );
}

/** SRM-01: one requisition — its lines, decision and orders. */
export function RequisitionPage({ id }: { id: string }) {
  const { can, me } = useSession();
  const router = useRouter();
  const mutation = useProcurementMutation<RequisitionDto>();
  const requisition = useQuery({
    queryKey: procurementKeys.one("requisitions", id),
    queryFn: () => api.get<RequisitionDto>(`/requisitions/${encodeURIComponent(id)}`),
  });
  const [dialog, setDialog] = useState<"approve" | "order" | null>(null);
  const [confirm, setConfirm] = useState<"reject" | "cancel" | null>(null);
  const crumbs = [{ label: "Requisitions", href: "/purchasing/requisitions" }];
  if (requisition.isPending || requisition.isError)
    return (
      <>
        <PageHeader title="Requisition" breadcrumbs={crumbs} />
        {requisition.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={requisition.error} onRetry={() => void requisition.refetch()} />
        )}
      </>
    );
  const data = requisition.data;
  const style = REQUISITION_STATUS[data.status];
  const requester = can("requisition.create");
  // D-272/D-273: the owner, or anyone in small-team mode, may approve their own requisition.
  const own = approvalByMaker(me, [data.requestedBy.id]);
  const approver = can("requisition.approve") && own.allowed;
  const toOrder = data.lines.some((line) => (line.approvedMilli ?? 0) > 0 && !line.purchaseOrder);
  const ordered = data.lines.some((line) => line.purchaseOrder);
  const send = () =>
    mutation.mutate(
      { method: "post", path: `/requisitions/${data.id}/submit` },
      {
        onSuccess: (sent) => toast.success(`${sent.number ?? "Requisition"} sent for approval`),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const primary =
    data.status === "draft" && requester ? (
      <Button onClick={send} disabled={mutation.isPending} aria-busy={mutation.isPending}>
        <Send aria-hidden />
        Send for approval
      </Button>
    ) : data.status === "submitted" && approver ? (
      <Button onClick={() => setDialog("approve")}>
        <Check aria-hidden />
        Approve
      </Button>
    ) : data.status === "approved" && toOrder && can("requisition.approve") && can("po.create") ? (
      <Button onClick={() => setDialog("order")}>
        <ShoppingCart aria-hidden />
        Make purchase orders
      </Button>
    ) : undefined;
  const showApproved = data.lines.some((line) => line.approvedMilli !== null);
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number ?? "Draft requisition"}</span>}
        breadcrumbs={[...crumbs, { label: data.number ?? "Draft" }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={[
          { label: "Branch", value: data.branch.name },
          {
            label: "Asked by",
            value: `${data.requestedBy.name}${data.submittedAt ? `, ${formatDateTime(data.submittedAt)}` : ""}`,
          },
          ...(data.neededBy ? [{ label: "Needed by", value: formatDate(data.neededBy) }] : []),
          ...(data.decidedBy
            ? [
                {
                  label: data.status === "rejected" ? "Rejected" : "Decided",
                  value: `${data.decidedBy.name}${data.decidedAt ? `, ${formatDateTime(data.decidedAt)}` : ""}${data.decisionNote ? ` — ${data.decisionNote}` : ""}`,
                },
              ]
            : []),
        ]}
        primaryAction={primary}
        actions={[
          ...(data.status === "draft" && requester
            ? [
                {
                  label: "Change the draft",
                  icon: Pencil,
                  onSelect: () => router.push(`${route(data.id)}/edit`),
                },
              ]
            : []),
          ...(data.status === "submitted" && approver
            ? [
                {
                  label: "Reject",
                  icon: X,
                  destructive: true,
                  onSelect: () => setConfirm("reject"),
                },
              ]
            : []),
          ...((data.status === "draft" ||
            data.status === "submitted" ||
            data.status === "approved") &&
          requester &&
          !ordered
            ? [
                {
                  label: "Cancel requisition",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setConfirm("cancel"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "lines",
            label: `Products (${data.lines.length})`,
            content: (
              <div className="flex flex-col gap-3">
                <DocumentApprovalPanel docType="requisition" refId={data.id} />
                {data.note ? <p className="text-sm">Note: {data.note}</p> : null}
                {data.status === "submitted" && approver && own.self ? <SelfApprovalNote /> : null}
                {data.status === "submitted" && can("requisition.approve") && !approver ? (
                  <p className="text-sm text-muted-foreground">
                    You asked for this one: someone else approves it.
                  </p>
                ) : null}
                <ul className="flex flex-col divide-y rounded-md border">
                  {data.lines.map((line) => {
                    const unit = line.variant.unitCode;
                    return (
                      <li
                        key={line.id}
                        className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:items-start sm:gap-4"
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-medium">
                            {line.lineNo}. {itemName(line.variant)}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {line.variant.sku}
                          </span>
                          {line.note ? (
                            <span className="text-muted-foreground">{line.note}</span>
                          ) : null}
                        </span>
                        <span className="flex flex-col tabular-nums sm:w-40 sm:text-right">
                          <span>Asked {qty(line.qtyMilli, unit)}</span>
                          {showApproved ? (
                            <span
                              className={
                                line.approvedMilli === 0 ? "text-destructive-strong" : undefined
                              }
                            >
                              {line.approvedMilli === null
                                ? "Not decided"
                                : line.approvedMilli === 0
                                  ? "Declined"
                                  : `Approved ${qty(line.approvedMilli, unit)}`}
                            </span>
                          ) : null}
                        </span>
                        <span className="flex flex-col sm:w-48">
                          <span className="text-muted-foreground">
                            {line.preferredSupplier
                              ? `From ${line.preferredSupplier.name}`
                              : "No preferred supplier"}
                          </span>
                          {line.purchaseOrder ? (
                            <Link
                              href={`/purchasing/orders/${line.purchaseOrder.id}`}
                              className="font-mono hover:underline"
                            >
                              {line.purchaseOrder.number ?? "Draft order"}
                            </Link>
                          ) : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "requisition", entityId: data.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent className="sm:max-w-2xl">
          {dialog === "approve" ? (
            <ApproveForm requisition={data} onDone={() => setDialog(null)} />
          ) : null}
          {dialog === "order" ? (
            <ConsolidateForm preselected={[data.id]} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => (open ? null : setConfirm(null))}
        title={confirm === "reject" ? "Reject this requisition?" : "Cancel this requisition?"}
        description={
          confirm === "reject"
            ? `${data.requestedBy.name} is told nothing will be bought. Say why.`
            : "Nothing will be bought. Say why — the reason goes to the audit log."
        }
        confirmLabel={confirm === "reject" ? "Reject" : "Cancel requisition"}
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            {
              method: "post",
              path: `/requisitions/${data.id}/${confirm === "reject" ? "reject" : "cancel"}`,
              body: { reason },
            },
            {
              onSuccess: () => {
                toast.success(
                  confirm === "reject" ? "Requisition rejected" : "Requisition cancelled",
                );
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

/** The edit route: loads the draft, then the form. */
export function RequisitionEdit({ id }: { id: string }) {
  const requisition = useQuery({
    queryKey: procurementKeys.one("requisitions", id),
    queryFn: () => api.get<RequisitionDto>(`/requisitions/${encodeURIComponent(id)}`),
  });
  if (requisition.isPending) return <PageSkeleton />;
  if (requisition.isError)
    return <ErrorState error={requisition.error} onRetry={() => void requisition.refetch()} />;
  return <RequisitionForm requisition={requisition.data} />;
}
