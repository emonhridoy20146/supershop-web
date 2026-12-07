"use client";

import {
  businessDateOf,
  formatQty,
  formatTakaPlain,
  milliQty,
  paisa,
  type StaffPerformanceRowDto,
  type SupplierScorecardRowDto,
  type WarehouseScorecardRowDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Truck, UserCheck, Warehouse } from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryStates } from "nuqs";
import type { ReactNode } from "react";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { SectionTabs } from "@/components/section-tabs";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatPercent } from "@/lib/format";
import { ALL_BRANCHES } from "./api";
import { defaultExecutivePeriod } from "./executive-model";
import { changeText, minutesText, parsePeriod, periodQuery, scoreTone } from "./insights-model";
import { PeriodFields } from "./period-fields";

export const SCORECARDS = "/analytics/scorecards";

const money = (value: number) => <Money value={paisa(value)} />;
const plain = (value: number) => formatTakaPlain(paisa(value));
const qty = (value: number) => formatQty(milliQty(value));
const count = (value: number) => value.toLocaleString("en-US");
const percentOrDash = (bp: number | null) => (bp === null ? "—" : formatPercent(bp));
const byNumber = (a: number | null, b: number | null) => (a ?? -Infinity) - (b ?? -Infinity);

/** The scorecards' own tabs. */
export function ScorecardsNav() {
  return (
    <SectionTabs
      label="Scorecards"
      tabs={[
        { href: `${SCORECARDS}/suppliers`, label: "Suppliers", icon: Truck },
        { href: `${SCORECARDS}/warehouses`, label: "Warehouses", icon: Warehouse },
        { href: `${SCORECARDS}/staff`, label: "Staff", icon: UserCheck },
      ]}
    />
  );
}

function Score({ score }: { score: number | null }) {
  if (score === null) return <span className="text-muted-foreground">—</span>;
  return <Badge tone={scoreTone(score)}>{score}</Badge>;
}

function OfCount({ bp, part, whole }: { bp: number | null; part: number; whole: number }) {
  return (
    <span className="flex flex-col items-end">
      <span className="tabular-nums">{percentOrDash(bp)}</span>
      <span className="text-xs text-muted-foreground">
        {count(part)} of {count(whole)}
      </span>
    </span>
  );
}

function periodDefaults(): { from: string; to: string } {
  return defaultExecutivePeriod(businessDateOf(new Date()));
}

function useBranchOptions(): { value: string; label: string }[] {
  const { me } = useSession();
  return [
    { value: "", label: "Every branch" },
    ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
  ];
}

// Suppliers (SRM-06) -----------------------------------------------------------------------------

const supplierColumns: ColumnDef<SupplierScorecardRowDto>[] = [
  {
    id: "name",
    header: "Supplier",
    cell: ({ row }) => (
      <Link
        href={`/suppliers/${row.original.supplier.id}`}
        className="font-medium underline-offset-2 hover:underline"
      >
        {row.original.supplier.name}
      </Link>
    ),
    meta: { label: "Supplier", sortField: "name", csv: (row) => row.supplier.name },
  },
  {
    id: "score",
    header: "Score",
    cell: ({ row }) => <Score score={row.original.score} />,
    meta: {
      label: "Score",
      sortField: "score",
      align: "right",
      csv: (row) => (row.score === null ? "" : String(row.score)),
    },
  },
  {
    id: "onTime",
    header: "On time",
    cell: ({ row }) => (
      <OfCount
        bp={row.original.onTimeBp}
        part={row.original.ordersOnTime}
        whole={row.original.ordersDue}
      />
    ),
    meta: {
      label: "On time",
      sortField: "onTime",
      align: "right",
      csv: (row) => percentOrDash(row.onTimeBp),
    },
  },
  {
    id: "fillRate",
    header: "Fill rate",
    cell: ({ row }) => percentOrDash(row.original.fillRateBp),
    meta: {
      label: "Fill rate",
      sortField: "fillRate",
      align: "right",
      csv: (row) => percentOrDash(row.fillRateBp),
    },
  },
  {
    id: "purchases",
    header: "Bought",
    cell: ({ row }) => money(row.original.purchasesPaisa),
    meta: {
      label: "Bought",
      sortField: "purchases",
      align: "right",
      csv: (row) => plain(row.purchasesPaisa),
    },
  },
  {
    id: "rejected",
    header: "Sent back",
    cell: ({ row }) => (
      <span className="flex flex-col items-end">
        {money(row.original.rejectedPaisa)}
        <span className="text-xs text-muted-foreground">
          {percentOrDash(row.original.rejectBp)}
        </span>
      </span>
    ),
    meta: {
      label: "Sent back",
      align: "right",
      lowPriority: true,
      csv: (row) => plain(row.rejectedPaisa),
    },
  },
  {
    id: "price",
    header: "Price steady",
    cell: ({ row }) => (
      <span className="flex flex-col items-end">
        {percentOrDash(row.original.priceStabilityBp)}
        <span className="text-xs text-muted-foreground">
          cost {changeText(row.original.avgCostChangeBp)}
        </span>
      </span>
    ),
    meta: {
      label: "Price steady",
      align: "right",
      lowPriority: true,
      csv: (row) => percentOrDash(row.priceStabilityBp),
    },
  },
  {
    id: "claims",
    header: "Claims",
    cell: ({ row }) =>
      row.original.claims === 0 ? (
        "None"
      ) : (
        <span className="flex flex-col items-end">
          {count(row.original.claims)}
          <span className="text-xs text-muted-foreground">{money(row.original.claimPaisa)}</span>
        </span>
      ),
    meta: { label: "Claims", align: "right", lowPriority: true, csv: (row) => String(row.claims) },
  },
];

export function SupplierScorecards() {
  const defaults = periodDefaults();
  const branchOptions = useBranchOptions();
  const screen = useListScreen<SupplierScorecardRowDto>({
    screen: "analytics.scorecards.suppliers",
    path: "/analytics/scorecards/suppliers",
    queryKey: (query) => ["analytics", "scorecards", "suppliers", query],
    sort: "-purchases",
    filters: { from: defaults.from, to: defaults.to, branchId: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Supplier scorecards"
        description="Each supplier's deliveries in the period: on time and in full, what was sent back, how steady the prices were and the claims raised. The score weighs them as set on the rules page."
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "Scorecards", href: SCORECARDS },
          { label: "Suppliers" },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={supplierColumns}
        getRowId={(row) => row.supplier.id}
        caption="Supplier scorecards"
        exportName="supplier-scorecards"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: branchOptions,
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            dateRange={{
              from: state.filters.from ?? defaults.from,
              to: state.filters.to ?? defaults.to,
              onChange: ({ from, to }) =>
                update({ from: from || defaults.from, to: to || defaults.to }),
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{row.supplier.name}</span>
              <Score score={row.score} />
            </div>
            <span className="text-sm text-muted-foreground">
              On time {percentOrDash(row.onTimeBp)} · fill {percentOrDash(row.fillRateBp)} · bought{" "}
              {money(row.purchasesPaisa)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Truck}
            title={screen.filtered ? "No suppliers match" : "No deliveries in this period"}
            description="Choose other days or another branch."
          />
        }
      />
    </>
  );
}

// Warehouses (WMS-12) ----------------------------------------------------------------------------

function periodText(from: string, to: string): string {
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
}

export function WarehouseScorecards() {
  const [raw, setRaw] = useQueryStates(
    { from: parseAsString, to: parseAsString, branch: parseAsString },
    { history: "replace" },
  );
  const period = parsePeriod(raw, businessDateOf(new Date()));
  const query = periodQuery(period);
  const report = useQuery({
    queryKey: ["analytics", "scorecards", "warehouses", query],
    queryFn: () =>
      api.get<WarehouseScorecardRowDto[]>("/analytics/scorecards/warehouses", {
        ...ALL_BRANCHES,
        query,
      }),
  });
  const columns: ReportColumn<WarehouseScorecardRowDto>[] = [
    {
      id: "branch",
      header: "Warehouse",
      cell: (row) => <span className="font-medium">{row.branch.name}</span>,
      csv: (row) => row.branch.name,
      compare: (a, b) => a.branch.name.localeCompare(b.branch.name),
    },
    {
      id: "pickLists",
      header: "Pick lists",
      align: "right",
      cell: (row) => count(row.pickLists),
      csv: (row) => row.pickLists,
      compare: (a, b) => a.pickLists - b.pickLists,
    },
    {
      id: "accuracy",
      header: "Pick accuracy",
      align: "right",
      cell: (row) => (
        <OfCount bp={row.pickAccuracyBp} part={row.exactLines} whole={row.pickLines} />
      ),
      csv: (row) => percentOrDash(row.pickAccuracyBp),
      compare: (a, b) => byNumber(a.pickAccuracyBp, b.pickAccuracyBp),
    },
    {
      id: "fill",
      header: "Fill rate",
      align: "right",
      cell: (row) => (
        <span className="flex flex-col items-end">
          {percentOrDash(row.fillRateBp)}
          <span className="text-xs text-muted-foreground">
            {qty(row.pickedMilli)} of {qty(row.orderedMilli)}
          </span>
        </span>
      ),
      csv: (row) => percentOrDash(row.fillRateBp),
      compare: (a, b) => byNumber(a.fillRateBp, b.fillRateBp),
    },
    {
      id: "putaways",
      header: "Put-aways",
      align: "right",
      cell: (row) => count(row.putaways),
      csv: (row) => row.putaways,
      compare: (a, b) => a.putaways - b.putaways,
    },
    {
      id: "dock",
      header: "Dock to stock",
      align: "right",
      cell: (row) => minutesText(row.dockToStockMinutes),
      csv: (row) => row.dockToStockMinutes,
      compare: (a, b) => byNumber(a.dockToStockMinutes, b.dockToStockMinutes),
    },
    {
      id: "space",
      header: "Space used now",
      align: "right",
      cell: (row) => percentOrDash(row.spaceUtilisationBp),
      csv: (row) => percentOrDash(row.spaceUtilisationBp),
      compare: (a, b) => byNumber(a.spaceUtilisationBp, b.spaceUtilisationBp),
    },
  ];
  const { me } = useSession();
  const scope = period.branchId
    ? (me.branches.find((branch) => branch.id === period.branchId)?.name ?? "One warehouse")
    : "Every warehouse";
  return (
    <ReportLayout<WarehouseScorecardRowDto>
      title="Warehouse scorecards"
      description="Each warehouse's picking in the period — lines picked exactly as listed and quantity filled — how long received goods take to be put away, and how full the bins with a capacity are now."
      breadcrumbs={[
        { label: "Analytics", href: "/analytics" },
        { label: "Scorecards", href: SCORECARDS },
        { label: "Warehouses" },
      ]}
      filters={
        <PeriodFields
          from={period.from}
          to={period.to}
          stock={false}
          onChange={(range) => void setRaw(range)}
        />
      }
      figures={report.data ? [{ label: "Warehouses", value: count(report.data.length) }] : []}
      columns={columns}
      rows={report.data}
      rowKey={(row) => row.branch.id}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "No warehouses",
        description: "Warehouse scorecards appear once a branch of type warehouse picks orders.",
      }}
      exportName="warehouse-scorecards"
      period={periodText(period.from, period.to)}
      scope={scope}
    />
  );
}

// Staff (HRM-12) ---------------------------------------------------------------------------------

function hoursText(minutes: number): string {
  return minutesText(minutes);
}

function Attendance({ row }: { row: StaffPerformanceRowDto }): ReactNode {
  if (row.attendanceBp === null) return <span className="text-muted-foreground">No record</span>;
  return (
    <span className="flex flex-col items-end">
      {formatPercent(row.attendanceBp)}
      <span className="text-xs text-muted-foreground">
        {row.attendance.late} late · {row.attendance.absent} absent
      </span>
    </span>
  );
}

const staffColumns: ColumnDef<StaffPerformanceRowDto>[] = [
  {
    id: "name",
    header: "Staff",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.user.name}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {row.original.employee?.code ?? ""}
        </span>
      </span>
    ),
    meta: { label: "Staff", sortField: "name", csv: (row) => row.user.name },
  },
  {
    id: "shifts",
    header: "On shift",
    cell: ({ row }) =>
      `${hoursText(row.original.minutesOnShift)} · ${count(row.original.shifts)} shifts`,
    meta: { label: "On shift", lowPriority: true, csv: (row) => String(row.minutesOnShift) },
  },
  {
    id: "sales",
    header: "Sales",
    cell: ({ row }) => (
      <span className="flex flex-col items-end">
        {money(row.original.salesPaisa)}
        <span className="text-xs text-muted-foreground">{count(row.original.bills)} bills</span>
      </span>
    ),
    meta: {
      label: "Sales",
      sortField: "sales",
      align: "right",
      csv: (row) => plain(row.salesPaisa),
    },
  },
  {
    id: "salesPerHour",
    header: "Per hour",
    cell: ({ row }) =>
      row.original.salesPerHourPaisa === null ? "—" : money(row.original.salesPerHourPaisa),
    meta: {
      label: "Per hour",
      sortField: "salesPerHour",
      align: "right",
      csv: (row) => (row.salesPerHourPaisa === null ? "" : plain(row.salesPerHourPaisa)),
    },
  },
  {
    id: "itemsPerMinute",
    header: "Items a minute",
    cell: ({ row }) =>
      row.original.itemsPerMinuteMilli === null ? "—" : qty(row.original.itemsPerMinuteMilli),
    meta: {
      label: "Items a minute",
      sortField: "itemsPerMinute",
      align: "right",
      lowPriority: true,
      csv: (row) => (row.itemsPerMinuteMilli === null ? "" : qty(row.itemsPerMinuteMilli)),
    },
  },
  {
    id: "voidRate",
    header: "Voids",
    cell: ({ row }) => (
      <span className="flex flex-col items-end">
        {percentOrDash(row.original.voidRateBp)}
        <span className="text-xs text-muted-foreground">{count(row.original.voids)}</span>
      </span>
    ),
    meta: {
      label: "Voids",
      sortField: "voidRate",
      align: "right",
      csv: (row) => percentOrDash(row.voidRateBp),
    },
  },
  {
    id: "attendance",
    header: "Attendance",
    cell: ({ row }) => <Attendance row={row.original} />,
    meta: {
      label: "Attendance",
      align: "right",
      lowPriority: true,
      csv: (row) => percentOrDash(row.attendanceBp),
    },
  },
];

export function StaffScorecards() {
  const defaults = periodDefaults();
  const branchOptions = useBranchOptions();
  const screen = useListScreen<StaffPerformanceRowDto>({
    screen: "analytics.scorecards.staff",
    path: "/analytics/scorecards/staff",
    queryKey: (query) => ["analytics", "scorecards", "staff", query],
    sort: "-sales",
    filters: { from: defaults.from, to: defaults.to, branchId: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Staff performance"
        description="Each cashier's time on shift, sales (after returns, without VAT), pace, voids and attendance in the period. Figures to coach with, read alongside loss prevention."
        breadcrumbs={[
          { label: "Analytics", href: "/analytics" },
          { label: "Scorecards", href: SCORECARDS },
          { label: "Staff" },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={staffColumns}
        getRowId={(row) => row.user.id}
        caption="Staff performance"
        exportName="staff-performance"
        toolbar={
          <FilterBar
            search={{ value: state.q, onChange: (q) => update({ q }), placeholder: "Search staff" }}
            filters={[
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: branchOptions,
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            dateRange={{
              from: state.filters.from ?? defaults.from,
              to: state.filters.to ?? defaults.to,
              onChange: ({ from, to }) =>
                update({ from: from || defaults.from, to: to || defaults.to }),
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <span className="font-medium">{row.user.name}</span>
            <span className="text-sm text-muted-foreground">
              {money(row.salesPaisa)} · {count(row.bills)} bills · voids{" "}
              {percentOrDash(row.voidRateBp)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={UserCheck}
            title={screen.filtered ? "No staff match" : "No shifts in this period"}
            description="Choose other days or another branch."
          />
        }
      />
    </>
  );
}
