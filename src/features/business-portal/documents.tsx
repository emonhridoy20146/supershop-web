"use client";

import {
  CHALLAN_STATUS_LABELS,
  formatQty,
  milliQty,
  paisa,
  uuidv7,
  type ChallanDto,
  type QuoteDto,
  type SalesOrderDto,
} from "@supershop/shared";
import { ClipboardList, FileText, Repeat, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { lineName } from "@/features/business-sales/doc-model";
import { ChallanStatusBadge } from "@/features/business-sales/doc-ui";
import { OrderStatusBadge } from "@/features/business-sales/orders";
import { QuoteStatusBadge } from "@/features/business-sales/quotes";
import { errorMessage } from "@/features/settings/common";
import { addressLine } from "@/features/store/address";
import { PortalList } from "@/features/supplier-portal/pages";
import { formatDate, formatDateTime } from "@/lib/format";
import { useBusinessDocument, useBusinessList, useBusinessMutation } from "./api";
import { buyerCan } from "./model";
import { PORTAL_ROOT, useBuyerContext } from "./shell";

const ORDERS = `${PORTAL_ROOT}/orders`;
const QUOTES = `${PORTAL_ROOT}/quotes`;
const CHALLANS = `${PORTAL_ROOT}/challans`;
/** Product, quantity and price come before the total. */
const COLUMNS_BEFORE_TOTAL = 3;

interface Row {
  readonly label: string;
  readonly value: ReactNode;
}

function Facts({ rows }: { rows: readonly Row[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 rounded-lg border bg-card p-4 text-sm sm:grid-cols-[max-content_1fr]">
      {rows.map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="whitespace-pre-line">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface PricedLine {
  readonly key: string;
  readonly name: string;
  readonly sku: string;
  readonly qty: string;
  readonly unitPricePaisa: number;
  readonly lineTotalPaisa: number;
  readonly extra?: ReactNode;
}

function LinesTable({
  lines,
  totalLabel,
  totalPaisa,
  extraHeader,
}: {
  lines: readonly PricedLine[];
  totalLabel: string;
  totalPaisa: number;
  extraHeader?: string;
}) {
  return (
    <div className="rounded-lg border bg-card">
      <Table aria-label="Lines">
        <TableHeader>
          <TableRow>
            <TableHead>Product</TableHead>
            <TableHead className="text-right">Quantity</TableHead>
            {extraHeader ? <TableHead className="text-right">{extraHeader}</TableHead> : null}
            <TableHead className="text-right">Price</TableHead>
            <TableHead className="text-right">Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((line) => (
            <TableRow key={line.key}>
              <TableCell>
                <span className="flex flex-col">
                  <span>{line.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{line.sku}</span>
                </span>
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">{line.qty}</TableCell>
              {extraHeader ? (
                <TableCell className="text-right whitespace-nowrap">{line.extra}</TableCell>
              ) : null}
              <TableCell className="text-right">
                <Money value={paisa(line.unitPricePaisa)} />
              </TableCell>
              <TableCell className="text-right">
                <Money value={paisa(line.lineTotalPaisa)} />
              </TableCell>
            </TableRow>
          ))}
          <TableRow className="border-t-2">
            <TableCell
              colSpan={COLUMNS_BEFORE_TOTAL + (extraHeader ? 1 : 0)}
              className="font-semibold"
            >
              {totalLabel}
            </TableCell>
            <TableCell className="text-right font-semibold">
              <Money value={paisa(totalPaisa)} />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

function DocumentLoading({
  title,
  crumbs,
  query,
}: {
  title: string;
  crumbs: { label: string; href?: string }[];
  query: { isPending: boolean; error: Error | null; refetch: () => unknown };
}) {
  return (
    <>
      <PageHeader title={title} breadcrumbs={crumbs} />
      {query.isPending ? (
        <PageSkeleton />
      ) : (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      )}
    </>
  );
}

// Orders ----------------------------------------------------------------------------------------

export function PortalOrders() {
  const [page, setPage] = useState(1);
  const query = useBusinessList<SalesOrderDto>("orders", { page, sort: "-createdAt" });
  return (
    <>
      <PageHeader
        title="Orders"
        description="Your company's orders: waiting for approval, confirmed, on their way and delivered."
      />
      <PortalList
        caption="Orders"
        query={query}
        page={page}
        onPage={setPage}
        href={(order) => `${ORDERS}/${order.id}`}
        columns={[
          { header: "Order", cell: (order) => <span className="font-mono">{order.number}</span> },
          { header: "Status", cell: (order) => <OrderStatusBadge status={order.status} /> },
          { header: "Your order no.", cell: (order) => order.customerRef ?? "—" },
          { header: "Placed", cell: (order) => formatDateTime(order.createdAt) },
          {
            header: "Total",
            align: "right",
            cell: (order) => <Money value={paisa(order.totalPaisa)} />,
          },
        ]}
        card={(order) => (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="font-mono">{order.number}</span>
              <OrderStatusBadge status={order.status} />
            </span>
            <span className="flex justify-between text-sm text-muted-foreground">
              {formatDate(order.createdAt)}
              <Money value={paisa(order.totalPaisa)} />
            </span>
          </>
        )}
        empty={{
          icon: ClipboardList,
          title: "No orders yet",
          description: "Orders you place here, through your sales rep or from a quote show here.",
        }}
      />
    </>
  );
}

type OrderAsk = "approve" | "cancel";

export function PortalOrder({ id }: { id: string }) {
  const query = useBusinessDocument<SalesOrderDto>("orders", id);
  const crumbs = [{ label: "Orders", href: ORDERS }];
  if (!query.data) return <DocumentLoading title="Order" crumbs={crumbs} query={query} />;
  return <PortalOrderView order={query.data} />;
}

function PortalOrderView({ order }: { order: SalesOrderDto }) {
  const router = useRouter();
  const me = useBuyerContext();
  const can = buyerCan(me.buyer.role);
  const mutation = useBusinessMutation<SalesOrderDto>();
  const [asking, setAsking] = useState<OrderAsk | null>(null);
  const [reorderId] = useState(uuidv7);
  const waiting = order.status === "draft";
  const decide = (decision: OrderAsk, reason: string) =>
    mutation.mutate(
      { path: `orders/${order.id}/${decision}`, body: reason ? { reason } : {} },
      {
        onSuccess: () => {
          toast.success(
            decision === "approve" ? `Order ${order.number} sent to the shop` : "Order cancelled",
          );
          setAsking(null);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const reorder = () =>
    mutation.mutate(
      { path: `orders/${order.id}/reorder`, body: { id: reorderId } },
      {
        onSuccess: (placed) => {
          toast.success(`Order ${placed.number} placed again`);
          router.push(`${ORDERS}/${placed.id}`);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  return (
    <>
      <PageHeader
        title={`Order ${order.number}`}
        breadcrumbs={[{ label: "Orders", href: ORDERS }, { label: order.number }]}
        primaryAction={
          <div className="flex flex-wrap gap-2">
            {waiting && can.approve ? (
              <>
                <Button onClick={() => setAsking("approve")}>Approve and send</Button>
                <Button variant="outline" onClick={() => setAsking("cancel")}>
                  Cancel order
                </Button>
              </>
            ) : null}
            {can.order ? (
              <Button variant="outline" onClick={reorder} disabled={mutation.isPending}>
                <Repeat aria-hidden />
                Order again
              </Button>
            ) : null}
          </div>
        }
      />
      {waiting ? (
        <Alert tone="warning" title="Waiting for your approver">
          The shop sees the order once your company&apos;s approver sends it.
        </Alert>
      ) : null}
      <Facts
        rows={[
          { label: "Status", value: <OrderStatusBadge status={order.status} /> },
          { label: "Placed", value: formatDateTime(order.createdAt) },
          {
            label: "Wanted on",
            value: order.requestedDate ? formatDate(order.requestedDate) : "Any day",
          },
          ...(order.customerRef ? [{ label: "Your order no.", value: order.customerRef }] : []),
          {
            label: "Deliver to",
            value: order.address
              ? `${order.address.label} · ${addressLine(order.address.address) ?? ""}`
              : "Not chosen",
          },
          ...(order.quote ? [{ label: "From quote", value: order.quote.number }] : []),
          ...(order.notes ? [{ label: "Notes", value: order.notes }] : []),
        ]}
      />
      <LinesTable
        totalLabel="Total (VAT included)"
        totalPaisa={order.totalPaisa}
        extraHeader="Delivered"
        lines={order.lines.map((line) => ({
          key: line.id,
          name: lineName(line.variant),
          sku: line.variant.sku,
          qty: `${formatQty(milliQty(line.qtyMilli))} ${line.variant.unitCode}`,
          unitPricePaisa: line.unitPricePaisa,
          lineTotalPaisa: line.lineTotalPaisa,
          extra: formatQty(milliQty(line.deliveredMilli)),
        }))}
      />
      {order.challans.length > 0 ? (
        <section className="flex flex-col gap-2" aria-labelledby="order-deliveries">
          <h2 id="order-deliveries" className="font-semibold">
            Deliveries
          </h2>
          <ul className="flex flex-col divide-y rounded-lg border bg-card" aria-label="Deliveries">
            {order.challans.map((challan) => (
              <li
                key={challan.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3"
              >
                <Link href={`${CHALLANS}/${challan.id}`} className="font-mono hover:underline">
                  {challan.number}
                </Link>
                <span className="flex items-center gap-3">
                  <ChallanStatusBadge status={challan.status} />
                  <Money value={paisa(challan.totalPaisa)} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => (open ? null : setAsking(null))}
        title={
          asking === "approve" ? `Send ${order.number} to the shop?` : `Cancel ${order.number}?`
        }
        description={
          asking === "approve"
            ? "The shop confirms it against your company's terms and credit."
            : "Say why, for the buyer who placed it."
        }
        confirmLabel={asking === "approve" ? "Approve and send" : "Cancel order"}
        destructive={asking === "cancel"}
        requireReason={asking === "cancel"}
        pending={mutation.isPending}
        onConfirm={(reason) => (asking ? decide(asking, reason) : undefined)}
      />
    </>
  );
}

// Quotes ----------------------------------------------------------------------------------------

export function PortalQuotes() {
  const [page, setPage] = useState(1);
  const query = useBusinessList<QuoteDto>("quotes", { page, sort: "-createdAt" });
  return (
    <>
      <PageHeader
        title="Quotes"
        description="Prices the shop offered your company, until the date on each."
      />
      <PortalList
        caption="Quotes"
        query={query}
        page={page}
        onPage={setPage}
        href={(quote) => `${QUOTES}/${quote.id}`}
        columns={[
          { header: "Quote", cell: (quote) => <span className="font-mono">{quote.number}</span> },
          { header: "Status", cell: (quote) => <QuoteStatusBadge status={quote.status} /> },
          { header: "Valid until", cell: (quote) => formatDate(quote.validUntil) },
          {
            header: "Total",
            align: "right",
            cell: (quote) => <Money value={paisa(quote.totalPaisa)} />,
          },
        ]}
        card={(quote) => (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="font-mono">{quote.number}</span>
              <QuoteStatusBadge status={quote.status} />
            </span>
            <span className="flex justify-between text-sm text-muted-foreground">
              Until {formatDate(quote.validUntil)}
              <Money value={paisa(quote.totalPaisa)} />
            </span>
          </>
        )}
        empty={{
          icon: FileText,
          title: "No quotes yet",
          description: "Ask your sales rep or the shop for a quote; it shows here once sent.",
        }}
      />
    </>
  );
}

export function PortalQuote({ id }: { id: string }) {
  const query = useBusinessDocument<QuoteDto>("quotes", id);
  const crumbs = [{ label: "Quotes", href: QUOTES }];
  if (!query.data) return <DocumentLoading title="Quote" crumbs={crumbs} query={query} />;
  return <PortalQuoteView quote={query.data} />;
}

function PortalQuoteView({ quote }: { quote: QuoteDto }) {
  const me = useBuyerContext();
  const can = buyerCan(me.buyer.role);
  const mutation = useBusinessMutation<QuoteDto>();
  const [asking, setAsking] = useState<"accept" | "decline" | null>(null);
  const answer = (choice: "accept" | "decline", reason: string) =>
    mutation.mutate(
      { path: `quotes/${quote.id}/${choice}`, body: reason ? { reason } : {} },
      {
        onSuccess: () => {
          toast.success(choice === "accept" ? "Quote accepted" : "Quote declined");
          setAsking(null);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const open = quote.status === "sent" && can.approve;
  return (
    <>
      <PageHeader
        title={`Quote ${quote.number}`}
        breadcrumbs={[{ label: "Quotes", href: QUOTES }, { label: quote.number }]}
        primaryAction={
          open ? (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setAsking("accept")}>Accept</Button>
              <Button variant="outline" onClick={() => setAsking("decline")}>
                Decline
              </Button>
            </div>
          ) : undefined
        }
      />
      {quote.status === "sent" && !can.approve ? (
        <Alert tone="info" title="Waiting for your approver">
          Your company&apos;s approver accepts or declines quotes.
        </Alert>
      ) : null}
      <Facts
        rows={[
          { label: "Status", value: <QuoteStatusBadge status={quote.status} /> },
          { label: "Valid until", value: formatDate(quote.validUntil) },
          ...(quote.salesOrder ? [{ label: "Order", value: quote.salesOrder.number }] : []),
          ...(quote.notes ? [{ label: "Notes", value: quote.notes }] : []),
        ]}
      />
      <LinesTable
        totalLabel="Total (VAT included)"
        totalPaisa={quote.totalPaisa}
        lines={quote.lines.map((line) => ({
          key: line.id,
          name: lineName(line.variant),
          sku: line.variant.sku,
          qty: `${formatQty(milliQty(line.qtyMilli))} ${line.variant.unitCode}`,
          unitPricePaisa: line.unitPricePaisa,
          lineTotalPaisa: line.lineTotalPaisa,
        }))}
      />
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(next) => (next ? null : setAsking(null))}
        title={asking === "accept" ? `Accept ${quote.number}?` : `Decline ${quote.number}?`}
        description={
          asking === "accept"
            ? "The shop makes it into an order at these prices."
            : "Say why, so the shop can offer better."
        }
        confirmLabel={asking === "accept" ? "Accept" : "Decline"}
        destructive={asking === "decline"}
        requireReason={asking === "decline"}
        pending={mutation.isPending}
        onConfirm={(reason) => (asking ? answer(asking, reason) : undefined)}
      />
    </>
  );
}

// Deliveries (challans) ---------------------------------------------------------------------------

export function PortalChallans() {
  const [page, setPage] = useState(1);
  const query = useBusinessList<ChallanDto>("challans", { page, sort: "-issuedAt" });
  return (
    <>
      <PageHeader
        title="Deliveries"
        description="Every delivery challan with the tax invoice it raised."
      />
      <PortalList
        caption="Deliveries"
        query={query}
        page={page}
        onPage={setPage}
        href={(challan) => `${CHALLANS}/${challan.id}`}
        columns={[
          {
            header: "Challan",
            cell: (challan) => <span className="font-mono">{challan.number}</span>,
          },
          { header: "Status", cell: (challan) => <ChallanStatusBadge status={challan.status} /> },
          { header: "Order", cell: (challan) => challan.salesOrder.number },
          { header: "Tax invoice", cell: (challan) => challan.sale?.invoiceNo ?? "—" },
          { header: "Issued", cell: (challan) => formatDateTime(challan.issuedAt) },
        ]}
        card={(challan) => (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="font-mono">{challan.number}</span>
              <ChallanStatusBadge status={challan.status} />
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDate(challan.issuedAt)} · order {challan.salesOrder.number}
            </span>
          </>
        )}
        empty={{
          icon: Truck,
          title: "No deliveries yet",
          description: "Each delivery from the shop shows here with its tax invoice.",
        }}
      />
    </>
  );
}

export function PortalChallan({ id }: { id: string }) {
  const query = useBusinessDocument<ChallanDto>("challans", id);
  const crumbs = [{ label: "Deliveries", href: CHALLANS }];
  if (!query.data) return <DocumentLoading title="Delivery" crumbs={crumbs} query={query} />;
  const challan = query.data;
  return (
    <>
      <PageHeader
        title={`Delivery ${challan.number}`}
        breadcrumbs={[...crumbs, { label: challan.number }]}
      />
      <Facts
        rows={[
          { label: "Status", value: CHALLAN_STATUS_LABELS[challan.status] },
          {
            label: "Order",
            value: (
              <Link
                href={`${ORDERS}/${challan.salesOrder.id}`}
                className="font-mono hover:underline"
              >
                {challan.salesOrder.number}
              </Link>
            ),
          },
          ...(challan.sale
            ? [
                { label: "Tax invoice", value: challan.sale.invoiceNo },
                ...(challan.sale.dueDate
                  ? [{ label: "Due", value: formatDate(challan.sale.dueDate) }]
                  : []),
              ]
            : []),
          { label: "Issued", value: formatDateTime(challan.issuedAt) },
          ...(challan.receivedBy ? [{ label: "Received by", value: challan.receivedBy }] : []),
          ...(challan.vehicleNo ? [{ label: "Vehicle", value: challan.vehicleNo }] : []),
        ]}
      />
      <LinesTable
        totalLabel="Invoice total (VAT included)"
        totalPaisa={challan.sale?.totalPaisa ?? 0}
        lines={challan.lines.map((line) => ({
          key: line.variant.id,
          name: line.variant.name,
          sku: line.variant.sku,
          qty: formatQty(milliQty(line.qtyMilli)),
          unitPricePaisa: line.unitPricePaisa,
          lineTotalPaisa: line.lineTotalPaisa,
        }))}
      />
    </>
  );
}
