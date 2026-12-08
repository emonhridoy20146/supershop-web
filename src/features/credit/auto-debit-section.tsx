"use client";

import { uuidv7, type CreditRepaymentPageDto, type OwnCreditMandateDto } from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Repeat } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { MoneyInput } from "@/components/money-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { SelectControl } from "@/features/settings/form-controls";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import {
  chargeText,
  CREDIT_MANDATE_STATUS_LABELS,
  emptyMandate,
  isLive,
  MANDATE_DAYS,
  MANDATE_STATUS_TONES,
  mandateBody,
  mandateProblems,
  mandateSummary,
  ordinal,
  type MandateForm,
} from "./auto-debit-model";

const NO_BRANCH = { branchId: null } as const;
const MAX_REASON = 300;

/**
 * CRD-20 (D-202): bKash auto-debit in the pay panel — the agreement as it stands, a way to stop
 * it, or the form to set one up (confirmed at bKash, which sends the customer to
 * /repay/auto-debit).
 */
export function AutoDebitSection({
  page,
  endpoint,
  queryKey,
}: {
  page: CreditRepaymentPageDto;
  /** `…/auto-debit`; cancelling posts to `…/auto-debit/:id/cancel`. */
  endpoint: string;
  queryKey: readonly unknown[];
}) {
  const { offered, mandate } = page.autoDebit;
  if (!offered && !isLive(mandate)) return null;
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <h3 className="flex items-center gap-2 font-medium">
        <Repeat className="size-4" aria-hidden />
        bKash auto-debit
      </h3>
      {mandate && isLive(mandate) ? (
        <Agreement mandate={mandate} endpoint={endpoint} queryKey={queryKey} />
      ) : (
        <>
          {mandate?.status === "failed" ? (
            <p className="text-sm text-destructive-strong">
              The last set-up did not finish: {mandate.failureReason ?? "bKash did not confirm it"}.
            </p>
          ) : null}
          <SetUpForm page={page} endpoint={endpoint} />
        </>
      )}
    </div>
  );
}

function Agreement({
  mandate,
  endpoint,
  queryKey,
}: {
  mandate: OwnCreditMandateDto;
  endpoint: string;
  queryKey: readonly unknown[];
}) {
  const [stopping, setStopping] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={MANDATE_STATUS_TONES[mandate.status]}>
          {CREDIT_MANDATE_STATUS_LABELS[mandate.status]}
        </Badge>
        <span className="text-sm">{mandateSummary(mandate)}</span>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">bKash account</dt>
          <dd className="font-mono">{mandate.payer ?? "—"}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">Last charge</dt>
          <dd>{chargeText(mandate.lastCharge)}</dd>
        </div>
        {mandate.activatedAt ? (
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">On since</dt>
            <dd>{formatDate(mandate.activatedAt)}</dd>
          </div>
        ) : null}
      </dl>
      <div className="flex flex-wrap gap-2">
        {mandate.status === "pending" && mandate.redirectUrl ? (
          <Button asChild>
            <a href={mandate.redirectUrl}>Confirm at bKash</a>
          </Button>
        ) : null}
        <Button variant="outline" onClick={() => setStopping(true)}>
          Stop auto-debit
        </Button>
      </div>
      {stopping ? (
        <StopDialog
          mandate={mandate}
          endpoint={endpoint}
          queryKey={queryKey}
          onClose={() => setStopping(false)}
        />
      ) : null}
    </>
  );
}

function StopDialog({
  mandate,
  endpoint,
  queryKey,
  onClose,
}: {
  mandate: OwnCreditMandateDto;
  endpoint: string;
  queryKey: readonly unknown[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const stop = useMutation({
    mutationFn: () =>
      api.post<OwnCreditMandateDto>(
        `${endpoint}/${mandate.id}/cancel`,
        { reason: reason.trim() || null },
        NO_BRANCH,
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      toast.success("Auto-debit is off. Nothing more will be taken.");
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            stop.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>Stop auto-debit?</DialogTitle>
            <DialogDescription>
              The agreement is cancelled at bKash too. Pay your dues another way from then on.
            </DialogDescription>
          </DialogHeader>
          <Field id="mandate-stop-reason" label="Why (optional)">
            <Textarea
              id="mandate-stop-reason"
              rows={2}
              maxLength={MAX_REASON}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <FormError message={stop.isError ? errorMessage(stop.error) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Keep it
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={stop.isPending}
              aria-busy={stop.isPending}
            >
              Stop auto-debit
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SetUpForm({ page, endpoint }: { page: CreditRepaymentPageDto; endpoint: string }) {
  const [form, setForm] = useState<MandateForm>(() => emptyMandate(page.balancePaisa));
  const [problems, setProblems] = useState<ReturnType<typeof mandateProblems>>({});
  const [id, setId] = useState(uuidv7);
  const setUp = useMutation({
    mutationFn: () => api.post<OwnCreditMandateDto>(endpoint, mandateBody(form, id), NO_BRANCH),
    onSuccess: (mandate) => {
      setId(uuidv7());
      // bKash takes the PIN and OTP on its own page and sends the customer to /repay/auto-debit.
      if (mandate.redirectUrl) window.location.assign(mandate.redirectUrl);
    },
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const found = mandateProblems(form);
        setProblems(found);
        if (Object.keys(found).length === 0) setUp.mutate();
      }}
    >
      <p className="text-sm text-muted-foreground">
        Each month, on the day you choose, what has fallen due is taken from your bKash account,
        never more than the most you set. You can stop it at any time.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id="mandate-cap"
          label="Most one charge may take"
          required
          error={problems.maxPerChargePaisa}
        >
          <MoneyInput
            value={form.maxPerChargePaisa}
            onChange={(value) => setForm((current) => ({ ...current, maxPerChargePaisa: value }))}
            {...describedBy("mandate-cap", problems.maxPerChargePaisa)}
          />
        </Field>
        <Field id="mandate-day" label="Day of the month" required error={problems.dayOfMonth}>
          <SelectControl
            id="mandate-day"
            value={String(form.dayOfMonth)}
            placeholder="Choose a day"
            invalid={problems.dayOfMonth !== undefined}
            onChange={(value) => setForm((current) => ({ ...current, dayOfMonth: Number(value) }))}
            options={MANDATE_DAYS.map((day) => ({ value: String(day), label: ordinal(day) }))}
          />
        </Field>
      </div>
      <FormError message={setUp.isError ? errorMessage(setUp.error) : null} />
      <Button
        type="submit"
        variant="outline"
        className="sm:self-start"
        disabled={setUp.isPending}
        aria-busy={setUp.isPending}
      >
        <CalendarClock aria-hidden />
        {setUp.isPending ? "Opening bKash…" : "Set up with bKash"}
      </Button>
    </form>
  );
}
