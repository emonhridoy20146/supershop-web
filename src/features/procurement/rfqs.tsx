"use client";

import {
  formatBDT,
  formatQty,
  milliQty,
  paisa,
  uuidv7,
  type AwardResultDto,
  type Paisa,
  type RfqComparisonDto,
  type RfqDto,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Award, Ban, FileQuestion, Lock, Pencil, Plus, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { LineItemsEditor, lineErrors, type ItemLine } from "@/features/inventory/line-items";
import { itemName } from "@/features/inventory/item-name";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatRelative } from "@/lib/format";
import { procurementKeys, searchSuppliers, useProcurementMutation } from "./api";
import { defaultAward, RFQ_STATUS } from "./model";

const qty = (value: number, unit: string) => `${formatQty(milliQty(value))} ${unit}`;
const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";
const route = (id: string) => `/purchasing/rfqs/${id}`;

/** A local date-time for `<input type="datetime-local">`, from an ISO instant. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** SRM-02: an RFQ drafted or changed — products, invited suppliers, deadline. */
export function RfqForm({ rfq }: { rfq: RfqDto | null }) {
  const router = useRouter();
  const mutation = useProcurementMutation<RfqDto>();
  const [id] = useState(() => rfq?.id ?? uuidv7());
  const [lines, setLines] = useState<ItemLine[]>(() =>
    (rfq?.lines ?? []).map((line) => ({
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
  );
  const [suppliers, setSuppliers] = useState<readonly SupplierRefDto[]>(() =>
    (rfq?.suppliers ?? []).map((supplier) => ({
      id: supplier.id,
      code: supplier.code,
      name: supplier.name,
    })),
  );
  const [deadline, setDeadline] = useState(toLocalInput(rfq?.deadline ?? null));
  const [note, setNote] = useState(rfq?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  return (
    <>
      <PageHeader
        title={rfq ? `Change ${rfq.number}` : "New request for quotation"}
        breadcrumbs={[
          { label: "RFQs", href: "/purchasing/rfqs" },
          { label: rfq ? "Change" : "New" },
        ]}
        description="Saved as a draft; send it when the products and suppliers are right."
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = { ...lineErrors(lines) };
          if (lines.length === 0) problems.lines = "Add at least one product";
          if (suppliers.length === 0) problems.suppliers = "Invite at least one supplier";
          setErrors(problems);
          if (Object.keys(problems).length > 0) return;
          const body = {
            deadline: deadline ? new Date(deadline).toISOString() : null,
            note: note.trim() || null,
            lines: lines.map((line) => ({ variantId: line.item.variantId, qtyMilli: line.qty })),
            supplierIds: suppliers.map((supplier) => supplier.id),
          };
          mutation.mutate(
            rfq
              ? { method: "patch", path: `/rfqs/${rfq.id}`, body }
              : { method: "post", path: "/rfqs", body: { id, ...body } },
            {
              onSuccess: () => {
                setSaved(true);
                toast.success(rfq ? "RFQ changed" : "RFQ saved as a draft");
                router.push(route(id));
              },
            },
          );
        }}
        dirty={!saved && (lines.length > 0 || suppliers.length > 0)}
        pending={mutation.isPending}
        submitLabel={rfq ? "Save" : "Save draft"}
        onCancel={() => router.push(rfq ? route(rfq.id) : "/purchasing/rfqs")}
        error={<FormError message={mutation.error ? errorMessage(mutation.error) : null} />}
      >
        <FormSection title="Suppliers and deadline">
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <label htmlFor="rfq-supplier" className="text-sm font-medium">
              Invite suppliers
            </label>
            <EntityPicker<SupplierListItemDto>
              create={CREATE_SUPPLIER}
              id="rfq-supplier"
              value={null}
              onChange={(value) => {
                if (!value || suppliers.some((supplier) => supplier.id === value.id)) return;
                setErrors((all) => ({ ...all, suppliers: "" }));
                setSuppliers((current) => [
                  ...current,
                  { id: value.id, code: value.code, name: value.name },
                ]);
              }}
              search={searchSuppliers}
              getKey={(value) => value.id}
              renderOption={(value) => `${value.code} · ${value.name}`}
              renderValue={(value) => value.name}
              placeholder="Search suppliers to invite"
              queryKey={["suppliers", "search", "active"]}
              invalid={Boolean(errors.suppliers)}
            />
            {errors.suppliers ? (
              <p className="text-sm text-destructive-strong">{errors.suppliers}</p>
            ) : null}
            {suppliers.length > 0 ? (
              <ul className="flex flex-wrap gap-2 pt-1" aria-label="Invited suppliers">
                {suppliers.map((supplier) => (
                  <li
                    key={supplier.id}
                    className="flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-3 text-sm"
                  >
                    {supplier.name}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${supplier.name}`}
                      onClick={() =>
                        setSuppliers((current) =>
                          current.filter((entry) => entry.id !== supplier.id),
                        )
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <Field id="rfq-deadline" label="Quotes by" hint="Optional">
            <Input
              id="rfq-deadline"
              type="datetime-local"
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
              className="w-60"
            />
          </Field>
          <Field id="rfq-note" label="Note to suppliers" className="md:col-span-2">
            <Textarea
              id="rfq-note"
              value={note}
              maxLength={1000}
              rows={2}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </FormSection>
        <section className="flex flex-col gap-3">
          <LineItemsEditor
            id="rfq-add"
            label="Products to quote"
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

/** SRM-02: requests for quotation and where they stand. */
export function RfqsList() {
  const { can, activeBranch } = useSession();
  const router = useRouter();
  const screen = useListScreen<RfqDto>({
    screen: "purchasing.rfqs",
    path: "/rfqs",
    queryKey: (query) =>
      procurementKeys.list("rfqs", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<RfqDto>[] = [
    {
      id: "number",
      header: "RFQ",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
          {row.original.number}
        </Link>
      ),
      meta: { label: "RFQ", sortField: "number", csv: (entry) => entry.number },
    },
    {
      id: "products",
      header: "Products",
      cell: ({ row }) => row.original.lines.length,
      meta: { label: "Products", align: "right", csv: (entry) => entry.lines.length },
    },
    {
      id: "quotes",
      header: "Quotes in",
      cell: ({ row }) =>
        `${row.original.suppliers.filter((supplier) => supplier.quotedAt).length} of ${row.original.suppliers.length}`,
      meta: {
        label: "Quotes in",
        csv: (entry) => entry.suppliers.filter((supplier) => supplier.quotedAt).length,
      },
    },
    {
      id: "deadline",
      header: "Quotes by",
      cell: ({ row }) => (row.original.deadline ? formatDateTime(row.original.deadline) : "—"),
      meta: {
        label: "Quotes by",
        sortField: "deadline",
        lowPriority: true,
        csv: (entry) => entry.deadline ?? "",
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = RFQ_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (entry) => RFQ_STATUS[entry.status].label },
    },
  ];
  return (
    <>
      <PageHeader
        title="Requests for quotation"
        description="Ask several suppliers to quote the same products, compare their prices line by line, and order from the best."
        primaryAction={
          can("rfq.manage") ? (
            <Button asChild>
              <Link href="/purchasing/rfqs/new">
                <Plus aria-hidden />
                New RFQ
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Requests for quotation"
        exportName="rfqs"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...Object.entries(RFQ_STATUS).map(([value, style]) => ({
                    value,
                    label: style.label,
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => {
          const style = RFQ_STATUS[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{entry.number}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">
                {entry.lines.length} product{entry.lines.length === 1 ? "" : "s"} ·{" "}
                {entry.suppliers.filter((supplier) => supplier.quotedAt).length} of{" "}
                {entry.suppliers.length} quoted
              </span>
              <span className="text-sm text-muted-foreground">
                {formatRelative(entry.createdAt)}
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={FileQuestion}
            title="No requests for quotation"
            description="Send one to several suppliers before a large or new purchase."
          />
        }
      />
    </>
  );
}

/** SRM-02: one supplier's quote, typed in from their sheet or e-mail; entering again replaces it. */
function QuotationForm({
  rfq,
  supplier,
  comparison,
  onDone,
}: {
  rfq: RfqDto;
  supplier: SupplierRefDto;
  comparison: RfqComparisonDto | undefined;
  onDone: () => void;
}) {
  const mutation = useProcurementMutation<RfqComparisonDto>();
  const before = (rfqItemId: string) =>
    comparison?.lines
      .find((line) => line.rfqItemId === rfqItemId)
      ?.quotes.find((quote) => quote.supplier.id === supplier.id);
  const [costs, setCosts] = useState<Record<string, Paisa | null>>(() =>
    Object.fromEntries(
      rfq.lines.map((line) => {
        const quote = before(line.id);
        return [line.id, quote ? paisa(quote.costPaisa) : null];
      }),
    ),
  );
  const [leads, setLeads] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      rfq.lines.map((line) => [line.id, before(line.id)?.leadDays?.toString() ?? ""]),
    ),
  );
  const [validUntil, setValidUntil] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const lines = rfq.lines.flatMap((line) => {
          const cost = costs[line.id];
          if (cost === null || cost === undefined) return [];
          const lead = leads[line.id]?.trim() ?? "";
          return [
            { rfqItemId: line.id, costPaisa: cost, leadDays: lead === "" ? null : Number(lead) },
          ];
        });
        if (lines.length === 0) return setProblem("Enter the cost of at least one product");
        if (
          lines.some(
            (line) =>
              line.leadDays !== null &&
              (!Number.isInteger(line.leadDays) || line.leadDays < 0 || line.leadDays > 365),
          )
        )
          return setProblem("Lead time is whole days, 0 to 365");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/rfqs/${rfq.id}/quotations`,
            body: {
              supplierId: supplier.id,
              validUntil: validUntil || null,
              note: note.trim() || null,
              lines,
            },
          },
          {
            onSuccess: () => {
              toast.success(`Quote from ${supplier.name} recorded`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Quote from {supplier.name}</DialogTitle>
        <DialogDescription>
          Cost per unit as quoted; leave a product empty if they did not quote it.
        </DialogDescription>
      </DialogHeader>
      <ul className="flex flex-col divide-y rounded-md border">
        {rfq.lines.map((line) => (
          <li key={line.id} className="flex flex-wrap items-center gap-2 p-3">
            <span className="min-w-0 flex-1 basis-40 text-sm">
              {itemName(line.variant)}
              <span className="block text-xs text-muted-foreground">
                {qty(line.qtyMilli, line.variant.unitCode)}
              </span>
            </span>
            <div className="w-36">
              <MoneyInput
                aria-label={`Cost of ${line.variant.sku}`}
                value={costs[line.id] ?? null}
                onChange={(value) => setCosts((all) => ({ ...all, [line.id]: value }))}
              />
            </div>
            <Input
              aria-label={`Lead days for ${line.variant.sku}`}
              placeholder="Days"
              inputMode="numeric"
              className="w-20"
              value={leads[line.id] ?? ""}
              onChange={(event) => setLeads((all) => ({ ...all, [line.id]: event.target.value }))}
            />
          </li>
        ))}
      </ul>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="quote-valid" label="Valid until">
          <Input
            id="quote-valid"
            type="date"
            value={validUntil}
            onChange={(event) => setValidUntil(event.target.value)}
          />
        </Field>
        <Field id="quote-note" label="Note">
          <Input
            id="quote-note"
            value={note}
            maxLength={1000}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={problem ?? (mutation.error ? errorMessage(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Record quote
        </Button>
      </DialogFooter>
    </form>
  );
}

/** SRM-02: each line goes to one supplier that quoted it; draft POs follow by default. */
function AwardForm({
  rfq,
  comparison,
  onDone,
}: {
  rfq: RfqDto;
  comparison: RfqComparisonDto;
  onDone: () => void;
}) {
  const { can } = useSession();
  const router = useRouter();
  const mutation = useProcurementMutation<AwardResultDto>();
  const [award, setAward] = useState<Record<string, string>>(() => defaultAward(comparison));
  const [createOrders, setCreateOrders] = useState(can("po.create"));
  const [note, setNote] = useState("");
  const quoted = comparison.lines.filter((line) => line.quotes.length > 0);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const lines = quoted.flatMap((line) => {
          const supplierId = award[line.rfqItemId];
          return supplierId ? [{ rfqItemId: line.rfqItemId, supplierId }] : [];
        });
        mutation.mutate(
          {
            method: "post",
            path: `/rfqs/${rfq.id}/award`,
            body: { lines, createOrders, note: note.trim() || null },
          },
          {
            onSuccess: (result) => {
              toast.success(
                result.purchaseOrders.length > 0
                  ? `Awarded — ${result.purchaseOrders.length} draft purchase order${result.purchaseOrders.length === 1 ? "" : "s"}`
                  : "Awarded",
              );
              onDone();
              const [first] = result.purchaseOrders;
              if (result.purchaseOrders.length === 1 && first)
                router.push(`/purchasing/orders/${first.id}`);
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Award {rfq.number}</DialogTitle>
        <DialogDescription>
          Each product starts with its cheapest quote; choose another supplier where lead time or
          trust matters more.
        </DialogDescription>
      </DialogHeader>
      <ul className="flex flex-col divide-y rounded-md border">
        {quoted.map((line) => (
          <li key={line.rfqItemId} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
            <span className="min-w-0 flex-1 text-sm">
              {itemName(line.variant)}
              <span className="block text-xs text-muted-foreground">
                {qty(line.qtyMilli, line.variant.unitCode)}
              </span>
            </span>
            <div className="sm:w-72">
              <SelectControl
                id={`award-${line.rfqItemId}`}
                ariaLabel={`Supplier for ${line.variant.sku}`}
                value={award[line.rfqItemId] ?? ""}
                onChange={(supplierId) =>
                  setAward((all) => ({ ...all, [line.rfqItemId]: supplierId }))
                }
                placeholder="Choose"
                options={line.quotes.map((quote) => ({
                  value: quote.supplier.id,
                  label: `${quote.supplier.name} — ${formatBDT(paisa(quote.costPaisa))}${quote.leadDays === null ? "" : `, ${quote.leadDays} days`}${quote.isLowest ? " (lowest)" : ""}`,
                }))}
              />
            </div>
          </li>
        ))}
      </ul>
      <SwitchRow
        id="award-orders"
        label="Make draft purchase orders"
        description={
          can("po.create")
            ? "One per supplier, at the quoted costs."
            : "Needs the right to create purchase orders."
        }
        checked={createOrders}
        onCheckedChange={setCreateOrders}
        disabled={!can("po.create")}
      />
      <Field id="award-note" label="Note">
        <Input
          id="award-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <Award aria-hidden />
          Award
        </Button>
      </DialogFooter>
    </form>
  );
}

function ComparisonTable({ comparison }: { comparison: RfqComparisonDto }) {
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {comparison.lines.map((line) => (
          <li key={line.rfqItemId} className="rounded-md border">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b bg-muted/40 px-3 py-2 text-sm">
              <span className="font-medium">{itemName(line.variant)}</span>
              <span className="text-muted-foreground">
                {qty(line.qtyMilli, line.variant.unitCode)}
                {line.lastCostPaisa === null ? "" : " · last paid "}
                {line.lastCostPaisa === null ? null : <Money value={paisa(line.lastCostPaisa)} />}
              </span>
            </div>
            {line.quotes.length === 0 ? (
              <p className="p-3 text-sm text-muted-foreground">No quote yet.</p>
            ) : (
              <ol className="flex flex-col divide-y">
                {line.quotes.map((quote) => (
                  <li
                    key={quote.supplier.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                      {quote.supplier.name}
                    </span>
                    <span className="tabular-nums">
                      <Money value={paisa(quote.costPaisa)} /> each ·{" "}
                      <Money value={paisa(quote.lineTotalPaisa)} />
                    </span>
                    <span className="text-muted-foreground">
                      {quote.leadDays === null ? "lead —" : `${quote.leadDays} days`}
                      {quote.validUntil ? ` · until ${formatDate(quote.validUntil)}` : ""}
                    </span>
                    <span className="flex gap-1">
                      {quote.isLowest ? <Badge tone="success">Lowest</Badge> : null}
                      {quote.awarded ? <Badge tone="info">Awarded</Badge> : null}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ul>
      {comparison.supplierTotals.length > 0 ? (
        <section aria-labelledby="rfq-totals" className="flex flex-col gap-2">
          <h2 id="rfq-totals" className="text-sm font-medium">
            If one supplier took everything they quoted
          </h2>
          <ul className="flex flex-col divide-y rounded-md border text-sm">
            {comparison.supplierTotals.map((total) => (
              <li key={total.supplier.id} className="flex justify-between gap-2 px-3 py-2">
                <span>
                  {total.supplier.name}{" "}
                  <span className="text-muted-foreground">
                    ({total.linesQuoted} of {comparison.lines.length} products)
                  </span>
                </span>
                <Money value={paisa(total.totalPaisa)} className="font-medium" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** SRM-02: one RFQ — products, suppliers and their quotes, comparison and award. */
export function RfqPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const mutation = useProcurementMutation<RfqDto>();
  const rfq = useQuery({
    queryKey: procurementKeys.one("rfqs", id),
    queryFn: () => api.get<RfqDto>(`/rfqs/${encodeURIComponent(id)}`),
  });
  const costs = can("cost.view");
  const comparison = useQuery({
    queryKey: procurementKeys.comparison(id),
    queryFn: () => api.get<RfqComparisonDto>(`/rfqs/${encodeURIComponent(id)}/comparison`),
    enabled: costs && Boolean(rfq.data) && rfq.data?.status !== "draft",
  });
  const [dialog, setDialog] = useState<
    { kind: "quote"; supplier: SupplierRefDto } | { kind: "award" } | null
  >(null);
  const [cancelling, setCancelling] = useState(false);
  const crumbs = [{ label: "RFQs", href: "/purchasing/rfqs" }];
  if (rfq.isPending || rfq.isError)
    return (
      <>
        <PageHeader title="Request for quotation" breadcrumbs={crumbs} />
        {rfq.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={rfq.error} onRetry={() => void rfq.refetch()} />
        )}
      </>
    );
  const data = rfq.data;
  const style = RFQ_STATUS[data.status];
  const manage = can("rfq.manage");
  const step = (path: "send" | "close", words: string) =>
    mutation.mutate(
      { method: "post", path: `/rfqs/${data.id}/${path}` },
      {
        onSuccess: () => toast.success(words),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const anyQuote = (comparison.data?.lines ?? []).some((line) => line.quotes.length > 0);
  const primary =
    data.status === "draft" && manage ? (
      <Button
        onClick={() => step("send", "RFQ sent: record quotes as they come in")}
        disabled={mutation.isPending}
      >
        <Send aria-hidden />
        Send to suppliers
      </Button>
    ) : (data.status === "sent" || data.status === "closed") &&
      can("rfq.award") &&
      anyQuote &&
      comparison.data ? (
      <Button onClick={() => setDialog({ kind: "award" })}>
        <Award aria-hidden />
        Award
      </Button>
    ) : undefined;
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={[
          {
            label: "Quotes by",
            value: data.deadline ? formatDateTime(data.deadline) : "No deadline",
          },
          {
            label: "Quotes in",
            value: `${data.suppliers.filter((supplier) => supplier.quotedAt).length} of ${data.suppliers.length}`,
          },
          ...(data.awardedAt
            ? [
                {
                  label: "Awarded",
                  value: `${formatDateTime(data.awardedAt)}${data.awardedBy ? ` · ${data.awardedBy.name}` : ""}`,
                },
              ]
            : []),
        ]}
        primaryAction={primary}
        actions={[
          ...(data.status === "draft" && manage
            ? [
                {
                  label: "Change the draft",
                  icon: Pencil,
                  onSelect: () => router.push(`${route(data.id)}/edit`),
                },
              ]
            : []),
          ...(data.status === "sent" && manage
            ? [
                {
                  label: "Close quoting",
                  icon: Lock,
                  onSelect: () => step("close", "Quoting closed"),
                },
              ]
            : []),
          ...((data.status === "draft" || data.status === "sent" || data.status === "closed") &&
          manage
            ? [
                {
                  label: "Cancel RFQ",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setCancelling(true),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "suppliers",
            label: `Suppliers (${data.suppliers.length})`,
            content: (
              <div className="flex flex-col gap-3">
                {data.note ? <p className="text-sm">Note: {data.note}</p> : null}
                <ul className="flex flex-col divide-y rounded-md border">
                  {data.suppliers.map((supplier) => (
                    <li
                      key={supplier.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                    >
                      <span className="flex flex-col">
                        <span className="font-medium">{supplier.name}</span>
                        <span className="text-muted-foreground">
                          {supplier.quotedAt
                            ? `Quoted ${formatDateTime(supplier.quotedAt)}`
                            : "No quote yet"}
                        </span>
                      </span>
                      {data.status === "sent" && manage && costs ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setDialog({
                              kind: "quote",
                              supplier: {
                                id: supplier.id,
                                code: supplier.code,
                                name: supplier.name,
                              },
                            })
                          }
                        >
                          {supplier.quotedAt ? "Change quote" : "Enter quote"}
                          <span className="sr-only"> from {supplier.name}</span>
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ),
          },
          {
            value: "products",
            label: `Products (${data.lines.length})`,
            content: (
              <ul className="flex flex-col divide-y rounded-md border text-sm">
                {data.lines.map((line) => (
                  <li key={line.id} className="flex justify-between gap-2 p-3">
                    <span>
                      {line.lineNo}. {itemName(line.variant)}
                      <span className="block font-mono text-xs text-muted-foreground">
                        {line.variant.sku}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {qty(line.qtyMilli, line.variant.unitCode)}
                    </span>
                  </li>
                ))}
              </ul>
            ),
          },
          ...(costs && data.status !== "draft"
            ? [
                {
                  value: "comparison",
                  label: "Comparison",
                  content: comparison.isPending ? (
                    <PageSkeleton rows={3} />
                  ) : comparison.isError ? (
                    <ErrorState
                      error={comparison.error}
                      onRetry={() => void comparison.refetch()}
                    />
                  ) : (
                    <ComparisonTable comparison={comparison.data} />
                  ),
                },
              ]
            : []),
        ]}
        timeline={{ entityType: "rfq", entityId: data.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent className="sm:max-w-2xl">
          {dialog?.kind === "quote" ? (
            <QuotationForm
              rfq={data}
              supplier={dialog.supplier}
              comparison={comparison.data}
              onDone={() => setDialog(null)}
            />
          ) : null}
          {dialog?.kind === "award" && comparison.data ? (
            <AwardForm rfq={data} comparison={comparison.data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${data.number}?`}
        description="Suppliers' quotes are kept for the record; nothing is ordered. Say why."
        confirmLabel="Cancel RFQ"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/rfqs/${data.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("RFQ cancelled");
                setCancelling(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

export function RfqEdit({ id }: { id: string }) {
  const rfq = useQuery({
    queryKey: procurementKeys.one("rfqs", id),
    queryFn: () => api.get<RfqDto>(`/rfqs/${encodeURIComponent(id)}`),
  });
  if (rfq.isPending) return <PageSkeleton />;
  if (rfq.isError) return <ErrorState error={rfq.error} onRetry={() => void rfq.refetch()} />;
  return <RfqForm rfq={rfq.data} />;
}
