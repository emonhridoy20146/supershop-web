"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  loginBodySchema,
  type LoginResultDto,
  type SecondStepMethod,
  type SecondStepRequiredDto,
} from "@supershop/shared";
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
import { cn } from "@/lib/cn";
import { safeNextPath } from "@/lib/safe-redirect";
import { isSecondStep, useLogin, useLoginVerify } from "./login-api";
import { useLoginSmsCode } from "./second-factor-api";
import { afterSignIn } from "./after-sign-in";
import { PasswordInput } from "./password-input";
import { PORTALS, type PortalAudience } from "./portals";
import { cleanCode, codeProblem, METHOD_TEXT, methodHint, otherMethods } from "./second-step-model";

const CODE_LENGTH = 6;
/** A recovery code as typed: `K7QPM-2XWRD`. */
const RECOVERY_INPUT_MAX = 11;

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
interface SecondStep {
  readonly identifier: string;
  readonly password: string;
  readonly phoneHint: string | null;
  readonly resendAt: number;
  readonly rememberDeviceDays: number;
  /** OPS-10: the ways offered, the expected one first (SMS only without an authenticator). */
  readonly methods: readonly SecondStepMethod[];
  readonly challenge: string | null;
}

function stepOf(
  values: { identifier: string; password: string },
  result: SecondStepRequiredDto,
  methods: readonly SecondStepMethod[] = result.methods,
): SecondStep {
  return {
    ...values,
    phoneHint: result.phoneHint,
    resendAt: resendAtAfter(result.resendAfterSeconds),
    rememberDeviceDays: result.rememberDeviceDays,
    methods,
    challenge: result.challenge,
  };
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
  const smsCode = useLoginSmsCode();
  const [secondStep, setSecondStep] = useState<SecondStep | null>(null);
  const [formError, setFormError] = useState<{ message: string; requestId: string | null } | null>(
    null,
  );
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { identifier: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const signedIn = (me: LoginResultDto) => router.replace(afterSignIn(me, next, portal));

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
          // OPS-10: an authenticator sign-in asks for the SMS against its challenge; otherwise
          // the password step runs again and sends a new code.
          if (secondStep.challenge) {
            const result = await smsCode.mutateAsync({
              identifier: secondStep.identifier,
              challenge: secondStep.challenge,
            });
            setSecondStep(stepOf(secondStep, result, secondStep.methods));
            return;
          }
          const result = await login.mutateAsync({
            identifier: secondStep.identifier,
            password: secondStep.password,
            audience,
          });
          if (isSecondStep(result)) setSecondStep(stepOf(secondStep, result));
          else signedIn(result);
        }}
      />
    );

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await login.mutateAsync({ ...values, audience });
      if (isSecondStep(result)) {
        // AUTH-13 / AUTH-03: a code went by SMS; OPS-10: or the authenticator app is asked for.
        // The session comes with the second step.
        setSecondStep(stepOf(values, result));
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
 * AUTH-13 / AUTH-03: the 6-digit code sent by SMS, with a new code after a wait. OPS-10: the
 * authenticator app's code or a recovery code, with the SMS as a fallback when allowed. Staff may
 * tick "Remember this device" when the owner allows it (the days are above 0).
 */
function CodeStep({
  step,
  audience,
  onSignedIn,
  onBack,
  onResend,
}: {
  step: SecondStep;
  audience: "staff" | PortalAudience;
  onSignedIn: (me: LoginResultDto) => void;
  onBack: () => void;
  onResend: () => Promise<void>;
}) {
  const verify = useLoginVerify();
  const [method, setMethod] = useState<SecondStepMethod>(step.methods[0] ?? "sms");
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [remember, setRemember] = useState(false);
  const canRemember = audience === "staff" && step.rememberDeviceDays > 0;
  const wait = useSecondsUntil(step.resendAt);
  const text = METHOD_TEXT[method];
  // An SMS goes only once asked for in an authenticator sign-in.
  const smsSent = step.phoneHint !== null;

  const resend = () => {
    setResending(true);
    setProblem(null);
    onResend()
      .catch((error: unknown) =>
        setProblem(error instanceof ApiError ? error.message : "Could not send a code."),
      )
      .finally(() => setResending(false));
  };

  const switchTo = (other: SecondStepMethod) => {
    setMethod(other);
    setCode("");
    setProblem(null);
    if (other === "sms" && !smsSent) resend();
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const invalid = codeProblem(method, code);
        if (invalid) return setProblem(invalid);
        setProblem(null);
        verify.mutate(
          {
            identifier: step.identifier,
            code,
            audience,
            ...(canRemember ? { rememberDevice: remember } : {}),
            ...(step.challenge ? { method, challenge: step.challenge } : {}),
          },
          {
            onSuccess: onSignedIn,
            onError: (error) => {
              setCode("");
              setProblem(wrongCodeText(error, text.wrong));
            },
          },
        );
      }}
    >
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <ShieldCheck aria-hidden className="size-5 text-primary" />
          {text.title}
        </h1>
        <p className="text-sm text-muted-foreground">{methodHint(method, step.phoneHint)}</p>
      </div>
      <FormError message={problem} />
      <Field id="code" label={text.label}>
        <Input
          id="code"
          value={code}
          inputMode={method === "recovery_code" ? "text" : "numeric"}
          autoComplete="one-time-code"
          autoCapitalize={method === "recovery_code" ? "characters" : "none"}
          spellCheck={false}
          maxLength={method === "recovery_code" ? RECOVERY_INPUT_MAX : CODE_LENGTH}
          autoFocus
          className={cn(
            "text-center font-mono text-lg",
            method === "recovery_code" ? "tracking-widest" : "tracking-[0.5em]",
          )}
          onChange={(event) => setCode(cleanCode(method, event.target.value))}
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
      {otherMethods(step.methods, method).length > 0 ? (
        <ul className="flex flex-col gap-1" aria-label="Other ways to sign in">
          {otherMethods(step.methods, method).map((other) => (
            <li key={other}>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto min-h-11 px-0 sm:min-h-0"
                disabled={other === "sms" && resending}
                onClick={() => switchTo(other)}
              >
                {METHOD_TEXT[other].switchTo}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft aria-hidden />
          Use another account
        </Button>
        {method === "sms" && smsSent ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={wait > 0 || resending}
            aria-busy={resending}
            onClick={resend}
          >
            <MessageSquareText aria-hidden />
            {wait > 0 ? `New code in ${wait}s` : "Send a new code"}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** The message for a refused code: the wrong-code text for a 401, else the server's words. */
function wrongCodeText(error: unknown, wrong: string): string {
  if (!(error instanceof ApiError)) return "Could not check the code. Try again.";
  return error.status === 401 ? wrong : error.message;
}
