"use client";

import {
  businessDateOf,
  formatQty,
  milliQty,
  paisa,
  subtractPaisa,
  type CatalogSearchResultDto,
  type Mushak610Dto,
  type Mushak610RowDto,
  type Register621ProductDto,
  type VatReturnDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { FileJson, FileSpreadsheet, FileText, Printer } from "lucide-react";
import Link from "next/link";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useLegalEntities } from "@/features/settings/legal-entity-api";
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { searchCatalog } from "@/features/suppliers/api";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import { currentMonth, monthDates, monthLabel, previousMonth, rateLabel, vatKeys } from "./api";

async function download(path: string, fallback: string, query: Record<string, string>) {
  try {
    const { blob, fileName } = await api.download(path, fallback, { query });
    saveBlob(fileName, blob);
  } catch (error) {
    toast.error(errorMessage(error));
  }
}

/** The page of a register entry's document, from the label the register gives it. */
export function documentHref(documentType: string, documentId: string): string | null {
  const pages: Readonly<Record<string, string>> = {
    "Goods receipt": "/purchasing/receipts/",
    "Sales invoice": "/sales/",
    "Voided sale": "/sales/",
    "Sales return": "/sales/returns/",
    "Purchase return": "/purchasing/returns/",
    "Branch transfer": "/inventory/transfers/",
    "Stock adjustment": "/inventory/adjustments/",
    "Stock count": "/inventory/counts/",
    Repack: "/inventory/repacks/",
  };
  const base = pages[documentType];
  return base ? `${base}${documentId}` : null;
}

function MonthField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Month</Label>
      <Input
        id={id}
        type="month"
        value={value}
        max={currentMonth()}
        onChange={(event) => onChange(event.target.value || currentMonth())}
        className="w-48"
      />
    </div>
  );
}

function Line({
  label,
  value,
  strong = false,
  hint,
  print = false,
}: {
  label: ReactNode;
  value: number;
  strong?: boolean;
  hint?: string;
  print?: boolean;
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
            className={cn("block text-xs font-normal text-muted-foreground", print && "text-ink")}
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

/** The 9.1 return's parts, laid out for the screen and the print. */
function ReturnSections({ data, print }: { data: VatReturnDto; print: boolean }) {
  const table = cn("w-full text-sm", print && "text-[9pt]");
  const section = (title: string, rows: ReactNode) => (
    <section className="flex flex-col gap-1">
      <h2 className={cn("text-base font-semibold", print && "text-[11pt]")}>{title}</h2>
      <table className={table}>
        <caption className="sr-only">{title}</caption>
        <tbody>{rows}</tbody>
      </table>
    </section>
  );
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-6", !print && "xl:grid-cols-2")}>
      {section(
        "Part 3 · Supplies (output VAT)",
        <>
          {data.supplies.byRate.map((line) => (
            <Line
              key={line.vatRateBp}
              label={`Supplies at ${rateLabel(line.vatRateBp)}`}
              hint="Value without VAT"
              value={line.taxablePaisa}
              print={print}
            />
          ))}
          {data.supplies.byRate.map((line) => (
            <Line
              key={`vat-${line.vatRateBp}`}
              label={`VAT at ${rateLabel(line.vatRateBp)}`}
              value={line.vatPaisa}
              print={print}
            />
          ))}
          <Line label="Zero-rated supplies" value={data.supplies.zeroRatedPaisa} print={print} />
          <Line label="Exempt supplies" value={data.supplies.exemptPaisa} print={print} />
          <Line label="Output VAT" value={data.supplies.outputVatPaisa} strong print={print} />
        </>,
      )}
      {section(
        "Part 4 · Purchases (input VAT)",
        <>
          <Line
            label="Purchases with a claimable VAT invoice"
            hint="Value without VAT"
            value={data.purchases.claimableTaxablePaisa}
            print={print}
          />
          <Line
            label="VAT on those purchases"
            value={data.purchases.claimableVatPaisa}
            print={print}
          />
          <Line
            label="VAT that cannot be claimed"
            hint="Shown for the record, not credited"
            value={data.purchases.notClaimableVatPaisa}
            print={print}
          />
          <Line label="Input VAT" value={data.purchases.inputVatPaisa} strong print={print} />
        </>,
      )}
      {section(
        "Part 5 · Increasing adjustments",
        <>
          <Line
            label="Debit notes (purchase returns)"
            value={data.increasingAdjustments.debitNotesVatPaisa}
            print={print}
          />
          <Line
            label="Large purchases not paid through a bank"
            value={data.increasingAdjustments.bankPaymentMissingPaisa}
            print={print}
          />
          <Line
            label="Total increasing"
            value={data.increasingAdjustments.totalPaisa}
            strong
            print={print}
          />
        </>,
      )}
      {section(
        "Part 6 · Decreasing adjustments",
        <>
          <Line
            label="Credit notes (sales returns)"
            value={data.decreasingAdjustments.creditNotesVatPaisa}
            print={print}
          />
          <Line
            label="Input VAT claimed late"
            value={data.decreasingAdjustments.lateClaimsPaisa}
            print={print}
          />
          <Line
            label="Total decreasing"
            value={data.decreasingAdjustments.totalPaisa}
            strong
            print={print}
          />
        </>,
      )}
    </div>
  );
}

/** VAT-12: the Mushak-9.1 monthly return — the figures to file, as a file for eVAT and Excel. */
export function VatReturn() {
  const { can, me } = useSession();
  const [filters, setFilters] = useQueryStates(
    {
      month: parseAsString.withDefault(previousMonth(currentMonth())),
      entity: parseAsString.withDefault(""),
    },
    { history: "replace" },
  );
  // ORG-13: each legal entity files its own return; the main one when none is picked.
  const entities = useLegalEntities({ enabled: can("business.view") });
  const entityQuery: Record<string, string> = filters.entity
    ? { legalEntityId: filters.entity }
    : {};
  const report = useQuery({
    queryKey: [...vatKeys.all, "return", filters.month, filters.entity],
    queryFn: () =>
      api.get<VatReturnDto>("/vat/return-9-1", {
        query: { month: filters.month, ...entityQuery },
      }),
  });
  const data = report.data;
  const today = businessDateOf(new Date());
  const net = data?.netPayablePaisa ?? 0;
  const carried = net < 0;
  const exportAs = (format: "json" | "xlsx") =>
    void download(
      "/vat/return-9-1/export",
      `mushak-9.1-${data?.legalEntity?.code ? `${data.legalEntity.code}-` : ""}${filters.month}.${format}`,
      { month: filters.month, format, ...entityQuery },
    );
  return (
    <>
      <PageHeader
        title="VAT return (Mushak 9.1)"
        description="The month's return of a legal entity: supplies and output VAT, purchases and input VAT, the adjustments, and what is payable. Download it for eVAT, or as Excel for your consultant."
        actions={[
          ...(can("vat.export")
            ? [
                {
                  label: "Download for eVAT (JSON)",
                  icon: FileJson,
                  onSelect: () => exportAs("json"),
                },
                {
                  label: "Download Excel",
                  icon: FileSpreadsheet,
                  onSelect: () => exportAs("xlsx"),
                },
              ]
            : []),
          { label: "Print", icon: Printer, onSelect: () => window.print() },
        ]}
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <MonthField
            id="return-month"
            value={filters.month}
            onChange={(month) => void setFilters({ month })}
          />
          {(entities.data?.length ?? 0) > 1 ? (
            <div className="flex w-full flex-col gap-1.5 sm:w-72">
              <label htmlFor="return-entity" className="text-sm font-medium">
                Legal entity
              </label>
              <SelectControl
                id="return-entity"
                value={filters.entity}
                onChange={(entity) => void setFilters({ entity })}
                placeholder={`${entities.data?.find((entity) => entity.isDefault)?.name ?? "Main"} (main)`}
                noneLabel={`${entities.data?.find((entity) => entity.isDefault)?.name ?? "Main"} (main)`}
                options={(entities.data ?? [])
                  .filter((entity) => !entity.isDefault)
                  .map((entity) => ({
                    value: entity.id,
                    label: `${entity.code} · ${entity.name}`,
                  }))}
              />
            </div>
          ) : null}
        </div>
        {report.isPending ? (
          <PageSkeleton />
        ) : report.isError || !data ? (
          <ErrorState error={report.error} onRetry={() => void report.refetch()} />
        ) : (
          <>
            {!data.business.vatRegistered ? (
              <Alert tone="info" title="Not VAT registered">
                {data.legalEntity?.name ?? "The business"} is not set as VAT registered, so no
                return is due. The figures are for reference.
              </Alert>
            ) : data.dueDate < today && filters.month < currentMonth() ? (
              <Alert tone="warning" title={`Was due on ${formatDate(data.dueDate)}`}>
                If it has not been filed, file it now; late filing carries a penalty.
              </Alert>
            ) : null}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
              <Card>
                <CardContent className="flex flex-col gap-1 p-4">
                  <span className="text-sm text-muted-foreground">Tax period</span>
                  <span className="text-xl font-semibold">{monthLabel(data.month)}</span>
                  <span className="text-xs text-muted-foreground">
                    {data.business.name}
                    {data.business.bin ? ` · BIN ${data.business.bin}` : ""}
                  </span>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="flex flex-col gap-1 p-4">
                  <span className="text-sm text-muted-foreground">Due</span>
                  <span className="text-xl font-semibold">{formatDate(data.dueDate)}</span>
                  <span className="text-xs text-muted-foreground">
                    {data.notes.creditNotes} credit and {data.notes.debitNotes} debit notes
                  </span>
                </CardContent>
              </Card>
              <Card className="border-primary/40">
                <CardContent className="flex flex-col gap-1 p-4">
                  <span className="text-sm text-muted-foreground">
                    {carried ? "Carried forward" : "Net VAT payable"}
                  </span>
                  <Money
                    value={carried ? subtractPaisa(paisa(0), paisa(net)) : paisa(net)}
                    className="text-2xl font-semibold"
                  />
                  <span className="text-xs text-muted-foreground">
                    Output − input + increasing − decreasing
                  </span>
                </CardContent>
              </Card>
            </div>
            <Card>
              <CardContent className="p-4 sm:p-6">
                <ReturnSections data={data} print={false} />
              </CardContent>
            </Card>
            <p className="text-xs text-muted-foreground">
              Prepared {formatDateTime(data.generatedAt)} · file layout {data.fileVersion}. Check it
              against the books before filing.
            </p>
            <PrintRoot page="A4" margin="14mm">
              <div className="flex flex-col gap-4 bg-paper text-[10pt] text-ink">
                <div>
                  <p className="text-[9pt]">Mushak 9.1</p>
                  <h1 className="text-[14pt] font-bold">VAT return · {monthLabel(data.month)}</h1>
                  <p className="text-[9pt]">
                    {data.business.name}
                    {data.business.bin ? ` · BIN ${data.business.bin}` : ""} ·{" "}
                    {formatDate(data.from)} to {formatDate(data.to)} · due{" "}
                    {formatDate(data.dueDate)} · printed {formatDateTime(new Date().toISOString())}{" "}
                    by {me.user.name}
                  </p>
                </div>
                <ReturnSections data={data} print />
                <p className="text-[11pt] font-semibold">
                  {carried ? "Carried forward" : "Net VAT payable"}:{" "}
                  <Money value={carried ? subtractPaisa(paisa(0), paisa(net)) : paisa(net)} />
                </p>
              </div>
            </PrintRoot>
          </>
        )}
      </div>
    </>
  );
}

function InvoiceTable({
  title,
  rows,
  purchase,
}: {
  title: string;
  rows: readonly Mushak610RowDto[];
  purchase: boolean;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">
          {title} <span className="font-normal text-muted-foreground">({rows.length})</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {rows.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">None above the threshold.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">{title}</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Invoice</TableHead>
                  <TableHead>{purchase ? "Supplier" : "Buyer"}</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead className="text-right">VAT</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.documentId}>
                    <TableCell>
                      <span className="flex flex-col">
                        <Link
                          href={
                            purchase
                              ? `/purchasing/receipts/${row.documentId}`
                              : `/sales/${row.documentId}`
                          }
                          className="font-mono hover:underline"
                        >
                          {row.invoiceNo ?? row.documentNumber ?? "—"}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {formatDate(row.invoiceDate)} · {row.branch.code}
                          {purchase && row.documentNumber ? ` · ${row.documentNumber}` : ""}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="flex flex-col">
                        <span>{row.partyName ?? "—"}</span>
                        <span className="text-xs text-muted-foreground">
                          {row.partyBin ? `BIN ${row.partyBin}` : "No BIN"}
                          {row.partyAddress ? ` · ${row.partyAddress}` : ""}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(row.valuePaisa)} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(row.vatPaisa)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** VAT-11: Mushak-6.10 — the month's purchase and sales invoices above the threshold. */
export function Mushak610() {
  const { can, me } = useSession();
  const [filters, setFilters] = useQueryStates(
    {
      month: parseAsString.withDefault(previousMonth(currentMonth())),
      branch: parseAsString.withDefault(""),
    },
    { history: "replace" },
  );
  const query = { month: filters.month, ...(filters.branch ? { branchId: filters.branch } : {}) };
  const report = useQuery({
    queryKey: [...vatKeys.all, "6.10", query],
    queryFn: () => api.get<Mushak610Dto>("/vat/mushak-6-10", { query }),
  });
  const data = report.data;
  return (
    <>
      <PageHeader
        title="Invoices above the limit (Mushak 6.10)"
        description="Every purchase and sales invoice of the month above the statutory value, with the other party's name, address and BIN, filed with the return."
        actions={
          can("vat.export")
            ? [
                {
                  label: "Download Excel",
                  icon: FileSpreadsheet,
                  onSelect: () =>
                    void download("/vat/mushak-6-10/export", `mushak-6.10-${filters.month}.xlsx`, {
                      ...query,
                      format: "xlsx",
                    }),
                },
                {
                  label: "Download PDF",
                  icon: FileText,
                  onSelect: () =>
                    void download("/vat/mushak-6-10/export", `mushak-6.10-${filters.month}.pdf`, {
                      ...query,
                      format: "pdf",
                    }),
                },
              ]
            : []
        }
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <MonthField
            id="m610-month"
            value={filters.month}
            onChange={(month) => void setFilters({ month })}
          />
          <div className="flex w-full flex-col gap-1.5 sm:w-72">
            <Label htmlFor="m610-branch">Branch</Label>
            <SelectControl
              id="m610-branch"
              value={filters.branch}
              onChange={(branch) => void setFilters({ branch })}
              placeholder="Every branch"
              noneLabel="Every branch"
              options={me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </div>
        </div>
        {report.isPending ? (
          <PageSkeleton />
        ) : report.isError || !data ? (
          <ErrorState error={report.error} onRetry={() => void report.refetch()} />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {monthLabel(data.month)} · invoices above <Money value={paisa(data.thresholdPaisa)} />{" "}
              including VAT
            </p>
            <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-4 text-sm lg:grid-cols-4">
              {[
                ["Purchases", data.totals.purchaseValuePaisa],
                ["VAT on them", data.totals.purchaseVatPaisa],
                ["Sales", data.totals.salesValuePaisa],
                ["VAT on them", data.totals.salesVatPaisa],
              ].map(([label, value], index) => (
                <div key={index} className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-lg font-semibold">
                    <Money value={paisa(Number(value))} />
                  </dd>
                </div>
              ))}
            </dl>
            <InvoiceTable title="Purchase invoices" rows={data.purchases} purchase />
            <InvoiceTable title="Sales invoices" rows={data.sales} purchase={false} />
          </>
        )}
      </div>
    </>
  );
}

const MOVEMENT_LABELS: Readonly<Record<string, string>> = {
  purchase: "Purchase",
  purchase_return: "Purchase return",
  supplier_claim: "Supplier price claim",
  sale: "Sale",
  sale_return: "Sale return",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  adjustment: "Adjustment",
  count: "Count",
};

export function movementLabel(type: string): string {
  return (
    MOVEMENT_LABELS[type] ?? type.replaceAll("_", " ").replace(/^./, (first) => first.toUpperCase())
  );
}

function ProductRegister({ product }: { product: Register621ProductDto }) {
  const unit = product.variant.unitCode;
  const qty = (value: number) => (value ? `${formatQty(milliQty(value))} ${unit}` : "—");
  const money = (value: number | null) => (value === null ? "—" : <Money value={paisa(value)} />);
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-2 pb-2">
        <CardTitle className="text-base">
          <Link href={`/inventory/stock/${product.variant.id}`} className="hover:underline">
            {product.variant.name}
          </Link>{" "}
          <span className="font-mono text-sm font-normal text-muted-foreground">
            {product.variant.sku}
          </span>
        </CardTitle>
        <span className="text-sm text-muted-foreground">
          Opening {qty(product.opening.qtyMilli)} ·{" "}
          <Money value={paisa(product.opening.valuePaisa)} />
        </span>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <caption className="sr-only">Register of {product.variant.name}</caption>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Date</TableHead>
                <TableHead>Document</TableHead>
                <TableHead>Party</TableHead>
                <TableHead className="text-right">In</TableHead>
                <TableHead className="text-right">Out</TableHead>
                <TableHead className="text-right">Value (no VAT)</TableHead>
                <TableHead className="text-right">VAT</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {product.entries.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-sm text-muted-foreground">
                    No movement in this period
                  </TableCell>
                </TableRow>
              ) : (
                product.entries.map((entry, index) => {
                  const href = documentHref(entry.documentType, entry.documentId);
                  return (
                    <TableRow key={`${entry.documentId}:${index}`}>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(entry.businessDate)}
                      </TableCell>
                      <TableCell>
                        <span className="flex flex-col">
                          {href ? (
                            <Link href={href} className="font-mono text-sm hover:underline">
                              {entry.documentNumber ?? "—"}
                            </Link>
                          ) : (
                            <span className="font-mono text-sm">{entry.documentNumber ?? "—"}</span>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {movementLabel(entry.type)}
                          </span>
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="flex flex-col text-sm">
                          <span>{entry.partyName ?? "—"}</span>
                          {entry.partyBin ? (
                            <span className="font-mono text-xs text-muted-foreground">
                              BIN {entry.partyBin}
                            </span>
                          ) : null}
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">
                        {qty(entry.qtyInMilli)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">
                        {qty(entry.qtyOutMilli)}
                      </TableCell>
                      <TableCell className="text-right">{money(entry.taxablePaisa)}</TableCell>
                      <TableCell className="text-right">{money(entry.vatPaisa)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <span className="flex flex-col items-end">
                          <span className="tabular-nums">{qty(entry.balanceQtyMilli)}</span>
                          <span className="text-xs text-muted-foreground">
                            <Money value={paisa(entry.balanceValuePaisa)} />
                          </span>
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
              <TableRow className="bg-muted/50 font-semibold hover:bg-muted/50">
                <TableCell colSpan={3}>Purchased · sold</TableCell>
                <TableCell className="text-right tabular-nums whitespace-nowrap">
                  {qty(product.totals.purchasedQtyMilli)}
                </TableCell>
                <TableCell className="text-right tabular-nums whitespace-nowrap">
                  {qty(product.totals.soldQtyMilli)}
                </TableCell>
                <TableCell className="text-right">
                  <span className="flex flex-col items-end">
                    <Money value={paisa(product.totals.purchaseTaxablePaisa)} />
                    <Money value={paisa(product.totals.salesTaxablePaisa)} />
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  <span className="flex flex-col items-end">
                    <Money value={paisa(product.totals.purchaseVatPaisa)} />
                    <Money value={paisa(product.totals.salesVatPaisa)} />
                  </span>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <span className="flex flex-col items-end">
                    <span>Closing {qty(product.closing.qtyMilli)}</span>
                    <Money value={paisa(product.closing.valuePaisa)} />
                  </span>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

/** VAT-09: Mushak-6.2.1 — a trader's purchase and sales register, product by product. */
export function Register621() {
  const { can, me, activeBranch } = useSession();
  const month = monthDates(currentMonth());
  const [filters, setFilters] = useQueryStates(
    {
      branch: parseAsString.withDefault(activeBranch?.id ?? ""),
      from: parseAsString.withDefault(month.from),
      to: parseAsString.withDefault(month.to),
      variant: parseAsString.withDefault(""),
      variantName: parseAsString.withDefault(""),
      page: parseAsInteger.withDefault(1),
    },
    { history: "replace" },
  );
  const [exporting, setExporting] = useState(false);
  const query = {
    branchId: filters.branch,
    from: filters.from || month.from,
    to: filters.to || month.to,
    ...(filters.variant ? { variantId: filters.variant } : {}),
  };
  const register = useQuery({
    queryKey: [...vatKeys.all, "6.2.1", query, filters.page],
    queryFn: () =>
      api.list<Register621ProductDto>("/vat/register-6-2-1", {
        query: { ...query, page: filters.page, pageSize: 20 },
      }),
    enabled: Boolean(filters.branch),
    placeholderData: (previous) => previous,
  });
  const total = register.data?.meta.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 20));
  const exportAs = async (format: "csv" | "xlsx") => {
    setExporting(true);
    await download(
      "/vat/register-6-2-1/export",
      `mushak-6.2.1-${query.from}-${query.to}.${format}`,
      { ...query, format },
    );
    setExporting(false);
  };
  return (
    <>
      <PageHeader
        title="Purchase–sales register (Mushak 6.2.1)"
        description="For a trader: each product's purchases and sales with the other party and VAT, and the stock balance after each, for one branch and period."
        actions={
          can("vat.export") && filters.branch
            ? [
                {
                  label: "Download Excel",
                  icon: FileSpreadsheet,
                  disabled: exporting,
                  onSelect: () => void exportAs("xlsx"),
                },
                {
                  label: "Download CSV",
                  icon: FileText,
                  disabled: exporting,
                  onSelect: () => void exportAs("csv"),
                },
              ]
            : []
        }
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex w-full flex-col gap-1.5 sm:w-64">
            <Label htmlFor="r621-branch">Branch</Label>
            <SelectControl
              id="r621-branch"
              value={filters.branch}
              onChange={(branch) => void setFilters({ branch, page: 1 })}
              placeholder="Choose a branch"
              options={me.branches.map((branch) => ({
                value: branch.id,
                label: `${branch.code} · ${branch.name}`,
              }))}
            />
          </div>
          <div className="flex w-full flex-col gap-1.5 sm:w-72">
            <Label htmlFor="r621-product">Product</Label>
            <EntityPicker<CatalogSearchResultDto>
              id="r621-product"
              value={null}
              onChange={(value) =>
                void setFilters({
                  variant: value?.variantId ?? "",
                  variantName: value ? searchResultName(value) : "",
                  page: 1,
                })
              }
              search={searchCatalog}
              onScan={async (code) => (await searchCatalog(code))[0] ?? null}
              getKey={(value) => value.variantId}
              renderOption={(value) => searchResultName(value)}
              renderValue={(value) => searchResultName(value)}
              placeholder={filters.variantName || "Every product"}
              queryKey={["catalog", "search"]}
            />
          </div>
          <FilterBar
            dateRange={{
              from: filters.from,
              to: filters.to,
              onChange: ({ from, to }) =>
                void setFilters({ from: from || month.from, to: to || month.to, page: 1 }),
            }}
            activeCount={filters.variant ? 1 : 0}
            onClear={() => void setFilters({ variant: "", variantName: "", page: 1 })}
          />
        </div>
        {!filters.branch ? (
          <EmptyState
            title="Choose a branch"
            description="The register is kept for one branch at a time."
          />
        ) : register.isPending ? (
          <PageSkeleton />
        ) : register.isError ? (
          <ErrorState error={register.error} onRetry={() => void register.refetch()} />
        ) : register.data.data.length === 0 ? (
          <EmptyState
            title="No products moved"
            description="No product was bought, sold or moved in this period."
          />
        ) : (
          <>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {formatDate(query.from)} – {formatDate(query.to)} · {total.toLocaleString("en-US")}{" "}
              product
              {total === 1 ? "" : "s"}
            </p>
            {register.data.data.map((product) => (
              <ProductRegister key={product.variant.id} product={product} />
            ))}
            {pages > 1 ? (
              <div className="flex items-center justify-end gap-2 text-sm">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={filters.page <= 1}
                  onClick={() => void setFilters({ page: filters.page - 1 })}
                >
                  Previous
                </Button>
                <span className="tabular-nums">
                  {filters.page} / {pages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={filters.page >= pages}
                  onClick={() => void setFilters({ page: filters.page + 1 })}
                >
                  Next
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
