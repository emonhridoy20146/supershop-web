"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { changePasswordBodySchema, STAFF_PASSWORD_MIN_LENGTH } from "@supershop/shared";
import { KeyRound } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { safeNextPath } from "@/lib/safe-redirect";
import { useChangePassword } from "./account-api";
import { useLogout, useMe } from "./api";
import { PasswordInput } from "./password-input";
import { AUTHENTICATOR_SETUP_PATH, PORTALS, portalOf } from "./portals";

const schema = changePasswordBodySchema
  .extend({ confirmPassword: z.string() })
  .refine((values) => values.newPassword === values.confirmPassword, {
    error: "The two new passwords do not match",
    path: ["confirmPassword"],
  });
type Values = z.input<typeof schema>;

/** Own password change; the only screen open while a change is required (AUTH-06, AUTH-09). */
export function ChangePasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const me = useMe();
  const portal = portalOf(me.data?.user.type);
  const next = safeNextPath(params.get("next"), portal ? PORTALS[portal].home : "/dashboard");
  const change = useChangePassword();
  const logout = useLogout();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });
  const { errors, isSubmitting } = form.formState;

  if (me.isPending) return <PageSkeleton rows={3} />;
  const required = me.data?.user.mustChangePassword ?? false;

  const onSubmit = form.handleSubmit(async ({ currentPassword, newPassword }) => {
    setFormError(null);
    try {
      const result = await change.mutateAsync({ currentPassword, newPassword });
      toast.success(
        result.endedSessions > 0
          ? `Password changed. ${result.endedSessions} other session${result.endedSessions === 1 ? " was" : "s were"} signed out.`
          : "Password changed.",
      );
      // OPS-10: a role that must use the authenticator sets it up next, before anything else.
      router.replace(
        me.data?.user.totpEnrolmentRequired
          ? `${AUTHENTICATOR_SETUP_PATH}?next=${encodeURIComponent(next)}`
          : next,
      );
    } catch (error) {
      setFormError(applyServerErrors(error, form.setError, ["currentPassword", "newPassword"]));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Change your password</h1>
        <p className="text-sm text-muted-foreground">{me.data?.user.name}</p>
      </div>
      {required ? (
        <Alert tone="warning" title="Choose your own password">
          Your account was created or reset with a temporary password. Set a new one to continue.
        </Alert>
      ) : null}
      <FormError message={formError} />
      <Field
        id="currentPassword"
        label={required ? "Temporary password" : "Current password"}
        error={errors.currentPassword?.message}
      >
        <PasswordInput
          {...describedBy("currentPassword", errors.currentPassword?.message)}
          {...form.register("currentPassword")}
          autoComplete="current-password"
          autoFocus
        />
      </Field>
      <Field
        id="newPassword"
        label="New password"
        hint={`At least ${STAFF_PASSWORD_MIN_LENGTH} characters. Not your name, username or phone number.`}
        error={errors.newPassword?.message}
      >
        <PasswordInput
          {...describedBy("newPassword", errors.newPassword?.message)}
          {...form.register("newPassword")}
          autoComplete="new-password"
        />
      </Field>
      <Field
        id="confirmPassword"
        label="Repeat the new password"
        error={errors.confirmPassword?.message}
      >
        <PasswordInput
          {...describedBy("confirmPassword", errors.confirmPassword?.message)}
          {...form.register("confirmPassword")}
          autoComplete="new-password"
        />
      </Field>
      <Button type="submit" size="lg" disabled={isSubmitting} aria-busy={isSubmitting}>
        <KeyRound aria-hidden />
        {isSubmitting ? "Saving…" : "Change password"}
      </Button>
      {required ? (
        <Button
          variant="ghost"
          onClick={() =>
            logout.mutate(undefined, {
              onSettled: () => router.replace(portal ? PORTALS[portal].login : "/login"),
            })
          }
        >
          Sign out instead
        </Button>
      ) : (
        <Button variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
      )}
    </form>
  );
}
