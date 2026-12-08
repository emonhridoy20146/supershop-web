"use client";

import {
  milliQty,
  ORDER_PROPOSAL_EXCEPTION_LABELS,
  paisa,
  type MilliQty,
  type OrderProposalDetailDto,
  type OrderProposalLineDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Ban, Check, ClipboardList, ListChecks, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { SwitchRow } from "@/features/settings/form-controls";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  acceptProblem,
  convertBlocker,
  dailyText,
  DECISION_STYLE,
  exceptionTone,
  lineUnit,
  ORDER_PROPOSALS,
  ordersToMake,
  PROPOSAL_STATUS_STYLE,
  qtyWithUnit,
  quantitySteps,
} from "./proposal-model";
import { proposalKeys, useProposalMutation } from "./proposals";

const ORDERS = "/purchasing/orders";

/** PUR-14 (D-193): one proposal — the flagged lines first, then convert to purchase orders. */
export function OrderProposalPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const [onlyExceptions, setOnlyExceptions] = useState(true);
  const [deciding, setDeciding] = useState<OrderProposalLineDto | null>(null);
  const [confirm, setConfirm] = useState<"convert" | "cancel" | null>(null);
  const mutation = useProposalMutation();
  const proposal = useQuery({
    queryKey: proposalKeys.one(id),
    queryFn: () => api.get<OrderProposalDetailDto>(`/order-proposals/${encodeURIComponent(id)}`),
  });
  const crumbs = [{ label: "Buyer workbench", href: ORDER_PROPOSALS }];
  if (proposal.isPending || proposal.isError)
    return (
      <>
        <PageHeader title="Order proposal" breadcrumbs={crumbs} />
        {proposal.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={proposal.error} onRetry={() => void proposal.refetch()} />
        )}
      </>
    );
  const data = proposal.data;
  const style = PROPOSAL_STATUS_STYLE[data.status];
  const open = data.status === "open";
  const write = open && can("po.create");
  const blocker = convertBlocker(data, data.lines);
  const orders = ordersToMake(data.lines);
  const shown = onlyExceptions
    ? data.lines.filter((line) => line.exceptions.length > 0)
    : data.lines;
  const title = `${data.branch.name}, ${formatDateTime(data.createdAt)}`;
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Supplier", value: data.supplier?.name ?? "Every supplier" },
    { label: "Lines", value: data.lineCount },
    {
      label: "Flagged",
      value: `${data.exceptionCount}${open && data.pendingCount > 0 ? ` (${data.pendingCount} to decide)` : ""}`,
    },
    { label: "Estimated cost", value: <Money value={paisa(data.estimatedCostPaisa)} /> },
  ];
  return (
    <>
      <PageHeader
        title={title}
        breadcrumbs={[...crumbs, { label: formatDateTime(data.createdAt) }]}
        description={`Proposed by ${data.createdBy.name}${data.convertedAt ? `; ordered ${formatDateTime(data.convertedAt)}${data.convertedBy ? ` by ${data.convertedBy.name}` : ""}` : ""}`}
        primaryAction={
          write ? (
            <Button
              onClick={() => setConfirm("convert")}
              disabled={blocker !== null}
              aria-describedby={blocker ? "proposal-blocker" : undefined}
            >
              <ClipboardList aria-hidden />
              Make purchase orders
            </Button>
          ) : undefined
        }
        actions={
          write
            ? [
                {
                  label: "Cancel proposal",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setConfirm("cancel"),
                },
              ]
            : []
        }
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={style.status} label={style.label} />
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {facts.map((fact) => (
              <div key={fact.label} className="flex gap-1">
                <dt className="text-muted-foreground">{fact.label}:</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {write && blocker ? (
          <p id="proposal-blocker" className="text-sm text-muted-foreground">
            {blocker}.
          </p>
        ) : null}
        {data.status === "converted" ? (
          <Alert tone="success" title="Ordered">
            Draft purchase orders were made, one per supplier: approve and send them from{" "}
            <Link href={ORDERS} className="underline">
              Purchase orders
            </Link>
            .
          </Alert>
        ) : null}
        <SwitchRow
          id="proposal-only-exceptions"
          label="Only flagged lines"
          description="Lines without an exception are accepted as proposed."
          checked={onlyExceptions}
          onCheckedChange={setOnlyExceptions}
        />
        {shown.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title={onlyExceptions ? "Nothing flagged" : "No lines"}
            description={
              onlyExceptions
                ? "Every line is ordered as proposed. Turn off the filter to see them all."
                : "Nothing needed ordering when this was proposed."
            }
          />
        ) : (
          <ul className="flex flex-col gap-3" aria-label="Proposal lines">
            {shown.map((line) => (
              <ProposalLine
                key={line.lineNo}
                line={line}
                onDecide={write ? () => setDeciding(line) : undefined}
              />
            ))}
          </ul>
        )}
      </div>
      <Dialog open={deciding !== null} onOpenChange={(next) => (next ? null : setDeciding(null))}>
        <DialogContent>
          {deciding ? (
            <DecisionForm
              key={deciding.lineNo}
              proposalId={data.id}
              line={deciding}
              onDone={() => setDeciding(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(next) => (next ? null : setConfirm(null))}
        title={confirm === "cancel" ? "Cancel this proposal?" : "Make purchase orders?"}
        description={
          confirm === "cancel"
            ? "Nothing is ordered from it. You can propose again at any time."
            : `${orders} draft purchase order${orders === 1 ? "" : "s"}, one per supplier, from the accepted lines. Lines without a supplier are left out.`
        }
        confirmLabel={confirm === "cancel" ? "Cancel proposal" : "Make purchase orders"}
        destructive={confirm === "cancel"}
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            {
              path: `/order-proposals/${data.id}/${confirm === "cancel" ? "cancel" : "convert"}`,
              body: {},
            },
            {
              onSuccess: () => {
                setConfirm(null);
                if (confirm === "cancel") {
                  toast.success("Proposal cancelled");
                  return;
                }
                toast.success(`${orders} purchase order${orders === 1 ? "" : "s"} made`);
                router.push(ORDERS);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

function ProposalLine({ line, onDecide }: { line: OrderProposalLineDto; onDecide?: () => void }) {
  const decision = DECISION_STYLE[line.decision];
  const changed = line.finalQtyMilli !== null && line.finalQtyMilli !== line.proposedQtyMilli;
  const unit = lineUnit(line.variant, line.proposedQtyMilli);
  const qty = (value: number) => qtyWithUnit(value, unit);
  return (
    <li className="flex flex-col gap-3 rounded-md border p-3 text-sm sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col">
          <span className="font-medium">{line.variant.name}</span>
          <span className="text-xs text-muted-foreground">
            <span className="font-mono">{line.variant.sku}</span> ·{" "}
            {line.supplier?.name ?? "No supplier"}
          </span>
        </span>
        <StatusBadge status={decision.status} label={decision.label} />
      </div>
      {line.exceptions.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Exceptions">
          {line.exceptions.map((exception) => (
            <li key={exception}>
              <Badge tone={exceptionTone(exception)}>
                {ORDER_PROPOSAL_EXCEPTION_LABELS[exception]}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
        <div>
          <dt className="text-muted-foreground">On hand</dt>
          <dd>{qty(line.onHandMilli)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">On order</dt>
          <dd>{qty(line.onOrderMilli)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Sells</dt>
          <dd>{dailyText(line)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Order</dt>
          <dd className="font-medium">
            {line.finalQtyMilli === null ? "—" : qty(line.finalQtyMilli)}
            {changed ? (
              <span className="font-normal text-muted-foreground">
                {" "}
                (proposed {qty(line.proposedQtyMilli)})
              </span>
            ) : null}
            {line.estimatedCostPaisa === null ? null : (
              <>
                {" · "}
                <Money value={paisa(line.estimatedCostPaisa)} />
              </>
            )}
          </dd>
        </div>
      </dl>
      <ol
        className="flex flex-col gap-0.5 text-xs text-muted-foreground"
        aria-label="How the quantity was worked out"
      >
        {quantitySteps(line).map((step) => (
          <li key={step}>{step}</li>
        ))}
        {line.minOrderMilli !== null || line.packFactorMilli !== null ? (
          <li>
            {[
              line.minOrderMilli === null ? null : `Supplier minimum ${qty(line.minOrderMilli)}`,
              line.packFactorMilli === null ? null : `packs of ${qty(line.packFactorMilli)}`,
            ]
              .filter((part): part is string => part !== null)
              .join(", ")}
          </li>
        ) : null}
      </ol>
      {line.note || line.decidedBy ? (
        <p className="text-xs">
          {line.decidedBy
            ? `${line.decidedBy.name}${line.decidedAt ? `, ${formatDateTime(line.decidedAt)}` : ""}`
            : ""}
          {line.note ? `: ${line.note}` : ""}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {line.purchaseOrder ? (
          <Link href={`${ORDERS}/${line.purchaseOrder.id}`} className="text-sm underline">
            Purchase order {line.purchaseOrder.number ?? "(draft)"}
          </Link>
        ) : (
          <span />
        )}
        {onDecide ? (
          <Button
            size="sm"
            variant={line.decision === "pending" ? "default" : "outline"}
            onClick={onDecide}
          >
            {line.decision === "pending" ? "Decide" : "Change decision"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

function DecisionForm({
  proposalId,
  line,
  onDone,
}: {
  proposalId: string;
  line: OrderProposalLineDto;
  onDone: () => void;
}) {
  const mutation = useProposalMutation();
  const unit = lineUnit(line.variant, line.proposedQtyMilli);
  const qty = (value: number) => qtyWithUnit(value, unit);
  const [amount, setAmount] = useState<MilliQty | null>(
    milliQty(line.finalQtyMilli ?? line.proposedQtyMilli),
  );
  const [note, setNote] = useState(line.note ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const server = fieldErrorsOf(mutation.error);
  const qtyError = problem ?? server.qtyMilli;
  const decide = (decision: "accepted" | "rejected") => {
    if (decision === "accepted") {
      const found = acceptProblem(amount);
      setProblem(found);
      if (found !== null || amount === null) return;
    } else setProblem(null);
    mutation.mutate(
      {
        path: `/order-proposals/${proposalId}/lines/${line.lineNo}/decision`,
        body: {
          decision,
          ...(decision === "accepted" && amount !== null ? { qtyMilli: amount } : {}),
          note: note.trim() || null,
        },
      },
      {
        onSuccess: () => {
          toast.success(
            decision === "accepted"
              ? `${line.variant.name}: ordering ${qty(amount ?? 0)}`
              : `${line.variant.name}: not ordered`,
          );
          onDone();
        },
      },
    );
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        decide("accepted");
      }}
    >
      <DialogHeader>
        <DialogTitle>{line.variant.name}</DialogTitle>
        <DialogDescription>
          {line.exceptions.length > 0
            ? line.exceptions
                .map((exception) => ORDER_PROPOSAL_EXCEPTION_LABELS[exception])
                .join(" · ")
            : "No exception"}
          . Proposed {qty(line.proposedQtyMilli)}.
        </DialogDescription>
      </DialogHeader>
      <Field id="decision-qty" label="Order" required error={qtyError}>
        <QtyInput
          id="decision-qty"
          value={amount}
          onChange={setAmount}
          unit={unit.unitCode}
          allowsFraction={unit.allowsFraction}
        />
      </Field>
      <Field id="decision-note" label="Note" hint="Optional: why, for the next buyer">
        <Textarea
          id="decision-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError
        message={mutation.isError && !server.qtyMilli ? errorMessage(mutation.error) : null}
      />
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={mutation.isPending}
          onClick={() => decide("rejected")}
        >
          <X aria-hidden />
          Don&apos;t order
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <Check aria-hidden />
          Order this
        </Button>
      </DialogFooter>
    </form>
  );
}
