"use client";

import type { RetentionOverviewDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import {
  archiveText,
  groupPolicies,
  keepText,
  lastRunCount,
  lastRunNote,
  legalHoldsText,
  RETENTION_ACTION_TEXT,
  RETENTION_RUN_TEXT,
} from "./retention-model";

const SKELETON_ROWS = 6;
/** Built here, not in the shared key list every route loads (8.5 budget). */
const RETENTION_KEY = [...queryKeys.systemHealth, "retention"] as const;

function LastRun({ lastRun }: { lastRun: RetentionOverviewDto["lastRun"] }) {
  if (lastRun === null) {
    return (
      <p className="text-sm text-muted-foreground">
        The nightly clean-up has not run yet; the counts appear after its first run.
      </p>
    );
  }
  const status = RETENTION_RUN_TEXT[lastRun.status];
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">Last clean-up</span>
      <span>{formatDateTime(lastRun.at)}</span>
      <Badge tone={status.tone}>{status.label}</Badge>
    </p>
  );
}

function PolicyList({ overview }: { overview: RetentionOverviewDto }) {
  return (
    <div className="flex flex-col gap-4">
      {groupPolicies(overview.policies).map((group) => (
        <section
          key={group.dataClass}
          aria-labelledby={`retention-${group.dataClass}`}
          className="flex flex-col gap-1"
        >
          <h3 id={`retention-${group.dataClass}`} className="text-sm font-semibold">
            {group.label}
          </h3>
          <ul className="flex flex-col divide-y rounded-md border text-sm">
            {group.policies.map((policy) => {
              const note = lastRunNote(policy.action, lastRunCount(overview.lastRun, policy.key));
              return (
                <li
                  key={policy.key}
                  className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{policy.label}</p>
                    <p className="text-xs text-muted-foreground">{policy.description}</p>
                  </div>
                  <div className="flex shrink-0 flex-col sm:items-end sm:text-right">
                    <p className="font-medium tabular-nums">{keepText(policy)}</p>
                    <p className="text-xs text-muted-foreground">
                      {RETENTION_ACTION_TEXT[policy.action]}
                    </p>
                    {note ? <p className="text-xs tabular-nums">{note}</p> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function RetentionBody() {
  const { can } = useSession();
  const overview = useQuery({
    queryKey: RETENTION_KEY,
    queryFn: () => api.get<RetentionOverviewDto>("/system/retention"),
  });
  if (overview.isPending) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading data kept">
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <Skeleton key={index} className="h-10 w-full" />
        ))}
      </div>
    );
  }
  if (overview.isError) {
    return <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />;
  }
  return (
    <>
      <LastRun lastRun={overview.data.lastRun} />
      <p className="text-sm">
        <span className="font-medium">Legal holds. </span>
        {legalHoldsText(overview.data.activeLegalHolds)}{" "}
        {can("legal_hold.view") ? (
          <Link href="/compliance/legal-holds" className="text-primary hover:underline">
            See the legal holds
          </Link>
        ) : null}
      </p>
      <PolicyList overview={overview.data} />
      <p className="text-sm">
        <span className="font-medium">Archive storage. </span>
        {archiveText(overview.data.archive)} Archived months stay readable in every report.
      </p>
    </>
  );
}

/** OPS-09 / OPS-06 (D-235): how long each kind of record is kept, and the last clean-up. */
export function RetentionCard() {
  const { can } = useSession();
  return (
    <Card id="health-retention" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Data kept</CardTitle>
        <CardDescription>
          A nightly clean-up removes or blanks records past their period. Sales, stock, accounts,
          VAT records and the audit log are kept 12 years.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <RetentionBody />
        {can("settings.view") ? (
          <Link
            href="/settings/rules#rules-security"
            className="text-sm text-primary hover:underline"
          >
            Change the periods
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}
