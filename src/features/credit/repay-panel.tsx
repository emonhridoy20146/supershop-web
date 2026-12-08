"use client";

import {
  businessDateOf,
  CREDIT_TRANSFER_CLAIM_STATUS_LABELS,
  paisa,
  uuidv7,
  type CreditRepaymentAttemptDto,
  type CreditRepaymentPageDto,
  type Paisa,
  type PaymentIntentProvider,
} from "@supershop/shared";
import { QrSvg } from "@supershop/pos-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CreditCard, Landmark, Paperclip, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Choices } from "@/components/form/choices";
import { describedBy, Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { AutoDebitSection } from "./auto-debit-section";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  amountProblem,
  attemptStage,
  attemptText,
  bankAccountRows,
  claimBody,
  claimProblems,
  CLAIM_STATUS_TONES,
  emptyClaim,
  openAttempt,
  POLL_MS,
  REPAY_PROVIDER_HINTS,
  REPAY_PROVIDER_LABELS,
  shouldPoll,
  startBody,
  type ClaimForm,
  type ClaimProblems,
} from "./repayment-model";

/** Where the panel reads and sends: the statement link's public paths, or the app's own. */
export interface RepayEndpoints {
  readonly page: string;
  readonly pay: string;
  readonly claim: string;
  /** CRD-20: setting up bKash auto-debit (`…/:id/cancel` stops it). */
  readonly autoDebit: string;
}

const NO_BRANCH = { branchId: null } as const;
const HISTORY_SHOWN = 5;

const ATTEMPT_TONES = { waiting: "warning", paid: "success", failed: "destructive" } as const;
const ATTEMPT_BADGES = { waiting: "Waiting", paid: "Paid", failed: "Not paid" } as const;

/**
 * CRD-19 (D-201): what the customer owes and the ways to pay it from far away. Used under the
 * statement link (PUBLIC, the token is the credential) and in the online account.
 */
export function RepayPanel({
  endpoints,
  queryKey,
  slips,
  headingLevel: Heading = "h2",
}: {
  endpoints: RepayEndpoints;
  queryKey: readonly unknown[];
  /** A receipt can be uploaded (signed-in customers only; the link cannot upload). */
  slips: boolean;
  headingLevel?: "h1" | "h2";
}) {
  const queryClient = useQueryClient();
  const request = useQuery({
    queryKey,
    queryFn: () => api.get<CreditRepaymentPageDto>(endpoints.page, NO_BRANCH),
    refetchInterval: (query) => {
      const open = query.state.data ? openAttempt(query.state.data.attempts) : null;
      return shouldPoll(open, query.state.dataUpdateCount) ? POLL_MS : false;
    },
  });
  const setPage = (page: CreditRepaymentPageDto) => queryClient.setQueryData(queryKey, page);

  if (request.isPending) return <PageSkeleton rows={3} />;
  if (request.isError)
    return <ErrorState error={request.error} onRetry={() => void request.refetch()} />;
  const page = request.data;
  const open = openAttempt(page.attempts);
  const canPay = page.balancePaisa > 0 && (page.providers.length > 0 || page.bankAccount !== null);

  return (
    <section aria-labelledby="repay-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Heading id="repay-heading" className="text-lg font-semibold">
          Pay your dues
        </Heading>
        <p className="text-sm text-muted-foreground">
          {page.shop} · {page.customer.name} ·{" "}
          <span className="font-mono">{page.customer.code}</span>
        </p>
      </div>
      <dl className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
        <div className="flex flex-col gap-0.5">
          <dt className="text-sm text-muted-foreground">You owe now</dt>
          <dd className="text-2xl font-semibold tabular-nums">
            <Money value={paisa(page.balancePaisa)} />
          </dd>
        </div>
        {page.overduePaisa > 0 ? (
          <div className="flex flex-col gap-0.5">
            <dt className="text-sm text-muted-foreground">Past its due date</dt>
            <dd className="text-lg font-medium text-warning-strong tabular-nums">
              <Money value={paisa(page.overduePaisa)} />
            </dd>
          </div>
        ) : null}
      </dl>

      {open ? <OpenAttempt attempt={open} onCheck={() => void request.refetch()} /> : null}

      {page.balancePaisa <= 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="Nothing to pay"
          description="Your credit account is clear. Thank you."
        />
      ) : null}
      {page.balancePaisa > 0 && !canPay ? (
        <Alert tone="info" title="Paying online is not available right now">
          Please pay at the shop.
        </Alert>
      ) : null}
      {page.balancePaisa > 0 && page.providers.length > 0 ? (
        <PayForm page={page} endpoint={endpoints.pay} onPage={setPage} />
      ) : null}
      <AutoDebitSection page={page} endpoint={endpoints.autoDebit} queryKey={queryKey} />
      {page.balancePaisa > 0 && page.bankAccount ? (
        <BankTransfer page={page} endpoint={endpoints.claim} slips={slips} onPage={setPage} />
      ) : null}
      <History page={page} />
    </section>
  );
}

function OpenAttempt({
  attempt,
  onCheck,
}: {
  attempt: CreditRepaymentAttemptDto;
  onCheck: () => void;
}) {
  const words = attemptText(attempt);
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4" aria-live="polite">
      <div className="flex flex-col gap-1">
        <span className="font-medium">{words.title}</span>
        <span className="text-sm text-muted-foreground">{words.text}</span>
        <span className="text-sm">
          {REPAY_PROVIDER_LABELS[attempt.provider]} · <Money value={paisa(attempt.amountPaisa)} /> ·
          pay by {formatDateTime(attempt.expiresAt)}
        </span>
      </div>
      {attempt.qrPayload ? (
        <QrSvg
          text={attempt.qrPayload}
          label={`Bangla QR code to pay ${attempt.reference}`}
          className="w-56 max-w-full self-center rounded-md bg-background p-2"
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        {attempt.redirectUrl ? (
          <Button asChild>
            <a href={attempt.redirectUrl}>Go to the payment page</a>
          </Button>
        ) : null}
        <Button variant="outline" onClick={onCheck}>
          Check again
        </Button>
      </div>
    </div>
  );
}

function PayForm({
  page,
  endpoint,
  onPage,
}: {
  page: CreditRepaymentPageDto;
  endpoint: string;
  onPage: (page: CreditRepaymentPageDto) => void;
}) {
  const [amount, setAmount] = useState<Paisa | null>(paisa(page.balancePaisa));
  const [provider, setProvider] = useState<PaymentIntentProvider>(page.providers[0] ?? "bkash");
  const [id, setId] = useState(uuidv7);
  const [problem, setProblem] = useState<string | null>(null);
  const start = useMutation({
    mutationFn: () =>
      api.post<CreditRepaymentPageDto>(endpoint, startBody(id, provider, amount, page), NO_BRANCH),
    onSuccess: (answer) => {
      setId(uuidv7());
      onPage(answer);
      const started = answer.attempts.find((attempt) => attempt.id === id);
      // A gateway takes the money on its own page and sends the customer back to /repay/result.
      if (started?.redirectUrl) window.location.assign(started.redirectUrl);
    },
  });
  const pending = start.isPending;
  return (
    <form
      noValidate
      className="flex flex-col gap-4 rounded-lg border p-4"
      aria-labelledby="repay-online"
      onSubmit={(event) => {
        event.preventDefault();
        const found = amountProblem(amount, page);
        setProblem(found);
        if (!found) start.mutate();
      }}
    >
      <h3 id="repay-online" className="flex items-center gap-2 font-medium">
        <CreditCard className="size-4" aria-hidden />
        Pay online
      </h3>
      <Field
        id="repay-amount"
        label="Amount"
        hint={
          page.minPaisa < page.balancePaisa ? (
            <>
              Between <Money value={paisa(page.minPaisa)} /> and{" "}
              <Money value={paisa(page.balancePaisa)} />
            </>
          ) : undefined
        }
        error={problem ?? undefined}
      >
        <MoneyInput
          value={amount}
          onChange={setAmount}
          onInputError={setProblem}
          {...describedBy("repay-amount", problem ?? undefined)}
          className="sm:max-w-48"
        />
      </Field>
      <Choices
        name="repay-provider"
        legend="Pay with"
        value={provider}
        columns="sm:grid-cols-2"
        options={page.providers.map((entry) => ({
          value: entry,
          label: REPAY_PROVIDER_LABELS[entry],
          note: REPAY_PROVIDER_HINTS[entry],
        }))}
        onChange={setProvider}
      />
      <FormError message={start.isError ? errorMessage(start.error) : null} />
      <Button
        type="submit"
        size="lg"
        className="sm:self-start"
        disabled={pending}
        aria-busy={pending}
      >
        <CreditCard aria-hidden />
        {pending ? "Opening…" : "Pay "}
        {pending || amount === null ? null : <Money value={amount} />}
      </Button>
    </form>
  );
}

function BankTransfer({
  page,
  endpoint,
  slips,
  onPage,
}: {
  page: CreditRepaymentPageDto;
  endpoint: string;
  slips: boolean;
  onPage: (page: CreditRepaymentPageDto) => void;
}) {
  const [open, setOpen] = useState(false);
  const account = page.bankAccount;
  if (!account) return null;
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <h3 className="flex items-center gap-2 font-medium">
        <Landmark className="size-4" aria-hidden />
        Pay by bank transfer
      </h3>
      <p className="text-sm text-muted-foreground">
        Send the money to this account, then tell us the transaction reference. The shop checks it
        against its bank statement before it comes off your dues.
      </p>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {bankAccountRows(account).map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium break-all">{value}</dd>
          </div>
        ))}
      </dl>
      <Button variant="outline" className="sm:self-start" onClick={() => setOpen(true)}>
        <Send aria-hidden />I have sent a transfer
      </Button>
      {open ? (
        <ClaimDialog
          page={page}
          endpoint={endpoint}
          slips={slips}
          onClose={() => setOpen(false)}
          onPage={onPage}
        />
      ) : null}
    </div>
  );
}

function ClaimDialog({
  page,
  endpoint,
  slips,
  onClose,
  onPage,
}: {
  page: CreditRepaymentPageDto;
  endpoint: string;
  slips: boolean;
  onClose: () => void;
  onPage: (page: CreditRepaymentPageDto) => void;
}) {
  const today = businessDateOf(new Date());
  const [form, setForm] = useState<ClaimForm>(() => emptyClaim(today, page.balancePaisa));
  const [problems, setProblems] = useState<ClaimProblems>({});
  const [id] = useState(uuidv7);
  const send = useMutation({
    mutationFn: () => api.post<CreditRepaymentPageDto>(endpoint, claimBody(form, id), NO_BRANCH),
    onSuccess: (answer) => {
      onPage(answer);
      toast.success("Sent. The shop checks it against its bank statement.");
      onClose();
    },
  });
  const set = (patch: Partial<ClaimForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = claimProblems(form, page, today);
            setProblems(found);
            if (Object.keys(found).length === 0) send.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>Tell us about your transfer</DialogTitle>
            <DialogDescription>
              Use the details on the receipt your bank gave you.
            </DialogDescription>
          </DialogHeader>
          <Field id="claim-amount" label="Amount sent" required error={problems.amountPaisa}>
            <MoneyInput
              value={form.amountPaisa}
              onChange={(value) => set({ amountPaisa: value })}
              {...describedBy("claim-amount", problems.amountPaisa)}
            />
          </Field>
          <Field id="claim-bank" label="Sent from (bank)" required error={problems.bankName}>
            <Input
              value={form.bankName}
              maxLength={80}
              onChange={(event) => set({ bankName: event.target.value })}
              {...describedBy("claim-bank", problems.bankName)}
            />
          </Field>
          <Field
            id="claim-reference"
            label="Transaction reference"
            required
            error={problems.reference}
          >
            <Input
              value={form.reference}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => set({ reference: event.target.value })}
              {...describedBy("claim-reference", problems.reference)}
            />
          </Field>
          <Field id="claim-day" label="Day sent" required error={problems.transferredOn}>
            <Input
              type="date"
              max={today}
              value={form.transferredOn}
              onChange={(event) => set({ transferredOn: event.target.value })}
              {...describedBy("claim-day", problems.transferredOn)}
            />
          </Field>
          {slips ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Receipt (optional)</span>
              <div className="flex flex-wrap items-center gap-2">
                <ImageUploadButton
                  purpose="transfer_slip"
                  size="sm"
                  onUploaded={(file) =>
                    set({ slip: { id: file.id, name: file.originalName ?? "Receipt attached" } })
                  }
                >
                  <Paperclip aria-hidden />
                  {form.slip ? "Choose another" : "Attach the receipt"}
                </ImageUploadButton>
                {form.slip ? <span className="text-sm">{form.slip.name}</span> : null}
              </div>
            </div>
          ) : null}
          <Field id="claim-note" label="Note (optional)">
            <Textarea
              id="claim-note"
              rows={2}
              maxLength={300}
              value={form.note}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
          <FormError message={send.isError ? errorMessage(send.error) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={send.isPending} aria-busy={send.isPending}>
              {send.isPending ? "Sending…" : "Send"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function History({ page }: { page: CreditRepaymentPageDto }) {
  const attempts = page.attempts.slice(0, HISTORY_SHOWN);
  const claims = page.claims.slice(0, HISTORY_SHOWN);
  if (attempts.length === 0 && claims.length === 0) return null;
  return (
    <section aria-labelledby="repay-history" className="flex flex-col gap-2">
      <h3 id="repay-history" className="font-medium">
        Your recent payments
      </h3>
      <ul className="divide-y rounded-lg border bg-card">
        {attempts.map((attempt) => {
          const stage = attemptStage(attempt);
          return (
            <li key={attempt.id} className="flex items-start gap-3 px-4 py-3 text-sm">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{REPAY_PROVIDER_LABELS[attempt.provider]}</span>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(attempt.createdAt)} ·{" "}
                  <span className="font-mono">{attempt.reference}</span>
                </span>
              </span>
              <span className="flex flex-col items-end gap-1">
                <Money value={paisa(attempt.amountPaisa)} className="tabular-nums" />
                <Badge tone={ATTEMPT_TONES[stage]}>{ATTEMPT_BADGES[stage]}</Badge>
              </span>
            </li>
          );
        })}
        {claims.map((claim) => (
          <li key={claim.id} className="flex items-start gap-3 px-4 py-3 text-sm">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">Bank transfer · {claim.bankName}</span>
              <span className="text-xs text-muted-foreground">
                Sent {formatDate(claim.transferredOn)} ·{" "}
                <span className="font-mono">{claim.reference}</span>
                {claim.status === "rejected" && claim.decisionNote
                  ? ` · ${claim.decisionNote}`
                  : ""}
              </span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <Money value={paisa(claim.amountPaisa)} className="tabular-nums" />
              <Badge tone={CLAIM_STATUS_TONES[claim.status]}>
                {CREDIT_TRANSFER_CLAIM_STATUS_LABELS[claim.status]}
              </Badge>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
