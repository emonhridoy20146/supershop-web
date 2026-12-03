"use client";

import {
  addPaisa,
  businessDateOf,
  milliQty,
  paisa,
  uuidv7,
  type BusinessDto,
  type ConsignmentLineDto,
  type ConsignmentPendingDto,
  type ConsignmentSettlementDto,
  type ConsignmentStockRowDto,
  type Paisa,
} from "@supershop/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { HandCoins, PackageOpen, Printer, Receipt } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money, Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { itemName } from "@/features/inventory/stock-list";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { procurementKeys, useActiveSuppliers, useProcurementMutation } from "./api";

export const settlementRoute = (id: string) => `/purchasing/consignment/settlements/${id}`;

/** "1 Nov 2026 – 30 Nov 2026", or "up to 30 Nov 2026" for a first settlement. */
export function settlementPeriod(from: string | null, to: string): string {
  return from ? `${formatDate(from)} – ${formatDate(to)}` : `Up to ${formatDate(to)}`;
}

/** The consignment suppliers, for the pickers on this screen. */
function useConsignmentSuppliers() {
  const suppliers = useActiveSuppliers();
  return {
    ...suppliers,
    data: suppliers.data?.filter((supplier) => supplier.isConsignment === true),
  };
}

/** SRM-09: consignment goods — what is held, what was sold and is owed, and the settlements. */
export function ConsignmentScreen() {
  const { activeBranch, me } = useSession();
  const suppliers = useConsignmentSuppliers();
  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const branchOptions = me.branches.map((branch) => ({
    value: branch.id,
    label: `${branch.code} · ${branch.name}`,
  }));
  const supplierOptions = (suppliers.data ?? []).map((supplier) => ({
    value: supplier.id,
    label: supplier.name,
  }));
  return (
    <>
      <PageHeader
        title="Consignment"
        description="Goods suppliers leave with us until they sell. What is sold is settled into the supplier's account and paid as usual."
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <Field id="consignment-supplier" label="Supplier" className="min-w-0">
          <SelectControl
            id="consignment-supplier"
            value={supplierId}
            onChange={setSupplierId}
            placeholder={suppliers.isPending ? "Loading…" : "Every consignment supplier"}
            noneLabel="Every consignment supplier"
            options={supplierOptions}
          />
        </Field>
        <Field id="consignment-branch" label="Branch" className="min-w-0">
          <SelectControl
            id="consignment-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder="Every branch"
            noneLabel="Every branch"
            options={branchOptions}
          />
        </Field>
      </div>
      {suppliers.isSuccess && supplierOptions.length === 0 ? (
        <EmptyState
          icon={PackageOpen}
          title="No consignment suppliers"
          description="Mark a supplier “Supplies on consignment” on its page; its receipts then stay its goods until sold."
        />
      ) : (
        <Tabs defaultValue="pending" className="min-w-0">
          <TabsList>
            <TabsTrigger value="pending">To settle</TabsTrigger>
            <TabsTrigger value="stock">Stock held</TabsTrigger>
            <TabsTrigger value="settlements">Settlements</TabsTrigger>
          </TabsList>
          <TabsContent value="pending">
            <PendingTab supplierId={supplierId} branchId={branchId} />
          </TabsContent>
          <TabsContent value="stock">
            <StockTab supplierId={supplierId} branchId={branchId} />
          </TabsContent>
          <TabsContent value="settlements">
            <SettlementsTab supplierId={supplierId} branchId={branchId} />
          </TabsContent>
        </Tabs>
      )}
    </>
  );
}

/** Sold units per product at the batch cost: the lines of a pending or done settlement. */
export function ConsignmentLines({
  lines,
  totalPaisa,
}: {
  lines: readonly ConsignmentLineDto[];
  totalPaisa: number;
}) {
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y rounded-md border text-sm" aria-label="Sold goods">
        {lines.map((line) => (
          <li key={line.variant.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
            <span className="flex min-w-0 flex-1 basis-48 flex-col">
              <span className="font-medium">{itemName(line.variant)}</span>
              <span className="font-mono text-xs text-muted-foreground">{line.variant.sku}</span>
            </span>
            <span className="flex flex-col items-end tabular-nums">
              <span>
                <Qty value={milliQty(line.soldMilli)} unit={line.variant.unitCode} /> ×{" "}
                <Money value={paisa(line.costPaisa)} />
              </span>
              {line.lostMilli ? (
                <span className="text-xs text-muted-foreground">
                  incl. <Qty value={milliQty(line.lostMilli)} unit={line.variant.unitCode} /> lost
                  {line.supplierBornePaisa ? (
                    <>
                      , <Money value={paisa(line.supplierBornePaisa)} /> borne by the supplier
                    </>
                  ) : null}
                </span>
              ) : null}
            </span>
            <Money value={paisa(line.amountPaisa)} className="w-28 text-right font-medium" />
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-end gap-2 text-sm">
        <span className="text-muted-foreground">
          {lines.length} product{lines.length === 1 ? "" : "s"} · owed
        </span>
        <Money value={paisa(totalPaisa)} className="text-base font-semibold" />
      </p>
    </div>
  );
}

function PendingTab({ supplierId, branchId }: { supplierId: string; branchId: string }) {
  const { can } = useSession();
  const router = useRouter();
  const today = businessDateOf(new Date());
  const [through, setThrough] = useState(today);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState("");
  const [id, setId] = useState(uuidv7);
  /** D-159 (Q-SRM2): the supplier's Mushak-6.3 for what is settled, when they give one. */
  const [withInvoice, setWithInvoice] = useState(false);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [invoiceVat, setInvoiceVat] = useState<Paisa | null>(null);
  const [invoiceBin, setInvoiceBin] = useState("");
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const mutation = useProcurementMutation<ConsignmentSettlementDto>();
  const ready = supplierId !== "" && branchId !== "";
  const pending = useQuery({
    queryKey: ["procurement", "consignment", "pending", supplierId, branchId, through],
    queryFn: () =>
      api.get<ConsignmentPendingDto>("/consignment/pending", {
        query: { supplierId, branchId, through },
      }),
    enabled: ready,
  });
  if (!ready)
    return (
      <EmptyState
        icon={HandCoins}
        title="Choose a supplier and a branch"
        description="A settlement covers one supplier's goods sold at one branch."
      />
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field id="consignment-through" label="Settle up to">
          <Input
            id="consignment-through"
            type="date"
            value={through}
            max={today}
            onChange={(event) => setThrough(event.target.value || today)}
            className="w-44"
          />
        </Field>
        {can("consignment.settle") && pending.data && pending.data.amountPaisa > 0 ? (
          <Button onClick={() => setConfirming(true)}>
            <Receipt aria-hidden />
            Settle
          </Button>
        ) : null}
      </div>
      {pending.isPending ? (
        <PageSkeleton rows={3} />
      ) : pending.isError ? (
        <ErrorState error={pending.error} onRetry={() => void pending.refetch()} />
      ) : pending.data.lines.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="Nothing to settle"
          description={`Nothing of ${pending.data.supplier.name}'s was sold at ${pending.data.branch.name} ${pending.data.periodFrom ? `since ${formatDate(pending.data.periodFrom)}` : "yet"}.`}
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Sold {settlementPeriod(pending.data.periodFrom, pending.data.periodTo).toLowerCase()},
            net of sales returns, shrinkage included, at the cost of the batches used.
          </p>
          <ConsignmentLines lines={pending.data.lines} totalPaisa={pending.data.amountPaisa} />
        </>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Settle these sales?"
        description={
          pending.data ? (
            <>
              <Money value={paisa(pending.data.amountPaisa)} /> becomes payable to{" "}
              {pending.data.supplier.name} for goods sold up to {formatDate(pending.data.periodTo)}.
              It is paid like any bill.
            </>
          ) : undefined
        }
        confirmLabel="Settle"
        pending={mutation.isPending}
        onConfirm={() => {
          if (withInvoice && (!invoiceNo.trim() || !invoiceDate || invoiceVat === null)) {
            setInvoiceError("Enter the Mushak-6.3 number, date and VAT");
            return;
          }
          setInvoiceError(null);
          mutation.mutate(
            {
              method: "post",
              path: "/consignment/settlements",
              body: {
                id,
                supplierId,
                branchId,
                periodTo: through,
                note: note.trim() || null,
                mushak: withInvoice
                  ? {
                      no: invoiceNo.trim(),
                      date: invoiceDate,
                      vatPaisa: invoiceVat,
                      bin: invoiceBin.trim() || null,
                    }
                  : null,
              },
            },
            {
              onSuccess: (settlement) => {
                toast.success(`Settlement ${settlement.number} made`);
                setConfirming(false);
                setId(uuidv7());
                router.push(settlementRoute(settlement.id));
              },
              onError: (failure) => setInvoiceError(errorMessage(failure)),
            },
          );
        }}
      >
        <SwitchRow
          id="consignment-invoice"
          label="The supplier gave a VAT invoice (Mushak-6.3)"
          description="Its VAT is input VAT when the supplier has a BIN; otherwise it is part of the cost."
          checked={withInvoice}
          onCheckedChange={setWithInvoice}
        />
        {withInvoice ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="consignment-invoice-no" label="Mushak-6.3 number" required>
              <Input
                id="consignment-invoice-no"
                value={invoiceNo}
                maxLength={40}
                autoComplete="off"
                onChange={(event) => setInvoiceNo(event.target.value)}
              />
            </Field>
            <Field id="consignment-invoice-date" label="Dated" required>
              <Input
                id="consignment-invoice-date"
                type="date"
                value={invoiceDate}
                max={today}
                onChange={(event) => setInvoiceDate(event.target.value)}
              />
            </Field>
            <Field id="consignment-invoice-vat" label="VAT on it" required>
              <MoneyInput
                id="consignment-invoice-vat"
                value={invoiceVat}
                onChange={setInvoiceVat}
              />
            </Field>
            <Field id="consignment-invoice-bin" label="BIN on it" hint="Empty: the supplier's BIN">
              <Input
                id="consignment-invoice-bin"
                value={invoiceBin}
                maxLength={13}
                inputMode="numeric"
                onChange={(event) => setInvoiceBin(event.target.value)}
              />
            </Field>
          </div>
        ) : null}
        {invoiceError ? <FormError message={invoiceError} /> : null}
        <Field id="consignment-note" label="Note" hint="Optional; printed on the statement">
          <Textarea
            id="consignment-note"
            value={note}
            maxLength={500}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}

function StockTab({ supplierId, branchId }: { supplierId: string; branchId: string }) {
  const query = { ...(supplierId ? { supplierId } : {}), ...(branchId ? { branchId } : {}) };
  const stock = useQuery({
    queryKey: ["procurement", "consignment", "stock", query],
    queryFn: () => api.get<ConsignmentStockRowDto[]>("/consignment/stock", { query }),
  });
  if (stock.isPending) return <PageSkeleton rows={4} />;
  if (stock.isError) return <ErrorState error={stock.error} onRetry={() => void stock.refetch()} />;
  if (stock.data.length === 0)
    return (
      <EmptyState
        icon={PackageOpen}
        title="No consignment goods held"
        description="Receipts from a consignment supplier add to this; sales and returns take from it."
      />
    );
  const total = stock.data.reduce((sum, row) => addPaisa(sum, paisa(row.valuePaisa)), paisa(0));
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y rounded-md border text-sm" aria-label="Goods held">
        {stock.data.map((row) => (
          <li
            key={`${row.supplier.id}-${row.branch.id}-${row.variant.id}`}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3"
          >
            <span className="flex min-w-0 flex-1 basis-48 flex-col">
              <span className="font-medium">{itemName(row.variant)}</span>
              <span className="text-xs text-muted-foreground">
                {row.supplier.name} · {row.branch.code}
              </span>
            </span>
            <Qty value={milliQty(row.onHandMilli)} unit={row.variant.unitCode} />
            <Money value={paisa(row.valuePaisa)} className="w-28 text-right font-medium" />
          </li>
        ))}
      </ul>
      <p className="flex items-baseline justify-end gap-2 text-sm">
        <span className="text-muted-foreground">Held at cost (the suppliers&apos;)</span>
        <Money value={total} className="text-base font-semibold" />
      </p>
    </div>
  );
}

function SettlementsTab({ supplierId, branchId }: { supplierId: string; branchId: string }) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState("-periodTo");
  const [range, setRange] = useState({ from: "", to: "" });
  const query = {
    page,
    pageSize,
    sort,
    ...(supplierId ? { supplierId } : {}),
    ...(branchId ? { branchId } : {}),
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
  };
  const settlements = useQuery({
    queryKey: [...procurementKeys.all, "consignment-settlements", query],
    queryFn: () => api.list<ConsignmentSettlementDto>("/consignment/settlements", { query }),
    placeholderData: keepPreviousData,
  });
  const columns: ColumnDef<ConsignmentSettlementDto>[] = [
    {
      id: "number",
      header: "Settlement",
      cell: ({ row }) => (
        <Link
          href={settlementRoute(row.original.id)}
          className="font-mono font-medium hover:underline"
        >
          {row.original.number}
        </Link>
      ),
      meta: { label: "Settlement", sortField: "number", csv: (entry) => entry.number },
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => row.original.supplier.name,
      meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.code,
      meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch.code },
    },
    {
      id: "period",
      header: "Period",
      cell: ({ row }) => settlementPeriod(row.original.periodFrom, row.original.periodTo),
      meta: {
        label: "Period",
        sortField: "periodTo",
        csv: (entry) => `${entry.periodFrom} to ${entry.periodTo}`,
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
    <DataTable
      screen="purchasing.consignment-settlements"
      rows={settlements.data?.data}
      total={settlements.data?.meta.total}
      loading={settlements.isPending}
      error={settlements.error}
      onRetry={() => void settlements.refetch()}
      page={page}
      pageSize={pageSize}
      sort={sort}
      onPageChange={setPage}
      onPageSizeChange={(size) => {
        setPageSize(size);
        setPage(1);
      }}
      onSortChange={setSort}
      columns={columns}
      getRowId={(entry) => entry.id}
      onOpen={(entry) => router.push(settlementRoute(entry.id))}
      caption="Consignment settlements"
      exportName="consignment-settlements"
      toolbar={
        <FilterBar
          dateRange={{
            from: range.from,
            to: range.to,
            onChange: (next) => {
              setRange(next);
              setPage(1);
            },
          }}
          activeCount={range.from || range.to ? 1 : 0}
          onClear={() => setRange({ from: "", to: "" })}
        />
      }
      renderCard={(entry) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono font-medium">{entry.number}</span>
            <Money value={paisa(entry.amountPaisa)} className="font-medium" />
          </div>
          <span className="text-sm">
            {entry.supplier.name} · {entry.branch.code}
          </span>
          <span className="text-sm text-muted-foreground">
            {settlementPeriod(entry.periodFrom, entry.periodTo)}
          </span>
        </div>
      )}
      empty={
        <EmptyState
          icon={Receipt}
          title="No settlements yet"
          description="Settle what was sold from the “To settle” tab."
        />
      }
    />
  );
}

/** SRM-09: one settlement — the goods sold, the amount now payable, printable for the supplier. */
export function SettlementPage({ id }: { id: string }) {
  const { can, me } = useSession();
  const settlement = useQuery({
    queryKey: [...procurementKeys.all, "consignment-settlement", id],
    queryFn: () =>
      api.get<ConsignmentSettlementDto>(`/consignment/settlements/${encodeURIComponent(id)}`),
  });
  const business = useQuery({
    queryKey: ["business"],
    queryFn: () => api.get<BusinessDto>("/business"),
    enabled: can("business.view"),
  });
  const crumbs = [{ label: "Consignment", href: "/purchasing/consignment" }];
  if (settlement.isPending || settlement.isError)
    return (
      <>
        <PageHeader title="Consignment settlement" breadcrumbs={crumbs} />
        {settlement.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={settlement.error} onRetry={() => void settlement.refetch()} />
        )}
      </>
    );
  const data = settlement.data;
  const issuer = business.data;
  const facts: { label: string; value: ReactNode }[] = [
    {
      label: "Supplier",
      value: (
        <Link href={`/suppliers/${data.supplier.id}`} className="hover:underline">
          {data.supplier.name}
        </Link>
      ),
    },
    { label: "Branch", value: data.branch.code },
    { label: "Period", value: settlementPeriod(data.periodFrom, data.periodTo) },
    { label: "Amount", value: <Money value={paisa(data.amountPaisa)} className="font-medium" /> },
    ...(data.supplierBornePaisa
      ? [
          {
            label: "Losses borne by the supplier",
            value: <Money value={paisa(data.supplierBornePaisa)} />,
          },
        ]
      : []),
    ...(data.mushak
      ? [
          {
            label: "Mushak-6.3",
            value: (
              <span>
                {data.mushak.no} of {formatDate(data.mushak.date)} · VAT{" "}
                <Money value={paisa(data.mushak.vatPaisa)} />
                {data.mushak.vatClaimable ? " (input VAT)" : " (part of the cost)"}
              </span>
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        facts={facts}
        primaryAction={
          <Button variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden />
            Print
          </Button>
        }
        tabs={[
          {
            value: "lines",
            label: `Sold (${data.lines.length})`,
            content: (
              <div className="flex flex-col gap-3 text-sm">
                <p className="text-muted-foreground">
                  Made {formatDateTime(data.createdAt)} by {data.createdBy.name}. The amount is now
                  in {data.supplier.name}&apos;s account and is paid like any bill.
                </p>
                {data.note ? <p>Note: {data.note}</p> : null}
                <ConsignmentLines lines={data.lines} totalPaisa={data.amountPaisa} />
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "consignment_settlement", entityId: data.id }}
      />
      <PrintRoot page="A4" margin="14mm">
        <div className="flex flex-col gap-4 bg-paper text-[10pt] text-ink">
          <div className="flex flex-col">
            <span className="text-[13pt] font-semibold">
              {issuer?.legalName ?? issuer?.name ?? me.business.name}
            </span>
            {issuer?.address ? <span>{issuer.address}</span> : null}
          </div>
          <h1 className="text-center text-[15pt] font-bold">Consignment settlement</h1>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
            <div className="flex gap-1">
              <dt>Number:</dt>
              <dd className="font-semibold">{data.number}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Period:</dt>
              <dd>{settlementPeriod(data.periodFrom, data.periodTo)}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Supplier:</dt>
              <dd>
                {data.supplier.name} ({data.supplier.code})
              </dd>
            </div>
            <div className="flex gap-1">
              <dt>Branch:</dt>
              <dd>{data.branch.name}</dd>
            </div>
          </dl>
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-ink text-left">
                <th className="py-1">Product</th>
                <th className="py-1 text-right">Sold</th>
                <th className="py-1 text-right">Cost</th>
                <th className="py-1 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.lines.map((line) => (
                <tr key={line.variant.id} className="border-b border-ink/30">
                  <td className="py-1">
                    {itemName(line.variant)} ({line.variant.sku})
                  </td>
                  <td className="py-1 text-right">
                    <Qty value={milliQty(line.soldMilli)} unit={line.variant.unitCode} />
                  </td>
                  <td className="py-1 text-right">
                    <Money value={paisa(line.costPaisa)} className="text-inherit" />
                  </td>
                  <td className="py-1 text-right">
                    <Money value={paisa(line.amountPaisa)} className="text-inherit" />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="py-1 text-right font-semibold">
                  Payable to you
                </td>
                <td className="py-1 text-right font-semibold">
                  <Money value={paisa(data.amountPaisa)} className="text-inherit" />
                </td>
              </tr>
            </tfoot>
          </table>
          {data.supplierBornePaisa ? (
            <p>
              Losses borne by the supplier, not billed:{" "}
              <Money value={paisa(data.supplierBornePaisa)} className="text-inherit" />
            </p>
          ) : null}
          {data.mushak ? (
            <p>
              Supplier&apos;s VAT invoice (Mushak-6.3) {data.mushak.no} of{" "}
              {formatDate(data.mushak.date)}
              {data.mushak.bin ? `, BIN ${data.mushak.bin}` : ""}: VAT{" "}
              <Money value={paisa(data.mushak.vatPaisa)} className="text-inherit" />
            </p>
          ) : null}
          {data.note ? <p>{data.note}</p> : null}
          <div className="mt-12 flex justify-between text-[9pt]">
            <span className="border-t border-ink pt-1">Prepared by {data.createdBy.name}</span>
            <span className="border-t border-ink pt-1">Accepted by the supplier</span>
          </div>
        </div>
      </PrintRoot>
    </>
  );
}
