"use client";

import { businessDateOf, type PosSignalDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryStates } from "nuqs";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";

type Flag = PosSignalDto["flags"][number];

export const SIGNAL_COLUMNS: readonly { readonly key: Flag; readonly label: string }[] = [
  { key: "voids", label: "Bills voided" },
  { key: "lineRemoves", label: "Lines removed" },
  { key: "drawerOpens", label: "Drawer opened, no sale" },
  { key: "discountApprovals", label: "Discounts approved" },
];

/** Flagged cashiers first (most flags first), then by name. */
export function sortSignals(rows: readonly PosSignalDto[]): PosSignalDto[] {
  return [...rows].sort(
    (a, b) => b.flags.length - a.flags.length || a.cashier.name.localeCompare(b.cashier.name, "en"),
  );
}

/** POS-21: per cashier and day, voids, removed lines, no-sale openings and approved discounts. */
export function PosSignals() {
  const { me } = useSession();
  const today = businessDateOf(new Date());
  const [filters, setFilters] = useQueryStates(
    { date: parseAsString.withDefault(today), branch: parseAsString.withDefault("") },
    { history: "replace" },
  );
  const signals = useQuery({
    queryKey: ["pos-signals", filters.date, filters.branch],
    queryFn: () =>
      api.get<PosSignalDto[]>("/pos-signals", {
        query: { date: filters.date, ...(filters.branch ? { branchId: filters.branch } : {}) },
      }),
  });
  const rows = sortSignals(signals.data ?? []);
  const flagged = rows.filter((row) => row.flags.length > 0).length;
  return (
    <>
      <PageHeader
        title="Counter signals"
        description="Voids, removed lines, drawers opened without a sale and approved discounts per cashier. A count above the branch's limit is flagged for a closer look; it is not proof of anything."
        breadcrumbs={[{ label: "Shifts", href: "/shifts" }, { label: "Counter signals" }]}
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="signals-date">Day</Label>
            <Input
              id="signals-date"
              type="date"
              value={filters.date}
              max={today}
              onChange={(event) => void setFilters({ date: event.target.value || today })}
              className="w-44"
            />
          </div>
          <div className="flex w-full flex-col gap-1.5 sm:w-72">
            <Label htmlFor="signals-branch">Branch</Label>
            <SelectControl
              id="signals-branch"
              value={filters.branch}
              onChange={(value) => void setFilters({ branch: value })}
              placeholder="Every branch"
              noneLabel="Every branch"
              options={me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </div>
        </div>
        {signals.isPending ? (
          <PageSkeleton />
        ) : signals.isError ? (
          <ErrorState error={signals.error} onRetry={() => void signals.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Nothing to look at"
            description={`No cashier voided, removed lines, opened the drawer or had a discount approved on ${formatDate(filters.date)}.`}
          />
        ) : (
          <>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {flagged === 0
                ? "Every cashier is within the branch limits."
                : `${flagged} cashier${flagged === 1 ? "" : "s"} above a limit.`}{" "}
              Limits are set in Settings → Operating rules.
            </p>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <caption className="sr-only">Counter signals on {formatDate(filters.date)}</caption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Cashier</TableHead>
                    {SIGNAL_COLUMNS.map((column) => (
                      <TableHead key={column.key} className="text-right">
                        {column.label}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={`${row.cashier.id}:${row.branch.id}`}>
                      <TableCell>
                        <Link
                          href={`/reports/pos_activity?from=${row.date}&to=${row.date}&branch=${row.branch.id}&cashier=${row.cashier.id}&cashierName=${encodeURIComponent(row.cashier.name)}`}
                          className="flex flex-col hover:underline"
                        >
                          <span className="font-medium">{row.cashier.name}</span>
                          <span className="text-xs text-muted-foreground">{row.branch.code}</span>
                        </Link>
                      </TableCell>
                      {SIGNAL_COLUMNS.map((column) => {
                        const over = row.flags.includes(column.key);
                        return (
                          <TableCell
                            key={column.key}
                            className={cn("text-right tabular-nums", over && "font-semibold")}
                          >
                            <span className="inline-flex items-center justify-end gap-1.5">
                              {over ? (
                                <Badge tone="warning">
                                  <TriangleAlert aria-hidden />
                                  Above limit
                                </Badge>
                              ) : null}
                              {row[column.key]}
                            </span>
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
