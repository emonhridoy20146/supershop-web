"use client";

import {
  businessDateOf,
  FUNDER_CLAIM_LINE_SOURCE_LABELS,
  paisa,
  uuidv7,
  type FunderClaimDetailDto,
  type Paisa,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Ban, FileDown, HandCoins } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { MoneyAccountSelect } from "@/features/finance/common";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  claimPeriodText,
  FUNDER_CLAIM_SOURCE_LABELS,
  FUNDER_CLAIM_STATUS_STYLE,
  FUNDER_CLAIMS,
  paidByReceipt,
  receiptProblem,
} from "./claim-model";
import { funderClaimKeys, useFunderClaimMutation } from "./claims";

const SUPPLIER_CLAIMS = "/purchasing/claims";

async function downloadFile(claim: FunderClaimDetailDto) {
  try {
    const { blob, fileName } = await api.download(
      `/funder-claims/${claim.id}/file`,
      `${claim.number}.csv`,
    );
    saveBlob(fileName, blob);
  } catch (error) {
    toast.error(errorMessage(error));
  }
}

/** PRC-15 / PRC-16 / PRC-19 (D-192): one claim — what it is made of and what came in. */
export function FunderClaimPage({ id }: { id: string }) {
  const { can } = useSession();
  const close = useFunderClaimMutation<FunderClaimDetailDto>();
  const [dialog, setDialog] = useState<"receipt" | "close" | null>(null);
  const claim = useQuery({
    queryKey: funderClaimKeys.one(id),
    queryFn: () => api.get<FunderClaimDetailDto>(`/funder-claims/${encodeURIComponent(id)}`),
  });
  const crumbs = [{ label: "Funder claims", href: FUNDER_CLAIMS }];
  if (claim.isPending || claim.isError)
    return (
      <>
        <PageHeader title="Funder claim" breadcrumbs={crumbs} />
        {claim.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={claim.error} onRetry={() => void claim.refetch()} />
        )}
      </>
    );
  const data = claim.data;
  const style = FUNDER_CLAIM_STATUS_STYLE[data.status];
  const byReceipt = paidByReceipt(data.source);
  const open = data.status === "open";
  const manage = can("funder_claim.manage");
  const canReceive = open && byReceipt && manage;
  const canClose = open && byReceipt && can("funder_claim.write_off");
  const facts: { label: string; value: ReactNode }[] = [
    {
      label: "Funder",
      value: `${data.funder.name} (${FUNDER_CLAIM_SOURCE_LABELS[data.source].toLowerCase()})`,
    },
    { label: "Period", value: claimPeriodText(data) },
    { label: "Claimed", value: <Money value={paisa(data.claimedPaisa)} className="font-medium" /> },
    { label: "Received", value: <Money value={paisa(data.receivedPaisa)} /> },
    ...(data.writtenOffPaisa > 0
      ? [{ label: "Written off", value: <Money value={paisa(data.writtenOffPaisa)} /> }]
      : []),
    { label: "Outstanding", value: <Money value={paisa(data.outstandingPaisa)} /> },
  ];
  const history: { label: string; value: string }[] = [
    {
      label: "Made",
      value: `${formatDateTime(data.createdAt)} by ${data.createdBy.name} at ${data.branch.name}`,
    },
    ...(data.closedAt
      ? [
          {
            label: data.status === "settled" ? "Settled" : "Closed",
            value: `${formatDateTime(data.closedAt)}${data.closedBy ? ` by ${data.closedBy.name}` : ""}`,
          },
        ]
      : []),
  ];
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={facts}
        primaryAction={
          canReceive ? (
            <Button onClick={() => setDialog("receipt")}>
              <HandCoins aria-hidden />
              Record payment
            </Button>
          ) : undefined
        }
        actions={[
          ...(manage
            ? [
                {
                  label: "Download claim file",
                  icon: FileDown,
                  onSelect: () => void downloadFile(data),
                },
              ]
            : []),
          ...(canClose
            ? [
                {
                  label: "Close and write off",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setDialog("close"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "lines",
            label: `Lines (${data.lines.length})`,
            content: <ClaimLines claim={data} />,
          },
          ...(byReceipt
            ? [
                {
                  value: "receipts",
                  label: `Payments (${data.receipts.length})`,
                  content: <ClaimReceipts claim={data} />,
                },
              ]
            : []),
          {
            value: "details",
            label: "Details",
            content: (
              <div className="flex flex-col gap-4 text-sm">
                {data.supplierClaim ? (
                  <Alert title="Billed back to the supplier">
                    {data.supplier?.name ?? "The supplier"} is billed by supplier claim{" "}
                    <Link
                      href={`${SUPPLIER_CLAIMS}/${data.supplierClaim.id}`}
                      className="font-mono underline"
                    >
                      {data.supplierClaim.number}
                    </Link>
                    : accept and settle it with a debit note there. This claim follows it.
                  </Alert>
                ) : null}
                {data.note ? (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-muted-foreground">Note</span>
                    <p className="whitespace-pre-line">{data.note}</p>
                  </div>
                ) : null}
                {data.closeReason ? (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-muted-foreground">Why it was closed</span>
                    <p className="whitespace-pre-line">{data.closeReason}</p>
                  </div>
                ) : null}
                <dl className="grid gap-3 sm:grid-cols-2">
                  {history.map((entry) => (
                    <div key={entry.label} className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">{entry.label}</dt>
                      <dd>{entry.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "funder_claim", entityId: data.id }}
      />
      <Dialog open={dialog === "receipt"} onOpenChange={(next) => (next ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "receipt" ? (
            <ReceiptForm claim={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog === "close"}
        onOpenChange={(next) => (next ? null : setDialog(null))}
        title={`Close ${data.number}?`}
        description={
          <>
            {data.funder.name} will not be asked for the{" "}
            <Money value={paisa(data.outstandingPaisa)} /> still outstanding: it is written off
            against promotion funding income. Say why.
          </>
        }
        confirmLabel="Close and write off"
        destructive
        requireReason
        pending={close.isPending}
        onConfirm={(reason) =>
          close.mutate(
            { path: `/funder-claims/${data.id}/close`, body: { reason } },
            {
              onSuccess: () => {
                toast.success(`${data.number} closed`);
                setDialog(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

function ClaimLines({ claim }: { claim: FunderClaimDetailDto }) {
  if (claim.lines.length === 0)
    return <EmptyState icon={HandCoins} title="No lines" description="This claim is empty." />;
  return (
    <Table aria-label="Claim lines">
      <TableHeader>
        <TableRow>
          <TableHead>#</TableHead>
          <TableHead>Day</TableHead>
          <TableHead>Document</TableHead>
          <TableHead>What</TableHead>
          <TableHead className="text-right">Amount</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {claim.lines.map((line) => (
          <TableRow key={line.lineNo}>
            <TableCell className="text-muted-foreground">{line.lineNo}</TableCell>
            <TableCell className="whitespace-nowrap">{formatDate(line.businessDate)}</TableCell>
            <TableCell className="font-mono">{line.documentNumber}</TableCell>
            <TableCell>
              <span className="flex flex-col">
                <span>{FUNDER_CLAIM_LINE_SOURCE_LABELS[line.source]}</span>
                {line.promotion ? (
                  <Link
                    href={`/promotions/${line.promotion.id}`}
                    className="text-xs text-muted-foreground underline"
                  >
                    {line.promotion.name}
                  </Link>
                ) : null}
                {line.cardBin ? (
                  <span className="text-xs text-muted-foreground">
                    Card <span className="font-mono">{line.cardBin}…</span>
                  </span>
                ) : null}
              </span>
            </TableCell>
            <TableCell className="text-right">
              <Money value={paisa(line.amountPaisa)} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ClaimReceipts({ claim }: { claim: FunderClaimDetailDto }) {
  if (claim.receipts.length === 0)
    return (
      <EmptyState
        icon={HandCoins}
        title="Nothing received yet"
        description={`Record each payment ${claim.funder.name} makes against this claim.`}
      />
    );
  return (
    <ul className="flex flex-col divide-y rounded-md border text-sm" aria-label="Payments">
      {claim.receipts.map((receipt) => (
        <li key={receipt.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
          <span className="flex min-w-0 flex-col">
            <span>
              {formatDate(receipt.receivedOn)} into {receipt.cashAccount.name}
            </span>
            <span className="text-xs text-muted-foreground">
              {receipt.reference ? `Ref ${receipt.reference} · ` : ""}
              recorded by {receipt.createdBy.name}
            </span>
          </span>
          <Money value={paisa(receipt.amountPaisa)} className="font-medium" />
        </li>
      ))}
    </ul>
  );
}

function ReceiptForm({ claim, onDone }: { claim: FunderClaimDetailDto; onDone: () => void }) {
  const mutation = useFunderClaimMutation<FunderClaimDetailDto>();
  const [id] = useState(uuidv7);
  const [amount, setAmount] = useState<Paisa | null>(paisa(claim.outstandingPaisa));
  const [accountId, setAccountId] = useState("");
  const [receivedOn, setReceivedOn] = useState(businessDateOf(new Date()));
  const [reference, setReference] = useState("");
  const [problems, setProblems] = useState<{ amount?: string; account?: string }>({});
  const server = fieldErrorsOf(mutation.error);
  const amountError = problems.amount ?? server.amountPaisa;
  const accountError = problems.account ?? server.cashAccountId;
  const general =
    mutation.isError && !amountError && !accountError ? errorMessage(mutation.error) : null;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const amountProblem = receiptProblem(amount, claim.outstandingPaisa);
        const next = {
          ...(amountProblem === null ? {} : { amount: amountProblem }),
          ...(accountId === "" ? { account: "Choose where the money came in" } : {}),
        };
        setProblems(next);
        if (Object.keys(next).length > 0 || amount === null) return;
        mutation.mutate(
          {
            path: `/funder-claims/${claim.id}/receipts`,
            body: {
              id,
              amountPaisa: amount,
              cashAccountId: accountId,
              receivedOn,
              reference: reference.trim() || null,
            },
          },
          {
            onSuccess: (updated) => {
              toast.success(
                updated.status === "settled"
                  ? `${claim.number} paid in full`
                  : `Payment recorded on ${claim.number}`,
              );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record a payment on {claim.number}</DialogTitle>
        <DialogDescription>
          What {claim.funder.name} paid. <Money value={paisa(claim.outstandingPaisa)} /> is
          outstanding; the claim is settled when it is all paid.
        </DialogDescription>
      </DialogHeader>
      <Field id="receipt-amount" label="Amount received" required error={amountError}>
        <MoneyInput id="receipt-amount" value={amount} onChange={setAmount} />
      </Field>
      <Field id="receipt-account" label="Paid into" required error={accountError}>
        <MoneyAccountSelect
          id="receipt-account"
          branchId={claim.branch.id}
          value={accountId}
          onChange={setAccountId}
          invalid={Boolean(accountError)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="receipt-date" label="Received on" required>
          <Input
            id="receipt-date"
            type="date"
            value={receivedOn}
            max={businessDateOf(new Date())}
            onChange={(event) => setReceivedOn(event.target.value)}
          />
        </Field>
        <Field id="receipt-reference" label="Reference" hint="Optional: their transfer reference">
          <Input
            id="receipt-reference"
            value={reference}
            maxLength={80}
            onChange={(event) => setReference(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={general} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Record payment"}
        </Button>
      </DialogFooter>
    </form>
  );
}
