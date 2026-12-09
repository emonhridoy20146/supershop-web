"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  formatBDT,
  formatPercentBp,
  isPermission,
  paisa,
  parsePercentBp,
  textSchema,
  uuidv7,
  type Paisa,
  type Permission,
  type RoleDiscountLimitsDto,
  type RoleDto,
} from "@supershop/shared";
import { Archive, ArchiveRestore, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { api, ApiError } from "@/lib/api";
import { useRole, useRoleMutation } from "./api";
import { errorMessage, isStale, useEveryRole } from "./common";
import { ViewOnlyNotice } from "./view-only-notice";
import { SelectControl } from "./form-controls";
import { blankToNull } from "./form-values";
import { PermissionMatrix } from "./permission-matrix";
import { permissionDiff } from "./permission-matrix-logic";
import { RoleBadges } from "./role-badges";

const crumbs = [
  { label: "Settings", href: "/settings" },
  { label: "Roles and permissions", href: "/settings/roles" },
];

function toSet(permissions: readonly string[]): ReadonlySet<Permission> {
  return new Set(permissions.filter(isPermission));
}

const detailsSchema = z.object({
  name: textSchema(60),
  description: blankToNull(textSchema(300)),
});
type DetailsInput = z.input<typeof detailsSchema>;
type DetailsOutput = z.output<typeof detailsSchema>;

function DiffSummary({ added, removed }: { added: number; removed: number }) {
  if (added === 0 && removed === 0) return null;
  const parts = [
    added > 0 ? `${added} permission${added === 1 ? "" : "s"} added` : null,
    removed > 0 ? `${removed} removed` : null,
  ].filter(Boolean);
  return (
    <Alert tone="info" title={`Unsaved: ${parts.join(", ")}`}>
      People holding this role get the change the next time they load a screen.
    </Alert>
  );
}

// Permissions tab ---------------------------------------------------------------------------
function PermissionsTab({ role, canManage }: { role: RoleDto; canManage: boolean }) {
  const { permissions: mine } = useSession();
  const mutation = useRoleMutation();
  const saved = toSet(role.permissions);
  const [value, setValue] = useState<ReadonlySet<Permission>>(saved);
  const [formError, setFormError] = useState<string | null>(null);
  const diff = permissionDiff(saved, value);
  const dirty = diff.added.length > 0 || diff.removed.length > 0;
  const editable = canManage && !role.locked && role.isActive;

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        setFormError(null);
        mutation.mutate(
          {
            id: role.id,
            kind: "permissions",
            body: { permissions: [...value], ifUnmodifiedSince: role.updatedAt },
          },
          {
            onSuccess: () => toast.success("Permissions saved"),
            onError: (error) =>
              setFormError(
                isStale(error)
                  ? "Someone else changed this role. Reload the page to see the latest permissions."
                  : errorMessage(error),
              ),
          },
        );
      }}
      dirty={dirty}
      pending={mutation.isPending}
      submitLabel="Save permissions"
      stickyActions
      onCancel={dirty ? () => setValue(saved) : undefined}
      error={<FormError message={formError} />}
    >
      {role.locked ? (
        <Alert tone="info" title="The owner role always has every permission">
          It cannot be edited, archived or reset, so the business can never lock itself out.
        </Alert>
      ) : !role.isActive ? (
        <Alert tone="info" title="This role is archived">
          It grants nothing and cannot be assigned. Restore it to edit its permissions.
        </Alert>
      ) : canManage ? null : (
        <ViewOnlyNotice permission="role.manage" />
      )}
      <h2 className="sr-only">Permissions of {role.name}</h2>
      <DiffSummary added={diff.added.length} removed={diff.removed.length} />
      <PermissionMatrix
        audience={role.audience}
        value={value}
        onChange={setValue}
        defaults={role.defaultPermissions ? new Set(role.defaultPermissions) : null}
        grantable={mine}
        disabled={!editable}
      />
    </FormLayout>
  );
}

// Details tab -------------------------------------------------------------------------------
function DetailsTab({ role, canManage }: { role: RoleDto; canManage: boolean }) {
  const mutation = useRoleMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<DetailsInput, unknown, DetailsOutput>({
    resolver: zodResolver(detailsSchema),
    defaultValues: { name: role.name, description: role.description ?? "" },
  });
  const { errors, isDirty } = form.formState;
  const editable = canManage && !role.locked;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      await mutation.mutateAsync({
        id: role.id,
        kind: "update",
        body: { ...values, ifUnmodifiedSince: role.updatedAt },
      });
      toast.success("Role saved");
    } catch (error) {
      setFormError(
        isStale(error)
          ? "Someone else changed this role. Reload the page to see the latest details."
          : applyServerErrors(error, form.setError, ["name", "description"]),
      );
    }
  });

  return (
    <FormLayout
      onSubmit={onSubmit}
      dirty={isDirty}
      pending={mutation.isPending}
      submitLabel="Save role"
      error={<FormError message={formError} />}
    >
      {editable ? null : role.locked ? (
        <Alert tone="info" title="The owner role cannot be renamed" />
      ) : (
        <ViewOnlyNotice permission="role.manage" />
      )}
      <FormSection title="Role" description="The name people see when roles are assigned.">
        <Field
          id="role-name"
          label="Name"
          required
          error={errors.name?.message}
          className="md:col-span-2"
        >
          <Input
            {...describedBy("role-name", errors.name?.message)}
            {...form.register("name")}
            maxLength={60}
            autoComplete="off"
            disabled={!editable}
          />
        </Field>
        <Field
          id="role-description"
          label="Description"
          hint="Who should hold this role and what it is for."
          error={errors.description?.message}
          className="md:col-span-2"
        >
          <Textarea
            {...describedBy("role-description", errors.description?.message)}
            {...form.register("description")}
            maxLength={300}
            disabled={!editable}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

// Page --------------------------------------------------------------------------------------
type Confirming = "reset" | "archive" | "restore" | null;

const CONFIRM_TEXT = {
  reset: {
    title: (name: string) => `Reset ${name} to its default permissions?`,
    description:
      "Every change made to this built-in role is undone. People holding it get the default access.",
    label: "Reset role",
    done: "Role reset to its defaults",
  },
  archive: {
    title: (name: string) => `Archive ${name}?`,
    description:
      "An archived role grants nothing and cannot be assigned. Only a role nobody holds can be archived.",
    label: "Archive role",
    done: "Role archived",
  },
  restore: {
    title: (name: string) => `Restore ${name}?`,
    description: "The role can be assigned again with the permissions it had.",
    label: "Restore role",
    done: "Role restored",
  },
} as const;

/** AUTH-07: one role — its permission matrix, details and history. */
/** "5% a line (up to ৳500), 2% a bill" — a role's manual discount limits without a PIN. */
function limitsText(limits: RoleDiscountLimitsDto): string {
  const part = (bp: number, cap: number | null, what: string) =>
    bp === 0
      ? `none a ${what}`
      : `${formatPercentBp(bp)}% a ${what}${cap === null ? "" : ` (up to ${formatBDT(paisa(cap))})`}`;
  return `${part(limits.maxLineDiscountBp, limits.maxLineDiscountPaisa, "line")}, ${part(limits.maxBillDiscountBp, limits.maxBillDiscountPaisa, "bill")}`;
}

/**
 * PRC-06, D-159 (Q-PR4, Q-P3a): the manual discount people with this role give at the counter
 * before a manager's PIN is needed. Only the owner changes them: they widen what a role can give.
 */
function DiscountLimitsTab({ role, limits }: { role: RoleDto; limits: RoleDiscountLimitsDto }) {
  const { me } = useSession();
  const mutation = useRoleMutation();
  const editable = Boolean(me?.isOwner) && !role.locked && role.isActive;
  const [line, setLine] = useState(formatPercentBp(limits.maxLineDiscountBp));
  const [bill, setBill] = useState(formatPercentBp(limits.maxBillDiscountBp));
  const [lineCap, setLineCap] = useState<Paisa | null>(
    limits.maxLineDiscountPaisa === null ? null : paisa(limits.maxLineDiscountPaisa),
  );
  const [billCap, setBillCap] = useState<Paisa | null>(
    limits.maxBillDiscountPaisa === null ? null : paisa(limits.maxBillDiscountPaisa),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const save = (body: RoleDiscountLimitsDto, done: string) =>
    mutation.mutate(
      {
        id: role.id,
        kind: "discountLimits",
        body: { ...body, ifUnmodifiedSince: role.updatedAt },
      },
      {
        onSuccess: () => toast.success(done),
        onError: (error) =>
          setProblem(
            isStale(error)
              ? "Someone else changed this role. Reload the page to see the latest limits."
              : errorMessage(error),
          ),
      },
    );
  const bpOf = (text: string): number | null => {
    try {
      const bp = parsePercentBp(text.trim() === "" ? "0" : text);
      return bp <= 10_000 ? bp : null;
    } catch {
      return null;
    }
  };
  const defaults = role.defaultDiscountLimits ?? null;
  return (
    <form
      noValidate
      className="flex max-w-2xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const lineBp = bpOf(line);
        const billBp = bpOf(bill);
        if (lineBp === null || billBp === null) return setProblem("Percentages from 0 to 100");
        setProblem(null);
        save(
          {
            maxLineDiscountBp: lineBp,
            maxBillDiscountBp: billBp,
            maxLineDiscountPaisa: lineCap,
            maxBillDiscountPaisa: billCap,
          },
          "Discount limits saved",
        );
      }}
    >
      <p className="text-sm text-muted-foreground">
        A cashier with this role may give up to these discounts by hand; more needs a manager&apos;s
        PIN. A user with several roles gets the largest. 0 means every manual discount needs a PIN.
      </p>
      {editable ? null : (
        <Alert tone="info" title="Only the owner changes discount limits">
          They widen what this role may give without a manager.
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="limit-line" label="On one line (%)" required>
          <Input
            id="limit-line"
            inputMode="decimal"
            value={line}
            disabled={!editable}
            onChange={(event) => setLine(event.target.value)}
          />
        </Field>
        <Field id="limit-line-cap" label="On one line, at most" hint="Empty: no taka cap">
          <MoneyInput
            id="limit-line-cap"
            value={lineCap}
            onChange={setLineCap}
            disabled={!editable}
          />
        </Field>
        <Field id="limit-bill" label="On the whole bill (%)" required>
          <Input
            id="limit-bill"
            inputMode="decimal"
            value={bill}
            disabled={!editable}
            onChange={(event) => setBill(event.target.value)}
          />
        </Field>
        <Field id="limit-bill-cap" label="On the whole bill, at most" hint="Empty: no taka cap">
          <MoneyInput
            id="limit-bill-cap"
            value={billCap}
            onChange={setBillCap}
            disabled={!editable}
          />
        </Field>
      </div>
      {defaults ? (
        <p className="text-sm text-muted-foreground">
          Default for this role: {limitsText(defaults)}.
        </p>
      ) : null}
      {problem ? <FormError message={problem} /> : null}
      {editable ? (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={mutation.isPending}>
            Save limits
          </Button>
          {defaults ? (
            <Button
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => {
                setLine(formatPercentBp(defaults.maxLineDiscountBp));
                setBill(formatPercentBp(defaults.maxBillDiscountBp));
                setLineCap(
                  defaults.maxLineDiscountPaisa === null
                    ? null
                    : paisa(defaults.maxLineDiscountPaisa),
                );
                setBillCap(
                  defaults.maxBillDiscountPaisa === null
                    ? null
                    : paisa(defaults.maxBillDiscountPaisa),
                );
                save(defaults, "Discount limits back to the default");
              }}
            >
              <RotateCcw aria-hidden />
              Reset to default
            </Button>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

export function RolePage({ id }: { id: string }) {
  const role = useRole(id);
  const { can } = useSession();
  const mutation = useRoleMutation();
  const [confirming, setConfirming] = useState<Confirming>(null);
  const canManage = can("role.manage");

  if (role.isPending || role.isError) {
    return (
      <>
        <PageHeader title="Role" breadcrumbs={crumbs} />
        {role.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={role.error} onRetry={() => void role.refetch()} />
        )}
      </>
    );
  }
  const data = role.data;
  const text = confirming ? CONFIRM_TEXT[confirming] : null;
  const changedFromDefault = data.defaultPermissions
    ? permissionDiff(new Set(data.defaultPermissions), new Set(data.permissions))
    : null;
  const differs =
    changedFromDefault !== null &&
    changedFromDefault.added.length + changedFromDefault.removed.length > 0;

  return (
    <>
      <DocumentPage
        title={data.name}
        breadcrumbs={[...crumbs, { label: data.name }]}
        status={<RoleBadges role={data} />}
        facts={[
          { label: "Permissions", value: data.permissionCount },
          {
            label: "Users",
            value:
              data.userCount > 0 && can("user.view") ? (
                <Link
                  href={`/settings/users?roleId=${data.id}&status=all`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {data.userCount}
                </Link>
              ) : (
                data.userCount
              ),
          },
          ...(changedFromDefault
            ? [{ label: "Defaults", value: differs ? "changed" : "unchanged" }]
            : []),
          ...(data.discountLimits && data.audience === "staff"
            ? [{ label: "Discount without a PIN", value: limitsText(data.discountLimits) }]
            : []),
        ]}
        actions={
          canManage && !data.locked
            ? [
                ...(data.isSystem && data.isActive
                  ? [
                      {
                        label: "Reset to default",
                        icon: RotateCcw,
                        disabled: !differs,
                        onSelect: () => setConfirming("reset"),
                      },
                    ]
                  : []),
                ...(!data.isSystem && data.isActive
                  ? [
                      {
                        label: "Archive role",
                        icon: Archive,
                        destructive: true,
                        onSelect: () => setConfirming("archive"),
                      },
                    ]
                  : []),
                ...(!data.isActive
                  ? [
                      {
                        label: "Restore role",
                        icon: ArchiveRestore,
                        onSelect: () => setConfirming("restore"),
                      },
                    ]
                  : []),
              ]
            : []
        }
        tabs={[
          {
            value: "permissions",
            label: "Permissions",
            content: <PermissionsTab key={data.updatedAt} role={data} canManage={canManage} />,
          },
          ...(data.audience === "staff" && data.discountLimits
            ? [
                {
                  value: "discounts",
                  label: "Discount limits",
                  content: (
                    <DiscountLimitsTab
                      key={data.updatedAt}
                      role={data}
                      limits={data.discountLimits}
                    />
                  ),
                },
              ]
            : []),
          {
            value: "details",
            label: "Details",
            content: <DetailsTab key={data.updatedAt} role={data} canManage={canManage} />,
          },
        ]}
        timeline={{ entityType: "role", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={text ? text.title(data.name) : ""}
        description={text?.description}
        confirmLabel={text?.label ?? ""}
        destructive={confirming === "archive" || confirming === "reset"}
        pending={mutation.isPending}
        onConfirm={() => {
          if (!confirming || !text) return;
          mutation.mutate(
            { id: data.id, kind: confirming },
            {
              onSuccess: () => {
                toast.success(text.done);
                setConfirming(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </>
  );
}

// New role ----------------------------------------------------------------------------------
/** AUTH-07: a custom staff role, optionally started from an existing role's permissions. */
export function RoleNew() {
  const router = useRouter();
  const { permissions: mine } = useSession();
  const roles = useEveryRole("active");
  const mutation = useRoleMutation();
  const [id] = useState(() => uuidv7());
  const [value, setValue] = useState<ReadonlySet<Permission>>(new Set());
  const [template, setTemplate] = useState("");
  const [copying, setCopying] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<{ message: string; requestId: string | null } | null>(
    null,
  );
  const form = useForm<DetailsInput, unknown, DetailsOutput>({
    resolver: zodResolver(detailsSchema),
    defaultValues: { name: "", description: "" },
  });
  const { errors, isDirty } = form.formState;

  const copyFrom = async (roleId: string) => {
    setTemplate(roleId);
    if (roleId === "") return;
    setCopying(true);
    try {
      const source = await api.get<RoleDto>(`/roles/${roleId}`);
      // Only what the person may grant: the API refuses anything else (06 §3).
      const allowed = source.permissions.filter(
        (permission): permission is Permission => isPermission(permission) && mine.has(permission),
      );
      setValue(new Set(allowed));
      const skipped = source.permissions.length - allowed.length;
      toast.success(
        skipped > 0
          ? `Copied ${allowed.length} permissions from ${source.name}; ${skipped} you do not hold were left out.`
          : `Copied ${allowed.length} permissions from ${source.name}`,
      );
    } catch (error) {
      toast.error(errorMessage(error));
      setTemplate("");
    } finally {
      setCopying(false);
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const created = await mutation.mutateAsync({
        id,
        kind: "create",
        body: { id, ...values, permissions: [...value] },
      });
      setSaved(true);
      toast.success(`Role ${created.name} added`);
      router.push(`/settings/roles/${created.id}`);
    } catch (error) {
      const message = applyServerErrors(error, form.setError, ["name", "description"]);
      if (message)
        setFormError({ message, requestId: error instanceof ApiError ? error.requestId : null });
    }
  });

  return (
    <>
      <PageHeader title="Add role" breadcrumbs={[...crumbs, { label: "Add" }]} />
      <FormLayout
        onSubmit={onSubmit}
        dirty={(isDirty || value.size > 0) && !saved}
        pending={mutation.isPending}
        submitLabel="Add role"
        stickyActions
        onCancel={() => router.push("/settings/roles")}
        error={
          <FormError
            message={formError?.message ?? null}
            requestId={formError?.requestId ?? null}
          />
        }
      >
        <FormSection title="Role" description="A custom role for staff of this business.">
          <Field id="role-name" label="Name" required error={errors.name?.message}>
            <Input
              {...describedBy("role-name", errors.name?.message)}
              {...form.register("name")}
              maxLength={60}
              autoComplete="off"
            />
          </Field>
          <Field
            id="role-template"
            label="Start from"
            hint="Copies that role’s permissions as a starting point."
          >
            <SelectControl
              id="role-template"
              value={template}
              onChange={(next) => void copyFrom(next)}
              placeholder={roles.isPending ? "Loading roles…" : "An empty role"}
              noneLabel="An empty role"
              disabled={copying}
              describedById="role-template-hint"
              options={(roles.data ?? [])
                .filter((role) => role.audience === "staff" && !role.locked)
                .map((role) => ({ value: role.id, label: role.name }))}
            />
          </Field>
          <Field
            id="role-description"
            label="Description"
            hint="Who should hold this role and what it is for."
            error={errors.description?.message}
            className="md:col-span-2"
          >
            <Textarea
              {...describedBy("role-description", errors.description?.message)}
              {...form.register("description")}
              maxLength={300}
            />
          </Field>
        </FormSection>
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-semibold">Permissions</h2>
            <p className="text-sm text-muted-foreground">
              Tick what people with this role may do. You can only give access you hold yourself.
            </p>
          </div>
          <PermissionMatrix audience="staff" value={value} onChange={setValue} grantable={mine} />
        </section>
      </FormLayout>
    </>
  );
}
