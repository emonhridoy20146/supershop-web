"use client";

import {
  paisa,
  businessDateOf,
  uuidv7,
  type AccountDto,
  type FileDto,
  type Paisa,
  type PettyCashEntryDto,
  type PettyCashEntryType,
  type PettyCashFloatDto,
  type UserListItemDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Coins, HandCoins, Pencil, Plus, RefreshCw, Undo2, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { Input } from "@/components/ui/input";
import { accountKeys } from "@/features/accounting/account-keys";
import { useSession } from "@/features/auth/session";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { detailedError, financeKeys, MoneyAccountSelect, useFinanceMutation } from "./common";
import { CostCentreSelect } from "./cost-centres";

const route = (id: string) => `/cash/petty-cash/${id}`;

export const ENTRY_LABELS: Readonly<Record<PettyCashEntryType, string>> = {
  top_up: "Top-up",
  spend: "Spent",
  return: "Handed back",
};

function useFloats() {
  return useQuery({
    queryKey: financeKeys.list("petty-cash", {}),
    queryFn: () => api.get<PettyCashFloatDto[]>("/petty-cash"),
  });
}

/** Branch staff who may hold a float, when the viewer may list users. */
function useStaff(branchId: string) {
  const { can } = useSession();
  return useQuery({
    queryKey: ["users", "for-petty-cash", branchId],
    queryFn: async () =>
      (
        await api.list<UserListItemDto>("/users", {
          query: { status: "active", pageSize: 100, ...(branchId ? { branchId } : {}) },
        })
      ).data,
    enabled: can("user.view"),
  });
}

/** FIN-11: petty cash floats per branch and what each needs to be topped up. */
export function PettyCashScreen() {
  const floats = useFloats();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader
        title="Petty cash"
        description="A fixed float per branch for small payments; each spend is charged as it happens and the float is topped back up to its amount."
        primaryAction={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            New float
          </Button>
        }
      />
      {floats.isPending ? (
        <PageSkeleton rows={3} />
      ) : floats.isError ? (
        <ErrorState error={floats.error} onRetry={() => void floats.refetch()} />
      ) : floats.data.length === 0 ? (
        <EmptyState
          icon={Coins}
          title="No petty cash floats"
          description="Open a float from the branch's safe or bank for tea, transport, small repairs and the like."
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="Floats">
          {floats.data.map((float) => (
            <li key={float.id}>
              <Link
                href={route(float.id)}
                className="flex flex-col gap-2 rounded-lg border bg-card p-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{float.cashAccount.name}</span>
                  {float.isActive ? null : <Badge tone="neutral">Closed</Badge>}
                </span>
                <span className="text-sm text-muted-foreground">
                  {float.branch.code} · {float.branch.name}
                  {float.custodian ? ` · held by ${float.custodian.name}` : ""}
                </span>
                <span className="text-sm">
                  <Money value={paisa(float.balancePaisa)} className="text-lg font-semibold" /> of{" "}
                  <Money value={paisa(float.imprestPaisa)} />
                </span>
                {float.topUpDuePaisa > 0 ? (
                  <Badge tone="warning" className="self-start">
                    Top up <Money value={paisa(float.topUpDuePaisa)} className="text-inherit" />
                  </Badge>
                ) : (
                  <Badge tone="success" className="self-start">
                    Full
                  </Badge>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          {creating ? <FloatForm onDone={() => setCreating(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function FloatForm({ onDone }: { onDone: () => void }) {
  const { me, activeBranch } = useSession();
  const mutation = useFinanceMutation<PettyCashFloatDto>();
  const [id] = useState(uuidv7);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const [name, setName] = useState("Petty cash");
  const [imprest, setImprest] = useState<Paisa | null>(null);
  const [sourceId, setSourceId] = useState("");
  const [custodianId, setCustodianId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const staff = useStaff(branchId);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!branchId) return setProblem("Choose the branch");
        if (imprest === null || imprest <= 0) return setProblem("Enter the float's amount");
        if (!sourceId) return setProblem("Choose where the money comes from");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/petty-cash",
            body: {
              id,
              branchId,
              name: name.trim() || "Petty cash",
              imprestPaisa: imprest,
              custodianId: custodianId || null,
              sourceCashAccountId: sourceId,
            },
          },
          {
            onSuccess: () => {
              toast.success("Float opened");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>New petty cash float</DialogTitle>
        <DialogDescription>
          The amount is moved from the safe or bank into the float now; top-ups bring it back to
          this amount.
        </DialogDescription>
      </DialogHeader>
      <Field id="float-branch" label="Branch" required>
        <SelectControl
          id="float-branch"
          value={branchId}
          onChange={(value) => {
            setBranchId(value);
            setSourceId("");
          }}
          placeholder="Choose the branch"
          options={me.branches.map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
        />
      </Field>
      <Field id="float-name" label="Name">
        <Input
          id="float-name"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field id="float-imprest" label="Float amount" required>
        <MoneyInput id="float-imprest" value={imprest} onChange={setImprest} />
      </Field>
      <Field id="float-source" label="Funded from" required>
        <MoneyAccountSelect
          id="float-source"
          branchId={branchId || undefined}
          value={sourceId}
          onChange={setSourceId}
        />
      </Field>
      {staff.data ? (
        <Field id="float-custodian" label="Held by" hint="Optional">
          <SelectControl
            id="float-custodian"
            value={custodianId}
            onChange={setCustodianId}
            placeholder="Nobody in particular"
            noneLabel="Nobody in particular"
            options={staff.data.map((user) => ({ value: user.id, label: user.name }))}
          />
        </Field>
      ) : null}
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Open float
        </Button>
      </DialogFooter>
    </form>
  );
}

type EntryKind = PettyCashEntryType | "change";

/** FIN-11: one float — its balance, what was spent, and topping it up. */
export function PettyCashPage({ id }: { id: string }) {
  const float = useQuery({
    queryKey: financeKeys.one("petty-cash", id),
    queryFn: () => api.get<PettyCashFloatDto>(`/petty-cash/${encodeURIComponent(id)}`),
  });
  const [dialog, setDialog] = useState<EntryKind | null>(null);
  const screen = useListScreen<PettyCashEntryDto>({
    screen: "cash.petty-cash-entries",
    path: `/petty-cash/${id}/entries`,
    queryKey: (query) => financeKeys.list("petty-cash-entries", { id, ...query }),
    sort: "-businessDate",
    filters: { type: "", from: "", to: "" },
  });
  const crumbs = [{ label: "Petty cash", href: "/cash/petty-cash" }];
  if (float.isPending || float.isError)
    return (
      <>
        <PageHeader title="Petty cash" breadcrumbs={crumbs} />
        {float.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={float.error} onRetry={() => void float.refetch()} />
        )}
      </>
    );
  const data = float.data;
  const { state, update } = screen;
  const columns: ColumnDef<PettyCashEntryDto>[] = [
    {
      id: "date",
      header: "Date",
      cell: ({ row }) => formatDate(row.original.businessDate),
      meta: { label: "Date", sortField: "businessDate", csv: (entry) => entry.businessDate },
    },
    {
      id: "type",
      header: "Kind",
      cell: ({ row }) => ENTRY_LABELS[row.original.type],
      meta: { label: "Kind", csv: (entry) => ENTRY_LABELS[entry.type] },
    },
    {
      id: "description",
      header: "What for",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{row.original.description}</span>
          {row.original.account ? (
            <span className="text-xs text-muted-foreground">
              {row.original.account.code} · {row.original.account.name}
            </span>
          ) : null}
        </span>
      ),
      meta: { label: "What for", csv: (entry) => entry.description },
    },
    {
      id: "by",
      header: "By",
      cell: ({ row }) => row.original.createdBy.name,
      meta: { label: "By", lowPriority: true, csv: (entry) => entry.createdBy.name },
    },
    {
      id: "amount",
      header: "Amount",
      cell: ({ row }) => (
        <span
          className={
            row.original.amountPaisa >= 0
              ? "whitespace-nowrap text-success-strong"
              : "whitespace-nowrap"
          }
        >
          {row.original.amountPaisa >= 0 ? "+" : "−"}
          <Money value={paisa(Math.abs(row.original.amountPaisa))} className="text-inherit" />
        </span>
      ),
      meta: { label: "Amount", align: "right", csv: (entry) => entry.amountPaisa / 100 },
    },
  ];
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Branch", value: data.branch.code },
    {
      label: "Balance",
      value: <Money value={paisa(data.balancePaisa)} className="font-medium" />,
    },
    { label: "Float", value: <Money value={paisa(data.imprestPaisa)} /> },
    ...(data.custodian ? [{ label: "Held by", value: data.custodian.name }] : []),
  ];
  return (
    <>
      <DocumentPage
        title={data.cashAccount.name}
        breadcrumbs={[...crumbs, { label: data.cashAccount.name }]}
        status={
          <StatusBadge
            status={data.isActive ? "active" : "inactive"}
            label={data.isActive ? "In use" : "Closed"}
          />
        }
        facts={facts}
        primaryAction={
          data.isActive ? (
            <Button onClick={() => setDialog("spend")}>
              <HandCoins aria-hidden />
              Record a spend
            </Button>
          ) : undefined
        }
        actions={
          data.isActive
            ? [
                { label: "Top up", icon: RefreshCw, onSelect: () => setDialog("top_up") },
                { label: "Money handed back", icon: Undo2, onSelect: () => setDialog("return") },
                { label: "Change float", icon: Pencil, onSelect: () => setDialog("change") },
              ]
            : [{ label: "Change float", icon: Pencil, onSelect: () => setDialog("change") }]
        }
        tabs={[
          {
            value: "entries",
            label: "Entries",
            content: (
              <div className="flex flex-col gap-3">
                {data.topUpDuePaisa > 0 && data.isActive ? (
                  <p className="text-sm">
                    <Money value={paisa(data.topUpDuePaisa)} className="font-medium" /> spent since
                    the last top-up.{" "}
                    <Button
                      variant="link"
                      className="h-auto p-0"
                      onClick={() => setDialog("top_up")}
                    >
                      Top up now
                    </Button>
                  </p>
                ) : null}
                <DataTable
                  {...screen.tableProps}
                  columns={columns}
                  getRowId={(entry) => entry.id}
                  caption="Petty cash entries"
                  exportName="petty-cash"
                  toolbar={
                    <FilterBar
                      filters={[
                        {
                          key: "type",
                          label: "Kind",
                          value: state.filters.type || "any",
                          options: [
                            { value: "any", label: "Every entry" },
                            ...Object.entries(ENTRY_LABELS).map(([value, label]) => ({
                              value,
                              label,
                            })),
                          ],
                          onChange: (value) => update({ type: value === "any" ? "" : value }),
                        },
                      ]}
                      dateRange={{
                        from: state.filters.from ?? "",
                        to: state.filters.to ?? "",
                        onChange: ({ from, to }) => update({ from, to }),
                      }}
                      activeCount={screen.activeCount}
                      onClear={screen.clearFilters}
                    />
                  }
                  renderCard={(entry) => (
                    <div className="flex flex-col gap-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium">{entry.description}</span>
                        <span
                          className={
                            entry.amountPaisa >= 0
                              ? "shrink-0 whitespace-nowrap text-success-strong"
                              : "shrink-0 whitespace-nowrap"
                          }
                        >
                          {entry.amountPaisa >= 0 ? "+" : "−"}
                          <Money
                            value={paisa(Math.abs(entry.amountPaisa))}
                            className="text-inherit"
                          />
                        </span>
                      </div>
                      <span className="text-sm text-muted-foreground">
                        {formatDate(entry.businessDate)} · {ENTRY_LABELS[entry.type]} ·{" "}
                        {entry.createdBy.name}
                      </span>
                    </div>
                  )}
                  empty={
                    <EmptyState
                      icon={Wallet}
                      title="No entries"
                      description="Spends, top-ups and money handed back appear here."
                    />
                  }
                />
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "petty_cash_float", entityId: data.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "change" ? (
            <ChangeForm float={data} onDone={() => setDialog(null)} />
          ) : dialog ? (
            <EntryForm float={data} kind={dialog} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function EntryForm({
  float,
  kind,
  onDone,
}: {
  float: PettyCashFloatDto;
  kind: PettyCashEntryType;
  onDone: () => void;
}) {
  const mutation = useFinanceMutation<PettyCashEntryDto>();
  const accounts = useQuery({
    queryKey: accountKeys.all,
    queryFn: () => api.get<AccountDto[]>("/accounts"),
    staleTime: 60_000,
    enabled: kind !== "top_up",
  });
  const [id] = useState(uuidv7);
  const [amount, setAmount] = useState<Paisa | null>(
    kind === "top_up" && float.topUpDuePaisa > 0 ? paisa(float.topUpDuePaisa) : null,
  );
  const [accountId, setAccountId] = useState("");
  const [description, setDescription] = useState("");
  const [costCentreId, setCostCentreId] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [receipt, setReceipt] = useState<FileDto | null>(null);
  const [date, setDate] = useState(businessDateOf(new Date()));
  const [problem, setProblem] = useState<string | null>(null);
  const titles: Record<PettyCashEntryType, string> = {
    spend: "Record a spend",
    top_up: "Top up the float",
    return: "Money handed back",
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (kind !== "top_up" && (amount === null || amount <= 0))
          return setProblem("Enter the amount");
        if (kind !== "top_up" && !accountId) return setProblem("Choose the account");
        if (kind !== "top_up" && description.trim() === "") return setProblem("Say what it was");
        if (kind === "top_up" && !sourceId) return setProblem("Choose where the money comes from");
        setProblem(null);
        const body =
          kind === "spend"
            ? {
                id,
                type: "spend",
                amountPaisa: amount,
                accountId,
                description: description.trim(),
                receiptFileId: receipt?.id ?? null,
                costCentreId: costCentreId || null,
                businessDate: date,
              }
            : kind === "return"
              ? {
                  id,
                  type: "return",
                  amountPaisa: amount,
                  accountId,
                  description: description.trim(),
                  businessDate: date,
                }
              : {
                  id,
                  type: "top_up",
                  sourceCashAccountId: sourceId,
                  ...(amount ? { amountPaisa: amount } : {}),
                  businessDate: date,
                };
        mutation.mutate(
          { method: "post", path: `/petty-cash/${float.id}/entries`, body },
          {
            onSuccess: () => {
              toast.success(
                kind === "spend"
                  ? "Spend recorded"
                  : kind === "top_up"
                    ? "Float topped up"
                    : "Money taken back in",
              );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{titles[kind]}</DialogTitle>
        <DialogDescription>
          {kind === "spend"
            ? `Paid out of ${float.cashAccount.name} (holds `
            : kind === "top_up"
              ? "Brings the float back to its amount unless you enter less ("
              : "An unused advance coming back, against the account it was charged to ("}
          <Money value={paisa(float.balancePaisa)} />
          {kind === "top_up" ? " now)." : ")."}
        </DialogDescription>
      </DialogHeader>
      {kind === "top_up" ? (
        <Field id="entry-source" label="From" required>
          <MoneyAccountSelect
            id="entry-source"
            branchId={float.branch.id}
            value={sourceId}
            onChange={setSourceId}
          />
        </Field>
      ) : (
        <>
          <Field
            id="entry-account"
            label={kind === "spend" ? "Expense account" : "Account it was charged to"}
            required
          >
            <SelectControl
              id="entry-account"
              value={accountId}
              onChange={setAccountId}
              placeholder={accounts.isPending ? "Loading…" : "Choose the account"}
              options={(accounts.data ?? [])
                .filter((account) => account.isActive && account.type === "expense")
                .map((account) => ({
                  value: account.id,
                  label: `${account.code} · ${account.name}`,
                }))}
            />
          </Field>
          <Field id="entry-description" label="What for" required>
            <Input
              id="entry-description"
              value={description}
              maxLength={200}
              placeholder={
                kind === "spend" ? "e.g. Tea for staff meeting" : "e.g. Unused transport advance"
              }
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id="entry-amount"
          label="Amount"
          required={kind !== "top_up"}
          hint={kind === "top_up" ? "Leave as it is to fill the float" : undefined}
        >
          <MoneyInput id="entry-amount" value={amount} onChange={setAmount} />
        </Field>
        <Field id="entry-date" label="Date">
          <Input
            id="entry-date"
            type="date"
            value={date}
            max={businessDateOf(new Date())}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
      </div>
      {kind === "spend" ? (
        <>
          <Field id="entry-centre" label="Cost centre" hint="Optional">
            <CostCentreSelect
              id="entry-centre"
              value={costCentreId}
              branchId={float.branch.id}
              onChange={setCostCentreId}
            />
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <ImageUploadButton purpose="document_attachment" onUploaded={setReceipt}>
              {receipt ? "Replace the receipt" : "Attach the receipt"}
            </ImageUploadButton>
            {receipt ? (
              <a href={receipt.url} target="_blank" rel="noreferrer" className="text-sm underline">
                Receipt attached
              </a>
            ) : null}
          </div>
        </>
      ) : null}
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          {kind === "spend" ? "Record spend" : kind === "top_up" ? "Top up" : "Take it back in"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ChangeForm({ float, onDone }: { float: PettyCashFloatDto; onDone: () => void }) {
  const mutation = useFinanceMutation<PettyCashFloatDto>();
  const staff = useStaff(float.branch.id);
  const [imprest, setImprest] = useState<Paisa | null>(paisa(float.imprestPaisa));
  const [custodianId, setCustodianId] = useState(float.custodian?.id ?? "");
  const [isActive, setActive] = useState(float.isActive);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            method: "patch",
            path: `/petty-cash/${float.id}`,
            body: {
              ...(imprest && imprest !== float.imprestPaisa ? { imprestPaisa: imprest } : {}),
              ...(custodianId !== (float.custodian?.id ?? "")
                ? { custodianId: custodianId || null }
                : {}),
              ...(isActive !== float.isActive ? { isActive } : {}),
            },
          },
          {
            onSuccess: () => {
              toast.success("Float changed");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Change {float.cashAccount.name}</DialogTitle>
        <DialogDescription>
          A new amount applies from the next top-up. Close a float once its money is back in the
          safe.
        </DialogDescription>
      </DialogHeader>
      <Field id="change-imprest" label="Float amount">
        <MoneyInput id="change-imprest" value={imprest} onChange={setImprest} />
      </Field>
      {staff.data ? (
        <Field id="change-custodian" label="Held by">
          <SelectControl
            id="change-custodian"
            value={custodianId}
            onChange={setCustodianId}
            placeholder="Nobody in particular"
            noneLabel="Nobody in particular"
            options={staff.data.map((user) => ({ value: user.id, label: user.name }))}
          />
        </Field>
      ) : null}
      <SwitchRow
        id="change-active"
        label="In use"
        description="Switch off to close the float."
        checked={isActive}
        onCheckedChange={setActive}
      />
      <FormError message={mutation.isError ? detailedError(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
