"use client";

import { ADJUSTMENT_REASON_LABELS, milliQty, paisa } from "@supershop/shared";
import { CheckCircle2, FileText, Pencil, Send, Trash2, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { approvedText, DocumentApprovalPanel } from "@/features/workflow/approvals";
import { stillAwaiting } from "@/features/workflow/model";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { formatDate, formatDateTime } from "@/lib/format";
import { PERMISSION_NAMES } from "@/lib/permission-names";
import { useInventoryMutation } from "./api";
import { itemName } from "./item-name";
import { AdjustmentStatusBadge, useAdjustment } from "./adjustment-parts";
import {
  approvalByMaker,
  SelfApprovalNote,
  selfApprovalSuffix,
} from "@/features/workflow/self-approval";

type Confirming = "submit" | "approve" | "reject" | "delete" | null;

/** INV-05: one adjustment — its lines and value, and who must act on it (05 §6a approval context). */
export function AdjustmentPage({ id }: { id: string }) {
  const router = useRouter();
  const { can, me } = useSession();
  const adjustment = useAdjustment(id);
  const mutation = useInventoryMutation();
  const [confirming, setConfirming] = useState<Confirming>(null);
  const crumbs = [{ label: "Adjustments", href: "/inventory/adjustments" }];

  if (adjustment.isPending || adjustment.isError)
    return (
      <>
        <PageHeader title="Adjustment" breadcrumbs={crumbs} />
        {adjustment.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={adjustment.error} onRetry={() => void adjustment.refetch()} />
        )}
      </>
    );
  const data = adjustment.data;
  // D-272: the owner may approve their own adjustment (a self-approval); anyone else may not.
  const own = approvalByMaker(me, [data.createdBy?.id, data.submittedBy?.id]);
  const mine = own.self && !own.allowed;
  const selfApproving = own.self && own.allowed;
  const canApprove = can("stock.adjust.approve") && !mine;
  const showCost = can("cost.view");
  const run = (kind: Exclude<Confirming, null>, reason: string) => {
    const request =
      kind === "delete"
        ? { method: "delete" as const, path: `/adjustments/${data.id}` }
        : {
            method: "post" as const,
            path: `/adjustments/${data.id}/${kind}`,
            body:
              kind === "reject"
                ? { reason }
                : kind === "approve"
                  ? { note: reason || null }
                  : undefined,
          };
    mutation.mutate(request, {
      onSuccess: (result) => {
        setConfirming(null);
        if (kind === "approve" && stillAwaiting(result, "pending")) {
          toast.success(approvedText("the adjustment", true));
          return;
        }
        toast.success(
          kind === "submit"
            ? "Adjustment submitted"
            : kind === "approve"
              ? "Adjustment approved and posted"
              : kind === "reject"
                ? "Adjustment rejected"
                : "Draft deleted",
        );
        if (kind === "delete") router.push("/inventory/adjustments");
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  const primary =
    data.status === "draft" && can("stock.adjust") ? (
      <Button onClick={() => setConfirming("submit")}>
        <Send aria-hidden />
        Submit
      </Button>
    ) : data.status === "pending" && canApprove ? (
      <Button onClick={() => setConfirming("approve")}>
        <CheckCircle2 aria-hidden />
        Approve and post
      </Button>
    ) : undefined;

  const actions = [
    ...(data.status === "draft" && can("stock.adjust")
      ? [
          {
            label: "Edit draft",
            icon: Pencil,
            onSelect: () => router.push(`/inventory/adjustments/${data.id}/edit`),
          },
          {
            label: "Delete draft",
            icon: Trash2,
            destructive: true,
            onSelect: () => setConfirming("delete"),
          },
        ]
      : []),
    ...(data.status === "pending" && canApprove
      ? [
          {
            label: "Reject",
            icon: XCircle,
            destructive: true,
            onSelect: () => setConfirming("reject"),
          },
        ]
      : []),
  ];

  const text = {
    submit: {
      title: `Submit this adjustment?`,
      description: data.requiresApproval
        ? "It is above the approval limit, so it waits for a manager; stock changes when it is approved."
        : "Stock changes at once and the adjustment cannot be edited afterwards.",
      label: "Submit adjustment",
    },
    approve: {
      title: `Approve ${data.number ?? "this adjustment"}?`,
      description: "Stock changes at once. You can add a note for the record.",
      label: "Approve and post",
    },
    reject: {
      title: `Reject ${data.number ?? "this adjustment"}?`,
      description: "Nothing changes in stock. The person who submitted it sees your reason.",
      label: "Reject adjustment",
    },
    delete: {
      title: "Delete this draft?",
      description: "Drafts have changed nothing, so nothing else is affected.",
      label: "Delete draft",
    },
  } as const;

  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number ?? "Draft adjustment"}</span>}
        breadcrumbs={[...crumbs, { label: data.number ?? "Draft" }]}
        status={<AdjustmentStatusBadge status={data.status} />}
        facts={[
          { label: "Reason", value: ADJUSTMENT_REASON_LABELS[data.reason] },
          { label: "Branch", value: data.branch.code },
          { label: "Date", value: formatDate(data.businessDate) },
          ...(showCost && data.valuePaisa !== undefined
            ? [{ label: "Value", value: <Money value={paisa(data.valuePaisa)} /> }]
            : []),
        ]}
        primaryAction={primary}
        actions={actions}
        tabs={[
          {
            value: "lines",
            label: "Items",
            content: (
              <div className="flex flex-col gap-3">
                <DocumentApprovalPanel docType="stock_adjustment" refId={data.id} />
                {data.status === "pending" && selfApproving && can("stock.adjust.approve") ? (
                  <SelfApprovalNote />
                ) : null}
                {data.status === "pending" ? (
                  <Alert tone="warning" title="Waiting for approval">
                    Above the approval limit, so a person with “
                    {PERMISSION_NAMES["stock.adjust.approve"]}” must approve it — not the person who
                    submitted it{mine ? " (you)" : ""}.
                  </Alert>
                ) : null}
                {data.status === "rejected" ? (
                  <Alert tone="destructive" title="Rejected">
                    {data.rejectReason}
                    {data.rejectedBy ? ` · ${data.rejectedBy.name}` : ""}
                  </Alert>
                ) : null}
                {data.ref ? (
                  <Alert tone="info" title="Created by another document">
                    {data.ref.type === "transfer" ? (
                      <Link
                        href={`/inventory/transfers/${data.ref.id}`}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {data.ref.number ?? "Transfer"}
                      </Link>
                    ) : (
                      (data.ref.number ?? data.ref.type)
                    )}
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Adjustment items</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Item</TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead className="text-right">In / out</TableHead>
                        {showCost ? <TableHead className="text-right">Value</TableHead> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.lines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell>
                            <div className="flex min-w-40 flex-col">
                              <Link
                                href={`/inventory/stock/${line.variant.id}`}
                                className="font-medium hover:underline"
                              >
                                {itemName(line.variant)}
                              </Link>
                              <span className="font-mono text-xs text-muted-foreground">
                                {line.variant.sku}
                                {line.batch?.batchNo ? ` · batch ${line.batch.batchNo}` : ""}
                                {line.note ? ` · ${line.note}` : ""}
                              </span>
                              {(line.serialNos ?? []).length > 0 ? (
                                <span className="font-mono text-xs text-muted-foreground">
                                  Serials: {(line.serialNos ?? []).join(", ")}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono">{line.location.code}</TableCell>
                          <TableCell className="text-right font-medium">
                            <Qty
                              value={milliQty(line.qtyMilli)}
                              unit={line.variant.unitCode}
                              className={line.qtyMilli > 0 ? "text-success-strong" : undefined}
                            />
                          </TableCell>
                          {showCost ? (
                            <TableCell className="text-right">
                              {line.valuePaisa == null ? (
                                "—"
                              ) : (
                                <Money value={paisa(line.valuePaisa)} />
                              )}
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {data.notes ? (
                  <p className="text-sm text-muted-foreground">Notes: {data.notes}</p>
                ) : null}
                {data.attachment ? (
                  <a
                    href={data.attachment.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    <FileText className="size-4" aria-hidden />
                    Evidence
                  </a>
                ) : null}
                <ol
                  className="flex flex-col gap-1 text-sm text-muted-foreground"
                  aria-label="Progress"
                >
                  <li>
                    Created {formatDateTime(data.createdAt)}
                    {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                  </li>
                  {data.submittedAt ? (
                    <li>
                      Submitted {formatDateTime(data.submittedAt)}
                      {data.submittedBy ? ` by ${data.submittedBy.name}` : ""}
                    </li>
                  ) : null}
                  {data.approvedAt ? (
                    <li>
                      Approved {formatDateTime(data.approvedAt)}
                      {data.approvedBy
                        ? ` by ${data.approvedBy.name}${selfApprovalSuffix(data.createdBy, data.approvedBy)}`
                        : ""}
                      {data.approvalNote ? ` — “${data.approvalNote}”` : ""}
                    </li>
                  ) : null}
                </ol>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "adjustment", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={confirming ? text[confirming].title : ""}
        description={confirming ? text[confirming].description : undefined}
        confirmLabel={confirming ? text[confirming].label : ""}
        destructive={confirming === "reject" || confirming === "delete"}
        requireReason={confirming === "reject"}
        pending={mutation.isPending}
        onConfirm={(reason) => confirming && run(confirming, reason)}
      />
    </>
  );
}
