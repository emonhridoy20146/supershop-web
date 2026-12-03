"use client";

import {
  formatBdPhone,
  isBdMobile,
  normalizeBdPhone,
  PORTAL_USER_ROLES,
  uuidv7,
  type PortalUserDto,
  type PortalUserRole,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Pencil, Power, PowerOff, UserPlus, UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { useMe } from "@/features/auth/api";
import { SelectControl } from "@/features/settings/form-controls";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { NO_BRANCH } from "./api";
import { Title } from "./pages";

export const PORTAL_ROLE_LABELS: Readonly<Record<PortalUserRole, string>> = {
  supplier: "Main user",
  supplier_sales: "Sales",
  supplier_accounts: "Accounts",
};

const ROLE_HELP: Readonly<Record<PortalUserRole, string>> = {
  supplier: "Everything, including payments, the statement and these users.",
  supplier_sales: "Orders, shipping notices, documents and products; no money.",
  supplier_accounts: "Bills, payments and the statement.",
};

const usersKey = ["portal", "users"] as const;

function useUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "patch"; path: string; body: unknown }) =>
      api[input.method]<PortalUserDto>(input.path, input.body, NO_BRANCH),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usersKey }),
  });
}

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : "Could not save. Try again.";
}

/** AUTH-12: the supplier's own people on the portal, each with a role. */
export function PortalUsers() {
  const me = useMe();
  const mutation = useUserMutation();
  const users = useQuery({
    queryKey: usersKey,
    queryFn: () => api.get<PortalUserDto[]>("/supplier-portal/users", NO_BRANCH),
  });
  const [editing, setEditing] = useState<PortalUserDto | "new" | null>(null);
  const [created, setCreated] = useState<PortalUserDto | null>(null);
  const self = me.data?.user.id;
  const toggle = (user: PortalUserDto) =>
    mutation.mutate(
      {
        method: "patch",
        path: `/supplier-portal/users/${user.id}`,
        body: { isActive: !user.isActive },
      },
      {
        onSuccess: () =>
          toast.success(user.isActive ? `${user.name} switched off` : `${user.name} switched on`),
        onError: (failure) => toast.error(messageOf(failure)),
      },
    );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Title
          title="Users"
          description="Your colleagues on this portal: sales see orders and deliveries, accounts see bills and payments. Each signs in with a code sent to their mobile."
        />
        <Button onClick={() => setEditing("new")}>
          <UserPlus aria-hidden />
          Add a user
        </Button>
      </div>
      {users.isPending ? (
        <PageSkeleton rows={3} />
      ) : users.isError ? (
        <ErrorState error={users.error} onRetry={() => void users.refetch()} />
      ) : users.data.length === 0 ? (
        <EmptyState icon={UsersRound} title="No users" description="Add your colleagues." />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border bg-card" aria-label="Portal users">
          {users.data.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm">
              <span className="min-w-0 flex-1 basis-48">
                <span className="font-medium">{user.name}</span>
                {user.id === self ? (
                  <Badge tone="info" className="ml-2">
                    You
                  </Badge>
                ) : null}
                {user.isActive ? null : (
                  <Badge tone="neutral" className="ml-2">
                    Off
                  </Badge>
                )}
                <span className="block text-xs text-muted-foreground">
                  {[user.phone ? formatBdPhone(user.phone) : null, user.email]
                    .filter(Boolean)
                    .join(" · ")}
                  {user.lastLoginAt
                    ? ` · last in ${formatDateTime(user.lastLoginAt)}`
                    : " · not signed in yet"}
                </span>
              </span>
              <Badge tone="neutral">{user.role ? PORTAL_ROLE_LABELS[user.role] : "No role"}</Badge>
              {user.id === self ? null : (
                <span className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(user)}
                    aria-label={`Change ${user.name}`}
                  >
                    <Pencil aria-hidden />
                    Change
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggle(user)}
                    disabled={mutation.isPending}
                    aria-label={`${user.isActive ? "Switch off" : "Switch on"} ${user.name}`}
                  >
                    {user.isActive ? <PowerOff aria-hidden /> : <Power aria-hidden />}
                    {user.isActive ? "Switch off" : "Switch on"}
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? (
            <UserForm
              key={editing === "new" ? "new" : editing.id}
              user={editing === "new" ? null : editing}
              onDone={(saved) => {
                setEditing(null);
                if (saved?.temporaryPassword) setCreated(saved);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={created !== null} onOpenChange={(open) => (open ? null : setCreated(null))}>
        <DialogContent>
          {created ? (
            <div className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle>{created.name} can sign in</DialogTitle>
                <DialogDescription>
                  Give them this temporary password; it is shown only now. They choose their own
                  after signing in with it and the code sent to their mobile.
                </DialogDescription>
              </DialogHeader>
              <div className="flex items-center gap-2 rounded-md border p-3">
                <code className="min-w-0 flex-1 break-all font-mono text-lg">
                  {created.temporaryPassword}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(created.temporaryPassword ?? "")
                      .then(() => toast.success("Copied"));
                  }}
                >
                  <Copy aria-hidden />
                  Copy
                </Button>
              </div>
              <DialogFooter>
                <Button onClick={() => setCreated(null)}>Done</Button>
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UserForm({
  user,
  onDone,
}: {
  user: PortalUserDto | null;
  onDone: (saved: PortalUserDto | null) => void;
}) {
  const mutation = useUserMutation();
  const [id] = useState(uuidv7);
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<PortalUserRole>(user?.role ?? "supplier_sales");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() === "") return setProblem("Enter their name");
        const mobile = normalizeBdPhone(phone.trim());
        if (!user && (!mobile || !isBdMobile(mobile)))
          return setProblem("Enter their mobile: the sign-in code is sent to it");
        if (!user && email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
          return setProblem("Enter an e-mail address, or leave it empty");
        setProblem(null);
        mutation.mutate(
          user
            ? {
                method: "patch",
                path: `/supplier-portal/users/${user.id}`,
                body: {
                  ...(name.trim() !== user.name ? { name: name.trim() } : {}),
                  ...(role !== user.role ? { role } : {}),
                },
              }
            : {
                method: "post",
                path: "/supplier-portal/users",
                body: {
                  id,
                  name: name.trim(),
                  phone: mobile,
                  email: email.trim() || null,
                  role,
                },
              },
          {
            onSuccess: (saved) => {
              toast.success(user ? `${name.trim()} saved` : `${name.trim()} added`);
              onDone(saved);
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{user ? `Change ${user.name}` : "Add a user"}</DialogTitle>
        <DialogDescription>
          {user
            ? "A new role signs them out everywhere so it applies at once."
            : "They sign in with their mobile or e-mail, a password and a code by SMS."}
        </DialogDescription>
      </DialogHeader>
      <Field id="portal-user-name" label="Name" required>
        <Input
          id="portal-user-name"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      {user ? null : (
        <>
          <Field id="portal-user-phone" label="Mobile" required hint="e.g. 01712-345678">
            <Input
              id="portal-user-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>
          <Field id="portal-user-email" label="E-mail" hint="Optional">
            <Input
              id="portal-user-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
        </>
      )}
      <Field id="portal-user-role" label="Role" hint={ROLE_HELP[role]}>
        <SelectControl
          id="portal-user-role"
          value={role}
          onChange={(value) => setRole(value as PortalUserRole)}
          placeholder="Role"
          options={PORTAL_USER_ROLES.map((value) => ({
            value,
            label: PORTAL_ROLE_LABELS[value],
          }))}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? messageOf(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {user ? "Save" : "Add user"}
        </Button>
      </DialogFooter>
    </form>
  );
}
