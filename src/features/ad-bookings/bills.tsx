"use client";

import {
  AD_BILL_STATUSES,
  businessDateOf,
  formatTakaPlain,
  paisa,
  uuidv7,
  type AdBillDto,
  type AdBookingDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, FileDown, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api, type RequestOptions } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  adBillKeys,
  useAdBill,
  useAdBillMutation,
  useAdPerformance,
  useBookingBills,
  useLatestBill,
} from "./api";
import {
  AD_BILLS,
  adBillHref,
  BILL_STATUS_LABELS,
  BILL_STATUS_TONES,
  billBody,
  billedUnitsText,
  billThroughDefault,
  canCancelBill,
  vatLineLabel,
} from "./bills-model";
import { adBookingHref } from "./model";

/**
 * ADS-02 (D-225): ad bills — tax invoices (Mushak-6.3) to suppliers for what their ad bookings
 * delivered, with output VAT, set against what the shop owes them. Cancel only the latest.
 */

const NO_RANGE = { from: "", to: "" };

export function AdBillStatusBadge({ bill }: { bill: Pick<AdBillDto, "status"> }) {
  return <Badge tone={BILL_STATUS_TONES[bill.status]}>{BILL_STATUS_LABELS[bill.status]}</Badge>;
}

/** Download an ad bill's invoice PDF from the staff or the supplier portal path. */
export function useBillPdf(options: RequestOptions = {}) {
  const [busy, setBusy] = useState<string | null>(null);
  const download = async (bill: Pick<AdBillDto, "id" | "number">, path: string) => {
    setBusy(bill.id);
    try {
      const { blob, fileName } = await api.download(path, `ad-invoice-${bill.number}.pdf`, options);
      saveBlob(fileName, blob);
    } catch (failure: unknown) {
      toast.error(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };
  return { busy, download };
}

const columns: ColumnDef<AdBillDto>[] = [
  {
    id: "number",
    header: "Invoice",
    cell: ({ row }) => (
      <Link
        href={adBillHref(row.original.id)}
        className="font-mono font-medium underline-offset-4 hover:underline"
      >
        {row.original.number}
      </Link>
    ),
    meta: { label: "Invoice", sortField: "number", csv: (bill) => bill.number },
  },
  {
    id: "businessDate",
    header: "Date",
    cell: ({ row }) => formatDate(row.original.businessDate),
    meta: { label: "Date", sortField: "businessDate", csv: (bill) => bill.businessDate },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => row.original.supplier.name,
    meta: { label: "Supplier", csv: (bill) => bill.supplier.name },
  },
  {
    id: "booking",
    header: "Booking",
    cell: ({ row }) => (
      <span className="flex min-w-40 flex-col">
        <Link
          href={adBookingHref(row.original.booking.id)}
          className="font-mono underline-offset-4 hover:underline"
        >
          {row.original.booking.number}
        </Link>
        <span className="text-sm text-muted-foreground">{row.original.booking.name}</span>
      </span>
    ),
    meta: {
      label: "Booking",
      lowPriority: true,
      csv: (bill) => `${bill.booking.number} ${bill.booking.name}`,
    },
  },
  {
    id: "throughDate",
    header: "Delivered to",
    cell: ({ row }) => formatDate(row.original.throughDate),
    meta: { label: "Delivered to", lowPriority: true, csv: (bill) => bill.throughDate },
  },
  {
    id: "net",
    header: "Before VAT",
    cell: ({ row }) => <Money value={paisa(row.original.netPaisa)} />,
    meta: {
      label: "Before VAT",
      align: "right",
      lowPriority: true,
      csv: (bill) => formatTakaPlain(paisa(bill.netPaisa)),
    },
  },
  {
    id: "vat",
    header: "VAT",
    cell: ({ row }) => <Money value={paisa(row.original.vatPaisa)} />,
    meta: {
      label: "VAT",
      align: "right",
      lowPriority: true,
      csv: (bill) => formatTakaPlain(paisa(bill.vatPaisa)),
    },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
    meta: {
      label: "Total",
      align: "right",
      csv: (bill) => formatTakaPlain(paisa(bill.totalPaisa)),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <AdBillStatusBadge bill={row.original} />,
    meta: { label: "Status", csv: (bill) => BILL_STATUS_LABELS[bill.status] },
  },
];

/** Accounting → Ad bills: every ad invoice to suppliers. */
export function AdBills() {
  const router = useRouter();
  const { me } = useSession();
  const screen = useListScreen<AdBillDto>({
    screen: "accounting.ad-bills",
    path: "/ad-bills",
    queryKey: (query) => adBillKeys.list(query),
    sort: "-businessDate",
    filters: { status: "", branchId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Ad bills"
        description="Tax invoices (Mushak-6.3) to suppliers for the ads they booked, with VAT. Each is set against what the shop owes the supplier. Bill a booking from its page."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(bill) => bill.id}
        onOpen={(bill) => router.push(adBillHref(bill.id))}
        caption="Ad bills"
        exportName="ad-bills"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  ...AD_BILL_STATUSES.map((value) => ({
                    value,
                    label: BILL_STATUS_LABELS[value],
                  })),
                  { value: "", label: "Any status" },
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                  { value: "", label: "Every branch" },
                ],
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(bill) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-mono font-medium">{bill.number}</span>
              <AdBillStatusBadge bill={bill} />
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(bill.businessDate)} · {bill.supplier.name}
            </span>
            <span className="text-sm text-muted-foreground">
              {bill.booking.number} · {bill.booking.name}
            </span>
            <span className="text-sm">
              Total <Money value={paisa(bill.totalPaisa)} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ReceiptText}
            title={screen.filtered ? "No bills match" : "No ad bills yet"}
            description={
              screen.filtered
                ? "Try other dates, status or branch."
                : "Bill a booked ad from its page once it has delivered plays or views."
            }
          />
        }
      />
    </>
  );
}

const CRUMB = { label: "Ad bills", href: AD_BILLS };

export function AdBillPage({ id }: { id: string }) {
  const query = useAdBill(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Ad bill" breadcrumbs={[CRUMB]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <BillDocument bill={query.data} />;
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

/** The invoice's lines, shared with the supplier portal (which has no people on it). */
export function BillTerms({ bill, bookingHref }: { bill: AdBillDto; bookingHref?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Invoice</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="For the ad">
            {bookingHref ? (
              <Link href={bookingHref} className="font-medium underline-offset-4 hover:underline">
                {bill.booking.number}
              </Link>
            ) : (
              bill.booking.number
            )}{" "}
            · {bill.booking.name}
          </Detail>
          <Detail label="Supplier">
            {bill.supplier.name}
            {bill.supplier.bin ? ` (BIN ${bill.supplier.bin})` : ""}
          </Detail>
          <Detail label="Issued by">{bill.branch.name}</Detail>
          <Detail label="Date">{formatDate(bill.businessDate)}</Detail>
          <Detail label="Delivered up to">{formatDate(bill.throughDate)}</Detail>
          <Detail label="Charged for">{billedUnitsText(bill)}</Detail>
          {bill.note ? <Detail label="Note">{bill.note}</Detail> : null}
        </dl>
        <dl className="ml-auto grid w-full max-w-sm grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Before VAT</dt>
          <dd className="text-right">
            <Money value={paisa(bill.netPaisa)} />
          </dd>
          <dt className="text-muted-foreground">{vatLineLabel(bill.vatRateBp)}</dt>
          <dd className="text-right">
            <Money value={paisa(bill.vatPaisa)} />
          </dd>
          <dt className="font-medium">Total</dt>
          <dd className="text-right font-semibold">
            <Money value={paisa(bill.totalPaisa)} />
          </dd>
        </dl>
      </CardContent>
    </Card>
  );
}

function BillDocument({ bill }: { bill: AdBillDto }) {
  const { can } = useSession();
  const latest = useLatestBill(bill.booking.id);
  const mutation = useAdBillMutation();
  const pdf = useBillPdf();
  const [cancelling, setCancelling] = useState(false);
  const cancellable = can("ad_booking.bill") && canCancelBill(bill, latest.data);
  const cancel = (reason: string) =>
    mutation.mutate(
      { path: `/ad-bills/${bill.id}/cancel`, body: { reason } },
      {
        onSuccess: (saved) => {
          setCancelling(false);
          toast.success(`${saved.number} is cancelled`);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const download = (
    <Button
      variant="outline"
      onClick={() => void pdf.download(bill, `/ad-bills/${bill.id}/pdf`)}
      disabled={pdf.busy !== null}
      aria-busy={pdf.busy !== null}
    >
      <FileDown aria-hidden />
      Invoice PDF
    </Button>
  );
  return (
    <>
      <DocumentPage
        title={`${bill.number} · Ad bill`}
        breadcrumbs={[CRUMB, { label: bill.number }]}
        status={<AdBillStatusBadge bill={bill} />}
        facts={[
          { label: "Supplier", value: bill.supplier.name },
          { label: "Date", value: formatDate(bill.businessDate) },
          { label: "Total", value: <Money value={paisa(bill.totalPaisa)} /> },
        ]}
        primaryAction={download}
        actions={
          cancellable
            ? [
                {
                  label: "Cancel bill",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setCancelling(true),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4">
                <BillAlert bill={bill} latest={latest.data} />
                <BillTerms bill={bill} bookingHref={adBookingHref(bill.booking.id)} />
                <Card>
                  <CardHeader>
                    <CardTitle>Record</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <dl className="grid gap-4 sm:grid-cols-2">
                      <Detail label="Billed">
                        {formatDateTime(bill.createdAt)}
                        {bill.createdBy ? ` by ${bill.createdBy.name}` : ""}
                      </Detail>
                      <Detail label="Set against">
                        What the shop owes {bill.supplier.name} (shows on their statement)
                      </Detail>
                    </dl>
                  </CardContent>
                </Card>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "ad_bill", entityId: bill.id }}
      />
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${bill.number}?`}
        description="The invoice stays on record, cancelled. Its accounting is reversed, the supplier's account is credited back, and the VAT register shows it as a return today. Its plays or views can be billed again."
        confirmLabel="Cancel bill"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={cancel}
      />
    </>
  );
}

const cancelledText = (bill: AdBillDto): string =>
  `${formatDateTime(bill.cancelledAt ?? bill.createdAt)}${bill.cancelledBy ? ` by ${bill.cancelledBy.name}` : ""}`;

function BillAlert({ bill, latest }: { bill: AdBillDto; latest: AdBillDto | null | undefined }) {
  if (bill.status === "cancelled")
    return (
      <Alert tone="destructive" title="Cancelled">
        {bill.cancelReason ?? "No reason given"}
        {bill.cancelledAt ? ` (${cancelledText(bill)})` : ""}
      </Alert>
    );
  if (latest && latest.id !== bill.id)
    return (
      <Alert tone="info" title="A later bill follows it">
        Only the booking&apos;s latest bill can be cancelled:{" "}
        <Link href={adBillHref(latest.id)} className="font-medium underline">
          {latest.number}
        </Link>
        .
      </Alert>
    );
  return null;
}

/** The bills of one booking, on its page. */
export function BookingBills({ booking }: { booking: AdBookingDto }) {
  const query = useBookingBills(booking.id);
  if (!query.data)
    return query.isPending ? (
      <PageSkeleton rows={2} />
    ) : (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    );
  const bills = query.data.data;
  if (bills.length === 0)
    return (
      <EmptyState
        icon={ReceiptText}
        title="Not billed yet"
        description="Bill the supplier for what this booking has delivered so far. Each bill picks up where the last one ended."
      />
    );
  return (
    <Card>
      <CardContent>
        <Table>
          <caption className="sr-only">Bills of {booking.number}</caption>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Delivered to</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bills.map((bill) => (
              <TableRow key={bill.id}>
                <TableCell>
                  <Link
                    href={adBillHref(bill.id)}
                    className="font-mono font-medium underline-offset-4 hover:underline"
                  >
                    {bill.number}
                  </Link>
                </TableCell>
                <TableCell>{formatDate(bill.businessDate)}</TableCell>
                <TableCell>{formatDate(bill.throughDate)}</TableCell>
                <TableCell className="text-right">
                  <Money value={paisa(bill.totalPaisa)} />
                </TableCell>
                <TableCell>
                  <AdBillStatusBadge bill={bill} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/** Bill a booking for what it delivered up to a day (a tax invoice to the supplier). */
export function BillDialog({
  booking,
  open,
  onOpenChange,
}: {
  booking: AdBookingDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [today] = useState(() => businessDateOf(new Date()));
  const [id, setId] = useState(() => uuidv7());
  const [through, setThrough] = useState(() => billThroughDefault(booking, today));
  const [note, setNote] = useState("");
  const performance = useAdPerformance(`/ad-bookings/${booking.id}/performance`, NO_RANGE);
  const mutation = useAdBillMutation();
  const problems = fieldErrorsOf(mutation.error);
  const close = (next: boolean) => {
    if (!next) {
      setId(uuidv7());
      setNote("");
      setThrough(billThroughDefault(booking, today));
      mutation.reset();
    }
    onOpenChange(next);
  };
  const submit = () =>
    mutation.mutate(
      { path: `/ad-bookings/${booking.id}/bills`, body: billBody(id, through, note) },
      {
        onSuccess: (bill) => {
          close(false);
          toast.success(`${bill.number} is issued`);
          router.push(adBillHref(bill.id));
        },
      },
    );
  const unbilled = performance.data?.charge.unbilledPaisa;
  const formError =
    mutation.error && Object.keys(problems).length === 0 ? errorMessage(mutation.error) : null;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={close}
      title={`Bill ${booking.supplier.name}?`}
      description={
        <>
          A tax invoice (Mushak-6.3) for what {booking.number} delivered up to the day you choose,
          less what earlier bills charged, with VAT added. It is set against what the shop owes the
          supplier.
          {unbilled === undefined ? null : (
            <>
              {" "}
              Not billed yet, up to today: <Money value={paisa(unbilled)} /> before VAT.
            </>
          )}
        </>
      }
      confirmLabel="Issue the bill"
      pending={mutation.isPending}
      onConfirm={submit}
    >
      <div className="flex flex-col gap-4">
        <Field
          id="ab-bill-through"
          label="Delivered up to"
          required
          hint="What played or showed up to the end of this day."
          error={problems.throughDate}
        >
          <Input
            id="ab-bill-through"
            type="date"
            min={booking.startsOn}
            max={billThroughDefault(booking, today)}
            value={through}
            onChange={(event) => setThrough(event.target.value)}
          />
        </Field>
        <Field id="ab-bill-note" label="Note" hint="Optional; kept with the bill.">
          <Textarea
            id="ab-bill-note"
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        {formError ? (
          <Alert tone="destructive" title="Not billed">
            {formError}
          </Alert>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
