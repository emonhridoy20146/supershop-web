"use client";

import type { StatutoryComplaintCountsDto, StatutoryComplaintReportDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { ALL_BRANCHES } from "@/features/analytics/api";
import {
  PeriodFilters,
  periodText,
  usePeriodState,
  useScopeText,
} from "@/features/analytics/insight-parts";
import { api } from "@/lib/api";
import { serviceKeys } from "./api";
import { TICKETS } from "./nav";
import { complianceText, medianReplyText } from "./ticket-model";

type BranchRow = StatutoryComplaintReportDto["branches"][number];

const count = (value: number) => value.toLocaleString("en-US");

const counted = (
  id: keyof StatutoryComplaintCountsDto & string,
  header: string,
  pick: (row: BranchRow) => number,
): ReportColumn<BranchRow> => ({
  id,
  header,
  align: "right",
  cell: (row) => count(pick(row)),
  csv: (row) => pick(row),
  compare: (a, b) => pick(a) - pick(b),
});

const columns: ReportColumn<BranchRow>[] = [
  {
    id: "branch",
    header: "Branch",
    cell: (row) => row.branch.name,
    csv: (row) => row.branch.name,
    compare: (a, b) => a.branch.name.localeCompare(b.branch.name),
  },
  counted("received", "Received", (row) => row.received),
  counted("answeredInTime", "Answered in time", (row) => row.answeredInTime),
  counted("answeredLate", "Answered late", (row) => row.answeredLate),
  counted("waiting", "Waiting, not yet due", (row) => row.waiting),
  counted("overdue", "Overdue", (row) => row.overdue),
  {
    id: "compliance",
    header: "In time",
    align: "right",
    cell: (row) => complianceText(row.complianceBp),
    csv: (row) => complianceText(row.complianceBp),
    compare: (a, b) => (a.complianceBp ?? -1) - (b.complianceBp ?? -1),
  },
  {
    id: "median",
    header: "Median time to reply",
    align: "right",
    cell: (row) => medianReplyText(row.medianResponseMinutes),
    csv: (row) => row.medianResponseMinutes ?? "",
    compare: (a, b) => (a.medianResponseMinutes ?? -1) - (b.medianResponseMinutes ?? -1),
  },
];

/**
 * SVC-06 (D-219): how the shops kept the legal reply deadline for online complaints — received,
 * answered in time or late, still waiting, overdue — by branch, for the days they were opened.
 */
export function StatutoryComplaintReport() {
  const { period, set } = usePeriodState({});
  const query = {
    from: period.from,
    to: period.to,
    ...(period.branchId ? { branchId: period.branchId } : {}),
  };
  const scope = useScopeText(period.branchId);
  const report = useQuery({
    queryKey: [...serviceKeys.tickets, "statutory-report", query],
    queryFn: () =>
      api.get<StatutoryComplaintReportDto>("/tickets/statutory-report", {
        ...ALL_BRANCHES,
        query,
      }),
    enabled: Boolean(period.from && period.to),
  });
  const data = report.data;
  return (
    <ReportLayout<BranchRow>
      title="Online complaints and the legal deadline"
      description={`An online complaint (web shop, app, WhatsApp, e-mail, SMS, or about an online order) must have a reply within ${data ? `${data.responseHours} hours` : "the legal deadline"}. Counted by the day each complaint came in.`}
      breadcrumbs={[{ label: "Tickets", href: TICKETS }, { label: "Online complaints report" }]}
      filters={<PeriodFilters period={period} set={set} />}
      figures={
        data
          ? [
              { label: "Received", value: count(data.received) },
              {
                label: "Answered in time",
                value: complianceText(data.complianceBp),
                hint: `${count(data.answeredInTime)} in time · ${count(data.answeredLate)} late`,
              },
              {
                label: "Overdue now",
                value: count(data.overdue),
                tone: data.overdue > 0 ? "negative" : "default",
                hint: `${count(data.waiting)} waiting, not yet due`,
              },
              { label: "Median time to reply", value: medianReplyText(data.medianResponseMinutes) },
            ]
          : []
      }
      columns={columns}
      rows={data?.branches}
      rowKey={(row) => row.branch.id}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "No online complaints in these days",
        description:
          "Complaints from the web shop, the app, WhatsApp, e-mail or SMS, and any about an online order, are counted here. Try other dates.",
      }}
      exportName={`online-complaints-${period.from}-${period.to}`}
      period={periodText(period.from, period.to)}
      scope={scope}
    />
  );
}
