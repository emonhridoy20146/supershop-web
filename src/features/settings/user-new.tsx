"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  bdMobileSchema,
  emailSchema,
  passwordSchema,
  textSchema,
  usernameSchema,
  uuidv7,
} from "@supershop/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { PasswordInput } from "@/features/auth/password-input";
import { useSession } from "@/features/auth/session";
import { ApiError } from "@/lib/api";
import { useCreateUser } from "./api";
import { useAllBranches, useEveryRole } from "./common";
import { SecretDialog } from "./secret-dialog";
import { CheckboxList } from "./form-controls";
import { blankToNull } from "./form-values";

const schema = z
  .object({
    name: textSchema(120),
    phone: blankToNull(bdMobileSchema),
    username: blankToNull(usernameSchema),
    email: blankToNull(emailSchema),
    // Not trimmed: spaces in a password are significant. Empty asks for a temporary one.
    password: z.string().superRefine((value, ctx) => {
      if (value === "") return;
      const result = passwordSchema.safeParse(value);
      if (!result.success)
        for (const issue of result.error.issues)
          ctx.addIssue({ code: "custom", message: issue.message });
    }),
    roleIds: z.array(z.string()).min(1, { error: "Choose at least one role" }),
    branchIds: z.array(z.string()),
  })
  .refine((values) => values.phone !== null || values.username !== null, {
    error: "Give a phone number or a username to sign in with",
    path: ["username"],
  });
type Input_ = z.input<typeof schema>;
type Output = z.output<typeof schema>;

const FIELDS = ["name", "phone", "username", "email", "password", "roleIds", "branchIds"] as const;

export function ChoiceSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  );
}

/** AUTH-07, AUTH-08: a new staff account with its roles and branches. */
export function UserNew() {
  const router = useRouter();
  const { me } = useSession();
  const roles = useEveryRole("active");
  const branches = useAllBranches("active");
  const create = useCreateUser();
  const [id] = useState(() => uuidv7());
  const [formError, setFormError] = useState<{ message: string; requestId: string | null } | null>(
    null,
  );
  const [secret, setSecret] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const form = useForm<Input_, unknown, Output>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      phone: "",
      username: "",
      email: "",
      password: "",
      roleIds: [],
      branchIds: [],
    },
  });
  const { errors, isDirty } = form.formState;
  const staffRoles = (roles.data ?? []).filter((role) => role.audience === "staff");

  const onSubmit = form.handleSubmit(async ({ password, ...values }) => {
    setFormError(null);
    try {
      const result = await create.mutateAsync({ id, ...values, ...(password ? { password } : {}) });
      setSaved(true);
      toast.success(`${result.user.name} added`);
      if (result.temporaryPassword) setSecret(result.temporaryPassword);
      else router.push(`/settings/users/${id}`);
    } catch (error) {
      const message = applyServerErrors(error, form.setError, FIELDS);
      if (message)
        setFormError({ message, requestId: error instanceof ApiError ? error.requestId : null });
    }
  });

  return (
    <>
      <PageHeader
        title="Add user"
        breadcrumbs={[
          { label: "Settings", href: "/settings" },
          { label: "Users", href: "/settings/users" },
          { label: "Add" },
        ]}
      />
      <FormLayout
        onSubmit={onSubmit}
        dirty={isDirty && !saved}
        pending={create.isPending}
        submitLabel="Add user"
        onCancel={() => router.push("/settings/users")}
        error={
          <FormError
            message={formError?.message ?? null}
            requestId={formError?.requestId ?? null}
          />
        }
      >
        <FormSection
          title="Person"
          description="They sign in with the phone number or the username, whichever they prefer."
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
            />
          </Field>
          <Field
            id="user-username"
            label="Username"
            hint="3–32 lower-case letters, digits, dots or dashes"
            error={errors.username?.message}
          >
            <Input
              {...describedBy("user-username", errors.username?.message)}
              {...form.register("username")}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </Field>
          <Field id="user-email" label="E-mail" error={errors.email?.message}>
            <Input
              {...describedBy("user-email", errors.email?.message)}
              {...form.register("email")}
              type="email"
              autoComplete="off"
            />
          </Field>
          <Field
            id="user-password"
            label="First password"
            hint="Leave empty to get a temporary password, shown once. Either way they choose their own at first sign-in."
            error={errors.password?.message}
          >
            <PasswordInput
              {...describedBy("user-password", errors.password?.message)}
              {...form.register("password")}
              autoComplete="new-password"
            />
          </Field>
        </FormSection>

        <FormSection
          title="Roles"
          description="Roles decide what the person may see and do. You can only give access you hold yourself."
        >
          <div className="md:col-span-2">
            {roles.isPending ? (
              <ChoiceSkeleton />
            ) : (
              <Controller
                control={form.control}
                name="roleIds"
                render={({ field }) => (
                  <CheckboxList
                    id="user-roles"
                    legend="Roles"
                    columns
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.roleIds?.message}
                    empty="No roles can be loaded."
                    options={staffRoles.map((role) => ({
                      value: role.id,
                      label: role.name,
                      description: role.description,
                      disabled: role.locked && !me.isOwner,
                    }))}
                  />
                )}
              />
            )}
          </div>
        </FormSection>

        <FormSection
          title="Branches"
          description="Where the person works. An owner always has every branch."
        >
          <div className="md:col-span-2">
            {branches.isPending ? (
              <ChoiceSkeleton />
            ) : (
              <Controller
                control={form.control}
                name="branchIds"
                render={({ field }) => (
                  <CheckboxList
                    id="user-branches"
                    legend="Branches"
                    columns
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.branchIds?.message}
                    empty="No active branches."
                    options={(branches.data ?? []).map((branch) => ({
                      value: branch.id,
                      label: (
                        <>
                          <span className="font-mono">{branch.code}</span> · {branch.name}
                        </>
                      ),
                    }))}
                  />
                )}
              />
            )}
          </div>
        </FormSection>
      </FormLayout>
      <SecretDialog
        open={secret !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSecret(null);
            router.push(`/settings/users/${id}`);
          }
        }}
        title="Temporary password"
        description="The account is ready. Pass this password on; it works once."
        secret={secret}
      />
    </>
  );
}
