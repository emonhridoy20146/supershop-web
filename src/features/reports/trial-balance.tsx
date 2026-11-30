"use client";

import {
  businessDateOf,
  formatBDT,
  formatTakaPlain,
  paisa,
  subtractPaisa,
  type TrialBalanceDto,
  type TrialBalanceRowDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { parseAsString, useQueryStates } from "nuqs";
import { SavedViewsMenu } from "@/components/data-table/saved-views";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { ACCOUNT_TYPE_LABELS } from "@/features/accounting/chart";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";

/** A balance in words an accountant reads: "৳1,200.00 Dr", "৳300.00 Cr" or "—". */
export function drCr(balancePaisa: number): string {
  if (balancePaisa === 0) return "—";
  return `${formatBDT(paisa(Math.abs(balancePaisa)))} ${balancePaisa > 0 ? "Dr" : "Cr"}`;
}

const byCode = (a: TrialBalanceRowDto, b: TrialBalanceRowDto) =>
  a.account.code.localeCompare(b.account.code, "en");

function columns(tb: TrialBalanceDto | undefined): ReportColumn<TrialBalanceRowDto>[] {
  const debit = paisa(tb?.totalDebitPaisa ?? 0);
  const credit = paisa(tb?.totalCreditPaisa ?? 0);
  const difference = subtractPaisa(debit, credit);
  return [
    {
      id: "code",
      header: "Code",
      cell: (row) => <span className="font-mono tabular-nums">{row.account.code}</span>,
      csv: (row) => row.account.code,
      compare: byCode,
    },
    {
      id: "account",
      header: "Account",
      cell: (row) => row.account.name,
      csv: (row) => row.account.name,
      compare: (a, b) => a.account.name.localeCompare(b.account.name, "en"),
    },
    {
      id: "type",
      header: "Type",
      cell: (row) => ACCOUNT_TYPE_LABELS[row.account.type],
      csv: (row) => row.account.type,
      compare: (a, b) => a.account.type.localeCompare(b.account.type, "en") || byCode(a, b),
    },
    {
      id: "debit",
      header: "Debit",
      align: "right",
      cell: (row) => (row.debitPaisa ? <Money value={paisa(row.debitPaisa)} /> : "—"),
      csv: (row) => formatTakaPlain(paisa(row.debitPaisa)),
      compare: (a, b) => a.debitPaisa - b.debitPaisa,
      total: { display: <Money value={debit} />, csv: formatTakaPlain(debit) },
    },
    {
      id: "credit",
      header: "Credit",
      align: "right",
      cell: (row) => (row.creditPaisa ? <Money value={paisa(row.creditPaisa)} /> : "—"),
      csv: (row) => formatTakaPlain(paisa(row.creditPaisa)),
      compare: (a, b) => a.creditPaisa - b.creditPaisa,
      total: { display: <Money value={credit} />, csv: formatTakaPlain(credit) },
    },
    {
      id: "balance",
      header: "Balance",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap tabular-nums">{drCr(row.balancePaisa)}</span>
      ),
      csv: (row) => formatTakaPlain(paisa(row.balancePaisa)),
      compare: (a, b) => a.balancePaisa - b.balancePaisa,
      total: { display: drCr(difference), csv: formatTakaPlain(difference) },
    },
  ];
}

/** ACC-06: debits, credits and balance of every account for a period and branch. */
export function TrialBalanceReport() {
  const { me } = useSession();
  const today = businessDateOf(new Date());
  const [filters, setFilters] = useQueryStates(
    {
      from: parseAsString.withDefault(`${today.slice(0, 8)}01`),
      to: parseAsString.withDefault(today),
      branch: parseAsString.withDefault(""),
    },
    { history: "replace" },
  );
  const report = useQuery({
    queryKey: ["reports", "trial-balance", filters.from, filters.to, filters.branch],
    queryFn: () =>
      api.get<TrialBalanceDto>("/accounts/trial-balance", {
        query: {
          ...(filters.from ? { from: filters.from } : {}),
          ...(filters.to ? { to: filters.to } : {}),
          ...(filters.branch ? { branchId: filters.branch } : {}),
        },
      }),
  });
  const tb = report.data;
  const rows = tb ? [...tb.rows].sort(byCode) : undefined;
  const difference = tb
    ? subtractPaisa(paisa(tb.totalDebitPaisa), paisa(tb.totalCreditPaisa))
    : paisa(0);
  const branch = me.branches.find((entry) => entry.id === filters.branch);
  const period =
    !filters.from && !filters.to
      ? "Since the books began"
      : filters.from === filters.to
        ? formatDate(filters.from)
        : `${filters.from ? formatDate(filters.from) : "Start"} – ${filters.to ? formatDate(filters.to) : "today"}`;

  return (
    <ReportLayout<TrialBalanceRowDto>
      title="Trial balance"
      description="Debits and credits of every account for the period. Total debits always equal total credits; a difference means a posting went wrong."
      filters={
        <FilterBar
          dateRange={{
            from: filters.from,
            to: filters.to,
            onChange: ({ from, to }) => void setFilters({ from, to }),
          }}
          filters={[
            {
              key: "branch",
              label: "Branch",
              value: filters.branch || "all",
              options: [
                { value: "all", label: "Every branch" },
                ...me.branches.map((entry) => ({
                  value: entry.id,
                  label: `${entry.code} · ${entry.name}`,
                })),
              ],
              onChange: (value) => void setFilters({ branch: value === "all" ? "" : value }),
            },
          ]}
          extra={
            <SavedViewsMenu
              screen="reports.trial-balance"
              current={{ query: filters, hiddenColumns: {} }}
              onApply={(view) =>
                void setFilters({
                  from: String(view.query.from ?? ""),
                  to: String(view.query.to ?? ""),
                  branch: String(view.query.branch ?? ""),
                })
              }
            />
          }
        />
      }
      figures={[
        { label: "Total debits", value: <Money value={paisa(tb?.totalDebitPaisa ?? 0)} /> },
        { label: "Total credits", value: <Money value={paisa(tb?.totalCreditPaisa ?? 0)} /> },
        {
          label: "Difference",
          value: difference === 0 ? "Balanced" : <Money value={difference} />,
          tone: difference === 0 ? "positive" : "negative",
          hint: difference === 0 ? "Debits equal credits" : "Tell the owner: a posting is out",
        },
        { label: "Accounts with entries", value: (rows?.length ?? 0).toLocaleString("en-US") },
      ]}
      columns={columns(tb)}
      rows={rows}
      rowKey={(row) => row.account.id}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "Nothing posted in this period",
        description: "No journal entry falls in these dates at the chosen branch.",
      }}
      exportName={`trial-balance-${filters.from || "start"}-${filters.to || "today"}`}
      period={period}
      scope={branch ? `${branch.code} · ${branch.name}` : "Every branch"}
    />
  );
}
