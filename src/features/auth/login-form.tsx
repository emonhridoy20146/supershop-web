"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { loginBodySchema } from "@supershop/shared";
import { LogIn } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { safeNextPath } from "@/lib/safe-redirect";
import { useLogin } from "./api";
import { PasswordInput } from "./password-input";

const schema = loginBodySchema.pick({ identifier: true, password: true });
type Values = z.input<typeof schema>;

/**
 * Sign-in with a password: staff by phone number or username (AUTH-01), supplier-portal users by
 * phone number or e-mail (AUTH-05).
 */
export function LoginForm({ audience = "staff" }: { audience?: "staff" | "supplier" } = {}) {
  const router = useRouter();
  const params = useSearchParams();
  const supplier = audience === "supplier";
  const next = safeNextPath(params.get("next"), supplier ? "/supplier" : "/dashboard");
  const login = useLogin();
  const [formError, setFormError] = useState<{ message: string; requestId: string | null } | null>(
    null,
  );
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { identifier: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const me = await login.mutateAsync({ ...values, audience });
      router.replace(
        me.user.mustChangePassword
          ? `${supplier ? "/supplier" : ""}/change-password?next=${encodeURIComponent(next)}`
          : next,
      );
    } catch (error) {
      const message = applyServerErrors(error, form.setError, ["identifier", "password"]);
      if (message)
        setFormError({ message, requestId: error instanceof ApiError ? error.requestId : null });
      form.resetField("password", { keepError: true });
      form.setFocus("password");
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Sign in</h1>
        <p className="text-sm text-muted-foreground">
          {supplier
            ? "For suppliers: use the phone number or e-mail the shop registered for you."
            : "Use your phone number or username."}
        </p>
      </div>
      {params.get("reason") === "expired" && !formError ? (
        <Alert tone="info" title="Your session has ended">
          Sign in again to continue.
        </Alert>
      ) : null}
      <FormError message={formError?.message ?? null} requestId={formError?.requestId ?? null} />
      <Field
        id="identifier"
        label={supplier ? "Phone number or e-mail" : "Phone number or username"}
        error={errors.identifier?.message}
      >
        <Input
          {...describedBy("identifier", errors.identifier?.message)}
          {...form.register("identifier")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
        />
      </Field>
      <Field id="password" label="Password" error={errors.password?.message}>
        <PasswordInput
          {...describedBy("password", errors.password?.message)}
          {...form.register("password")}
          autoComplete="current-password"
        />
      </Field>
      <Button type="submit" size="lg" disabled={isSubmitting} aria-busy={isSubmitting}>
        <LogIn aria-hidden />
        {isSubmitting ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-xs text-muted-foreground">
        {supplier
          ? "Forgot your password? Ask the shop to make you a new one."
          : "Forgot your password? Ask the owner or a manager to reset it."}
      </p>
    </form>
  );
}
