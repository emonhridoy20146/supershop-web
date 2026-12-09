"use client";

import {
  paisa,
  type PurchaseRegisterRowDto,
  type SalesRegisterRowDto,
  type VatRegisterTotalsDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { FileSpreadsheet, FileText, ScrollText } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import { currentMonth, monthDates, rateLabel, vatKeys } from "./api";
import { registerDocumentHref, registerRowNote } from "./register-model";

/** The register's totals, which the list adds to its paging meta. */
export function registerTotals(meta: object | undefined): VatRegisterTotalsDto | null {
  if (!meta || !("totals" in meta)) return null;
  const totals: unknown = (meta as Record<string, unknown>).totals;
  if (
    typeof totals === "object" &&
    totals !== null &&
    "taxablePaisa" in totals &&
    "vatPaisa" in totals &&
    "totalPaisa" in totals
  ) {
    return totals as VatRegisterTotalsDto;
  }
  return null;
}

/** A register always covers a period: an emptied date falls back to this month's. */
export function registerRange(from: string, to: string): { from: string; to: string } {
  const month = monthDates(currentMonth());
  return { from: from || month.from, to: to || month.to };
}

const money = (value: number) => <Money value={paisa(value)} />;

const amountColumns = <
  T extends { taxablePaisa: number; vatPaisa: number; totalPaisa: number },
>(): ColumnDef<T>[] => [
  {
    id: "taxable",
    header: "Value (no VAT)",
    cell: ({ row }) => money(row.original.taxablePaisa),
    meta: { label: "Value (no VAT)", align: "right", csv: (row) => row.taxablePaisa },
  },
  {
    id: "vat",
    header: "VAT",
    cell: ({ row }) => money(row.original.vatPaisa),
    meta: { label: "VAT", align: "right", csv: (row) => row.vatPaisa },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => money(row.original.totalPaisa),
    meta: { label: "Total", align: "right", csv: (row) => row.totalPaisa },
  },
];

function RowNote({ row }: { row: SalesRegisterRowDto }) {
  const note = registerRowNote(row);
  if (!note) return null;
  return <Badge tone={row.kind === "return" ? "warning" : "info"}>{note}</Badge>;
}

const salesColumns: ColumnDef<SalesRegisterRowDto>[] = [
  {
    id: "date",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.businessDate)}</span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (row) => row.businessDate },
  },
  {
    id: "document",
    header: "Invoice",
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-1">
        <Link href={registerDocumentHref(row.original)} className="font-mono hover:underline">
          {row.original.documentNumber}
        </Link>
        <RowNote row={row.original} />
      </span>
    ),
    meta: {
      label: "Invoice",
      csv: (row) => {
        const note = registerRowNote(row);
        return note ? `${row.documentNumber} (${note.toLowerCase()})` : row.documentNumber;
      },
    },
  },
  {
    id: "original",
    header: "Against",
    cell: ({ row }) => (
      <span className="font-mono text-sm">{row.original.originalInvoiceNo ?? "—"}</span>
    ),
    meta: { label: "Against", lowPriority: true, csv: (row) => row.originalInvoiceNo ?? "" },
  },
  {
    id: "buyer",
    header: "Buyer",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.buyerName ?? "Walk-in"}</span>
        {row.original.buyerBin ? (
          <span className="font-mono text-xs text-muted-foreground">
            BIN {row.original.buyerBin}
          </span>
        ) : null}
      </span>
    ),
    meta: {
      label: "Buyer",
      csv: (row) => `${row.buyerName ?? ""}${row.buyerBin ? ` BIN ${row.buyerBin}` : ""}`,
    },
  },
  {
    id: "rate",
    header: "Rate",
    cell: ({ row }) => (row.original.exempt ? "Exempt" : rateLabel(row.original.vatRateBp)),
    meta: { label: "Rate", csv: (row) => (row.exempt ? "exempt" : rateLabel(row.vatRateBp)) },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.code },
  },
  ...amountColumns<SalesRegisterRowDto>(),
];

const purchaseColumns: ColumnDef<PurchaseRegisterRowDto>[] = [
  {
    id: "date",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.businessDate)}</span>
    ),
    meta: { label: "Date", sortField: "businessDate", csv: (row) => row.businessDate },
  },
  {
    id: "document",
    header: "Document",
    cell: ({ row }) => (
      <span className="flex flex-wrap items-center gap-1">
        <Link
          href={
            row.original.kind === "receipt"
              ? `/purchasing/receipts/${row.original.documentId}`
              : `/purchasing/returns/${row.original.documentId}`
          }
          className="font-mono hover:underline"
        >
          {row.original.documentNumber ?? "—"}
        </Link>
        {row.original.kind === "return" ? <Badge tone="warning">Return</Badge> : null}
      </span>
    ),
    meta: {
      label: "Document",
      csv: (row) => `${row.documentNumber ?? ""}${row.kind === "return" ? " (return)" : ""}`,
    },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.supplier.name}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.supplierBin ? `BIN ${row.original.supplierBin}` : "No BIN"}
        </span>
      </span>
    ),
    meta: {
      label: "Supplier",
      csv: (row) => `${row.supplier.name}${row.supplierBin ? ` BIN ${row.supplierBin}` : ""}`,
    },
  },
  {
    id: "invoice",
    header: "Supplier invoice",
    cell: ({ row }) => (
      <span className="flex flex-col text-sm">
        <span>{row.original.supplierInvoiceNo ?? "—"}</span>
        {row.original.mushakNo ? (
          <span className="text-xs text-muted-foreground">
            Mushak {row.original.mushakNo}
            {row.original.mushakDate ? `, ${formatDate(row.original.mushakDate)}` : ""}
          </span>
        ) : null}
      </span>
    ),
    meta: {
      label: "Supplier invoice",
      lowPriority: true,
      csv: (row) =>
        [row.supplierInvoiceNo, row.mushakNo ? `Mushak ${row.mushakNo}` : null, row.mushakDate]
          .filter(Boolean)
          .join(" "),
    },
  },
  {
    id: "claim",
    header: "Input VAT",
    cell: ({ row }) =>
      row.original.vatPaisa === 0 ? (
        "—"
      ) : row.original.vatClaimable ? (
        <Badge tone="success">Claimed</Badge>
      ) : (
        <Badge tone="neutral">Not claimable</Badge>
      ),
    meta: { label: "Input VAT", csv: (row) => (row.vatClaimable ? "claimed" : "not claimable") },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", lowPriority: true, csv: (row) => row.branch.code },
  },
  ...amountColumns<PurchaseRegisterRowDto>(),
];

const COPY = {
  sales: {
    title: "Sales register",
    description:
      "Every sale and sale return by VAT rate (Mushak 6.2 style). Returns are negative and name the invoice they reduce.",
    path: "/vat/sales-register",
    empty: "No sales or returns in this period.",
  },
  purchase: {
    title: "Purchase register",
    description:
      "Every posted goods receipt and purchase return (Mushak 6.1 style), with the supplier's BIN and whether the input VAT is claimed.",
    path: "/vat/purchase-register",
    empty: "No goods receipts or purchase returns in this period.",
  },
} as const;

function Register<T>({
  kind,
  columns,
  rowId,
  card,
}: {
  kind: "sales" | "purchase";
  columns: ColumnDef<T>[];
  rowId: (row: T) => string;
  card: (row: T) => ReactNode;
}) {
  const { can, me } = useSession();
  const copy = COPY[kind];
  const month = monthDates(currentMonth());
  const [downloading, setDownloading] = useState(false);
  const screen = useListScreen<T>({
    screen: `vat.${kind}`,
    path: copy.path,
    queryKey: (query) => vatKeys.register(kind, query),
    sort: "businessDate",
    filters: { from: month.from, to: month.to, branchId: "" },
  });
  const { state, update } = screen;
  const totals = registerTotals(screen.result.data?.meta);
  const range = registerRange(state.filters.from ?? "", state.filters.to ?? "");
  const download = async (format: "csv" | "xlsx") => {
    setDownloading(true);
    try {
      const { blob, fileName } = await api.download(
        `${copy.path}/export`,
        `${kind}-register-${range.from}-${range.to}.${format}`,
        {
          query: {
            from: range.from,
            to: range.to,
            format,
            ...(state.filters.branchId ? { branchId: state.filters.branchId } : {}),
          },
        },
      );
      saveBlob(fileName, blob);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDownloading(false);
    }
  };
  return (
    <>
      <PageHeader
        title={copy.title}
        description={copy.description}
        actions={
          can("vat.export")
            ? [
                {
                  label: "Download Excel",
                  icon: FileSpreadsheet,
                  disabled: downloading,
                  onSelect: () => void download("xlsx"),
                },
                {
                  label: "Download CSV",
                  icon: FileText,
                  disabled: downloading,
                  onSelect: () => void download("csv"),
                },
              ]
            : []
        }
      />
      <div className="flex flex-col gap-4">
        {totals ? (
          <dl
            className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-3"
            aria-label="Totals for the period"
          >
            {[
              ["Value without VAT", totals.taxablePaisa],
              ["VAT", totals.vatPaisa],
              ["Total", totals.totalPaisa],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold">
                  <Money value={paisa(Number(value))} />
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <DataTable
          {...screen.tableProps}
          columns={columns}
          getRowId={rowId}
          caption={copy.title}
          exportName={`${kind}-register`}
          toolbar={
            <FilterBar
              dateRange={{
                from: state.filters.from ?? "",
                to: state.filters.to ?? "",
                onChange: ({ from, to }) => update(registerRange(from, to)),
              }}
              filters={[
                {
                  key: "branchId",
                  label: "Branch",
                  value: state.filters.branchId || "any",
                  options: [
                    { value: "any", label: "Every branch" },
                    ...me.branches.map((branch) => ({
                      value: branch.id,
                      label: `${branch.code} · ${branch.name}`,
                    })),
                  ],
                  onChange: (value) => update({ branchId: value === "any" ? "" : value }),
                },
              ]}
              activeCount={screen.activeCount}
              onClear={screen.clearFilters}
              extra={screen.savedViews}
            />
          }
          renderCard={card}
          empty={
            <EmptyState icon={ScrollText} title="Nothing in this period" description={copy.empty} />
          }
        />
      </div>
    </>
  );
}

export function SalesRegister() {
  return (
    <Register<SalesRegisterRowDto>
      kind="sales"
      columns={salesColumns}
      rowId={(row) => `${row.kind}:${row.documentId}:${row.vatRateBp}:${row.exempt ? "x" : ""}`}
      card={(row) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="flex items-center gap-1 font-mono font-medium">
              {row.documentNumber}
              {row.kind === "return" ? <Badge tone="warning">Return</Badge> : null}
            </span>
            <Money value={paisa(row.totalPaisa)} className="font-medium" />
          </div>
          <span className="text-sm">
            {row.buyerName ?? "Walk-in"} · {row.exempt ? "Exempt" : rateLabel(row.vatRateBp)}
          </span>
          <span className="flex justify-between gap-2 text-sm text-muted-foreground">
            <span>{formatDate(row.businessDate)}</span>
            <span>
              VAT <Money value={paisa(row.vatPaisa)} />
            </span>
          </span>
        </div>
      )}
    />
  );
}

export function PurchaseRegister() {
  return (
    <Register<PurchaseRegisterRowDto>
      kind="purchase"
      columns={purchaseColumns}
      rowId={(row) => `${row.kind}:${row.documentId}`}
      card={(row) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="flex items-center gap-1 font-mono font-medium">
              {row.documentNumber ?? "—"}
              {row.kind === "return" ? <Badge tone="warning">Return</Badge> : null}
            </span>
            <Money value={paisa(row.totalPaisa)} className="font-medium" />
          </div>
          <span className="text-sm">
            {row.supplier.name} · {row.supplierBin ? `BIN ${row.supplierBin}` : "no BIN"}
          </span>
          <span className="flex justify-between gap-2 text-sm text-muted-foreground">
            <span>{formatDate(row.businessDate)}</span>
            <span>
              VAT <Money value={paisa(row.vatPaisa)} />
              {row.vatPaisa > 0 && !row.vatClaimable ? " · not claimable" : ""}
            </span>
          </span>
        </div>
      )}
    />
  );
}
