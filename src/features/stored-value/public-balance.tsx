"use client";

import { GIFT_CARD_STATUS_LABELS, paisa, type GiftCardBalanceDto } from "@supershop/shared";
import { useMutation } from "@tanstack/react-query";
import { CreditCard } from "lucide-react";
import { useState } from "react";
import { describedBy, Field } from "@/components/form/field";
import { Money } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PublicShell } from "@/features/marketing/public-pages";
import { errorMessage } from "@/features/settings/common";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { readCardNumber } from "./model";
import { CardStatus } from "./shared-ui";

const NOT_FOUND = 404;

function balanceNote(result: GiftCardBalanceDto): string {
  if (result.status !== "active")
    return `${GIFT_CARD_STATUS_LABELS[result.status]}: it cannot pay a bill. Ask at the counter.`;
  return result.expiresOn ? `Use it by ${formatDate(result.expiresOn)}.` : "It does not expire.";
}

/**
 * MKT-05, public: a card holder checks the balance by typing the card's number. Rate-limited by
 * the API; only the masked number, status, balance and expiry are shown.
 */
export function PublicGiftCardBalance() {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const check = useMutation({
    mutationFn: (code: string) =>
      api.post<GiftCardBalanceDto>("/public/gift-cards/balance", { code }, { branchId: null }),
    onError: (failure) =>
      setProblem(
        failure instanceof ApiError && failure.status === NOT_FOUND
          ? "No card has this number. Check the digits on the card."
          : errorMessage(failure),
      ),
  });
  const result = check.data;
  return (
    <PublicShell>
      <div className="flex items-center gap-3">
        <CreditCard className="size-6 text-primary" aria-hidden />
        <h1 className="text-xl font-semibold">Gift card balance</h1>
      </div>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const read = readCardNumber(text);
          if ("problem" in read) {
            setProblem(read.problem);
            return;
          }
          setProblem(null);
          check.mutate(read.code);
        }}
      >
        <Field
          id="balance-code"
          label="Card number"
          hint="The 16 digits on the card or in the message you received."
          error={problem ?? undefined}
        >
          <Input
            {...describedBy("balance-code", problem ?? undefined)}
            value={text}
            inputMode="numeric"
            autoComplete="off"
            maxLength={24}
            className="font-mono"
            onChange={(event) => {
              setText(event.target.value);
              setProblem(null);
              check.reset();
            }}
          />
        </Field>
        <Button type="submit" disabled={check.isPending}>
          Check balance
        </Button>
      </form>
      {result ? (
        <section
          aria-labelledby="balance-result"
          aria-live="polite"
          className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="balance-result" className="font-mono text-sm">
              {result.maskedCode}
            </h2>
            <CardStatus status={result.status} />
          </div>
          <p className="text-3xl font-semibold">
            <Money value={paisa(result.balancePaisa)} />
          </p>
          <p className="text-sm text-muted-foreground">{balanceNote(result)}</p>
        </section>
      ) : null}
    </PublicShell>
  );
}
