"use client";

import type { UserListItemDto } from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, RotateCcw, UserPlus, Users } from "lucide-react";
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
import { formatDateTime, formatPhone, formatRelative } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { useUserMutation } from "./api";
import { STATUS_FILTER_OPTIONS, useAllBranches, useEveryRole } from "./common";
import { useListScreen } from "./list-screen";

export function isLocked(user: Pick<UserListItemDto, "lockedUntil">): boolean {
  return user.lockedUntil !== null && new Date(user.lockedUntil).getTime() > Date.now();
}

export function UserStatus({ user }: { user: UserListItemDto }) {
  return (
    <span className="flex flex-wrap gap-1">
      <StatusBadge status={user.isActive ? "active" : "inactive"} />
      {user.isActive && isLocked(user) ? <StatusBadge status="locked" /> : null}
    </span>
  );
}

function signInName(user: UserListItemDto): string {
  return [user.username, user.phone ? formatPhone(user.phone) : null].filter(Boolean).join(" · ");
}

export function branchSummary(user: UserListItemDto): string {
  if (user.isOwner) return "Every branch";
  if (user.branches.length === 0) return "No branch";
  if (user.branches.length <= 3) return user.branches.map((branch) => branch.code).join(", ");
  return `${user.branches.length} branches`;
}

const columns: ColumnDef<UserListItemDto>[] = [
  {
    id: "name",
    header: "Name",
    cell: ({ row }) => (
      <div className="flex min-w-0 flex-col">
        <Link href={`/settings/users/${row.original.id}`} className="font-medium hover:underline">
          {row.original.name}
        </Link>
        {row.original.email ? (
          <span className="truncate text-xs text-muted-foreground">{row.original.email}</span>
        ) : null}
      </div>
    ),
    meta: { label: "Name", sortField: "name", csv: (user) => user.name },
  },
  {
    id: "username",
    header: "Username",
    cell: ({ row }) =>
      row.original.username ? <span className="font-mono">{row.original.username}</span> : "—",
    meta: { label: "Username", lowPriority: true, csv: (user) => user.username ?? "" },
  },
  {
    id: "phone",
    header: "Phone",
    cell: ({ row }) => (row.original.phone ? formatPhone(row.original.phone) : "—"),
    meta: { label: "Phone", lowPriority: true, csv: (user) => user.phone ?? "" },
  },
  {
    id: "roles",
    header: "Roles",
    cell: ({ row }) => (
      <span className="flex flex-wrap gap-1">
        {row.original.roles.map((role) => (
          <Badge key={role.id} tone={role.key === "owner" ? "primary" : "outline"}>
            {role.name}
          </Badge>
        ))}
      </span>
    ),
    meta: { label: "Roles", csv: (user) => user.roles.map((role) => role.name).join("; ") },
  },
  {
    id: "branches",
    header: "Branches",
    cell: ({ row }) => branchSummary(row.original),
    meta: {
      label: "Branches",
      lowPriority: true,
      csv: (user) =>
        user.isOwner ? "Every branch" : user.branches.map((branch) => branch.code).join("; "),
    },
  },
  {
    id: "lastLoginAt",
    header: "Last sign-in",
    cell: ({ row }) =>
      row.original.lastLoginAt ? (
        <time dateTime={row.original.lastLoginAt} title={formatDateTime(row.original.lastLoginAt)}>
          {formatRelative(row.original.lastLoginAt)}
        </time>
      ) : (
        <span className="text-muted-foreground">Never</span>
      ),
    meta: {
      label: "Last sign-in",
      sortField: "lastLoginAt",
      lowPriority: true,
      csv: (user) => user.lastLoginAt ?? "",
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <UserStatus user={row.original} />,
    meta: { label: "Status", csv: (user) => (user.isActive ? "Active" : "Inactive") },
  },
];

/** AUTH-07: every staff account, with filters, saved views, export and bulk (de)activation. */
export function UsersList() {
  const router = useRouter();
  const { can, me } = useSession();
  const roles = useEveryRole("all");
  const branches = useAllBranches();
  const mutation = useUserMutation();
  const screen = useListScreen<UserListItemDto>({
    screen: "settings.users",
    path: "/users",
    queryKey: queryKeys.users,
    sort: "name",
    filters: { status: "active", roleId: "", branchId: "" },
  });
  const { state, update } = screen;
  const canDeactivate = can("user.deactivate");

  const addButton = can("user.create") ? (
    <Button asChild>
      <Link href="/settings/users/new">
        <UserPlus aria-hidden />
        Add user
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Users"
        description="Staff accounts with their roles and the branches they work in."
        breadcrumbs={[{ label: "Settings", href: "/settings" }, { label: "Users" }]}
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(user) => user.id}
        onOpen={(user) => router.push(`/settings/users/${user.id}`)}
        caption="Users"
        exportName="users"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name, username or phone",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: STATUS_FILTER_OPTIONS,
                onChange: (status) => update({ status }),
              },
              {
                key: "roleId",
                label: "Role",
                value: state.filters.roleId ?? "",
                options: [
                  { value: "", label: "All roles" },
                  ...(roles.data ?? [])
                    .filter((role) => role.audience === "staff")
                    .map((role) => ({ value: role.id, label: role.name })),
                ],
                onChange: (roleId) => update({ roleId }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "All branches" },
                  ...(branches.data ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(user) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 truncate font-medium">{user.name}</span>
              <UserStatus user={user} />
            </div>
            <span className="text-sm text-muted-foreground">
              {user.roles.map((role) => role.name).join(", ")} · {branchSummary(user)}
            </span>
            <span className="text-xs text-muted-foreground">{signInName(user)}</span>
          </div>
        )}
        empty={
          screen.filtered ? (
            <EmptyState
              icon={Users}
              title="No users match"
              description="Try other filters or clear them."
              action={
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Users}
              title="No users yet"
              description="Add the people who work in your shops."
              action={addButton}
            />
          )
        }
        bulkActions={
          canDeactivate
            ? [
                {
                  label: "Deactivate",
                  icon: Ban,
                  destructive: true,
                  requireReason: true,
                  appliesTo: (user) => user.isActive && user.id !== me.user.id,
                  describe: (user) => user.name,
                  run: (user, reason) =>
                    mutation.mutateAsync({ id: user.id, kind: "deactivate", body: { reason } }),
                },
                {
                  label: "Reactivate",
                  icon: RotateCcw,
                  appliesTo: (user) => !user.isActive,
                  describe: (user) => user.name,
                  run: (user) => mutation.mutateAsync({ id: user.id, kind: "activate" }),
                },
              ]
            : undefined
        }
      />
    </>
  );
}
