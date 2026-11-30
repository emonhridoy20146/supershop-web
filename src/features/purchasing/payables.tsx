"use client";

import {
  addBusinessDays,
  addPaisa,
  businessDateOf,
  formatTakaPlain,
  paisa,
  PAYABLE_AGEING_BUCKETS,
  type PayableAgeingBucket,
  type PayableAgeingDto,
  type PayableAgeingRowDto,
  type PaymentCalendarDayDto,
  type PaymentCalendarDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Layers } from "lucide-react";
import Link from "next/link";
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

export const AGEING_LABELS: Readonly<Record<PayableAgeingBucket, string>> = {
  notDue: "Not due",
  d1to30: "1–30 days",
  d31to60: "31–60 days",
  d61to90: "61–90 days",
  over90: "Over 90 days",
};

/** Overdue = every bucket past its due date (the server's own bucket figures, only added). */
export function overdueOf(buckets: Readonly<Record<PayableAgeingBucket, number>>) {
  return addPaisa(
    ...PAYABLE_AGEING_BUCKETS.filter((bucket) => bucket !== "notDue").map((bucket) =>
      paisa(buckets[bucket]),
    ),
  );
}

const crumbs = [
  { label: "Purchasing", href: "/purchasing" },
  { label: "Payables", href: "/purchasing/payables" },
];

function useBranchOptions() {
  const { me } = useSession();
  return [
    { value: "all", label: "Every branch" },
    ...me.branches.map((branch) => ({
      value: branch.id,
      label: `${branch.code} · ${branch.name}`,
    })),
  ];
}

function scopeOf(branches: { id: string; code: string; name: string }[], id: string) {
  const branch = branches.find((entry) => entry.id === id);
  return branch ? `${branch.code} · ${branch.name}` : "Every branch";
}

/** PAY-02: what is owed to each supplier, by how long past due. */
export function PayablesAgeing() {
  const router = useRouter();
  const { me } = useSession();
  const options = useBranchOptions();
  const today = businessDateOf(new Date());
  const [filters, setFilters] = useQueryStates(
    { asOf: parseAsString.withDefault(today), branch: parseAsString.withDefault("") },
    { history: "replace" },
  );
  const report = useQuery({
    queryKey: ["purchasing", "ageing", filters.asOf, filters.branch],
    queryFn: () =>
      api.get<PayableAgeingDto>("/payables/ageing", {
        query: {
          ...(filters.asOf ? { asOf: filters.asOf } : {}),
          ...(filters.branch ? { branchId: filters.branch } : {}),
        },
      }),
  });
  const totals = report.data?.totals;
  const money = (value: number) => <Money value={paisa(value)} />;
  const columns: ReportColumn<PayableAgeingRowDto>[] = [
    {
      id: "supplier",
      header: "Supplier",
      cell: (row) => row.supplier.name,
      csv: (row) => row.supplier.name,
      compare: (a, b) => a.supplier.name.localeCompare(b.supplier.name, "en"),
    },
    ...PAYABLE_AGEING_BUCKETS.map((bucket): ReportColumn<PayableAgeingRowDto> => ({
      id: bucket,
      header: AGEING_LABELS[bucket],
      align: "right",
      cell: (row) => (row.buckets[bucket] ? money(row.buckets[bucket]) : "—"),
      csv: (row) => formatTakaPlain(paisa(row.buckets[bucket])),
      compare: (a, b) => a.buckets[bucket] - b.buckets[bucket],
      ...(totals
        ? {
            total: {
              display: money(totals[bucket]),
              csv: formatTakaPlain(paisa(totals[bucket])),
            },
          }
        : {}),
    })),
    {
      id: "open",
      header: "Owed",
      align: "right",
      cell: (row) => <span className="font-medium">{money(row.openPaisa)}</span>,
      csv: (row) => formatTakaPlain(paisa(row.openPaisa)),
      compare: (a, b) => a.openPaisa - b.openPaisa,
      ...(totals
        ? {
            total: {
              display: money(totals.openPaisa),
              csv: formatTakaPlain(paisa(totals.openPaisa)),
            },
          }
        : {}),
    },
    {
      id: "advance",
      header: "Advances paid",
      align: "right",
      cell: (row) => (row.advancePaisa ? money(row.advancePaisa) : "—"),
      csv: (row) => formatTakaPlain(paisa(row.advancePaisa)),
      compare: (a, b) => a.advancePaisa - b.advancePaisa,
      ...(totals
        ? {
            total: {
              display: money(totals.advancePaisa),
              csv: formatTakaPlain(paisa(totals.advancePaisa)),
            },
          }
        : {}),
    },
    {
      id: "bills",
      header: "Bills",
      align: "right",
      cell: (row) => row.bills.toLocaleString("en-US"),
      csv: (row) => row.bills,
      compare: (a, b) => a.bills - b.bills,
    },
  ];
  const overdue = totals ? overdueOf(totals) : paisa(0);
  return (
    <ReportLayout<PayableAgeingRowDto>
      title="Payables ageing"
      description="What the shop owes each supplier, by how many days the bills are past their due date (bill date plus the supplier's payment terms). Advances are shown beside, not taken off."
      breadcrumbs={[...crumbs.slice(0, 1), { label: "Payables ageing" }]}
      actions={[
        {
          label: "Payment calendar",
          icon: CalendarClock,
          onSelect: () => router.push("/purchasing/payables/calendar"),
        },
      ]}
      filters={
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ageing-as-of">As of</Label>
            <Input
              id="ageing-as-of"
              type="date"
              value={filters.asOf}
              max={today}
              onChange={(event) => void setFilters({ asOf: event.target.value || today })}
              className="w-44"
            />
          </div>
          <FilterBar
            filters={[
              {
                key: "branch",
                label: "Branch",
                value: filters.branch || "all",
                options,
                onChange: (value) => void setFilters({ branch: value === "all" ? "" : value }),
              },
            ]}
          />
        </div>
      }
      figures={[
        { label: "Owed to suppliers", value: money(totals?.openPaisa ?? 0) },
        {
          label: "Past due",
          value: <Money value={overdue} />,
          tone: overdue > 0 ? "negative" : "default",
        },
        {
          label: "Over 90 days",
          value: money(totals?.over90 ?? 0),
          tone: (totals?.over90 ?? 0) > 0 ? "negative" : "default",
        },
        { label: "Advances paid", value: money(totals?.advancePaisa ?? 0) },
      ]}
      columns={columns}
      rows={report.data?.rows}
      rowKey={(row) => row.supplier.id}
      rowHref={(row) => `/suppliers/${row.supplier.id}`}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "Nothing owed",
        description: "No supplier has an unpaid posted bill or an advance at this date.",
      }}
      exportName={`payables-ageing-${filters.asOf}`}
      period={`As of ${formatDate(filters.asOf)}`}
      scope={scopeOf([...me.branches], filters.branch)}
    />
  );
}

/** PAY-02: what falls due each day — open bills and cheques the shop has written. */
export function PaymentCalendar() {
  const router = useRouter();
  const { me } = useSession();
  const options = useBranchOptions();
  const today = businessDateOf(new Date());
  const [filters, setFilters] = useQueryStates(
    {
      from: parseAsString.withDefault(today),
      to: parseAsString.withDefault(addBusinessDays(today, 30)),
      branch: parseAsString.withDefault(""),
    },
    { history: "replace" },
  );
  const report = useQuery({
    queryKey: ["purchasing", "calendar", filters.from, filters.to, filters.branch],
    queryFn: () =>
      api.get<PaymentCalendarDto>("/payables/calendar", {
        query: {
          from: filters.from,
          to: filters.to,
          ...(filters.branch ? { branchId: filters.branch } : {}),
        },
      }),
  });
  const days = (report.data?.days ?? []).filter(
    (day) => day.bills.length > 0 || day.cheques.length > 0,
  );
  const billsTotal = addPaisa(...days.map((day) => paisa(day.billsPaisa)));
  const chequesTotal = addPaisa(...days.map((day) => paisa(day.chequesPaisa)));
  const columns: ReportColumn<PaymentCalendarDayDto>[] = [
    {
      id: "date",
      header: "Due",
      cell: (day) => <span className="whitespace-nowrap">{formatDate(day.date)}</span>,
      csv: (day) => day.date,
      compare: (a, b) => a.date.localeCompare(b.date),
    },
    {
      id: "bills",
      header: "Bills due",
      cell: (day) =>
        day.bills.length === 0 ? (
          "—"
        ) : (
          <ul className="flex flex-col gap-0.5">
            {day.bills.map((bill) => (
              <li key={bill.id} className="whitespace-nowrap">
                <Link
                  href={`/purchasing/receipts/${bill.id}`}
                  className="font-mono hover:underline"
                >
                  {bill.number ?? "—"}
                </Link>{" "}
                <span className="text-muted-foreground">{bill.supplier.name}</span>
              </li>
            ))}
          </ul>
        ),
      csv: (day) =>
        day.bills.map((bill) => `${bill.number ?? ""} ${bill.supplier.name}`.trim()).join("; "),
    },
    {
      id: "billsPaisa",
      header: "Bills",
      align: "right",
      cell: (day) => (day.billsPaisa ? <Money value={paisa(day.billsPaisa)} /> : "—"),
      csv: (day) => formatTakaPlain(paisa(day.billsPaisa)),
      compare: (a, b) => a.billsPaisa - b.billsPaisa,
      total: { display: <Money value={billsTotal} />, csv: formatTakaPlain(billsTotal) },
    },
    {
      id: "cheques",
      header: "Cheques written",
      cell: (day) =>
        day.cheques.length === 0 ? (
          "—"
        ) : (
          <ul className="flex flex-col gap-0.5">
            {day.cheques.map((cheque) => (
              <li key={cheque.id} className="whitespace-nowrap">
                {cheque.bank} {cheque.number}{" "}
                <span className="text-muted-foreground">{cheque.partyName}</span>
              </li>
            ))}
          </ul>
        ),
      csv: (day) =>
        day.cheques
          .map((cheque) => `${cheque.bank} ${cheque.number} ${cheque.partyName}`)
          .join("; "),
    },
    {
      id: "chequesPaisa",
      header: "Cheques",
      align: "right",
      cell: (day) => (day.chequesPaisa ? <Money value={paisa(day.chequesPaisa)} /> : "—"),
      csv: (day) => formatTakaPlain(paisa(day.chequesPaisa)),
      compare: (a, b) => a.chequesPaisa - b.chequesPaisa,
      total: { display: <Money value={chequesTotal} />, csv: formatTakaPlain(chequesTotal) },
    },
  ];
  const overdue = report.data?.overdue;
  return (
    <ReportLayout<PaymentCalendarDayDto>
      title="Payment calendar"
      description="Bills falling due and cheques the shop has written, day by day, so the bank and the safe hold enough."
      breadcrumbs={[...crumbs, { label: "Calendar" }]}
      actions={[
        {
          label: "Payables ageing",
          icon: Layers,
          onSelect: () => router.push("/purchasing/payables"),
        },
      ]}
      filters={
        <FilterBar
          dateRange={{
            from: filters.from,
            to: filters.to,
            onChange: ({ from, to }) =>
              void setFilters({ from: from || today, to: to || addBusinessDays(today, 30) }),
          }}
          filters={[
            {
              key: "branch",
              label: "Branch",
              value: filters.branch || "all",
              options,
              onChange: (value) => void setFilters({ branch: value === "all" ? "" : value }),
            },
          ]}
        />
      }
      figures={[
        {
          label: "Already past due",
          value: <Money value={paisa(overdue?.openPaisa ?? 0)} />,
          hint: `${overdue?.bills ?? 0} bill${overdue?.bills === 1 ? "" : "s"} before ${formatDate(filters.from)}`,
          tone: (overdue?.openPaisa ?? 0) > 0 ? "negative" : "default",
        },
        { label: "Bills due", value: <Money value={billsTotal} /> },
        { label: "Cheques to clear", value: <Money value={chequesTotal} /> },
        { label: "Days with payments", value: days.length.toLocaleString("en-US") },
      ]}
      columns={columns}
      rows={report.isPending ? undefined : days}
      rowKey={(day) => day.date}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "Nothing falls due",
        description: "No open bill or written cheque falls due in these dates.",
      }}
      exportName={`payment-calendar-${filters.from}-${filters.to}`}
      period={`${formatDate(filters.from)} – ${formatDate(filters.to)}`}
      scope={scopeOf([...me.branches], filters.branch)}
    />
  );
}
