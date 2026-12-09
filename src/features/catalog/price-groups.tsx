"use client";

import { priceGroupCodeSchema, uuidv7, type PriceGroupDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Layers, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { priceGroupKeys, usePriceGroupMutation } from "./price-group-api";

const columns: ColumnDef<PriceGroupDto>[] = [
  {
    id: "code",
    header: "Code",
    cell: ({ row }) => (
      <Link
        href={`/products/price-groups/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {row.original.code}
      </Link>
    ),
    meta: { label: "Code", sortField: "code", csv: (group) => group.code },
  },
  {
    id: "name",
    header: "Name",
    cell: ({ row }) => row.original.name,
    meta: { label: "Name", sortField: "name", csv: (group) => group.name },
  },
  {
    id: "regions",
    header: "Regions",
    cell: ({ row }) =>
      row.original.regions.length === 0 ? (
        <span className="text-muted-foreground">None yet</span>
      ) : (
        row.original.regions.map((region) => region.name).join(", ")
      ),
    meta: {
      label: "Regions",
      lowPriority: true,
      csv: (group) => group.regions.map((region) => region.code).join(" "),
    },
  },
  {
    id: "branches",
    header: "Branches",
    cell: ({ row }) => row.original.branchCount,
    meta: { label: "Branches", align: "right", csv: (group) => group.branchCount },
  },
  {
    id: "prices",
    header: "Prices",
    cell: ({ row }) => row.original.priceCount,
    meta: { label: "Prices", align: "right", csv: (group) => group.priceCount },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
    meta: { label: "Status", csv: (group) => (group.isActive ? "Active" : "Inactive") },
  },
];

function CreateDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const mutation = usePriceGroupMutation();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [id, setId] = useState(() => uuidv7());
  const close = (next: boolean) => {
    if (!next) {
      setCode("");
      setName("");
      setErrors({});
      setFormError(null);
      setId(uuidv7());
    }
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const problems: Record<string, string> = {};
            const parsed = priceGroupCodeSchema.safeParse(code);
            if (!parsed.success)
              problems.code = parsed.error.issues[0]?.message ?? "Check the code";
            if (!name.trim()) problems.name = "Enter a name";
            setErrors(problems);
            if (Object.keys(problems).length > 0 || !parsed.success) return;
            mutation.mutate(
              {
                method: "post",
                path: "/price-groups",
                body: { id, code: parsed.data, name: name.trim() },
              },
              {
                onSuccess: () => {
                  toast.success(`Price group ${parsed.data} added`);
                  close(false);
                  router.push(`/products/price-groups/${id}`);
                },
                onError: (error) => setFormError(errorMessage(error)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>New price group</DialogTitle>
            <DialogDescription>
              Prices for a set of regions, e.g. Dhaka city or the northern districts. Branches there
              charge the group price unless they have their own.
            </DialogDescription>
          </DialogHeader>
          <FormError message={formError} />
          <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
            <Field
              id="pg-code"
              label="Code"
              required
              hint="2–8 letters or digits"
              error={errors.code}
            >
              <Input
                id="pg-code"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                maxLength={8}
                autoCapitalize="characters"
                className="font-mono uppercase"
                aria-invalid={errors.code ? true : undefined}
                autoFocus
              />
            </Field>
            <Field id="pg-name" label="Name" required error={errors.name}>
              <Input
                id="pg-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                aria-invalid={errors.name ? true : undefined}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => close(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
              {mutation.isPending ? "Adding…" : "Add price group"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** PRC-12: price groups — zone prices for sets of regions. */
export function PriceGroupsList() {
  const router = useRouter();
  const { can } = useSession();
  const [creating, setCreating] = useState(false);
  const screen = useListScreen<PriceGroupDto>({
    screen: "catalog.price-groups",
    path: "/price-groups",
    queryKey: (query) => priceGroupKeys.list(query),
    sort: "code",
    filters: { status: "all" },
  });
  const { state, update } = screen;
  const addButton = can("product.price.update") ? (
    <Button onClick={() => setCreating(true)}>
      <Plus aria-hidden />
      New price group
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Price groups"
        description="Zone prices: a branch charges its own price, else its region's group price, else the base price."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(group) => group.id}
        onOpen={(group) => router.push(`/products/price-groups/${group.id}`)}
        caption="Price groups"
        exportName="price-groups"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code or name",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "all",
                options: [
                  { value: "all", label: "Any status" },
                  { value: "active", label: "Active" },
                  { value: "inactive", label: "Inactive" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(group) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span>
                <span className="font-mono font-medium">{group.code}</span> · {group.name}
              </span>
              <StatusBadge status={group.isActive ? "active" : "inactive"} />
            </div>
            <span className="text-sm text-muted-foreground">
              {group.regions.length} region{group.regions.length === 1 ? "" : "s"} ·{" "}
              {group.branchCount} branch{group.branchCount === 1 ? "" : "es"} · {group.priceCount}{" "}
              price{group.priceCount === 1 ? "" : "s"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Layers}
            title={screen.filtered ? "No price groups match" : "No price groups yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Every branch charges the base price (or its own). Add a group to price a set of regions differently."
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
      <CreateDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

// Page ----------------------------------------------------------------------------------------------
