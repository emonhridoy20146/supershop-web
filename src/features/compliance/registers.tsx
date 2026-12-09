"use client";

import { paisa, type ComplianceDashboardDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ClipboardList,
  Gavel,
  Landmark,
  Scale,
  ScrollText,
  Weight,
} from "lucide-react";
import Link from "next/link";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { complianceKeys } from "./registers-parts";

/** CMP-02: what needs attention — expired licences and scales by site, renewals, fines, filings. */
export function ComplianceOverview() {
  const dashboard = useQuery({
    queryKey: complianceKeys.list("dashboard", {}),
    queryFn: () => api.get<ComplianceDashboardDto>("/compliance/dashboard"),
  });
  return (
    <>
      <PageHeader
        title="Compliance"
        description="Licences, weighing scales, inspections and tax filings across the business: what has lapsed, what is due, and who is on it."
      />
      {dashboard.isPending ? (
        <PageSkeleton rows={3} />
      ) : dashboard.isError ? (
        <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
      ) : (
        <OverviewBody data={dashboard.data} />
      )}
    </>
  );
}

function OverviewBody({ data }: { data: ComplianceDashboardDto }) {
  const { counts } = data;
  const cards: {
    label: string;
    value: string;
    href: string;
    tone: "danger" | "warn" | "plain";
    icon: typeof Scale;
  }[] = [
    {
      label: "Licences expired",
      value: String(counts.licencesExpired),
      href: "/compliance/licences?state=expired",
      tone: counts.licencesExpired > 0 ? "danger" : "plain",
      icon: ScrollText,
    },
    {
      label: "Licences to renew soon",
      value: String(counts.licencesExpiring),
      href: "/compliance/licences?state=expiring",
      tone: counts.licencesExpiring > 0 ? "warn" : "plain",
      icon: ScrollText,
    },
    {
      label: "Scales out of verification",
      value: String(counts.scalesExpired),
      href: "/compliance/scales?state=expired",
      tone: counts.scalesExpired > 0 ? "danger" : "plain",
      icon: Weight,
    },
    {
      label: "Scales to verify soon",
      value: String(counts.scalesExpiring),
      href: "/compliance/scales?state=expiring",
      tone: counts.scalesExpiring > 0 ? "warn" : "plain",
      icon: Weight,
    },
    {
      label: "Renewal tasks open",
      value: `${counts.openTasks}${counts.overdueTasks > 0 ? ` (${counts.overdueTasks} overdue)` : ""}`,
      href: "/compliance/tasks",
      tone: counts.overdueTasks > 0 ? "danger" : counts.openTasks > 0 ? "warn" : "plain",
      icon: ClipboardList,
    },
    {
      label: "Fines unpaid",
      value: String(counts.unpaidFines),
      href: "/compliance/inspections?unpaid=true",
      tone: counts.unpaidFines > 0 ? "danger" : "plain",
      icon: Gavel,
    },
    {
      label: "Inspection follow-ups due",
      value: String(counts.followUpsDue),
      href: "/compliance/inspections",
      tone: counts.followUpsDue > 0 ? "warn" : "plain",
      icon: Gavel,
    },
    {
      label: "Filings overdue",
      value: String(counts.overdueFilings),
      href: "/compliance/calendar",
      tone: counts.overdueFilings > 0 ? "danger" : "plain",
      icon: Landmark,
    },
  ];
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="At a glance">
        {cards.map((card) => (
          <li key={card.label}>
            <Link
              href={card.href}
              className={`flex h-full flex-col gap-1 rounded-lg border p-4 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring ${
                card.tone === "danger"
                  ? "border-destructive/40 bg-destructive-soft"
                  : card.tone === "warn"
                    ? "border-warning/50 bg-warning-soft"
                    : "bg-card"
              }`}
            >
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <card.icon aria-hidden className="size-4" />
                {card.label}
              </span>
              <span className="text-2xl font-semibold tabular-nums">{card.value}</span>
            </Link>
          </li>
        ))}
      </ul>
      {counts.unpaidFinesPaisa > 0 ? (
        <p className="text-sm">
          Unpaid fines total{" "}
          <Money value={paisa(counts.unpaidFinesPaisa)} className="font-medium" />.
        </p>
      ) : null}
      <section className="flex flex-col gap-3" aria-labelledby="expired-sites-title">
        <h2 id="expired-sites-title" className="text-lg font-semibold">
          Sites operating with something expired
        </h2>
        {data.expiredSites.length === 0 ? (
          <Alert tone="success" title="Every site's licences and scales are in date" />
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2" aria-label="Sites with something expired">
            {data.expiredSites.map((site) => (
              <li
                key={site.branch.id}
                className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-card p-4"
              >
                <span className="flex items-center gap-2 font-medium">
                  <AlertTriangle aria-hidden className="size-4 text-destructive-strong" />
                  {site.branch.code} · {site.branch.name}
                </span>
                <ul className="flex flex-col gap-1 text-sm">
                  {site.licences.map((licence) => (
                    <li key={licence.id}>
                      <Link
                        href={`/compliance/licences/${licence.id}`}
                        className="underline underline-offset-2"
                      >
                        {licence.title}
                      </Link>{" "}
                      <span className="text-muted-foreground">
                        expired {formatDate(licence.expiresOn)}
                      </span>
                    </li>
                  ))}
                  {site.scales.map((scale) => (
                    <li key={scale.id}>
                      <Link
                        href={`/compliance/scales/${scale.id}`}
                        className="underline underline-offset-2"
                      >
                        Scale {scale.serialNo}
                      </Link>{" "}
                      <span className="text-muted-foreground">
                        verification lapsed {formatDate(scale.expiresOn)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
