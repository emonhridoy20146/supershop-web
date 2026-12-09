"use client";

import {
  businessDateOf,
  DEFAULT_FISCAL_YEAR_START_MONTH,
  fiscalYearOf,
  paisa,
  type AccountDto,
  type BudgetDto,
  type BudgetVsActualDto,
  type BusinessDto,
  type Paisa,
} from "@supershop/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator, Plus, Save, Split } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { accountKeys } from "@/features/accounting/account-keys";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatPercent } from "@/lib/format";
import { monthLabel } from "./assets-model";
import {
  budgetChanges,
  budgetGrid,
  emptyRow,
  rowTotal,
  spreadEvenly,
  type BudgetGridRow,
} from "./budgets-model";
import { detailedError, useFinanceMutation } from "./common";
import { useCostCentres } from "./cost-centres";

const keys = {
  budget: (query: object) => ["finance", "budgets", query] as const,
  actual: (query: object) => ["finance", "budgets", "actual", query] as const,
};

/** "Jul" from "2026-07". */
function shortMonth(period: string): string {
  return monthLabel(period).slice(0, 3);
}

/** FIN-04: budgets per account and month, and how the year is going against them. */
export function BudgetsScreen() {
  const { can, me } = useSession();
  const business = useQuery({
    queryKey: ["business"],
    queryFn: () => api.get<BusinessDto>("/business"),
    enabled: can("business.view"),
  });
  const startMonth = business.data?.fiscalYearStartMonth ?? DEFAULT_FISCAL_YEAR_START_MONTH;
  const current = fiscalYearOf(businessDateOf(new Date()), startMonth).startYear;
  const [year, setYear] = useState<number | null>(null);
  const fiscalYear = year ?? current;
  const [branchId, setBranchId] = useState("");
  const [costCentreId, setCostCentreId] = useState("");
  const centres = useCostCentres();
  const scope = {
    fiscalYear,
    ...(branchId ? { branchId } : {}),
    ...(costCentreId ? { costCentreId } : {}),
  };
  return (
    <>
      <PageHeader
        title="Budgets"
        description="What each income and expense account should come to, month by month, for the business, a branch or a department — and how the year is going against it."
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-3 lg:max-w-3xl">
        <Field id="budget-year" label="Fiscal year" className="min-w-0">
          <SelectControl
            id="budget-year"
            value={String(fiscalYear)}
            onChange={(value) => setYear(Number(value))}
            placeholder="Choose"
            options={[current - 1, current, current + 1].map((value) => ({
              value: String(value),
              label: fiscalYearOf(`${value}-${String(startMonth).padStart(2, "0")}-01`, startMonth)
                .label,
            }))}
          />
        </Field>
        <Field id="budget-branch" label="For" className="min-w-0">
          <SelectControl
            id="budget-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder="The whole business"
            noneLabel="The whole business"
            options={me.branches.map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
        <Field id="budget-centre" label="Cost centre" className="min-w-0">
          <SelectControl
            id="budget-centre"
            value={costCentreId}
            onChange={setCostCentreId}
            placeholder="No cost centre"
            noneLabel="No cost centre"
            options={(centres.data ?? [])
              .filter((centre) => !centre.branch || !branchId || centre.branch.id === branchId)
              .map((centre) => ({ value: centre.id, label: `${centre.code} · ${centre.name}` }))}
          />
        </Field>
      </div>
      <Tabs defaultValue="actual" className="min-w-0">
        <TabsList>
          <TabsTrigger value="actual">Against actual</TabsTrigger>
          <TabsTrigger value="budget">Budget</TabsTrigger>
        </TabsList>
        <TabsContent value="actual">
          <ActualTab scope={scope} />
        </TabsContent>
        <TabsContent value="budget">
          <BudgetTab
            key={`${fiscalYear}-${branchId}-${costCentreId}`}
            scope={scope}
            branchId={branchId}
            costCentreId={costCentreId}
            canEdit={can("budget.manage")}
          />
        </TabsContent>
      </Tabs>
    </>
  );
}

function BudgetTab({
  scope,
  branchId,
  costCentreId,
  canEdit,
}: {
  scope: { fiscalYear: number; branchId?: string; costCentreId?: string };
  branchId: string;
  costCentreId: string;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const budget = useQuery({
    queryKey: keys.budget(scope),
    queryFn: () => api.get<BudgetDto>("/budgets", { query: scope }),
  });
  const accounts = useQuery({
    queryKey: accountKeys.all,
    queryFn: () => api.get<AccountDto[]>("/accounts"),
    staleTime: 60_000,
  });
  const mutation = useFinanceMutation<BudgetDto>();
  const [edited, setEdited] = useState<BudgetGridRow[] | null>(null);
  const [adding, setAdding] = useState("");
  const [spreading, setSpreading] = useState<BudgetGridRow | null>(null);
  if (budget.isPending) return <PageSkeleton rows={5} />;
  if (budget.isError)
    return <ErrorState error={budget.error} onRetry={() => void budget.refetch()} />;
  const data = budget.data;
  const before = budgetGrid(data, { branchId, costCentreId });
  const rows = edited ?? before;
  const changes = budgetChanges(before, rows, data.months, { branchId, costCentreId });
  const used = new Set(rows.map((row) => row.account.id));
  const addable = (accounts.data ?? []).filter(
    (account) =>
      account.isActive &&
      (account.type === "income" || account.type === "expense") &&
      !used.has(account.id),
  );
  const setCell = (accountId: string, index: number, amount: Paisa | null) =>
    setEdited(
      rows.map((row) =>
        row.account.id === accountId
          ? { ...row, months: row.months.map((value, at) => (at === index ? amount : value)) }
          : row,
      ),
    );
  const save = () =>
    mutation.mutate(
      {
        method: "put",
        path: "/budgets",
        body: { fiscalYear: scope.fiscalYear, rows: changes },
      },
      {
        onSuccess: async () => {
          toast.success(`${changes.length} amount${changes.length === 1 ? "" : "s"} saved`);
          await queryClient.invalidateQueries({ queryKey: ["finance", "budgets"] });
          setEdited(null);
        },
        onError: (failure) => toast.error(detailedError(failure)),
      },
    );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {data.label}: {monthLabel(data.months[0] ?? "")} to {monthLabel(data.months[11] ?? "")}.
        Clearing an amount removes it.
      </p>
      {canEdit ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-full sm:w-80">
            <SelectControl
              id="budget-add"
              ariaLabel="Account to add"
              value={adding}
              onChange={setAdding}
              placeholder={accounts.isPending ? "Loading…" : "Add an income or expense account"}
              options={addable.map((account) => ({
                value: account.id,
                label: `${account.code} · ${account.name}`,
              }))}
            />
          </div>
          <Button
            variant="outline"
            disabled={!adding}
            onClick={() => {
              const account = addable.find((entry) => entry.id === adding);
              if (!account) return;
              setEdited([...rows, emptyRow(account)]);
              setAdding("");
            }}
          >
            <Plus aria-hidden />
            Add account
          </Button>
          <Button
            className="sm:ml-auto"
            onClick={save}
            disabled={changes.length === 0 || mutation.isPending}
            aria-busy={mutation.isPending}
          >
            <Save aria-hidden />
            Save{" "}
            {changes.length > 0 ? `${changes.length} change${changes.length === 1 ? "" : "s"}` : ""}
          </Button>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState
          icon={Calculator}
          title="No budget yet"
          description={
            canEdit
              ? "Add the income and expense accounts to plan, then enter each month or spread a year's amount."
              : "Nothing has been budgeted for this year and scope."
          }
        />
      ) : (
        <div className="rounded-lg border">
          <Table className="min-w-[72rem]">
            <caption className="sr-only">Budget by account and month</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="sticky left-0 z-10 bg-background">Account</TableHead>
                {data.months.map((month) => (
                  <TableHead key={month} className="text-right">
                    {shortMonth(month)}
                  </TableHead>
                ))}
                <TableHead className="text-right">Year</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.account.id}>
                  <TableCell className="sticky left-0 z-10 min-w-48 bg-background">
                    <span className="flex flex-col">
                      <span>
                        <span className="font-mono text-xs">{row.account.code}</span>{" "}
                        {row.account.name}
                      </span>
                      <span className="flex items-center gap-1">
                        <Badge tone={row.account.type === "income" ? "success" : "neutral"}>
                          {row.account.type === "income" ? "Income" : "Expense"}
                        </Badge>
                        {canEdit ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSpreading(row)}
                            aria-label={`Spread a year's amount over ${row.account.name}`}
                          >
                            <Split aria-hidden />
                            Spread
                          </Button>
                        ) : null}
                      </span>
                    </span>
                  </TableCell>
                  {row.months.map((amount, index) => (
                    <TableCell key={data.months[index]} className="p-1">
                      {canEdit ? (
                        <MoneyInput
                          aria-label={`${row.account.name}, ${monthLabel(data.months[index] ?? "")}`}
                          className="w-28"
                          value={amount}
                          onChange={(value) => setCell(row.account.id, index, value)}
                        />
                      ) : (
                        <span className="block text-right tabular-nums">
                          {amount === null ? "—" : <Money value={amount} />}
                        </span>
                      )}
                    </TableCell>
                  ))}
                  <TableCell className="text-right font-medium">
                    <Money value={rowTotal(row)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Dialog open={spreading !== null} onOpenChange={(open) => (open ? null : setSpreading(null))}>
        <DialogContent>
          {spreading ? (
            <SpreadForm
              row={spreading}
              onSpread={(months) => {
                setEdited(
                  rows.map((row) =>
                    row.account.id === spreading.account.id ? { ...row, months } : row,
                  ),
                );
                setSpreading(null);
              }}
              onCancel={() => setSpreading(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SpreadForm({
  row,
  onSpread,
  onCancel,
}: {
  row: BudgetGridRow;
  onSpread: (months: Paisa[]) => void;
  onCancel: () => void;
}) {
  const [total, setTotal] = useState<Paisa | null>(rowTotal(row) > 0 ? rowTotal(row) : null);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (total === null || total <= 0) return setProblem("Enter the year's amount");
        onSpread(spreadEvenly(total));
      }}
    >
      <DialogHeader>
        <DialogTitle>Spread over the year</DialogTitle>
        <DialogDescription>
          {row.account.name}: the amount is split evenly over the twelve months, to the paisa. Save
          to keep it.
        </DialogDescription>
      </DialogHeader>
      <Field id="spread-total" label="Year's amount" required>
        <MoneyInput id="spread-total" value={total} onChange={setTotal} />
      </Field>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Spread</Button>
      </DialogFooter>
    </form>
  );
}

function ActualTab({
  scope,
}: {
  scope: { fiscalYear: number; branchId?: string; costCentreId?: string };
}) {
  const [through, setThrough] = useState("");
  const query = { ...scope, ...(through ? { through } : {}) };
  const report = useQuery({
    queryKey: keys.actual(query),
    queryFn: () => api.get<BudgetVsActualDto>("/budgets/vs-actual", { query }),
  });
  return (
    <div className="flex flex-col gap-3">
      <Field id="actual-through" label="Through the month of" className="w-full sm:w-56">
        <Input
          id="actual-through"
          type="month"
          value={through}
          onChange={(event) => setThrough(event.target.value)}
        />
      </Field>
      {report.isPending ? (
        <PageSkeleton rows={5} />
      ) : report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : report.data.rows.length === 0 ? (
        <EmptyState
          icon={Calculator}
          title="Nothing to compare"
          description="Set a budget for this year and scope first."
        />
      ) : (
        <>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Income</dt>
              <dd>
                <Money
                  value={paisa(report.data.totals.incomeActualPaisa)}
                  className="font-medium"
                />{" "}
                of <Money value={paisa(report.data.totals.incomeBudgetPaisa)} /> budgeted
              </dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Expenses</dt>
              <dd>
                <Money
                  value={paisa(report.data.totals.expenseActualPaisa)}
                  className="font-medium"
                />{" "}
                of <Money value={paisa(report.data.totals.expenseBudgetPaisa)} /> budgeted
              </dd>
            </div>
          </dl>
          <ul
            className="flex flex-col divide-y rounded-md border text-sm"
            aria-label="Budget against actual"
          >
            {report.data.rows.map((row) => {
              const favourable = row.variancePaisa >= 0;
              return (
                <li
                  key={row.account.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3"
                >
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="font-mono text-xs">{row.account.code}</span> {row.account.name}
                  </span>
                  <span className="text-muted-foreground">
                    <Money value={paisa(row.actualPaisa)} /> of{" "}
                    <Money value={paisa(row.budgetPaisa)} />
                    {row.usedBp === null ? "" : ` · ${formatPercent(row.usedBp)}`}
                  </span>
                  <Badge tone={favourable ? "success" : "destructive"}>
                    {favourable ? "Better by " : "Worse by "}
                    <Money value={paisa(Math.abs(row.variancePaisa))} className="text-inherit" />
                  </Badge>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted-foreground">
            From {report.data.from} to {report.data.to}. Income above budget and expenses below it
            are better.
          </p>
        </>
      )}
    </div>
  );
}
