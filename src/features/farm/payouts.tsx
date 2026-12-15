"use client";

import {
  formatBdPhone,
  MFS_PROVIDER_LABELS,
  paisa,
  uuidv7,
  type FarmPayoutDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Download, HandCoins } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { downloadText } from "@/components/data-table/csv";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { DocumentPage } from "@/components/document-page";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useCashAccounts } from "@/features/cash/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  farmKeys,
  farmerRoute,
  payoutRoute,
  useFarmMutation,
  usePayout,
  useUnpaidCollections,
} from "./api";
import { disbursementCsv, payoutGroups } from "./model";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const columns: ColumnDef<FarmPayoutDto>[] = [
  {
    id: "paidOn",
    header: "Paid on",
    cell: ({ row }) => (
      <Link
        href={payoutRoute(row.original.id)}
        className="whitespace-nowrap font-medium tabular-nums hover:underline"
      >
        {formatDate(row.original.paidOn)}
      </Link>
    ),
    meta: { label: "Paid on", sortField: "paidOn", csv: (row) => row.paidOn },
  },
  {
    id: "reference",
    header: "Batch reference",
    cell: ({ row }) => <span className="font-mono">{row.original.reference}</span>,
    meta: { label: "Batch reference", csv: (row) => row.reference },
  },
  {
    id: "centre",
    header: "Centre",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Centre", csv: (row) => row.branch.code },
  },
  {
    id: "farmers",
    header: "Farmers",
    cell: ({ row }) => row.original.farmers.length,
    meta: { label: "Farmers", align: "right", csv: (row) => row.farmers.length },
  },
  {
    id: "total",
    header: "Total",
    cell: ({ row }) => <Money value={paisa(row.original.totalPaisa)} />,
    meta: { label: "Total", align: "right", csv: (row) => row.totalPaisa / 100 },
  },
  {
    id: "by",
    header: "By",
    cell: ({ row }) => row.original.createdBy?.name ?? "—",
    meta: { label: "By", lowPriority: true, csv: (row) => row.createdBy?.name ?? "" },
  },
];

/** PUR-13: every bulk payment to farmers' wallets, to match against the wallet statement. */
export function FarmPayoutsList() {
  const router = useRouter();
  const { me } = useSession();
  const screen = useListScreen<FarmPayoutDto>({
    screen: "farm.payouts",
    path: "/farm-payouts",
    queryKey: (query) => [...farmKeys.all, "payouts", query],
    sort: "-paidOn",
    filters: { branchId: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const pay = (
    <Button asChild>
      <Link href="/purchasing/farm/payouts/new">
        <HandCoins aria-hidden />
        Pay farmers
      </Link>
    </Button>
  );
  return (
    <>
      <PageHeader
        title="Farm payouts"
        description="Bulk payments to farmers' mobile wallets. Match each batch reference against the wallet provider's statement."
        primaryAction={pay}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(payoutRoute(row.id))}
        caption="Farm payouts"
        exportName="farm-payouts"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "branchId",
                label: "Centre",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every centre" },
                  ...(me?.branches ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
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
              <span className="font-mono font-medium">{row.reference}</span>
              <Money value={paisa(row.totalPaisa)} />
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(row.paidOn)} · {row.branch.code} · {row.farmers.length} farmer
              {row.farmers.length === 1 ? "" : "s"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={HandCoins}
            title={screen.filtered ? "No payouts match" : "No farmers paid yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Pay a centre's unpaid collections to the farmers' wallets in one batch."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                pay
              )
            }
          />
        }
      />
    </>
  );
}

/** PUR-13: pays a centre's unpaid collections to each farmer's mobile wallet in one batch. */
export function FarmPayoutNew() {
  const router = useRouter();
  const { me, activeBranch } = useSession();
  const mutation = useFarmMutation<FarmPayoutDto>();
  const [id] = useState(uuidv7);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me?.branches[0]?.id ?? "");
  const [accountId, setAccountId] = useState("");
  const [reference, setReference] = useState("");
  /** Collections left out of this payout (all are in by default). */
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  const unpaid = useUnpaidCollections(branchId);
  const accounts = useCashAccounts({
    type: "mfs",
    status: "active",
    branchId: branchId || undefined,
  });
  const chosen = (unpaid.data ?? []).filter((collection) => !skipped.has(collection.id));
  const groups = payoutGroups(chosen);
  const crumbs = [{ label: "Farm payouts", href: "/purchasing/farm/payouts" }];
  return (
    <>
      <PageHeader
        title="Pay farmers"
        description="One bulk payment from the centre's mobile-wallet account: each farmer gets what their chosen collections are worth, booked as a supplier payment."
        breadcrumbs={[...crumbs, { label: "Pay farmers" }]}
      />
      <FormLayout
        dirty={chosen.length > 0}
        pending={mutation.isPending}
        submitLabel="Pay farmers"
        onCancel={() => router.push("/purchasing/farm")}
        error={<FormError message={problem} />}
        onSubmit={(event) => {
          event.preventDefault();
          if (!branchId) return setProblem("Choose the collection centre");
          if (!accountId) return setProblem("Choose the wallet account the money leaves from");
          if (chosen.length === 0) return setProblem("Choose at least one collection");
          if (reference.trim() === "")
            return setProblem("Enter the bulk payment's batch reference");
          setProblem(null);
          mutation.mutate(
            {
              method: "post",
              path: "/farm-payouts",
              body: {
                id,
                branchId,
                cashAccountId: accountId,
                collectionIds: chosen.map((collection) => collection.id),
                reference: reference.trim(),
              },
            },
            {
              onSuccess: (payout) => {
                toast.success(
                  `${payout.farmers.length} farmer${payout.farmers.length === 1 ? "" : "s"} paid`,
                );
                router.push(payoutRoute(payout.id));
              },
              onError: (failure) =>
                setProblem(
                  failure instanceof ApiError &&
                    failure.rule === "PAYMENT_ACCOUNT_INVALID" &&
                    failure.message.includes("wallet on record")
                    ? "Some farmers have no mobile wallet on record; add it on their page first."
                    : errorMessage(failure),
                ),
            },
          );
        }}
      >
        <FormSection title="From">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="payout-centre" label="Collection centre" required>
              <SelectControl
                id="payout-centre"
                value={branchId}
                onChange={(value) => {
                  setBranchId(value);
                  setAccountId("");
                  setSkipped(new Set());
                }}
                placeholder="Centre"
                options={(me?.branches ?? []).map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                }))}
              />
            </Field>
            <Field id="payout-account" label="Paid from" required hint="A mobile-wallet account">
              <WithQuickCreate
                entity="cashAccount"
                onCreated={(created) => setAccountId(created.id)}
              >
                <SelectControl
                  id="payout-account"
                  value={accountId}
                  onChange={setAccountId}
                  placeholder={accounts.isPending ? "Loading…" : "Choose the wallet account"}
                  options={(accounts.data ?? []).map((account) => ({
                    value: account.id,
                    label: `${account.name}${account.branch ? ` · ${account.branch.code}` : " · all branches"}`,
                  }))}
                />
              </WithQuickCreate>
            </Field>
            <Field
              id="payout-reference"
              label="Batch reference"
              required
              hint="The bulk-disbursement number from the wallet portal"
            >
              <Input
                id="payout-reference"
                value={reference}
                maxLength={80}
                onChange={(event) => setReference(event.target.value)}
              />
            </Field>
          </div>
        </FormSection>
        <FormSection title="Collections to pay">
          {!branchId ? null : unpaid.isPending ? (
            <PageSkeleton rows={3} />
          ) : unpaid.isError ? (
            <ErrorState error={unpaid.error} onRetry={() => void unpaid.refetch()} />
          ) : unpaid.data.length === 0 ? (
            <EmptyState
              icon={HandCoins}
              title="Nothing to pay"
              description="Every collection at this centre is paid."
            />
          ) : (
            <>
              <ul
                className="flex flex-col divide-y rounded-lg border"
                aria-label="Unpaid collections"
              >
                {unpaid.data.map((collection) => {
                  const checkboxId = `payout-${collection.id}`;
                  return (
                    <li key={collection.id} className="flex items-start gap-3 p-3 text-sm">
                      <Checkbox
                        id={checkboxId}
                        checked={!skipped.has(collection.id)}
                        onCheckedChange={(value) =>
                          setSkipped((current) => {
                            const next = new Set(current);
                            if (value === true) next.delete(collection.id);
                            else next.add(collection.id);
                            return next;
                          })
                        }
                      />
                      <label htmlFor={checkboxId} className="flex min-w-0 flex-1 flex-col">
                        <span className="font-medium">
                          {collection.farmer.name} · {formatDate(collection.collectedOn)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {collection.lines
                            .map((line) => `${line.variant.name} (${line.grade})`)
                            .join(", ")}
                        </span>
                      </label>
                      <Money value={paisa(collection.totalPaisa)} />
                    </li>
                  );
                })}
              </ul>
              <div className="rounded-lg border p-3 text-sm" role="status">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="text-muted-foreground">
                    {groups.farmers.length} farmer{groups.farmers.length === 1 ? "" : "s"} ·{" "}
                    {chosen.length} collection{chosen.length === 1 ? "" : "s"}
                  </span>
                  <Money value={groups.totalPaisa} className="text-base font-semibold" />
                </p>
                <ul className="mt-2 flex flex-col gap-1 text-muted-foreground">
                  {groups.farmers.map((entry) => (
                    <li key={entry.farmer.id} className="flex justify-between gap-2">
                      <span>{entry.farmer.name}</span>
                      <Money value={entry.amountPaisa} />
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </FormSection>
      </FormLayout>
    </>
  );
}

/** One payout: who was paid how much, to which wallet; the list for the wallet portal. */
export function FarmPayoutPage({ id }: { id: string }) {
  const payout = usePayout(id);
  const crumbs = [{ label: "Farm payouts", href: "/purchasing/farm/payouts" }];
  if (payout.isPending || payout.isError)
    return (
      <>
        <PageHeader title="Farm payout" breadcrumbs={crumbs} />
        {payout.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={payout.error} onRetry={() => void payout.refetch()} />
        )}
      </>
    );
  const data = payout.data;
  return (
    <DocumentPage
      title={`Farm payout ${data.reference}`}
      breadcrumbs={[...crumbs, { label: data.reference }]}
      facts={[
        { label: "Centre", value: `${data.branch.code} · ${data.branch.name}` },
        { label: "Paid on", value: formatDate(data.paidOn) },
        { label: "Farmers", value: String(data.farmers.length) },
        { label: "Total", value: <Money value={paisa(data.totalPaisa)} /> },
      ]}
      actions={[
        {
          label: "Download the list (CSV)",
          icon: Download,
          onSelect: () => downloadText(`farm-payout-${data.reference}.csv`, disbursementCsv(data)),
        },
      ]}
      tabs={[
        {
          value: "farmers",
          label: "Farmers",
          content: (
            <div className="flex flex-col gap-3">
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <caption className="sr-only">Farmers paid</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Farmer</TableHead>
                      <TableHead>Wallet</TableHead>
                      <TableHead className="text-right">Collections</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Payment</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.farmers.map((entry) => (
                      <TableRow key={entry.farmer.id}>
                        <TableCell>
                          <Link
                            href={farmerRoute(entry.farmer.id)}
                            className="flex min-w-32 flex-col hover:underline"
                          >
                            <span className="font-medium">{entry.farmer.name}</span>
                            <span className="font-mono text-xs text-muted-foreground">
                              {entry.farmer.code}
                            </span>
                          </Link>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {MFS_PROVIDER_LABELS[entry.wallet.provider]}{" "}
                          {formatBdPhone(entry.wallet.number)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {entry.collections}
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(entry.amountPaisa)} />
                        </TableCell>
                        <TableCell>
                          <Link
                            href={`/purchasing/payments/${entry.supplierPaymentId}`}
                            className="hover:underline"
                          >
                            Open
                          </Link>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <p className="text-sm text-muted-foreground">
                Paid {formatDateTime(data.createdAt)}
                {data.createdBy ? ` by ${data.createdBy.name}` : ""}. Each farmer&apos;s collections
                are on their{" "}
                <Link href="/purchasing/farm?paid=true" className="underline">
                  collections
                </Link>
                .
              </p>
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "farm_payout", entityId: data.id }}
    />
  );
}
