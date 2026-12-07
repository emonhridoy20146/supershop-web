"use client";

import {
  businessDateOf,
  formatQty,
  milliQty,
  paisa,
  type CustomerInsightsDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ChartNoAxesCombined } from "lucide-react";
import type { ReactNode } from "react";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RISK_BADGES } from "@/features/analytics/insights-model";
import { CHANNEL_LABELS } from "@/features/credit/credit-scope";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { customerKeys } from "./api";
import { hasPattern, lastVisitText, visitsText } from "./insights-model";

/**
 * MKT-11, task 7.18: the customer 360 view's buying pattern — how often and how lately they
 * come, what a bill looks like, what they spend over a year and a lifetime, what they buy most,
 * where and through which channel. Every figure comes from the server.
 */

function Figure({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="text-xl font-semibold tabular-nums sm:text-2xl">{value}</span>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </CardContent>
    </Card>
  );
}

function MoneyOrDash({ value }: { value: number | null }) {
  return value === null ? <>—</> : <Money value={paisa(value)} />;
}

function Figures({ insights, today }: { insights: CustomerInsightsDto; today: string }) {
  const risk = insights.churnRisk === null ? null : RISK_BADGES[insights.churnRisk];
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Figure
        label="Last visit"
        value={lastVisitText(insights.lastVisitOn, today) ?? "—"}
        hint={insights.lastVisitOn ? formatDate(insights.lastVisitOn) : undefined}
      />
      <Figure
        label="Visits"
        value={insights.visits.days30.toLocaleString("en-US")}
        hint={visitsText(insights.visits)}
      />
      <Figure
        label="Average bill"
        value={<MoneyOrDash value={insights.averageBasketPaisa} />}
        hint={
          insights.averageItemsMilli === null
            ? undefined
            : `${formatQty(milliQty(insights.averageItemsMilli))} items a bill`
        }
      />
      <Figure
        label="Last 12 months"
        value={<Money value={paisa(insights.last12MonthsPaisa)} />}
        hint={
          <>
            Lifetime <Money value={paisa(insights.lifetimeValuePaisa)} />
          </>
        }
      />
      <Figure label="Shops most at" value={insights.preferredBranch?.name ?? "—"} />
      <Figure
        label="Coming back"
        value={risk ? <Badge tone={risk.tone}>{risk.label}</Badge> : "—"}
        hint="Against their own usual gap between visits."
      />
    </div>
  );
}

function ListCard({
  title,
  empty,
  children,
  hasRows,
}: {
  title: string;
  empty: string;
  hasRows: boolean;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {hasRows ? (
          <div className="overflow-x-auto">{children}</div>
        ) : (
          <p className="text-sm text-muted-foreground">{empty}</p>
        )}
      </CardContent>
    </Card>
  );
}

function TopCategories({ insights }: { insights: CustomerInsightsDto }) {
  return (
    <ListCard
      title="Top categories"
      empty="Nothing bought in the last year."
      hasRows={insights.topCategories.length > 0}
    >
      <Table>
        <caption className="sr-only">Top categories in the last year</caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Category</TableHead>
            <TableHead className="text-right">Spent</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {insights.topCategories.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="font-medium">{row.name}</TableCell>
              <TableCell className="text-right tabular-nums">
                <Money value={paisa(row.salesPaisa)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ListCard>
  );
}

function TopProducts({ insights }: { insights: CustomerInsightsDto }) {
  return (
    <ListCard
      title="Top products"
      empty="Nothing bought in the last year."
      hasRows={insights.topProducts.length > 0}
    >
      <Table>
        <caption className="sr-only">Top products in the last year</caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Product</TableHead>
            <TableHead className="text-right">Bought</TableHead>
            <TableHead className="text-right">Spent</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {insights.topProducts.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <span className="flex flex-col">
                  <span className="font-medium">{row.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{row.sku}</span>
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatQty(milliQty(row.qtyMilli))}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <Money value={paisa(row.salesPaisa)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ListCard>
  );
}

function Channels({ insights }: { insights: CustomerInsightsDto }) {
  return (
    <ListCard title="How they buy" empty="No bills yet." hasRows={insights.channels.length > 0}>
      <Table>
        <caption className="sr-only">Bills by channel</caption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Channel</TableHead>
            <TableHead className="text-right">Bills</TableHead>
            <TableHead className="text-right">Spent</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {insights.channels.map((row) => (
            <TableRow key={row.channel}>
              <TableCell className="font-medium">{CHANNEL_LABELS[row.channel]}</TableCell>
              <TableCell className="text-right tabular-nums">
                {row.bills.toLocaleString("en-US")}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                <Money value={paisa(row.salesPaisa)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ListCard>
  );
}

export function CustomerInsights({ customerId }: { customerId: string }) {
  const insights = useQuery({
    queryKey: customerKeys.insights(customerId),
    queryFn: () => api.get<CustomerInsightsDto>(`/customers/${customerId}/insights`),
  });
  if (insights.isPending) return <PageSkeleton rows={6} />;
  if (insights.isError)
    return <ErrorState error={insights.error} onRetry={() => void insights.refetch()} />;
  if (!hasPattern(insights.data))
    return (
      <EmptyState
        icon={ChartNoAxesCombined}
        title="No buying pattern yet"
        description="Once they buy, their visits, average bill and favourite products show here."
      />
    );
  const today = businessDateOf(new Date());
  return (
    <div className="flex flex-col gap-4">
      <Figures insights={insights.data} today={today} />
      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
        <TopCategories insights={insights.data} />
        <TopProducts insights={insights.data} />
      </div>
      <Channels insights={insights.data} />
    </div>
  );
}
