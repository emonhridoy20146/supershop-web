"use client";

import { businessDateOf } from "@supershop/shared";
import { parseAsString, useQueryStates } from "nuqs";
import { type ReactNode } from "react";
import { FilterBar } from "@/components/filter-bar";
import { useSession } from "@/features/auth/session";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { ALL_BRANCHES } from "./api";
import { parsePeriod, type InsightPeriod } from "./insights-model";
import { PeriodFields } from "./period-fields";

/** The insight reports (BIZ-06 to BIZ-10). */
export const INSIGHTS = "/analytics/insights";

export function usePeriodState(extra: Record<string, string>) {
  const [raw, setRaw] = useQueryStates(
    {
      from: parseAsString,
      to: parseAsString,
      branch: parseAsString,
      ...Object.fromEntries(
        Object.entries(extra).map(([key, fallback]) => [key, parseAsString.withDefault(fallback)]),
      ),
    },
    { history: "replace" },
  );
  const values = raw as Record<string, string | null>;
  const period = parsePeriod(
    { from: values.from, to: values.to, branch: values.branch },
    businessDateOf(new Date()),
  );
  const set = (patch: Record<string, string | null>) => void setRaw(patch as never);
  return { period, values, set };
}

export function useBranchFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (branchId: string) => void;
}): {
  key: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
} {
  const { me } = useSession();
  return {
    key: "branch",
    label: "Branch",
    value: value || "any",
    options: [
      { value: "any", label: "Every branch" },
      ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
    ],
    onChange: (next) => onChange(next === "any" ? "" : next),
  };
}

export function useScopeText(branchId: string): string {
  const { me } = useSession();
  return branchId
    ? (me.branches.find((branch) => branch.id === branchId)?.name ?? "One branch")
    : "Every branch";
}

export function periodText(from: string, to: string): string {
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
}

export function PeriodFilters({
  period,
  set,
  selects = [],
  branch = true,
}: {
  period: InsightPeriod;
  set: (patch: Record<string, string | null>) => void;
  selects?: readonly {
    key: string;
    label: string;
    value: string;
    options: readonly { value: string; label: string }[];
    onChange: (value: string) => void;
  }[];
  branch?: boolean;
}) {
  const branchFilter = useBranchFilter({
    value: period.branchId,
    onChange: (next) => set({ branch: next || null }),
  });
  return (
    <div className="flex flex-col gap-3">
      <PeriodFields
        from={period.from}
        to={period.to}
        stock={false}
        onChange={(range) => set({ from: range.from, to: range.to })}
      />
      <FilterBar filters={[...(branch ? [branchFilter] : []), ...selects]} />
    </div>
  );
}

export function insightQuery<T>(name: string, path: string, query: Record<string, string>) {
  return {
    queryKey: ["analytics", "insights", name, query] as const,
    queryFn: () => api.get<T>(path, { ...ALL_BRANCHES, query }),
  };
}

export function Tone({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        tone === "success" && "text-success-strong",
        tone === "destructive" && "text-destructive-strong",
      )}
    >
      {children}
    </span>
  );
}
