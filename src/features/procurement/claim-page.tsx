"use client";

import { paisa, uuidv7, type Paisa, type SupplierClaimDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Check, Receipt, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { procurementKeys, useProcurementMutation } from "./api";
import { CLAIM_STATUS, CLAIM_TYPE_LABELS, claimRefHref, claimRefLabel } from "./trade-model";
import { debitNoteRoute } from "./debit-note-route";

/** SRM-05: one claim — what was claimed, the supplier's answer, and its debit note. */
export function ClaimPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const mutation = useProcurementMutation<SupplierClaimDto>();
  const claim = useQuery({
    queryKey: procurementKeys.tradeOne("claims", id),
    queryFn: () => api.get<SupplierClaimDto>(`/supplier-claims/${encodeURIComponent(id)}`),
  });
  const [dialog, setDialog] = useState<"accept" | "reject" | "settle" | null>(null);
  const [debitNoteId] = useState(uuidv7);
  const crumbs = [{ label: "Claims", href: "/purchasing/claims" }];
  if (claim.isPending || claim.isError)
    return (
      <>
        <PageHeader title="Supplier claim" breadcrumbs={crumbs} />
        {claim.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={claim.error} onRetry={() => void claim.refetch()} />
        )}
      </>
    );
  const data = claim.data;
  const style = CLAIM_STATUS[data.status];
  const refHref = claimRefHref(data.refType, data.refId);
  const canDecide = data.status === "raised" && can("claim.manage");
  const canSettle = data.status === "accepted" && can("claim.settle");
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Supplier", value: data.supplier.name },
    { label: "Kind", value: CLAIM_TYPE_LABELS[data.type] },
    { label: "Claimed", value: <Money value={paisa(data.amountPaisa)} className="font-medium" /> },
    ...(data.acceptedPaisa === null
      ? []
      : [{ label: "Accepted", value: <Money value={paisa(data.acceptedPaisa)} /> }]),
  ];
  const history: { label: string; value: string }[] = [
    {
      label: "Raised",
      value: `${formatDateTime(data.raisedAt)} by ${data.raisedBy.name} at ${data.branch.name}`,
    },
    ...(data.decidedAt
      ? [
          {
            label: data.status === "rejected" ? "Rejected" : "Accepted",
            value: `${formatDateTime(data.decidedAt)}${data.decidedBy ? ` by ${data.decidedBy.name}` : ""}`,
          },
        ]
      : []),
    ...(data.settledAt
      ? [
          {
            label: "Settled",
            value: `${formatDateTime(data.settledAt)}${data.settledBy ? ` by ${data.settledBy.name}` : ""}`,
          },
        ]
      : []),
  ];
  const primary = canDecide ? (
    <Button onClick={() => setDialog("accept")}>
      <Check aria-hidden />
      Accept
    </Button>
  ) : canSettle ? (
    <Button onClick={() => setDialog("settle")}>
      <Receipt aria-hidden />
      Settle with a debit note
    </Button>
  ) : undefined;
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={facts}
        primaryAction={primary}
        actions={
          canDecide
            ? [{ label: "Reject", icon: X, destructive: true, onSelect: () => setDialog("reject") }]
            : []
        }
        tabs={[
          {
            value: "claim",
            label: "Claim",
            content: (
              <div className="flex flex-col gap-4 text-sm">
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">What happened</span>
                  <p className="whitespace-pre-line">{data.description}</p>
                </div>
                {data.refType ? (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-muted-foreground">About</span>
                    {refHref ? (
                      <Link href={refHref} className="underline">
                        Open the {claimRefLabel(data.refType).toLowerCase()}
                      </Link>
                    ) : (
                      <span>{claimRefLabel(data.refType)}</span>
                    )}
                  </div>
                ) : null}
                {data.debitNote ? (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-muted-foreground">Recovered with</span>
                    <Link href={debitNoteRoute(data.debitNote.id)} className="font-mono underline">
                      Debit note {data.debitNote.number}
                    </Link>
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
        timeline={{ entityType: "supplier_claim", entityId: data.id }}
      />
      <Dialog open={dialog === "accept"} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "accept" ? <AcceptForm claim={data} onDone={() => setDialog(null)} /> : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog === "reject" || dialog === "settle"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        title={dialog === "reject" ? `Reject ${data.number}?` : `Settle ${data.number}?`}
        description={
          dialog === "reject" ? (
            "The supplier did not accept it, or it was raised in error. Say why."
          ) : (
            <>
              A debit note for{" "}
              {data.acceptedPaisa === null ? (
                "the accepted amount"
              ) : (
                <Money value={paisa(data.acceptedPaisa)} />
              )}{" "}
              is raised on {data.supplier.name} and taken off what we owe them.
            </>
          )
        }
        confirmLabel={dialog === "reject" ? "Reject claim" : "Raise debit note"}
        destructive={dialog === "reject"}
        requireReason={dialog === "reject"}
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            dialog === "reject"
              ? { method: "post", path: `/supplier-claims/${data.id}/reject`, body: { reason } }
              : {
                  method: "post",
                  path: `/supplier-claims/${data.id}/settle`,
                  body: { debitNoteId },
                },
            {
              onSuccess: (updated) => {
                toast.success(
                  dialog === "reject"
                    ? "Claim rejected"
                    : `Settled with debit note ${updated.debitNote?.number ?? ""}`,
                );
                setDialog(null);
                if (dialog === "settle" && updated.debitNote)
                  router.push(debitNoteRoute(updated.debitNote.id));
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

function AcceptForm({ claim, onDone }: { claim: SupplierClaimDto; onDone: () => void }) {
  const mutation = useProcurementMutation<SupplierClaimDto>();
  const [amount, setAmount] = useState<Paisa | null>(paisa(claim.amountPaisa));
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (amount === null || amount <= 0) return setProblem("Enter the amount accepted");
        if (amount > claim.amountPaisa) return setProblem("More than was claimed");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/supplier-claims/${claim.id}/accept`,
            body: { acceptedPaisa: amount, note: note.trim() || null },
          },
          {
            onSuccess: () => {
              toast.success("Claim accepted");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Accept {claim.number}</DialogTitle>
        <DialogDescription>
          Enter what {claim.supplier.name} agreed to — the full claim or less. It is then settled
          with a debit note.
        </DialogDescription>
      </DialogHeader>
      <Field id="accept-amount" label="Amount accepted" required>
        <MoneyInput id="accept-amount" value={amount} onChange={setAmount} />
      </Field>
      <Field id="accept-note" label="Note" hint="Optional">
        <Textarea
          id="accept-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? errorMessage(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Accept
        </Button>
      </DialogFooter>
    </form>
  );
}
