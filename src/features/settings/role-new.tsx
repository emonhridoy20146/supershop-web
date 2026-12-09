"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { isPermission, uuidv7, type Permission, type RoleDto } from "@supershop/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { api, ApiError } from "@/lib/api";
import { useRoleMutation } from "./api";
import { errorMessage, useEveryRole } from "./common";
import { SelectControl } from "./form-controls";
import { PermissionMatrix } from "./permission-matrix";
import { crumbs, detailsSchema, type DetailsInput, type DetailsOutput } from "./role-details";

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
