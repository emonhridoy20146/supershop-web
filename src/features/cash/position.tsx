"use client";

import {
  addPaisa,
  businessDateOf,
  CASH_ACCOUNT_TYPE_LABELS,
  formatBDT,
  formatTakaPlain,
  paisa,
  type CashPositionDto,
  type CashPositionRowDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { parseAsString, useQueryStates } from "nuqs";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";

const money = (value: number) => <Money value={paisa(value)} />;
const plain = (value: number) => formatTakaPlain(paisa(value));

/** PAY-04: what each of a branch's accounts held at the start and end of a day, and what moved. */
export function CashPosition() {
  const router = useRouter();
  const { me, activeBranch } = useSession();
  const today = businessDateOf(new Date());
  const [filters, setFilters] = useQueryStates(
    {
      date: parseAsString.withDefault(today),
      branch: parseAsString.withDefault(activeBranch?.id ?? ""),
    },
    { history: "replace" },
  );
  const report = useQuery({
    queryKey: ["cash", "position", filters.date, filters.branch],
    queryFn: () =>
      api.get<CashPositionDto>("/cash-position", {
        query: {
          date: filters.date,
          ...(filters.branch ? { branchId: filters.branch } : {}),
        },
      }),
  });
  const data = report.data;
  const sum = (pick: (row: CashPositionRowDto) => number) =>
    addPaisa(...(data?.rows ?? []).map((row) => paisa(pick(row))));
  const opening = sum((row) => row.openingPaisa);
  const moneyIn = sum((row) => row.inPaisa);
  const moneyOut = sum((row) => row.outPaisa);
  const columns: ReportColumn<CashPositionRowDto>[] = [
    {
      id: "account",
      header: "Account",
      cell: (row) => row.account.name,
      csv: (row) => row.account.name,
      compare: (a, b) => a.account.name.localeCompare(b.account.name, "en"),
    },
    {
      id: "type",
      header: "Kind",
      cell: (row) => CASH_ACCOUNT_TYPE_LABELS[row.account.type],
      csv: (row) => row.account.type,
      compare: (a, b) => a.account.type.localeCompare(b.account.type, "en"),
    },
    {
      id: "opening",
      header: "Start of day",
      align: "right",
      cell: (row) => money(row.openingPaisa),
      csv: (row) => plain(row.openingPaisa),
      compare: (a, b) => a.openingPaisa - b.openingPaisa,
      total: { display: <Money value={opening} />, csv: formatTakaPlain(opening) },
    },
    {
      id: "in",
      header: "In",
      align: "right",
      cell: (row) => (row.inPaisa ? money(row.inPaisa) : "—"),
      csv: (row) => plain(row.inPaisa),
      compare: (a, b) => a.inPaisa - b.inPaisa,
      total: { display: <Money value={moneyIn} />, csv: formatTakaPlain(moneyIn) },
    },
    {
      id: "out",
      header: "Out",
      align: "right",
      cell: (row) => (row.outPaisa ? money(row.outPaisa) : "—"),
      csv: (row) => plain(row.outPaisa),
      compare: (a, b) => a.outPaisa - b.outPaisa,
      total: { display: <Money value={moneyOut} />, csv: formatTakaPlain(moneyOut) },
    },
    {
      id: "closing",
      header: "End of day",
      align: "right",
      cell: (row) => <span className="font-medium">{money(row.closingPaisa)}</span>,
      csv: (row) => plain(row.closingPaisa),
      compare: (a, b) => a.closingPaisa - b.closingPaisa,
      total: {
        display: money(data?.totalClosingPaisa ?? 0),
        csv: plain(data?.totalClosingPaisa ?? 0),
      },
    },
  ];
  const byType = data?.byType;
  const cashInHand = byType ? addPaisa(paisa(byType.till), paisa(byType.safe)) : paisa(0);
  return (
    <ReportLayout<CashPositionRowDto>
      title="Cash position"
      description="What the branch's tills, safe, bank accounts and wallets held at the start and end of a day, and the money that moved."
      breadcrumbs={[{ label: "Cash and bank", href: "/cash" }, { label: "Cash position" }]}
      actions={[
        {
          label: "Transfer or deposit",
          icon: ArrowLeftRight,
          onSelect: () => router.push("/cash/transfers"),
        },
        {
          label: "Verify wallet takings",
          icon: Smartphone,
          onSelect: () => router.push("/cash/wallet"),
        },
      ]}
      filters={
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cash-date">Day</Label>
            <Input
              id="cash-date"
              type="date"
              value={filters.date}
              max={today}
              onChange={(event) => void setFilters({ date: event.target.value || today })}
              className="w-44"
            />
          </div>
          <FilterBar
            filters={[
              {
                key: "branch",
                label: "Branch",
                value: filters.branch,
                options: me.branches.map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                })),
                onChange: (value) => void setFilters({ branch: value }),
              },
            ]}
          />
        </div>
      }
      figures={[
        {
          label: "Cash in hand",
          value: <Money value={cashInHand} />,
          hint: byType
            ? `Tills ${formatBDT(paisa(byType.till))} · safe ${formatBDT(paisa(byType.safe))}`
            : undefined,
        },
        { label: "In the bank", value: money(byType?.bank ?? 0) },
        { label: "In wallets", value: money(byType?.mfs ?? 0) },
        {
          label: "Wallet takings to verify",
          value: money(data?.unverifiedMfs.amountPaisa ?? 0),
          hint: `${data?.unverifiedMfs.count ?? 0} payment${data?.unverifiedMfs.count === 1 ? "" : "s"} · deposits today ${formatBDT(paisa(data?.depositsPaisa ?? 0))}`,
          tone: (data?.unverifiedMfs.count ?? 0) > 0 ? "negative" : "default",
        },
      ]}
      columns={columns}
      rows={data?.rows}
      rowKey={(row) => row.account.id}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{ title: "No accounts", description: "This branch has no cash accounts in use." }}
      exportName={`cash-position-${filters.date}`}
      period={formatDate(filters.date)}
      scope={data ? `${data.branch.code} · ${data.branch.name}` : "This branch"}
    />
  );
}
