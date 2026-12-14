"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { textSchema, unitCodeSchema, uuidv7, type UnitDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Plus, RotateCcw, Ruler } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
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
import { useSession } from "@/features/auth/session";
import { isStale, STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { queryKeys } from "@/lib/query";
import { useMasterMutation } from "./api";

// Brands ----------------------------------------------------------------------------------------
const unitSchema = z.object({
  code: unitCodeSchema,
  name: textSchema(40),
  allowsFraction: z.boolean(),
});
type UnitValues = z.input<typeof unitSchema>;

export function UnitForm({
  unit,
  onClose,
  onSaved,
}: {
  unit: UnitDto | null;
  onClose: () => void;
  /** A new unit, once added (the "+" quick-create picks it, 05 §6a). */
  onSaved?: (created: UnitDto) => void;
}) {
  const mutation = useMasterMutation<UnitDto>("units");
  const [id] = useState(() => uuidv7());
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<UnitValues>({
    resolver: zodResolver(unitSchema),
    defaultValues: {
      code: unit?.code ?? "",
      name: unit?.name ?? "",
      allowsFraction: unit?.allowsFraction ?? false,
    },
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      if (unit)
        await mutation.mutateAsync({
          id: unit.id,
          update: { name: values.name, ifUnmodifiedSince: unit.updatedAt },
        });
      else onSaved?.(await mutation.mutateAsync({ id, create: { id, ...values } }));
      toast.success(unit ? "Unit saved" : `Unit ${values.code} added`);
      onClose();
    } catch (error) {
      setFormError(
        isStale(error)
          ? "Someone else changed this unit. Close this and open it again."
          : applyServerErrors(error, form.setError, ["code", "name", "allowsFraction"]),
      );
    }
  });
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{unit ? `Edit ${unit.name}` : "Add unit"}</DialogTitle>
        <DialogDescription>
          Units measure stock (piece, kg, litre) and name packs (carton, dozen).
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field
          id="unit-code"
          label="Code"
          required
          hint={unit ? "Cannot change." : "1 to 8 letters, e.g. kg"}
          error={errors.code?.message}
        >
          <Input
            {...describedBy("unit-code", errors.code?.message)}
            {...form.register("code")}
            maxLength={8}
            autoCapitalize="none"
            autoComplete="off"
            className="font-mono lowercase"
            disabled={unit !== null}
          />
        </Field>
        <Field
          id="unit-name"
          label="Name"
          required
          error={errors.name?.message}
          className="md:col-span-2"
        >
          <Input
            {...describedBy("unit-name", errors.name?.message)}
            {...form.register("name")}
            maxLength={40}
            autoComplete="off"
          />
        </Field>
      </div>
      <Controller
        control={form.control}
        name="allowsFraction"
        render={({ field }) => (
          <SwitchRow
            id="unit-fraction"
            label="Takes fractions"
            description={
              unit
                ? "Fixed when the unit was added: stock is counted in it."
                : "On for weighed or measured units (1.250 kg); off for counted ones (pieces, cartons). Cannot change later."
            }
            checked={field.value}
            onCheckedChange={field.onChange}
            disabled={unit !== null}
          />
        )}
      />
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting || (unit !== null && !isDirty)}
          aria-busy={isSubmitting}
        >
          {isSubmitting ? "Saving…" : unit ? "Save unit" : "Add unit"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const unitColumns: ColumnDef<UnitDto>[] = [
  {
    id: "code",
    header: "Code",
    cell: ({ row }) => <span className="font-mono font-medium">{row.original.code}</span>,
    meta: { label: "Code", sortField: "code", csv: (unit) => unit.code },
  },
  {
    id: "name",
    header: "Unit",
    cell: ({ row }) => row.original.name,
    meta: { label: "Unit", sortField: "name", csv: (unit) => unit.name },
  },
  {
    id: "kind",
    header: "Quantities",
    cell: ({ row }) =>
      row.original.allowsFraction ? (
        <Badge tone="info">Fractions (1.250)</Badge>
      ) : (
        <Badge tone="outline">Whole numbers</Badge>
      ),
    meta: {
      label: "Quantities",
      csv: (unit) => (unit.allowsFraction ? "Fractions" : "Whole numbers"),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
    meta: { label: "Status", csv: (unit) => (unit.isActive ? "Active" : "Inactive") },
  },
];

/** CAT-01: units of measure and pack units. */
export function UnitsList() {
  const { can } = useSession();
  const mutation = useMasterMutation<UnitDto>("units");
  const [editing, setEditing] = useState<UnitDto | "new" | null>(null);
  const screen = useListScreen<UnitDto>({
    screen: "catalog.units",
    path: "/units",
    queryKey: queryKeys.units,
    sort: "code",
    filters: { status: "active" },
  });
  const { state, update } = screen;
  const canManage = can("unit.manage");
  const addButton = canManage ? (
    <Button onClick={() => setEditing("new")}>
      <Plus aria-hidden />
      Add unit
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Units"
        description="How stock is counted and what packs are called."
        breadcrumbs={[{ label: "Products", href: "/products" }, { label: "Units" }]}
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={unitColumns}
        getRowId={(unit) => unit.id}
        onOpen={canManage ? (unit) => setEditing(unit) : undefined}
        caption="Units"
        exportName="units"
        toolbar={
          <FilterBar
            search={{ value: state.q, onChange: (q) => update({ q }), placeholder: "Search units" }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: STATUS_FILTER_OPTIONS,
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(unit) => (
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">
                <span className="font-mono">{unit.code}</span> · {unit.name}
              </span>
              <span className="text-sm text-muted-foreground">
                {unit.allowsFraction ? "Fractions (1.250)" : "Whole numbers"}
              </span>
            </span>
            <StatusBadge status={unit.isActive ? "active" : "inactive"} />
          </div>
        )}
        empty={
          <EmptyState
            icon={Ruler}
            title={screen.filtered ? "No units match" : "No units yet"}
            description={
              screen.filtered
                ? "Try another search or clear the filters."
                : "Add a unit for how you count stock, such as piece or kg."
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
        bulkActions={
          canManage
            ? [
                {
                  label: "Deactivate",
                  icon: Ban,
                  destructive: true,
                  requireReason: true,
                  appliesTo: (unit) => unit.isActive,
                  describe: (unit) => unit.name,
                  run: (unit, reason) =>
                    mutation.mutateAsync({ id: unit.id, action: "deactivate", reason }),
                },
                {
                  label: "Reactivate",
                  icon: RotateCcw,
                  appliesTo: (unit) => !unit.isActive,
                  describe: (unit) => unit.name,
                  run: (unit) => mutation.mutateAsync({ id: unit.id, action: "activate" }),
                },
              ]
            : undefined
        }
      />
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {editing ? (
            <UnitForm
              key={editing === "new" ? "new" : editing.id}
              unit={editing === "new" ? null : editing}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
