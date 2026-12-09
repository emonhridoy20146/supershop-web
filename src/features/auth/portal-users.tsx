"use client";

import {
  formatBdPhone,
  isBdMobile,
  normalizeBdPhone,
  uuidv7,
  type CreateSupplierUserResultDto,
  type SupplierUserDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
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
import { errorMessage } from "@/features/settings/common";
import { SecretDialog } from "@/features/settings/secret-dialog";
import { api } from "@/lib/api";
import { formatRelative } from "@/lib/format";

/**
 * AUTH-05, AUTH-13: the people of an outside party — a supplier (D-124) or an investor (D-222) —
 * who may sign in to its portal: add, edit, switch off and on, and a new temporary password.
 * Both portals take the same bodies and answer with the same user record.
 */

/** A portal user; suppliers' and investors' are the same record. */
export type PortalUserDto = SupplierUserDto;
type CreatedPortalUser = CreateSupplierUserResultDto;

/**
 * Something with an @ between two parts and a dot after it: "sales@example.com" passes,
 * "sales@example" and "no at sign" do not.
 * https://regex101.com/?regex=%5E%5B%5E%5Cs%40%5D%2B%40%5B%5E%5Cs%40%5D%2B%5C.%5B%5E%5Cs%40%5D%2B%24
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_MAX = 80;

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
  if (email && !EMAIL.test(email)) problems.email = "Enter an e-mail address";
  return problems;
}

export interface PortalUsersProps {
  /** The users' collection, e.g. `/suppliers/:id/users`. */
  readonly path: string;
  readonly queryKey: QueryKey;
  /** Whose people they are: "Rahim Traders". */
  readonly ownerName: string;
  /** "supplier portal" or "investor portal". */
  readonly portalName: string;
  /** Where they sign in, e.g. `/supplier/login`. */
  readonly loginPath: string;
  /** Who to add when there is nobody yet. */
  readonly emptyDescription: string;
}

type UserAction = "deactivate" | "activate" | "reset-password";

const ACTION_TEXT: Readonly<
  Record<
    UserAction,
    {
      title: (name: string) => string;
      description: string;
      confirm: string;
    }
  >
> = {
  "reset-password": {
    title: (name) => `New password for ${name}?`,
    description:
      "A temporary password is made and shown once; they choose their own at the next sign-in. Their sessions end.",
    confirm: "Make a new password",
  },
  deactivate: {
    title: (name) => `Switch off ${name}?`,
    description: "They are signed out and cannot sign in until switched on again.",
    confirm: "Switch off",
  },
  activate: {
    title: (name) => `Switch on ${name}?`,
    description: "They can sign in to the portal again.",
    confirm: "Switch on",
  },
};

function UserForm({
  props,
  user,
  onDone,
  onTemporary,
}: {
  props: PortalUsersProps;
  user: PortalUserDto | null;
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
    mutationFn: (): Promise<PortalUserDto | CreatedPortalUser> => {
      const fields = {
        name: name.trim(),
        phone: phone.trim() ? (normalizeBdPhone(phone) ?? phone.trim()) : null,
        email: email.trim() || null,
      };
      return user
        ? api.patch<PortalUserDto>(`${props.path}/${user.id}`, {
            ...fields,
            ifUnmodifiedSince: user.updatedAt,
          })
        : api.post<CreatedPortalUser>(props.path, { id, ...fields });
    },
    onSuccess: (result) => {
      toast.success(user ? "Portal user saved" : "Portal user added");
      if (!user && "temporaryPassword" in result && result.temporaryPassword)
        onTemporary(result.temporaryPassword);
      onDone();
      return queryClient.invalidateQueries({ queryKey: props.queryKey });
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
            : `They sign in at ${props.loginPath} with the phone or e-mail, a temporary password and a code sent to their mobile, then choose their own password.`}
        </DialogDescription>
      </DialogHeader>
      <Field id="portal-name" label="Name" required error={shown("name")}>
        <Input
          id="portal-name"
          maxLength={NAME_MAX}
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

function UserRow({
  user,
  onEdit,
  onAction,
}: {
  user: PortalUserDto;
  onEdit: () => void;
  onAction: (kind: UserAction) => void;
}) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-6">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{user.name}</span>
          {user.isActive ? null : <Badge tone="neutral">Off</Badge>}
          {user.isActive && user.mustChangePassword ? (
            <Badge tone="warning">Has not signed in yet</Badge>
          ) : null}
        </span>
        <span className="text-sm break-all text-muted-foreground">
          {[user.phone ? formatBdPhone(user.phone) : null, user.email].filter(Boolean).join(" · ")}
        </span>
        <span className="text-xs text-muted-foreground">
          {user.lastLoginAt
            ? `Last signed in ${formatRelative(user.lastLoginAt)}`
            : "Never signed in"}
        </span>
      </span>
      <span className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onEdit}>
          <Pencil aria-hidden />
          Edit<span className="sr-only"> {user.name}</span>
        </Button>
        {user.isActive ? (
          <Button variant="outline" size="sm" onClick={() => onAction("reset-password")}>
            <KeyRound aria-hidden />
            New password<span className="sr-only"> for {user.name}</span>
          </Button>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          onClick={() => onAction(user.isActive ? "deactivate" : "activate")}
        >
          <Power aria-hidden />
          {user.isActive ? "Switch off" : "Switch on"}
          <span className="sr-only"> {user.name}</span>
        </Button>
      </span>
    </li>
  );
}

/** The portal users of one supplier or investor, as a card. */
export function PortalUsersCard(props: PortalUsersProps) {
  const queryClient = useQueryClient();
  const users = useQuery({
    queryKey: props.queryKey,
    queryFn: () => api.get<PortalUserDto[]>(props.path, { branchId: null }),
  });
  const action = useMutation({
    mutationFn: (input: { user: PortalUserDto; kind: UserAction; reason?: string }) =>
      api.post<PortalUserDto | CreatedPortalUser>(
        `${props.path}/${input.user.id}/${input.kind}`,
        input.kind === "deactivate" ? { reason: input.reason } : {},
        { branchId: null },
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: props.queryKey }),
  });
  const [editing, setEditing] = useState<PortalUserDto | "new" | null>(null);
  const [confirming, setConfirming] = useState<{ user: PortalUserDto; kind: UserAction } | null>(
    null,
  );
  const [secret, setSecret] = useState<string | null>(null);
  const text = confirming ? ACTION_TEXT[confirming.kind] : null;

  const body = () => {
    if (users.isPending)
      return (
        <div className="p-4">
          <PageSkeleton rows={2} />
        </div>
      );
    if (users.isError)
      return <ErrorState error={users.error} onRetry={() => void users.refetch()} />;
    if (users.data.length === 0)
      return (
        <EmptyState
          icon={UsersRound}
          title="Nobody has portal access"
          description={props.emptyDescription}
        />
      );
    return (
      <ul className="divide-y">
        {users.data.map((user) => (
          <UserRow
            key={user.id}
            user={user}
            onEdit={() => setEditing(user)}
            onAction={(kind) => setConfirming({ user, kind })}
          />
        ))}
      </ul>
    );
  };

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="text-base">Portal users</CardTitle>
            <CardDescription>
              People at {props.ownerName} who can sign in to the {props.portalName}.
            </CardDescription>
          </div>
          <Button onClick={() => setEditing("new")} className="self-start">
            <Plus aria-hidden />
            Add user
          </Button>
        </CardHeader>
        <CardContent className="p-0">{body()}</CardContent>
      </Card>

      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing ? (
            <UserForm
              key={editing === "new" ? "new" : editing.id}
              props={props}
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
        title={text && confirming ? text.title(confirming.user.name) : ""}
        description={text?.description}
        confirmLabel={text?.confirm ?? ""}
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
    </>
  );
}
