"use client";

import {
  bdMobileSchema,
  formatQty,
  milliQty,
  uuidv7,
  type GatePassDto,
  type GoodsReceiptDto,
  type GoodsReceiptListItemDto,
  type PickListDto,
  type ShipmentDto,
  type TransferDto,
  type VehicleDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Forward, PackageCheck, Plus, Printer, Trash2, Truck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { BarcodeSvg } from "@/components/barcode-svg";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { Skeleton } from "@/components/ui/misc";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useLocations } from "@/features/inventory/api";
import { itemName } from "@/features/inventory/item-name";
import { serialsRefusal, useSerialPrompt } from "@/features/serials/serial-prompt";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatRelative } from "@/lib/format";
import { useWarehouseMutation, useWarehouseStaff, warehouseKeys } from "./api";
import {
  driverText,
  previewDiscrepancies,
  receiveProblems,
  allocatedByVariant,
  crossDockBody,
  SHIPMENT_STATUS,
  staffLabel,
  VEHICLE_TYPE_LABELS,
  type Allocation,
  type ReceiveCount,
} from "./distribution";
import { WarehouseNav } from "./nav";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const qty = (value: number, unit: string) => `${formatQty(milliQty(value))} ${unit}`;
const isWeighed = (unitCode: string) => unitCode === "kg" || unitCode === "l";
const route = (id: string) => `/warehouse/shipments/${id}`;

/** WMS-06: packs a requested transfer (its pick lists packed, or none) into a shipment. */
function ShipTransfer({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const mutation = useWarehouseMutation<ShipmentDto>();
  const candidates = useQuery({
    queryKey: [...warehouseKeys.all, "shippable-transfers"],
    queryFn: async () => {
      const [requested, lists] = await Promise.all([
        api.list<TransferDto>("/transfers", {
          query: { direction: "out", status: "requested", pageSize: 100, sort: "createdAt" },
        }),
        api.list<PickListDto>("/pick-lists", { query: { pageSize: 100 } }),
      ]);
      const unpacked = new Set(
        lists.data
          .filter((list) => list.status !== "packed" && list.status !== "cancelled")
          .map((list) => list.transfer?.id),
      );
      return requested.data.filter((transfer) => !unpacked.has(transfer.id));
    },
  });
  const [transferId, setTransferId] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!transferId) return;
        mutation.mutate(
          { method: "post", path: "/shipments", body: { id: uuidv7(), transferId } },
          {
            onSuccess: (made) => {
              toast.success(`Shipment ${made.number} packed`);
              onDone();
              router.push(route(made.id));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Ship a transfer</DialogTitle>
        <DialogDescription>
          Transfers out of this branch whose pick lists are packed (or that were not picked from
          bins). Vehicle and driver can be chosen now or at dispatch.
        </DialogDescription>
      </DialogHeader>
      {candidates.isPending ? (
        <Skeleton className="h-9 w-full" />
      ) : candidates.isError ? (
        <ErrorState error={candidates.error} onRetry={() => void candidates.refetch()} />
      ) : candidates.data.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          No transfer is ready to ship. Pick and pack it first.
        </p>
      ) : (
        <Field
          id="ship-transfer"
          label="Transfer"
          required
          error={tried && !transferId ? "Choose the transfer" : undefined}
        >
          <SelectControl
            id="ship-transfer"
            value={transferId}
            onChange={setTransferId}
            placeholder="Choose"
            invalid={tried && !transferId}
            options={candidates.data.map((transfer) => ({
              value: transfer.id,
              label: `${transfer.number} → ${transfer.toBranch.name} (${transfer.lines.length} products)`,
            }))}
          />
        </Field>
      )}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <PackageCheck aria-hidden />
          Pack shipment
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-08: forwards goods of a posted receipt straight to branches, without put-away. */
function CrossDockForm({ onDone }: { onDone: () => void }) {
  const { activeBranch } = useSession();
  const branches = useAllBranches("active");
  const mutation = useWarehouseMutation<ShipmentDto[]>();
  const [receipt, setReceipt] = useState<GoodsReceiptListItemDto | null>(null);
  const detail = useQuery({
    queryKey: ["purchasing", "receipt", receipt?.id ?? ""],
    queryFn: () => api.get<GoodsReceiptDto>(`/goods-receipts/${receipt?.id}`),
    enabled: Boolean(receipt),
  });
  const [allocations, setAllocations] = useState<Allocation[]>([
    { key: uuidv7(), toBranchId: "", qty: {} },
  ]);
  const [tried, setTried] = useState(false);
  const lines = (detail.data?.lines ?? []).map((line) => ({
    variantId: line.variant.id,
    name: itemName(line.variant),
    unit: line.variant.unitCode,
    receivedMilli: line.qtyMilli + line.freeQtyMilli - line.returnedMilli,
  }));
  const totals = allocatedByVariant(allocations);
  const body = receipt ? crossDockBody(receipt.id, lines, allocations) : null;
  const over = lines.filter((line) => (totals[line.variantId] ?? 0) > line.receivedMilli);
  const chosenBranches = allocations.map((allocation) => allocation.toBranchId).filter(Boolean);
  const problem = !receipt
    ? "Choose the receipt"
    : !body || body.allocations.length === 0
      ? "Send at least one product to a branch"
      : new Set(chosenBranches).size !== chosenBranches.length
        ? "Each branch once"
        : over.length > 0
          ? `More ${over[0]?.name ?? ""} than the receipt brought in`
          : null;
  const branchOptions = (branches.data ?? [])
    .filter((branch) => branch.id !== activeBranch?.id)
    .map((branch) => ({ value: branch.id, label: `${branch.code} · ${branch.name}` }));
  const search = async (q: string) =>
    (
      await api.list<GoodsReceiptListItemDto>("/goods-receipts", {
        query: { status: "posted", q, pageSize: 20, sort: "-businessDate" },
      })
    ).data;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (problem || !body) return;
        mutation.mutate(
          { method: "post", path: "/shipments/cross-dock", body },
          {
            onSuccess: (made) => {
              toast.success(
                `${made.length} shipment${made.length === 1 ? "" : "s"} packed for ${made.map((entry) => entry.toBranch.name).join(", ")}`,
              );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Cross-dock a receipt</DialogTitle>
        <DialogDescription>
          Goods just received here go straight on to stores: one transfer and one packed shipment
          per store, and the receipt&apos;s put-away shrinks by what leaves.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="crossdock-receipt" className="text-sm font-medium">
          Receipt
        </label>
        <EntityPicker<GoodsReceiptListItemDto>
          id="crossdock-receipt"
          value={receipt}
          onChange={(value) => {
            setReceipt(value);
            setAllocations([{ key: uuidv7(), toBranchId: "", qty: {} }]);
          }}
          search={search}
          getKey={(entry) => entry.id}
          renderOption={(entry) => (
            <span className="flex flex-col">
              <span className="font-mono">{entry.number ?? "Draft"}</span>
              <span className="text-xs text-muted-foreground">
                {entry.supplier.name} · {formatDate(entry.businessDate)}
              </span>
            </span>
          )}
          renderValue={(entry) => `${entry.number ?? "Draft"} · ${entry.supplier.name}`}
          placeholder="Receipt number or supplier"
          queryKey={["purchasing", "receipt-search", "posted"]}
        />
      </div>
      {receipt && detail.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {detail.isError ? (
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      ) : null}
      {detail.data
        ? allocations.map((allocation, index) => (
            <fieldset key={allocation.key} className="flex flex-col gap-3 rounded-md border p-3">
              <legend className="px-1 text-sm font-medium">Store {index + 1}</legend>
              <div className="flex items-end gap-2">
                <Field id={`crossdock-branch-${allocation.key}`} label="To" className="flex-1">
                  <SelectControl
                    id={`crossdock-branch-${allocation.key}`}
                    value={allocation.toBranchId}
                    onChange={(toBranchId) =>
                      setAllocations((all) =>
                        all.map((entry) =>
                          entry.key === allocation.key ? { ...entry, toBranchId } : entry,
                        ),
                      )
                    }
                    placeholder="Choose the store"
                    options={branchOptions}
                  />
                </Field>
                {allocations.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove store ${index + 1}`}
                    onClick={() =>
                      setAllocations((all) => all.filter((entry) => entry.key !== allocation.key))
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </div>
              <ul className="flex flex-col gap-2">
                {lines.map((line) => (
                  <li key={line.variantId} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 basis-40 text-sm">
                      {line.name}
                      <span className="block text-xs text-muted-foreground">
                        Received {qty(line.receivedMilli, line.unit)} · sending{" "}
                        {qty(totals[line.variantId] ?? 0, line.unit)} in all
                      </span>
                    </span>
                    <div className="w-36">
                      <QtyInput
                        aria-label={`${line.name} to store ${index + 1}`}
                        value={(() => {
                          const value = allocation.qty[line.variantId];
                          return value === null || value === undefined ? null : milliQty(value);
                        })()}
                        onChange={(value) =>
                          setAllocations((all) =>
                            all.map((entry) =>
                              entry.key === allocation.key
                                ? { ...entry, qty: { ...entry.qty, [line.variantId]: value } }
                                : entry,
                            ),
                          )
                        }
                        unit={line.unit}
                        allowsFraction={isWeighed(line.unit)}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))
        : null}
      {detail.data ? (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() =>
            setAllocations((all) => [...all, { key: uuidv7(), toBranchId: "", qty: {} }])
          }
        >
          <Plus aria-hidden />
          Another store
        </Button>
      ) : null}
      <FormError
        message={(tried ? problem : null) ?? (mutation.error ? errorMessage(mutation.error) : null)}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <Forward aria-hidden />
          Cross-dock
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-06/07: shipments leaving this branch and arriving at it. */
export function ShipmentsScreen() {
  const { can, activeBranch } = useSession();
  const router = useRouter();
  const [dialog, setDialog] = useState<"ship" | "crossdock" | null>(null);
  const screen = useListScreen<ShipmentDto>({
    screen: "warehouse.shipments",
    path: "/shipments",
    queryKey: (query) => warehouseKeys.shipments({ ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { direction: "all", status: "", crossDock: "" },
  });
  const { state, update } = screen;
  const dispatch = can("shipment.dispatch");
  const columns: ColumnDef<ShipmentDto>[] = [
    {
      id: "number",
      header: "Shipment",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
            {row.original.number}
          </Link>
          {row.original.crossDock ? (
            <span>
              <Badge tone="info">Cross-dock</Badge>
            </span>
          ) : null}
        </span>
      ),
      meta: { label: "Shipment", sortField: "number", csv: (entry) => entry.number },
    },
    {
      id: "route",
      header: "From → to",
      cell: ({ row }) => `${row.original.fromBranch.name} → ${row.original.toBranch.name}`,
      meta: {
        label: "From → to",
        csv: (entry) => `${entry.fromBranch.name} → ${entry.toBranch.name}`,
      },
    },
    {
      id: "vehicle",
      header: "Vehicle",
      cell: ({ row }) =>
        row.original.vehicle ? (
          <span className="flex flex-col">
            <span className="font-mono">{row.original.vehicle.regNo}</span>
            <span className="text-xs text-muted-foreground">{driverText(row.original.driver)}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">Not chosen</span>
        ),
      meta: {
        label: "Vehicle",
        lowPriority: true,
        csv: (entry) => entry.vehicle?.regNo ?? "",
      },
    },
    {
      id: "gatePass",
      header: "Gate pass",
      cell: ({ row }) => <span className="font-mono">{row.original.gatePassNo ?? "—"}</span>,
      meta: { label: "Gate pass", lowPriority: true, csv: (entry) => entry.gatePassNo ?? "" },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = SHIPMENT_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (entry) => SHIPMENT_STATUS[entry.status].label },
    },
    {
      id: "dispatchedAt",
      header: "Left",
      cell: ({ row }) =>
        row.original.dispatchedAt ? formatRelative(row.original.dispatchedAt) : "—",
      meta: {
        label: "Left",
        sortField: "dispatchedAt",
        lowPriority: true,
        csv: (entry) => entry.dispatchedAt ?? "",
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Warehouse"
        description="A shipment carries a transfer on a vehicle with a gate pass; the store counts it in against the dispatch note."
        primaryAction={
          dispatch ? (
            <Button onClick={() => setDialog("ship")}>
              <Truck aria-hidden />
              Ship a transfer
            </Button>
          ) : undefined
        }
        actions={
          dispatch && can("transfer.create")
            ? [
                {
                  label: "Cross-dock a receipt",
                  icon: Forward,
                  onSelect: () => setDialog("crossdock"),
                },
              ]
            : []
        }
      />
      <WarehouseNav />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Shipments"
        exportName="shipments"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "direction",
                label: "Direction",
                value: state.filters.direction || "all",
                options: [
                  { value: "all", label: "In and out" },
                  { value: "in", label: "Arriving here" },
                  { value: "out", label: "Leaving here" },
                ],
                onChange: (value) => update({ direction: value }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...Object.entries(SHIPMENT_STATUS).map(([value, style]) => ({
                    value,
                    label: style.label,
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "crossDock",
                label: "Kind",
                value: state.filters.crossDock || "any",
                options: [
                  { value: "any", label: "All shipments" },
                  { value: "true", label: "Cross-dock only" },
                  { value: "false", label: "From stock only" },
                ],
                onChange: (value) => update({ crossDock: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => {
          const style = SHIPMENT_STATUS[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{entry.number}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">
                {entry.fromBranch.name} → {entry.toBranch.name}
              </span>
              <span className="text-sm text-muted-foreground">
                {entry.vehicle
                  ? `${entry.vehicle.regNo} · ${driverText(entry.driver)}`
                  : "No vehicle yet"}
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={Truck}
            title="No shipments"
            description="Packed transfers are shipped from here; stores receive them here too."
          />
        }
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent className={dialog === "crossdock" ? "sm:max-w-2xl" : undefined}>
          {dialog === "ship" ? <ShipTransfer onDone={() => setDialog(null)} /> : null}
          {dialog === "crossdock" ? <CrossDockForm onDone={() => setDialog(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** WMS-06: sends the shipment — vehicle, driver, and the gate pass is numbered. */
/** Q-SER1: a serial-tracked line the API wants named adds its serial field to the form. */
function askSerials(
  failure: unknown,
  shipment: ShipmentDto,
  ask: ReturnType<typeof useSerialPrompt>["ask"],
) {
  const refusal = serialsRefusal(failure);
  const line = refusal
    ? shipment.lines.find((entry) => entry.itemId === refusal.itemId)
    : undefined;
  if (refusal && line)
    ask({ key: line.itemId, label: itemName(line.variant), required: refusal.required });
}

function DispatchForm({ shipment, onDone }: { shipment: ShipmentDto; onDone: () => void }) {
  const mutation = useWarehouseMutation<ShipmentDto>();
  const serials = useSerialPrompt("shipment-dispatch");
  const drivers = useWarehouseStaff("drivers", shipment.fromBranch.id);
  const vehicles = useQuery({
    queryKey: warehouseKeys.vehicles({ every: true, status: "active" }),
    queryFn: () =>
      api.list<VehicleDto>("/vehicles", { query: { status: "active", pageSize: 100 } }),
  });
  const locations = useLocations(shipment.fromBranch.id);
  const [vehicleId, setVehicleId] = useState(shipment.vehicle?.id ?? "");
  const [kind, setKind] = useState<"staff" | "hired">(shipment.driver?.user ? "staff" : "hired");
  const [staffId, setStaffId] = useState(shipment.driver?.user?.id ?? "");
  const [name, setName] = useState(shipment.driver?.user ? "" : (shipment.driver?.name ?? ""));
  const [phone, setPhone] = useState(shipment.driver?.user ? "" : (shipment.driver?.phone ?? ""));
  const [fromLocationId, setFromLocationId] = useState("");
  const [tried, setTried] = useState(false);
  const phoneCheck = bdMobileSchema.safeParse(phone);
  const problems: Record<string, string> = {};
  if (!vehicleId) problems.vehicle = "Choose the vehicle";
  if (kind === "staff" && !staffId) problems.staff = "Choose the driver";
  if (kind === "hired" && !name.trim()) problems.name = "Enter the driver's name";
  if (kind === "hired" && !phoneCheck.success)
    problems.phone = phoneCheck.error.issues[0]?.message ?? "Check the number";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0 || !serials.complete) return;
        const driver =
          kind === "staff"
            ? {
                driverId: staffId,
                driverName: null,
                driverPhone: null,
              }
            : {
                driverId: null,
                driverName: name.trim(),
                driverPhone: phoneCheck.success ? phoneCheck.data : phone,
              };
        mutation.mutate(
          {
            method: "post",
            path: `/shipments/${shipment.id}/dispatch`,
            body: {
              vehicleId,
              ...driver,
              fromLocationId: fromLocationId || null,
              serials: serials.serialList(),
            },
          },
          {
            onSuccess: (sent) => {
              toast.success(`Dispatched — gate pass ${sent.gatePassNo ?? ""}`);
              onDone();
            },
            onError: (failure) => askSerials(failure, shipment, serials.ask),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Dispatch {shipment.number}</DialogTitle>
        <DialogDescription>
          The transfer leaves {shipment.fromBranch.name} with what was picked; the Mushak-6.5
          challan and the gate pass are numbered now.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="dispatch-vehicle"
        label="Vehicle"
        required
        error={tried ? problems.vehicle : undefined}
      >
        <SelectControl
          id="dispatch-vehicle"
          value={vehicleId}
          onChange={setVehicleId}
          placeholder={vehicles.isPending ? "Loading…" : "Choose"}
          invalid={Boolean(tried && problems.vehicle)}
          options={(vehicles.data?.data ?? []).map((vehicle) => ({
            value: vehicle.id,
            label: `${vehicle.regNo} · ${VEHICLE_TYPE_LABELS[vehicle.type]}`,
          }))}
        />
      </Field>
      {vehicles.data && vehicles.data.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No vehicle in use.{" "}
          <Link href="/warehouse/vehicles" className="underline">
            Add one
          </Link>{" "}
          first.
        </p>
      ) : null}
      <Field id="dispatch-driver-kind" label="Driver">
        <SelectControl
          id="dispatch-driver-kind"
          value={kind}
          onChange={(value) => setKind(value as "staff" | "hired")}
          placeholder="Driver"
          options={[
            { value: "hired", label: "A hired driver" },
            { value: "staff", label: "One of our staff" },
          ]}
        />
      </Field>
      {kind === "staff" ? (
        <Field
          id="dispatch-staff"
          label="Staff driver"
          required
          error={tried ? problems.staff : undefined}
        >
          <SelectControl
            id="dispatch-staff"
            value={staffId}
            onChange={setStaffId}
            placeholder={drivers.isPending ? "Loading…" : "Choose the driver"}
            invalid={Boolean(tried && problems.staff)}
            options={(drivers.data ?? []).map((entry) => ({
              value: entry.id,
              label: staffLabel(entry, "trips"),
            }))}
          />
        </Field>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="dispatch-name"
            label="Driver's name"
            required
            error={tried ? problems.name : undefined}
          >
            <Input
              id="dispatch-name"
              value={name}
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field
            id="dispatch-phone"
            label="Driver's mobile"
            required
            error={tried ? problems.phone : undefined}
          >
            <Input
              id="dispatch-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>
        </div>
      )}
      <Field id="dispatch-location" label="Leaves from" hint="Empty: where the goods were picked">
        <WithQuickCreate entity="location" onCreated={(created) => setFromLocationId(created.id)}>
          <SelectControl
            id="dispatch-location"
            value={fromLocationId}
            onChange={setFromLocationId}
            placeholder="As picked"
            noneLabel="As picked"
            options={(locations.data ?? [])
              .filter((location) => location.type !== "quarantine" && location.type !== "damaged")
              .map((location) => ({
                value: location.id,
                label: `${location.code} · ${location.name}`,
              }))}
          />
        </WithQuickCreate>
      </Field>
      {serials.fields}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <Truck aria-hidden />
          Dispatch
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-07: the store counts each line in; short, over or damaged lines become claims. */
function ReceiveForm({ shipment, onDone }: { shipment: ShipmentDto; onDone: () => void }) {
  const mutation = useWarehouseMutation<ShipmentDto>();
  const serials = useSerialPrompt("shipment-receive");
  const locations = useLocations(shipment.toBranch.id);
  const [counts, setCounts] = useState<Record<string, ReceiveCount>>(() =>
    Object.fromEntries(
      shipment.lines.map((line) => [
        line.itemId,
        { receivedMilli: line.dispatchedMilli ?? 0, damagedMilli: 0 },
      ]),
    ),
  );
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [toLocationId, setToLocationId] = useState("");
  const [tried, setTried] = useState(false);
  const problems = receiveProblems(shipment.lines, counts);
  const discrepancies = previewDiscrepancies(shipment.lines, counts);
  const setCount = (itemId: string, patch: Partial<ReceiveCount>) =>
    setCounts((all) => ({
      ...all,
      [itemId]: { ...(all[itemId] ?? { receivedMilli: null, damagedMilli: 0 }), ...patch },
    }));
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0 || !serials.complete) return;
        mutation.mutate(
          {
            method: "post",
            path: `/shipments/${shipment.id}/receive`,
            body: {
              toLocationId: toLocationId || null,
              lines: shipment.lines.map((line) => ({
                itemId: line.itemId,
                receivedMilli: counts[line.itemId]?.receivedMilli ?? 0,
                damagedMilli: counts[line.itemId]?.damagedMilli ?? 0,
                note: notes[line.itemId]?.trim() || null,
                serialNos: serials.serialsOf(line.itemId),
              })),
              note: note.trim() || null,
            },
          },
          {
            onSuccess: (received) => {
              toast.success(
                received.discrepancies.length > 0
                  ? `Received with ${received.discrepancies.length} discrepanc${received.discrepancies.length === 1 ? "y" : "ies"} raised`
                  : "Received in full",
              );
              onDone();
            },
            onError: (failure) => askSerials(failure, shipment, serials.ask),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Receive {shipment.number}</DialogTitle>
        <DialogDescription>
          Count each product against the dispatch note. Damaged units count as arrived and go to the
          damaged-goods location.
        </DialogDescription>
      </DialogHeader>
      <ul className="flex flex-col divide-y rounded-md border">
        {shipment.lines.map((line) => {
          const unit = line.variant.unitCode;
          const count = counts[line.itemId];
          const problem = tried ? problems[line.itemId] : undefined;
          const flagged = discrepancies.some((entry) => entry.itemId === line.itemId);
          return (
            <li key={line.itemId} className="flex flex-col gap-2 p-3">
              <span className="text-sm font-medium">
                {itemName(line.variant)}{" "}
                <span className="font-normal text-muted-foreground">
                  · sent {qty(line.dispatchedMilli ?? 0, unit)}
                </span>
              </span>
              <div className="flex flex-wrap gap-3">
                <div className="flex w-36 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">Arrived</span>
                  <QtyInput
                    aria-label={`Arrived of ${line.variant.sku}`}
                    aria-invalid={problem ? true : undefined}
                    value={
                      count?.receivedMilli === null || count === undefined
                        ? null
                        : milliQty(count.receivedMilli)
                    }
                    onChange={(value) => setCount(line.itemId, { receivedMilli: value })}
                    unit={unit}
                    allowsFraction={isWeighed(unit)}
                  />
                </div>
                <div className="flex w-36 flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">Of which damaged</span>
                  <QtyInput
                    aria-label={`Damaged of ${line.variant.sku}`}
                    value={milliQty(count?.damagedMilli ?? 0)}
                    onChange={(value) => setCount(line.itemId, { damagedMilli: value ?? 0 })}
                    unit={unit}
                    allowsFraction={isWeighed(unit)}
                  />
                </div>
                {flagged ? (
                  <Input
                    aria-label={`Note on ${line.variant.sku}`}
                    placeholder="What happened (for the claim)"
                    className="min-w-48 flex-1"
                    maxLength={300}
                    value={notes[line.itemId] ?? ""}
                    onChange={(event) =>
                      setNotes((all) => ({ ...all, [line.itemId]: event.target.value }))
                    }
                  />
                ) : null}
              </div>
              {problem ? <p className="text-xs text-destructive-strong">{problem}</p> : null}
            </li>
          );
        })}
      </ul>
      <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm">
        {discrepancies.length === 0
          ? "Everything arrived as sent."
          : `${discrepancies.length} line${discrepancies.length === 1 ? "" : "s"} will be raised as a discrepancy against ${shipment.fromBranch.name}.`}
      </p>
      <Field id="receive-location" label="Into" hint="Empty: the branch's main location">
        <WithQuickCreate entity="location" onCreated={(created) => setToLocationId(created.id)}>
          <SelectControl
            id="receive-location"
            value={toLocationId}
            onChange={setToLocationId}
            placeholder="Main location"
            noneLabel="Main location"
            options={(locations.data ?? [])
              .filter((location) => location.type !== "quarantine" && location.type !== "damaged")
              .map((location) => ({
                value: location.id,
                label: `${location.code} · ${location.name}`,
              }))}
          />
        </WithQuickCreate>
      </Field>
      <Field id="receive-note" label="Note">
        <Textarea
          id="receive-note"
          value={note}
          maxLength={500}
          rows={2}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {serials.fields}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <PackageCheck aria-hidden />
          Receive
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-06: the gate pass the guard checks against the vehicle leaving. */
function GatePassSheet({ pass }: { pass: GatePassDto }) {
  const rows: [string, string][] = [
    ["Shipment", pass.shipmentNumber],
    ["Transfer", pass.transferNumber ?? "—"],
    ["Mushak-6.5 challan", pass.challanNo ?? "—"],
    ["From", `${pass.fromBranch.code} · ${pass.fromBranch.name}`],
    ["To", `${pass.toBranch.code} · ${pass.toBranch.name}`],
    ["Vehicle", `${pass.vehicleRegNo} (${VEHICLE_TYPE_LABELS[pass.vehicleType]})`],
    ["Driver", pass.driverPhone ? `${pass.driverName}, ${pass.driverPhone}` : pass.driverName],
    ["Contents", `${pass.lineCount} products, ${formatQty(milliQty(pass.totalMilli))} units`],
    ["Left", `${formatDateTime(pass.dispatchedAt)} · ${pass.dispatchedBy.name}`],
  ];
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Gate pass</h1>
          <p className="font-mono text-lg">{pass.gatePassNo}</p>
        </div>
        <BarcodeSvg code={pass.gatePassNo} className="h-12 w-48" />
      </div>
      <table className="w-full border-collapse">
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label} className="border-b">
              <th scope="row" className="w-44 py-1.5 pr-2 text-left font-medium">
                {label}
              </th>
              <td className="py-1.5">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-10 grid grid-cols-3 gap-6 text-center text-xs">
        {["Dispatched by", "Driver", "Gate guard"].map((label) => (
          <div key={label} className="border-t pt-1">
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}

/** WMS-06/07: one shipment — lines, transport, gate pass, receiving and discrepancies. */
export function ShipmentPage({ id }: { id: string }) {
  const { can, activeBranch } = useSession();
  const router = useRouter();
  const mutation = useWarehouseMutation<unknown>();
  const shipment = useQuery({
    queryKey: warehouseKeys.shipment(id),
    queryFn: () => api.get<ShipmentDto>(`/shipments/${encodeURIComponent(id)}`),
  });
  const [dialog, setDialog] = useState<"dispatch" | "receive" | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [pass, setPass] = useState<GatePassDto | null>(null);
  const crumbs = [{ label: "Shipments", href: "/warehouse/shipments" }];
  if (shipment.isPending || shipment.isError)
    return (
      <>
        <PageHeader title="Shipment" breadcrumbs={crumbs} />
        {shipment.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={shipment.error} onRetry={() => void shipment.refetch()} />
        )}
      </>
    );
  const data = shipment.data;
  const style = SHIPMENT_STATUS[data.status];
  const atSender = activeBranch?.id === data.fromBranch.id;
  const atReceiver = activeBranch?.id === data.toBranch.id;
  const printPass = async () => {
    try {
      setPass(await api.get<GatePassDto>(`/shipments/${data.id}/gate-pass`));
      setTimeout(() => window.print(), 50);
    } catch (failure) {
      toast.error(errorMessage(failure));
    }
  };
  const primary =
    data.status === "packed" && atSender && can("shipment.dispatch") ? (
      <Button onClick={() => setDialog("dispatch")}>
        <Truck aria-hidden />
        Dispatch
      </Button>
    ) : data.status === "dispatched" && atReceiver && can("shipment.receive") ? (
      <Button onClick={() => setDialog("receive")}>
        <PackageCheck aria-hidden />
        Receive
      </Button>
    ) : undefined;
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={
          <span className="flex flex-wrap gap-1">
            <StatusBadge status={style.status} label={style.label} />
            {data.crossDock ? <Badge tone="info">Cross-dock</Badge> : null}
          </span>
        }
        facts={[
          { label: "From", value: data.fromBranch.name },
          { label: "To", value: data.toBranch.name },
          ...(data.transfer
            ? [
                {
                  label: "Transfer",
                  value: (
                    <Link
                      href={`/inventory/transfers/${data.transfer.id}`}
                      className="font-mono hover:underline"
                    >
                      {data.transfer.number}
                    </Link>
                  ),
                },
              ]
            : []),
          ...(data.transfer?.challanNo
            ? [{ label: "Challan", value: data.transfer.challanNo }]
            : []),
          ...(data.goodsReceipt
            ? [
                {
                  label: "From receipt",
                  value: (
                    <Link
                      href={`/purchasing/receipts/${data.goodsReceipt.id}`}
                      className="font-mono hover:underline"
                    >
                      {data.goodsReceipt.number ?? "Receipt"}
                    </Link>
                  ),
                },
              ]
            : []),
          {
            label: "Vehicle",
            value: data.vehicle
              ? `${data.vehicle.regNo} (${VEHICLE_TYPE_LABELS[data.vehicle.type]})`
              : "Not chosen",
          },
          { label: "Driver", value: driverText(data.driver) },
          ...(data.gatePassNo ? [{ label: "Gate pass", value: data.gatePassNo }] : []),
          ...(data.dispatchedAt
            ? [
                {
                  label: "Left",
                  value: `${formatDateTime(data.dispatchedAt)}${data.dispatchedBy ? ` · ${data.dispatchedBy.name}` : ""}`,
                },
              ]
            : []),
          ...(data.receivedAt
            ? [
                {
                  label: "Arrived",
                  value: `${formatDateTime(data.receivedAt)}${data.receivedBy ? ` · ${data.receivedBy.name}` : ""}`,
                },
              ]
            : []),
        ]}
        primaryAction={primary}
        actions={[
          ...(data.gatePassNo
            ? [{ label: "Print gate pass", icon: Printer, onSelect: () => void printPass() }]
            : []),
          ...(data.status === "packed" && atSender && can("shipment.dispatch")
            ? [
                {
                  label: "Cancel shipment",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setCancelling(true),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "lines",
            label: `Products (${data.lines.length})`,
            content: (
              <div
                role="region"
                aria-label="Products, scrolls sideways"
                tabIndex={0}
                className="overflow-x-auto rounded-md border focus-visible:outline-2 focus-visible:outline-ring"
              >
                <table className="w-full min-w-120 text-sm">
                  <caption className="sr-only">Products in the shipment</caption>
                  <thead className="bg-muted/50 text-left">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Product
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Asked
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Sent
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Arrived
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.lines.map((line) => {
                      const unit = line.variant.unitCode;
                      return (
                        <tr key={line.itemId}>
                          <td className="px-3 py-2">
                            <span className="font-medium">{itemName(line.variant)}</span>
                            <span className="block font-mono text-xs text-muted-foreground">
                              {line.variant.sku}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {qty(line.requestedMilli, unit)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {line.dispatchedMilli === null ? "—" : qty(line.dispatchedMilli, unit)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {line.receivedMilli === null ? "—" : qty(line.receivedMilli, unit)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ),
          },
          ...(data.discrepancies.length > 0
            ? [
                {
                  value: "discrepancies",
                  label: `Discrepancies (${data.discrepancies.length})`,
                  content: (
                    <ul className="flex flex-col divide-y rounded-md border">
                      {data.discrepancies.map((entry) => {
                        const unit = entry.variant.unitCode;
                        const words =
                          entry.differenceMilli < 0
                            ? `short ${qty(-entry.differenceMilli, unit)}`
                            : entry.differenceMilli > 0
                              ? `over ${qty(entry.differenceMilli, unit)}`
                              : "count right";
                        return (
                          <li key={entry.id} className="flex flex-col gap-1 p-3 text-sm">
                            <span className="font-medium">{itemName(entry.variant)}</span>
                            <span>
                              Expected {qty(entry.expectedMilli, unit)}, arrived{" "}
                              {qty(entry.receivedMilli, unit)} — {words}
                              {entry.damagedMilli > 0
                                ? `, ${qty(entry.damagedMilli, unit)} damaged`
                                : ""}
                            </span>
                            {entry.note ? (
                              <span className="text-muted-foreground">{entry.note}</span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  ),
                },
              ]
            : []),
        ]}
        timeline={{ entityType: "shipment", entityId: data.id }}
      />
      {pass ? (
        <PrintRoot page="A5" margin="10mm">
          <GatePassSheet pass={pass} />
        </PrintRoot>
      ) : null}
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent className={dialog === "receive" ? "sm:max-w-2xl" : undefined}>
          {dialog === "dispatch" ? (
            <DispatchForm shipment={data} onDone={() => setDialog(null)} />
          ) : null}
          {dialog === "receive" ? (
            <ReceiveForm shipment={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`Cancel ${data.number}?`}
        description="The shipment is removed; the transfer stays requested and can be shipped again. Say why."
        confirmLabel="Cancel shipment"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/shipments/${data.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success("Shipment cancelled");
                setCancelling(false);
                router.push("/warehouse/shipments");
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}
