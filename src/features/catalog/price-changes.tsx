"use client";

import { paisa, PRICE_CHANGE_STATUSES, type PriceChangeDto } from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, History, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { mayApproveOwn, SELF_APPROVAL_NOTE } from "@/features/workflow/self-approval";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  canCancel,
  canDecide,
  changeNote,
  emptyPriceText,
  isOwnWaiting,
  PRICE_STATUS,
  PRICE_STATUS_LABEL,
  whereOf,
} from "./price-change-model";

/**
 * PRC-01, AUTH-16 (D-188): every selling-price change across the catalogue, and the queue where
 * a second person approves or rejects the ones that wait.
 */

const LIST_KEY = ["price-changes"] as const;

type Action = "approve" | "reject" | "cancel";

/** Approve, reject or cancel one change; every list and product page showing it refreshes. */
export function usePriceChangeAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; action: Action; reason?: string }) =>
      api.post<PriceChangeDto>(
        `/price-changes/${input.id}/${input.action}`,
        input.action === "reject" ? { reason: input.reason } : undefined,
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: LIST_KEY }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
      ]);
    },
  });
}

function Price({ value, base }: { value: number | null; base: string }) {
  return value === null ? <span>{base}</span> : <Money value={paisa(value)} />;
}

/** The price before the change; a base change not applied yet has none recorded. */
function OldPrice({ change }: { change: PriceChangeDto }) {
  return <Price value={change.oldPricePaisa} base={emptyPriceText(change)} />;
}

/**
 * The buttons a change offers the signed-in person: approve and reject for a checker, cancel for
 * whoever may change prices. The dialogs come with them.
 */
export function PriceChangeActions({
  change,
  compact = false,
}: {
  change: PriceChangeDto;
  compact?: boolean;
}) {
  const { can, me } = useSession();
  const action = usePriceChangeAction();
  const [confirming, setConfirming] = useState<Action | null>(null);
  const userId = me.user.id;
  const decide = can("product.price.approve") && canDecide(change, userId);
  // D-272: the owner may approve (never reject) a change they asked for; cancel stays.
  const ownApprove =
    can("product.price.approve") && isOwnWaiting(change, userId) && mayApproveOwn(me);
  const cancel = can("product.price.update") && canCancel(change);
  if (!decide && !ownApprove && !cancel) return null;
  const label = `${change.variant.name}, ${whereOf(change)}`;
  const run = (kind: Action, reason?: string) =>
    action.mutate(
      { id: change.id, action: kind, ...(reason ? { reason } : {}) },
      {
        onSuccess: (result) => {
          toast.success(
            kind === "approve"
              ? result.status === "applied"
                ? "Approved; the new price is in force"
                : "Approved; it applies at its time"
              : kind === "reject"
                ? "Price change rejected"
                : "Price change cancelled",
          );
          setConfirming(null);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  const size = compact ? "sm" : "default";
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {decide || ownApprove ? (
        <Button
          size={size}
          onClick={() => setConfirming("approve")}
          disabled={action.isPending}
          aria-label={`Approve ${label}`}
        >
          <Check aria-hidden />
          Approve
        </Button>
      ) : null}
      {decide ? (
        <>
          <Button
            size={size}
            variant="outline"
            onClick={() => setConfirming("reject")}
            disabled={action.isPending}
            aria-label={`Reject ${label}`}
          >
            <X aria-hidden />
            Reject
          </Button>
        </>
      ) : null}
      {cancel && !decide ? (
        <Button
          size={size}
          variant="ghost"
          onClick={() => setConfirming("cancel")}
          disabled={action.isPending}
          aria-label={`Cancel ${label}`}
        >
          <X aria-hidden />
          Cancel
        </Button>
      ) : null}
      <ConfirmDialog
        open={confirming === "approve"}
        onOpenChange={(open) => setConfirming(open ? "approve" : null)}
        title="Approve this price change?"
        description={
          <>
            {change.variant.name} ({whereOf(change)}) goes{" "}
            {change.oldPricePaisa === null && !change.branch && !change.priceGroup ? null : (
              <>
                from <Price value={change.oldPricePaisa} base="the base price" />{" "}
              </>
            )}
            to <Price value={change.newPricePaisa} base="the base price" /> from{" "}
            {formatDateTime(change.effectiveAt)}, or at once if that time has passed.
            {ownApprove ? ` ${SELF_APPROVAL_NOTE}` : null}
          </>
        }
        confirmLabel="Approve"
        pending={action.isPending}
        onConfirm={() => run("approve")}
      />
      <ConfirmDialog
        open={confirming === "reject"}
        onOpenChange={(open) => setConfirming(open ? "reject" : null)}
        title="Reject this price change?"
        description="The price stays as it is. The person who asked sees your reason."
        confirmLabel="Reject"
        destructive
        requireReason
        pending={action.isPending}
        onConfirm={(reason) => run("reject", reason)}
      />
      <ConfirmDialog
        open={confirming === "cancel"}
        onOpenChange={(open) => setConfirming(open ? "cancel" : null)}
        title="Cancel this price change?"
        description="The current price stays. The cancelled change remains in the history."
        confirmLabel="Cancel price change"
        destructive
        pending={action.isPending}
        onConfirm={() => run("cancel")}
      />
    </div>
  );
}

function ChangeStatus({ change }: { change: PriceChangeDto }) {
  return (
    <StatusBadge status={PRICE_STATUS[change.status]} label={PRICE_STATUS_LABEL[change.status]} />
  );
}

function Product({ change }: { change: PriceChangeDto }) {
  return (
    <span className="flex min-w-44 flex-col">
      <Link
        href={`/products/${change.variant.productId}?tab=prices`}
        className="font-medium underline-offset-4 hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        {change.variant.name}
      </Link>
      <span className="font-mono text-xs text-muted-foreground">{change.variant.sku}</span>
    </span>
  );
}

const columns: ColumnDef<PriceChangeDto>[] = [
  {
    id: "product",
    header: "Item",
    cell: ({ row }) => <Product change={row.original} />,
    meta: { label: "Item", csv: (change) => `${change.variant.sku} ${change.variant.name}` },
  },
  {
    id: "where",
    header: "Where",
    cell: ({ row }) => whereOf(row.original),
    meta: { label: "Where", csv: (change) => whereOf(change) },
  },
  {
    id: "from",
    header: "From",
    cell: ({ row }) => <OldPrice change={row.original} />,
    meta: {
      label: "From",
      align: "right",
      csv: (change) => (change.oldPricePaisa === null ? "" : String(change.oldPricePaisa)),
    },
  },
  {
    id: "to",
    header: "To",
    cell: ({ row }) => (
      <span className="font-medium">
        <Price value={row.original.newPricePaisa} base="Base" />
      </span>
    ),
    meta: {
      label: "To",
      align: "right",
      csv: (change) => (change.newPricePaisa === null ? "" : String(change.newPricePaisa)),
    },
  },
  {
    id: "effectiveAt",
    header: "From when",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDateTime(row.original.effectiveAt)}
      </span>
    ),
    meta: { label: "From when", sortField: "effectiveAt", csv: (change) => change.effectiveAt },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <span className="flex flex-col items-start gap-1">
        <ChangeStatus change={row.original} />
        <span className="text-xs text-muted-foreground">{changeNote(row.original)}</span>
      </span>
    ),
    meta: { label: "Status", csv: (change) => PRICE_STATUS_LABEL[change.status] },
  },
  {
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => <PriceChangeActions change={row.original} compact />,
    meta: { label: "Actions" },
  },
];

export function PriceChangesList() {
  const { can, me, activeBranch } = useSession();
  const screen = useListScreen<PriceChangeDto>({
    screen: "products.price-changes",
    path: "/price-changes",
    queryKey: (query) => [...LIST_KEY, "list", query],
    sort: "-effectiveAt",
    filters: { status: "", branchId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const waitingOnly = state.filters.status === "pending_approval";
  const rows = screen.tableProps.rows ?? [];
  const ownWaiting = waitingOnly && rows.some((change) => isOwnWaiting(change, me.user.id));
  return (
    <>
      <PageHeader
        title="Price changes"
        description="Every selling-price change: who asked, who approved, and when it takes effect. A change waits until someone else approves it."
      />
      <div className="flex flex-col gap-4">
        {ownWaiting ? (
          <Alert title="Your own requests are here too">
            Someone else approves them; you can cancel one while it waits.
          </Alert>
        ) : null}
        <DataTable
          {...screen.tableProps}
          columns={columns}
          getRowId={(change) => change.id}
          caption="Price changes"
          exportName="price-changes"
          toolbar={
            <FilterBar
              dateRange={{
                from: state.filters.from ?? "",
                to: state.filters.to ?? "",
                onChange: ({ from, to }) => update({ from, to }),
              }}
              filters={[
                {
                  key: "status",
                  label: "Status",
                  value: state.filters.status ?? "",
                  options: [
                    { value: "", label: "Any status" },
                    ...PRICE_CHANGE_STATUSES.map((value) => ({
                      value,
                      label: PRICE_STATUS_LABEL[value],
                    })),
                  ],
                  onChange: (status) => update({ status }),
                },
                {
                  key: "branchId",
                  label: "Where",
                  value: state.filters.branchId ?? "",
                  options: [
                    { value: "", label: "Anywhere" },
                    { value: "base", label: "Base prices" },
                    ...(activeBranch
                      ? [{ value: activeBranch.id, label: `${activeBranch.code} prices` }]
                      : []),
                  ],
                  onChange: (branchId) => update({ branchId }),
                },
              ]}
              activeCount={screen.activeCount}
              onClear={screen.clearFilters}
              extra={screen.savedViews}
            />
          }
          renderCard={(change) => (
            <div className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <Product change={change} />
                <ChangeStatus change={change} />
              </div>
              <span className="text-sm">
                <OldPrice change={change} /> →{" "}
                <span className="font-medium">
                  <Price value={change.newPricePaisa} base="Base" />
                </span>{" "}
                · {whereOf(change)}
              </span>
              <span className="text-sm text-muted-foreground">
                {formatDateTime(change.effectiveAt)}
                {changeNote(change) ? ` · ${changeNote(change)}` : ""}
              </span>
              <PriceChangeActions change={change} compact />
            </div>
          )}
          empty={
            <EmptyState
              icon={History}
              title={
                waitingOnly
                  ? "Nothing waits for approval"
                  : screen.filtered
                    ? "No price changes match"
                    : "No price changes yet"
              }
              description={
                waitingOnly
                  ? can("product.price.approve")
                    ? "Every requested price change has been decided."
                    : "No price change is waiting for someone to approve it."
                  : screen.filtered
                    ? "Try another status, place or date, or clear the filters."
                    : "Price changes from products, bulk edit, imports and markdowns appear here."
              }
            />
          }
        />
      </div>
    </>
  );
}
