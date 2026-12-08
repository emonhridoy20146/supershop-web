"use client";

import {
  ORDER_PROPOSAL_STATUSES,
  paisa,
  uuidv7,
  type OrderProposalDetailDto,
  type OrderProposalDto,
  type SupplierListItemDto,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { ListChecks, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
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
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { purchasingKeys } from "./api";
import { PROPOSAL_STATUS_STYLE, proposalHref } from "./proposal-model";

/** PUR-14 (D-193): the buyer workbench — proposals reviewed by exception. */

export const proposalKeys = {
  all: ["purchasing", "proposals"] as const,
  list: (query: unknown) => ["purchasing", "proposals", "list", query] as const,
  one: (id: string) => ["purchasing", "proposals", "one", id] as const,
};

/** A write on a proposal; refreshes proposals and purchase orders. */
export function useProposalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body: unknown }) =>
      api.post<OrderProposalDetailDto>(input.path, input.body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: purchasingKeys.all }),
  });
}

/** How many suppliers the picker offers per search. */
const SUPPLIER_RESULTS = 20;

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: SUPPLIER_RESULTS },
    })
  ).data.map((supplier) => ({ id: supplier.id, name: supplier.name }));

function ReviewCount({ proposal }: { proposal: OrderProposalDto }) {
  if (proposal.status !== "open" || proposal.exceptionCount === 0)
    return <span className="text-muted-foreground">{proposal.exceptionCount} flagged</span>;
  if (proposal.pendingCount === 0)
    return <span>{proposal.exceptionCount} flagged, all decided</span>;
  return (
    <span className="font-medium text-warning-strong">
      {proposal.pendingCount} of {proposal.exceptionCount} to decide
    </span>
  );
}

const columns: ColumnDef<OrderProposalDto>[] = [
  {
    id: "created",
    header: "Proposed",
    cell: ({ row }) => (
      <Link href={proposalHref(row.original.id)} className="font-medium underline">
        {formatDateTime(row.original.createdAt)}
      </Link>
    ),
    meta: { label: "Proposed", sortField: "createdAt", csv: (entry) => entry.createdAt },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.name,
    meta: { label: "Branch", csv: (entry) => entry.branch.name },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => row.original.supplier?.name ?? "Every supplier",
    meta: { label: "Supplier", csv: (entry) => entry.supplier?.name ?? "" },
  },
  {
    id: "lines",
    header: "Lines",
    cell: ({ row }) => row.original.lineCount,
    meta: { label: "Lines", align: "right", csv: (entry) => entry.lineCount },
  },
  {
    id: "review",
    header: "Review",
    cell: ({ row }) => <ReviewCount proposal={row.original} />,
    meta: { label: "Review", csv: (entry) => `${entry.pendingCount}/${entry.exceptionCount}` },
  },
  {
    id: "cost",
    header: "Estimated cost",
    cell: ({ row }) => <Money value={paisa(row.original.estimatedCostPaisa)} />,
    meta: {
      label: "Estimated cost",
      align: "right",
      lowPriority: true,
      csv: (entry) => String(entry.estimatedCostPaisa),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => {
      const style = PROPOSAL_STATUS_STYLE[row.original.status];
      return <StatusBadge status={style.status} label={style.label} />;
    },
    meta: { label: "Status", csv: (entry) => PROPOSAL_STATUS_STYLE[entry.status].label },
  },
];

export function OrderProposalsList() {
  const { can } = useSession();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const screen = useListScreen<OrderProposalDto>({
    screen: "purchasing.proposals",
    path: "/order-proposals",
    queryKey: (query) => proposalKeys.list(query),
    sort: "-createdAt",
    filters: { status: "open" },
  });
  const { state, update } = screen;
  const add = can("po.create") ? (
    <Button onClick={() => setCreating(true)}>
      <Sparkles aria-hidden />
      Propose orders
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Buyer workbench"
        description="Order proposals from sales, forecasts, safety stock and shelf life. Lines without an exception go through; you decide only the flagged ones."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(proposalHref(entry.id))}
        caption="Order proposals"
        exportName="order-proposals"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  ...ORDER_PROPOSAL_STATUSES.map((status) => ({
                    value: status,
                    label: PROPOSAL_STATUS_STYLE[status].label,
                  })),
                  { value: "", label: "Any status" },
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => {
          const style = PROPOSAL_STATUS_STYLE[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-medium">{formatDateTime(entry.createdAt)}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm text-muted-foreground">
                {entry.branch.name} · {entry.supplier?.name ?? "Every supplier"} · {entry.lineCount}{" "}
                lines
              </span>
              <span className="flex flex-wrap gap-x-2 text-sm">
                <ReviewCount proposal={entry} />
                <span>
                  · <Money value={paisa(entry.estimatedCostPaisa)} />
                </span>
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={ListChecks}
            title={screen.filtered ? "No proposals match" : "No proposals yet"}
            description={
              screen.filtered
                ? "Try another status, or clear the filter."
                : "Propose orders for a branch: what needs ordering is worked out from stock, sales and forecasts, and only the unusual lines wait for you."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          {creating ? <NewProposalForm onClose={() => setCreating(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function NewProposalForm({ onClose }: { onClose: () => void }) {
  const { me, activeBranch } = useSession();
  const router = useRouter();
  const mutation = useProposalMutation();
  const [id] = useState(uuidv7);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me.branches[0]?.id ?? "");
  const [supplier, setSupplier] = useState<{ id: string; name: string } | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            path: "/order-proposals",
            body: { id, branchId, ...(supplier ? { supplierId: supplier.id } : {}) },
          },
          {
            onSuccess: (proposal) => {
              toast.success(
                `${proposal.lineCount} lines proposed, ${proposal.pendingCount} to decide`,
              );
              onClose();
              router.push(proposalHref(proposal.id));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Propose orders</DialogTitle>
        <DialogDescription>
          Works out what the branch needs from stock, sales or forecast, safety stock and shelf
          life, and flags the lines that need a buyer.
        </DialogDescription>
      </DialogHeader>
      <Field id="proposal-branch" label="Branch" required>
        <SelectControl
          id="proposal-branch"
          value={branchId}
          onChange={setBranchId}
          placeholder="Choose the branch"
          options={me.branches.map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
        />
      </Field>
      <Field id="proposal-supplier" label="Supplier" hint="Optional: only this supplier's items">
        <EntityPicker
          id="proposal-supplier"
          value={supplier}
          onChange={setSupplier}
          search={searchSuppliers}
          getKey={(value) => value.id}
          renderOption={(value) => value.name}
          renderValue={(value) => value.name}
          placeholder="Every supplier"
          queryKey={["proposal-supplier"]}
        />
      </Field>
      <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={mutation.isPending || branchId === ""}
          aria-busy={mutation.isPending}
        >
          {mutation.isPending ? "Working it out…" : "Propose"}
        </Button>
      </DialogFooter>
    </form>
  );
}
