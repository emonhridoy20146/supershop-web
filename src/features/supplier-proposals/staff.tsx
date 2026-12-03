"use client";

import {
  businessDateOf,
  paisa,
  PRODUCT_PROPOSAL_STATUSES,
  type CatalogSearchResultDto,
  type DockAppointmentDto,
  type DockConfig,
  type DockSlot,
  type ProductProposalDto,
  type SupplierListItemDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  PackageCheck,
  PackagePlus,
  Truck,
  UserX,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { ProductForm } from "@/features/catalog/product-form";
import { searchSuppliers } from "@/features/procurement/api";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { DockBookingForm } from "./booking-form";
import { closedDaysText, DOCK_STATUS, PROPOSAL_STATUS } from "./model";
import { ProposalFacts, ProposalPhotos } from "./portal";

const keys = {
  proposals: (query: object) => ["product-proposals", query] as const,
  proposal: (id: string) => ["product-proposals", "one", id] as const,
  dock: ["dock-appointments"] as const,
};
const proposalRoute = (id: string) => `/purchasing/product-proposals/${id}`;

// SUP-13 ------------------------------------------------------------------------------------------

const proposalColumns: ColumnDef<ProductProposalDto>[] = [
  {
    id: "name",
    header: "Product",
    cell: ({ row }) => (
      <Link
        href={proposalRoute(row.original.id)}
        className="flex min-w-40 flex-col hover:underline"
      >
        <span className="font-medium">{row.original.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{row.original.number}</span>
      </Link>
    ),
    meta: { label: "Product", csv: (row) => row.name },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => row.original.supplier.name,
    meta: { label: "Supplier", csv: (row) => row.supplier.name },
  },
  {
    id: "pack",
    header: "Pack",
    cell: ({ row }) => row.original.packDescription,
    meta: { label: "Pack", lowPriority: true, csv: (row) => row.packDescription },
  },
  {
    id: "cost",
    header: "Cost",
    cell: ({ row }) => <Money value={paisa(row.original.proposedCostPaisa)} />,
    meta: {
      label: "Cost",
      align: "right",
      csv: (row) => (row.proposedCostPaisa / 100).toFixed(2),
    },
  },
  {
    id: "createdAt",
    header: "Sent",
    cell: ({ row }) => formatDate(row.original.createdAt.slice(0, 10)),
    meta: { label: "Sent", sortField: "createdAt", csv: (row) => row.createdAt },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => {
      const shown = PROPOSAL_STATUS[row.original.status];
      return <Badge tone={shown.tone}>{shown.label}</Badge>;
    },
    meta: { label: "Status", csv: (row) => PROPOSAL_STATUS[row.status].label },
  },
];

/** SUP-13: new products suppliers have offered, waiting for a buyer. */
export function ProductProposalsList() {
  const router = useRouter();
  const screen = useListScreen<ProductProposalDto>({
    screen: "purchasing.product-proposals",
    path: "/product-proposals",
    queryKey: (query) => keys.proposals(query),
    sort: "-createdAt",
    filters: { status: "submitted" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Product proposals"
        description="New products suppliers offer through the portal. Add the ones you will stock to the catalog, then approve the proposal against the item so the supplier is linked to it."
      />
      <DataTable
        {...screen.tableProps}
        columns={proposalColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(proposalRoute(row.id))}
        caption="Product proposals"
        exportName="product-proposals"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...PRODUCT_PROPOSAL_STATUSES.map((status) => ({
                    value: status,
                    label: PROPOSAL_STATUS[status].label,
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
        renderCard={(row) => {
          const shown = PROPOSAL_STATUS[row.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{row.name}</span>
                <Badge tone={shown.tone}>{shown.label}</Badge>
              </div>
              <span className="text-sm">{row.supplier.name}</span>
              <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
                <span>{row.packDescription}</span>
                <Money value={paisa(row.proposedCostPaisa)} className="text-foreground" />
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={PackagePlus}
            title={screen.filtered ? "No proposals match" : "No product proposals"}
            description={
              screen.filtered
                ? "Try another status or clear the filter."
                : "Products suppliers propose in the portal appear here."
            }
          />
        }
      />
    </>
  );
}

const variantTitle = (item: CatalogSearchResultDto) =>
  item.variantName && item.variantName !== item.productName
    ? `${item.productName} · ${item.variantName}`
    : item.productName;

/** SUP-13: one proposal — the facts and photos; list it in the catalog, approve or reject. */
export function ProductProposalPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const approveWith = params.get("approveWith");
  const [deciding, setDeciding] = useState<"approve" | "reject" | null>(
    approveWith ? "approve" : null,
  );
  const proposal = useQuery({
    queryKey: keys.proposal(id),
    queryFn: () => api.get<ProductProposalDto>(`/product-proposals/${id}`),
  });
  const reject = useMutation({
    mutationFn: (note: string) =>
      api.post(`/product-proposals/${id}/decide`, { decision: "reject", note }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["product-proposals"] }),
  });
  const crumbs = [{ label: "Product proposals", href: "/purchasing/product-proposals" }];
  if (proposal.isPending || proposal.isError)
    return (
      <>
        <PageHeader title="Product proposal" breadcrumbs={crumbs} />
        {proposal.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={proposal.error} onRetry={() => void proposal.refetch()} />
        )}
      </>
    );
  const data = proposal.data;
  const open = data.status === "submitted" && can("product.create");
  const shown = PROPOSAL_STATUS[data.status];
  return (
    <>
      <DocumentPage
        title={data.name}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<Badge tone={shown.tone}>{shown.label}</Badge>}
        facts={[
          {
            label: "Supplier",
            value: (
              <Link href={`/suppliers/${data.supplier.id}`} className="hover:underline">
                {data.supplier.name}
              </Link>
            ),
          },
          { label: "Proposal", value: <span className="font-mono">{data.number}</span> },
          { label: "Sent", value: formatDateTime(data.createdAt) },
          ...(data.variant
            ? [
                {
                  label: "Catalog item",
                  value: (
                    <span>
                      {data.variant.name}{" "}
                      <span className="font-mono text-muted-foreground">({data.variant.sku})</span>
                    </span>
                  ),
                },
              ]
            : []),
        ]}
        primaryAction={
          open ? (
            <Button asChild>
              <Link href={`/products/new?fromProposal=${data.id}`}>
                <PackagePlus aria-hidden />
                Add to the catalog
              </Link>
            </Button>
          ) : undefined
        }
        actions={
          open
            ? [
                {
                  label: "Approve against an existing item",
                  icon: CheckCircle2,
                  onSelect: () => setDeciding("approve"),
                },
                {
                  label: "Reject",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setDeciding("reject"),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "proposal",
            label: "Proposal",
            content: (
              <div className="flex max-w-3xl flex-col gap-4">
                <ProposalFacts proposal={data} />
                <ProposalPhotos
                  proposal={data}
                  src={(fileId) => `/api/v1/product-proposals/${data.id}/images/${fileId}`}
                />
                {data.decidedAt ? (
                  <p className="text-sm text-muted-foreground">
                    {shown.label} {formatDateTime(data.decidedAt)}
                    {data.decidedBy ? ` by ${data.decidedBy.name}` : ""}
                    {data.decisionNote ? `: ${data.decisionNote}` : ""}
                  </p>
                ) : null}
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "product_proposal", entityId: data.id }}
      />
      <Dialog
        open={deciding === "approve"}
        onOpenChange={(value) => {
          if (value) return;
          setDeciding(null);
          if (approveWith) router.replace(proposalRoute(id));
        }}
      >
        <DialogContent>
          {deciding === "approve" ? (
            <ApproveForm
              proposal={data}
              variantId={approveWith}
              onDone={() => {
                setDeciding(null);
                if (approveWith) router.replace(proposalRoute(id));
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deciding === "reject"}
        onOpenChange={(value) => (value ? undefined : setDeciding(null))}
        title={`Reject ${data.number}?`}
        description="Say why; the supplier sees it in the portal."
        confirmLabel="Reject"
        destructive
        requireReason
        pending={reject.isPending}
        onConfirm={(note) =>
          reject.mutate(note, {
            onSuccess: () => {
              toast.success("Proposal rejected");
              setDeciding(null);
            },
            onError: (failure) => toast.error(errorMessage(failure)),
          })
        }
      />
    </>
  );
}

function ApproveForm({
  proposal,
  variantId,
  onDone,
}: {
  proposal: ProductProposalDto;
  /** The item just added from this proposal. */
  variantId: string | null;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<CatalogSearchResultDto | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const added = useQuery({
    queryKey: ["variant", variantId],
    queryFn: () =>
      api.get<{ id: string; sku: string; name: string }>(`/variants/${variantId ?? ""}`),
    enabled: Boolean(variantId),
  });
  const chosen = variantId ?? picked?.variantId ?? null;
  const approve = useMutation({
    mutationFn: (chosenId: string) =>
      api.post(`/product-proposals/${proposal.id}/decide`, {
        decision: "approve",
        variantId: chosenId,
        note: note.trim() || null,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["product-proposals"] }),
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!chosen) return setProblem("Choose the catalog item it became");
        setProblem(null);
        approve.mutate(chosen, {
          onSuccess: () => {
            toast.success(`${proposal.number} approved`);
            onDone();
          },
          onError: (failure) =>
            setProblem(
              failure instanceof ApiError && failure.rule === "PRODUCT_PROPOSAL_STATE"
                ? "This proposal has already been decided or withdrawn"
                : errorMessage(failure),
            ),
        });
      }}
    >
      <DialogHeader>
        <DialogTitle>Approve {proposal.number}</DialogTitle>
        <DialogDescription>
          {proposal.supplier.name} is linked to the item as one of its products, with its own code
          and the cost it proposed.
        </DialogDescription>
      </DialogHeader>
      {variantId ? (
        <Field id="approve-item" label="Catalog item">
          {added.isPending ? (
            <PageSkeleton rows={1} />
          ) : added.isError ? (
            <ErrorState error={added.error} onRetry={() => void added.refetch()} />
          ) : (
            <p id="approve-item" className="text-sm">
              {added.data.name}{" "}
              <span className="font-mono text-muted-foreground">({added.data.sku})</span>, just
              added
            </p>
          )}
        </Field>
      ) : (
        <Field id="approve-variant" label="Catalog item" required>
          <EntityPicker<CatalogSearchResultDto>
            id="approve-variant"
            value={picked}
            onChange={setPicked}
            search={searchCatalog}
            onScan={async (code) => (await searchCatalog(code))[0] ?? null}
            getKey={(item) => item.variantId}
            renderOption={(item) => (
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{variantTitle(item)}</span>
                <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
              </span>
            )}
            renderValue={variantTitle}
            placeholder="Search by name or SKU, or scan a barcode"
            queryKey={["catalog", "search"]}
          />
        </Field>
      )}
      <Field id="approve-note" label="Note for the supplier" hint="Optional">
        <Textarea
          id="approve-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={approve.isPending}>
          <PackageCheck aria-hidden />
          Approve
        </Button>
      </DialogFooter>
    </form>
  );
}

/** CAT-02 from SUP-13: the product form pre-filled from a supplier's proposal. */
export function ProductFromProposal({ proposalId }: { proposalId: string }) {
  const router = useRouter();
  const proposal = useQuery({
    queryKey: keys.proposal(proposalId),
    queryFn: () => api.get<ProductProposalDto>(`/product-proposals/${proposalId}`),
  });
  const crumbs = [{ label: "Products", href: "/products" }, { label: "Add" }];
  if (proposal.isPending || proposal.isError)
    return (
      <>
        <PageHeader title="Add product" breadcrumbs={crumbs} />
        {proposal.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={proposal.error} onRetry={() => void proposal.refetch()} />
        )}
      </>
    );
  const data = proposal.data;
  return (
    <>
      <PageHeader title="Add product" breadcrumbs={crumbs} />
      <Alert tone="info" title={`From ${data.supplier.name}'s proposal ${data.number}`}>
        The name, barcode, MRP and shelf life come from the proposal; choose the category and set
        the selling price. Once added you approve the proposal against it.{" "}
        <Link href={proposalRoute(data.id)} className="underline">
          Back to the proposal
        </Link>
      </Alert>
      <ProductForm
        prefill={{
          name: data.name,
          description: data.description,
          shelfLifeDays: data.shelfLifeDays,
          mrpPaisa: data.proposedMrpPaisa,
          barcode: data.barcode,
        }}
        onCreated={({ variantId }) =>
          router.push(`${proposalRoute(data.id)}?approveWith=${variantId}`)
        }
      />
    </>
  );
}

// SUP-16 ------------------------------------------------------------------------------------------

function useDockConfig(branchId: string) {
  return useQuery({
    queryKey: ["settings", "purchasing.dock", branchId],
    queryFn: async () => {
      const settings = await api.get<{ key: string; value: unknown }[]>("/settings", {
        query: { branchId },
      });
      const found = settings.find((setting) => setting.key === "purchasing.dock");
      return (found?.value ?? null) as DockConfig | null;
    },
  });
}

/** SUP-16: the branch's receiving dock for a day — capacity, appointments, arrivals. */
export function DockBoard() {
  const { can, activeBranch } = useSession();
  const queryClient = useQueryClient();
  const [date, setDate] = useState(() => businessDateOf(new Date()));
  const [booking, setBooking] = useState(false);
  const [cancelling, setCancelling] = useState<DockAppointmentDto | null>(null);
  const branchId = activeBranch?.id ?? "";
  const config = useDockConfig(branchId);
  const slots = useQuery({
    queryKey: [...keys.dock, "slots", branchId, date],
    queryFn: () => api.get<DockSlot[]>("/dock-appointments/slots", { query: { branchId, date } }),
    enabled: Boolean(branchId) && Boolean(date),
  });
  const appointments = useQuery({
    queryKey: [...keys.dock, "list", branchId, date],
    queryFn: () =>
      api.list<DockAppointmentDto>("/dock-appointments", {
        query: { branchId, date, pageSize: 100, sort: "startsAt" },
      }),
    enabled: Boolean(branchId) && Boolean(date),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.dock });
  const status = useMutation({
    mutationFn: ({ id, next }: { id: string; next: "arrived" | "completed" | "no_show" }) =>
      api.post(`/dock-appointments/${id}/status`, { status: next }),
    onSuccess: refresh,
  });
  const cancel = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post(`/dock-appointments/${id}/cancel`, { reason }),
    onSuccess: refresh,
  });
  const manage = can("grn.create");
  const setStatus = (row: DockAppointmentDto, next: "arrived" | "completed" | "no_show") =>
    status.mutate(
      { id: row.id, next },
      {
        onSuccess: () => toast.success(`${row.number}: ${DOCK_STATUS[next].label.toLowerCase()}`),
        onError: (failure) => toast.error(errorMessage(failure)),
      },
    );
  const enabled = config.data?.enabled ?? false;
  return (
    <>
      <PageHeader
        title="Receiving dock"
        description="Delivery appointments at this branch's dock: who is coming when, who has arrived, and how full each slot is. Suppliers book from the portal; you can book for them."
        actions={
          manage && enabled
            ? [
                {
                  label: "Book for a supplier",
                  icon: CalendarPlus,
                  onSelect: () => setBooking(true),
                },
              ]
            : []
        }
      />
      {config.isSuccess && !enabled ? (
        <Alert tone="info" title="Delivery appointments are off for this branch">
          Turn them on, with the bays and hours, under{" "}
          <Link href="/settings/rules" className="underline">
            Settings → Rules → Delivery appointments
          </Link>
          .
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dock-day">Day</Label>
          <Input
            id="dock-day"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="w-44"
          />
        </div>
        {config.data ? (
          <p className="text-sm text-muted-foreground">
            {config.data.docks} bay{config.data.docks === 1 ? "" : "s"} · {config.data.opensAt}–
            {config.data.closesAt} · {config.data.slotMinutes}-minute slots
            {closedDaysText(config.data.closedWeekdays)
              ? ` · ${closedDaysText(config.data.closedWeekdays)}`
              : ""}
          </p>
        ) : null}
      </div>
      <section className="flex flex-col gap-2" aria-labelledby="dock-slots-title">
        <h2 id="dock-slots-title" className="font-semibold">
          Slots
        </h2>
        {slots.isPending ? (
          <PageSkeleton rows={1} />
        ) : slots.isError ? (
          <ErrorState error={slots.error} onRetry={() => void slots.refetch()} />
        ) : slots.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">The dock is closed this day.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6" aria-label="Slots">
            {slots.data.map((slot) => (
              <li
                key={slot.startTime}
                className={`flex flex-col rounded-md border p-2 text-sm ${slot.free === 0 ? "bg-muted" : "bg-card"}`}
              >
                <span className="font-medium tabular-nums">
                  {slot.startTime}–{slot.endTime}
                </span>
                <span className="text-xs text-muted-foreground">
                  {slot.free === 0 ? "Full" : `${slot.free} of ${slot.capacity} free`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2" aria-labelledby="dock-list-title">
        <h2 id="dock-list-title" className="font-semibold">
          Appointments
        </h2>
        {appointments.isPending ? (
          <PageSkeleton rows={3} />
        ) : appointments.isError ? (
          <ErrorState error={appointments.error} onRetry={() => void appointments.refetch()} />
        ) : appointments.data.data.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="No appointments this day"
            description="Bookings suppliers make in the portal appear here."
          />
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Appointments">
            {appointments.data.data.map((row) => {
              const shown = DOCK_STATUS[row.status];
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-card p-4"
                >
                  <div className="flex min-w-0 flex-1 basis-64 flex-col gap-0.5 text-sm">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold tabular-nums">
                        {row.startTime}–{row.endTime}
                      </span>
                      <Badge tone={shown.tone}>{shown.label}</Badge>
                    </span>
                    <Link
                      href={`/suppliers/${row.supplier.id}`}
                      className="font-medium hover:underline"
                    >
                      {row.supplier.name}
                    </Link>
                    <span className="text-muted-foreground">
                      <span className="font-mono">{row.number}</span>
                      {row.asn ? ` · ${row.asn.number}` : ""}
                      {row.purchaseOrder?.number ? ` · ${row.purchaseOrder.number}` : ""}
                    </span>
                    <span className="text-muted-foreground">
                      {[row.vehicleNo, row.driverName, row.driverPhone]
                        .filter(Boolean)
                        .join(" · ") || "No vehicle details"}
                    </span>
                    {row.note ? <span>{row.note}</span> : null}
                    {row.cancelReason ? (
                      <span className="text-muted-foreground">Cancelled: {row.cancelReason}</span>
                    ) : null}
                  </div>
                  {manage ? (
                    <div className="flex flex-wrap gap-2">
                      {row.status === "booked" ? (
                        <>
                          <Button size="sm" onClick={() => setStatus(row, "arrived")}>
                            <Truck aria-hidden />
                            Arrived
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setStatus(row, "no_show")}
                          >
                            <UserX aria-hidden />
                            Did not come
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setCancelling(row)}
                            aria-label={`Cancel ${row.number}`}
                          >
                            <X aria-hidden />
                            Cancel
                          </Button>
                        </>
                      ) : row.status === "arrived" ? (
                        <Button size="sm" onClick={() => setStatus(row, "completed")}>
                          <PackageCheck aria-hidden />
                          Unloaded
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <Dialog open={booking} onOpenChange={setBooking}>
        <DialogContent className="sm:max-w-xl">
          {booking && activeBranch ? (
            <StaffBooking
              branch={{ id: activeBranch.id, name: activeBranch.name }}
              bookAheadDays={config.data?.bookAheadDays ?? 14}
              onDone={() => {
                setBooking(false);
                void refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(open) => (open ? undefined : setCancelling(null))}
        title={`Cancel ${cancelling?.number ?? "the appointment"}?`}
        description="The slot is freed. Say why; the supplier sees it in the portal."
        confirmLabel="Cancel appointment"
        destructive
        requireReason
        pending={cancel.isPending}
        onConfirm={(reason) => {
          if (!cancelling) return;
          cancel.mutate(
            { id: cancelling.id, reason },
            {
              onSuccess: () => {
                toast.success(`${cancelling.number} cancelled`);
                setCancelling(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          );
        }}
      />
    </>
  );
}

function StaffBooking({
  branch,
  bookAheadDays,
  onDone,
}: {
  branch: { id: string; name: string };
  bookAheadDays: number;
  onDone: () => void;
}) {
  const [supplier, setSupplier] = useState<SupplierListItemDto | null>(null);
  return (
    <DockBookingForm
      title="Book a delivery"
      description={`A time at ${branch.name}'s dock for a supplier who called or wrote in.`}
      branch={branch}
      bookAheadDays={bookAheadDays}
      ready={supplier !== null}
      loadSlots={(branchId, date) =>
        api.get<DockSlot[]>("/dock-appointments/slots", { query: { branchId, date } })
      }
      before={
        <Field id="dock-supplier" label="Supplier" required>
          <EntityPicker<SupplierListItemDto>
            id="dock-supplier"
            value={supplier}
            onChange={setSupplier}
            search={searchSuppliers}
            getKey={(entry) => entry.id}
            renderOption={(entry) => (
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{entry.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{entry.code}</span>
              </span>
            )}
            renderValue={(entry) => `${entry.code} · ${entry.name}`}
            placeholder="Search supplier"
            queryKey={["dock", "supplier-search"]}
          />
        </Field>
      }
      submit={async (body) => {
        if (!supplier) throw new Error("Choose the supplier");
        const created = await api.post<DockAppointmentDto>("/dock-appointments", {
          ...body,
          supplierId: supplier.id,
        });
        toast.success(`${created.number} booked`);
        return created;
      }}
      onDone={onDone}
    />
  );
}
