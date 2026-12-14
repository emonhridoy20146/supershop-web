"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { textSchema, uuidv7, type BrandDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Plus, RotateCcw, Tag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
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
import { isStale, STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { queryKeys } from "@/lib/query";
import { useMasterMutation } from "./api";

const brandSchema = z.object({ name: textSchema(80) });
type BrandValues = z.input<typeof brandSchema>;

export function BrandForm({
  brand,
  onClose,
  onSaved,
}: {
  brand: BrandDto | null;
  onClose: () => void;
  /** A new brand, once added (the "+" quick-create picks it, 05 §6a). */
  onSaved?: (created: BrandDto) => void;
}) {
  const mutation = useMasterMutation<BrandDto>("brands");
  const [id] = useState(() => uuidv7());
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<BrandValues>({
    resolver: zodResolver(brandSchema),
    defaultValues: { name: brand?.name ?? "" },
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const onSubmit = form.handleSubmit(async ({ name }) => {
    setFormError(null);
    try {
      if (brand)
        await mutation.mutateAsync({
          id: brand.id,
          update: { name, ifUnmodifiedSince: brand.updatedAt },
        });
      else onSaved?.(await mutation.mutateAsync({ id, create: { id, name } }));
      toast.success(brand ? "Brand saved" : `Brand ${name} added`);
      onClose();
    } catch (error) {
      setFormError(
        isStale(error)
          ? "Someone else changed this brand. Close this and open it again."
          : applyServerErrors(error, form.setError, ["name"]),
      );
    }
  });
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{brand ? `Edit ${brand.name}` : "Add brand"}</DialogTitle>
        <DialogDescription>
          Brands group products for search, reports and supplier terms.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <Field id="brand-name" label="Name" required error={errors.name?.message}>
        <Input
          {...describedBy("brand-name", errors.name?.message)}
          {...form.register("name")}
          maxLength={80}
          autoComplete="off"
          autoFocus
        />
      </Field>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting || (brand !== null && !isDirty)}
          aria-busy={isSubmitting}
        >
          {isSubmitting ? "Saving…" : brand ? "Save brand" : "Add brand"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const brandColumns: ColumnDef<BrandDto>[] = [
  {
    id: "name",
    header: "Brand",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Brand", sortField: "name", csv: (brand) => brand.name },
  },
  {
    id: "products",
    header: "Products",
    cell: ({ row }) =>
      row.original.productCount > 0 ? (
        <Link
          href={`/products?brandId=${row.original.id}`}
          onClick={(event) => event.stopPropagation()}
          className="text-primary underline-offset-4 hover:underline"
        >
          {row.original.productCount}
        </Link>
      ) : (
        0
      ),
    meta: { label: "Products", align: "right", csv: (brand) => brand.productCount },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
    meta: { label: "Status", csv: (brand) => (brand.isActive ? "Active" : "Inactive") },
  },
];

/** CAT-01: brands, with search, export and bulk (de)activation. */
export function BrandsList() {
  const { can } = useSession();
  const mutation = useMasterMutation<BrandDto>("brands");
  const [editing, setEditing] = useState<BrandDto | "new" | null>(null);
  const screen = useListScreen<BrandDto>({
    screen: "catalog.brands",
    path: "/brands",
    queryKey: queryKeys.brands,
    sort: "name",
    filters: { status: "active" },
  });
  const { state, update } = screen;
  const canManage = can("brand.manage");
  const addButton = canManage ? (
    <Button onClick={() => setEditing("new")}>
      <Plus aria-hidden />
      Add brand
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Brands"
        description="The makers and labels of the products you sell."
        breadcrumbs={[{ label: "Products", href: "/products" }, { label: "Brands" }]}
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={brandColumns}
        getRowId={(brand) => brand.id}
        onOpen={canManage ? (brand) => setEditing(brand) : undefined}
        caption="Brands"
        exportName="brands"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search brands",
            }}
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
        renderCard={(brand) => (
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{brand.name}</span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {brand.productCount} product{brand.productCount === 1 ? "" : "s"}
              </span>
            </span>
            <StatusBadge status={brand.isActive ? "active" : "inactive"} />
          </div>
        )}
        empty={
          <EmptyState
            icon={Tag}
            title={screen.filtered ? "No brands match" : "No brands yet"}
            description={
              screen.filtered
                ? "Try another search or clear the filters."
                : "Add the brands you stock; products can also be sold without one."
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
                  appliesTo: (brand) => brand.isActive,
                  describe: (brand) => brand.name,
                  run: (brand, reason) =>
                    mutation.mutateAsync({ id: brand.id, action: "deactivate", reason }),
                },
                {
                  label: "Reactivate",
                  icon: RotateCcw,
                  appliesTo: (brand) => !brand.isActive,
                  describe: (brand) => brand.name,
                  run: (brand) => mutation.mutateAsync({ id: brand.id, action: "activate" }),
                },
              ]
            : undefined
        }
      />
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {editing ? (
            <BrandForm
              key={editing === "new" ? "new" : editing.id}
              brand={editing === "new" ? null : editing}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Units -----------------------------------------------------------------------------------------
