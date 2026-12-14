"use client";

import { AUDIT_ENTITY_TYPES, type SelfApprovalDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { UserCheck } from "lucide-react";
import Link from "next/link";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { workflowKeys } from "./api";

/** The newest this many are shown; the audit log holds every one. */
const SHOWN = 50;

const entityLabels = AUDIT_ENTITY_TYPES as Readonly<Record<string, string>>;

/** Documents the owner may approve themselves (D-272), and where each one's page is. */
const DOCUMENT_LINKS: Readonly<Record<string, (id: string) => string>> = {
  purchase_order: (id) => `/purchasing/orders/${id}`,
  adjustment: (id) => `/inventory/adjustments/${id}`,
  destruction: (id) => `/inventory/destructions/${id}`,
  stock_count: (id) => `/inventory/counts/${id}`,
  payroll_run: (id) => `/hr/payroll/${id}`,
  final_settlement: (id) => `/hr/settlements/${id}`,
  payment_batch: (id) => `/purchasing/payment-batches/${id}`,
  supplier_price_list: (id) => `/purchasing/price-lists/${id}`,
  approval_request: (id) => `/approvals/requests/${id}`,
  requisition: (id) => `/purchasing/requisitions/${id}`,
  price_change: () => "/products/price-changes",
};

/**
 * D-272: the owner's approvals of documents they created, kept reviewable next to the duty
 * conflicts. Each one is also in the audit log as "owner self-approval".
 */
export function SelfApprovals() {
  const list = useQuery({
    queryKey: workflowKeys.list("self-approvals", { pageSize: SHOWN }),
    queryFn: () =>
      api.getPage<SelfApprovalDto[]>("/approvals/self-approvals", {
        query: { pageSize: SHOWN },
      }),
  });
  const rows = list.data?.data ?? [];
  const total = list.data?.meta?.total ?? rows.length;
  return (
    <section aria-labelledby="self-approvals-title" className="mt-8 flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="self-approvals-title" className="text-lg font-semibold">
          Self-approvals
        </h2>
        <p className="text-sm text-muted-foreground">
          Documents and POS approvals given by the person who made them: the owner (“Owner may
          approve own documents”), staff in small-team mode, or a cashier approving their own sale
          with their own PIN. Turn small-team mode off under Settings → Operating rules → Security
          when every approval should need a second person again.
          {total > SHOWN ? ` The newest ${String(SHOWN)} of ${String(total)} are shown.` : ""}
        </p>
      </div>
      {list.isPending ? <PageSkeleton /> : null}
      {list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
      {list.isSuccess && rows.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title="No self-approvals"
          description="Every approval so far was given by someone other than the document's maker."
        />
      ) : null}
      {rows.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <caption className="sr-only">Self-approvals</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>When</TableHead>
                <TableHead>Who</TableHead>
                <TableHead>Document</TableHead>
                <TableHead>Branch</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const label = entityLabels[row.entityType] ?? row.entityType;
                const href = row.entityId ? DOCUMENT_LINKS[row.entityType]?.(row.entityId) : null;
                return (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatDateTime(row.at)}
                    </TableCell>
                    <TableCell>{row.user.name}</TableCell>
                    <TableCell>
                      {href ? (
                        <Link href={href} className="font-medium hover:underline">
                          {label}
                        </Link>
                      ) : (
                        label
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.branch?.code ?? "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </section>
  );
}
