"use client";

import {
  addBusinessDays,
  businessDateOf,
  formatTakaPlain,
  paisa,
  type LoyaltyLiabilityDto,
  type LoyaltyLiabilityRunDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PeriodFilters, periodText, usePeriodState } from "@/features/analytics/insight-parts";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import {
  bookingLines,
  dayChange,
  movementLines,
  periodTotals,
  runProblem,
} from "./loyalty-liability-model";

/**
 * FIN-15 (D-205): the IFRS 15 loyalty points liability. Each finished day is measured once and
 * booked as one company journal; accountants read the days here and can catch up by hand.
 */

const KEY = ["finance", "loyalty-liability"] as const;
const BREADCRUMBS = [{ label: "Reports", href: "/reports" }];
const RULES_LOYALTY = "/settings/rules#rules-loyalty";
const money = (value: number) => <Money value={paisa(value)} />;
const plain = (value: number) => formatTakaPlain(paisa(value));
const points = (value: number) => value.toLocaleString("en-US");

const columns: ReportColumn<LoyaltyLiabilityRunDto>[] = [
  {
    id: "day",
    header: "Day",
    cell: (run) => (
      <span className="font-medium whitespace-nowrap">{formatDate(run.businessDate)}</span>
    ),
    csv: (run) => run.businessDate,
    compare: (a, b) => a.businessDate.localeCompare(b.businessDate),
  },
  {
    id: "earned",
    header: "Earned",
    align: "right",
    cell: (run) => points(run.movements.earnedWithSales + run.movements.granted),
    csv: (run) => run.movements.earnedWithSales + run.movements.granted,
  },
  {
    id: "redeemed",
    header: "Redeemed",
    align: "right",
    cell: (run) => points(run.movements.redeemed),
    csv: (run) => run.movements.redeemed,
  },
  {
    id: "expired",
    header: "Expired",
    align: "right",
    cell: (run) => points(run.movements.expired),
    csv: (run) => run.movements.expired,
  },
  {
    id: "points",
    header: "Points left",
    align: "right",
    cell: (run) => points(run.closingPoints),
    csv: (run) => run.closingPoints,
    compare: (a, b) => a.closingPoints - b.closingPoints,
  },
  {
    id: "deferred",
    header: "Deferred",
    align: "right",
    cell: (run) => money(run.result.deferredPaisa),
    csv: (run) => plain(run.result.deferredPaisa),
  },
  {
    id: "released",
    header: "Recognised",
    align: "right",
    cell: (run) => money(run.result.releasedPaisa),
    csv: (run) => plain(run.result.releasedPaisa),
  },
  {
    id: "breakage",
    header: "Breakage",
    align: "right",
    cell: (run) => money(run.result.breakagePaisa),
    csv: (run) => plain(run.result.breakagePaisa),
  },
  {
    id: "change",
    header: "Change",
    align: "right",
    cell: (run) => money(dayChange(run)),
    csv: (run) => plain(dayChange(run)),
    compare: (a, b) => dayChange(a) - dayChange(b),
  },
  {
    id: "liability",
    header: "Liability",
    align: "right",
    cell: (run) => money(run.closingLiabilityPaisa),
    csv: (run) => plain(run.closingLiabilityPaisa),
    compare: (a, b) => a.closingLiabilityPaisa - b.closingLiabilityPaisa,
  },
  {
    id: "journal",
    header: "Journal",
    cell: (run) =>
      run.journalEntryId ? (
        <Link
          href={`/accounting/journals/${run.journalEntryId}`}
          className="whitespace-nowrap hover:underline"
        >
          Open entry
        </Link>
      ) : (
        <span className="text-muted-foreground">Nothing to book</span>
      ),
    csv: (run) => run.journalEntryId ?? "",
  },
];

/** Measures every day not measured yet, up to a day that is over (default yesterday). */
function RunDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const today = businessDateOf(new Date());
  const [through, setThrough] = useState(addBusinessDays(today, -1));
  const [problem, setProblem] = useState<string | null>(null);
  const run = useMutation({
    mutationFn: () =>
      api.post<{ measured: number; through: string | null }>("/loyalty-liability/run", {
        through,
      }),
    onSuccess: async (done) => {
      await Promise.all(
        [KEY, ["journals"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      toast.success(
        done.measured === 0
          ? "Every day is measured already"
          : `${done.measured} day${done.measured === 1 ? "" : "s"} measured${done.through ? ` up to ${formatDate(done.through)}` : ""}`,
      );
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = runProblem(through, today);
            setProblem(found);
            if (found) return;
            run.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>Measure the liability now</DialogTitle>
            <DialogDescription>
              Every day not measured yet, up to the day you choose, is measured and booked as one
              journal a day. The nightly job does the same; days in a closed period cannot be
              measured.
            </DialogDescription>
          </DialogHeader>
          <Field id="ll-through" label="Up to" required error={problem ?? undefined}>
            <Input
              {...describedBy("ll-through", problem ?? undefined)}
              type="date"
              value={through}
              max={addBusinessDays(today, -1)}
              onChange={(event) => setThrough(event.target.value)}
            />
          </Field>
          <FormError message={run.error ? errorMessage(run.error) : null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={run.isPending}>
              {run.isPending ? "Measuring…" : "Measure"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The bookings and point movements of the days in view. */
function PeriodJournal({ runs }: { runs: readonly LoyaltyLiabilityRunDto[] }) {
  if (runs.length === 0) return null;
  const totals = periodTotals(runs);
  const bookings = bookingLines(totals.result);
  const moves = movementLines(totals.movements);
  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>What these days booked</CardTitle>
        </CardHeader>
        <CardContent>
          {bookings.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing was booked on these days.</p>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Bookings">
              {bookings.map((line) => (
                <li key={line.key} className="flex items-start justify-between gap-3 text-sm">
                  <span className="flex flex-col">
                    <span>{line.label}</span>
                    <span className="text-xs text-muted-foreground">{line.entry}</span>
                  </span>
                  <Money value={line.amountPaisa} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Points moved</CardTitle>
        </CardHeader>
        <CardContent>
          {moves.length === 0 ? (
            <p className="text-sm text-muted-foreground">No points moved on these days.</p>
          ) : (
            <ul className="flex flex-col gap-2" aria-label="Point movements">
              {moves.map((line) => (
                <li key={line.key} className="flex justify-between gap-3 text-sm">
                  <span>{line.label}</span>
                  <span className="tabular-nums">{points(line.points)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function noticeOf(data: LoyaltyLiabilityDto | undefined, canEdit: boolean) {
  if (!data) return undefined;
  if (!data.enabled)
    return {
      title: "Revenue is not deferred for points",
      body: (
        <>
          The IFRS 15 deferral is off, so nothing new is measured. Points paid at the counter stay
          an expense at face value.{" "}
          {canEdit ? (
            <Link href={RULES_LOYALTY} className="underline">
              Turn it on in the loyalty rules
            </Link>
          ) : null}
        </>
      ),
    };
  if (!data.measuredThrough)
    return {
      title: "Not measured yet",
      body: "The first run recognises the points outstanding then. It runs each night, or measure now.",
    };
  return undefined;
}

/** With no days in view the figures are not shown, so the empty state says why. */
function emptyOf(data: LoyaltyLiabilityDto | undefined): { title: string; description: string } {
  if (data && !data.enabled)
    return {
      title: "Revenue is not deferred for points",
      description:
        "The IFRS 15 deferral is off in the loyalty rules, so no day is measured. Points paid at the counter stay an expense at face value.",
    };
  if (data && !data.measuredThrough)
    return {
      title: "Not measured yet",
      description:
        "Each day is measured at night once it is over. Measure now to catch up; the first run recognises the points outstanding then.",
    };
  return {
    title: "No days measured in this period",
    description: data?.measuredThrough
      ? `Days are measured through ${formatDate(data.measuredThrough)}. Choose other days.`
      : "Choose other days.",
  };
}

export function LoyaltyLiabilityReport() {
  const { can } = useSession();
  const { period, set } = usePeriodState({});
  const [running, setRunning] = useState(false);
  const report = useQuery({
    queryKey: [...KEY, period.from, period.to],
    queryFn: () =>
      api.get<LoyaltyLiabilityDto>("/loyalty-liability", {
        query: { from: period.from, to: period.to },
      }),
  });
  const data = report.data;
  return (
    <>
      <ReportLayout<LoyaltyLiabilityRunDto>
        title="Loyalty points liability"
        description="Under IFRS 15, part of each sale's revenue is deferred for the points it earns and recognised when the points are redeemed or lapse. Each day is measured once and booked as one journal."
        breadcrumbs={[...BREADCRUMBS, { label: "Loyalty points liability" }]}
        filters={<PeriodFilters period={period} set={set} branch={false} />}
        figures={
          data
            ? [
                { label: "Liability now", value: money(data.liabilityPaisa) },
                { label: "Points outstanding", value: points(data.outstandingPoints) },
                {
                  label: "Measured through",
                  value: data.measuredThrough ? formatDate(data.measuredThrough) : "Not yet",
                },
                {
                  label: "Recognised in these days",
                  value: money(periodTotals(data.runs).result.releasedPaisa),
                  hint: <>Breakage {money(periodTotals(data.runs).result.breakagePaisa)}</>,
                },
              ]
            : []
        }
        notice={noticeOf(data, can("settings.update"))}
        actions={
          can("journal.create") && data?.enabled
            ? [{ label: "Measure now", icon: CalendarCheck, onSelect: () => setRunning(true) }]
            : []
        }
        columns={columns}
        rows={data?.runs}
        rowKey={(run) => run.businessDate}
        loading={report.isPending}
        error={report.error}
        onRetry={() => void report.refetch()}
        empty={emptyOf(data)}
        exportName="loyalty-liability"
        period={periodText(period.from, period.to)}
        scope="The whole business"
      />
      {data ? <PeriodJournal runs={data.runs} /> : null}
      {running ? <RunDialog onClose={() => setRunning(false)} /> : null}
    </>
  );
}
