"use client";

import {
  businessDateOf,
  LANDED_COST_BASES,
  LANDED_COST_TYPES,
  milliQty,
  paisa,
  uuidv7,
  type GoodsReceiptDto,
  type GoodsReceiptListItemDto,
  type LandedCostBasis,
  type LandedCostDto,
  type LandedCostLineDto,
  type LandedCostPreviewDto,
  type LandedCostType,
  type MilliQty,
  type Paisa,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money, Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { itemName } from "@/features/inventory/item-name";
import { searchSuppliers } from "@/features/procurement/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  kgMilliOfWeight,
  LANDED_COST_BASIS_HINTS,
  LANDED_COST_BASIS_LABELS,
  LANDED_COST_TYPE_LABELS,
  landedCostBody,
  type LandedCostDraft,
} from "./landed-cost-model";

const route = (id: string) => `/purchasing/landed-costs/${id}`;
const keys = {
  all: ["landed-costs"] as const,
  list: (query: object) => ["landed-costs", "list", query] as const,
  one: (id: string) => ["landed-costs", "one", id] as const,
  preview: (body: object) => ["landed-costs", "preview", body] as const,
};

function receiptLabel(receipt: { number: string | null }): string {
  return receipt.number ?? "Receipt";
}

/** FIN-01: freight and other charges billed after goods arrived, spread into their cost. */
export function LandedCostsList() {
  const router = useRouter();
  const screen = useListScreen<LandedCostDto>({
    screen: "purchasing.landed-costs",
    path: "/landed-costs",
    queryKey: keys.list,
    sort: "-businessDate",
    filters: { from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<LandedCostDto>[] = [
    {
      id: "date",
      header: "Date",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-medium hover:underline">
          {formatDate(row.original.businessDate)}
        </Link>
      ),
      meta: { label: "Date", sortField: "businessDate", csv: (entry) => entry.businessDate },
    },
    {
      id: "receipt",
      header: "Receipt",
      cell: ({ row }) => (
        <span className="font-mono">{receiptLabel(row.original.goodsReceipt)}</span>
      ),
      meta: { label: "Receipt", csv: (entry) => entry.goodsReceipt.number ?? "" },
    },
    {
      id: "type",
      header: "Charge",
      cell: ({ row }) => LANDED_COST_TYPE_LABELS[row.original.type],
      meta: { label: "Charge", csv: (entry) => LANDED_COST_TYPE_LABELS[entry.type] },
    },
    {
      id: "supplier",
      header: "Billed by",
      cell: ({ row }) => row.original.supplier.name,
      meta: { label: "Billed by", csv: (entry) => entry.supplier.name },
    },
    {
      id: "basis",
      header: "Spread",
      cell: ({ row }) => LANDED_COST_BASIS_LABELS[row.original.basis],
      meta: {
        label: "Spread",
        lowPriority: true,
        csv: (entry) => LANDED_COST_BASIS_LABELS[entry.basis],
      },
    },
    {
      id: "amount",
      header: "Amount",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: { label: "Amount", align: "right", csv: (entry) => entry.amountPaisa / 100 },
    },
  ];
  return (
    <>
      <PageHeader
        title="Landed costs"
        description="Freight, labour, customs and insurance billed after the goods arrived, spread over the receipt's lines into their average cost."
        primaryAction={
          <Button asChild>
            <Link href="/purchasing/landed-costs/new">
              <Plus aria-hidden />
              New landed cost
            </Link>
          </Button>
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Landed costs"
        exportName="landed-costs"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{LANDED_COST_TYPE_LABELS[entry.type]}</span>
              <Money value={paisa(entry.amountPaisa)} className="font-medium" />
            </div>
            <span className="text-sm">
              <span className="font-mono">{receiptLabel(entry.goodsReceipt)}</span> ·{" "}
              {entry.supplier.name}
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDate(entry.businessDate)} · {LANDED_COST_BASIS_LABELS[entry.basis]}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Truck}
            title={screen.filtered ? "No landed costs match" : "No landed costs yet"}
            description="Add one when a transporter or clearing agent bills for goods already received."
          />
        }
      />
    </>
  );
}

/** The split of a charge over a receipt's lines: into stock, and to cost of goods sold. */
export function AllocationTable({
  lines,
  totals,
}: {
  lines: readonly LandedCostLineDto[];
  totals: { amountPaisa: number; capitalisedPaisa: number; expensedPaisa: number };
}) {
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y rounded-md border text-sm" aria-label="Allocation">
        {lines.map((line) => (
          <li
            key={line.goodsReceiptItemId}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3"
          >
            <span className="flex min-w-0 flex-1 basis-48 flex-col">
              <span className="font-medium">
                {line.lineNo}. {itemName(line.variant)}
              </span>
              <span className="text-xs text-muted-foreground">
                <Qty value={milliQty(line.qtyMilli)} unit={line.variant.unitCode} /> · value{" "}
                <Money value={paisa(line.valuePaisa)} />
                {line.weightMilli === null ? null : (
                  <>
                    {" "}
                    · <Qty value={milliQty(kgMilliOfWeight(line.weightMilli))} unit="kg" />
                  </>
                )}
              </span>
            </span>
            <span className="flex flex-col items-end text-xs">
              <Money value={paisa(line.amountPaisa)} className="text-sm font-medium" />
              <span className="text-muted-foreground">
                stock <Money value={paisa(line.capitalisedPaisa)} /> · sold{" "}
                <Money value={paisa(line.expensedPaisa)} />
              </span>
            </span>
          </li>
        ))}
      </ul>
      <dl className="grid gap-1 text-sm sm:ml-auto sm:w-80">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Into the cost of stock on hand</dt>
          <dd>
            <Money value={paisa(totals.capitalisedPaisa)} />
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">To cost of goods already sold</dt>
          <dd>
            <Money value={paisa(totals.expensedPaisa)} />
          </dd>
        </div>
        <div className="flex justify-between gap-2 font-semibold">
          <dt>Total</dt>
          <dd>
            <Money value={paisa(totals.amountPaisa)} />
          </dd>
        </div>
      </dl>
    </div>
  );
}

const searchPostedReceipts = async (q: string) =>
  (
    await api.list<GoodsReceiptListItemDto>("/goods-receipts", {
      query: { q: q || undefined, status: "posted", pageSize: 20, sort: "-businessDate" },
    })
  ).data;

/** FIN-01: a charge on a posted receipt, previewed live before it is booked. */
export function LandedCostForm({ receiptId }: { receiptId: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [id] = useState(uuidv7);
  const preset = useQuery({
    queryKey: ["purchasing", "receipts", "detail", receiptId ?? ""],
    queryFn: () => api.get<GoodsReceiptDto>(`/goods-receipts/${receiptId ?? ""}`),
    enabled: Boolean(receiptId),
  });
  const [chosen, setChosen] = useState<GoodsReceiptListItemDto | null>(null);
  const receiptRef = chosen ?? preset.data ?? null;
  const receipt = useQuery({
    queryKey: ["purchasing", "receipts", "detail", receiptRef?.id ?? ""],
    queryFn: () => api.get<GoodsReceiptDto>(`/goods-receipts/${receiptRef?.id ?? ""}`),
    enabled: receiptRef !== null,
  });
  const [supplier, setSupplier] = useState<SupplierRefDto | null>(null);
  const [type, setType] = useState<LandedCostType>("freight");
  const [basis, setBasis] = useState<LandedCostBasis>("value");
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [weights, setWeights] = useState<Record<string, MilliQty | null>>({});
  const [reference, setReference] = useState("");
  const [businessDate, setBusinessDate] = useState(businessDateOf(new Date()));
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const draft: LandedCostDraft = {
    goodsReceiptId: receiptRef?.id ?? "",
    type,
    basis,
    amount,
    weights,
  };
  const body = landedCostBody(draft);
  const preview = useQuery({
    queryKey: keys.preview(body ?? {}),
    queryFn: () => api.post<LandedCostPreviewDto>("/landed-costs/preview", body),
    enabled: body !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const create = useMutation({
    mutationFn: (payload: object) => api.post<LandedCostDto>("/landed-costs", payload),
    onSuccess: async (landed) => {
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: keys.all });
      toast.success("Landed cost booked");
      router.push(route(landed.id));
    },
    onError: (failure) => setProblem(errorMessage(failure)),
  });
  // A missing weight comes back as a field issue: show what it says rather than the summary.
  const previewProblem =
    preview.error instanceof ApiError
      ? preview.error.fieldErrors.map((issue) => issue.message).join(" ") ||
        errorMessage(preview.error)
      : preview.error
        ? "The split could not be worked out"
        : null;
  return (
    <>
      <PageHeader
        title="New landed cost"
        breadcrumbs={[
          { label: "Landed costs", href: "/purchasing/landed-costs" },
          { label: "New" },
        ]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          if (!body) return setProblem("Choose the receipt and enter the amount");
          if (!supplier) return setProblem("Choose who billed it");
          setProblem(null);
          create.mutate({
            id,
            ...body,
            supplierId: supplier.id,
            reference: reference.trim() || null,
            businessDate,
          });
        }}
        dirty={!saved && (receiptRef !== null || amount !== null || supplier !== null)}
        pending={create.isPending}
        submitLabel="Book landed cost"
        onCancel={() => router.back()}
        error={<FormError message={problem} />}
      >
        <FormSection
          title="The charge"
          description="Billed by a transporter or clearing agent set up as a supplier; it goes on their account and is paid like any bill. No VAT is split from it."
        >
          <Field id="landed-receipt" label="Goods receipt" required>
            <EntityPicker<GoodsReceiptListItemDto>
              id="landed-receipt"
              value={receiptRef}
              onChange={(value) => {
                setChosen(value);
                setWeights({});
              }}
              search={searchPostedReceipts}
              getKey={(value) => value.id}
              renderOption={(value) => (
                <span className="flex min-w-0 flex-col">
                  <span className="font-mono">{receiptLabel(value)}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {value.supplier.name} · {formatDate(value.businessDate)}
                  </span>
                </span>
              )}
              renderValue={(value) => `${receiptLabel(value)} · ${value.supplier.name}`}
              placeholder="Search posted receipts"
              queryKey={["landed-costs", "receipts"]}
            />
          </Field>
          <Field id="landed-supplier" label="Billed by" required>
            <EntityPicker<SupplierListItemDto | SupplierRefDto>
              create={CREATE_SUPPLIER}
              id="landed-supplier"
              value={supplier}
              onChange={(value) =>
                setSupplier(value ? { id: value.id, code: value.code, name: value.name } : null)
              }
              search={searchSuppliers}
              getKey={(value) => value.id}
              renderOption={(value) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{value.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{value.code}</span>
                </span>
              )}
              renderValue={(value) => value.name}
              placeholder="Search suppliers"
              queryKey={["procurement", "suppliers", "search"]}
            />
          </Field>
          <Field id="landed-type" label="Charge" required>
            <SelectControl
              id="landed-type"
              value={type}
              onChange={(value) => setType(value as LandedCostType)}
              placeholder="Choose"
              options={LANDED_COST_TYPES.map((value) => ({
                value,
                label: LANDED_COST_TYPE_LABELS[value],
              }))}
            />
          </Field>
          <Field id="landed-amount" label="Amount" required>
            <MoneyInput id="landed-amount" value={amount} onChange={setAmount} />
          </Field>
          <Field id="landed-reference" label="Bill number" hint="Optional">
            <Input
              id="landed-reference"
              value={reference}
              maxLength={80}
              onChange={(event) => setReference(event.target.value)}
            />
          </Field>
          <Field id="landed-date" label="Bill date">
            <Input
              id="landed-date"
              type="date"
              value={businessDate}
              max={businessDateOf(new Date())}
              onChange={(event) =>
                setBusinessDate(event.target.value || businessDateOf(new Date()))
              }
            />
          </Field>
        </FormSection>
        <FormSection title="How it is spread" description={LANDED_COST_BASIS_HINTS[basis]}>
          <Field id="landed-basis" label="Spread" required>
            <SelectControl
              id="landed-basis"
              value={basis}
              onChange={(value) => setBasis(value as LandedCostBasis)}
              placeholder="Choose"
              options={LANDED_COST_BASES.map((value) => ({
                value,
                label: LANDED_COST_BASIS_LABELS[value],
              }))}
            />
          </Field>
          {basis === "weight" && receipt.data ? (
            <fieldset className="flex flex-col gap-2 md:col-span-2">
              <legend className="mb-1 text-sm font-medium">Weight of each line (kg)</legend>
              <p className="text-xs text-muted-foreground">
                Lines weighed for an earlier landed cost keep that weight when left empty.
              </p>
              <ul className="flex flex-col divide-y rounded-md border">
                {receipt.data.lines.map((line) => (
                  <li key={line.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                    <span className="min-w-0 flex-1 basis-48">
                      {line.lineNo}. {itemName(line.variant)}
                    </span>
                    <div className="w-36">
                      <QtyInput
                        aria-label={`Weight of line ${line.lineNo} in kg`}
                        unit="kg"
                        allowsFraction
                        value={weights[line.id] ?? null}
                        onChange={(kg) => setWeights((all) => ({ ...all, [line.id]: kg }))}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </fieldset>
          ) : null}
        </FormSection>
        <FormSection
          title="Split"
          description="The share of units still on hand raises their average cost; the share of units already sold, moved or written off goes to cost of goods sold."
        >
          <div className="md:col-span-2">
            {!body ? (
              <p className="text-sm text-muted-foreground">
                Choose the receipt and enter the amount to see the split.
              </p>
            ) : previewProblem ? (
              <Alert tone="warning" title="Cannot spread it yet">
                {previewProblem}
              </Alert>
            ) : preview.data ? (
              <div aria-busy={preview.isFetching}>
                <AllocationTable lines={preview.data.lines} totals={preview.data} />
              </div>
            ) : (
              <PageSkeleton rows={2} />
            )}
          </div>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** FIN-01: one landed cost and how it was spread. */
export function LandedCostPage({ id }: { id: string }) {
  const landed = useQuery({
    queryKey: keys.one(id),
    queryFn: () => api.get<LandedCostDto>(`/landed-costs/${encodeURIComponent(id)}`),
  });
  const crumbs = [{ label: "Landed costs", href: "/purchasing/landed-costs" }];
  if (landed.isPending || landed.isError)
    return (
      <>
        <PageHeader title="Landed cost" breadcrumbs={crumbs} />
        {landed.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={landed.error} onRetry={() => void landed.refetch()} />
        )}
      </>
    );
  const data = landed.data;
  const facts: { label: string; value: ReactNode }[] = [
    {
      label: "Receipt",
      value: (
        <Link
          href={`/purchasing/receipts/${data.goodsReceipt.id}`}
          className="font-mono hover:underline"
        >
          {receiptLabel(data.goodsReceipt)}
        </Link>
      ),
    },
    {
      label: "Billed by",
      value: (
        <Link href={`/suppliers/${data.supplier.id}`} className="hover:underline">
          {data.supplier.name}
        </Link>
      ),
    },
    { label: "Date", value: formatDate(data.businessDate) },
    { label: "Amount", value: <Money value={paisa(data.amountPaisa)} className="font-medium" /> },
  ];
  return (
    <DocumentPage
      title={`${LANDED_COST_TYPE_LABELS[data.type]} on ${receiptLabel(data.goodsReceipt)}`}
      breadcrumbs={[...crumbs, { label: receiptLabel(data.goodsReceipt) }]}
      facts={facts}
      tabs={[
        {
          value: "split",
          label: "Split",
          content: (
            <div className="flex flex-col gap-3 text-sm">
              <p className="text-muted-foreground">
                {LANDED_COST_BASIS_LABELS[data.basis]} · {data.branch.name}
                {data.reference ? ` · bill ${data.reference}` : ""} · booked{" "}
                {formatDateTime(data.createdAt)} by {data.createdBy.name}
              </p>
              <AllocationTable lines={data.lines} totals={data} />
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "landed_cost", entityId: data.id }}
    />
  );
}

/** The landed costs on one receipt, for its page. */
export function ReceiptLandedCosts({ receiptId }: { receiptId: string }) {
  const { can } = useSession();
  const landed = useQuery({
    queryKey: keys.list({ goodsReceiptId: receiptId }),
    queryFn: () =>
      api.list<LandedCostDto>("/landed-costs", {
        query: { goodsReceiptId: receiptId, pageSize: 100 },
      }),
    enabled: can("landed_cost.manage"),
  });
  const rows = landed.data?.data ?? [];
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="receipt-landed" className="flex flex-col gap-2">
      <h2 id="receipt-landed" className="text-sm font-medium">
        Landed costs added later
      </h2>
      <ul className="flex flex-col divide-y rounded-md border text-sm">
        {rows.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
            <Link href={route(entry.id)} className="font-medium hover:underline">
              {LANDED_COST_TYPE_LABELS[entry.type]}
            </Link>
            <span className="text-muted-foreground">
              {entry.supplier.name} · {formatDate(entry.businessDate)}
            </span>
            <Money value={paisa(entry.amountPaisa)} className="ml-auto font-medium" />
          </li>
        ))}
      </ul>
    </section>
  );
}
