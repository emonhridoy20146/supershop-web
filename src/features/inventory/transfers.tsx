"use client";

import {
  milliQty,
  paisa,
  uuidv7,
  type IntercompanyPartyDto,
  type IntercompanySaleDto,
  type MilliQty,
  type Paisa,
  type TransferDto,
  type TransferStatus,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ArrowLeftRight,
  ArrowRight,
  FileText,
  HandCoins,
  PackageCheck,
  Plus,
  Truck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { MoneyInput } from "@/components/money-input";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { MoneyAccountSelect } from "@/features/finance/common";
import { serialsRefusal, useSerialPrompt } from "@/features/serials/serial-prompt";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import { useQuery } from "@tanstack/react-query";
import { inventoryKeys, useFractionUnits, useInventoryMutation, useLocations } from "./api";
import { LineItemsEditor, lineErrors, type ItemLine } from "./line-items";
import { itemName } from "./item-name";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const STATUS: Readonly<Record<TransferStatus, { status: Status; label: string }>> = {
  requested: { status: "pending", label: "Requested" },
  dispatched: { status: "approved", label: "In transit" },
  received: { status: "completed", label: "Received" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

export function TransferStatusBadge({ status }: { status: TransferStatus }) {
  return <StatusBadge status={STATUS[status].status} label={STATUS[status].label} />;
}

function Route({ transfer }: { transfer: TransferDto }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="font-mono">{transfer.fromBranch.code}</span>
      <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
      <span className="font-mono">{transfer.toBranch.code}</span>
    </span>
  );
}

const columns: ColumnDef<TransferDto>[] = [
  {
    id: "number",
    header: "Transfer",
    cell: ({ row }) => (
      <Link
        href={`/inventory/transfers/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {row.original.number}
      </Link>
    ),
    meta: { label: "Transfer", sortField: "number", csv: (transfer) => transfer.number },
  },
  {
    id: "route",
    header: "From → to",
    cell: ({ row }) => <Route transfer={row.original} />,
    meta: {
      label: "From → to",
      csv: (transfer) => `${transfer.fromBranch.code} > ${transfer.toBranch.code}`,
    },
  },
  {
    id: "lines",
    header: "Items",
    cell: ({ row }) => row.original.lines.length,
    meta: {
      label: "Items",
      align: "right",
      lowPriority: true,
      csv: (transfer) => transfer.lines.length,
    },
  },
  {
    id: "createdAt",
    header: "Requested",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">{formatDate(row.original.requestedAt)}</span>
    ),
    meta: { label: "Requested", sortField: "createdAt", csv: (transfer) => transfer.requestedAt },
  },
  {
    id: "value",
    header: "Value",
    cell: ({ row }) =>
      row.original.valuePaisa == null ? "—" : <Money value={paisa(row.original.valuePaisa)} />,
    meta: {
      label: "Value",
      align: "right",
      lowPriority: true,
      csv: (transfer) => transfer.valuePaisa ?? "",
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <span className="flex flex-wrap gap-1">
        <TransferStatusBadge status={row.original.status} />
        {row.original.lines.some((line) => line.shortageMilli > 0) ? (
          <Badge tone="warning">Short</Badge>
        ) : null}
      </span>
    ),
    meta: { label: "Status", csv: (transfer) => STATUS[transfer.status].label },
  },
];

/** INV-04: transfers into and out of the acting branch. */
export function TransfersList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<TransferDto>({
    screen: "inventory.transfers",
    path: "/transfers",
    queryKey: (query) =>
      inventoryKeys.documents("transfers", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", direction: "all", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("transfer.create") ? (
    <Button asChild>
      <Link href="/inventory/transfers/new">
        <Plus aria-hidden />
        Request transfer
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Transfers"
        description="Stock sent between branches: requested, dispatched (in transit), received."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(transfer) => transfer.id}
        onOpen={(transfer) => router.push(`/inventory/transfers/${transfer.id}`)}
        caption="Transfers"
        exportName="transfers"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "direction",
                label: "Direction",
                value: state.filters.direction ?? "all",
                options: [
                  { value: "all", label: "In and out" },
                  { value: "in", label: `Into ${activeBranch?.code ?? "this branch"}` },
                  { value: "out", label: `Out of ${activeBranch?.code ?? "this branch"}` },
                ],
                onChange: (direction) => update({ direction }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...(Object.keys(STATUS) as TransferStatus[]).map((value) => ({
                    value,
                    label: STATUS[value].label,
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
        renderCard={(transfer) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{transfer.number}</span>
              <TransferStatusBadge status={transfer.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              <Route transfer={transfer} /> · {transfer.lines.length} item
              {transfer.lines.length === 1 ? "" : "s"} · {formatDate(transfer.requestedAt)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ArrowLeftRight}
            title={screen.filtered ? "No transfers match" : "No transfers yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Request stock from another branch, or send some to it."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                addButton
              )
            }
          />
        }
      />
    </>
  );
}

/** INV-04: a new transfer request. The sending branch dispatches it; the receiving one receives it. */
export function TransferNew() {
  const router = useRouter();
  const { activeBranch } = useSession();
  const branches = useAllBranches("active");
  const mutation = useInventoryMutation();
  const [id] = useState(() => uuidv7());
  const [from, setFrom] = useState(activeBranch?.id ?? "");
  const [to, setTo] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<ItemLine[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const options = (branches.data ?? []).map((branch) => ({
    value: branch.id,
    label: `${branch.code} · ${branch.name}`,
  }));

  return (
    <>
      <PageHeader
        title="Request transfer"
        breadcrumbs={[{ label: "Transfers", href: "/inventory/transfers" }, { label: "New" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = { ...lineErrors(lines) };
          if (!from) problems.from = "Choose the sending branch";
          if (!to) problems.to = "Choose the receiving branch";
          if (from && from === to) problems.to = "Choose two different branches";
          if (lines.length === 0) problems.lines = "Add at least one item";
          setErrors(problems);
          if (Object.keys(problems).length > 0) return;
          setFormError(null);
          mutation.mutate(
            {
              method: "post",
              path: "/transfers",
              body: {
                id,
                fromBranchId: from,
                toBranchId: to,
                notes: notes.trim() || null,
                lines: lines.map((line) => ({
                  variantId: line.item.variantId,
                  qtyMilli: line.qty,
                })),
              },
            },
            {
              onSuccess: (result) => {
                setSaved(true);
                toast.success(`Transfer ${(result as TransferDto).number} requested`);
                router.push(`/inventory/transfers/${id}`);
              },
              onError: (error) => setFormError(errorMessage(error)),
            },
          );
        }}
        dirty={(lines.length > 0 || notes !== "") && !saved}
        pending={mutation.isPending}
        submitLabel="Request transfer"
        onCancel={() => router.push("/inventory/transfers")}
        error={<FormError message={formError} />}
      >
        <FormSection
          title="Branches"
          description="Stock leaves the sending branch when it is dispatched and arrives when it is received."
        >
          <Field id="transfer-from" label="From" required error={errors.from}>
            <SelectControl
              id="transfer-from"
              value={from}
              onChange={setFrom}
              placeholder="Choose"
              options={options}
              invalid={Boolean(errors.from)}
            />
          </Field>
          <Field id="transfer-to" label="To" required error={errors.to}>
            <SelectControl
              id="transfer-to"
              value={to}
              onChange={setTo}
              placeholder="Choose"
              options={options}
              invalid={Boolean(errors.to)}
            />
          </Field>
          <Field id="transfer-notes" label="Notes" className="md:col-span-2">
            <Textarea
              id="transfer-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1000}
              rows={2}
            />
          </Field>
        </FormSection>
        <section className="flex flex-col gap-3">
          <LineItemsEditor
            id="transfer-add"
            label="Items requested"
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

// Dispatch and receive ----------------------------------------------------------------------------
function QuantitiesDialog({
  transfer,
  mode,
  onClose,
}: {
  transfer: TransferDto;
  mode: "dispatch" | "receive";
  onClose: () => void;
}) {
  const branchId = mode === "dispatch" ? transfer.fromBranch.id : transfer.toBranch.id;
  const locations = useLocations(branchId);
  const allowsFraction = useFractionUnits();
  const mutation = useInventoryMutation();
  const [locationId, setLocationId] = useState("");
  const [note, setNote] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [carrierName, setCarrierName] = useState("");
  const [qty, setQty] = useState<Record<string, MilliQty | null>>(() =>
    Object.fromEntries(
      transfer.lines.map((line) => [
        line.id,
        milliQty(mode === "dispatch" ? line.requestedMilli : (line.dispatchedMilli ?? 0)),
      ]),
    ),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const serials = useSerialPrompt(`transfer-${mode}`);
  /** D-159 (Q-ORG13): an inter-company sale's unit prices excluding VAT, editable at dispatch. */
  const sale = mode === "dispatch" ? (transfer.intercompany ?? null) : null;
  const [prices, setPrices] = useState<Record<string, Paisa | null>>(() =>
    Object.fromEntries(
      transfer.lines.map((line) => [
        line.id,
        line.unitPricePaisa === null || line.unitPricePaisa === undefined
          ? null
          : paisa(line.unitPricePaisa),
      ]),
    ),
  );
  const lines =
    mode === "receive"
      ? transfer.lines.filter((line) => (line.dispatchedMilli ?? 0) > 0)
      : transfer.lines;

  const submit = () => {
    const problems: Record<string, string> = {};
    for (const line of lines) {
      const value = qty[line.id];
      if (value === null || value === undefined || value < 0)
        problems[line.id] = "Enter a quantity, 0 for none";
      else if (mode === "receive" && value > (line.dispatchedMilli ?? 0))
        problems[line.id] = "More than was sent";
    }
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    if (!serials.complete) return setFormError("Scan the serial of every piece first");
    setFormError(null);
    const body =
      mode === "dispatch"
        ? {
            fromLocationId: locationId || null,
            vehicleNo: vehicleNo.trim() || null,
            carrierName: carrierName.trim() || null,
            lines: lines.map((line) => ({
              itemId: line.id,
              qtyMilli: qty[line.id],
              serialNos: serials.serialsOf(line.id),
              ...(sale && prices[line.id] !== null && prices[line.id] !== undefined
                ? { unitPricePaisa: prices[line.id] }
                : {}),
            })),
          }
        : {
            toLocationId: locationId || null,
            note: note.trim() || null,
            lines: lines.map((line) => ({
              itemId: line.id,
              receivedMilli: qty[line.id],
              serialNos: serials.serialsOf(line.id),
            })),
          };
    mutation.mutate(
      { method: "post", path: `/transfers/${transfer.id}/${mode}`, body },
      {
        onSuccess: () => {
          toast.success(mode === "dispatch" ? "Transfer dispatched" : "Transfer received");
          onClose();
        },
        onError: (error) => {
          // Q-SER1: serial-tracked units are named, one serial per piece.
          const refusal = serialsRefusal(error);
          const line = refusal ? lines.find((entry) => entry.id === refusal.itemId) : undefined;
          if (refusal && line) {
            serials.ask({
              key: line.id,
              label: itemName(line.variant),
              required: refusal.required,
            });
            setFormError(
              mode === "dispatch"
                ? "Scan the serial of each piece sent"
                : "Less arrived than was sent: scan the serial of each piece that arrived",
            );
            return;
          }
          setFormError(errorMessage(error));
        },
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="md:max-w-2xl">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {mode === "dispatch" ? `Dispatch ${transfer.number}` : `Receive ${transfer.number}`}
            </DialogTitle>
            <DialogDescription>
              {sale
                ? `An inter-company sale from ${sale.seller.name} to ${sale.buyer.name}: the seller's Mushak-6.3 is issued now. Prices are per unit excluding VAT; empty uses the sender's average cost plus the markup set in Operating rules.`
                : mode === "dispatch"
                  ? "Enter what actually leaves; 0 sends nothing of that item. Batches are picked first-expiry-first-out."
                  : "Count what arrived. Anything missing is recorded as a transit shortage for a manager to approve."}
            </DialogDescription>
          </DialogHeader>
          <FormError message={formError} />
          <Field id="transfer-location" label={mode === "dispatch" ? "Take from" : "Put into"}>
            <WithQuickCreate entity="location" onCreated={(created) => setLocationId(created.id)}>
              <SelectControl
                id="transfer-location"
                value={locationId}
                onChange={setLocationId}
                placeholder="The default location"
                noneLabel="The default location"
                options={(locations.data ?? []).map((location) => ({
                  value: location.id,
                  label: `${location.code} · ${location.name}`,
                }))}
              />
            </WithQuickCreate>
          </Field>
          <ul className="flex flex-col divide-y rounded-md border" aria-label="Items">
            {lines.map((line) => (
              <li key={line.id} className="flex flex-wrap items-start gap-2 p-2">
                <span className="flex min-w-0 flex-1 basis-40 flex-col">
                  <span className="truncate text-sm font-medium">{itemName(line.variant)}</span>
                  <span className="text-xs text-muted-foreground">
                    {mode === "dispatch" ? "Requested " : "Sent "}
                    <Qty
                      value={milliQty(
                        mode === "dispatch" ? line.requestedMilli : (line.dispatchedMilli ?? 0),
                      )}
                      unit={line.variant.unitCode}
                    />
                  </span>
                </span>
                {sale ? (
                  <div className="flex w-36 flex-col gap-0.5">
                    <MoneyInput
                      aria-label={`Price of ${line.variant.sku} excluding VAT`}
                      value={prices[line.id] ?? null}
                      onChange={(value) => setPrices((all) => ({ ...all, [line.id]: value }))}
                      placeholder="Cost + markup"
                    />
                  </div>
                ) : null}
                <div className="flex w-36 flex-col gap-0.5">
                  <QtyInput
                    aria-label={`${mode === "dispatch" ? "Quantity sent" : "Quantity received"} of ${line.variant.sku}`}
                    value={qty[line.id] ?? null}
                    onChange={(value) => setQty((all) => ({ ...all, [line.id]: value }))}
                    onInputError={(message) =>
                      setErrors((all) => ({ ...all, [line.id]: message ?? "" }))
                    }
                    unit={line.variant.unitCode}
                    allowsFraction={allowsFraction(line.variant.unitCode)}
                  />
                  {errors[line.id] ? (
                    <span role="alert" className="text-xs font-medium text-destructive-strong">
                      {errors[line.id]}
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          {serials.fields}
          {mode === "dispatch" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="transfer-vehicle"
                label="Vehicle number"
                hint="Printed on the Mushak-6.5 challan that travels with the goods"
              >
                <Input
                  id="transfer-vehicle"
                  maxLength={30}
                  value={vehicleNo}
                  onChange={(event) => setVehicleNo(event.target.value)}
                  placeholder="e.g. Dhaka Metro-Ta 11-2233"
                />
              </Field>
              <Field id="transfer-carrier" label="Carried by">
                <Input
                  id="transfer-carrier"
                  maxLength={100}
                  value={carrierName}
                  onChange={(event) => setCarrierName(event.target.value)}
                  placeholder="Driver or transport company"
                />
              </Field>
            </div>
          ) : null}
          {mode === "receive" ? (
            <Field id="transfer-note" label="Note">
              <Textarea
                id="transfer-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
                rows={2}
              />
            </Field>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              {mutation.isPending ? "Saving…" : mode === "dispatch" ? "Dispatch" : "Receive"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** VAT-10: the Mushak-6.5 challan of a dispatched transfer, as the PDF that travels with it. */
async function downloadChallan(id: string, number: string) {
  try {
    const { blob, fileName } = await api.download(
      `/transfers/${id}/challan.pdf`,
      `mushak-6.5-${number}.pdf`,
    );
    saveBlob(fileName, blob);
  } catch (error) {
    toast.error(errorMessage(error));
  }
}

/** D-159 (Q-ORG13): the seller's Mushak-6.3 of an inter-company sale, as a PDF. */
async function downloadInvoice(id: string, number: string) {
  try {
    const { blob, fileName } = await api.download(
      `/transfers/${id}/invoice.pdf`,
      `mushak-6.3-${number}.pdf`,
    );
    saveBlob(fileName, blob);
  } catch (error) {
    toast.error(errorMessage(error));
  }
}

function Party({ label, party }: { label: string; party: IntercompanyPartyDto }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>
        {party.code} · {party.name}
        <span className="block text-xs text-muted-foreground">
          {party.bin ? `BIN ${party.bin}` : "No BIN"}
          {party.vatRegistered ? "" : " · not VAT-registered"}
        </span>
      </dd>
    </div>
  );
}

/** D-159 (Q-ORG13): a transfer between legal entities is a sale — its invoice and payments. */
function IntercompanySale({
  transfer,
  sale,
}: {
  transfer: TransferDto;
  sale: IntercompanySaleDto;
}) {
  return (
    <div className="flex max-w-3xl flex-col gap-4 text-sm">
      <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
        <Party label="Seller" party={sale.seller} />
        <Party label="Buyer" party={sale.buyer} />
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">Mushak-6.3</dt>
          <dd>
            {sale.invoiceNo
              ? `${sale.invoiceNo} of ${sale.invoiceDate ? formatDate(sale.invoiceDate) : ""}`
              : "Issued when the goods are dispatched"}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">VAT for the buyer</dt>
          <dd>{sale.vatClaimable ? "Input VAT" : "Part of the cost"}</dd>
        </div>
      </dl>
      {sale.invoiceNo ? (
        <>
          <div
            role="region"
            aria-label="Prices, scrolls sideways"
            tabIndex={0}
            className="overflow-x-auto rounded-lg border focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Table>
              <caption className="sr-only">Prices of the inter-company sale</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Price excl. VAT</TableHead>
                  <TableHead className="text-right">Net</TableHead>
                  <TableHead className="text-right">VAT</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transfer.lines.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell>{itemName(line.variant)}</TableCell>
                    <TableCell className="text-right">
                      {line.unitPricePaisa == null ? (
                        "—"
                      ) : (
                        <Money value={paisa(line.unitPricePaisa)} />
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {line.netPaisa == null ? "—" : <Money value={paisa(line.netPaisa)} />}
                    </TableCell>
                    <TableCell className="text-right">
                      {line.vatPaisa == null ? "—" : <Money value={paisa(line.vatPaisa)} />}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 self-end">
            <dt className="text-muted-foreground">Taxable</dt>
            <dd className="text-right">
              <Money value={paisa(sale.taxablePaisa)} />
            </dd>
            <dt className="text-muted-foreground">VAT</dt>
            <dd className="text-right">
              <Money value={paisa(sale.vatPaisa)} />
            </dd>
            <dt className="font-medium">Total</dt>
            <dd className="text-right font-medium">
              <Money value={paisa(sale.totalPaisa)} />
            </dd>
            <dt className="text-muted-foreground">Paid</dt>
            <dd className="text-right">
              <Money value={paisa(sale.settledPaisa)} />
            </dd>
            <dt className="font-medium">Still owed</dt>
            <dd className="text-right font-medium">
              <Money value={paisa(sale.outstandingPaisa)} />
            </dd>
          </dl>
          {sale.settlements.length > 0 ? (
            <ul className="flex flex-col gap-2" aria-label="Payments">
              {sale.settlements.map((settlement) => (
                <li
                  key={settlement.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <span>
                    {formatDate(settlement.businessDate)}
                    {settlement.reference ? ` · ${settlement.reference}` : ""}
                    {settlement.createdBy ? ` · ${settlement.createdBy.name}` : ""}
                  </span>
                  <Money value={paisa(settlement.amountPaisa)} className="font-medium" />
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** D-159 (Q-ORG13): the buying entity pays the selling entity, account to account. */
function SettleForm({
  transfer,
  sale,
  onDone,
}: {
  transfer: TransferDto;
  sale: IntercompanySaleDto;
  onDone: () => void;
}) {
  const mutation = useInventoryMutation();
  const [id] = useState(() => uuidv7());
  const [amount, setAmount] = useState<Paisa | null>(paisa(sale.outstandingPaisa));
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [reference, setReference] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (amount === null || amount <= 0) return setProblem("Enter the amount paid");
        if (amount > sale.outstandingPaisa) return setProblem("More than is still owed");
        if (!fromId) return setProblem(`Choose ${sale.buyer.name}'s account it is paid from`);
        if (!toId) return setProblem(`Choose ${sale.seller.name}'s account it is paid into`);
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/transfers/${transfer.id}/settlements`,
            body: {
              id,
              amountPaisa: amount,
              fromCashAccountId: fromId,
              toCashAccountId: toId,
              reference: reference.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success("Payment recorded");
              onDone();
            },
            onError: (error) => setProblem(errorMessage(error)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Payment for {transfer.number}</DialogTitle>
        <DialogDescription>
          {sale.buyer.name} pays {sale.seller.name}; <Money value={paisa(sale.outstandingPaisa)} />{" "}
          is still owed.
        </DialogDescription>
      </DialogHeader>
      <Field id="settle-amount" label="Amount" required>
        <MoneyInput id="settle-amount" value={amount} onChange={setAmount} />
      </Field>
      <Field id="settle-from" label={`Paid from (${transfer.toBranch.code})`} required>
        <MoneyAccountSelect
          id="settle-from"
          branchId={transfer.toBranch.id}
          value={fromId}
          onChange={setFromId}
        />
      </Field>
      <Field id="settle-to" label={`Paid into (${transfer.fromBranch.code})`} required>
        <MoneyAccountSelect
          id="settle-to"
          branchId={transfer.fromBranch.id}
          value={toId}
          onChange={setToId}
        />
      </Field>
      <Field id="settle-reference" label="Reference" hint="Optional, e.g. the bank transfer number">
        <Input
          id="settle-reference"
          value={reference}
          maxLength={100}
          onChange={(event) => setReference(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Record payment
        </Button>
      </DialogFooter>
    </form>
  );
}

/** INV-04: one transfer — its lines through request, dispatch and receipt, and its history. */
export function TransferPage({ id }: { id: string }) {
  const { can } = useSession();
  const mutation = useInventoryMutation();
  const transfer = useQuery({
    queryKey: inventoryKeys.document("transfers", id),
    queryFn: () => api.get<TransferDto>(`/transfers/${id}`),
  });
  const [mode, setMode] = useState<"dispatch" | "receive" | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [settling, setSettling] = useState(false);
  const crumbs = [{ label: "Transfers", href: "/inventory/transfers" }];

  if (transfer.isPending || transfer.isError)
    return (
      <>
        <PageHeader title="Transfer" breadcrumbs={crumbs} />
        {transfer.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={transfer.error} onRetry={() => void transfer.refetch()} />
        )}
      </>
    );
  const data = transfer.data;
  const showCost = can("cost.view");
  const shortages = data.lines.filter((line) => line.shortageMilli > 0);

  const primary =
    data.status === "requested" && can("transfer.dispatch") ? (
      <Button onClick={() => setMode("dispatch")}>
        <Truck aria-hidden />
        Dispatch
      </Button>
    ) : data.status === "dispatched" && can("transfer.receive") ? (
      <Button onClick={() => setMode("receive")}>
        <PackageCheck aria-hidden />
        Receive
      </Button>
    ) : undefined;

  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<TransferStatusBadge status={data.status} />}
        facts={[
          { label: "From", value: `${data.fromBranch.code} · ${data.fromBranch.name}` },
          { label: "To", value: `${data.toBranch.code} · ${data.toBranch.name}` },
          ...(showCost && data.valuePaisa != null
            ? [{ label: "Value", value: <Money value={paisa(data.valuePaisa)} /> }]
            : []),
          ...(data.challanNo
            ? [{ label: "Mushak-6.5", value: <span className="font-mono">{data.challanNo}</span> }]
            : []),
          ...(data.intercompany
            ? [
                {
                  label: "Inter-company sale",
                  value: `${data.intercompany.seller.code} → ${data.intercompany.buyer.code}`,
                },
                ...(data.intercompany.invoiceNo
                  ? [
                      {
                        label: "Mushak-6.3",
                        value: <span className="font-mono">{data.intercompany.invoiceNo}</span>,
                      },
                      {
                        label: "Still owed",
                        value: <Money value={paisa(data.intercompany.outstandingPaisa)} />,
                      },
                    ]
                  : []),
              ]
            : []),
        ]}
        primaryAction={primary}
        actions={[
          ...(data.challanNo
            ? [
                {
                  label: "Challan (Mushak-6.5)",
                  icon: FileText,
                  onSelect: () => void downloadChallan(data.id, data.number),
                },
              ]
            : []),
          ...(data.intercompany?.invoiceNo
            ? [
                {
                  label: "Invoice (Mushak-6.3)",
                  icon: FileText,
                  onSelect: () => void downloadInvoice(data.id, data.number),
                },
              ]
            : []),
          ...(data.intercompany &&
          data.intercompany.invoiceNo &&
          data.intercompany.outstandingPaisa > 0 &&
          can("cash_transfer.create")
            ? [{ label: "Record a payment", icon: HandCoins, onSelect: () => setSettling(true) }]
            : []),
          ...(data.status === "requested" && (can("transfer.create") || can("transfer.dispatch"))
            ? [
                {
                  label: "Cancel transfer",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setCancelling(true),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "lines",
            label: "Items",
            content: (
              <div className="flex flex-col gap-3">
                {data.status === "cancelled" ? (
                  <Alert tone="info" title="Cancelled">
                    {data.cancelReason}
                    {data.cancelledBy ? ` · ${data.cancelledBy.name}` : ""}
                  </Alert>
                ) : null}
                {shortages.length > 0 ? (
                  <Alert
                    tone="warning"
                    title={`${shortages.length} item${shortages.length === 1 ? "" : "s"} arrived short`}
                  >
                    The difference is booked as a transit shortage
                    {data.shortageAdjustment ? (
                      <>
                        {" "}
                        on adjustment{" "}
                        <Link
                          href={`/inventory/adjustments/${data.shortageAdjustment.id}`}
                          className="font-medium text-primary underline-offset-4 hover:underline"
                        >
                          {data.shortageAdjustment.number ?? "draft"}
                        </Link>
                      </>
                    ) : null}
                    .
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Transfer items</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Item</TableHead>
                        <TableHead className="text-right">Requested</TableHead>
                        <TableHead className="text-right">Sent</TableHead>
                        <TableHead className="text-right">Received</TableHead>
                        <TableHead className="text-right">Short</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.lines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell>
                            <div className="flex min-w-40 flex-col">
                              <Link
                                href={`/inventory/stock/${line.variant.id}`}
                                className="font-medium hover:underline"
                              >
                                {itemName(line.variant)}
                              </Link>
                              <span className="font-mono text-xs text-muted-foreground">
                                {line.variant.sku}
                                {line.batches
                                  .filter((entry) => entry.batch?.batchNo)
                                  .map((entry) => ` · ${entry.batch?.batchNo}`)
                                  .join("")}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <Qty
                              value={milliQty(line.requestedMilli)}
                              unit={line.variant.unitCode}
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            {line.dispatchedMilli === null ? (
                              "—"
                            ) : (
                              <Qty value={milliQty(line.dispatchedMilli)} />
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {line.receivedMilli === null ? (
                              "—"
                            ) : (
                              <Qty value={milliQty(line.receivedMilli)} />
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {line.shortageMilli > 0 ? (
                              <Qty
                                value={milliQty(line.shortageMilli)}
                                className="font-medium text-warning-strong"
                              />
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {data.notes ? (
                  <p className="text-sm text-muted-foreground">Notes: {data.notes}</p>
                ) : null}
                <ol
                  className="flex flex-col gap-1 text-sm text-muted-foreground"
                  aria-label="Progress"
                >
                  <li>
                    Requested {formatDateTime(data.requestedAt)}
                    {data.requestedBy ? ` by ${data.requestedBy.name}` : ""}
                  </li>
                  {data.dispatchedAt ? (
                    <li>
                      Dispatched {formatDateTime(data.dispatchedAt)}
                      {data.dispatchedBy ? ` by ${data.dispatchedBy.name}` : ""}
                    </li>
                  ) : null}
                  {data.receivedAt ? (
                    <li>
                      Received {formatDateTime(data.receivedAt)}
                      {data.receivedBy ? ` by ${data.receivedBy.name}` : ""}
                    </li>
                  ) : null}
                </ol>
              </div>
            ),
          },
          ...(data.intercompany
            ? [
                {
                  value: "sale",
                  label: "Inter-company sale",
                  content: <IntercompanySale transfer={data} sale={data.intercompany} />,
                },
              ]
            : []),
        ]}
        timeline={{ entityType: "transfer", entityId: data.id }}
      />
      {mode ? <QuantitiesDialog transfer={data} mode={mode} onClose={() => setMode(null)} /> : null}
      <Dialog open={settling} onOpenChange={setSettling}>
        <DialogContent>
          {settling && data.intercompany ? (
            <SettleForm
              transfer={data}
              sale={data.intercompany}
              onDone={() => setSettling(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${data.number}?`}
        description="Nothing has moved yet, so no stock changes. The transfer stays on record as cancelled."
        confirmLabel="Cancel transfer"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/transfers/${data.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Transfer cancelled");
                setCancelling(false);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}
