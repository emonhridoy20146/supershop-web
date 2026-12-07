"use client";

import {
  CHALLAN_STATUS_LABELS,
  CHALLAN_STATUSES,
  formatQty,
  formatTakaPlain,
  milliQty,
  paisa,
  uuidv7,
  type ChallanDto,
  type GeoPoint,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { PackageCheck, Printer, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import { phonePoint } from "@/features/field-sales/model";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { addressLine } from "@/features/store/address";
import { formatDate, formatDateTime } from "@/lib/format";
import { b2bKeys, useB2bMutation, useBusinessCustomer, useChallan, useSalesOrder } from "./api";
import {
  challanLines,
  challanLinesBody,
  challanProblems,
  orderIsOpen,
  type ChallanLine,
} from "./doc-model";
import { AddressSelect, ChallanStatusBadge } from "./doc-ui";
import { B2B_ROOT } from "./nav";
import { ORDERS } from "./orders";

const CHALLANS = `${B2B_ROOT}/challans`;
/** How long to wait for the phone's position when marking a delivery. */
const FIX_WAIT_MS = 8_000;
const FIX_MAX_AGE_MS = 60_000;
/** Five decimals place a point within about a metre. */
const COORD_DIGITS = 5;

const columns: ColumnDef<ChallanDto>[] = [
  {
    id: "number",
    header: "Challan",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Challan", csv: (challan) => challan.number },
  },
  {
    id: "customer",
    header: "Company",
    cell: ({ row }) => row.original.customer.name,
    meta: { label: "Company", csv: (challan) => challan.customer.name },
  },
  {
    id: "order",
    header: "Order",
    cell: ({ row }) => <span className="font-mono">{row.original.salesOrder.number}</span>,
    meta: { label: "Order", lowPriority: true, csv: (challan) => challan.salesOrder.number },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ChallanStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (challan) => CHALLAN_STATUS_LABELS[challan.status] },
  },
  {
    id: "invoice",
    header: "Tax invoice",
    cell: ({ row }) => <span className="font-mono">{row.original.sale?.invoiceNo ?? "—"}</span>,
    meta: { label: "Tax invoice", lowPriority: true, csv: (c) => c.sale?.invoiceNo ?? "" },
  },
  {
    id: "total",
    header: "Invoice total",
    cell: ({ row }) =>
      row.original.sale ? <Money value={paisa(row.original.sale.totalPaisa)} /> : "—",
    meta: {
      label: "Invoice total",
      align: "right",
      csv: (challan) => (challan.sale ? formatTakaPlain(paisa(challan.sale.totalPaisa)) : ""),
    },
  },
  {
    id: "issuedAt",
    header: "Issued",
    cell: ({ row }) => formatDateTime(row.original.issuedAt),
    meta: { label: "Issued", sortField: "issuedAt", lowPriority: true, csv: (c) => c.issuedAt },
  },
];

/** B2B-04/05: delivery challans, each with its tax invoice. */
export function ChallansList() {
  const router = useRouter();
  const screen = useListScreen<ChallanDto>({
    screen: "b2b.challans",
    path: "/b2b/challans",
    queryKey: (query) => [...b2bKeys.challans, "list", query],
    sort: "-issuedAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Challans"
        description="Goods that left for a company on one truck. Each challan raises its tax invoice (Mushak-6.3) on the company's credit; mark it delivered when the buyer signs."
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(challan) => challan.id}
        onOpen={(challan) => router.push(`${CHALLANS}/${challan.id}`)}
        caption="Challans"
        exportName="challans"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search challan, order or company",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...CHALLAN_STATUSES.map((status) => ({
                    value: status,
                    label: CHALLAN_STATUS_LABELS[status],
                  })),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(challan) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono">{challan.number}</span>
              <ChallanStatusBadge status={challan.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm">
              <span className="text-muted-foreground">{challan.customer.name}</span>
              {challan.sale ? <Money value={paisa(challan.sale.totalPaisa)} /> : null}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Truck}
            title={screen.filtered ? "No challans match" : "No challans yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Make a challan from a confirmed sales order when its goods leave."
            }
            action={
              screen.filtered ? undefined : (
                <Button asChild variant="outline">
                  <Link href={`${ORDERS}?open=true`}>Orders waiting for a challan</Link>
                </Button>
              )
            }
          />
        }
      />
    </>
  );
}

/** B2B-04: a challan from an order's open lines (the API checks stock, terms and credit). */
export function ChallanNew() {
  const params = useSearchParams();
  const orderId = params.get("orderId") ?? "";
  const crumbs = [{ label: "Challans", href: CHALLANS }];
  if (!orderId)
    return (
      <>
        <PageHeader title="New challan" breadcrumbs={[...crumbs, { label: "New" }]} />
        <EmptyState
          icon={Truck}
          title="Choose the order first"
          description="A challan carries the goods of one sales order: open the order and make its challan there."
          action={
            <Button asChild>
              <Link href={`${ORDERS}?open=true`}>Orders waiting for a challan</Link>
            </Button>
          }
        />
      </>
    );
  return <ChallanNewFor orderId={orderId} />;
}

function ChallanNewFor({ orderId }: { orderId: string }) {
  const order = useSalesOrder(orderId);
  const company = useBusinessCustomer(order.data?.customer.id ?? "");
  const crumbs = [{ label: "Challans", href: CHALLANS }, { label: "New" }];
  if (!order.data || company.isPending)
    return (
      <>
        <PageHeader title="New challan" breadcrumbs={crumbs} />
        {order.isError ? (
          <ErrorState error={order.error} onRetry={() => void order.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title={`Challan for ${order.data.number}`}
        description={order.data.customer.name}
        breadcrumbs={[
          { label: "Sales orders", href: ORDERS },
          { label: order.data.number, href: `${ORDERS}/${order.data.id}` },
          { label: "New challan" },
        ]}
      />
      {orderIsOpen(order.data) ? (
        <ChallanForm
          orderId={order.data.id}
          lines={challanLines(order.data)}
          defaultAddress={order.data.address?.id ?? ""}
          company={company.data ?? null}
        />
      ) : (
        <Alert tone="info" title="Nothing is owed on this order">
          A challan is made while the order is confirmed or partly delivered.
        </Alert>
      )}
    </>
  );
}

function ChallanForm({
  orderId,
  lines: initialLines,
  defaultAddress,
  company,
}: {
  orderId: string;
  lines: ChallanLine[];
  defaultAddress: string;
  company: Parameters<typeof AddressSelect>[0]["company"];
}) {
  const router = useRouter();
  const mutation = useB2bMutation<ChallanDto>();
  const [id] = useState(uuidv7);
  const [lines, setLines] = useState(initialLines);
  const [addressId, setAddressId] = useState(defaultAddress);
  const [vehicleNo, setVehicleNo] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = challanProblems(lines);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (variantId: string, qtyMilli: number | null) =>
    setLines((current) =>
      current.map((line) => (line.variantId === variantId ? { ...line, qtyMilli } : line)),
    );

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    mutation.mutate(
      {
        method: "post",
        path: "/b2b/challans",
        body: {
          id,
          salesOrderId: orderId,
          lines: challanLinesBody(lines),
          addressId: addressId || null,
          vehicleNo: vehicleNo.trim() || null,
          driverName: driverName.trim() || null,
          driverPhone: driverPhone.trim() || null,
          notes: notes.trim() || null,
        },
      },
      {
        onSuccess: (challan) => {
          setSaved(true);
          toast.success(
            challan.sale
              ? `Challan ${challan.number} issued with invoice ${challan.sale.invoiceNo}`
              : `Challan ${challan.number} issued`,
          );
          router.push(`${CHALLANS}/${challan.id}`);
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={!saved}
      pending={mutation.isPending}
      submitLabel="Issue challan"
      onCancel={() => router.push(`${ORDERS}/${orderId}`)}
      error={<FormError message={formError} />}
    >
      <FormSection
        title="On this truck"
        description="Everything still owed is loaded. Lower a quantity, or clear it, to leave the rest on the order for a later challan."
      >
        <div className="flex flex-col gap-2 md:col-span-2">
          <ul className="flex flex-col divide-y rounded-lg border" aria-label="Challan lines">
            {lines.map((line) => {
              const error = shown(`line.${line.variantId}`);
              return (
                <li key={line.variantId} className="flex flex-wrap items-end gap-3 p-3">
                  <span className="flex min-w-40 flex-1 flex-col">
                    <span className="font-medium">{line.name}</span>
                    <span className="text-xs text-muted-foreground">
                      <span className="font-mono">{line.sku}</span> · still owed{" "}
                      {formatQty(milliQty(line.openMilli))} {line.unitCode}
                    </span>
                    {error ? (
                      <span className="text-xs font-medium text-destructive-strong">{error}</span>
                    ) : null}
                  </span>
                  <div className="w-36">
                    <QtyInput
                      aria-label={`Quantity of ${line.name} on this challan`}
                      value={line.qtyMilli === null ? null : milliQty(line.qtyMilli)}
                      onChange={(value) => set(line.variantId, value)}
                      unit={line.unitCode}
                      allowsFraction
                      aria-invalid={error ? true : undefined}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {shown("lines") ? (
            <p className="text-xs font-medium text-destructive-strong">{shown("lines")}</p>
          ) : null}
        </div>
      </FormSection>
      <FormSection title="Delivery" description="Printed on the challan for the driver.">
        <Field id="challan-address" label="Deliver to">
          <AddressSelect
            id="challan-address"
            company={company}
            value={addressId}
            onChange={setAddressId}
          />
        </Field>
        <Field id="challan-vehicle" label="Vehicle number">
          <Input
            id="challan-vehicle"
            value={vehicleNo}
            onChange={(event) => setVehicleNo(event.target.value)}
          />
        </Field>
        <Field id="challan-driver" label="Driver">
          <Input
            id="challan-driver"
            value={driverName}
            onChange={(event) => setDriverName(event.target.value)}
          />
        </Field>
        <Field id="challan-phone" label="Driver's mobile">
          <Input
            id="challan-phone"
            type="tel"
            inputMode="tel"
            value={driverPhone}
            onChange={(event) => setDriverPhone(event.target.value)}
          />
        </Field>
        <Field id="challan-notes" label="Notes" className="md:col-span-2">
          <Textarea
            id="challan-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

export function ChallanPage({ id }: { id: string }) {
  const query = useChallan(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Challan" breadcrumbs={[{ label: "Challans", href: CHALLANS }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <ChallanDocument challan={query.data} />;
}

function ChallanDocument({ challan }: { challan: ChallanDto }) {
  const { can } = useSession();
  const [delivering, setDelivering] = useState(false);
  const [printing, setPrinting] = useState(false);
  const print = () => {
    setPrinting(true);
    window.addEventListener("afterprint", () => setPrinting(false), { once: true });
    window.requestAnimationFrame(() => window.print());
  };
  const deliverable = challan.status === "issued" && can("challan.create");
  return (
    <>
      <DocumentPage
        title={`Challan ${challan.number}`}
        breadcrumbs={[{ label: "Challans", href: CHALLANS }, { label: challan.number }]}
        status={<ChallanStatusBadge status={challan.status} />}
        facts={[
          { label: "Company", value: challan.legalName },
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
                {
                  label: "Tax invoice",
                  value: (
                    <Link href={`/sales/${challan.sale.id}`} className="font-mono hover:underline">
                      {challan.sale.invoiceNo}
                    </Link>
                  ),
                },
              ]
            : []),
          { label: "Issued", value: formatDateTime(challan.issuedAt) },
        ]}
        primaryAction={
          deliverable ? (
            <Button onClick={() => setDelivering(true)}>
              <PackageCheck aria-hidden />
              Mark delivered
            </Button>
          ) : undefined
        }
        actions={[{ label: "Print challan", icon: Printer, onSelect: print }]}
        tabs={[
          {
            value: "lines",
            label: `Lines (${challan.lines.length})`,
            content: (
              <div className="flex flex-col gap-4">
                <ChallanDelivery challan={challan} />
                <ChallanLinesTable challan={challan} />
                <ChallanFacts challan={challan} />
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "challan", entityId: challan.id }}
      />
      {printing ? (
        <PrintRoot page="A4" margin="12mm">
          <ChallanSheet challan={challan} />
        </PrintRoot>
      ) : null}
      <Dialog open={delivering} onOpenChange={setDelivering}>
        <DialogContent>
          {delivering ? (
            <DeliverForm challan={challan} onDone={() => setDelivering(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ChallanDelivery({ challan }: { challan: ChallanDto }) {
  if (challan.status !== "delivered") return null;
  return (
    <Alert tone="success" title="Delivered">
      Received by {challan.receivedBy ?? "the buyer"}
      {challan.deliveredAt ? ` on ${formatDateTime(challan.deliveredAt)}` : ""}.
    </Alert>
  );
}

function ChallanLinesTable({ challan }: { challan: ChallanDto }) {
  return (
    <Table aria-label="Lines">
      <TableHeader>
        <TableRow>
          <TableHead>Product</TableHead>
          <TableHead className="text-right">Quantity</TableHead>
          <TableHead className="text-right">Price</TableHead>
          <TableHead className="text-right">Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {challan.lines.map((line) => (
          <TableRow key={line.variant.id}>
            <TableCell>
              <span className="flex flex-col gap-0.5">
                <span>{line.variant.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{line.variant.sku}</span>
              </span>
            </TableCell>
            <TableCell className="text-right whitespace-nowrap">
              {formatQty(milliQty(line.qtyMilli))}
            </TableCell>
            <TableCell className="text-right">
              <Money value={paisa(line.unitPricePaisa)} />
            </TableCell>
            <TableCell className="text-right">
              <Money value={paisa(line.lineTotalPaisa)} />
            </TableCell>
          </TableRow>
        ))}
        {challan.deliveryChargePaisa > 0 ? (
          <TableRow>
            <TableCell colSpan={3}>Delivery charge</TableCell>
            <TableCell className="text-right">
              <Money value={paisa(challan.deliveryChargePaisa)} />
            </TableCell>
          </TableRow>
        ) : null}
        {challan.sale ? (
          <TableRow className="border-t-2">
            <TableCell colSpan={3} className="font-semibold">
              Invoice total (VAT included)
            </TableCell>
            <TableCell className="text-right font-semibold">
              <Money value={paisa(challan.sale.totalPaisa)} />
            </TableCell>
          </TableRow>
        ) : null}
      </TableBody>
    </Table>
  );
}

function challanFactRows(challan: ChallanDto): { label: string; value: ReactNode }[] {
  return [
    {
      label: "Deliver to",
      value: challan.address
        ? `${challan.address.label} · ${addressLine(challan.address.address) ?? ""}`
        : "No address",
    },
    ...(challan.bin ? [{ label: "Their BIN", value: challan.bin }] : []),
    ...(challan.salesOrder.customerRef
      ? [{ label: "Their order no.", value: challan.salesOrder.customerRef }]
      : []),
    ...(challan.vehicleNo ? [{ label: "Vehicle", value: challan.vehicleNo }] : []),
    ...(challan.driverName
      ? [
          {
            label: "Driver",
            value: [challan.driverName, challan.driverPhone].filter(Boolean).join(", "),
          },
        ]
      : []),
    ...(challan.sale?.dueDate
      ? [{ label: "Invoice due", value: formatDate(challan.sale.dueDate) }]
      : []),
    ...(challan.issuedBy ? [{ label: "Issued by", value: challan.issuedBy.name }] : []),
    ...(challan.notes ? [{ label: "Notes", value: challan.notes }] : []),
    ...(challan.deliveredLocation
      ? [
          {
            label: "Delivered at",
            value: `${challan.deliveredLocation.lat.toFixed(COORD_DIGITS)}, ${challan.deliveredLocation.lng.toFixed(COORD_DIGITS)}`,
          },
        ]
      : []),
  ];
}

function ChallanFacts({ challan }: { challan: ChallanDto }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
      {challanFactRows(challan).map((row) => (
        <div key={row.label} className="contents">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="whitespace-pre-line">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The paper challan that rides with the goods: lines, delivery details and signatures. */
function ChallanSheet({ challan }: { challan: ChallanDto }) {
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Delivery challan</h1>
          <p className="font-mono text-lg">{challan.number}</p>
        </div>
        <div className="text-right">
          <p className="font-medium">{challan.branch.name}</p>
          <p>{formatDateTime(challan.issuedAt)}</p>
        </div>
      </div>
      <div>
        <p className="font-medium">{challan.legalName}</p>
        <p>
          Order <span className="font-mono">{challan.salesOrder.number}</span>
          {challan.sale ? (
            <>
              {" "}
              · Tax invoice <span className="font-mono">{challan.sale.invoiceNo}</span>
            </>
          ) : null}
        </p>
      </div>
      <ChallanLinesTable challan={challan} />
      <ChallanFacts challan={challan} />
      <div className="mt-12 grid grid-cols-3 gap-6 text-center text-xs">
        {["Issued by", "Driver", "Received by (name and signature)"].map((label) => (
          <div key={label} className="border-t pt-1">
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}

function currentPoint(): Promise<GeoPoint | null> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator))
    return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(phonePoint(position.coords)),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: FIX_WAIT_MS, maximumAge: FIX_MAX_AGE_MS },
    ),
  );
}

/** B2B-05: the buyer signed for the goods. */
function DeliverForm({ challan, onDone }: { challan: ChallanDto; onDone: () => void }) {
  const mutation = useB2bMutation<ChallanDto>();
  const [receivedBy, setReceivedBy] = useState("");
  const [note, setNote] = useState("");
  const [withLocation, setWithLocation] = useState(false);
  const [locating, setLocating] = useState(false);
  const [tried, setTried] = useState(false);
  const missing = receivedBy.trim() === "";
  const submit = async () => {
    setTried(true);
    if (missing) return;
    setLocating(withLocation);
    const location = withLocation ? await currentPoint() : null;
    setLocating(false);
    mutation.mutate(
      {
        method: "post",
        path: `/b2b/challans/${challan.id}/deliver`,
        body: {
          receivedBy: receivedBy.trim(),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(location ? { location } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(`Challan ${challan.number} delivered`);
          onDone();
        },
      },
    );
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Mark {challan.number} delivered</DialogTitle>
        <DialogDescription>Who at {challan.legalName} received the goods?</DialogDescription>
      </DialogHeader>
      <Field
        id="deliver-by"
        label="Received by"
        required
        error={tried && missing ? "Enter who received the goods" : undefined}
      >
        <Input
          id="deliver-by"
          value={receivedBy}
          onChange={(event) => setReceivedBy(event.target.value)}
          aria-invalid={tried && missing ? true : undefined}
        />
      </Field>
      <Field id="deliver-note" label="Note">
        <Textarea
          id="deliver-note"
          rows={2}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={withLocation}
          onCheckedChange={(checked) => setWithLocation(checked === true)}
        />
        Record where I am now
      </label>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending || locating}>
          {locating ? "Finding where you are…" : "Mark delivered"}
        </Button>
      </DialogFooter>
    </form>
  );
}
