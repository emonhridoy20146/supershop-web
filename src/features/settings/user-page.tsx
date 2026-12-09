"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  bdMobileSchema,
  emailSchema,
  passwordSchema,
  pinSchema,
  textSchema,
  usernameSchema,
  type SessionDto,
  type UserDto,
} from "@supershop/shared";
import {
  Ban,
  Eye,
  KeyRound,
  LaptopMinimal,
  LogOut,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Smartphone,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { ViewAsDialog } from "@/features/platform/view-as";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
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
import { PasswordInput } from "@/features/auth/password-input";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDateTime, formatPhone, formatRelative } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { describeUserAgent } from "@/lib/user-agent";
import {
  useResetPassword,
  useRevokeUserSessions,
  useUser,
  useUserMutation,
  useUserSessions,
} from "./api";
import { errorMessage, isStale, useAllBranches, useEveryRole } from "./common";
import { SecretDialog } from "./secret-dialog";
import { PermissionNeeded, ViewOnlyNotice } from "./view-only-notice";
import { useActiveRegions } from "./branches-list";
import { DetailList } from "./detail-list";
import { CheckboxList } from "./form-controls";
import { blankToNull, changedValues } from "./form-values";
import { useLegalEntities } from "./legal-entities";
import { ChoiceSkeleton } from "./user-new";
import { isLocked } from "./users-list";
import { LegalHoldBadge } from "@/features/legal-holds/held-badge";
import { useLegalHoldActions } from "@/features/legal-holds/hold-link";

// Only this page clears an authenticator, so the hook stays out of the shared settings hooks (05 §11).
/** OPS-10: clear a user's authenticator app and end their sessions. */
function useResetSecondFactor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post<{ endedSessions: number }>(`/users/${id}/second-factor/reset`, { reason }),
    onSuccess: (_result, { id }) =>
      queryClient.invalidateQueries({ queryKey: queryKeys.userSessions(id) }),
  });
}

const crumbs = [
  { label: "Settings", href: "/settings" },
  { label: "Users", href: "/settings/users" },
];

// Details -----------------------------------------------------------------------------------
const detailsSchema = z
  .object({
    name: textSchema(120),
    phone: blankToNull(bdMobileSchema),
    username: blankToNull(usernameSchema),
    email: blankToNull(emailSchema),
  })
  .refine((values) => values.phone !== null || values.username !== null, {
    error: "Keep a phone number or a username to sign in with",
    path: ["username"],
  });
type DetailsInput = z.input<typeof detailsSchema>;
type DetailsOutput = z.output<typeof detailsSchema>;

function DetailsTab({ user, canEdit }: { user: UserDto; canEdit: boolean }) {
  const mutation = useUserMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<DetailsInput, unknown, DetailsOutput>({
    resolver: zodResolver(detailsSchema),
    defaultValues: {
      name: user.name,
      phone: user.phone ? formatPhone(user.phone) : "",
      username: user.username ?? "",
      email: user.email ?? "",
    },
  });
  const { errors, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    const changes = changedValues(values, {
      name: user.name,
      phone: user.phone,
      username: user.username,
      email: user.email,
    });
    if (Object.keys(changes).length === 0) {
      form.reset();
      return;
    }
    try {
      await mutation.mutateAsync({
        id: user.id,
        kind: "update",
        body: { ...changes, ifUnmodifiedSince: user.updatedAt },
      });
      toast.success("User saved");
    } catch (error) {
      setFormError(
        isStale(error)
          ? "Someone else changed this user. Reload the page to see the latest details."
          : applyServerErrors(error, form.setError, ["name", "phone", "username", "email"]),
      );
    }
  });

  return (
    <div className="flex flex-col gap-6">
      {canEdit ? null : <ViewOnlyNotice permission="user.update" />}
      <FormLayout
        onSubmit={onSubmit}
        dirty={isDirty}
        pending={mutation.isPending}
        submitLabel="Save user"
        error={<FormError message={formError} />}
      >
        <FormSection
          title="Person"
          description="They sign in with the phone number or the username."
        >
          <Field
            id="user-name"
            label="Full name"
            required
            error={errors.name?.message}
            className="md:col-span-2"
          >
            <Input
              {...describedBy("user-name", errors.name?.message)}
              {...form.register("name")}
              maxLength={120}
              autoComplete="off"
              disabled={!canEdit}
            />
          </Field>
          <Field
            id="user-phone"
            label="Mobile number"
            hint="e.g. 01712-345678"
            error={errors.phone?.message}
          >
            <Input
              {...describedBy("user-phone", errors.phone?.message)}
              {...form.register("phone")}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              disabled={!canEdit}
            />
          </Field>
          <Field id="user-username" label="Username" error={errors.username?.message}>
            <Input
              {...describedBy("user-username", errors.username?.message)}
              {...form.register("username")}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              disabled={!canEdit}
            />
          </Field>
          <Field id="user-email" label="E-mail" error={errors.email?.message}>
            <Input
              {...describedBy("user-email", errors.email?.message)}
              {...form.register("email")}
              type="email"
              autoComplete="off"
              disabled={!canEdit}
            />
          </Field>
        </FormSection>
      </FormLayout>
      <section className="flex max-w-240 flex-col gap-3">
        <h2 className="text-base font-semibold">Sign-in</h2>
        <DetailList
          items={[
            {
              label: "Last sign-in",
              value: user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Never",
            },
            {
              label: "Password",
              value: user.mustChangePassword
                ? "Temporary — must be changed at next sign-in"
                : user.passwordChangedAt
                  ? `Changed ${formatDateTime(user.passwordChangedAt)}`
                  : "Set",
            },
            {
              label: "POS PIN",
              value: user.hasPin
                ? user.pinChangedAt
                  ? `Set ${formatDateTime(user.pinChangedAt)}`
                  : "Set"
                : "Not set",
            },
            ...(isLocked(user) && user.lockedUntil
              ? [
                  {
                    label: "Locked until",
                    value: `${formatDateTime(user.lockedUntil)} (too many failed sign-ins)`,
                  },
                ]
              : []),
            { label: "Created", value: formatDateTime(user.createdAt) },
          ]}
        />
      </section>
    </div>
  );
}

// Access ------------------------------------------------------------------------------------
function sameSet(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item) => right.includes(item));
}

function AccessTab({ user, canEdit }: { user: UserDto; canEdit: boolean }) {
  const { me } = useSession();
  const roles = useEveryRole("all");
  const branches = useAllBranches("all");
  const mutation = useUserMutation();
  const currentRoles = user.roles.map((role) => role.id);
  const currentBranches = user.branches.map((branch) => branch.id);
  const [roleIds, setRoleIds] = useState<string[]>(currentRoles);
  const [branchIds, setBranchIds] = useState<string[]>(currentBranches);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"roles" | "branches" | null>(null);
  const isSelf = me.user.id === user.id;
  const editable = canEdit && !isSelf && user.isActive;

  const save = async (kind: "roles" | "branches") => {
    const setError = kind === "roles" ? setRoleError : setBranchError;
    setError(null);
    setSaving(kind);
    try {
      await mutation.mutateAsync({
        id: user.id,
        kind,
        body: kind === "roles" ? { roleIds } : { branchIds },
      });
      toast.success(kind === "roles" ? "Roles saved" : "Branches saved");
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setSaving(null);
    }
  };

  // Archived roles and deactivated branches stay listed only while the user still holds them.
  const roleOptions = (roles.data ?? [])
    .filter((role) => role.audience === "staff")
    .filter((role) => role.isActive || currentRoles.includes(role.id))
    .map((role) => ({
      value: role.id,
      label: role.isActive ? role.name : `${role.name} (archived)`,
      description: role.description,
      disabled: (role.locked && !me.isOwner) || (!role.isActive && !roleIds.includes(role.id)),
    }));
  const branchOptions = (branches.data ?? [])
    .filter((branch) => branch.isActive || currentBranches.includes(branch.id))
    .map((branch) => ({
      value: branch.id,
      label: (
        <>
          <span className="font-mono">{branch.code}</span> · {branch.name}
          {branch.isActive ? "" : " (deactivated)"}
        </>
      ),
      disabled: !branch.isActive && !branchIds.includes(branch.id),
    }));

  return (
    <div className="flex max-w-240 flex-col gap-6">
      {isSelf ? (
        <Alert tone="info" title="This is your own account">
          Another administrator must change your roles and branches.
        </Alert>
      ) : !user.isActive ? (
        <Alert tone="info" title="This user is deactivated">
          Reactivate the user to change roles and branches.
        </Alert>
      ) : canEdit ? null : (
        <ViewOnlyNotice permission="user.update" />
      )}
      <section className="flex flex-col gap-4 border-b pb-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Roles</h2>
          <p className="text-sm text-muted-foreground">
            What the person may see and do. You can only give or remove access you hold yourself.
          </p>
        </div>
        {roleError ? <Alert tone="destructive" title={roleError} /> : null}
        {roles.isError ? (
          <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />
        ) : roles.isPending ? (
          <ChoiceSkeleton />
        ) : (
          <CheckboxList
            id="user-roles"
            legend="Roles"
            columns
            value={roleIds}
            onChange={setRoleIds}
            disabled={!editable}
            options={roleOptions}
            empty="No roles."
          />
        )}
        {editable ? (
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setRoleIds(currentRoles)}
              disabled={sameSet(roleIds, currentRoles) || saving !== null}
            >
              Undo changes
            </Button>
            <Button
              onClick={() => void save("roles")}
              disabled={sameSet(roleIds, currentRoles) || roleIds.length === 0 || saving !== null}
              aria-busy={saving === "roles"}
            >
              {saving === "roles" ? "Saving…" : "Save roles"}
            </Button>
          </div>
        ) : null}
      </section>
      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">Branches</h2>
          <p className="text-sm text-muted-foreground">
            {user.isOwner
              ? "An owner works in every branch, whatever is ticked here."
              : "Where the person may work. They see nothing of other branches."}
          </p>
        </div>
        {branchError ? <Alert tone="destructive" title={branchError} /> : null}
        {branches.isError ? (
          <ErrorState error={branches.error} onRetry={() => void branches.refetch()} />
        ) : branches.isPending ? (
          <ChoiceSkeleton />
        ) : (
          <CheckboxList
            id="user-branches"
            legend="Branches"
            columns
            value={branchIds}
            onChange={setBranchIds}
            disabled={!editable}
            options={branchOptions}
            empty="No branches."
          />
        )}
        {editable ? (
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setBranchIds(currentBranches)}
              disabled={sameSet(branchIds, currentBranches) || saving !== null}
            >
              Undo changes
            </Button>
            <Button
              onClick={() => void save("branches")}
              disabled={sameSet(branchIds, currentBranches) || saving !== null}
              aria-busy={saving === "branches"}
            >
              {saving === "branches" ? "Saving…" : "Save branches"}
            </Button>
          </div>
        ) : null}
      </section>
      {user.isOwner ? null : <ScopeSection key={user.updatedAt} user={user} editable={editable} />}
    </div>
  );
}

/**
 * AUTH-11: access by region (with its sub-regions) and by legal entity, on top of branches. A
 * grant covers the branches there now and any opened later.
 */
function ScopeSection({ user, editable }: { user: UserDto; editable: boolean }) {
  const regions = useActiveRegions();
  const entities = useLegalEntities();
  const mutation = useUserMutation();
  const currentRegions = (user.scopes?.regions ?? []).map((region) => region.id);
  const currentEntities = (user.scopes?.legalEntities ?? []).map((entity) => entity.id);
  const [regionIds, setRegionIds] = useState<string[]>(currentRegions);
  const [entityIds, setEntityIds] = useState<string[]>(currentEntities);
  const [problem, setProblem] = useState<string | null>(null);
  const unchanged = sameSet(regionIds, currentRegions) && sameSet(entityIds, currentEntities);
  const held = (
    ids: readonly string[],
    list: readonly { id: string; code: string; name: string }[],
  ) => list.filter((entry) => ids.includes(entry.id));
  // Granted regions and entities stay listed even if since stopped, so they can be taken away.
  const regionOptions = [
    ...(regions.data ?? []),
    ...held(currentRegions, user.scopes?.regions ?? []).filter(
      (entry) => !(regions.data ?? []).some((region) => region.id === entry.id),
    ),
  ].map((region) => ({
    value: region.id,
    label: (
      <>
        <span className="font-mono">{region.code}</span> · {region.name}
      </>
    ),
  }));
  const entityOptions = (entities.data ?? [])
    .filter((entity) => entity.isActive || currentEntities.includes(entity.id))
    .map((entity) => ({
      value: entity.id,
      label: (
        <>
          <span className="font-mono">{entity.code}</span> · {entity.name}
          {entity.isDefault ? " (main)" : ""}
        </>
      ),
    }));
  return (
    <section className="flex flex-col gap-4 border-t pt-6" aria-labelledby="scope-title">
      <div className="flex flex-col gap-1">
        <h2 id="scope-title" className="text-base font-semibold">
          Regions and legal entities
        </h2>
        <p className="text-sm text-muted-foreground">
          {user.isOwner
            ? "An owner works in every branch."
            : "Every branch of a ticked region (with its sub-regions) or company, now and later, on top of the branches above. Set by someone who works in every branch."}
        </p>
      </div>
      <FormError message={problem} />
      {regions.isError ? (
        <ErrorState error={regions.error} onRetry={() => void regions.refetch()} />
      ) : regions.isPending ? (
        <ChoiceSkeleton />
      ) : (
        <CheckboxList
          id="user-regions"
          legend="Regions"
          columns
          value={regionIds}
          onChange={setRegionIds}
          disabled={!editable}
          options={regionOptions}
          empty="No regions set up."
        />
      )}
      {entities.isError ? (
        <ErrorState error={entities.error} onRetry={() => void entities.refetch()} />
      ) : entities.isPending ? (
        <ChoiceSkeleton />
      ) : (
        <CheckboxList
          id="user-entities"
          legend="Legal entities"
          columns
          value={entityIds}
          onChange={setEntityIds}
          disabled={!editable}
          options={entityOptions}
          empty="No legal entities."
        />
      )}
      {editable ? (
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setRegionIds(currentRegions);
              setEntityIds(currentEntities);
            }}
            disabled={unchanged || mutation.isPending}
          >
            Undo changes
          </Button>
          <Button
            onClick={() => {
              setProblem(null);
              mutation.mutate(
                {
                  id: user.id,
                  kind: "scopes",
                  body: { regionIds, legalEntityIds: entityIds },
                },
                {
                  onSuccess: () => toast.success("Regions and legal entities saved"),
                  onError: (error) => setProblem(errorMessage(error)),
                },
              );
            }}
            disabled={unchanged || mutation.isPending}
            aria-busy={mutation.isPending}
          >
            {mutation.isPending ? "Saving…" : "Save regions and entities"}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

// Sessions ----------------------------------------------------------------------------------
function SessionsTab({ user, onEndAll }: { user: UserDto; onEndAll: () => void }) {
  const { can } = useSession();
  const allowed = can("user.sessions.manage");
  const sessions = useUserSessions(user.id, allowed);
  if (!allowed)
    return (
      <p className="text-sm text-muted-foreground">
        <PermissionNeeded
          lead="Seeing where a user is signed in needs"
          permission="user.sessions.manage"
        />
      </p>
    );
  if (sessions.isError)
    return <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />;
  if (sessions.isPending)
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  if (sessions.data.length === 0)
    return (
      <div className="rounded-lg border">
        <EmptyState icon={LogOut} title="Not signed in anywhere" />
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Signed in on {sessions.data.length} device{sessions.data.length === 1 ? "" : "s"}.
        </p>
        <Button variant="outline" onClick={onEndAll}>
          <LogOut aria-hidden />
          End all sessions
        </Button>
      </div>
      <ul className="flex flex-col divide-y rounded-lg border bg-card px-4">
        {sessions.data.map((session: SessionDto) => {
          const Icon = session.client === "web" ? LaptopMinimal : Smartphone;
          return (
            <li key={session.id} className="flex items-center gap-4 py-3">
              <Icon className="hidden size-5 shrink-0 text-muted-foreground sm:block" aria-hidden />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {describeUserAgent(session.userAgent, session.client)}
                  {session.current ? <Badge tone="success">Your session</Badge> : null}
                </span>
                <span className="text-sm text-muted-foreground">
                  {session.ip ?? "Unknown address"} · active{" "}
                  <time dateTime={session.lastSeenAt} title={formatDateTime(session.lastSeenAt)}>
                    {formatRelative(session.lastSeenAt)}
                  </time>{" "}
                  · signed in {formatDateTime(session.createdAt)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Dialogs -----------------------------------------------------------------------------------
const pinFormSchema = z
  .object({ pin: pinSchema, confirmPin: z.string() })
  .refine((values) => values.pin === values.confirmPin, {
    error: "The two PINs do not match",
    path: ["confirmPin"],
  });
type PinValues = z.input<typeof pinFormSchema>;

function SetPinDialog({
  user,
  open,
  onOpenChange,
}: {
  user: UserDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mutation = useUserMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<PinValues>({
    resolver: zodResolver(pinFormSchema),
    defaultValues: { pin: "", confirmPin: "" },
  });
  const { errors, isSubmitting } = form.formState;
  const close = (next: boolean) => {
    if (!next) {
      form.reset();
      setFormError(null);
    }
    onOpenChange(next);
  };
  const onSubmit = form.handleSubmit(async ({ pin }) => {
    setFormError(null);
    try {
      await mutation.mutateAsync({ id: user.id, kind: "pin", body: { pin } });
      toast.success(`PIN set for ${user.name}`);
      close(false);
    } catch (error) {
      setFormError(applyServerErrors(error, form.setError, ["pin"]));
    }
  });
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Set a PIN for {user.name}</DialogTitle>
            <DialogDescription>
              Used to unlock the POS and to approve overrides. Tell them the PIN in person; they can
              change it under My account.
            </DialogDescription>
          </DialogHeader>
          <FormError message={formError} />
          <Field
            id="user-pin"
            label="New PIN"
            required
            hint="4 to 6 digits. Avoid repeated or sequential digits such as 1111 or 1234."
            error={errors.pin?.message}
          >
            <Input
              {...describedBy("user-pin", errors.pin?.message)}
              {...form.register("pin")}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              className="font-mono tracking-widest"
            />
          </Field>
          <Field
            id="user-pin-confirm"
            label="Repeat the PIN"
            required
            error={errors.confirmPin?.message}
          >
            <Input
              {...describedBy("user-pin-confirm", errors.confirmPin?.message)}
              {...form.register("confirmPin")}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              className="font-mono tracking-widest"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting}>
              {isSubmitting ? "Saving…" : "Set PIN"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({
  user,
  open,
  onOpenChange,
  onSecret,
}: {
  user: UserDto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSecret: (secret: string) => void;
}) {
  const reset = useResetPassword();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const close = (next: boolean) => {
    if (!next) {
      setPassword("");
      setError(null);
    }
    onOpenChange(next);
  };
  const submit = async () => {
    setError(null);
    if (password !== "") {
      const checked = passwordSchema.safeParse(password);
      if (!checked.success) {
        setError(checked.error.issues[0]?.message ?? "Choose another password");
        return;
      }
    }
    try {
      const result = await reset.mutateAsync({ id: user.id, password: password || undefined });
      const ended = `${result.endedSessions} session${result.endedSessions === 1 ? "" : "s"} ended`;
      toast.success(`Password reset. ${ended}.`);
      close(false);
      if (result.temporaryPassword) onSecret(result.temporaryPassword);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Reset the password of {user.name}?</DialogTitle>
            <DialogDescription>
              They are signed out everywhere and must choose their own password at the next sign-in.
            </DialogDescription>
          </DialogHeader>
          <Field
            id="reset-password"
            label="New password"
            hint="Leave empty to get a temporary password, shown once."
            error={error ?? undefined}
          >
            <PasswordInput
              {...describedBy("reset-password", error ?? undefined)}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} disabled={reset.isPending}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={reset.isPending}
              aria-busy={reset.isPending}
            >
              {reset.isPending ? "Resetting…" : "Reset password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Page --------------------------------------------------------------------------------------
type Dialogs = "status" | "password" | "pin" | "sessions" | "view" | "authenticator" | null;

/** AUTH-07, AUTH-08: one staff account — details, access, sessions and history. */
export function UserPage({ id }: { id: string }) {
  const holdActions = useLegalHoldActions();
  const user = useUser(id);
  const { can, me } = useSession();
  const mutation = useUserMutation();
  const revokeAll = useRevokeUserSessions();
  const resetSecondFactor = useResetSecondFactor();
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [secret, setSecret] = useState<string | null>(null);

  if (user.isPending || user.isError) {
    return (
      <>
        <PageHeader title="User" breadcrumbs={crumbs} />
        {user.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={user.error} onRetry={() => void user.refetch()} />
        )}
      </>
    );
  }
  const data = user.data;
  const isSelf = me.user.id === data.id;
  const deactivating = data.isActive;
  // Only an owner can change an owner (the API enforces it; this hides dead buttons).
  const manageable = !data.isOwner || me.isOwner;
  const canEdit = can("user.update") && manageable;

  return (
    <>
      <DocumentPage
        title={data.name}
        breadcrumbs={[...crumbs, { label: data.name }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={data.isActive ? "active" : "inactive"} />
            {data.isActive && isLocked(data) ? <StatusBadge status="locked" /> : null}
            {data.mustChangePassword ? <Badge tone="warning">Temporary password</Badge> : null}
            {isSelf ? <Badge tone="info">You</Badge> : null}
            <LegalHoldBadge subjectType="user" subjectId={data.id} />
          </span>
        }
        facts={[
          { label: "Roles", value: data.roles.map((role) => role.name).join(", ") || "None" },
          {
            label: "Last sign-in",
            value: data.lastLoginAt ? formatRelative(data.lastLoginAt) : "never",
          },
        ]}
        actions={[
          ...(manageable
            ? [
                ...(can("user.password.reset") && !isSelf && data.isActive
                  ? [
                      {
                        label: "Reset password",
                        icon: KeyRound,
                        onSelect: () => setDialog("password"),
                      },
                    ]
                  : []),
                ...(can("user.password.reset") && !isSelf && data.isActive
                  ? [
                      {
                        label: "Clear authenticator app",
                        icon: ShieldOff,
                        destructive: true,
                        onSelect: () => setDialog("authenticator"),
                      },
                    ]
                  : []),
                ...(can("user.pin.reset") && !isSelf && data.isActive
                  ? [
                      {
                        label: data.hasPin ? "Change PIN" : "Set PIN",
                        icon: ShieldCheck,
                        onSelect: () => setDialog("pin"),
                      },
                    ]
                  : []),
                ...(can("platform.impersonate") && !isSelf && data.isActive
                  ? [
                      {
                        label: "View as this user",
                        icon: Eye,
                        onSelect: () => setDialog("view"),
                      },
                    ]
                  : []),
                ...(can("user.deactivate") && !isSelf
                  ? [
                      deactivating
                        ? {
                            label: "Deactivate user",
                            icon: Ban,
                            destructive: true,
                            onSelect: () => setDialog("status"),
                          }
                        : {
                            label: "Reactivate user",
                            icon: RotateCcw,
                            onSelect: () => setDialog("status"),
                          },
                    ]
                  : []),
              ]
            : []),
          ...holdActions({
            subjectType: "user",
            documentType: null,
            subject: {
              id: data.id,
              label: data.username ? `${data.name} · ${data.username}` : data.name,
            },
          }),
        ]}
        tabs={[
          {
            value: "details",
            label: "Details",
            content: <DetailsTab key={data.updatedAt} user={data} canEdit={canEdit} />,
          },
          {
            value: "access",
            label: "Roles and branches",
            content: <AccessTab key={data.updatedAt} user={data} canEdit={canEdit} />,
          },
          {
            value: "sessions",
            label: "Sessions",
            content: <SessionsTab user={data} onEndAll={() => setDialog("sessions")} />,
          },
        ]}
        timeline={{ entityType: "user", entityId: data.id }}
      />
      <ConfirmDialog
        open={dialog === "status"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={deactivating ? `Deactivate ${data.name}?` : `Reactivate ${data.name}?`}
        description={
          deactivating
            ? "They are signed out at once and cannot sign in until reactivated. Everything they did stays on record."
            : "They can sign in again with their existing password, roles and branches."
        }
        confirmLabel={deactivating ? "Deactivate user" : "Reactivate user"}
        destructive={deactivating}
        requireReason={deactivating}
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            {
              id: data.id,
              kind: deactivating ? "deactivate" : "activate",
              body: deactivating ? { reason } : undefined,
            },
            {
              onSuccess: () => {
                toast.success(deactivating ? "User deactivated" : "User reactivated");
                setDialog(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
      <ConfirmDialog
        open={dialog === "sessions"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={`End all sessions of ${data.name}?`}
        description="They are signed out on every device and must sign in again."
        confirmLabel="End all sessions"
        destructive
        pending={revokeAll.isPending}
        onConfirm={() =>
          revokeAll.mutate(data.id, {
            onSuccess: (result) => {
              toast.success(`${result.ended} session${result.ended === 1 ? "" : "s"} ended`);
              setDialog(null);
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
      <ConfirmDialog
        open={dialog === "authenticator"}
        onOpenChange={(open) => !open && setDialog(null)}
        title={`Clear the authenticator app of ${data.name}?`}
        description="For a lost or replaced phone. Their recovery codes stop working, they are signed out everywhere and their remembered devices are forgotten. If their role requires the app, the next sign-in sets it up again after a code by SMS."
        confirmLabel="Clear authenticator app"
        destructive
        requireReason
        pending={resetSecondFactor.isPending}
        onConfirm={(reason) =>
          resetSecondFactor.mutate(
            { id: data.id, reason },
            {
              onSuccess: (result) => {
                toast.success(
                  `Authenticator app cleared; ${result.endedSessions} session${result.endedSessions === 1 ? "" : "s"} ended`,
                );
                setDialog(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
      <ViewAsDialog
        user={data}
        open={dialog === "view"}
        onOpenChange={(open) => !open && setDialog(null)}
      />
      <ResetPasswordDialog
        user={data}
        open={dialog === "password"}
        onOpenChange={(open) => !open && setDialog(null)}
        onSecret={setSecret}
      />
      <SetPinDialog
        user={data}
        open={dialog === "pin"}
        onOpenChange={(open) => !open && setDialog(null)}
      />
      <SecretDialog
        open={secret !== null}
        onOpenChange={(open) => !open && setSecret(null)}
        title="Temporary password"
        description={`Pass this on to ${data.name}; it works once.`}
        secret={secret}
      />
    </>
  );
}
