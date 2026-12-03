"use client";

import {
  formatBdPhone,
  isBdMobile,
  normalizeBdPhone,
  uuidv7,
  type CreateSupplierUserResultDto,
  type SupplierDto,
  type SupplierUserDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Pencil, Plus, Power, UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, FormError } from "@/components/form/field";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useSession } from "@/features/auth/session";
import { errorMessage, SecretDialog } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatRelative } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { useSupplierMutation } from "./api";

const usersKey = (supplierId: string) => ["suppliers", supplierId, "portal-users"] as const;

/** Why the portal user cannot be saved, by field. */
export function portalUserProblems(input: {
  name: string;
  phone: string;
  email: string;
}): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!input.name.trim()) problems.name = "Enter the person's name";
  const phone = input.phone.trim();
  const email = input.email.trim();
  // AUTH-13: every portal sign-in needs a code sent by SMS, so a mobile is required.
  if (!phone) problems.phone = "Enter their mobile: the sign-in code is sent to it";
  else {
    const normalised = normalizeBdPhone(phone);
    if (!normalised || !isBdMobile(normalised))
      problems.phone = "Enter a Bangladeshi mobile number";
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    problems.email = "Enter an e-mail address";
  return problems;
}

function UserForm({
  supplierId,
  user,
  onDone,
  onTemporary,
}: {
  supplierId: string;
  user: SupplierUserDto | null;
  onDone: () => void;
  onTemporary: (password: string) => void;
}) {
  const queryClient = useQueryClient();
  const [id] = useState(() => uuidv7());
  const [name, setName] = useState(user?.name ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [tried, setTried] = useState(false);
  const problems = portalUserProblems({ name, phone, email });
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const save = useMutation({
    mutationFn: (): Promise<SupplierUserDto | CreateSupplierUserResultDto> => {
      const fields = {
        name: name.trim(),
        phone: phone.trim() ? (normalizeBdPhone(phone) ?? phone.trim()) : null,
        email: email.trim() || null,
      };
      return user
        ? api.patch<SupplierUserDto>(`/suppliers/${supplierId}/users/${user.id}`, {
            ...fields,
            ifUnmodifiedSince: user.updatedAt,
          })
        : api.post<CreateSupplierUserResultDto>(`/suppliers/${supplierId}/users`, {
            id,
            ...fields,
          });
    },
    onSuccess: (result) => {
      toast.success(user ? "Portal user saved" : "Portal user added");
      if (!user && "temporaryPassword" in result && result.temporaryPassword)
        onTemporary(result.temporaryPassword);
      onDone();
      return queryClient.invalidateQueries({ queryKey: usersKey(supplierId) });
    },
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(problems).length === 0) save.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>{user ? `Edit ${user.name}` : "Add a portal user"}</DialogTitle>
        <DialogDescription>
          {user
            ? "Changing the phone or e-mail signs the person out everywhere."
            : "They sign in at /supplier/login with the phone or e-mail, a temporary password and a code sent to their mobile, then choose their own password."}
        </DialogDescription>
      </DialogHeader>
      <Field id="portal-name" label="Name" required error={shown("name")}>
        <Input
          id="portal-name"
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field
        id="portal-phone"
        label="Mobile number"
        required
        hint="Each sign-in sends a code to it by SMS."
        error={shown("phone")}
      >
        <Input
          id="portal-phone"
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </Field>
      <Field id="portal-email" label="E-mail" error={shown("email")}>
        <Input
          id="portal-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <FormError message={save.error ? errorMessage(save.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
          {user ? "Save" : "Add user"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** AUTH-05, SUP-06: who at the supplier may sign in to the portal, and what they may see. */
export function SupplierPortalTab({ supplier }: { supplier: SupplierDto }) {
  const { can } = useSession();
  const manage = can("supplier.portal.manage");
  const queryClient = useQueryClient();
  const supplierMutation = useSupplierMutation();
  const users = useQuery({
    queryKey: usersKey(supplier.id),
    queryFn: () => api.get<SupplierUserDto[]>(`/suppliers/${supplier.id}/users`),
    enabled: manage,
  });
  const action = useMutation({
    mutationFn: (input: {
      user: SupplierUserDto;
      kind: "deactivate" | "activate" | "reset-password";
      reason?: string;
    }) =>
      api.post<SupplierUserDto | CreateSupplierUserResultDto>(
        `/suppliers/${supplier.id}/users/${input.user.id}/${input.kind}`,
        input.kind === "deactivate" ? { reason: input.reason } : {},
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: usersKey(supplier.id) }),
  });
  const [editing, setEditing] = useState<SupplierUserDto | "new" | null>(null);
  const [confirming, setConfirming] = useState<{
    user: SupplierUserDto;
    kind: "deactivate" | "activate" | "reset-password";
  } | null>(null);
  const [secret, setSecret] = useState<string | null>(null);

  if (!manage)
    return (
      <EmptyState
        icon={UsersRound}
        title="Portal access is managed by the owner"
        description="Ask for the “Manage supplier portal users” permission to add or change them."
      />
    );
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">What the supplier sees</CardTitle>
          <CardDescription>
            Always their orders, bills, returns, payments and statement, at their own prices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex items-start justify-between gap-3">
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">
                Share stock and 30-day sales of their products
              </span>
              <span className="text-xs text-muted-foreground">
                All branches together, so they can plan deliveries. Never prices or customers.
              </span>
            </span>
            <Switch
              checked={supplier.portalShowStock}
              disabled={supplierMutation.isPending}
              onCheckedChange={(value) =>
                supplierMutation.mutate(
                  {
                    id: supplier.id,
                    update: { portalShowStock: value, ifUnmodifiedSince: supplier.updatedAt },
                  },
                  {
                    onSuccess: () => {
                      toast.success(value ? "Stock and sales shared" : "Stock and sales hidden");
                      return queryClient.invalidateQueries({
                        queryKey: queryKeys.supplier(supplier.id),
                      });
                    },
                    onError: (error) => toast.error(errorMessage(error)),
                  },
                )
              }
              aria-label="Share stock and 30-day sales"
            />
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="text-base">Portal users</CardTitle>
            <CardDescription>
              People at {supplier.name} who can sign in to the supplier portal.
            </CardDescription>
          </div>
          <Button onClick={() => setEditing("new")} className="self-start">
            <Plus aria-hidden />
            Add user
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {users.isPending ? (
            <div className="p-4">
              <PageSkeleton rows={2} />
            </div>
          ) : users.isError ? (
            <ErrorState error={users.error} onRetry={() => void users.refetch()} />
          ) : users.data.length === 0 ? (
            <EmptyState
              icon={UsersRound}
              title="Nobody has portal access"
              description="Add the supplier's accountant or sales person so they can see orders and payments themselves."
            />
          ) : (
            <ul className="divide-y">
              {users.data.map((user) => (
                <li
                  key={user.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-6"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{user.name}</span>
                      {user.isActive ? null : <Badge tone="neutral">Off</Badge>}
                      {user.isActive && user.mustChangePassword ? (
                        <Badge tone="warning">Has not signed in yet</Badge>
                      ) : null}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {[user.phone ? formatBdPhone(user.phone) : null, user.email]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {user.lastLoginAt
                        ? `Last signed in ${formatRelative(user.lastLoginAt)}`
                        : "Never signed in"}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setEditing(user)}>
                      <Pencil aria-hidden />
                      Edit<span className="sr-only"> {user.name}</span>
                    </Button>
                    {user.isActive ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirming({ user, kind: "reset-password" })}
                      >
                        <KeyRound aria-hidden />
                        New password<span className="sr-only"> for {user.name}</span>
                      </Button>
                    ) : null}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setConfirming({ user, kind: user.isActive ? "deactivate" : "activate" })
                      }
                    >
                      <Power aria-hidden />
                      {user.isActive ? "Switch off" : "Switch on"}
                      <span className="sr-only"> {user.name}</span>
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? (
            <UserForm
              key={editing === "new" ? "new" : editing.id}
              supplierId={supplier.id}
              user={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
              onTemporary={setSecret}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => (open ? null : setConfirming(null))}
        title={
          confirming?.kind === "reset-password"
            ? `New password for ${confirming.user.name}?`
            : confirming?.kind === "deactivate"
              ? `Switch off ${confirming.user.name}?`
              : `Switch on ${confirming?.user.name ?? ""}?`
        }
        description={
          confirming?.kind === "reset-password"
            ? "A temporary password is made and shown once; they choose their own at the next sign-in. Their sessions end."
            : confirming?.kind === "deactivate"
              ? "They are signed out and cannot sign in until switched on again."
              : "They can sign in to the portal again."
        }
        confirmLabel={
          confirming?.kind === "reset-password"
            ? "Make a new password"
            : confirming?.kind === "deactivate"
              ? "Switch off"
              : "Switch on"
        }
        destructive={confirming?.kind === "deactivate"}
        requireReason={confirming?.kind === "deactivate"}
        pending={action.isPending}
        onConfirm={(reason) => {
          if (!confirming) return;
          action.mutate(
            { ...confirming, reason },
            {
              onSuccess: (result) => {
                setConfirming(null);
                if ("temporaryPassword" in result && result.temporaryPassword)
                  setSecret(result.temporaryPassword);
                else toast.success("Done");
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
      <SecretDialog
        open={secret !== null}
        onOpenChange={(open) => (open ? null : setSecret(null))}
        title="Temporary password"
        description="Give it to the person by phone or in person. It is shown only now."
        secret={secret}
      />
    </div>
  );
}
