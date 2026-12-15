"use client";

import {
  uuidv7,
  vehicleRegNoSchema,
  VEHICLE_TYPES,
  type VehicleDto,
  type VehicleType,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Car, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { useSession } from "@/features/auth/session";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { useWarehouseMutation, warehouseKeys } from "./api";
import { capacityValue, VEHICLE_TYPE_LABELS } from "./distribution";
import { WarehouseNav } from "./nav";

const TYPE_OPTIONS = VEHICLE_TYPES.map((value) => ({ value, label: VEHICLE_TYPE_LABELS[value] }));

/** WMS-06: a vehicle that carries shipments — added, or changed (the number plate stays). */
function VehicleForm({ vehicle, onDone }: { vehicle: VehicleDto | null; onDone: () => void }) {
  const branches = useAllBranches("active");
  const mutation = useWarehouseMutation<VehicleDto>();
  const [id] = useState(() => vehicle?.id ?? uuidv7());
  const [regNo, setRegNo] = useState(vehicle?.regNo ?? "");
  const [type, setType] = useState<VehicleType | "">(vehicle?.type ?? "");
  const [capacity, setCapacity] = useState(vehicle?.capacityKg ? String(vehicle.capacityKg) : "");
  const [branchId, setBranchId] = useState(vehicle?.branch?.id ?? "");
  const [active, setActive] = useState(vehicle?.isActive ?? true);
  const [tried, setTried] = useState(false);
  const regCheck = vehicleRegNoSchema.safeParse(regNo);
  const capacityKg = capacityValue(capacity);
  const problems: Record<string, string> = {};
  if (!vehicle && !regCheck.success)
    problems.regNo = regCheck.error.issues[0]?.message ?? "Check the number";
  if (!type) problems.type = "Choose the kind of vehicle";
  if (capacityKg === undefined) problems.capacity = "Whole kilograms, 1 to 100,000";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length > 0) return;
        const shared = { type, capacityKg, branchId: branchId || null };
        mutation.mutate(
          vehicle
            ? {
                method: "patch",
                path: `/vehicles/${vehicle.id}`,
                body: { ...shared, isActive: active, ifUnmodifiedSince: vehicle.updatedAt },
              }
            : {
                method: "post",
                path: "/vehicles",
                body: { id, regNo: regCheck.success ? regCheck.data : regNo, ...shared },
              },
          {
            onSuccess: (saved) => {
              toast.success(vehicle ? `${saved.regNo} saved` : `${saved.regNo} added`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{vehicle ? `Vehicle ${vehicle.regNo}` : "Add a vehicle"}</DialogTitle>
        <DialogDescription>
          Shipments leave with a vehicle and a driver; the number plate prints on the gate pass.
        </DialogDescription>
      </DialogHeader>
      {vehicle ? null : (
        <Field
          id="vehicle-reg"
          label="Number plate"
          required
          hint="e.g. DHAKA METRO-TA 11-2233"
          error={tried ? problems.regNo : undefined}
        >
          <Input
            id="vehicle-reg"
            value={regNo}
            maxLength={30}
            className="uppercase"
            onChange={(event) => setRegNo(event.target.value)}
          />
        </Field>
      )}
      <Field id="vehicle-type" label="Kind" required error={tried ? problems.type : undefined}>
        <SelectControl
          id="vehicle-type"
          value={type}
          onChange={(value) => setType(value as VehicleType)}
          placeholder="Choose"
          options={TYPE_OPTIONS}
          invalid={Boolean(tried && problems.type)}
        />
      </Field>
      <Field
        id="vehicle-capacity"
        label="Load capacity (kg)"
        hint="Optional"
        error={tried ? problems.capacity : undefined}
      >
        <Input
          id="vehicle-capacity"
          inputMode="numeric"
          value={capacity}
          onChange={(event) => setCapacity(event.target.value)}
        />
      </Field>
      <Field id="vehicle-branch" label="Based at">
        <SelectControl
          id="vehicle-branch"
          value={branchId}
          onChange={setBranchId}
          placeholder="Shared by every branch"
          noneLabel="Shared by every branch"
          options={(branches.data ?? []).map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
        />
      </Field>
      {vehicle ? (
        <SwitchRow
          id="vehicle-active"
          label="In use"
          description="A vehicle out of use cannot be chosen for a shipment."
          checked={active}
          onCheckedChange={setActive}
        />
      ) : null}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {vehicle ? "Save" : "Add vehicle"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** WMS-06: the vehicles shipments go out with. */
export function VehiclesScreen() {
  const { can } = useSession();
  const manage = can("vehicle.manage");
  const [editing, setEditing] = useState<VehicleDto | "new" | null>(null);
  const screen = useListScreen<VehicleDto>({
    screen: "warehouse.vehicles",
    path: "/vehicles",
    queryKey: (query) => warehouseKeys.vehicles(query),
    sort: "regNo",
    filters: { status: "active" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<VehicleDto>[] = [
    {
      id: "regNo",
      header: "Number plate",
      cell: ({ row }) => <span className="font-mono font-medium">{row.original.regNo}</span>,
      meta: { label: "Number plate", sortField: "regNo", csv: (vehicle) => vehicle.regNo },
    },
    {
      id: "type",
      header: "Kind",
      cell: ({ row }) => VEHICLE_TYPE_LABELS[row.original.type],
      meta: { label: "Kind", csv: (vehicle) => VEHICLE_TYPE_LABELS[vehicle.type] },
    },
    {
      id: "capacity",
      header: "Capacity",
      cell: ({ row }) =>
        row.original.capacityKg === null
          ? "—"
          : `${row.original.capacityKg.toLocaleString("en-US")} kg`,
      meta: {
        label: "Capacity",
        align: "right",
        lowPriority: true,
        csv: (vehicle) => vehicle.capacityKg ?? "",
      },
    },
    {
      id: "branch",
      header: "Based at",
      cell: ({ row }) => row.original.branch?.name ?? "Shared",
      meta: { label: "Based at", csv: (vehicle) => vehicle.branch?.name ?? "Shared" },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
      meta: { label: "Status", lowPriority: true },
    },
  ];
  return (
    <>
      <PageHeader
        title="Warehouse"
        description="Vans, trucks and pickups that carry shipments between the warehouse and the stores."
        primaryAction={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              Add vehicle
            </Button>
          ) : undefined
        }
      />
      <WarehouseNav />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(vehicle) => vehicle.id}
        onOpen={manage ? (vehicle) => setEditing(vehicle) : undefined}
        caption="Vehicles"
        exportName="vehicles"
        toolbar={
          <FilterBar
            search={{ value: state.q, onChange: (q) => update({ q }), placeholder: "Number plate" }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "active",
                options: [
                  { value: "active", label: "In use" },
                  { value: "inactive", label: "Out of use" },
                  { value: "all", label: "Any status" },
                ],
                onChange: (value) => update({ status: value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(vehicle) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{vehicle.regNo}</span>
              <StatusBadge status={vehicle.isActive ? "active" : "inactive"} />
            </div>
            <span className="text-sm text-muted-foreground">
              {VEHICLE_TYPE_LABELS[vehicle.type]}
              {vehicle.capacityKg === null ? "" : ` · ${vehicle.capacityKg} kg`} ·{" "}
              {vehicle.branch?.name ?? "Shared"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Car}
            title="No vehicles"
            description="Add the vehicles that carry shipments; each shipment leaves with one."
            action={
              manage ? (
                <Button onClick={() => setEditing("new")}>
                  <Plus aria-hidden />
                  Add vehicle
                </Button>
              ) : undefined
            }
          />
        }
      />
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? (
            <VehicleForm
              key={editing === "new" ? "new" : editing.id}
              vehicle={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
