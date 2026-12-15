"use client";

import { parsePercentBp, uuidv7, type CustomerGroupDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Plus, RotateCcw, UsersRound } from "lucide-react";
import Link from "next/link";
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
import { errorMessage, isStale, STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { formatPercent } from "@/lib/format";
import { customerKeys, useCustomerMutation } from "./api";

export function CustomerGroupForm({
  group,
  onClose,
  onSaved,
}: {
  group: CustomerGroupDto | null;
  onClose: () => void;
  /** A new record, once added (the "+" quick-create picks it, 05 §6a). */
  onSaved?: (created: { id: string; name: string }) => void;
}) {
  const mutation = useCustomerMutation();
  const [id] = useState(() => uuidv7());
  const [name, setName] = useState(group?.name ?? "");
  const [discount, setDiscount] = useState(
    group?.discountBp ? formatPercent(group.discountBp, { symbol: false }) : "",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = () => {
    const problems: Record<string, string> = {};
    let discountBp: number | null = null;
    if (!name.trim()) problems.name = "Enter a name";
    if (discount.trim()) {
      try {
        discountBp = parsePercentBp(discount);
        if (discountBp <= 0 || discountBp > 10_000) problems.discount = "Between 0.01% and 100%";
      } catch {
        problems.discount = "Write a percentage, e.g. 5 or 2.5";
      }
    }
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setFormError(null);
    mutation.mutate(
      group
        ? {
            method: "patch",
            path: `/customer-groups/${group.id}`,
            body: { name: name.trim(), discountBp, ifUnmodifiedSince: group.updatedAt },
          }
        : { method: "post", path: "/customer-groups", body: { id, name: name.trim(), discountBp } },
      {
        onSuccess: () => {
          toast.success(group ? "Group saved" : `Group ${name.trim()} added`);
          if (!group) onSaved?.({ id, name: name.trim() });
          onClose();
        },
        onError: (error) =>
          setFormError(
            isStale(error)
              ? "Someone else changed this group. Close this and open it again."
              : errorMessage(error),
          ),
      },
    );
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>{group ? `Edit ${group.name}` : "Add customer group"}</DialogTitle>
        <DialogDescription>
          Groups such as Wholesale, Staff or VIP. A member discount competes with promotions on each
          line; the customer gets the better of the two, never both.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <Field id="group-name" label="Name" required error={errors.name}>
        <Input
          id="group-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          autoComplete="off"
          autoFocus
          aria-invalid={errors.name ? true : undefined}
        />
      </Field>
      <Field
        id="group-discount"
        label="Member discount (%)"
        hint="Optional. Leave empty for a group without a discount."
        error={errors.discount}
      >
        <Input
          id="group-discount"
          value={discount}
          onChange={(event) => setDiscount(event.target.value)}
          inputMode="decimal"
          className="w-32 text-right tabular-nums"
          aria-invalid={errors.discount ? true : undefined}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : group ? "Save group" : "Add group"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const columns: ColumnDef<CustomerGroupDto>[] = [
  {
    id: "name",
    header: "Group",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
    meta: { label: "Group", sortField: "name", csv: (group) => group.name },
  },
  {
    id: "discount",
    header: "Member discount",
    cell: ({ row }) => (row.original.discountBp ? formatPercent(row.original.discountBp) : "—"),
    meta: {
      label: "Member discount",
      align: "right",
      csv: (group) => (group.discountBp ? formatPercent(group.discountBp) : ""),
    },
  },
  {
    id: "customers",
    header: "Customers",
    cell: ({ row }) =>
      row.original.customerCount > 0 ? (
        <Link
          href={`/customers?groupId=${row.original.id}`}
          onClick={(event) => event.stopPropagation()}
          className="text-primary underline-offset-4 hover:underline"
        >
          {row.original.customerCount}
        </Link>
      ) : (
        0
      ),
    meta: { label: "Customers", align: "right", csv: (group) => group.customerCount },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.isActive ? "active" : "inactive"} />,
    meta: { label: "Status", csv: (group) => (group.isActive ? "Active" : "Inactive") },
  },
];

/** CUS-04: customer groups with an optional member discount. */
export function CustomerGroupsList() {
  const { can } = useSession();
  const mutation = useCustomerMutation();
  const [editing, setEditing] = useState<CustomerGroupDto | "new" | null>(null);
  const screen = useListScreen<CustomerGroupDto>({
    screen: "customers.groups",
    path: "/customer-groups",
    queryKey: (query) => customerKeys.groups(query),
    sort: "name",
    filters: { status: "active" },
  });
  const { state, update } = screen;
  const canManage = can("customer_group.manage");
  const addButton = canManage ? (
    <Button onClick={() => setEditing("new")}>
      <Plus aria-hidden />
      Add group
    </Button>
  ) : undefined;
  const toggle = (group: CustomerGroupDto, action: "activate" | "deactivate") =>
    mutation.mutateAsync(
      { method: "post", path: `/customer-groups/${group.id}/${action}` },
      { onError: (error) => toast.error(errorMessage(error)) },
    );

  return (
    <>
      <PageHeader
        title="Customer groups"
        description="Wholesale, staff, VIP: groups for member discounts, promotions and reports."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(group) => group.id}
        onOpen={canManage ? (group) => setEditing(group) : undefined}
        caption="Customer groups"
        exportName="customer-groups"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search groups",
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
        renderCard={(group) => (
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{group.name}</span>
              <span className="text-sm text-muted-foreground">
                {group.discountBp ? `${formatPercent(group.discountBp)} off · ` : ""}
                {group.customerCount} customer{group.customerCount === 1 ? "" : "s"}
              </span>
            </span>
            <StatusBadge status={group.isActive ? "active" : "inactive"} />
          </div>
        )}
        empty={
          <EmptyState
            icon={UsersRound}
            title={screen.filtered ? "No groups match" : "No customer groups yet"}
            description={
              screen.filtered
                ? "Try another search or clear the filters."
                : "Add a group to give its members a discount or target them with promotions."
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
                  appliesTo: (group) => group.isActive,
                  describe: (group) => group.name,
                  run: (group) => toggle(group, "deactivate"),
                },
                {
                  label: "Reactivate",
                  icon: RotateCcw,
                  appliesTo: (group) => !group.isActive,
                  describe: (group) => group.name,
                  run: (group) => toggle(group, "activate"),
                },
              ]
            : undefined
        }
      />
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {editing ? (
            <CustomerGroupForm
              key={editing === "new" ? "new" : editing.id}
              group={editing === "new" ? null : editing}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
