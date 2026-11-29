"use client";

import type { RoleListItemDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { queryKeys } from "@/lib/query";
import { useListScreen } from "./list-screen";

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Archived" },
  { value: "all", label: "All" },
] as const;

export function RoleBadges({ role }: { role: RoleListItemDto }) {
  return (
    <span className="flex flex-wrap gap-1">
      {role.isActive ? null : <StatusBadge status="archived" />}
      {role.locked ? (
        <StatusBadge status="locked" label="Always full access" />
      ) : role.isSystem ? (
        <StatusBadge status="system" label="Built in" />
      ) : (
        <Badge tone="outline">Custom</Badge>
      )}
    </span>
  );
}

const columns: ColumnDef<RoleListItemDto>[] = [
  {
    id: "name",
    header: "Role",
    cell: ({ row }) => (
      <div className="flex min-w-0 max-w-xl flex-col">
        <Link href={`/settings/roles/${row.original.id}`} className="font-medium hover:underline">
          {row.original.name}
        </Link>
        {row.original.description ? (
          <span className="line-clamp-2 text-xs text-muted-foreground">
            {row.original.description}
          </span>
        ) : null}
      </div>
    ),
    meta: { label: "Role", sortField: "name", csv: (role) => role.name },
  },
  {
    id: "kind",
    header: "Kind",
    cell: ({ row }) => <RoleBadges role={row.original} />,
    meta: {
      label: "Kind",
      csv: (role) =>
        `${role.isSystem ? "Built in" : "Custom"}${role.isActive ? "" : " (archived)"}`,
    },
  },
  {
    id: "permissions",
    header: "Permissions",
    cell: ({ row }) => row.original.permissionCount,
    meta: { label: "Permissions", align: "right", csv: (role) => role.permissionCount },
  },
  {
    id: "users",
    header: "Users",
    cell: ({ row }) => row.original.userCount,
    meta: { label: "Users", align: "right", csv: (role) => role.userCount },
  },
];

/** AUTH-07: every role with how much it grants and how many people hold it. */
export function RolesList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<RoleListItemDto>({
    screen: "settings.roles",
    path: "/roles",
    queryKey: queryKeys.roles,
    sort: "name",
    filters: { status: "active" },
  });
  const { state, update } = screen;

  const addButton = can("role.manage") ? (
    <Button asChild>
      <Link href="/settings/roles/new">
        <Plus aria-hidden />
        Add role
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Roles and permissions"
        description="A role is a set of permissions. People get access by holding one or more roles."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Roles and permissions" }]}
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(role) => role.id}
        onOpen={(role) => router.push(`/settings/roles/${role.id}`)}
        caption="Roles"
        exportName="roles"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search roles",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: STATUS_OPTIONS,
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(role) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{role.name}</span>
              <RoleBadges role={role} />
            </div>
            <span className="text-sm text-muted-foreground tabular-nums">
              {role.permissionCount} permission{role.permissionCount === 1 ? "" : "s"} ·{" "}
              {role.userCount} user{role.userCount === 1 ? "" : "s"}
            </span>
            {role.description ? (
              <span className="line-clamp-2 text-xs text-muted-foreground">{role.description}</span>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={ShieldCheck}
            title={screen.filtered ? "No roles match" : "No roles yet"}
            description={
              screen.filtered ? "Try other filters or clear them." : "Add a role to give access."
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
