"use client";

import { QrSvg } from "@supershop/pos-ui";
import type { RecoveryCodesDto, TotpEnrolmentDto } from "@supershop/shared";
import { Copy, Download, KeyRound, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDateTime } from "@/lib/format";
import { useConfirmTotp, useStartTotp } from "./second-factor-api";
import { PasswordInput } from "./password-input";
import { cleanCode, codeProblem, groupedSecret, recoveryCodesFile } from "./second-step-model";

const CODE_LENGTH = 6;

function failureText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Step 1: the password again, so a session left open cannot set someone's app up. */
function PasswordStep({ onStarted }: { onStarted: (enrolment: TotpEnrolmentDto) => void }) {
  const start = useStartTotp();
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (password.length === 0) return setProblem("Enter your password");
        setProblem(null);
        start.mutate(password, {
          onSuccess: onStarted,
          onError: (error) => {
            setPassword("");
            setProblem(failureText(error, "Could not start the setup. Try again."));
          },
        });
      }}
    >
      <FormError message={problem} />
      <Field id="totp-password" label="Your password">
        <PasswordInput
          id="totp-password"
          value={password}
          autoComplete="current-password"
          autoFocus
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      <Button type="submit" disabled={start.isPending} aria-busy={start.isPending}>
        <KeyRound aria-hidden />
        {start.isPending ? "Checking…" : "Continue"}
      </Button>
    </form>
  );
}

/** Step 2: the QR code (or the key typed by hand) and the app's first code. */
function ScanStep({
  enrolment,
  onConfirmed,
}: {
  enrolment: TotpEnrolmentDto;
  onConfirmed: (codes: RecoveryCodesDto) => void;
}) {
  const confirm = useConfirmTotp();
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const invalid = codeProblem("totp", code);
        if (invalid) return setProblem(invalid);
        setProblem(null);
        confirm.mutate(code, {
          onSuccess: onConfirmed,
          onError: (error) => {
            setCode("");
            setProblem(failureText(error, "Could not check the code. Try again."));
          },
        });
      }}
    >
      <ol className="flex list-decimal flex-col gap-2 ps-5 text-sm">
        <li>
          Open an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or
          any other) and add an account.
        </li>
        <li>Scan this code with the app.</li>
        <li>Type the 6-digit code the app shows.</li>
      </ol>
      <div className="flex flex-col items-center gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-start">
        <QrSvg
          text={enrolment.otpauthUrl}
          label={`QR code to add ${enrolment.account} to an authenticator app`}
          className="size-44 shrink-0 rounded-md bg-paper p-2"
        />
        <div className="flex min-w-0 flex-col gap-1 text-sm">
          <p className="font-medium">Cannot scan it?</p>
          <p className="text-muted-foreground">
            Choose to enter a setup key, with the account {enrolment.account} and this key
            (time-based):
          </p>
          <p className="break-all font-mono text-base" data-testid="totp-secret">
            {groupedSecret(enrolment.secret)}
          </p>
        </div>
      </div>
      <FormError message={problem} />
      <Field id="totp-code" label="Code from the app">
        <Input
          id="totp-code"
          value={code}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH}
          className="text-center font-mono text-lg tracking-[0.5em]"
          onChange={(event) => setCode(cleanCode("totp", event.target.value))}
        />
      </Field>
      <Button type="submit" disabled={confirm.isPending} aria-busy={confirm.isPending}>
        <ShieldCheck aria-hidden />
        {confirm.isPending ? "Checking…" : "Turn on the authenticator"}
      </Button>
    </form>
  );
}

async function copyCodes(codes: readonly string[]): Promise<void> {
  try {
    await navigator.clipboard.writeText(codes.join("\n"));
    toast.success("Recovery codes copied");
  } catch {
    toast.error("Could not copy. Download the codes instead.");
  }
}

/** The ten recovery codes, shown once, with copy and download; continuing needs a tick. */
export function RecoveryCodes({
  codes,
  account,
  doneLabel,
  onDone,
}: {
  codes: readonly string[];
  account: string;
  doneLabel: string;
  onDone: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const file = () => recoveryCodesFile(codes, account, formatDateTime(new Date()));
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Keep these codes somewhere safe, away from your phone. Each one signs you in once if the
        phone is lost. They are shown only now.
      </p>
      <ul
        aria-label="Recovery codes"
        className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-3 font-mono text-sm"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void copyCodes(codes)}>
          <Copy aria-hidden />
          Copy
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            saveBlob(
              "supershop-recovery-codes.txt",
              new Blob([file()], { type: "text/plain;charset=utf-8" }),
            )
          }
        >
          <Download aria-hidden />
          Download
        </Button>
      </div>
      <div className="flex items-start gap-3">
        <Checkbox
          id="codes-saved"
          checked={saved}
          onCheckedChange={(value) => setSaved(value === true)}
        />
        <Label htmlFor="codes-saved">I have saved these recovery codes</Label>
      </div>
      <Button type="button" disabled={!saved} onClick={onDone}>
        {doneLabel}
      </Button>
    </div>
  );
}

/**
 * OPS-10 (D-231): setting the authenticator app up — the password, the QR code and the first
 * code, then the recovery codes.
 */
export function AuthenticatorSetup({
  account,
  doneLabel,
  onDone,
}: {
  account: string;
  doneLabel: string;
  onDone: () => void;
}) {
  const [enrolment, setEnrolment] = useState<TotpEnrolmentDto | null>(null);
  const [codes, setCodes] = useState<RecoveryCodesDto | null>(null);
  if (codes) {
    return (
      <RecoveryCodes
        codes={codes.codes}
        account={enrolment?.account ?? account}
        doneLabel={doneLabel}
        onDone={onDone}
      />
    );
  }
  if (enrolment) return <ScanStep enrolment={enrolment} onConfirmed={setCodes} />;
  return <PasswordStep onStarted={setEnrolment} />;
}
