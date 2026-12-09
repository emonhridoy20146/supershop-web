"use client";

import { businessDateOf, paisa, type AdPerformanceDto } from "@supershop/shared";
import { CalendarClock, ChartNoAxesColumn } from "lucide-react";
import { useState, type ReactNode } from "react";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { RequestOptions } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { useAdPerformance } from "./api";
import { adUnitsText, clickThroughText, guaranteeView, playedText } from "./bills-model";

/**
 * ADS-02 (D-225): proof of play of one booking — completed plays of its pictures, or views of its
 * sponsored products with taps — by day and branch, against what was promised, with the charge
 * so far. Shared by the staff booking page and the supplier portal.
 */

const count = (value: number) => value.toLocaleString("en-US");
const NO_RANGE = { from: "", to: "" };

export function AdPerformancePanel({
  path,
  booking,
  options,
}: {
  path: string;
  booking: { startsOn: string; endsOn: string };
  options?: RequestOptions;
}) {
  const [today] = useState(() => businessDateOf(new Date()));
  const [range, setRange] = useState(NO_RANGE);
  const query = useAdPerformance(path, range, options);
  if (booking.startsOn > today)
    return (
      <EmptyState
        icon={CalendarClock}
        title="It has not started yet"
        description={`What it delivers shows here from ${formatDate(booking.startsOn)}.`}
      />
    );
  const filtered = range.from !== "" || range.to !== "";
  return (
    <div className="flex flex-col gap-4">
      <FilterBar
        dateRange={{ from: range.from, to: range.to, onChange: setRange }}
        activeCount={filtered ? 1 : 0}
        onClear={() => setRange(NO_RANGE)}
      />
      <PerformanceState query={query} />
    </div>
  );
}

function PerformanceState({ query }: { query: ReturnType<typeof useAdPerformance> }) {
  if (query.data) return <PerformanceBody performance={query.data} />;
  if (query.isPending) return <PageSkeleton rows={3} />;
  return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
}

function Tile({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{children}</dd>
      {hint ? <dd className="text-xs text-muted-foreground">{hint}</dd> : null}
    </div>
  );
}

/** A bar of delivery against the promise; the words carry the number, the bar is decoration. */
function GuaranteeBar({ percent, text }: { percent: number; text: string }) {
  return (
    <span className="flex flex-col gap-1">
      <span
        role="progressbar"
        aria-label={text}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="block h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        {/* A dynamic width is the one allowed inline style (05 §2). */}
        <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </span>
      <span>{text}</span>
    </span>
  );
}

function PerformanceBody({ performance }: { performance: AdPerformanceDto }) {
  const guarantee = guaranteeView(performance);
  const plays = performance.plays;
  const unitLabel = performance.unit === "play" ? "Plays completed" : "Views served";
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {performance.from === performance.to
          ? formatDate(performance.from)
          : `${formatDate(performance.from)} to ${formatDate(performance.to)}`}
        {performance.unit === "play"
          ? ". A play counts once its picture has shown in full."
          : ". A view counts when the shop showed the product to a shopper."}
      </p>
      <section aria-label="Delivery" className="flex flex-col gap-2">
        <dl className={cn("grid grid-cols-2 gap-2", plays ? "xl:grid-cols-4" : "xl:grid-cols-5")}>
          <Tile label={unitLabel}>{count(performance.delivered)}</Tile>
          <Tile
            label="Delivered so far"
            hint={guarantee ? <GuaranteeBar {...guarantee} /> : "Nothing promised for this booking"}
          >
            {adUnitsText(performance.deliveredToDate, performance.unit)}
          </Tile>
          {plays ? (
            <>
              <Tile label="Plays started" hint={`${count(plays.completed)} shown in full`}>
                {count(plays.started)}
              </Tile>
              <Tile label="Time on screen">{playedText(plays.playedMs)}</Tile>
            </>
          ) : (
            <>
              <Tile
                label="Excluded (repeat views)"
                hint="Shown again to the same shopper soon after; not counted or billed"
              >
                {count(performance.excluded)}
              </Tile>
              <Tile label="Taps">{count(performance.clicks)}</Tile>
              <Tile label="Tap-through" hint="Taps as a share of views">
                {clickThroughText(performance.clickThroughBp)}
              </Tile>
            </>
          )}
        </dl>
      </section>
      <section aria-label="Charge" className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">Charge, before VAT</h2>
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Tile label="So far" hint="For everything delivered up to today">
            <Money value={paisa(performance.charge.toDatePaisa)} />
          </Tile>
          <Tile label="Billed" hint="On bills not cancelled">
            <Money value={paisa(performance.charge.billedPaisa)} />
          </Tile>
          <Tile label="Not billed yet">
            <Money value={paisa(performance.charge.unbilledPaisa)} />
          </Tile>
        </dl>
      </section>
      {performance.byDay.length === 0 ? (
        <EmptyState
          icon={ChartNoAxesColumn}
          title="Nothing delivered in these dates"
          description={
            performance.unit === "play"
              ? "No picture of this booking played in full on these days. Check the screens are on and the dates."
              : "The shop showed none of these products as sponsored on these days. Check the dates and the budget."
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>By day</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <caption className="sr-only">Delivered by day</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Day</TableHead>
                    <TableHead className="text-right">{unitLabel}</TableHead>
                    {plays ? null : (
                      <>
                        <TableHead className="text-right">Excluded</TableHead>
                        <TableHead className="text-right">Taps</TableHead>
                      </>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {performance.byDay.map((day) => (
                    <TableRow key={day.date}>
                      <TableCell>{formatDate(day.date)}</TableCell>
                      <TableCell className="text-right tabular-nums">{count(day.units)}</TableCell>
                      {plays ? null : (
                        <>
                          <TableCell className="text-right tabular-nums">
                            {count(day.excluded)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {count(day.clicks)}
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>By branch</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <caption className="sr-only">Delivered by branch</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Branch</TableHead>
                    <TableHead className="text-right">{unitLabel}</TableHead>
                    {plays ? null : (
                      <>
                        <TableHead className="text-right">Excluded</TableHead>
                        <TableHead className="text-right">Taps</TableHead>
                      </>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {performance.byBranch.map((row) => (
                    <TableRow key={row.branch.id}>
                      <TableCell>{row.branch.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{count(row.units)}</TableCell>
                      {plays ? null : (
                        <>
                          <TableCell className="text-right tabular-nums">
                            {count(row.excluded)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {count(row.clicks)}
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
