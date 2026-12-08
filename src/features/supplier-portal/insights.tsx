"use client";

import {
  FUNDER_CLAIM_STATUS_LABELS,
  paisa,
  PORTAL_FORECAST_DEFAULT_DAYS,
  PROMOTION_TYPE_LABELS,
  type FunderClaimStatus,
  type PortalFunderClaimDetailDto,
  type PortalFunderClaimDto,
  type PortalForecastDto,
  type PortalNearExpiryDto,
  type PortalOrderPlanDto,
  type PortalPromotionResultDto,
  type PortalScorecardDto,
  type PortalSellThroughDto,
  type PortalVariantRefDto,
  type SupplierScoreWeights,
} from "@supershop/shared";
import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import {
  BadgePercent,
  CalendarRange,
  Gauge,
  HandCoins,
  Lock,
  PackageX,
  TrendingUp,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { SelectControl } from "@/features/settings/form-controls";
import { api, type Query } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { NO_BRANCH, usePortalDocument, usePortalList, usePortalSupplier } from "./api";
import {
  claimHref,
  dailyTotals,
  expiryText,
  EXPIRY_DAY_CHOICES,
  FORECAST_DAY_CHOICES,
  forecastDates,
  forecastQty,
  INSIGHT_MAX,
  INSIGHT_PATHS,
  percentText,
  periodProblem,
  PLAN_DECISION_LABELS,
  PLAN_DECISION_TONES,
  qtyText,
  SCORECARD_DEFAULT,
  SELL_THROUGH_DEFAULT,
  SELL_THROUGH_MAX,
  upliftText,
  YEAR_DEFAULT,
  type Period,
} from "./insights-model";
import { DateFilter, PortalList, Title } from "./pages";

/**
 * 7.E13 (D-211): what the shop shares with a supplier about its own products — sell-through and
 * near-expiry stock (SUP-11), promotion results and bill-back claims (SUP-12), the scorecard
 * (SUP-15), and the demand forecast with the open order plan (SUP-18). Quantities only.
 */

const CLAIM_TONES: Readonly<Record<FunderClaimStatus, "warning" | "success" | "neutral">> = {
  open: "warning",
  settled: "success",
  closed: "neutral",
};

const WEIGHT_LABELS: Readonly<Record<keyof SupplierScoreWeights, string>> = {
  onTimeBp: "Delivered on time",
  fillRateBp: "Delivered in full",
  qualityBp: "Few rejects",
  priceBp: "Steady prices",
  claimsBp: "Few claims",
};

const SKELETON_ROWS = 4;

function useInsight<T>(path: string, query: Query, enabled = true) {
  return useQuery({
    queryKey: ["portal", "insights", path, query],
    queryFn: () => api.get<T>(`/supplier-portal/${path}`, { ...NO_BRANCH, query }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** A query's loading, error and problem states; the content once it has data. */
function Loaded<T>({
  query,
  problem,
  rows = SKELETON_ROWS,
  children,
}: {
  query: UseQueryResult<T>;
  problem?: string;
  rows?: number;
  children: (data: T) => ReactNode;
}) {
  if (problem) return <Alert tone="warning" title={problem} />;
  if (query.isPending) return <PageSkeleton rows={rows} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}

/** SUP-06, SUP-18: a page the owner chooses whether to share with this supplier. */
function SharedOnly({ what, children }: { what: "stock" | "forecast"; children: ReactNode }) {
  const supplier = usePortalSupplier();
  if (supplier.isPending) return <PageSkeleton rows={3} />;
  if (supplier.isError)
    return <ErrorState error={supplier.error} onRetry={() => void supplier.refetch()} />;
  const shared = what === "stock" ? supplier.data.showStock : supplier.data.shareForecast === true;
  if (shared) return <>{children}</>;
  return (
    <EmptyState
      icon={Lock}
      title="The shop does not share this with you"
      description={
        what === "stock"
          ? "Stock and sales of your products are shared only when the shop chooses to. Ask your buyer."
          : "The demand forecast and order plan are shared only when the shop chooses to. Ask your buyer."
      }
    />
  );
}

interface InsightColumn<T> {
  readonly header: string;
  readonly cell: (row: T) => ReactNode;
  readonly align?: "right";
}

/** A short table from 768 px and cards below; every row shown (no paging). */
function InsightTable<T>({
  caption,
  rows,
  rowKey,
  columns,
  card,
}: {
  caption: string;
  rows: readonly T[];
  rowKey: (row: T) => string;
  columns: readonly InsightColumn<T>[];
  card: (row: T) => ReactNode;
}) {
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              {columns.map((column) => (
                <th
                  key={column.header}
                  scope="col"
                  className={`px-4 py-2 font-medium whitespace-nowrap ${column.align === "right" ? "text-right" : ""}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="border-b last:border-0">
                {columns.map((column) => (
                  <td
                    key={column.header}
                    className={`px-4 py-2 ${column.align === "right" ? "text-right whitespace-nowrap tabular-nums" : ""}`}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col divide-y md:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={rowKey(row)} className="flex flex-col gap-1 px-4 py-3 text-sm">
            {card(row)}
          </li>
        ))}
      </ul>
    </>
  );
}

function VariantName({ variant }: { variant: PortalVariantRefDto }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-medium break-words">
        {variant.productName}
        {variant.name && variant.name !== variant.productName ? ` · ${variant.name}` : ""}
      </span>
      <span className="font-mono text-xs text-muted-foreground">
        {variant.supplierSku ?? variant.sku}
      </span>
    </span>
  );
}

function CardRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right tabular-nums">{children}</span>
    </span>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function BranchSelect({
  id,
  value,
  onChange,
  branches,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  branches: readonly { id: string; name: string }[];
}) {
  const unique = [...new Map(branches.map((branch) => [branch.id, branch])).values()];
  return (
    <div className="flex w-full flex-col gap-1.5 sm:w-56">
      <Label htmlFor={id}>Branch</Label>
      <SelectControl
        id={id}
        value={value}
        onChange={onChange}
        placeholder="All branches"
        noneLabel="All branches"
        options={unique.map((branch) => ({ value: branch.id, label: branch.name }))}
      />
    </div>
  );
}

function periodText(period: { from: string; to: string }): string {
  return period.from === period.to
    ? formatDate(period.from)
    : `${formatDate(period.from)} – ${formatDate(period.to)}`;
}

// SUP-11 ---------------------------------------------------------------------------------------

export function PortalSellThrough() {
  return (
    <>
      <Title
        title="Sell-through"
        description="How your products sell at each branch and what is left on the shelves, to plan your deliveries."
      />
      <SharedOnly what="stock">
        <SellThrough />
      </SharedOnly>
    </>
  );
}

function SellThrough() {
  const [period, setPeriod] = useState<Period>(SELL_THROUGH_DEFAULT);
  const [branchId, setBranchId] = useState("");
  const problem = periodProblem(period, SELL_THROUGH_MAX);
  const range = { from: period.from, to: period.to };
  // Unfiltered, for the branch choices; the same request when no branch is chosen.
  const all = useInsight<PortalSellThroughDto>("sell-through", range, !problem);
  const shown = useInsight<PortalSellThroughDto>(
    "sell-through",
    { ...range, branchId: branchId || undefined },
    !problem,
  );
  const branches = (all.data?.branches ?? []).map((row) => row.branch);
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <DateFilter from={period.from} to={period.to} onChange={setPeriod} />
        <BranchSelect
          id="sell-through-branch"
          value={branchId}
          onChange={setBranchId}
          branches={branches}
        />
      </div>
      <Loaded query={shown} problem={problem}>
        {(data) => <SellThroughTables data={data} />}
      </Loaded>
      <NearExpiry branchId={branchId} />
    </>
  );
}

function SellThroughTables({ data }: { data: PortalSellThroughDto }) {
  if (data.variants.length === 0 && data.days.length === 0)
    return (
      <EmptyState
        icon={TrendingUp}
        title="Nothing sold in this period"
        description={`None of your products sold or was returned from ${periodText(data)}.`}
      />
    );
  const days = dailyTotals(data.days);
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">By branch</CardTitle>
          <CardDescription>
            Sell-through is what sold, net of returns, out of what sold and what is in stock now.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          <InsightTable
            caption="Sell-through by branch"
            rows={data.branches}
            rowKey={(row) => row.branch.id}
            columns={[
              { header: "Branch", cell: (row) => row.branch.name },
              { header: "Sold, net", align: "right", cell: (row) => qtyText(row.netMilli) },
              { header: "In stock now", align: "right", cell: (row) => qtyText(row.stockMilli) },
              {
                header: "Sell-through",
                align: "right",
                cell: (row) => percentText(row.sellThroughBp),
              },
            ]}
            card={(row) => (
              <>
                <span className="font-medium">{row.branch.name}</span>
                <CardRow label="Sold, net">{qtyText(row.netMilli)}</CardRow>
                <CardRow label="In stock now">{qtyText(row.stockMilli)}</CardRow>
                <CardRow label="Sell-through">{percentText(row.sellThroughBp)}</CardRow>
              </>
            )}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">By product</CardTitle>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          <InsightTable
            caption="Sell-through by product"
            rows={data.variants}
            rowKey={(row) => row.variant.id}
            columns={[
              { header: "Product", cell: (row) => <VariantName variant={row.variant} /> },
              {
                header: "Sold, net",
                align: "right",
                cell: (row) => qtyText(row.netMilli, row.variant.unitCode),
              },
              {
                header: "In stock now",
                align: "right",
                cell: (row) => qtyText(row.stockMilli, row.variant.unitCode),
              },
              {
                header: "Sell-through",
                align: "right",
                cell: (row) => percentText(row.sellThroughBp),
              },
            ]}
            card={(row) => (
              <>
                <VariantName variant={row.variant} />
                <CardRow label="Sold, net">{qtyText(row.netMilli, row.variant.unitCode)}</CardRow>
                <CardRow label="In stock now">
                  {qtyText(row.stockMilli, row.variant.unitCode)}
                </CardRow>
                <CardRow label="Sell-through">{percentText(row.sellThroughBp)}</CardRow>
              </>
            )}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">By day</CardTitle>
          <CardDescription>All the chosen branches together.</CardDescription>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          {days.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">No sales or returns.</p>
          ) : (
            <InsightTable
              caption="Sales by day"
              rows={days}
              rowKey={(row) => row.date}
              columns={[
                { header: "Date", cell: (row) => formatDate(row.date) },
                { header: "Sold", align: "right", cell: (row) => qtyText(row.soldMilli) },
                { header: "Returned", align: "right", cell: (row) => qtyText(row.returnedMilli) },
                { header: "Net", align: "right", cell: (row) => qtyText(row.netMilli) },
              ]}
              card={(row) => (
                <>
                  <span className="font-medium">{formatDate(row.date)}</span>
                  <CardRow label="Sold">{qtyText(row.soldMilli)}</CardRow>
                  <CardRow label="Returned">{qtyText(row.returnedMilli)}</CardRow>
                  <CardRow label="Net">{qtyText(row.netMilli)}</CardRow>
                </>
              )}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}

function NearExpiry({ branchId }: { branchId: string }) {
  const [within, setWithin] = useState("");
  const expiry = useInsight<PortalNearExpiryDto>("near-expiry", {
    withinDays: within || undefined,
    branchId: branchId || undefined,
  });
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="text-base">Near expiry</CardTitle>
          <CardDescription>
            Batches of your products at the shop that expire soon or have expired, to plan a return
            or a promotion.
          </CardDescription>
        </div>
        <div className="flex w-full flex-col gap-1.5 sm:w-48">
          <Label htmlFor="near-expiry-within">Expiring within</Label>
          <SelectControl
            id="near-expiry-within"
            value={within}
            onChange={setWithin}
            placeholder="The shop's setting"
            noneLabel="The shop's setting"
            options={EXPIRY_DAY_CHOICES.map((days) => ({
              value: String(days),
              label: `${days} days`,
            }))}
          />
        </div>
      </CardHeader>
      <CardContent className="p-0 sm:p-0">
        <Loaded query={expiry} rows={3}>
          {(data) =>
            data.rows.length === 0 ? (
              <EmptyState
                icon={PackageX}
                title="Nothing near expiry"
                description={`No batch of your products expires within ${data.withinDays} days.`}
              />
            ) : (
              <InsightTable
                caption="Near-expiry batches"
                rows={data.rows}
                rowKey={(row) =>
                  `${row.branch.id}:${row.variant.id}:${row.batchNo ?? ""}:${row.expiryDate}`
                }
                columns={[
                  { header: "Product", cell: (row) => <VariantName variant={row.variant} /> },
                  { header: "Branch", cell: (row) => row.branch.name },
                  { header: "Batch", cell: (row) => row.batchNo ?? "—" },
                  {
                    header: "Expires",
                    cell: (row) => <ExpiryCell date={row.expiryDate} daysLeft={row.daysLeft} />,
                  },
                  {
                    header: "Quantity",
                    align: "right",
                    cell: (row) => qtyText(row.qtyMilli, row.variant.unitCode),
                  },
                ]}
                card={(row) => (
                  <>
                    <VariantName variant={row.variant} />
                    <CardRow label="Branch">{row.branch.name}</CardRow>
                    <CardRow label="Batch">{row.batchNo ?? "—"}</CardRow>
                    <CardRow label="Expires">
                      <ExpiryCell date={row.expiryDate} daysLeft={row.daysLeft} />
                    </CardRow>
                    <CardRow label="Quantity">
                      {qtyText(row.qtyMilli, row.variant.unitCode)}
                    </CardRow>
                  </>
                )}
              />
            )
          }
        </Loaded>
      </CardContent>
    </Card>
  );
}

function ExpiryCell({ date, daysLeft }: { date: string; daysLeft: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {formatDate(date)}
      <Badge tone={daysLeft < 0 ? "destructive" : "warning"}>{expiryText(daysLeft)}</Badge>
    </span>
  );
}

// SUP-12 ---------------------------------------------------------------------------------------

export function PortalPromotionResults() {
  const [period, setPeriod] = useState<Period>(YEAR_DEFAULT);
  const problem = periodProblem(period, INSIGHT_MAX);
  const results = useInsight<PortalPromotionResultDto[]>(
    "promotion-results",
    { from: period.from, to: period.to },
    !problem,
  );
  return (
    <>
      <Title
        title="Promotions you fund"
        description="What each promotion sold against the days before it, what your share came to, and what the shop has claimed from you."
      />
      <DateFilter from={period.from} to={period.to} onChange={setPeriod} />
      <Loaded query={results} problem={problem}>
        {(data) =>
          data.length === 0 ? (
            <EmptyState
              icon={BadgePercent}
              title="No promotions you fund"
              description="None of the shop's promotions funded by you ran in this period."
            />
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Promotion results">
              {data.map((result) => (
                <li key={result.promotion.id}>
                  <PromotionResult result={result} />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </>
  );
}

function PromotionResult({ result }: { result: PortalPromotionResultDto }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base break-words">{result.promotion.name}</CardTitle>
          <Badge tone="info">{PROMOTION_TYPE_LABELS[result.promotion.type]}</Badge>
          <Badge tone={result.isActive ? "success" : "neutral"}>
            {result.isActive ? "Running" : "Not running"}
          </Badge>
        </div>
        <CardDescription>
          You fund {percentText(result.funderShareBp)} of the discount · from{" "}
          {formatDate(result.startsAt)}
          {result.endsAt ? ` to ${formatDate(result.endsAt)}` : ", no end date"} · in this period{" "}
          {periodText(result)} ({result.days} {result.days === 1 ? "day" : "days"})
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          <Fact label="Bills">{result.bills}</Fact>
          <Fact label="Sold">{qtyText(result.qtyMilli)}</Fact>
          <Fact label="Per day before">{qtyText(result.baselineDailyMilli)}</Fact>
          <Fact label="Per day while running">
            {qtyText(result.dailyMilli)}{" "}
            <span className="text-muted-foreground">({upliftText(result.upliftBp)})</span>
          </Fact>
          <Fact label="Discount given">
            <Money value={paisa(result.discountPaisa)} />
          </Fact>
          <Fact label="Your share">
            <Money value={paisa(result.fundedPaisa)} />
          </Fact>
          <Fact label="Given back on returns">
            <Money value={paisa(result.givenBackPaisa)} />
          </Fact>
          <Fact label="Campaign cap left">
            {result.capLeftPaisa === null ? "No cap" : <Money value={paisa(result.capLeftPaisa)} />}
          </Fact>
        </dl>
        <dl className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-3">
          <Fact label="Your share since it started">
            <Money value={paisa(result.fundedToDatePaisa)} />
          </Fact>
          <Fact label="Claimed from you">
            <Money value={paisa(result.claimedToDatePaisa)} />
          </Fact>
          <Fact label="Not claimed yet">
            <Money value={paisa(result.unclaimedPaisa)} />
          </Fact>
        </dl>
      </CardContent>
    </Card>
  );
}

export function PortalFunderClaims() {
  const [page, setPage] = useState(1);
  const [range, setRange] = useState({ from: "", to: "" });
  const query = usePortalList<PortalFunderClaimDto>("funder-claims", {
    page,
    from: range.from || undefined,
    to: range.to || undefined,
  });
  return (
    <>
      <Title
        title="Promotion claims"
        description="What the shop bills you for your share of the promotions you fund, line by line."
      />
      <DateFilter
        from={range.from}
        to={range.to}
        onChange={(next) => {
          setRange(next);
          setPage(1);
        }}
      />
      <PortalList
        caption="Promotion claims"
        query={query}
        page={page}
        onPage={setPage}
        href={(row) => claimHref(row.id)}
        empty={{
          icon: HandCoins,
          title: "No claims",
          description: "The shop has not billed you for any promotion yet.",
        }}
        columns={[
          { header: "Claim", cell: (row) => <span className="font-mono">{row.number}</span> },
          {
            header: "Period",
            cell: (row) => periodText({ from: row.periodFrom, to: row.periodTo }),
          },
          { header: "Branch", cell: (row) => row.branch.name },
          {
            header: "Status",
            cell: (row) => (
              <Badge tone={CLAIM_TONES[row.status]}>{FUNDER_CLAIM_STATUS_LABELS[row.status]}</Badge>
            ),
          },
          {
            header: "Claimed",
            align: "right",
            cell: (row) => <Money value={paisa(row.claimedPaisa)} />,
          },
          {
            header: "Received",
            align: "right",
            cell: (row) => <Money value={paisa(row.receivedPaisa)} />,
          },
        ]}
        card={(row) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{row.number}</span>
              <span className="font-semibold tabular-nums">
                <Money value={paisa(row.claimedPaisa)} />
              </span>
            </div>
            <span className="text-sm text-muted-foreground">
              {periodText({ from: row.periodFrom, to: row.periodTo })} · {row.branch.name}
            </span>
            <Badge tone={CLAIM_TONES[row.status]} className="self-start">
              {FUNDER_CLAIM_STATUS_LABELS[row.status]}
            </Badge>
          </>
        )}
      />
    </>
  );
}

export function PortalFunderClaim({ id }: { id: string }) {
  const claim = usePortalDocument<PortalFunderClaimDetailDto>("funder-claims", id);
  const back = { href: INSIGHT_PATHS.claims, label: "Promotion claims" };
  if (claim.isPending)
    return (
      <>
        <Title title="Promotion claim" back={back} />
        <PageSkeleton rows={4} />
      </>
    );
  if (claim.isError)
    return (
      <>
        <Title title="Promotion claim" back={back} />
        <ErrorState error={claim.error} onRetry={() => void claim.refetch()} />
      </>
    );
  const data = claim.data;
  return (
    <>
      <Title
        title={`Claim ${data.number}`}
        description={`For ${periodText({ from: data.periodFrom, to: data.periodTo })} at ${data.branch.name}`}
        back={back}
      />
      <Card>
        <CardContent className="pt-4 sm:pt-6">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            <Fact label="Status">
              <Badge tone={CLAIM_TONES[data.status]}>
                {FUNDER_CLAIM_STATUS_LABELS[data.status]}
              </Badge>
            </Fact>
            <Fact label="Claimed">
              <Money value={paisa(data.claimedPaisa)} />
            </Fact>
            <Fact label="Received from you">
              <Money value={paisa(data.receivedPaisa)} />
            </Fact>
            <Fact label="Written off">
              <Money value={paisa(data.writtenOffPaisa)} />
            </Fact>
            <Fact label="Made">{formatDateTime(data.createdAt)}</Fact>
            <Fact label="Lines">{data.lineCount}</Fact>
          </dl>
          {data.supplierClaimId ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Billed to you as a supplier claim; settle it with your buyer.
            </p>
          ) : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Lines</CardTitle>
          <CardDescription>
            Each sale with your promotion adds your share; each return of one takes it back.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          {data.lines.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">This claim has no lines.</p>
          ) : (
            <InsightTable
              caption="Claim lines"
              rows={data.lines}
              rowKey={(row) => String(row.lineNo)}
              columns={[
                { header: "#", cell: (row) => row.lineNo },
                { header: "Date", cell: (row) => formatDate(row.businessDate) },
                {
                  header: "Document",
                  cell: (row) => <span className="font-mono">{row.documentNumber}</span>,
                },
                { header: "Promotion", cell: (row) => row.promotion?.name ?? "—" },
                {
                  header: "Amount",
                  align: "right",
                  cell: (row) => <Money value={paisa(row.amountPaisa)} />,
                },
              ]}
              card={(row) => (
                <>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-mono font-medium">{row.documentNumber}</span>
                    <span className="font-semibold tabular-nums">
                      <Money value={paisa(row.amountPaisa)} />
                    </span>
                  </span>
                  <span className="text-muted-foreground">
                    {formatDate(row.businessDate)}
                    {row.promotion ? ` · ${row.promotion.name}` : ""}
                  </span>
                </>
              )}
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}

// SUP-15 ---------------------------------------------------------------------------------------

export function PortalScorecard() {
  const [period, setPeriod] = useState<Period>(SCORECARD_DEFAULT);
  const problem = periodProblem(period, INSIGHT_MAX);
  const scorecard = useInsight<PortalScorecardDto>(
    "scorecard",
    { from: period.from, to: period.to },
    !problem,
  );
  return (
    <>
      <Title
        title="Your scorecard"
        description="How the shop rates you as a supplier: on time, in full, quality, steady prices and claims."
      />
      <DateFilter from={period.from} to={period.to} onChange={setPeriod} />
      <Loaded query={scorecard} problem={problem}>
        {(data) => <Scorecard data={data} />}
      </Loaded>
    </>
  );
}

function Measure({
  label,
  bp,
  children,
}: {
  label: string;
  bp: number | null;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{percentText(bp)}</dd>
      <dd className="text-sm text-muted-foreground">{children}</dd>
    </div>
  );
}

function Scorecard({ data }: { data: PortalScorecardDto }) {
  const card = data.card;
  if (!card)
    return (
      <EmptyState
        icon={Gauge}
        title="Nothing to score in this period"
        description="You had no order due, delivery, return or claim with the shop from the start to the end of this period."
      />
    );
  const weights = Object.entries(data.weights) as [keyof SupplierScoreWeights, number][];
  return (
    <>
      <Card>
        <CardContent className="flex flex-col gap-4 pt-4 sm:flex-row sm:items-center sm:pt-6">
          <div className="flex flex-col">
            <span className="text-sm text-muted-foreground">Score, {periodText(data)}</span>
            <span className="text-4xl font-semibold tabular-nums">
              {card.score ?? "—"}
              <span className="text-base font-normal text-muted-foreground"> out of 100</span>
            </span>
          </div>
          <div className="flex flex-col gap-1 sm:ml-auto">
            <span className="text-sm text-muted-foreground">How the score is weighed</span>
            <ul className="flex flex-wrap gap-2" aria-label="Score weights">
              {weights.map(([key, bp]) => (
                <li key={key}>
                  <Badge tone="outline">
                    {WEIGHT_LABELS[key]} {percentText(bp)}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Measure label="Delivered on time" bp={card.onTimeBp}>
          {card.ordersOnTime} of {card.ordersDue} orders due
        </Measure>
        <Measure label="Delivered in full" bp={card.fillRateBp}>
          {qtyText(card.receivedMilli)} of {qtyText(card.orderedMilli)} ordered
        </Measure>
        <Measure label="Rejected" bp={card.rejectBp}>
          <Money value={paisa(card.rejectedPaisa)} /> returned of{" "}
          <Money value={paisa(card.purchasesPaisa)} /> bought
        </Measure>
        <Measure label="Steady prices" bp={card.priceStabilityBp}>
          {card.priceChangedLines} of {card.receiptLines} lines changed cost · average change{" "}
          {upliftText(card.avgCostChangeBp)}
        </Measure>
        <Measure label="Claims" bp={card.claimBp}>
          {card.claims} {card.claims === 1 ? "claim" : "claims"} ·{" "}
          <Money value={paisa(card.claimPaisa)} />
        </Measure>
      </dl>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Month by month</CardTitle>
        </CardHeader>
        <CardContent className="p-0 sm:p-0">
          <InsightTable
            caption="Scorecard by month"
            rows={data.months}
            rowKey={(row) => row.from}
            columns={[
              { header: "Month", cell: (row) => periodText(row) },
              { header: "Score", align: "right", cell: (row) => row.score ?? "—" },
              { header: "On time", align: "right", cell: (row) => percentText(row.onTimeBp) },
              { header: "In full", align: "right", cell: (row) => percentText(row.fillRateBp) },
              { header: "Rejected", align: "right", cell: (row) => percentText(row.rejectBp) },
            ]}
            card={(row) => (
              <>
                <span className="font-medium">{periodText(row)}</span>
                <CardRow label="Score">{row.score ?? "—"}</CardRow>
                <CardRow label="On time">{percentText(row.onTimeBp)}</CardRow>
                <CardRow label="In full">{percentText(row.fillRateBp)}</CardRow>
                <CardRow label="Rejected">{percentText(row.rejectBp)}</CardRow>
              </>
            )}
          />
        </CardContent>
      </Card>
    </>
  );
}

// SUP-18 ---------------------------------------------------------------------------------------

export function PortalForecast() {
  return (
    <>
      <Title
        title="Forecast and order plan"
        description="What the shop expects to sell of your products, and the orders it plans to place with you."
      />
      <SharedOnly what="forecast">
        <Forecast />
        <OrderPlan />
      </SharedOnly>
    </>
  );
}

function Forecast() {
  const [days, setDays] = useState(String(PORTAL_FORECAST_DEFAULT_DAYS));
  const [branchId, setBranchId] = useState("");
  const all = useInsight<PortalForecastDto>("forecast", { days });
  const shown = useInsight<PortalForecastDto>("forecast", {
    days,
    branchId: branchId || undefined,
  });
  const branches = (all.data?.rows ?? []).map((row) => row.branch);
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="text-base">Demand forecast</CardTitle>
          <CardDescription>Expected sales of your products, day by day.</CardDescription>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex w-full flex-col gap-1.5 sm:w-40">
            <Label htmlFor="forecast-days">Days ahead</Label>
            <SelectControl
              id="forecast-days"
              value={days}
              onChange={setDays}
              placeholder="Days ahead"
              options={FORECAST_DAY_CHOICES.map((choice) => ({
                value: String(choice),
                label: `${choice} days`,
              }))}
            />
          </div>
          <BranchSelect
            id="forecast-branch"
            value={branchId}
            onChange={setBranchId}
            branches={branches}
          />
        </div>
      </CardHeader>
      <CardContent className="p-0 sm:p-0">
        <Loaded query={shown} rows={3}>
          {(data) => <ForecastTable data={data} />}
        </Loaded>
      </CardContent>
    </Card>
  );
}

function ForecastTable({ data }: { data: PortalForecastDto }) {
  if (data.rows.length === 0)
    return (
      <EmptyState
        icon={CalendarRange}
        title="No forecast yet"
        description="The shop has no forecast for your products in these days."
      />
    );
  const dates = forecastDates(data.rows);
  return (
    <InsightTable
      caption={`Forecast ${periodText(data)}`}
      rows={data.rows}
      rowKey={(row) => `${row.branch.id}:${row.variant.id}`}
      columns={[
        { header: "Product", cell: (row) => <VariantName variant={row.variant} /> },
        { header: "Branch", cell: (row) => row.branch.name },
        {
          header: "Total",
          align: "right",
          cell: (row) => qtyText(row.totalMilli, row.variant.unitCode),
        },
        ...dates.map((date): InsightColumn<PortalForecastDto["rows"][number]> => ({
          header: formatDate(date),
          align: "right",
          cell: (row) => qtyText(forecastQty(row, date)),
        })),
      ]}
      card={(row) => (
        <>
          <VariantName variant={row.variant} />
          <CardRow label="Branch">{row.branch.name}</CardRow>
          <CardRow label={`Total, ${periodText(data)}`}>
            {qtyText(row.totalMilli, row.variant.unitCode)}
          </CardRow>
        </>
      )}
    />
  );
}

function OrderPlan() {
  const plan = useInsight<PortalOrderPlanDto>("order-plan", {});
  return (
    <section aria-labelledby="order-plan-title" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="order-plan-title" className="text-lg font-semibold">
          Order plan
        </h2>
        <p className="text-sm text-muted-foreground">
          Orders the shop plans to place with you; quantities can still change until the order is
          sent.
        </p>
      </div>
      <Loaded query={plan} rows={3}>
        {(data) =>
          data.proposals.length === 0 ? (
            <EmptyState
              icon={CalendarRange}
              title="No order planned"
              description="The shop has no open order plan with you."
            />
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Planned orders">
              {data.proposals.map((proposal) => (
                <li key={proposal.id}>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">{proposal.branch.name}</CardTitle>
                      <CardDescription>
                        Planned {formatDateTime(proposal.createdAt)} ·{" "}
                        {qtyText(proposal.totalQtyMilli)} in all
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0 sm:p-0">
                      <InsightTable
                        caption={`Planned order for ${proposal.branch.name}`}
                        rows={proposal.lines}
                        rowKey={(line) => String(line.lineNo)}
                        columns={[
                          {
                            header: "Product",
                            cell: (line) => <VariantName variant={line.variant} />,
                          },
                          {
                            header: "Quantity",
                            align: "right",
                            cell: (line) => qtyText(line.qtyMilli, line.variant.unitCode),
                          },
                          {
                            header: "Pack",
                            align: "right",
                            cell: (line) =>
                              line.packFactorMilli === null ? "—" : qtyText(line.packFactorMilli),
                          },
                          {
                            header: "Lead time",
                            align: "right",
                            cell: (line) => `${line.leadTimeDays} days`,
                          },
                          {
                            header: "Status",
                            cell: (line) => (
                              <Badge tone={PLAN_DECISION_TONES[line.decision]}>
                                {PLAN_DECISION_LABELS[line.decision]}
                              </Badge>
                            ),
                          },
                        ]}
                        card={(line) => (
                          <>
                            <VariantName variant={line.variant} />
                            <CardRow label="Quantity">
                              {qtyText(line.qtyMilli, line.variant.unitCode)}
                            </CardRow>
                            <CardRow label="Lead time">{`${line.leadTimeDays} days`}</CardRow>
                            <Badge tone={PLAN_DECISION_TONES[line.decision]} className="self-start">
                              {PLAN_DECISION_LABELS[line.decision]}
                            </Badge>
                          </>
                        )}
                      />
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </section>
  );
}
