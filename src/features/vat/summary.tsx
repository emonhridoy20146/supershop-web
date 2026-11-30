"use client";

import {
  addPaisa,
  paisa,
  subtractPaisa,
  type VatRateLineDto,
  type VatSummaryDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { FileText, Printer } from "lucide-react";
import Link from "next/link";
import { parseAsString, useQueryStates } from "nuqs";
import type { ReactNode } from "react";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime } from "@/lib/format";
import { currentMonth, monthDates, monthLabel, rateLabel, vatKeys } from "./api";

/** An amount shown as taken away (returns, carried-forward credit). */
export const minus = (value: number) => subtractPaisa(paisa(0), paisa(value));

/** Whether the month owes VAT, carries a credit forward, or is nil. */
export function netPosition(netPayablePaisa: number): "payable" | "carried" | "nil" {
  if (netPayablePaisa > 0) return "payable";
  if (netPayablePaisa < 0) return "carried";
  return "nil";
}

/** The rates of sales and returns side by side, highest rate first. */
export function rateRows(
  sales: readonly VatRateLineDto[],
  returns: readonly VatRateLineDto[],
): { rateBp: number; sales: VatRateLineDto | null; returns: VatRateLineDto | null }[] {
  const rates = [...new Set([...sales, ...returns].map((line) => line.vatRateBp))].sort(
    (a, b) => b - a,
  );
  return rates.map((rateBp) => ({
    rateBp,
    sales: sales.find((line) => line.vatRateBp === rateBp) ?? null,
    returns: returns.find((line) => line.vatRateBp === rateBp) ?? null,
  }));
}

function Row({
  label,
  value,
  strong = false,
  hint,
  print,
}: {
  label: ReactNode;
  value: number;
  strong?: boolean;
  hint?: string;
  print: boolean;
}) {
  return (
    <tr
      className={cn(
        "border-b last:border-b-0",
        print && "border-ink/30",
        strong && "font-semibold",
      )}
    >
      <th
        scope="row"
        className={cn(
          "py-2 pr-3 text-left font-normal",
          strong && "font-semibold",
          print && "py-1",
        )}
      >
        {label}
        {hint ? (
          <span
            className={cn("block text-xs text-muted-foreground", print && "text-[8pt] text-ink")}
          >
            {hint}
          </span>
        ) : null}
      </th>
      <td className={cn("py-2 text-right tabular-nums", print && "py-1")}>
        <Money value={paisa(value)} />
      </td>
    </tr>
  );
}

function OutputTable({ data, print }: { data: VatSummaryDto; print: boolean }) {
  const rows = rateRows(data.output.sales, data.output.returns);
  const head = cn("py-2 text-right font-medium", print ? "py-1" : "text-muted-foreground");
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className={cn("w-full text-sm", print && "text-[9pt]")}>
          <caption className="sr-only">Output VAT by rate</caption>
          <thead>
            <tr className={cn("border-b", print && "border-ink")}>
              <th scope="col" className={cn(head, "text-left")}>
                Rate
              </th>
              <th scope="col" className={head}>
                Sales (no VAT)
              </th>
              <th scope="col" className={head}>
                VAT
              </th>
              <th scope="col" className={head}>
                Returns VAT
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-3 text-center text-muted-foreground">
                  No sales at a VAT rate this month
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.rateBp} className={cn("border-b", print && "border-ink/30")}>
                  <th scope="row" className="py-2 text-left font-normal">
                    {rateLabel(row.rateBp)}
                  </th>
                  <td className="py-2 text-right tabular-nums">
                    <Money value={paisa(row.sales?.taxablePaisa ?? 0)} />
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    <Money value={paisa(row.sales?.vatPaisa ?? 0)} />
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {row.returns ? <Money value={minus(row.returns.vatPaisa)} /> : "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <table className={cn("w-full text-sm", print && "text-[9pt]")}>
        <caption className="sr-only">Output VAT totals</caption>
        <tbody>
          <Row label="Exempt sales" value={data.output.exemptSalesPaisa} print={print} />
          <Row label="Zero-rated sales" value={data.output.zeroRatedSalesPaisa} print={print} />
          <Row
            label="Output VAT, after returns"
            value={data.output.netOutputVatPaisa}
            strong
            print={print}
          />
        </tbody>
      </table>
    </div>
  );
}

function InputTable({ data, print }: { data: VatSummaryDto; print: boolean }) {
  return (
    <table className={cn("w-full text-sm", print && "text-[9pt]")}>
      <caption className="sr-only">Input VAT</caption>
      <tbody>
        <Row
          label="Purchases with a claimable VAT invoice"
          value={data.input.claimableTaxablePaisa}
          hint="Value without VAT"
          print={print}
        />
        <Row label="VAT on those purchases" value={data.input.claimableVatPaisa} print={print} />
        <Row
          label="Less purchase returns (debit notes)"
          value={minus(data.input.returnsVatPaisa)}
          print={print}
        />
        <Row label="Input VAT to claim" value={data.input.netInputVatPaisa} strong print={print} />
        <Row
          label="VAT paid that cannot be claimed"
          value={data.input.notClaimableVatPaisa}
          hint="No supplier BIN, no VAT invoice, or not recoverable; it stays in the cost"
          print={print}
        />
        {data.adjustments &&
        (data.adjustments.increasingPaisa !== 0 || data.adjustments.decreasingPaisa !== 0) ? (
          <>
            <Row
              label="Increasing adjustments"
              value={data.adjustments.increasingPaisa}
              hint="Input VAT taken back: large purchases not paid through a bank in time"
              print={print}
            />
            <Row
              label="Decreasing adjustments"
              value={minus(data.adjustments.decreasingPaisa)}
              hint="Input VAT claimed late"
              print={print}
            />
          </>
        ) : null}
      </tbody>
    </table>
  );
}

/** VAT-04: output and input VAT of a month and what is payable — the figures for the 9.1 return. */
export function VatSummary() {
  const { me } = useSession();
  const [filters, setFilters] = useQueryStates(
    {
      month: parseAsString.withDefault(currentMonth()),
      branch: parseAsString.withDefault(""),
    },
    { history: "replace" },
  );
  const summary = useQuery({
    queryKey: vatKeys.summary(filters.month, filters.branch),
    queryFn: () =>
      api.get<VatSummaryDto>("/vat/summary", {
        query: { month: filters.month, ...(filters.branch ? { branchId: filters.branch } : {}) },
      }),
  });
  const data = summary.data;
  const branch = me.branches.find((entry) => entry.id === filters.branch);
  const scope = branch ? `${branch.code} · ${branch.name}` : "Every branch";
  const range = monthDates(filters.month);
  const position = data ? netPosition(data.netPayablePaisa) : "nil";
  const registerQuery = `?from=${range.from}&to=${range.to}`;
  const outputSales = data
    ? addPaisa(...data.output.sales.map((line) => paisa(line.taxablePaisa)))
    : paisa(0);

  const figures = data
    ? [
        {
          label: "Output VAT",
          value: data.output.netOutputVatPaisa,
          hint: (
            <>
              On <Money value={outputSales} /> of taxable sales, after returns
            </>
          ),
        },
        {
          label: "Input VAT to claim",
          value: data.input.netInputVatPaisa,
          hint: "From purchases with a VAT invoice, after returns",
        },
        {
          label: position === "carried" ? "Carried forward" : "Net VAT payable",
          value: position === "carried" ? minus(data.netPayablePaisa) : data.netPayablePaisa,
          hint:
            position === "carried"
              ? "Input VAT is more than output VAT this month"
              : data.adjustments &&
                  (data.adjustments.increasingPaisa !== 0 || data.adjustments.decreasingPaisa !== 0)
                ? "Output less input, with the month's adjustments"
                : "Output less input",
        },
      ]
    : [];

  return (
    <>
      <PageHeader
        title="VAT summary"
        description="Output VAT on sales, input VAT on purchases and the net payable for a month: the figures for the Mushak 9.1 return."
        actions={[{ label: "Print", icon: Printer, onSelect: () => window.print() }]}
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="vat-month">Month</Label>
            <Input
              id="vat-month"
              type="month"
              value={filters.month}
              max={currentMonth()}
              onChange={(event) => void setFilters({ month: event.target.value || currentMonth() })}
              className="w-48"
            />
          </div>
          <div className="flex w-full flex-col gap-1.5 sm:w-72">
            <Label htmlFor="vat-branch">Branch</Label>
            <SelectControl
              id="vat-branch"
              value={filters.branch}
              onChange={(value) => void setFilters({ branch: value })}
              placeholder="Every branch"
              noneLabel="Every branch"
              options={me.branches.map((entry) => ({
                value: entry.id,
                label: `${entry.code} · ${entry.name}`,
              }))}
            />
          </div>
        </div>
        {summary.isPending ? (
          <PageSkeleton />
        ) : summary.isError || !data ? (
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
        ) : (
          <>
            {!data.vatRegistered ? (
              <Alert tone="info" title="Not VAT registered">
                The business has no BIN set as VAT registered, so no return is due. The figures are
                shown for reference.
              </Alert>
            ) : null}
            <p className="text-sm text-muted-foreground">
              {monthLabel(data.month)} · {formatDate(data.from)} to {formatDate(data.to)} · {scope}
            </p>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
              {figures.map((figure, index) => (
                <Card key={figure.label} className={cn(index === 2 && "border-primary/40")}>
                  <CardContent className="flex flex-col gap-1 p-4">
                    <span className="text-sm text-muted-foreground">{figure.label}</span>
                    <Money value={paisa(figure.value)} className="text-2xl font-semibold" />
                    <span className="text-xs text-muted-foreground">{figure.hint}</span>
                  </CardContent>
                </Card>
              ))}
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
              <Card>
                <CardHeader className="flex-row items-baseline justify-between gap-2 pb-2">
                  <CardTitle className="text-base">Output VAT (sales)</CardTitle>
                  <Link
                    href={`/vat/sales${registerQuery}`}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    Sales register
                  </Link>
                </CardHeader>
                <CardContent>
                  <OutputTable data={data} print={false} />
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="flex-row items-baseline justify-between gap-2 pb-2">
                  <CardTitle className="text-base">Input VAT (purchases)</CardTitle>
                  <Link
                    href={`/vat/purchases${registerQuery}`}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    Purchase register
                  </Link>
                </CardHeader>
                <CardContent>
                  <InputTable data={data} print={false} />
                </CardContent>
              </Card>
            </div>
            <Card>
              <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
                <FileText className="size-4 text-muted-foreground" aria-hidden />
                <span>
                  {data.notes.creditNotes} credit note{data.notes.creditNotes === 1 ? "" : "s"} and{" "}
                  {data.notes.debitNotes} debit note{data.notes.debitNotes === 1 ? "" : "s"} issued
                  this month
                </span>
                <Link
                  href={`/vat/notes?from=${range.from}&to=${range.to}`}
                  className="font-medium text-primary hover:underline"
                >
                  Credit and debit notes
                </Link>
              </CardContent>
            </Card>
            <PrintRoot page="A4" margin="14mm">
              <div className="flex flex-col gap-4 bg-paper text-ink">
                <div>
                  <h1 className="text-[14pt] font-bold">VAT summary · {monthLabel(data.month)}</h1>
                  <p className="text-[9pt]">
                    {me.business.name} · {scope} · {formatDate(data.from)} to {formatDate(data.to)}{" "}
                    · printed {formatDateTime(new Date().toISOString())} by {me.user.name}
                  </p>
                </div>
                <dl className="flex flex-wrap gap-x-6 gap-y-1 text-[10pt]">
                  {figures.map((figure) => (
                    <div key={figure.label} className="flex gap-1">
                      <dt>{figure.label}:</dt>
                      <dd className="font-semibold">
                        <Money value={paisa(figure.value)} />
                      </dd>
                    </div>
                  ))}
                </dl>
                <section>
                  <h2 className="mb-1 text-[11pt] font-semibold">Output VAT (sales)</h2>
                  <OutputTable data={data} print />
                </section>
                <section>
                  <h2 className="mb-1 text-[11pt] font-semibold">Input VAT (purchases)</h2>
                  <InputTable data={data} print />
                </section>
                <p className="text-[9pt]">
                  Credit notes: {data.notes.creditNotes} · debit notes: {data.notes.debitNotes}
                </p>
              </div>
            </PrintRoot>
          </>
        )}
      </div>
    </>
  );
}
