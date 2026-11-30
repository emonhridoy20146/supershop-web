"use client";

import type { InvoiceChainCheckDto, TerminalDto } from "@supershop/shared";
import { useMutation } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { fetchAllPages } from "./api";

export interface CounterChain {
  readonly terminal: Pick<TerminalDto, "id" | "code" | "name" | "branch">;
  readonly check: InvoiceChainCheckDto;
}

/** The headline of a run over every counter: all intact, or which counters are broken. */
export function chainHeadline(results: readonly CounterChain[]): {
  readonly ok: boolean;
  readonly title: string;
} {
  const broken = results.filter((entry) => !entry.check.intact);
  const invoices = results.reduce((sum, entry) => sum + entry.check.checked, 0);
  if (broken.length === 0)
    return {
      ok: true,
      title: `Every invoice chain is intact: ${invoices.toLocaleString("en-US")} invoice${invoices === 1 ? "" : "s"} on ${results.length} counter${results.length === 1 ? "" : "s"}`,
    };
  return {
    ok: false,
    title: `Invoices were changed or removed at ${broken
      .map((entry) => `${entry.terminal.branch.code} · ${entry.terminal.code}`)
      .join(", ")}`,
  };
}

/** VAT-20: walks each counter's hash-chained invoices on the server. */
export function useInvoiceChainCheck() {
  return useMutation({
    mutationFn: async (): Promise<CounterChain[]> => {
      const terminals = await fetchAllPages<TerminalDto>("/terminals", {
        status: "all",
        sort: "code",
      });
      const results: CounterChain[] = [];
      for (const terminal of terminals) {
        const check = await api.get<InvoiceChainCheckDto>("/sales/invoice-chain/verify", {
          query: { terminalId: terminal.id },
        });
        results.push({ terminal, check });
      }
      return results;
    },
  });
}

export function InvoiceChainResult({ results }: { results: readonly CounterChain[] }) {
  const headline = chainHeadline(results);
  return (
    <Alert tone={headline.ok ? "success" : "destructive"} title={headline.title}>
      <div className="flex flex-col gap-3">
        <p>
          {headline.ok
            ? "No invoice has been edited, removed or slipped in since chaining began."
            : "An invoice's figures no longer match its chain. Tell the owner now and keep the latest database backup."}
        </p>
        <div className="overflow-x-auto rounded-md border bg-card">
          <Table>
            <caption className="sr-only">Invoice chain of each counter</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Counter</TableHead>
                <TableHead className="text-right">Invoices</TableHead>
                <TableHead>Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {results.map(({ terminal, check }) => (
                <TableRow key={terminal.id}>
                  <TableCell className="whitespace-nowrap">
                    {terminal.branch.code} · {terminal.code}
                    <span className="block text-xs text-muted-foreground">{terminal.name}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {check.checked.toLocaleString("en-US")}
                  </TableCell>
                  <TableCell>
                    {check.intact ? (
                      <Badge tone="success">Intact</Badge>
                    ) : (
                      <span className="flex flex-col gap-1">
                        <Badge tone="destructive">Broken</Badge>
                        <span className="text-xs">
                          At {check.brokenAt?.invoiceNo || `link ${check.brokenAt?.seq ?? "?"}`}
                        </span>
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </Alert>
  );
}
