"use client";

import {
  AUDIT_ACTIONS,
  type AuditEntryDto,
  type BranchDto,
  type BusinessDto,
  type TerminalDto,
  type UserListItemDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Circle, ScrollText } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { formatDateTime, formatRelative } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { SalesDashboard } from "./sales-dashboard";

interface Step {
  readonly title: string;
  readonly detail: string;
  readonly href: string;
  readonly done: boolean;
}

function greeting(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dhaka",
      hour: "numeric",
      hour12: false,
    }).format(now),
  );
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/**
 * The dashboard: the day's figures (RPT-01) for `dashboard.view`, then the first-run setup steps
 * while any is left, the user's access, and recent activity (05 §6a onboarding).
 */
export function DashboardOverview() {
  const { me, can, activeBranch } = useSession();
  const business = useQuery({
    queryKey: queryKeys.business,
    queryFn: () => api.get<BusinessDto>("/business"),
    enabled: can("business.view"),
  });
  const branches = useQuery({
    queryKey: queryKeys.branches({ status: "active", pageSize: 100 }),
    queryFn: () => api.list<BranchDto>("/branches", { query: { status: "active", pageSize: 100 } }),
    enabled: can("branch.view"),
  });
  const terminals = useQuery({
    queryKey: queryKeys.terminals({ status: "active", pageSize: 1 }),
    queryFn: () =>
      api.list<TerminalDto>("/terminals", { query: { status: "active", pageSize: 1 } }),
    enabled: can("terminal.view"),
  });
  const users = useQuery({
    queryKey: queryKeys.users({ status: "active", pageSize: 1 }),
    queryFn: () =>
      api.list<UserListItemDto>("/users", { query: { status: "active", pageSize: 1 } }),
    enabled: can("user.view"),
  });
  const audit = useQuery({
    queryKey: queryKeys.audit({ pageSize: 8 }),
    queryFn: () => api.list<AuditEntryDto>("/audit", { query: { pageSize: 8 } }),
    enabled: can("audit.view"),
  });

  const steps: Step[] = [];
  if (business.data) {
    const profileDone = Boolean(
      business.data.address &&
      business.data.phone &&
      (!business.data.vatRegistered || business.data.bin),
    );
    steps.push({
      title: "Complete the business profile",
      detail: "Address, phone, and BIN if VAT-registered",
      href: "/settings/business",
      done: profileDone,
    });
  }
  if (branches.data) {
    const incomplete = branches.data.data.filter(
      (branch) => !branch.address || !branch.phone,
    ).length;
    steps.push({
      title: "Check branch details",
      detail:
        incomplete === 0
          ? `${branches.data.meta.total} active branch${branches.data.meta.total === 1 ? "" : "es"}`
          : `${incomplete} branch${incomplete === 1 ? " needs" : "es need"} an address or phone`,
      href: "/settings/branches",
      done: incomplete === 0,
    });
  }
  if (terminals.data) {
    steps.push({
      title: "Set up counters",
      detail: `${terminals.data.meta.total} active terminal${terminals.data.meta.total === 1 ? "" : "s"}`,
      href: "/settings/terminals",
      done: terminals.data.meta.total > 0,
    });
  }
  if (users.data) {
    steps.push({
      title: "Add your staff",
      detail: `${users.data.meta.total} active user${users.data.meta.total === 1 ? "" : "s"}`,
      href: "/settings/users",
      done: users.data.meta.total > 1,
    });
  }
  const loadingSteps = [business, branches, terminals, users].some((query) => query.isLoading);
  const remaining = steps.filter((step) => !step.done).length;

  return (
    <>
      <PageHeader
        title={`${greeting(new Date())}, ${me.user.name.split(" ")[0] ?? me.user.name}`}
        description={
          activeBranch ? `Working in ${activeBranch.name} (${activeBranch.code})` : me.business.name
        }
      />
      {can("dashboard.view") ? (
        <div className="mb-6">
          <SalesDashboard />
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-3">
        {loadingSteps || remaining > 0 || steps.length === 0 ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Getting started</CardTitle>
              <CardDescription>
                {loadingSteps
                  ? "Checking your setup…"
                  : steps.length === 0
                    ? "Your role has no setup tasks."
                    : remaining === 0
                      ? "Everything is set up."
                      : `${remaining} of ${steps.length} steps left`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingSteps ? (
                <div className="flex flex-col gap-3">
                  {Array.from({ length: 4 }, (_, index) => (
                    <Skeleton key={index} className="h-14 w-full" />
                  ))}
                </div>
              ) : steps.length === 0 ? (
                <EmptyState
                  title="Nothing to set up"
                  description="Your access covers day-to-day work. Ask the owner if you need more."
                />
              ) : (
                <ul className="flex flex-col divide-y">
                  {steps.map((step) => (
                    <li key={step.title}>
                      <Link
                        href={step.href}
                        className="flex min-h-14 items-center gap-3 py-3 hover:bg-muted/50 sm:px-2"
                      >
                        {step.done ? (
                          <CheckCircle2
                            className="size-5 shrink-0 text-success-strong"
                            aria-label="Done"
                          />
                        ) : (
                          <Circle
                            className="size-5 shrink-0 text-muted-foreground"
                            aria-label="To do"
                          />
                        )}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-medium">{step.title}</span>
                          <span className="text-sm text-muted-foreground">{step.detail}</span>
                        </span>
                        <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}
        <Card className="lg:self-start">
          <CardHeader>
            <CardTitle>Your access</CardTitle>
            <CardDescription>
              Signed in since {formatDateTime(me.session.createdAt)}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-1.5">
              {me.roles.map((role) => (
                <Badge key={role.id} tone="primary">
                  {role.name}
                </Badge>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              {me.isOwner
                ? "Every branch"
                : `${me.branches.length} branch${me.branches.length === 1 ? "" : "es"}: ${me.branches.map((branch) => branch.code).join(", ")}`}
            </p>
            <Button variant="outline" asChild>
              <Link href="/account">Manage my account</Link>
            </Button>
          </CardContent>
        </Card>
        {can("audit.view") ? (
          <Card className="lg:col-span-3">
            <CardHeader className="flex-row items-center justify-between">
              <div className="flex flex-col gap-1">
                <CardTitle>Recent activity</CardTitle>
                <CardDescription>The latest changes across the business</CardDescription>
              </div>
              <Button variant="ghost" asChild>
                <Link href="/settings/audit">
                  View audit log
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {audit.isError ? (
                <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />
              ) : audit.isPending ? (
                <div className="flex flex-col gap-2">
                  {Array.from({ length: 5 }, (_, index) => (
                    <Skeleton key={index} className="h-10 w-full" />
                  ))}
                </div>
              ) : audit.data.data.length === 0 ? (
                <EmptyState icon={ScrollText} title="No activity yet" />
              ) : (
                <ul className="flex flex-col divide-y">
                  {audit.data.data.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:gap-3"
                    >
                      <span className="flex-1 text-sm">
                        <span className="font-medium">
                          {entry.actor?.name ??
                            (entry.action.startsWith("auth.") ? "Someone" : "System")}
                        </span>{" "}
                        <span className="text-muted-foreground">
                          {(AUDIT_ACTIONS as Record<string, string>)[entry.action]?.toLowerCase() ??
                            entry.action}
                        </span>
                        {entry.branch ? (
                          <span className="text-muted-foreground"> · {entry.branch.code}</span>
                        ) : null}
                      </span>
                      <time
                        dateTime={entry.at}
                        title={formatDateTime(entry.at)}
                        className="text-xs text-muted-foreground tabular-nums"
                      >
                        {formatRelative(entry.at)}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
