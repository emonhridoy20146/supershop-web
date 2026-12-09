"use client";

import {
  formatQty,
  formatTakaPlain,
  MESSAGE_CHANNEL_LABELS,
  milliQty,
  paisa,
  PROMOTION_BASELINE_DAYS,
  PROMOTION_TYPE_LABELS,
  type CampaignEffectivenessRowDto,
  type PromotionEffectivenessRowDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Money } from "@/components/money";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { useSession } from "@/features/auth/session";
import { formatDate, formatPercent } from "@/lib/format";
import {
  campaignTotals,
  promotionTotals,
  RESPONSE_WINDOW_CHOICES,
  responseWindowOf,
  returnText,
} from "./effectiveness-model";
import {
  INSIGHTS,
  insightQuery,
  PeriodFilters,
  periodText,
  Tone,
  usePeriodState,
  useScopeText,
} from "./insight-parts";
import { changeText, changeTone, periodQuery } from "./insights-model";

/**
 * MKT-09 (D-179): did a promotion or a campaign pay? Every figure comes from the server; the
 * totals above the table add the rows with the shared money helpers.
 */

const money = (value: number) => <Money value={paisa(value)} />;
const plain = (value: number) => formatTakaPlain(paisa(value));
const moneyOrDash = (value: number | null) => (value === null ? "—" : money(value));
const plainOrBlank = (value: number | null) => (value === null ? "" : plain(value));
const qty = (value: number) => formatQty(milliQty(value));
const count = (value: number) => value.toLocaleString("en-US");
const percentOrDash = (bp: number | null) => (bp === null ? "—" : formatPercent(bp));
const byNumber = (a: number | null, b: number | null) => (a ?? -Infinity) - (b ?? -Infinity);

function NameLink({ href, name, allowed }: { href: string; name: string; allowed: boolean }) {
  if (!allowed) return <span className="font-medium">{name}</span>;
  return (
    <Link href={href} className="font-medium underline-offset-4 hover:underline">
      {name}
    </Link>
  );
}

// Promotions ---------------------------------------------------------------------------------------

export function PromotionResults() {
  const { can } = useSession();
  const { period, set } = usePeriodState({});
  const query = periodQuery(period);
  const report = useQuery(
    insightQuery<PromotionEffectivenessRowDto[]>(
      "promotions",
      "/analytics/effectiveness/promotions",
      query,
    ),
  );
  const scope = useScopeText(period.branchId);
  const seesCost = can("report.profit");
  const opensPromotions = can("promotion.view");
  const rows = report.data;
  const totals = rows ? promotionTotals(rows) : null;
  const columns: ReportColumn<PromotionEffectivenessRowDto>[] = [
    {
      id: "promotion",
      header: "Promotion",
      cell: (row) => (
        <span className="flex min-w-40 flex-col">
          <NameLink
            href={`/promotions/${row.promotion.id}`}
            name={row.promotion.name}
            allowed={opensPromotions}
          />
          <span className="text-xs text-muted-foreground">
            {PROMOTION_TYPE_LABELS[row.promotion.type]} · {periodText(row.from, row.to)}
          </span>
        </span>
      ),
      csv: (row) => row.promotion.name,
      compare: (a, b) => a.promotion.name.localeCompare(b.promotion.name),
    },
    {
      id: "bills",
      header: "Bills",
      align: "right",
      cell: (row) => count(row.bills),
      csv: (row) => String(row.bills),
      compare: (a, b) => a.bills - b.bills,
    },
    {
      id: "sales",
      header: "Sold on it",
      align: "right",
      cell: (row) => money(row.salesPaisa),
      csv: (row) => plain(row.salesPaisa),
      compare: (a, b) => a.salesPaisa - b.salesPaisa,
    },
    {
      id: "cost",
      header: "Cost to us",
      align: "right",
      cell: (row) => (
        <span className="flex flex-col items-end">
          {money(row.costPaisa)}
          {row.fundedPaisa > 0 ? (
            <span className="text-xs text-muted-foreground">
              {money(row.fundedPaisa)} paid back
            </span>
          ) : null}
        </span>
      ),
      csv: (row) => plain(row.costPaisa),
      compare: (a, b) => a.costPaisa - b.costPaisa,
    },
    {
      id: "daily",
      header: "Sold a day",
      align: "right",
      cell: (row) => (
        <span className="flex flex-col items-end">
          {qty(row.dailyMilli)}
          <span className="text-xs text-muted-foreground">
            usually {qty(row.baselineDailyMilli)}
          </span>
        </span>
      ),
      csv: (row) => qty(row.dailyMilli),
      compare: (a, b) => a.dailyMilli - b.dailyMilli,
    },
    {
      id: "uplift",
      header: "Lift",
      align: "right",
      cell: (row) => <Tone tone={changeTone(row.upliftBp)}>{changeText(row.upliftBp)}</Tone>,
      csv: (row) => changeText(row.upliftBp),
      compare: (a, b) => byNumber(a.upliftBp, b.upliftBp),
    },
    ...(seesCost
      ? ([
          {
            id: "incremental",
            header: "Extra margin",
            align: "right",
            cell: (row) =>
              row.incrementalMarginPaisa === null ? (
                "—"
              ) : (
                <Tone tone={row.incrementalMarginPaisa < 0 ? "destructive" : "success"}>
                  {money(row.incrementalMarginPaisa)}
                </Tone>
              ),
            csv: (row) => plainOrBlank(row.incrementalMarginPaisa),
            compare: (a, b) => byNumber(a.incrementalMarginPaisa, b.incrementalMarginPaisa),
          },
        ] satisfies ReportColumn<PromotionEffectivenessRowDto>[])
      : []),
    {
      id: "coupons",
      header: "Coupons used",
      align: "right",
      cell: (row) =>
        row.couponsIssued === 0
          ? "—"
          : `${count(row.couponsRedeemed)} of ${count(row.couponsIssued)} (${percentOrDash(row.redemptionBp)})`,
      csv: (row) => `${row.couponsRedeemed}/${row.couponsIssued}`,
      compare: (a, b) => byNumber(a.redemptionBp, b.redemptionBp),
    },
  ];
  return (
    <ReportLayout<PromotionEffectivenessRowDto>
      title="Promotion results"
      description={`The promotions that ran in these days: their bills and sales, what they cost after supplier funding, and their products' daily sales against the ${PROMOTION_BASELINE_DAYS} days before each started.`}
      breadcrumbs={[
        { label: "Analytics", href: "/analytics" },
        { label: "Insights", href: INSIGHTS },
        { label: "Promotion results" },
      ]}
      filters={<PeriodFilters period={period} set={set} />}
      figures={
        totals && rows
          ? [
              { label: "Promotions", value: count(rows.length) },
              { label: "Sold on them", value: money(totals.salesPaisa) },
              { label: "Cost to us", value: money(totals.costPaisa) },
              ...(seesCost
                ? [
                    {
                      label: "Extra margin",
                      value: moneyOrDash(totals.incrementalMarginPaisa),
                      tone:
                        totals.incrementalMarginPaisa !== null && totals.incrementalMarginPaisa < 0
                          ? ("negative" as const)
                          : ("default" as const),
                    },
                  ]
                : [{ label: "Coupons used", value: count(totals.couponsRedeemed) }]),
            ]
          : []
      }
      columns={columns}
      rows={rows}
      rowKey={(row) => row.promotion.id}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "No promotion ran in these days",
        description: "Choose other days or another branch.",
      }}
      exportName="promotion-results"
      period={periodText(period.from, period.to)}
      scope={scope}
    />
  );
}

// Campaigns ----------------------------------------------------------------------------------------

export function CampaignResults() {
  const { can } = useSession();
  const { period, values, set } = usePeriodState({ window: "14" });
  const windowDays = responseWindowOf(values.window);
  const query = { from: period.from, to: period.to, windowDays };
  const report = useQuery(
    insightQuery<CampaignEffectivenessRowDto[]>(
      "campaigns",
      "/analytics/effectiveness/campaigns",
      query,
    ),
  );
  const opensCampaigns = can("campaign.view");
  const rows = report.data;
  const totals = rows ? campaignTotals(rows) : null;
  const columns: ReportColumn<CampaignEffectivenessRowDto>[] = [
    {
      id: "campaign",
      header: "Campaign",
      cell: (row) => (
        <span className="flex min-w-40 flex-col">
          <NameLink
            href={`/marketing/campaigns/${row.campaign.id}`}
            name={row.campaign.name}
            allowed={opensCampaigns}
          />
          <span className="text-xs text-muted-foreground">
            {MESSAGE_CHANNEL_LABELS[row.channel]}
            {row.launchedAt ? ` · ${formatDate(row.launchedAt)}` : ""}
          </span>
        </span>
      ),
      csv: (row) => row.campaign.name,
      compare: (a, b) => a.campaign.name.localeCompare(b.campaign.name),
    },
    {
      id: "sent",
      header: "Sent",
      align: "right",
      cell: (row) => (
        <span className="flex flex-col items-end">
          {count(row.sent)}
          {row.failed > 0 ? (
            <span className="text-xs text-muted-foreground">{count(row.failed)} failed</span>
          ) : null}
        </span>
      ),
      csv: (row) => String(row.sent),
      compare: (a, b) => a.sent - b.sent,
    },
    {
      id: "responders",
      header: "Bought after",
      align: "right",
      cell: (row) => `${count(row.responders)} (${percentOrDash(row.responseBp)})`,
      csv: (row) => String(row.responders),
      compare: (a, b) => byNumber(a.responseBp, b.responseBp),
    },
    {
      id: "revenue",
      header: "They spent",
      align: "right",
      cell: (row) => money(row.revenuePaisa),
      csv: (row) => plain(row.revenuePaisa),
      compare: (a, b) => a.revenuePaisa - b.revenuePaisa,
    },
    {
      id: "cost",
      header: "Message cost",
      align: "right",
      cell: (row) => money(row.costPaisa),
      csv: (row) => plain(row.costPaisa),
      compare: (a, b) => a.costPaisa - b.costPaisa,
    },
    {
      id: "discount",
      header: "Coupon discount",
      align: "right",
      cell: (row) =>
        row.couponsIssued === 0 ? (
          "—"
        ) : (
          <span className="flex flex-col items-end">
            {money(row.discountPaisa)}
            <span className="text-xs text-muted-foreground">
              {count(row.couponsRedeemed)} of {count(row.couponsIssued)} used
            </span>
          </span>
        ),
      csv: (row) => plain(row.discountPaisa),
      compare: (a, b) => a.discountPaisa - b.discountPaisa,
    },
    {
      id: "return",
      header: "Return",
      align: "right",
      cell: (row) => returnText(row.revenuePerCostBp),
      csv: (row) => returnText(row.revenuePerCostBp),
      compare: (a, b) => byNumber(a.revenuePerCostBp, b.revenuePerCostBp),
    },
  ];
  return (
    <ReportLayout<CampaignEffectivenessRowDto>
      title="Campaign results"
      description="Campaigns launched in these days: who bought within the window after their message, what they spent, and the return on the message cost and coupon discount."
      breadcrumbs={[
        { label: "Analytics", href: "/analytics" },
        { label: "Insights", href: INSIGHTS },
        { label: "Campaign results" },
      ]}
      filters={
        <PeriodFilters
          period={period}
          set={set}
          branch={false}
          selects={[
            {
              key: "window",
              label: "Counts as a response",
              value: windowDays,
              options: RESPONSE_WINDOW_CHOICES.map((days) => ({
                value: days,
                label: `Bought within ${days} days`,
              })),
              onChange: (next) => set({ window: next }),
            },
          ]}
        />
      }
      figures={
        totals && rows
          ? [
              { label: "Campaigns", value: count(rows.length) },
              { label: "Messages sent", value: count(totals.sent) },
              { label: "Bought after", value: count(totals.responders) },
              { label: "They spent", value: money(totals.revenuePaisa) },
            ]
          : []
      }
      columns={columns}
      rows={rows}
      rowKey={(row) => row.campaign.id}
      loading={report.isPending}
      error={report.error}
      onRetry={() => void report.refetch()}
      empty={{
        title: "No campaign was launched in these days",
        description: "Choose other days.",
      }}
      exportName="campaign-results"
      period={periodText(period.from, period.to)}
      scope="Every branch"
    />
  );
}
