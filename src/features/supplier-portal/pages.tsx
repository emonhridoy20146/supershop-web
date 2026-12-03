"use client";

import {
  businessDateOf,
  formatQty,
  milliQty,
  paisa,
  PORTAL_PURCHASE_ORDER_STATUSES,
  PURCHASE_RETURN_REASON_LABELS,
  SUPPLIER_PAYMENT_METHOD_LABELS,
  type PortalGoodsReceiptDto,
  type PortalGoodsReceiptListItemDto,
  type PortalLedgerDto,
  type PortalPaymentDto,
  type PortalProductDto,
  type PortalPurchaseOrderDto,
  type PortalPurchaseOrderListItemDto,
  type PortalPurchaseReturnDto,
  type PortalPurchaseReturnListItemDto,
} from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  FileText,
  PackageSearch,
  ReceiptText,
  Undo2,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import {
  billOpen,
  lastDays,
  NO_BRANCH,
  PORTAL_LEDGER_TYPES,
  PORTAL_ORDER_STATUS,
  PORTAL_PAGE_SIZE,
  usePortalDashboard,
  usePortalDocument,
  usePortalList,
} from "./api";
import { PortalOrderAnswer } from "./collaboration";

export function Title({
  title,
  description,
  back,
}: {
  title: string;
  description?: string;
  back?: { href: string; label: string };
}) {
  return (
    <div className="flex flex-col gap-1">
      {back ? (
        <Link
          href={back.href}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:underline"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      ) : null}
      <h1 className="text-2xl font-semibold break-words">{title}</h1>
      {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
    </div>
  );
}

export interface Column<T> {
  readonly header: string;
  readonly cell: (row: T) => ReactNode;
  readonly align?: "right";
}

/** A list as a table from 768 px and as cards below, with paging and all four states. */
export function PortalList<T>({
  caption,
  query,
  page,
  onPage,
  columns,
  card,
  href,
  empty,
}: {
  caption: string;
  query: ReturnType<typeof usePortalList<T>>;
  page: number;
  onPage: (page: number) => void;
  columns: readonly Column<T>[];
  card: (row: T) => ReactNode;
  href: (row: T) => string | null;
  empty: { icon: typeof ClipboardList; title: string; description: string };
}) {
  if (query.isPending) return <PageSkeleton rows={5} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const rows = query.data.data;
  if (rows.length === 0)
    return <EmptyState icon={empty.icon} title={empty.title} description={empty.description} />;
  const pages = Math.max(1, Math.ceil(query.data.meta.total / PORTAL_PAGE_SIZE));
  return (
    <div className="flex flex-col gap-3">
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              {columns.map((column) => (
                <th
                  key={column.header}
                  scope="col"
                  className={`px-4 py-2 font-medium ${column.align === "right" ? "text-right" : ""}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-b last:border-0">
                {columns.map((column, at) => {
                  const link = at === 0 ? href(row) : null;
                  return (
                    <td
                      key={column.header}
                      className={`px-4 py-2 ${column.align === "right" ? "text-right tabular-nums" : ""}`}
                    >
                      {link ? (
                        <Link href={link} className="font-medium hover:underline">
                          {column.cell(row)}
                        </Link>
                      ) : (
                        column.cell(row)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col gap-2 md:hidden" aria-label={caption}>
        {rows.map((row, index) => {
          const link = href(row);
          const body = (
            <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">{card(row)}</div>
          );
          return (
            <li key={index}>
              {link ? (
                <Link
                  href={link}
                  className="block rounded-lg hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft aria-hidden />
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
          >
            Next
            <ChevronRight aria-hidden />
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

export function DateFilter({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="portal-from">From</Label>
        <Input
          id="portal-from"
          type="date"
          value={from}
          max={to || undefined}
          onChange={(event) => onChange({ from: event.target.value, to })}
          className="w-40"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="portal-to">To</Label>
        <Input
          id="portal-to"
          type="date"
          value={to}
          min={from || undefined}
          onChange={(event) => onChange({ from, to: event.target.value })}
          className="w-40"
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// SUP-01

export function PortalDashboard() {
  const dashboard = usePortalDashboard();
  if (dashboard.isPending) return <PageSkeleton rows={4} />;
  if (dashboard.isError)
    return <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />;
  const data = dashboard.data;
  const tiles: { label: string; value: ReactNode; note?: ReactNode; href: string }[] = [
    {
      label: "The shop owes you",
      value: <Money value={paisa(data.balancePaisa)} />,
      note: `${data.openBills} open bill${data.openBills === 1 ? "" : "s"}`,
      href: "/supplier/bills",
    },
    {
      label: "Overdue",
      value: <Money value={paisa(data.overduePaisa)} />,
      note: `${data.overdueBills} bill${data.overdueBills === 1 ? "" : "s"} past the due date`,
      href: "/supplier/bills",
    },
    {
      label: "Orders to deliver",
      value: data.openOrders,
      href: "/supplier/orders",
    },
    {
      label: "Paid in advance",
      value: <Money value={paisa(data.advancePaisa)} />,
      note: "Not yet set against a bill",
      href: "/supplier/payments",
    },
  ];
  return (
    <>
      <Title
        title={`Hello, ${data.supplier.name}`}
        description={`Payment terms: ${data.supplier.paymentTermsDays} days after each bill.`}
      />
      {data.overduePaisa > 0 ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-md border border-warning/50 bg-warning-soft p-3 text-sm text-warning-strong"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <Money value={paisa(data.overduePaisa)} /> is past its due date. The statement shows
            each bill.
          </span>
        </div>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <li key={tile.label}>
            <Link
              href={tile.href}
              className="flex h-full flex-col gap-1 rounded-lg border bg-card p-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="text-sm text-muted-foreground">{tile.label}</span>
              <span className="text-2xl font-semibold tabular-nums">{tile.value}</span>
              {tile.note ? (
                <span className="text-xs text-muted-foreground">{tile.note}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Last payment</CardTitle>
        </CardHeader>
        <CardContent className="text-sm">
          {data.lastPayment ? (
            <p>
              <span className="font-semibold tabular-nums">
                <Money value={paisa(data.lastPayment.amountPaisa)} />
              </span>{" "}
              by {SUPPLIER_PAYMENT_METHOD_LABELS[data.lastPayment.method]} on{" "}
              {formatDate(data.lastPayment.businessDate)} ·{" "}
              <span className="font-mono">{data.lastPayment.number}</span>
            </p>
          ) : (
            <p className="text-muted-foreground">No payment yet.</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// SUP-02: orders

export function PortalOrders() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const query = usePortalList<PortalPurchaseOrderListItemDto>("purchase-orders", {
    page,
    status: status || undefined,
  });
  return (
    <>
      <Title
        title="Purchase orders"
        description="What the shop has ordered from you, at your prices."
      />
      <div className="w-full sm:w-60">
        <SelectControl
          id="portal-order-status"
          ariaLabel="Order status"
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          placeholder="Every order"
          noneLabel="Every order"
          options={PORTAL_PURCHASE_ORDER_STATUSES.map((value) => ({
            value,
            label: PORTAL_ORDER_STATUS[value].label,
          }))}
        />
      </div>
      <PortalList
        caption="Purchase orders"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => `/supplier/orders/${row.id}`}
        columns={[
          { header: "Order", cell: (row) => <span className="font-mono">{row.number}</span> },
          { header: "Date", cell: (row) => formatDate(row.orderDate) },
          {
            header: "Deliver by",
            cell: (row) => (row.expectedDate ? formatDate(row.expectedDate) : "—"),
          },
          { header: "To", cell: (row) => row.branch.name },
          {
            header: "Status",
            cell: (row) => (
              <Badge tone={PORTAL_ORDER_STATUS[row.status].tone}>
                {PORTAL_ORDER_STATUS[row.status].label}
              </Badge>
            ),
          },
          {
            header: "Total",
            align: "right",
            cell: (row) => <Money value={paisa(row.totalPaisa)} />,
          },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.number}</span>
              <Badge tone={PORTAL_ORDER_STATUS[row.status].tone}>
                {PORTAL_ORDER_STATUS[row.status].label}
              </Badge>
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(row.orderDate)} · {row.branch.name} · {row.lineCount} line
              {row.lineCount === 1 ? "" : "s"}
            </span>
            <span className="font-semibold tabular-nums">
              <Money value={paisa(row.totalPaisa)} />
            </span>
          </>
        )}
        empty={{
          icon: ClipboardList,
          title: "No orders",
          description: "Orders the shop sends you appear here.",
        }}
      />
    </>
  );
}

function usePdf(path: string, fallback: string) {
  return useMutation({
    mutationFn: () => api.download(path, fallback, NO_BRANCH),
    onSuccess: ({ blob, fileName }) => saveBlob(fileName, blob),
    onError: (error) => toast.error(errorMessage(error)),
  });
}

export function PortalOrderPage({ id }: { id: string }) {
  const order = usePortalDocument<PortalPurchaseOrderDto>("purchase-orders", id);
  const pdf = usePdf(
    `/supplier-portal/purchase-orders/${encodeURIComponent(id)}/pdf`,
    "purchase-order.pdf",
  );
  if (order.isPending) return <PageSkeleton rows={5} />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  const data = order.data;
  return (
    <>
      <Title title={`Order ${data.number}`} back={{ href: "/supplier/orders", label: "Orders" }} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Badge tone={PORTAL_ORDER_STATUS[data.status].tone}>
          {PORTAL_ORDER_STATUS[data.status].label}
        </Badge>
        <span className="text-muted-foreground">
          {formatDate(data.orderDate)} · deliver to {data.branch.name}
          {data.expectedDate ? ` by ${formatDate(data.expectedDate)}` : ""}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={pdf.isPending}
          aria-busy={pdf.isPending}
          onClick={() => pdf.mutate()}
          className="ml-auto"
        >
          <Download aria-hidden />
          PDF
        </Button>
      </div>
      {data.cancelReason ? (
        <p className="rounded-md border p-3 text-sm">Cancelled: {data.cancelReason}</p>
      ) : null}
      <PortalOrderAnswer order={data} />
      <LineCard
        rows={data.lines.map((line) => ({
          key: String(line.lineNo),
          name: line.variant.productName,
          code: line.variant.supplierSku ?? line.variant.sku,
          qty: `${formatQty(milliQty(line.qtyMilli))} ${line.variant.unitCode}`,
          note:
            line.receivedMilli > 0 ? `${formatQty(milliQty(line.receivedMilli))} received` : null,
          price: line.costPaisa,
          total: line.lineTotalPaisa,
        }))}
        totals={[["Total", data.totalPaisa]]}
      />
      {data.notes ? <p className="text-sm text-muted-foreground">Note: {data.notes}</p> : null}
      {data.receipts.length > 0 ? (
        <p className="text-sm">
          Received as{" "}
          {data.receipts.map((receipt, index) => (
            <span key={receipt.id}>
              {index > 0 ? ", " : ""}
              <Link href={`/supplier/bills/${receipt.id}`} className="font-mono hover:underline">
                {receipt.number}
              </Link>
            </span>
          ))}
        </p>
      ) : null}
    </>
  );
}

function LineCard({
  rows,
  totals,
}: {
  rows: readonly {
    key: string;
    name: string;
    code: string;
    qty: string;
    note: string | null;
    price: number;
    total: number;
  }[];
  totals: readonly [string, number][];
}) {
  return (
    <Card>
      <CardContent className="p-0">
        <ul className="divide-y">
          {rows.map((row) => (
            <li
              key={row.key}
              className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4 sm:px-6"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{row.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{row.code}</span>
              </span>
              <span className="flex flex-wrap items-baseline gap-x-3 text-sm sm:flex-col sm:items-end sm:gap-0.5">
                <span className="tabular-nums">
                  {row.qty} × <Money value={paisa(row.price)} />
                </span>
                {row.note ? (
                  <span className="text-xs text-muted-foreground">{row.note}</span>
                ) : null}
                <span className="font-medium tabular-nums">
                  <Money value={paisa(row.total)} />
                </span>
              </span>
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-1 border-t px-4 py-3 text-sm sm:px-6">
          {totals.map(([label, amount], index) => (
            <div
              key={label}
              className={`flex justify-between gap-2 ${index === totals.length - 1 ? "font-semibold" : ""}`}
            >
              <dt className={index === totals.length - 1 ? "" : "text-muted-foreground"}>
                {label}
              </dt>
              <dd className="tabular-nums">
                <Money value={paisa(amount)} />
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// SUP-02: bills (goods received) and returns

export function PortalBills() {
  const [page, setPage] = useState(1);
  const [range, setRange] = useState({ from: "", to: "" });
  const query = usePortalList<PortalGoodsReceiptListItemDto>("goods-receipts", {
    page,
    from: range.from || undefined,
    to: range.to || undefined,
  });
  return (
    <>
      <Title
        title="Bills"
        description="Goods the shop received from you, with what is paid and what is still due."
      />
      <DateFilter
        from={range.from}
        to={range.to}
        onChange={(next) => {
          setRange(next);
          setPage(1);
        }}
      />
      <PortalList
        caption="Bills"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => `/supplier/bills/${row.id}`}
        columns={[
          { header: "Receipt", cell: (row) => <span className="font-mono">{row.number}</span> },
          { header: "Your invoice", cell: (row) => row.supplierInvoiceNo ?? "—" },
          { header: "Date", cell: (row) => formatDate(row.businessDate) },
          { header: "Order", cell: (row) => row.purchaseOrder?.number ?? "—" },
          { header: "Branch", cell: (row) => row.branch.name },
          {
            header: "Total",
            align: "right",
            cell: (row) => <Money value={paisa(row.totalPaisa)} />,
          },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.number}</span>
              <span className="font-semibold tabular-nums">
                <Money value={paisa(row.totalPaisa)} />
              </span>
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(row.businessDate)} · {row.branch.name}
              {row.supplierInvoiceNo ? ` · your invoice ${row.supplierInvoiceNo}` : ""}
            </span>
          </>
        )}
        empty={{
          icon: ReceiptText,
          title: "No bills",
          description: "Bills appear once the shop receives your goods.",
        }}
      />
    </>
  );
}

export function PortalBillPage({ id }: { id: string }) {
  const bill = usePortalDocument<PortalGoodsReceiptDto>("goods-receipts", id);
  if (bill.isPending) return <PageSkeleton rows={5} />;
  if (bill.isError) return <ErrorState error={bill.error} onRetry={() => void bill.refetch()} />;
  const data = bill.data;
  const open = billOpen(data);
  const today = businessDateOf(new Date());
  return (
    <>
      <Title title={`Bill ${data.number}`} back={{ href: "/supplier/bills", label: "Bills" }} />
      <dl className="grid gap-3 text-sm sm:grid-cols-4">
        {[
          ["Received", `${formatDate(data.businessDate)} at ${data.branch.name}`],
          [
            "Your invoice",
            data.supplierInvoiceNo
              ? `${data.supplierInvoiceNo}${data.supplierInvoiceDate ? `, ${formatDate(data.supplierInvoiceDate)}` : ""}`
              : "—",
          ],
          ["Due", formatDate(data.dueDate)],
          ["Mushak-6.3", data.mushakNo ?? "—"],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-3 text-sm">
        <Badge tone={open === 0 ? "success" : data.dueDate < today ? "warning" : "info"}>
          {open === 0 ? "Paid" : data.dueDate < today ? "Overdue" : "Open"}
        </Badge>
        <span>
          Paid <Money value={paisa(data.paidPaisa)} />
          {data.returnedPaisa > 0 ? (
            <>
              {" "}
              · returned <Money value={paisa(data.returnedPaisa)} />
            </>
          ) : null}{" "}
          · still due{" "}
          <span className="font-semibold">
            <Money value={paisa(open)} />
          </span>
        </span>
      </div>
      <LineCard
        rows={data.lines.map((line) => ({
          key: String(line.lineNo),
          name: line.variant.productName,
          code: line.variant.supplierSku ?? line.variant.sku,
          qty: `${formatQty(milliQty(line.qtyMilli))} ${line.variant.unitCode}`,
          note:
            [
              line.freeQtyMilli > 0 ? `${formatQty(milliQty(line.freeQtyMilli))} free` : null,
              line.returnedMilli > 0 ? `${formatQty(milliQty(line.returnedMilli))} returned` : null,
              line.batchNo ? `batch ${line.batchNo}` : null,
              line.expiryDate ? `expires ${formatDate(line.expiryDate)}` : null,
            ]
              .filter(Boolean)
              .join(" · ") || null,
          price: line.costPaisa,
          total: line.lineTotalPaisa,
        }))}
        totals={[
          ["Lines", data.subtotalPaisa],
          ...(data.discountPaisa > 0
            ? ([["Discount", data.discountPaisa]] as [string, number][])
            : []),
          ...(data.chargesPaisa > 0
            ? ([["Charges", data.chargesPaisa]] as [string, number][])
            : []),
          ["VAT included", data.vatPaisa],
          ["Total", data.totalPaisa],
        ]}
      />
    </>
  );
}

export function PortalReturns() {
  const [page, setPage] = useState(1);
  const [range, setRange] = useState({ from: "", to: "" });
  const query = usePortalList<PortalPurchaseReturnListItemDto>("purchase-returns", {
    page,
    from: range.from || undefined,
    to: range.to || undefined,
  });
  return (
    <>
      <Title
        title="Returns"
        description="Goods the shop sent back to you; each lowers what the shop owes."
      />
      <DateFilter
        from={range.from}
        to={range.to}
        onChange={(next) => {
          setRange(next);
          setPage(1);
        }}
      />
      <PortalList
        caption="Returns"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => `/supplier/returns/${row.id}`}
        columns={[
          { header: "Return", cell: (row) => <span className="font-mono">{row.number}</span> },
          { header: "Date", cell: (row) => formatDate(row.businessDate) },
          { header: "Why", cell: (row) => PURCHASE_RETURN_REASON_LABELS[row.reason] },
          { header: "Against bill", cell: (row) => row.goodsReceipt?.number ?? "—" },
          {
            header: "Total",
            align: "right",
            cell: (row) => <Money value={paisa(row.totalPaisa)} />,
          },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.number}</span>
              <span className="font-semibold tabular-nums">
                <Money value={paisa(row.totalPaisa)} />
              </span>
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(row.businessDate)} · {PURCHASE_RETURN_REASON_LABELS[row.reason]}
            </span>
          </>
        )}
        empty={{
          icon: Undo2,
          title: "No returns",
          description: "Nothing has been sent back to you.",
        }}
      />
    </>
  );
}

export function PortalReturnPage({ id }: { id: string }) {
  const item = usePortalDocument<PortalPurchaseReturnDto>("purchase-returns", id);
  if (item.isPending) return <PageSkeleton rows={5} />;
  if (item.isError) return <ErrorState error={item.error} onRetry={() => void item.refetch()} />;
  const data = item.data;
  return (
    <>
      <Title
        title={`Return ${data.number}`}
        back={{ href: "/supplier/returns", label: "Returns" }}
      />
      <p className="text-sm text-muted-foreground">
        {formatDate(data.businessDate)} from {data.branch.name} ·{" "}
        {PURCHASE_RETURN_REASON_LABELS[data.reason]}
        {data.goodsReceipt ? (
          <>
            {" "}
            · against{" "}
            <Link
              href={`/supplier/bills/${data.goodsReceipt.id}`}
              className="font-mono hover:underline"
            >
              {data.goodsReceipt.number}
            </Link>
          </>
        ) : null}
      </p>
      <LineCard
        rows={data.lines.map((line) => ({
          key: String(line.lineNo),
          name: line.variant.productName,
          code: line.variant.supplierSku ?? line.variant.sku,
          qty: `${formatQty(milliQty(line.qtyMilli))} ${line.variant.unitCode}`,
          note:
            [
              line.batchNo ? `batch ${line.batchNo}` : null,
              line.expiryDate ? `expires ${formatDate(line.expiryDate)}` : null,
            ]
              .filter(Boolean)
              .join(" · ") || null,
          price: line.costPaisa,
          total: line.lineTotalPaisa,
        }))}
        totals={[
          ["VAT included", data.vatPaisa],
          ["Total", data.totalPaisa],
        ]}
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// SUP-04

export function PortalPayments() {
  const [page, setPage] = useState(1);
  const [range, setRange] = useState({ from: "", to: "" });
  const query = usePortalList<PortalPaymentDto>("payments", {
    page,
    from: range.from || undefined,
    to: range.to || undefined,
  });
  const method = (row: PortalPaymentDto) =>
    `${SUPPLIER_PAYMENT_METHOD_LABELS[row.method]}${row.cheque ? ` ${row.cheque.number}` : ""}${row.reference ? ` · ${row.reference}` : ""}`;
  return (
    <>
      <Title
        title="Payments"
        description="What the shop paid you, how, and which bills each paid."
      />
      <DateFilter
        from={range.from}
        to={range.to}
        onChange={(next) => {
          setRange(next);
          setPage(1);
        }}
      />
      <PortalList
        caption="Payments"
        query={query}
        page={page}
        onPage={setPage}
        href={() => null}
        columns={[
          { header: "Payment", cell: (row) => <span className="font-mono">{row.number}</span> },
          { header: "Date", cell: (row) => formatDate(row.businessDate) },
          { header: "How", cell: (row) => method(row) },
          {
            header: "For bills",
            cell: (row) =>
              row.allocations.length > 0
                ? row.allocations
                    .map((entry) => entry.supplierInvoiceNo ?? entry.number ?? "")
                    .join(", ")
                : "Advance",
          },
          {
            header: "Amount",
            align: "right",
            cell: (row) =>
              row.voided ? (
                <span className="line-through">
                  <Money value={paisa(row.amountPaisa)} />
                </span>
              ) : (
                <Money value={paisa(row.amountPaisa)} />
              ),
          },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.number}</span>
              <span className={`font-semibold tabular-nums ${row.voided ? "line-through" : ""}`}>
                <Money value={paisa(row.amountPaisa)} />
              </span>
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(row.businessDate)} · {method(row)}
            </span>
            {row.voided ? (
              <Badge tone="neutral" className="self-start">
                Cancelled
              </Badge>
            ) : null}
          </>
        )}
        empty={{
          icon: Wallet,
          title: "No payments",
          description: "Payments appear here when the shop pays you.",
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// SUP-03

export function PortalStatement() {
  const today = businessDateOf(new Date());
  const [range, setRange] = useState(() => lastDays(90, today));
  const [page, setPage] = useState(1);
  const valid = Boolean(range.from && range.to && range.from <= range.to);
  const ledger = useQuery({
    queryKey: ["portal", "ledger", range, page],
    queryFn: () =>
      api.getPage<PortalLedgerDto>("/supplier-portal/ledger", {
        ...NO_BRANCH,
        query: { from: range.from, to: range.to, page, pageSize: 50 },
      }),
    enabled: valid,
  });
  const download = useMutation({
    mutationFn: (format: "pdf" | "csv") =>
      api.download("/supplier-portal/statement", `statement.${format}`, {
        ...NO_BRANCH,
        query: { from: range.from, to: range.to, format },
      }),
    onSuccess: ({ blob, fileName }) => saveBlob(fileName, blob),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const data = ledger.data?.data;
  const total = ledger.data?.meta?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 50));
  return (
    <>
      <Title
        title="Statement"
        description="Your account with the shop: bills, returns and payments with the running balance."
      />
      <div className="flex flex-wrap items-end gap-3">
        <DateFilter
          from={range.from}
          to={range.to}
          onChange={(next) => {
            setRange(next);
            setPage(1);
          }}
        />
        <div className="flex gap-2">
          {(["pdf", "csv"] as const).map((format) => (
            <Button
              key={format}
              variant="outline"
              disabled={!valid || download.isPending}
              onClick={() => download.mutate(format)}
            >
              <FileText aria-hidden />
              {format.toUpperCase()}
            </Button>
          ))}
        </div>
      </div>
      {!valid ? (
        <p className="text-sm text-muted-foreground">Choose a start and end date.</p>
      ) : ledger.isPending ? (
        <PageSkeleton rows={5} />
      ) : ledger.isError ? (
        <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : data ? (
        <Card>
          <CardContent className="p-0">
            <div className="flex justify-between gap-2 border-b px-4 py-3 text-sm sm:px-6">
              <span className="text-muted-foreground">
                Opening balance on {formatDate(range.from)}
              </span>
              <span className="font-medium tabular-nums">
                <Money value={paisa(data.openingBalancePaisa)} />
              </span>
            </div>
            {data.entries.length === 0 ? (
              <EmptyState
                icon={BookIcon}
                title="Nothing in these dates"
                description="Try a longer range."
              />
            ) : (
              <>
                <div
                  className="flex gap-4 border-b px-4 py-2 text-xs text-muted-foreground sm:px-6"
                  aria-hidden
                >
                  <span className="hidden flex-1 sm:block">Entry</span>
                  <span className="flex gap-4 sm:w-80 sm:justify-end">
                    <span className="w-24 text-right">Amount</span>
                    <span className="w-28 text-right">Balance</span>
                  </span>
                </div>
                <ul className="divide-y">
                  {data.entries.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:gap-4 sm:px-6"
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-medium">
                          {PORTAL_LEDGER_TYPES[entry.type]}
                          {entry.ref?.number ? (
                            <span className="font-mono"> {entry.ref.number}</span>
                          ) : null}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {formatDate(entry.businessDate)}
                          {entry.branch ? ` · ${entry.branch.code}` : ""}
                          {entry.note ? ` · ${entry.note}` : ""}
                        </span>
                      </span>
                      <span className="flex gap-4 tabular-nums sm:w-80 sm:justify-end">
                        <span className="w-24 text-right">
                          {entry.creditPaisa > 0 ? (
                            <Money value={paisa(entry.creditPaisa)} />
                          ) : null}
                          {entry.debitPaisa > 0 ? (
                            <span className="text-success-strong">
                              −<Money value={paisa(entry.debitPaisa)} />
                            </span>
                          ) : null}
                        </span>
                        <span className="w-28 text-right font-medium">
                          <span className="sr-only">Balance </span>
                          <Money value={paisa(entry.balanceAfterPaisa)} />
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="flex justify-between gap-2 border-t px-4 py-3 text-sm font-semibold sm:px-6">
              <span>Closing balance</span>
              <span className="tabular-nums">
                <Money value={paisa(data.closingBalancePaisa)} />
              </span>
            </div>
          </CardContent>
        </Card>
      ) : null}
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </nav>
      ) : null}
    </>
  );
}

const BookIcon = FileText;

// ---------------------------------------------------------------------------------------------
// SUP-06

export function PortalProducts() {
  const products = useQuery({
    queryKey: ["portal", "products"],
    queryFn: () => api.get<PortalProductDto[]>("/supplier-portal/products", NO_BRANCH),
  });
  return (
    <>
      <Title
        title="Your products at the shop"
        description="Stock in all branches together and what sold in the last 30 days, to plan your deliveries."
      />
      {products.isPending ? (
        <PageSkeleton rows={5} />
      ) : products.isError ? (
        <ErrorState error={products.error} onRetry={() => void products.refetch()} />
      ) : products.data.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title="No products"
          description="The shop has not linked any of its products to you."
        />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {products.data.map((product) => (
            <li
              key={product.variantId}
              className="flex items-center gap-3 rounded-lg border bg-card p-3"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{product.productName}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {product.supplierSku ?? product.sku}
                </span>
              </span>
              <dl className="flex gap-4 text-right text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">In stock</dt>
                  <dd className="tabular-nums">
                    {formatQty(milliQty(product.stockMilli))} {product.unitCode}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Sold, 30 days</dt>
                  <dd className="tabular-nums">
                    {formatQty(milliQty(product.sold30DaysMilli))} {product.unitCode}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
