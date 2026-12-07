"use client";

import { paisa } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { refHref } from "./model";

const PAGE_SIZE = 25;

export interface LedgerRow {
  readonly id: string;
  readonly amountPaisa: number;
  readonly balanceAfterPaisa: number;
  readonly branch: { readonly code: string } | null;
  readonly businessDate: string;
  readonly ref: { readonly type: string; readonly id: string } | null;
  readonly note: string | null;
  readonly createdBy: { readonly name: string } | null;
}

/**
 * The append-only history of a card or a wallet, newest first: what happened, by whom, the
 * signed amount and the balance after it, with a link to the document behind it.
 */
export function LedgerTable<T extends LedgerRow>({
  title,
  path,
  queryKey,
  ledger,
  label,
  empty,
}: {
  title: string;
  path: string;
  queryKey: (query: { page: number }) => readonly unknown[];
  ledger: "card" | "wallet";
  label: (row: T) => string;
  empty: { icon: LucideIcon; title: string; description: string };
}) {
  const [page, setPage] = useState(1);
  const entries = useQuery({
    queryKey: queryKey({ page }),
    queryFn: () => api.list<T>(path, { query: { page, pageSize: PAGE_SIZE } }),
    placeholderData: (previous) => previous,
  });
  if (entries.isPending) return <PageSkeleton rows={4} />;
  if (entries.isError)
    return <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />;
  if (entries.data.data.length === 0) return <EmptyState {...empty} />;
  const pages = Math.max(1, Math.ceil(entries.data.meta.total / PAGE_SIZE));
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <caption className="sr-only">{title}</caption>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Date</TableHead>
              <TableHead>What</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.data.data.map((row) => {
              const href = refHref(row.ref, ledger);
              return (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {formatDate(row.businessDate)}
                  </TableCell>
                  <TableCell>
                    <span className="flex min-w-48 flex-col">
                      {href ? (
                        <Link href={href} className="hover:underline">
                          {label(row)}
                        </Link>
                      ) : (
                        <span>{label(row)}</span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {[row.branch?.code, row.note, row.createdBy?.name]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <span className={cn(row.amountPaisa > 0 && "text-success-strong")}>
                      {row.amountPaisa > 0 ? "+" : ""}
                      <Money value={paisa(row.amountPaisa)} />
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Money value={paisa(row.balanceAfterPaisa)} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span className="tabular-nums">
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}
