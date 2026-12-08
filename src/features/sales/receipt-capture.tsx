"use client";

import {
  E_RECEIPT_CHANNEL_LABELS,
  E_RECEIPT_CHANNELS,
  normalizeBdPhone,
  type EReceiptChannel,
  type PublicReceiptCaptureDto,
} from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, QrCode } from "lucide-react";
import { useState } from "react";
import { Field, FormError } from "@/components/form/field";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PublicShell } from "@/features/marketing/public-pages";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { api, ApiError } from "@/lib/api";
import { captureProblem } from "./receipt-capture-model";

/** POS-33 (D-195): the page the customer display's QR opens, for the e-receipt. */

const NOT_FOUND = 404;
/** How many attempts a failed load gets before the error shows (a 404 gets none). */
const LOAD_RETRIES = 2;

function notFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === NOT_FOUND;
}

function capturePath(token: string): string {
  return `/public/receipt-captures/${encodeURIComponent(token)}`;
}

function Done() {
  return (
    <EmptyState
      icon={CheckCircle2}
      as="h1"
      title="Thank you"
      description="Your receipt is on its way. You can close this page."
    />
  );
}

function CaptureForm({ token, capture }: { token: string; capture: PublicReceiptCaptureDto }) {
  const [channel, setChannel] = useState<EReceiptChannel>("whatsapp");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const submit = useMutation({
    mutationFn: () =>
      api.post<PublicReceiptCaptureDto>(
        capturePath(token),
        channel === "email"
          ? { channel, email: email.trim() }
          : { channel, phone: normalizeBdPhone(phone.trim()) ?? phone.trim() },
        { branchId: null },
      ),
  });
  if (submit.isSuccess) return <Done />;
  const server = fieldErrorsOf(submit.error);
  const usesEmail = channel === "email";
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const found = captureProblem({ channel, phone, email });
        setProblem(found);
        if (!found) submit.mutate();
      }}
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Get your receipt on your phone</h1>
        <p className="text-sm text-muted-foreground">
          {capture.shopName}, {capture.branchName}. We send the link to your receipt once; your
          number or e-mail is used for nothing else.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <span id="capture-channel" className="text-sm font-medium">
          Send it by
        </span>
        <div role="group" aria-labelledby="capture-channel" className="grid grid-cols-3 gap-2">
          {E_RECEIPT_CHANNELS.map((name) => (
            <Button
              key={name}
              type="button"
              variant={channel === name ? "default" : "outline"}
              aria-pressed={channel === name}
              onClick={() => {
                setChannel(name);
                setProblem(null);
              }}
            >
              {E_RECEIPT_CHANNEL_LABELS[name]}
            </Button>
          ))}
        </div>
      </div>
      {usesEmail ? (
        <Field id="capture-email" label="E-mail" required error={problem ?? server.email}>
          <Input
            id="capture-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="name@mail.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setProblem(null);
            }}
          />
        </Field>
      ) : (
        <Field id="capture-phone" label="Mobile number" required error={problem ?? server.phone}>
          <Input
            id="capture-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="01712-345678"
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value);
              setProblem(null);
            }}
          />
        </Field>
      )}
      <FormError
        message={
          submit.isError && !server.email && !server.phone ? errorMessage(submit.error) : null
        }
      />
      <Button type="submit" disabled={submit.isPending} aria-busy={submit.isPending}>
        {submit.isPending ? "Sending…" : "Send my receipt"}
      </Button>
    </form>
  );
}

export function ReceiptCapturePage({ token }: { token: string }) {
  const request = useQuery({
    queryKey: ["public-receipt-capture", token],
    queryFn: () => api.get<PublicReceiptCaptureDto>(capturePath(token), { branchId: null }),
    retry: (count, error) => !notFound(error) && count < LOAD_RETRIES,
  });
  let body;
  if (request.isPending) body = <PageSkeleton rows={3} />;
  else if (request.isError)
    body = notFound(request.error) ? (
      <EmptyState
        icon={QrCode}
        as="h1"
        title="This code does not open"
        description="Scan the QR on the screen at the counter again, or ask the cashier for a printed receipt."
      />
    ) : (
      <ErrorState error={request.error} onRetry={() => void request.refetch()} />
    );
  else if (request.data.status === "open")
    body = <CaptureForm token={token} capture={request.data} />;
  else if (request.data.status === "expired")
    body = (
      <EmptyState
        icon={Clock}
        as="h1"
        title="This code has expired"
        description="Ask the cashier to show a new QR on the screen."
      />
    );
  else body = <Done />;
  return <PublicShell>{body}</PublicShell>;
}
