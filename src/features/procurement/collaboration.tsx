"use client";

import {
  ASN_STATUSES,
  businessDateOf,
  milliQty,
  paisa,
  SUPPLIER_DOCUMENT_TYPES,
  uuidv7,
  type AsnDto,
  type FileDto,
  type GoodsReceiptDto,
  type PurchaseOrderDto,
  type SupplierDocumentDto,
  type SupplierDocumentType,
} from "@supershop/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { FileBadge2, FileUp, PackageCheck, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useListState } from "@/components/data-table/use-list-state";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Label } from "@/components/ui/label";
import { EdiSourceLink } from "@/features/edi/source-link";
import { useSession } from "@/features/auth/session";
import { itemName } from "@/features/inventory/item-name";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { LocationSelect } from "@/features/warehouse/bin-parts";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { useActiveSuppliers, useProcurementMutation } from "./api";
import {
  ASN_STATUS,
  DOCUMENT_STATE,
  DOCUMENT_TYPE_LABELS,
  expiryText,
  proposalRows,
  SUPPLIER_RESPONSE_LABELS,
  type OrderLineRef,
} from "./collaboration-model";

export const asnRoute = (id: string) => `/purchasing/asns/${id}`;

const asnKeys = {
  list: (query: object) => ["procurement", "asns", query] as const,
  one: (id: string) => ["procurement", "asns", "one", id] as const,
  documents: (supplierId: string) => ["procurement", "supplier-documents", supplierId] as const,
};

/** A purchase order's lines as the supplier's answer refers to them. */
export function orderLineRefs(order: PurchaseOrderDto): OrderLineRef[] {
  return order.lines.map((line) => ({
    itemId: line.id,
    lineNo: line.lineNo,
    name: itemName(line.variant),
    unitCode: line.variant.unitCode,
    qtyMilli: line.qtyMilli,
    receivedMilli: line.receivedMilli,
    costPaisa: line.costPaisa ?? null,
  }));
}

/** The proposed lines next to the order's own values. */
export function ProposalList({
  lines,
  showCost,
}: {
  lines: ReturnType<typeof proposalRows>;
  showCost: boolean;
}) {
  if (lines.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-col gap-1" aria-label="Proposed changes">
      {lines.map((line) => (
        <li key={line.lineNo} className="flex flex-wrap gap-x-2">
          <span className="font-medium">
            Line {line.lineNo}, {line.name}:
          </span>
          {line.proposedQtyMilli !== null ? (
            <span>
              <Qty value={milliQty(line.qtyMilli)} unit={line.unitCode} /> →{" "}
              <Qty
                value={milliQty(line.proposedQtyMilli)}
                unit={line.unitCode}
                className="font-medium"
              />
            </span>
          ) : null}
          {showCost && line.proposedCostPaisa !== null ? (
            <span>
              cost {line.costPaisa === null ? "—" : <Money value={paisa(line.costPaisa)} />} →{" "}
              <Money value={paisa(line.proposedCostPaisa)} className="font-medium" />
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** SRM-08: how the supplier answered this order in the portal, shown to buyers. */
export function SupplierAnswerAlert({ order }: { order: PurchaseOrderDto }) {
  const answer = order.supplierResponse;
  if (!answer) return null;
  const rows = proposalRows(orderLineRefs(order), answer);
  const tone =
    answer.response === "confirmed"
      ? "success"
      : answer.response === "declined"
        ? "destructive"
        : "warning";
  return (
    <Alert
      tone={tone}
      title={`${SUPPLIER_RESPONSE_LABELS[answer.response]} by the supplier · ${formatDateTime(answer.respondedAt)}`}
    >
      {answer.note ? <p>“{answer.note}”</p> : null}
      {answer.proposal?.expectedDate ? (
        <p className="mt-1">
          Proposed delivery: <strong>{formatDate(answer.proposal.expectedDate)}</strong>
          {order.expectedDate ? ` (ordered for ${formatDate(order.expectedDate)})` : ""}
        </p>
      ) : null}
      <ProposalList lines={rows} showCost={order.totalPaisa != null} />
      {answer.response === "changes_proposed" ? (
        <p className="mt-2">
          The order itself is unchanged: amend it or cancel it and raise a new one if you agree.
        </p>
      ) : answer.response === "declined" ? (
        <p className="mt-2">Cancel the order or find another supplier.</p>
      ) : null}
      <p className="mt-1 text-xs">Answered by {answer.respondedBy}</p>
    </Alert>
  );
}

/** SRM-07: the shipping notices the supplier sent against this order. */
export function OrderAsns({ orderId }: { orderId: string }) {
  const { can } = useSession();
  const asns = useQuery({
    queryKey: asnKeys.list({ purchaseOrderId: orderId }),
    queryFn: () =>
      api.list<AsnDto>("/asns", { query: { purchaseOrderId: orderId, pageSize: 100 } }),
    enabled: can("grn.view"),
  });
  const rows = asns.data?.data ?? [];
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="order-asns" className="flex flex-col gap-2">
      <h2 id="order-asns" className="text-sm font-medium">
        Shipping notices from the supplier
      </h2>
      <ul className="flex flex-col divide-y rounded-md border text-sm">
        {rows.map((asn) => {
          const style = ASN_STATUS[asn.status];
          return (
            <li key={asn.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
              <Link href={asnRoute(asn.id)} className="font-mono font-medium hover:underline">
                {asn.number}
              </Link>
              <span className="text-muted-foreground">
                {asn.expectedAt ? `Arrives ${formatDateTime(asn.expectedAt)}` : "No arrival time"}
                {" · "}
                {asn.lines.length} line{asn.lines.length === 1 ? "" : "s"}
              </span>
              <span className="ml-auto">
                <StatusBadge status={style.status} label={style.label} />
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** SRM-07: advance shipping notices from suppliers, received into draft goods receipts. */
export function AsnsList() {
  const router = useRouter();
  const suppliers = useActiveSuppliers();
  const list = useListState({ sort: "-submittedAt", filters: { status: "", supplierId: "" } });
  const { state, update } = list;
  const query = {
    page: state.page,
    pageSize: state.pageSize,
    ...(state.filters.status ? { status: state.filters.status } : {}),
    ...(state.filters.supplierId ? { supplierId: state.filters.supplierId } : {}),
  };
  const asns = useQuery({
    queryKey: asnKeys.list(query),
    queryFn: () => api.list<AsnDto>("/asns", { query }),
    placeholderData: keepPreviousData,
  });
  const activeCount = [state.filters.status, state.filters.supplierId].filter(Boolean).length;
  const columns: ColumnDef<AsnDto>[] = [
    {
      id: "number",
      header: "Notice",
      cell: ({ row }) => (
        <Link href={asnRoute(row.original.id)} className="font-mono font-medium hover:underline">
          {row.original.number}
        </Link>
      ),
      meta: { label: "Notice", csv: (entry) => entry.number },
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => row.original.supplier.name,
      meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
    },
    {
      id: "order",
      header: "Order",
      cell: ({ row }) => (
        <span className="font-mono">{row.original.purchaseOrder.number ?? "—"}</span>
      ),
      meta: { label: "Order", csv: (entry) => entry.purchaseOrder.number ?? "" },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.code,
      meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch.code },
    },
    {
      id: "expected",
      header: "Arrives",
      cell: ({ row }) => (row.original.expectedAt ? formatDateTime(row.original.expectedAt) : "—"),
      meta: { label: "Arrives", csv: (entry) => entry.expectedAt ?? "" },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = ASN_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (entry) => ASN_STATUS[entry.status].label },
    },
  ];
  return (
    <>
      <PageHeader
        title="Shipping notices"
        description="What suppliers say they have sent against open orders. Receive one to start a goods receipt filled from it."
      />
      <DataTable
        screen="purchasing.asns"
        columns={columns}
        rows={asns.data?.data}
        total={asns.data?.meta.total}
        loading={asns.isPending}
        error={asns.error}
        onRetry={() => void asns.refetch()}
        page={state.page}
        pageSize={state.pageSize}
        sort={state.sort}
        onPageChange={(page) => update({ page })}
        onPageSizeChange={(pageSize) => update({ pageSize })}
        onSortChange={(sort) => update({ sort })}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(asnRoute(entry.id))}
        caption="Advance shipping notices"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...ASN_STATUSES.map((value) => ({ value, label: ASN_STATUS[value].label })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "supplierId",
                label: "Supplier",
                value: state.filters.supplierId || "any",
                options: [
                  { value: "any", label: "Any supplier" },
                  ...(suppliers.data ?? []).map((supplier) => ({
                    value: supplier.id,
                    label: supplier.name,
                  })),
                ],
                onChange: (value) => update({ supplierId: value === "any" ? "" : value }),
              },
            ]}
            activeCount={activeCount}
            onClear={() => update({ status: "", supplierId: "" })}
          />
        }
        renderCard={(entry) => {
          const style = ASN_STATUS[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{entry.number}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">{entry.supplier.name}</span>
              <span className="text-sm text-muted-foreground">
                Order {entry.purchaseOrder.number ?? "—"}
                {entry.expectedAt ? ` · arrives ${formatDateTime(entry.expectedAt)}` : ""}
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={Truck}
            title={activeCount > 0 ? "No notices match" : "No shipping notices"}
            description="Suppliers send them from the supplier portal when they dispatch an order."
          />
        }
      />
    </>
  );
}

/** SRM-07: one shipping notice and receiving it into a draft goods receipt. */
export function AsnPage({ id }: { id: string }) {
  const { can } = useSession();
  const asn = useQuery({
    queryKey: asnKeys.one(id),
    queryFn: () => api.get<AsnDto>(`/asns/${encodeURIComponent(id)}`),
  });
  const [receiving, setReceiving] = useState(false);
  const crumbs = [{ label: "Shipping notices", href: "/purchasing/asns" }];
  if (asn.isPending || asn.isError)
    return (
      <>
        <PageHeader title="Shipping notice" breadcrumbs={crumbs} />
        {asn.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={asn.error} onRetry={() => void asn.refetch()} />
        )}
      </>
    );
  const data = asn.data;
  const style = ASN_STATUS[data.status];
  const canReceive = data.status === "submitted" && can("grn.create");
  const facts: { label: string; value: ReactNode }[] = [
    {
      label: "Supplier",
      value: (
        <Link href={`/suppliers/${data.supplier.id}`} className="hover:underline">
          {data.supplier.name}
        </Link>
      ),
    },
    {
      label: "Order",
      value: (
        <Link
          href={`/purchasing/orders/${data.purchaseOrder.id}`}
          className="font-mono hover:underline"
        >
          {data.purchaseOrder.number ?? "Order"}
        </Link>
      ),
    },
    { label: "Branch", value: data.branch.code },
    ...(data.expectedAt ? [{ label: "Arrives", value: formatDateTime(data.expectedAt) }] : []),
    {
      label: "Came",
      value: (
        <EdiSourceLink
          entityId={data.id}
          query={{ purchaseOrderId: data.purchaseOrder.id, documentType: "asn" }}
          fallback="From the portal"
        />
      ),
    },
  ];
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={facts}
        primaryAction={
          data.goodsReceipt ? (
            <Button variant="outline" asChild>
              <Link href={`/purchasing/receipts/${data.goodsReceipt.id}`}>
                <PackageCheck aria-hidden />
                Open the goods receipt
              </Link>
            </Button>
          ) : canReceive ? (
            <Button onClick={() => setReceiving(true)}>
              <PackageCheck aria-hidden />
              Receive
            </Button>
          ) : undefined
        }
        tabs={[
          {
            value: "lines",
            label: `Lines (${data.lines.length})`,
            content: (
              <div className="flex flex-col gap-3 text-sm">
                <p className="text-muted-foreground">
                  Sent {formatDateTime(data.submittedAt)}
                  {data.vehicleNo ? ` · vehicle ${data.vehicleNo}` : ""}
                </p>
                {data.note ? <p>Note from the supplier: {data.note}</p> : null}
                <ul className="flex flex-col divide-y rounded-md border">
                  {data.lines.map((line) => (
                    <li
                      key={`${line.lineNo}`}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3"
                    >
                      <span className="flex min-w-0 flex-1 basis-48 flex-col">
                        <span className="font-medium">{itemName(line.variant)}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {line.variant.sku}
                        </span>
                      </span>
                      <Qty value={milliQty(line.qtyMilli)} className="font-medium" />
                      <span className="text-muted-foreground">
                        {line.batchNo ? `Batch ${line.batchNo}` : "No batch"}
                        {line.expiryDate ? ` · expires ${formatDate(line.expiryDate)}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "asn", entityId: data.id }}
      />
      <Dialog open={receiving} onOpenChange={setReceiving}>
        <DialogContent>
          {receiving ? <ReceiveForm asn={data} onDone={() => setReceiving(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReceiveForm({ asn, onDone }: { asn: AsnDto; onDone: () => void }) {
  const router = useRouter();
  const mutation = useProcurementMutation<GoodsReceiptDto>();
  const [goodsReceiptId] = useState(uuidv7);
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [locationId, setLocationId] = useState("");
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            method: "post",
            path: `/asns/${asn.id}/receive`,
            body: {
              goodsReceiptId,
              supplierInvoiceNo: invoiceNo.trim() || null,
              supplierInvoiceDate: invoiceDate || null,
              locationId: locationId || null,
            },
          },
          {
            onSuccess: (receipt) => {
              toast.success("Draft goods receipt made from the notice");
              onDone();
              router.push(`/purchasing/receipts/${receipt.id}`);
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Receive {asn.number}</DialogTitle>
        <DialogDescription>
          A draft goods receipt is filled from the notice at the order&apos;s costs, with its
          batches and expiry dates. Count the goods, correct the draft, then post it.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="asn-invoice" label="Supplier bill number" hint="Optional">
          <Input
            id="asn-invoice"
            value={invoiceNo}
            maxLength={60}
            onChange={(event) => setInvoiceNo(event.target.value)}
          />
        </Field>
        <Field id="asn-invoice-date" label="Bill date" hint="Optional">
          <Input
            id="asn-invoice-date"
            type="date"
            value={invoiceDate}
            max={businessDateOf(new Date())}
            onChange={(event) => setInvoiceDate(event.target.value)}
          />
        </Field>
        <Field id="asn-location" label="Put away in" hint="Optional; the receiving area otherwise">
          <LocationSelect id="asn-location" value={locationId} onChange={setLocationId} />
        </Field>
      </div>
      <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Make draft receipt
        </Button>
      </DialogFooter>
    </form>
  );
}

/** SRM-10: a supplier's licences, certificates and agreements with their expiry. */
export function SupplierDocumentsTab({ supplierId }: { supplierId: string }) {
  const { can } = useSession();
  const canManage = can("supplier.manage");
  const [showAll, setShowAll] = useState(false);
  const documents = useQuery({
    queryKey: [...asnKeys.documents(supplierId), showAll],
    queryFn: () =>
      api.get<SupplierDocumentDto[]>("/supplier-documents", {
        query: { supplierId, status: showAll ? "all" : "active" },
      }),
  });
  const mutation = useProcurementMutation<SupplierDocumentDto>();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<SupplierDocumentDto | null>(null);
  if (documents.isPending) return <PageSkeleton rows={3} />;
  if (documents.isError)
    return <ErrorState error={documents.error} onRetry={() => void documents.refetch()} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm">
          <Checkbox
            id="documents-all"
            checked={showAll}
            onCheckedChange={(checked) => setShowAll(checked === true)}
          />
          <Label htmlFor="documents-all">Show withdrawn documents</Label>
        </div>
        {canManage ? (
          <Button onClick={() => setAdding(true)}>
            <FileUp aria-hidden />
            Add document
          </Button>
        ) : null}
      </div>
      {documents.data.length === 0 ? (
        <EmptyState
          icon={FileBadge2}
          title="No documents"
          description="Trade licence, BIN and TIN certificates, BSTI certificates and agreements — added here or by the supplier in the portal. You are told before one expires."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border" aria-label="Supplier documents">
          {documents.data.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              onRemove={canManage && document.isActive ? () => setRemoving(document) : undefined}
            />
          ))}
        </ul>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          {adding ? (
            <DocumentForm
              path={`/supplier-documents/suppliers/${supplierId}`}
              upload={(body) => mutation.mutateAsync({ method: "post", ...body })}
              onDone={() => {
                setAdding(false);
                void documents.refetch();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? null : setRemoving(null))}
        title={`Withdraw ${removing?.title ?? "the document"}?`}
        description="It stays on file but no longer counts as current. Say why."
        confirmLabel="Withdraw"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) => {
          if (!removing) return;
          mutation.mutate(
            {
              method: "post",
              path: `/supplier-documents/${removing.id}/deactivate`,
              body: { reason },
            },
            {
              onSuccess: () => {
                toast.success("Document withdrawn");
                setRemoving(null);
                void documents.refetch();
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          );
        }}
      />
    </div>
  );
}

/** One document with its state; shared by the back office and the portal. */
export function DocumentRow({
  document,
  onRemove,
  removeLabel = "Withdraw",
  href = document.file.url,
}: {
  document: SupplierDocumentDto;
  onRemove?: () => void;
  removeLabel?: string;
  /** Where the file opens: the portal reads it through its own route. */
  href?: string;
}) {
  const state = DOCUMENT_STATE[document.state];
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 p-3 text-sm">
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="font-medium underline-offset-2 hover:underline"
          >
            {document.title}
          </a>
          <Badge tone="neutral">{DOCUMENT_TYPE_LABELS[document.type]}</Badge>
          {document.isActive ? (
            <Badge tone={state.tone}>{state.label}</Badge>
          ) : (
            <Badge tone="neutral">Withdrawn</Badge>
          )}
        </span>
        <span>{expiryText(document)}</span>
        <span className="text-xs text-muted-foreground">
          {document.issuedOn ? `Issued ${formatDate(document.issuedOn)} · ` : ""}
          Added {formatDate(document.uploadedAt)}
          {document.uploadedBySupplier ? " by the supplier" : ""}
        </span>
      </div>
      {onRemove ? (
        <Button variant="ghost" size="sm" onClick={onRemove}>
          {removeLabel}
        </Button>
      ) : null}
    </li>
  );
}

/** Adds a document: choose the file, then say what it is and when it runs out. */
export function DocumentForm({
  path,
  upload,
  onDone,
}: {
  path: string;
  upload: (input: { path: string; body: unknown }) => Promise<unknown>;
  onDone: () => void;
}) {
  const [id] = useState(uuidv7);
  const [file, setFile] = useState<FileDto | null>(null);
  const [type, setType] = useState<SupplierDocumentType | "">("");
  const [title, setTitle] = useState("");
  const [issuedOn, setIssuedOn] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file) return setProblem("Choose the file");
        if (!type) return setProblem("Choose what kind of document it is");
        if (title.trim() === "") return setProblem("Give it a title");
        if (issuedOn && expiresOn && expiresOn < issuedOn)
          return setProblem("Expires before it was issued");
        setProblem(null);
        setSaving(true);
        upload({
          path,
          body: {
            id,
            type,
            title: title.trim(),
            fileId: file.id,
            issuedOn: issuedOn || null,
            expiresOn: expiresOn || null,
          },
        })
          .then(() => {
            toast.success("Document added");
            onDone();
          })
          .catch((failure: unknown) => setProblem(errorMessage(failure)))
          .finally(() => setSaving(false));
      }}
    >
      <DialogHeader>
        <DialogTitle>Add a document</DialogTitle>
        <DialogDescription>
          A PDF or a photo, up to 10 MB. Give the expiry date so reminders go out before it runs
          out.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-3">
        <ImageUploadButton purpose="supplier_document" onUploaded={setFile}>
          <FileUp aria-hidden />
          {file ? "Choose another file" : "Choose the file"}
        </ImageUploadButton>
        <span className="text-sm text-muted-foreground">
          {file ? "File uploaded" : "No file yet"}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="document-type" label="Kind" required>
          <SelectControl
            id="document-type"
            value={type}
            onChange={(value) => setType(value as SupplierDocumentType)}
            placeholder="Choose"
            options={SUPPLIER_DOCUMENT_TYPES.map((value) => ({
              value,
              label: DOCUMENT_TYPE_LABELS[value],
            }))}
          />
        </Field>
        <Field id="document-title" label="Title" required>
          <Input
            id="document-title"
            value={title}
            maxLength={160}
            placeholder="e.g. Trade licence 2027"
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <Field id="document-issued" label="Issued on" hint="Optional">
          <Input
            id="document-issued"
            type="date"
            value={issuedOn}
            onChange={(event) => setIssuedOn(event.target.value)}
          />
        </Field>
        <Field id="document-expires" label="Expires on" hint="Leave empty if it never expires">
          <Input
            id="document-expires"
            type="date"
            value={expiresOn}
            min={issuedOn || undefined}
            onChange={(event) => setExpiresOn(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving} aria-busy={saving}>
          Add document
        </Button>
      </DialogFooter>
    </form>
  );
}
