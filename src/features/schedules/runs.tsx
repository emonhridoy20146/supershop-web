"use client";

import { ORDER_SCHEDULE_RUN_OUTCOME_LABELS, type OrderScheduleDto } from "@supershop/shared";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, formatDateTime } from "@/lib/format";
import { RUN_OUTCOME_TONES } from "./model";

/** What each run did, newest first, with the order it placed. */
export function Runs({
  schedule,
  orderHref,
}: {
  schedule: OrderScheduleDto;
  orderHref: (orderId: string) => string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Past orders</CardTitle>
      </CardHeader>
      <CardContent>
        {schedule.runs.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="Nothing placed yet"
            description={
              schedule.nextRunOn
                ? `The first order is placed on ${formatDate(schedule.nextRunOn)}.`
                : "No order was placed."
            }
          />
        ) : (
          <ol className="flex flex-col divide-y" aria-label="Past orders">
            {schedule.runs.map((entry) => (
              <li key={`${entry.runOn}-${entry.at}`} className="flex flex-col gap-1 py-3 text-sm">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{formatDate(entry.runOn)}</span>
                  <Badge tone={RUN_OUTCOME_TONES[entry.outcome]}>
                    {ORDER_SCHEDULE_RUN_OUTCOME_LABELS[entry.outcome]}
                  </Badge>
                </span>
                {entry.order ? (
                  <Link
                    href={orderHref(entry.order.id)}
                    className="self-start font-mono text-primary underline-offset-4 hover:underline"
                  >
                    {entry.order.number}
                  </Link>
                ) : null}
                {entry.message ? (
                  <span className="text-muted-foreground">{entry.message}</span>
                ) : null}
                <span className="text-xs text-muted-foreground">{formatDateTime(entry.at)}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
