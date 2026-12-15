"use client";

import {
  addBusinessDays,
  businessDateOf,
  paisa,
  uuidv7,
  type OtbBudgetDto,
  type Paisa,
} from "@supershop/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { PiggyBank, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { useAllCategories } from "@/features/catalog/api";
import { errorMessage, fieldErrorsOf, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { purchasingKeys } from "./api";
import { budgetScope, periodLabel, periodOf, usageTone, usedPercent } from "./otb-model";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

/** PUR-15 (D-194): what each month may buy, company-wide or per branch and category. */

const otbKeys = {
  list: (query: unknown) => ["purchasing", "otb", query] as const,
};

/** Months offered in the filter: this one, the next three and the last twelve. */
const MONTHS_AHEAD = 3;
const MONTHS_BACK = 12;
const DAYS_PER_MONTH_STEP = 31;

function monthOptions(today: string): string[] {
  const first = `${periodOf(today)}-01`;
  return Array.from({ length: MONTHS_AHEAD + MONTHS_BACK + 1 }, (_, index) =>
    periodOf(addBusinessDays(first, (MONTHS_AHEAD - index) * DAYS_PER_MONTH_STEP)),
  ).filter((period, index, all) => all.indexOf(period) === index);
}

function UsageBadge({ budget }: { budget: OtbBudgetDto }) {
  return <Badge tone={usageTone(budget)}>{usedPercent(budget)}% used</Badge>;
}

const columns: ColumnDef<OtbBudgetDto>[] = [
  {
    id: "period",
    header: "Month",
    cell: ({ row }) => <span className="font-medium">{periodLabel(row.original.period)}</span>,
    meta: { label: "Month", sortField: "period", csv: (budget) => budget.period },
  },
  {
    id: "scope",
    header: "For",
    cell: ({ row }) => budgetScope(row.original),
    meta: { label: "For", csv: (budget) => budgetScope(budget) },
  },
  {
    id: "budget",
    header: "Budget",
    cell: ({ row }) => <Money value={paisa(row.original.budgetPaisa)} />,
    meta: { label: "Budget", align: "right", csv: (budget) => String(budget.budgetPaisa) },
  },
  {
    id: "ordered",
    header: "Ordered",
    cell: ({ row }) => <Money value={paisa(row.original.orderedPaisa)} />,
    meta: {
      label: "Ordered",
      align: "right",
      lowPriority: true,
      csv: (budget) => String(budget.orderedPaisa),
    },
  },
  {
    id: "direct",
    header: "Received without order",
    cell: ({ row }) => <Money value={paisa(row.original.receivedDirectPaisa)} />,
    meta: {
      label: "Received without order",
      align: "right",
      lowPriority: true,
      csv: (budget) => String(budget.receivedDirectPaisa),
    },
  },
  {
    id: "spent",
    header: "Spent",
    cell: ({ row }) => <Money value={paisa(row.original.spentPaisa)} />,
    meta: { label: "Spent", align: "right", csv: (budget) => String(budget.spentPaisa) },
  },
  {
    id: "remaining",
    header: "Open to buy",
    cell: ({ row }) => (
      <span className={row.original.remainingPaisa < 0 ? "text-destructive-strong" : undefined}>
        <Money value={paisa(row.original.remainingPaisa)} />
      </span>
    ),
    meta: { label: "Open to buy", align: "right", csv: (budget) => String(budget.remainingPaisa) },
  },
  {
    id: "used",
    header: "Used",
    cell: ({ row }) => <UsageBadge budget={row.original} />,
    meta: { label: "Used", csv: (budget) => `${usedPercent(budget)}%` },
  },
];

export function OtbBudgets() {
  const { can } = useSession();
  const manage = can("otb.manage");
  const [editing, setEditing] = useState<OtbBudgetDto | "new" | null>(null);
  const today = businessDateOf(new Date());
  const screen = useListScreen<OtbBudgetDto>({
    screen: "purchasing.otb",
    path: "/otb-budgets",
    queryKey: (query) => otbKeys.list(query),
    sort: "-period",
    filters: { period: periodOf(today) },
  });
  const { state, update } = screen;
  const add = manage ? (
    <Button onClick={() => setEditing("new")}>
      <Plus aria-hidden />
      Add budget
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Open to buy"
        description="What each month may buy, for every branch or one, all goods or a category. Approving a purchase order past a budget is held."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(budget) => budget.id}
        {...(manage ? { onOpen: (budget: OtbBudgetDto) => setEditing(budget) } : {})}
        caption="Open-to-buy budgets"
        exportName="open-to-buy"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "period",
                label: "Month",
                value: state.filters.period ?? "",
                options: [
                  ...monthOptions(today).map((period) => ({
                    value: period,
                    label: periodLabel(period),
                  })),
                  { value: "", label: "Every month" },
                ],
                onChange: (period) => update({ period }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(budget) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{periodLabel(budget.period)}</span>
              <UsageBadge budget={budget} />
            </div>
            <span className="text-sm text-muted-foreground">{budgetScope(budget)}</span>
            <span className="text-sm">
              Spent <Money value={paisa(budget.spentPaisa)} /> of{" "}
              <Money value={paisa(budget.budgetPaisa)} />
            </span>
            <span
              className={budget.remainingPaisa < 0 ? "text-sm text-destructive-strong" : "text-sm"}
            >
              Open to buy <Money value={paisa(budget.remainingPaisa)} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={PiggyBank}
            title={screen.filtered ? "No budgets this month" : "No budgets yet"}
            description={
              screen.filtered
                ? "Pick another month, or add a budget for this one."
                : "Set how much a month may buy so purchase orders past it wait for someone allowed to override."
            }
            action={add}
          />
        }
      />
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent>
          {editing !== null ? (
            <BudgetForm
              key={editing === "new" ? "new" : editing.id}
              budget={editing === "new" ? null : editing}
              defaultPeriod={state.filters.period || periodOf(today)}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

const EVERY = "";

function saveError(error: unknown): string {
  return isStale(error)
    ? "Someone changed this budget meanwhile. Close and open it again."
    : errorMessage(error);
}

function BudgetForm({
  budget,
  defaultPeriod,
  onClose,
}: {
  budget: OtbBudgetDto | null;
  defaultPeriod: string;
  onClose: () => void;
}) {
  const { me } = useSession();
  const categories = useAllCategories("active");
  const queryClient = useQueryClient();
  const [id] = useState(uuidv7);
  const [period, setPeriod] = useState(budget?.period ?? defaultPeriod);
  const [branchId, setBranchId] = useState(budget?.branch?.id ?? EVERY);
  const [categoryId, setCategoryId] = useState(budget?.category?.id ?? EVERY);
  const [amount, setAmount] = useState<Paisa | null>(budget ? paisa(budget.budgetPaisa) : null);
  const [notes, setNotes] = useState(budget?.notes ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const amountPaisa = amount ?? 0;
      if (budget)
        return api.patch<OtbBudgetDto>(`/otb-budgets/${budget.id}`, {
          budgetPaisa: amountPaisa,
          notes: notes.trim() || null,
          ifUnmodifiedSince: budget.updatedAt,
        });
      return api.post<OtbBudgetDto>("/otb-budgets", {
        id,
        period,
        branchId: branchId === EVERY ? null : branchId,
        categoryId: categoryId === EVERY ? null : categoryId,
        budgetPaisa: amountPaisa,
        notes: notes.trim() || null,
      });
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: purchasingKeys.all });
      toast.success(`${periodLabel(saved.period)} budget saved`);
      onClose();
    },
  });
  const server = fieldErrorsOf(save.error);
  const amountError = problem ?? server.budgetPaisa;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (amount === null || amount <= 0) return setProblem("Enter the budget");
        setProblem(null);
        save.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {budget ? `${periodLabel(budget.period)}: ${budgetScope(budget)}` : "Add a budget"}
        </DialogTitle>
        <DialogDescription>
          Spent counts approved purchase orders dated in the month and goods received without an
          order. A category budget covers the categories below it.
        </DialogDescription>
      </DialogHeader>
      {budget ? null : (
        <>
          <Field id="otb-period" label="Month" required error={server.period}>
            <Input
              id="otb-period"
              type="month"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="otb-branch" label="Branch" error={server.branchId}>
              <SelectControl
                id="otb-branch"
                value={branchId}
                onChange={setBranchId}
                placeholder="Every branch"
                noneLabel="Every branch"
                options={me.branches.map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                }))}
              />
            </Field>
            <Field id="otb-category" label="Goods" error={server.categoryId}>
              <WithQuickCreate entity="category" onCreated={(created) => setCategoryId(created.id)}>
                <SelectControl
                  id="otb-category"
                  value={categoryId}
                  onChange={setCategoryId}
                  placeholder={categories.isPending ? "Loading…" : "All goods"}
                  noneLabel="All goods"
                  options={(categories.data ?? []).map((category) => ({
                    value: category.id,
                    label: category.name,
                  }))}
                />
              </WithQuickCreate>
            </Field>
          </div>
        </>
      )}
      <Field id="otb-amount" label="Budget" required error={amountError}>
        <MoneyInput id="otb-amount" value={amount} onChange={setAmount} />
      </Field>
      <Field id="otb-notes" label="Notes" hint="Optional">
        <Textarea
          id="otb-notes"
          value={notes}
          maxLength={500}
          onChange={(event) => setNotes(event.target.value)}
        />
      </Field>
      <FormError message={save.isError && !amountError ? saveError(save.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
          {save.isPending ? "Saving…" : "Save budget"}
        </Button>
      </DialogFooter>
    </form>
  );
}
