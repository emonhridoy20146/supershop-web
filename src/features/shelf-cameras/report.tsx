"use client";

import {
  SHELF_FINDING_STATUS_LABELS,
  SHELF_FINDING_STATUSES,
  type ShelfCameraReportDayDto,
} from "@supershop/shared";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { PeriodFilters, periodText, usePeriodState } from "@/features/analytics/insight-parts";
import { formatDate } from "@/lib/format";
import { usePilotReport } from "./api";
import { countsText, minutesText, osaText, SHELF_CAMERAS } from "./model";

const count = (value: number) => value.toLocaleString("en-US");

const columns: ReportColumn<ShelfCameraReportDayDto>[] = [
  {
    id: "date",
    header: "Day",
    cell: (day) => formatDate(day.date),
    csv: (day) => day.date,
    compare: (a, b) => a.date.localeCompare(b.date),
  },
  {
    id: "captures",
    header: "Pictures",
    align: "right",
    cell: (day) => count(day.captures),
    csv: (day) => day.captures,
    compare: (a, b) => a.captures - b.captures,
  },
  {
    id: "checked",
    header: "Slots checked",
    align: "right",
    cell: (day) => count(day.checkedSlots),
    csv: (day) => day.checkedSlots,
    compare: (a, b) => a.checkedSlots - b.checkedSlots,
  },
  {
    id: "onShelf",
    header: "On shelf",
    align: "right",
    cell: (day) => count(day.onShelfSlots),
    csv: (day) => day.onShelfSlots,
    compare: (a, b) => a.onShelfSlots - b.onShelfSlots,
  },
  {
    id: "osa",
    header: "Availability",
    align: "right",
    cell: (day) => osaText(day.osaBp),
    csv: (day) => osaText(day.osaBp),
    compare: (a, b) => (a.osaBp ?? -1) - (b.osaBp ?? -1),
  },
  {
    id: "findings",
    header: "Found",
    cell: (day) => <span className="text-sm">{countsText(day.findings)}</span>,
    csv: (day) => countsText(day.findings),
  },
];

/**
 * INT-17 (D-218): the pilot's scorecard — on-shelf availability by day, what the cameras found,
 * how it ended and how fast it was fixed, to decide whether to roll cameras out.
 */
export function ShelfPilotReport() {
  const { period, set } = usePeriodState({});
  const query = { from: period.from, to: period.to };
  const report = usePilotReport(query, Boolean(period.from && period.to));
  const data = report.data;
  return (
    <ReportLayout<ShelfCameraReportDayDto>
      title="Shelf camera pilot"
      description="On-shelf availability is the share of checked slots holding their planned item. Findings are those first seen in these days, by where they stand now."
      breadcrumbs={[{ label: "Shelf cameras", href: SHELF_CAMERAS }, { label: "Pilot report" }]}
      filters={<PeriodFilters period={period} set={set} branch={false} />}
      figures={
        data
          ? [
              { label: "Pictures", value: count(data.captures) },
              { label: "On-shelf availability", value: osaText(data.osaBp) },
              { label: "Median time to fix", value: minutesText(data.medianMinutesToFix) },
              {
                label: "Label prices off the till",
                value: count(data.priceMismatches),
                tone: data.priceMismatches > 0 ? "negative" : "default",
              },
              {
                label: "Findings",
                value: countsText(data.findings),
                hint: SHELF_FINDING_STATUSES.map(
                  (status) => `${SHELF_FINDING_STATUS_LABELS[status]}: ${data.outcomes[status]}`,
                ).join(" · "),
              },
            ]
          : []
      }
      columns={columns}
      rows={data?.days}
      rowKey={(day) => day.date}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "No pictures in these days",
        description:
          "The pilot store's cameras send pictures through the camera system. Try other dates, or check the cameras.",
      }}
      exportName={`shelf-camera-pilot-${period.from}-${period.to}`}
      period={periodText(period.from, period.to)}
      scope="The pilot store"
    />
  );
}
