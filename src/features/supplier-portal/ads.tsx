"use client";

import {
  AD_BILL_STATUSES,
  AD_PLACEMENT_LABELS,
  AD_PLACEMENTS,
  AD_BOOKING_STATUS_LABELS,
  paisa,
  SPONSORED_SLOT_LABELS,
  type AdBillDto,
  type SupplierAdBookingDto,
} from "@supershop/shared";
import { FileDown, Megaphone, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Money } from "@/components/money";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AdBillStatusBadge, useBillPdf } from "@/features/ad-bookings/bills";
import { BILL_STATUS_LABELS } from "@/features/ad-bookings/bills-model";
import { AdBookingStatusBadge } from "@/features/ad-bookings/bookings";
import {
  branchesText,
  isDisplayPlacement,
  periodText,
  priceText,
  unitsText,
} from "@/features/ad-bookings/model";
import { AdPerformancePanel } from "@/features/ad-bookings/performance";
import { SelectControl } from "@/features/settings/form-controls";
import { formatDate } from "@/lib/format";
import { NO_BRANCH, usePortalDocument, usePortalList } from "./api";
import { DateFilter, PortalList, Title } from "./pages";

/**
 * ADS-02 (D-225): the supplier's own ad bookings in the portal — what was booked, its proof of
 * play against the promise, and the shop's tax invoices for it with their PDFs. Never drafts.
 */

export const PORTAL_ADS = "/supplier/ads";
export const PORTAL_AD_BILLS = "/supplier/ad-bills";
const portalAdHref = (id: string) => `${PORTAL_ADS}/${id}`;
const portalBillPdf = (id: string) => `/supplier-portal/ad-bills/${encodeURIComponent(id)}/pdf`;

const PORTAL_AD_STATUSES = ["confirmed", "cancelled"] as const;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

export function PortalAdBookings() {
  const [page, setPage] = useState(1);
  const [placement, setPlacement] = useState("");
  const [status, setStatus] = useState("");
  const query = usePortalList<SupplierAdBookingDto>("ad-bookings", {
    page,
    placement: placement || undefined,
    status: status || undefined,
  });
  return (
    <>
      <Title
        title="Ads"
        description="Your ads booked with the shop: pictures on its screens and sponsored products in its online shop and app, with what each delivered."
      />
      <div className="flex flex-wrap gap-3">
        <div className="w-full sm:w-60">
          <SelectControl
            id="portal-ad-placement"
            ariaLabel="Placement"
            value={placement}
            onChange={(value) => {
              setPlacement(value);
              setPage(1);
            }}
            placeholder="Every placement"
            noneLabel="Every placement"
            options={AD_PLACEMENTS.map((value) => ({ value, label: AD_PLACEMENT_LABELS[value] }))}
          />
        </div>
        <div className="w-full sm:w-60">
          <SelectControl
            id="portal-ad-status"
            ariaLabel="Status"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            placeholder="Booked or cancelled"
            noneLabel="Booked or cancelled"
            options={PORTAL_AD_STATUSES.map((value) => ({
              value,
              label: AD_BOOKING_STATUS_LABELS[value],
            }))}
          />
        </div>
      </div>
      <PortalList
        caption="Ads"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => portalAdHref(row.id)}
        empty={{
          icon: Megaphone,
          title: "No ads",
          description:
            "The shop has not booked any ad for you yet. Talk to your buyer to book one.",
        }}
        columns={[
          { header: "Ad", cell: (row) => <span className="font-mono">{row.number}</span> },
          { header: "Name", cell: (row) => row.name },
          { header: "Placement", cell: (row) => AD_PLACEMENT_LABELS[row.placement] },
          { header: "Runs", cell: (row) => periodText(row) },
          { header: "Price", cell: (row) => priceText(row) },
          { header: "Status", cell: (row) => <AdBookingStatusBadge booking={row} /> },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">
                <span className="font-mono">{row.number}</span> · {row.name}
              </span>
              <AdBookingStatusBadge booking={row} />
            </div>
            <span className="text-sm text-muted-foreground">
              {AD_PLACEMENT_LABELS[row.placement]} · {periodText(row)}
            </span>
            <span className="text-sm text-muted-foreground">{priceText(row)}</span>
          </>
        )}
      />
    </>
  );
}

export function PortalAdBooking({ id }: { id: string }) {
  const query = usePortalDocument<SupplierAdBookingDto>("ad-bookings", id);
  const back = { href: PORTAL_ADS, label: "Ads" };
  if (query.isPending)
    return (
      <>
        <Title title="Ad" back={back} />
        <PageSkeleton rows={4} />
      </>
    );
  if (query.isError)
    return (
      <>
        <Title title="Ad" back={back} />
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </>
    );
  const booking = query.data;
  const display = isDisplayPlacement(booking.placement);
  return (
    <>
      <Title
        title={`${booking.number} · ${booking.name}`}
        description={`${AD_PLACEMENT_LABELS[booking.placement]}, ${periodText(booking)}`}
        back={back}
      />
      <Card>
        <CardContent className="pt-4 sm:pt-6">
          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            <Fact label="Status">
              <AdBookingStatusBadge booking={booking} />
            </Fact>
            <Fact label="At">{branchesText(booking)}</Fact>
            <Fact label="Price">{priceText(booking)}</Fact>
            <Fact label="Promised">
              {booking.guaranteedUnits === null
                ? "Nothing promised"
                : unitsText(booking.guaranteedUnits, booking.placement)}
            </Fact>
            {display ? (
              <Fact label="Pictures">
                {booking.creatives
                  .map(
                    (creative, index) =>
                      `${creative.title ?? `Picture ${index + 1}`} (${creative.durationSeconds} s)`,
                  )
                  .join(", ")}
              </Fact>
            ) : (
              <>
                <Fact label="Products">
                  {booking.products.map((product) => product.name).join(", ")}
                </Fact>
                <Fact label="Shows on">
                  {booking.slots.map((slot) => SPONSORED_SLOT_LABELS[slot]).join(", ")}
                </Fact>
                <Fact label="Search words">
                  {booking.keywords.length === 0 ? "None" : booking.keywords.join(", ")}
                </Fact>
              </>
            )}
            {booking.cancelledAt ? (
              <Fact label="Cancelled">{formatDate(booking.cancelledAt)}</Fact>
            ) : null}
          </dl>
        </CardContent>
      </Card>
      <section aria-labelledby="portal-ad-proof" className="flex flex-col gap-3">
        <h2 id="portal-ad-proof" className="text-lg font-semibold">
          Proof of play
        </h2>
        <AdPerformancePanel
          path={`/supplier-portal/ad-bookings/${encodeURIComponent(booking.id)}/performance`}
          booking={booking}
          options={NO_BRANCH}
        />
      </section>
      <section aria-labelledby="portal-ad-bills" className="flex flex-col gap-3">
        <h2 id="portal-ad-bills" className="text-lg font-semibold">
          Bills for this ad
        </h2>
        <PortalAdBillList bookingId={booking.id} />
      </section>
    </>
  );
}

function PdfButton({ bill }: { bill: AdBillDto }) {
  const pdf = useBillPdf(NO_BRANCH);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => void pdf.download(bill, portalBillPdf(bill.id))}
      disabled={pdf.busy !== null}
      aria-busy={pdf.busy !== null}
      aria-label={`Invoice PDF ${bill.number}`}
    >
      <FileDown aria-hidden />
      PDF
    </Button>
  );
}

function PortalAdBillList({
  bookingId,
  range,
  status,
  page,
  onPage,
}: {
  bookingId?: string;
  range?: { from: string; to: string };
  status?: string;
  page?: number;
  onPage?: (page: number) => void;
}) {
  const [ownPage, setOwnPage] = useState(1);
  const current = page ?? ownPage;
  const query = usePortalList<AdBillDto>("ad-bills", {
    page: current,
    bookingId,
    status: status || undefined,
    from: range?.from || undefined,
    to: range?.to || undefined,
  });
  return (
    <PortalList
      caption="Ad bills"
      query={query}
      page={current}
      onPage={onPage ?? setOwnPage}
      href={() => null}
      empty={{
        icon: ReceiptText,
        title: "No ad bills",
        description: bookingId
          ? "The shop has not billed you for this ad yet."
          : "The shop has not billed you for any ad yet.",
      }}
      columns={[
        { header: "Invoice", cell: (row) => <span className="font-mono">{row.number}</span> },
        { header: "Date", cell: (row) => formatDate(row.businessDate) },
        {
          header: "For the ad",
          cell: (row) => (
            <Link href={portalAdHref(row.booking.id)} className="hover:underline">
              {row.booking.number} · {row.booking.name}
            </Link>
          ),
        },
        { header: "Delivered to", cell: (row) => formatDate(row.throughDate) },
        { header: "VAT", align: "right", cell: (row) => <Money value={paisa(row.vatPaisa)} /> },
        {
          header: "Total",
          align: "right",
          cell: (row) => <Money value={paisa(row.totalPaisa)} />,
        },
        { header: "Status", cell: (row) => <AdBillStatusBadge bill={row} /> },
        { header: "Invoice PDF", cell: (row) => <PdfButton bill={row} /> },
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
            {formatDate(row.businessDate)} · delivered to {formatDate(row.throughDate)}
          </span>
          <Link href={portalAdHref(row.booking.id)} className="text-sm hover:underline">
            {row.booking.number} · {row.booking.name}
          </Link>
          <div className="flex items-center justify-between gap-2">
            <AdBillStatusBadge bill={row} />
            <PdfButton bill={row} />
          </div>
        </>
      )}
    />
  );
}

export function PortalAdBills() {
  const [page, setPage] = useState(1);
  const [range, setRange] = useState({ from: "", to: "" });
  const [status, setStatus] = useState("");
  return (
    <>
      <Title
        title="Ad bills"
        description="The shop's tax invoices to you for your ads, with VAT. Each is taken off what the shop owes you, so it shows on your statement."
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
        <div className="w-full sm:w-52">
          <SelectControl
            id="portal-ad-bill-status"
            ariaLabel="Status"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            placeholder="Issued or cancelled"
            noneLabel="Issued or cancelled"
            options={AD_BILL_STATUSES.map((value) => ({
              value,
              label: BILL_STATUS_LABELS[value],
            }))}
          />
        </div>
      </div>
      <PortalAdBillList range={range} status={status} page={page} onPage={setPage} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">How an ad is billed</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          A fixed fee is billed in full; a price per 1,000 plays or views is billed for what was
          delivered, up to the budget. Each bill picks up where the last one ended. A cancelled bill
          is shown as <Badge tone="destructive">{BILL_STATUS_LABELS.cancelled}</Badge> and is put
          back on what the shop owes you.
        </CardContent>
      </Card>
    </>
  );
}
