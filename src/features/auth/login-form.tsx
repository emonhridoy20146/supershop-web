"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { loginBodySchema, type LoginResultDto } from "@supershop/shared";
import { ArrowLeft, LogIn, MessageSquareText, ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { safeNextPath } from "@/lib/safe-redirect";
import { isSecondStep, useLogin, useLoginVerify } from "./api";
import { PasswordInput } from "./password-input";
import { PORTALS, type PortalAudience } from "./portals";

const schema = loginBodySchema.pick({ identifier: true, password: true });
type Values = z.input<typeof schema>;

/** When a new code may be asked for (AUTH-13). */
function resendAtAfter(seconds: number): number {
  return Date.now() + seconds * 1000;
}

/**
 * Sign-in with a password: staff by phone number or username (AUTH-01), supplier-portal users and
 * investors by phone number or e-mail (AUTH-05, FRN-05).
 */
export function LoginForm({ audience = "staff" }: { audience?: "staff" | PortalAudience } = {}) {
  const router = useRouter();
  const params = useSearchParams();
  const portal = audience === "staff" ? null : PORTALS[audience];
  const next = safeNextPath(params.get("next"), portal?.home ?? "/dashboard");
  const login = useLogin();
  const [secondStep, setSecondStep] = useState<{
    identifier: string;
    password: string;
    phoneHint: string;
    resendAt: number;
    rememberDeviceDays: number;
  } | null>(null);
  const [formError, setFormError] = useState<{ message: string; requestId: string | null } | null>(
    null,
  );
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { identifier: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const signedIn = (me: LoginResultDto) =>
    router.replace(
      me.user.mustChangePassword
        ? `${portal?.changePassword ?? "/change-password"}?next=${encodeURIComponent(next)}`
        : next,
    );

  if (secondStep)
    return (
      <CodeStep
        step={secondStep}
        audience={audience}
        onSignedIn={signedIn}
        onBack={() => {
          setSecondStep(null);
          form.resetField("password");
        }}
        onResend={async () => {
          const result = await login.mutateAsync({
            identifier: secondStep.identifier,
            password: secondStep.password,
            audience,
          });
          if (isSecondStep(result))
            setSecondStep({
              ...secondStep,
              phoneHint: result.phoneHint,
              resendAt: resendAtAfter(result.resendAfterSeconds),
              rememberDeviceDays: result.rememberDeviceDays,
            });
          else signedIn(result);
        }}
      />
    );

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await login.mutateAsync({ ...values, audience });
      if (isSecondStep(result)) {
        // AUTH-13 / AUTH-03: a code went by SMS; the session comes with the second step.
        setSecondStep({
          ...values,
          phoneHint: result.phoneHint,
          resendAt: resendAtAfter(result.resendAfterSeconds),
          rememberDeviceDays: result.rememberDeviceDays,
        });
        return;
      }
      signedIn(result);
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
          {portal?.signInHint ?? "Use your phone number or username."}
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
        label={portal ? "Phone number or e-mail" : "Phone number or username"}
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
        {portal?.forgotPassword ?? "Forgot your password? Ask the owner or a manager to reset it."}
      </p>
    </form>
  );
}

/** Seconds left until a moment, ticking each second. */
function useSecondsUntil(at: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return Math.max(0, Math.ceil((at - now) / 1000));
}

/**
 * AUTH-13 / AUTH-03: the 6-digit code sent by SMS, with a new code after a wait. Staff may tick
 * "Remember this device" when the owner allows it (the days are above 0).
 */
function CodeStep({
  step,
  audience,
  onSignedIn,
  onBack,
  onResend,
}: {
  step: { identifier: string; phoneHint: string; resendAt: number; rememberDeviceDays: number };
  audience: "staff" | PortalAudience;
  onSignedIn: (me: LoginResultDto) => void;
  onBack: () => void;
  onResend: () => Promise<void>;
}) {
  const verify = useLoginVerify();
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [remember, setRemember] = useState(false);
  const canRemember = audience === "staff" && step.rememberDeviceDays > 0;
  const wait = useSecondsUntil(step.resendAt);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!/^\d{6}$/.test(code)) return setProblem("Enter the 6-digit code");
        setProblem(null);
        verify.mutate(
          {
            identifier: step.identifier,
            code,
            audience,
            ...(canRemember ? { rememberDevice: remember } : {}),
          },
          {
            onSuccess: onSignedIn,
            onError: (error) => {
              setCode("");
              setProblem(
                error instanceof ApiError && error.status === 401
                  ? "That code is wrong or has expired. Check the SMS, or send a new code."
                  : error instanceof ApiError
                    ? error.message
                    : "Could not check the code. Try again.",
              );
            },
          },
        );
      }}
    >
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <ShieldCheck aria-hidden className="size-5 text-primary" />
          Enter the code
        </h1>
        <p className="text-sm text-muted-foreground">
          We sent a 6-digit code by SMS to {step.phoneHint}.
        </p>
      </div>
      <FormError message={problem} />
      <Field id="code" label="Code from the SMS">
        <Input
          id="code"
          value={code}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          className="text-center font-mono text-lg tracking-[0.5em]"
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
        />
      </Field>
      {canRemember ? (
        <div className="flex items-start gap-3">
          <Checkbox
            id="remember-device"
            checked={remember}
            onCheckedChange={(value) => setRemember(value === true)}
            aria-describedby="remember-device-hint"
          />
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="remember-device">Remember this device</Label>
            <p id="remember-device-hint" className="text-xs text-muted-foreground">
              Skip the code here for {step.rememberDeviceDays}{" "}
              {step.rememberDeviceDays === 1 ? "day" : "days"}. Only on a device you alone use.
            </p>
          </div>
        </div>
      ) : null}
      <Button type="submit" size="lg" disabled={verify.isPending} aria-busy={verify.isPending}>
        <LogIn aria-hidden />
        {verify.isPending ? "Checking…" : "Sign in"}
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft aria-hidden />
          Use another account
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={wait > 0 || resending}
          aria-busy={resending}
          onClick={() => {
            setResending(true);
            setProblem(null);
            onResend()
              .catch((error: unknown) =>
                setProblem(
                  error instanceof ApiError ? error.message : "Could not send a new code.",
                ),
              )
              .finally(() => setResending(false));
          }}
        >
          <MessageSquareText aria-hidden />
          {wait > 0 ? `New code in ${wait}s` : "Send a new code"}
        </Button>
      </div>
    </form>
  );
}
