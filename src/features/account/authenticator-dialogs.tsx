"use client";

import type { RecoveryCodesDto } from "@supershop/shared";
import { KeyRound, ShieldOff } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AuthenticatorSetup, RecoveryCodes } from "@/features/auth/authenticator-setup";
import { PasswordInput } from "@/features/auth/password-input";
import { useDisableTotp, useRegenerateRecoveryCodes } from "@/features/auth/second-factor-api";
import { cleanCode, codeProblem } from "@/features/auth/second-step-model";
import { ApiError } from "@/lib/api";

/*
 * OPS-10 (D-231): the forms behind the authenticator card's dialogs, loaded when one opens (the
 * setup carries the QR encoder).
 */

export type AuthenticatorDialog = "setup" | "codes" | "disable";

const CODE_LENGTH = 6;
function failureText(error: unknown): string {
  return error instanceof ApiError ? error.message : "That did not work. Try again.";
}

function AppCodeField({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <Field id="app-code" label="Code from the authenticator app">
      <Input
        id="app-code"
        value={value}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={CODE_LENGTH}
        className="text-center font-mono text-lg tracking-[0.5em]"
        onChange={(event) => onChange(cleanCode("totp", event.target.value))}
      />
    </Field>
  );
}

/** New recovery codes: a current app code first, then the new set shown once. */
function NewCodesForm({ account, onDone }: { account: string; onDone: () => void }) {
  const regenerate = useRegenerateRecoveryCodes();
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [codes, setCodes] = useState<RecoveryCodesDto | null>(null);
  if (codes) {
    return <RecoveryCodes codes={codes.codes} account={account} doneLabel="Done" onDone={onDone} />;
  }
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const invalid = codeProblem("totp", code);
        if (invalid) return setProblem(invalid);
        setProblem(null);
        regenerate.mutate(code, {
          onSuccess: setCodes,
          onError: (error) => {
            setCode("");
            setProblem(failureText(error));
          },
        });
      }}
    >
      <FormError message={problem} />
      <AppCodeField value={code} onChange={setCode} />
      <Button type="submit" disabled={regenerate.isPending} aria-busy={regenerate.isPending}>
        <KeyRound aria-hidden />
        {regenerate.isPending ? "Making codes…" : "Make new codes"}
      </Button>
    </form>
  );
}

/** Switching the app off: the password and a current code. */
function DisableForm({ onDone }: { onDone: () => void }) {
  const disable = useDisableTotp();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (password.length === 0) return setProblem("Enter your password");
        const invalid = codeProblem("totp", code);
        if (invalid) return setProblem(invalid);
        setProblem(null);
        disable.mutate(
          { password, code },
          {
            onSuccess: () => {
              toast.success("Authenticator app turned off");
              onDone();
            },
            onError: (error) => {
              setCode("");
              setProblem(failureText(error));
            },
          },
        );
      }}
    >
      <FormError message={problem} />
      <Field id="disable-password" label="Your password">
        <PasswordInput
          id="disable-password"
          value={password}
          autoComplete="current-password"
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      <AppCodeField value={code} onChange={setCode} />
      <Button
        type="submit"
        variant="destructive"
        disabled={disable.isPending}
        aria-busy={disable.isPending}
      >
        <ShieldOff aria-hidden />
        {disable.isPending ? "Turning off…" : "Turn off the authenticator"}
      </Button>
    </form>
  );
}

/** The form of the dialog that is open. */
export function AuthenticatorDialogForm({
  dialog,
  account,
  onDone,
}: {
  dialog: AuthenticatorDialog;
  account: string;
  onDone: () => void;
}) {
  if (dialog === "codes") return <NewCodesForm account={account} onDone={onDone} />;
  if (dialog === "disable") return <DisableForm onDone={onDone} />;
  return (
    <AuthenticatorSetup
      account={account}
      doneLabel="Done"
      onDone={() => {
        toast.success("Authenticator app turned on");
        onDone();
      }}
    />
  );
}
