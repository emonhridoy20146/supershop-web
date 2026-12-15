"use client";

import {
  addPaisa,
  paisa,
  PAYMENT_METHOD_LABELS,
  type MfsPaymentDto,
  type MfsVerifyMethod,
  type Paisa,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCheck, Smartphone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { cashAccountLabel, cashKeys, useCashAccounts, useCashMutation } from "./api";

const METHOD_LABEL = (method: MfsVerifyMethod) =>
  method === "bangla_qr" ? "Bangla QR" : PAYMENT_METHOD_LABELS[method];

/** The chosen takings: how many, their total, and whether they are of one branch (one call each). */
export function selectionSummary(rows: readonly MfsPaymentDto[]) {
  const branches = new Set(rows.map((row) => row.branch.id));
  return {
    count: rows.length,
    totalPaisa: addPaisa(...rows.map((row) => paisa(row.amountPaisa))) as Paisa,
    oneBranch: branches.size <= 1,
    branchId: rows[0]?.branch.id ?? null,
  };
}

function documentHref(row: MfsPaymentDto): string {
  return row.source === "sale"
    ? `/sales/${row.documentId}`
    : `/credit/collections/${row.documentId}`;
}

/**
 * PAY-05: bKash, Nagad, Rocket and Bangla QR takings checked against the wallet statement. Ticking
 * them and naming the wallet moves the money from "MFS and QR receipts" into that wallet.
 */
export function WalletTakings() {
  const { can, activeBranch } = useSession();
  const mutation = useCashMutation();
  const wallets = useCashAccounts({ type: "mfs" });
  const [selected, setSelected] = useState<Record<string, MfsPaymentDto>>({});
  const [walletId, setWalletId] = useState("");
  const screen = useListScreen<MfsPaymentDto>({
    screen: "cash.wallet",
    path: "/mfs-payments",
    queryKey: (query) => [...cashKeys.all, "mfs", { ...query, branch: activeBranch?.id ?? null }],
    sort: "-at",
    filters: { status: "unverified", method: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const mayVerify = can("mfs.verify");
  const rows = screen.result.data?.data ?? [];
  const chosen = Object.values(selected);
  const summary = selectionSummary(chosen);
  const pageUnverified = rows.filter((row) => !row.verifiedAt);
  const allOnPage =
    pageUnverified.length > 0 && pageUnverified.every((row) => selected[row.key] !== undefined);

  const toggle = (row: MfsPaymentDto, on: boolean) =>
    setSelected((current) => {
      const next = { ...current };
      if (on) next[row.key] = row;
      else delete next[row.key];
      return next;
    });

  const verify = () => {
    if (!walletId) return toast.error("Choose the wallet the money reached");
    if (!summary.oneBranch) return toast.error("Verify one branch's takings at a time");
    mutation.mutate(
      {
        method: "post",
        path: "/mfs-payments/verify",
        body: { cashAccountId: walletId, keys: chosen.map((row) => row.key) },
      },
      {
        onSuccess: () => {
          toast.success(`${summary.count} payment${summary.count === 1 ? "" : "s"} verified`);
          setSelected({});
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  const columns: ColumnDef<MfsPaymentDto>[] = [
    ...(mayVerify
      ? [
          {
            id: "select",
            header: () => (
              <Checkbox
                aria-label="Choose every unverified payment on this page"
                checked={allOnPage}
                disabled={pageUnverified.length === 0}
                onCheckedChange={(checked) => {
                  for (const row of pageUnverified) toggle(row, checked === true);
                }}
              />
            ),
            cell: ({ row }: { row: { original: MfsPaymentDto } }) =>
              row.original.verifiedAt ? null : (
                <Checkbox
                  aria-label={`Choose ${METHOD_LABEL(row.original.method)} ${row.original.reference ?? ""}`}
                  checked={selected[row.original.key] !== undefined}
                  onCheckedChange={(checked) => toggle(row.original, checked === true)}
                />
              ),
            meta: { label: "Choose", csv: () => "" },
          } satisfies ColumnDef<MfsPaymentDto>,
        ]
      : []),
    {
      id: "at",
      header: "When",
      cell: ({ row }) => (
        <span className="whitespace-nowrap">{formatDateTime(row.original.at)}</span>
      ),
      meta: { label: "When", sortField: "at", csv: (row) => row.at },
    },
    {
      id: "method",
      header: "Method",
      cell: ({ row }) => METHOD_LABEL(row.original.method),
      meta: { label: "Method", csv: (row) => row.method },
    },
    {
      id: "reference",
      header: "Transaction ID",
      cell: ({ row }) => <span className="font-mono">{row.original.reference ?? "—"}</span>,
      meta: { label: "Transaction ID", csv: (row) => row.reference ?? "" },
    },
    {
      id: "document",
      header: "For",
      cell: ({ row }) => (
        <Link href={documentHref(row.original)} className="font-mono hover:underline">
          {row.original.documentNumber ?? (row.original.source === "sale" ? "Sale" : "Collection")}
        </Link>
      ),
      meta: {
        label: "For",
        lowPriority: true,
        csv: (row) => row.documentNumber ?? row.source,
      },
    },
    {
      id: "amount",
      header: "Amount",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: {
        label: "Amount",
        align: "right",
        sortField: "amountPaisa",
        csv: (row) => row.amountPaisa,
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) =>
        row.original.verifiedAt ? (
          <Badge tone="success">Verified</Badge>
        ) : (
          <Badge tone="warning">To verify</Badge>
        ),
      meta: { label: "Status", csv: (row) => (row.verifiedAt ? "verified" : "unverified") },
    },
  ];

  return (
    <>
      <PageHeader
        title="Wallet takings"
        description="bKash, Nagad, Rocket and Bangla QR payments taken at the counters and collections. Tick the ones you find on the wallet statement and say which wallet they reached."
      />
      <div className="flex flex-col gap-4">
        {mayVerify && summary.count > 0 ? (
          <div
            role="region"
            aria-label="Verify the chosen payments"
            className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-end"
          >
            <p className="flex-1 text-sm">
              <strong>{summary.count}</strong> chosen ·{" "}
              <Money value={summary.totalPaisa} className="font-semibold" />
              {summary.oneBranch ? null : (
                <span className="block text-destructive-strong">
                  They are from more than one branch: verify one branch at a time.
                </span>
              )}
            </p>
            <div className="flex flex-col gap-1.5 sm:w-72">
              <label htmlFor="wallet-account" className="text-sm font-medium">
                Reached the wallet
              </label>
              <SelectControl
                id="wallet-account"
                value={walletId}
                onChange={setWalletId}
                placeholder={wallets.isPending ? "Loading…" : "Choose a wallet"}
                options={(wallets.data ?? [])
                  .filter(
                    (account) => account.branch === null || account.branch.id === summary.branchId,
                  )
                  .map((account) => ({ value: account.id, label: cashAccountLabel(account) }))}
              />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setSelected({})}>
                Clear
              </Button>
              <Button
                onClick={verify}
                disabled={mutation.isPending || !summary.oneBranch}
                aria-busy={mutation.isPending}
              >
                <CheckCheck aria-hidden />
                Verify
              </Button>
            </div>
          </div>
        ) : null}
        {mayVerify && wallets.data && wallets.data.length === 0 ? (
          <Alert tone="info" title="No wallet account yet">
            Add the shop&apos;s bKash, Nagad or Rocket wallet under{" "}
            <Link href="/cash/accounts" className="underline">
              Accounts
            </Link>{" "}
            to verify takings into it.
          </Alert>
        ) : null}
        <DataTable
          {...screen.tableProps}
          columns={columns}
          getRowId={(row) => row.key}
          caption="Wallet takings"
          exportName="wallet-takings"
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
                  value: state.filters.status ?? "unverified",
                  options: [
                    { value: "unverified", label: "To verify" },
                    { value: "verified", label: "Verified" },
                    { value: "all", label: "Any status" },
                  ],
                  onChange: (status) => update({ status }),
                },
                {
                  key: "method",
                  label: "Method",
                  value: state.filters.method || "any",
                  options: [
                    { value: "any", label: "Every method" },
                    { value: "bkash", label: "bKash" },
                    { value: "nagad", label: "Nagad" },
                    { value: "rocket", label: "Rocket" },
                    { value: "bangla_qr", label: "Bangla QR" },
                  ],
                  onChange: (value) => update({ method: value === "any" ? "" : value }),
                },
              ]}
              activeCount={screen.activeCount}
              onClear={screen.clearFilters}
              extra={screen.savedViews}
            />
          }
          renderCard={(row) => (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="flex items-center gap-2">
                  {mayVerify && !row.verifiedAt ? (
                    <Checkbox
                      aria-label={`Choose ${METHOD_LABEL(row.method)} ${row.reference ?? ""}`}
                      checked={selected[row.key] !== undefined}
                      onCheckedChange={(checked) => toggle(row, checked === true)}
                    />
                  ) : null}
                  <span className="font-medium">{METHOD_LABEL(row.method)}</span>
                </span>
                <Money value={paisa(row.amountPaisa)} className="font-medium" />
              </div>
              <span className="font-mono text-sm">{row.reference ?? "—"}</span>
              <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
                <span>{formatDateTime(row.at)}</span>
                {row.verifiedAt ? (
                  <Badge tone="success">Verified</Badge>
                ) : (
                  <Badge tone="warning">To verify</Badge>
                )}
              </span>
            </div>
          )}
          empty={
            <EmptyState
              icon={Smartphone}
              title={screen.filtered ? "Nothing matches" : "Nothing to verify"}
              description={
                screen.filtered
                  ? "Try other filters or clear them."
                  : "Every wallet and QR payment so far has been matched to its statement."
              }
            />
          }
        />
      </div>
    </>
  );
}
