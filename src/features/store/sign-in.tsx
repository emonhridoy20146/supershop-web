"use client";

import {
  formatBdPhone,
  otpRequestBodySchema,
  otpVerifyBodySchema,
  type MeDto,
  type OtpRequestResultDto,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, LogIn, MessageSquareText } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query";
import { safeNextPath } from "@/lib/safe-redirect";

/** Where a customer goes after signing in when no page asked for it. */
export const CUSTOMER_HOME = "/my-account";

/** "Send a new code in 0:42", or null once a new code may be asked for. */
export function resendText(secondsLeft: number): string | null {
  if (secondsLeft <= 0) return null;
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");
  return `Send a new code in ${minutes}:${seconds}`;
}

/** What the customer reads when asking for or using a code fails. */
export function codeErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    // The API says which limit stopped it: this number, today's cap, or this network.
    if (error.status === 429)
      return error.message || "Too many codes were asked. Wait a few minutes and try again.";
    if (error.status === 0) return "No connection. Check your internet and try again.";
    return error.message;
  }
  return "Something went wrong. Try again.";
}

/** The first problem of a phone number for the code, or null. */
export function phoneProblem(phone: string): string | null {
  const result = otpRequestBodySchema.safeParse({ phone });
  return result.success ? null : (result.error.issues[0]?.message ?? "Enter your mobile number");
}

/** The first problem of a typed code, or null. */
export function codeProblem(code: string): string | null {
  return /^\d{6}$/.test(code.trim()) ? null : "Enter the 6-digit code from the SMS";
}

/** Seconds left before a new code may be asked for, counting down once started. */
function useCountdown(): readonly [number, (seconds: number) => void] {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);
  return [left, setLeft] as const;
}

/** How the sign-in reads where it is used: the shop, or the business portal (B2B-03). */
export interface SignInWording {
  /** Where to go after signing in when no page asked for it. */
  readonly home: string;
  readonly title: string;
  readonly intro: string;
  /** New customers may give their name; business buyers are already known by the shop. */
  readonly askName: boolean;
}

const SHOP_WORDING: SignInWording = {
  home: CUSTOMER_HOME,
  title: "Sign in to shop",
  intro: "We send a code by SMS to your mobile. New here? The same code opens your account.",
  askName: true,
};

/** AUTH-04: a customer signs in (or signs up) with a code sent by SMS to their mobile. */
export function CustomerSignIn({ wording = SHOP_WORDING }: { wording?: SignInWording }) {
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"), wording.home);
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const [secondsLeft, startCountdown] = useCountdown();

  const request = useMutation({
    mutationFn: (to: string) =>
      api.post<OtpRequestResultDto>("/auth/otp/request", { phone: to }, { branchId: null }),
    onSuccess: (result, to) => {
      setSentTo(to);
      setCode("");
      setTried(false);
      startCountdown(result.resendAfterSeconds);
    },
  });
  const verify = useMutation({
    mutationFn: () => {
      const body = otpVerifyBodySchema.parse({
        phone: sentTo,
        code: code.trim(),
        client: "web",
        ...(name.trim() ? { name: name.trim() } : {}),
      });
      return api.post<MeDto>("/auth/otp/verify", body, { branchId: null });
    },
    onSuccess: (me) => {
      // Drop what an earlier visitor's session cached, but keep the "me" query: the header
      // watches it and shows the customer straight away.
      queryClient.removeQueries({
        predicate: (query) => JSON.stringify(query.queryKey) !== JSON.stringify(queryKeys.me),
      });
      queryClient.setQueryData(queryKeys.me, me);
      // A full load: the router may still hold the sign-in redirect it got for this page as a
      // guest, and the session changes what every page shows.
      window.location.replace(next);
    },
  });

  if (sentTo === null) {
    const problem = phoneProblem(phone);
    return (
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          // The schema gives the number as 01XXXXXXXXX, however it was typed.
          if (!problem) request.mutate(otpRequestBodySchema.parse({ phone }).phone);
        }}
      >
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">{wording.title}</h1>
          <p className="text-sm text-muted-foreground">{wording.intro}</p>
        </div>
        <FormError message={request.error ? codeErrorText(request.error) : null} />
        <Field
          id="customer-phone"
          label="Mobile number"
          hint="For example 01712-345678"
          error={tried && problem ? problem : undefined}
        >
          <Input
            {...describedBy("customer-phone", tried && problem ? problem : undefined)}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            autoFocus
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <Button type="submit" size="lg" disabled={request.isPending} aria-busy={request.isPending}>
          <MessageSquareText aria-hidden />
          {request.isPending ? "Sending the code…" : "Send me a code"}
        </Button>
      </form>
    );
  }

  const problem = codeProblem(code);
  const wait = resendText(secondsLeft);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!problem) verify.mutate();
      }}
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Enter the code</h1>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          We sent a 6-digit code to {formatBdPhone(sentTo)}. It works for 5 minutes.
        </p>
      </div>
      <FormError message={verify.error ? codeErrorText(verify.error) : null} />
      <Field id="customer-code" label="Code" error={tried && problem ? problem : undefined}>
        <Input
          {...describedBy("customer-code", tried && problem ? problem : undefined)}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          autoFocus
          className="font-mono text-lg tracking-[0.4em]"
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
        />
      </Field>
      {wording.askName ? (
        <Field
          id="customer-name"
          label="Your name (optional)"
          hint="Only used if this is your first time; you can change it later."
        >
          <Input
            {...describedBy("customer-name")}
            autoComplete="name"
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      ) : null}
      <Button type="submit" size="lg" disabled={verify.isPending} aria-busy={verify.isPending}>
        <LogIn aria-hidden />
        {verify.isPending ? "Signing in…" : "Sign in"}
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setSentTo(null);
            setTried(false);
            verify.reset();
          }}
        >
          <ArrowLeft aria-hidden />
          Change number
        </Button>
        {wait ? (
          <span className="text-muted-foreground">{wait}</span>
        ) : (
          <Button
            type="button"
            variant="link"
            size="sm"
            disabled={request.isPending}
            onClick={() => request.mutate(sentTo)}
          >
            Send a new code
          </Button>
        )}
      </div>
    </form>
  );
}
