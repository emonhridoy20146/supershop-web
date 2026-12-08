"use client";

import {
  formatQty,
  milliQty,
  type AllocationPlanDto,
  type AllocationPlanLineDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Ban, Pencil, Send } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { ApiError, api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { AllocationPlanEditor } from "./allocation-editor";
import { allocationKeys, useAllocationMutation } from "./allocations";
import { lineUnit, qtyWithUnit } from "./proposal-model";
import {
  ALLOCATION_PLANS,
  ALLOCATION_STATUS_STYLE,
  shortagesOf,
  shortageText,
  skusOf,
  skuTotal,
  transferHref,
  type Shortage,
} from "./otb-model";

/** PUR-15 (D-194): one allocation plan — its split, release into transfers, or cancel. */

function qtyText(qtyMilli: number): string {
  return formatQty(milliQty(qtyMilli));
}

interface BranchGroup {
  readonly branch: AllocationPlanLineDto["toBranch"];
  readonly transfer: AllocationPlanLineDto["transfer"];
  readonly lines: AllocationPlanLineDto[];
}

/** The plan's lines per destination branch, in first-seen order: one transfer each. */
function byBranch(lines: readonly AllocationPlanLineDto[]): BranchGroup[] {
  const groups = lines.reduce((map, line) => {
    const group = map.get(line.toBranch.id);
    return map.set(line.toBranch.id, {
      branch: line.toBranch,
      transfer: group?.transfer ?? line.transfer,
      lines: [...(group?.lines ?? []), line],
    });
  }, new Map<string, BranchGroup>());
  return [...groups.values()];
}

function TransferLink({ transfer }: { transfer: AllocationPlanLineDto["transfer"] }) {
  if (!transfer) return <span className="text-muted-foreground">Not released</span>;
  return (
    <Link href={transferHref(transfer.id)} className="underline">
      Transfer {transfer.number ?? "draft"}
    </Link>
  );
}

function BranchesTab({ plan }: { plan: AllocationPlanDto }) {
  return (
    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-label="Branches">
      {byBranch(plan.lines).map((group) => (
        <li key={group.branch.id} className="flex min-w-0 flex-col gap-2 rounded-md border p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-medium">{group.branch.name}</span>
            <TransferLink transfer={group.transfer} />
          </div>
          <ul className="flex flex-col divide-y text-sm">
            {group.lines.map((line) => (
              <li key={line.lineNo} className="flex justify-between gap-2 py-1.5">
                <span className="min-w-0">
                  <span className="block truncate">{line.variant.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {line.variant.sku}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums">
                  {qtyWithUnit(line.qtyMilli, lineUnit(line.variant, line.qtyMilli))}
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function SkusTab({ plan }: { plan: AllocationPlanDto }) {
  const branches = byBranch(plan.lines).map((group) => group.branch);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>SKU</TableHead>
          {branches.map((branch) => (
            <TableHead key={branch.id} className="text-right">
              {branch.name}
            </TableHead>
          ))}
          <TableHead className="text-right">Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {skusOf(plan.lines).map((sku) => (
          <TableRow key={sku.variant.id}>
            <TableCell>
              <span className="block font-medium">{sku.variant.name}</span>
              <span className="font-mono text-xs text-muted-foreground">{sku.variant.sku}</span>
            </TableCell>
            {branches.map((branch) => (
              <TableCell key={branch.id} className="text-right tabular-nums">
                {sku.split[branch.id] === undefined ? "–" : qtyText(sku.split[branch.id])}
              </TableCell>
            ))}
            <TableCell className="text-right font-medium tabular-nums">
              {qtyWithUnit(skuTotal(sku), lineUnit(sku.variant, skuTotal(sku)))}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ShortageAlert({ plan, shortages }: { plan: AllocationPlanDto; shortages: Shortage[] }) {
  const nameOf = (variantId: string) =>
    plan.lines.find((line) => line.variant.id === variantId)?.variant.name ?? variantId;
  return (
    <Alert tone="destructive" title={`${plan.sourceBranch.name} does not hold enough to release`}>
      <ul className="mt-1 list-disc pl-5">
        {shortages.map((shortage) => (
          <li key={shortage.variantId}>{shortageText(shortage, nameOf(shortage.variantId))}</li>
        ))}
      </ul>
      <p className="mt-1">Receive the goods first, or edit the plan to send less.</p>
    </Alert>
  );
}

export function AllocationPlanPage({ id }: { id: string }) {
  const { can } = useSession();
  const mutation = useAllocationMutation();
  const [confirm, setConfirm] = useState<"release" | "cancel" | null>(null);
  const [editing, setEditing] = useState(false);
  const [shortages, setShortages] = useState<Shortage[]>([]);
  const plan = useQuery({
    queryKey: allocationKeys.one(id),
    queryFn: () => api.get<AllocationPlanDto>(`/allocation-plans/${encodeURIComponent(id)}`),
  });
  const crumbs = [{ label: "Allocation plans", href: ALLOCATION_PLANS }];
  if (plan.isPending || plan.isError)
    return (
      <>
        <PageHeader title="Allocation plan" breadcrumbs={crumbs} />
        {plan.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={plan.error} onRetry={() => void plan.refetch()} />
        )}
      </>
    );
  const data = plan.data;
  const style = ALLOCATION_STATUS_STYLE[data.status];
  const write = data.status === "draft" && can("allocation.manage");
  const title = `From ${data.sourceBranch.name}, ${formatDateTime(data.createdAt)}`;

  if (editing)
    return (
      <>
        <PageHeader
          title={`Edit: ${title}`}
          breadcrumbs={[...crumbs, { label: "Edit" }]}
          description="Change the split; the source branch stays as it is."
        />
        <AllocationPlanEditor key={data.updatedAt} plan={data} onDone={() => setEditing(false)} />
      </>
    );

  const facts: { label: string; value: ReactNode }[] = [
    { label: "Branches", value: byBranch(data.lines).length },
    { label: "Lines", value: data.lineCount },
    { label: "Quantity", value: qtyText(data.totalQtyMilli) },
    { label: "Planned by", value: data.createdBy.name },
    ...(data.releasedAt
      ? [
          {
            label: "Released",
            value: `${formatDateTime(data.releasedAt)} by ${data.releasedBy?.name ?? "someone"}`,
          },
        ]
      : []),
  ];
  const act = (action: "release" | "cancel") =>
    mutation.mutate(
      { method: "post", path: `/allocation-plans/${data.id}/${action}`, body: {} },
      {
        onSuccess: (saved) => {
          setConfirm(null);
          setShortages([]);
          toast.success(
            action === "release"
              ? `Released: ${byBranch(saved.lines).length} transfers made`
              : "Plan cancelled",
          );
        },
        onError: (failure) => {
          const short =
            failure instanceof ApiError ? shortagesOf(failure.rule, failure.details) : [];
          setShortages(short);
          if (short.length > 0) setConfirm(null);
          else toast.error(errorMessage(failure));
        },
      },
    );
  return (
    <>
      {shortages.length > 0 ? (
        <div className="pb-4">
          <ShortageAlert plan={data} shortages={shortages} />
        </div>
      ) : null}
      <DocumentPage
        title={title}
        breadcrumbs={[...crumbs, { label: formatDateTime(data.createdAt) }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={facts}
        primaryAction={
          write ? (
            <Button onClick={() => setConfirm("release")}>
              <Send aria-hidden />
              Release
            </Button>
          ) : undefined
        }
        actions={
          write
            ? [
                { label: "Edit", icon: Pencil, onSelect: () => setEditing(true) },
                {
                  label: "Cancel plan",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setConfirm("cancel"),
                },
              ]
            : []
        }
        tabs={[
          { value: "branches", label: "By branch", content: <BranchesTab plan={data} /> },
          { value: "skus", label: "By SKU", content: <SkusTab plan={data} /> },
          ...(data.notes
            ? [
                {
                  value: "notes",
                  label: "Notes",
                  content: <p className="text-sm whitespace-pre-line">{data.notes}</p>,
                },
              ]
            : []),
        ]}
        timeline={{ entityType: "allocation_plan", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirm === "release"}
        onOpenChange={(open) => setConfirm(open ? "release" : null)}
        title="Release this plan?"
        description={`Makes one transfer from ${data.sourceBranch.name} to each of the ${byBranch(data.lines).length} branches. The plan cannot be changed afterwards.`}
        confirmLabel="Release"
        pending={mutation.isPending}
        onConfirm={() => act("release")}
      />
      <ConfirmDialog
        open={confirm === "cancel"}
        onOpenChange={(open) => setConfirm(open ? "cancel" : null)}
        title="Cancel this plan?"
        description="Nothing is sent. The plan stays on record as cancelled."
        confirmLabel="Cancel plan"
        destructive
        pending={mutation.isPending}
        onConfirm={() => act("cancel")}
      />
    </>
  );
}
