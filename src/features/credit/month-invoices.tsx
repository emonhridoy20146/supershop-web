"use client";

import {
  businessDateOf,
  CREDIT_ACCOUNT_TYPE_LABELS,
  CREDIT_ACCOUNT_TYPES,
  paisa,
  uuidv7,
  type CreditAccountDto,
  type CreditMonthInvoiceDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { FileDown, FilePlus2, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { useListScreen } from "@/features/settings/list-screen";
import { monthLabel, rateLabel } from "@/features/vat/api";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import {
  issueProblems,
  lastEndedMonth,
  movementRows,
  recentMonths,
  type IssueForm,
} from "./month-invoices-model";

export const MONTH_INVOICES = "/credit/month-invoices";
const RECENT_MONTHS = 12;
const PICKER_SIZE = 20;
const ACCOUNT_INVOICES_SHOWN = 24;

const monthKeys = {
  all: ["credit", "month-invoices"] as const,
  one: (id: string) => ["credit", "month-invoices", "one", id] as const,
  account: (customerId: string) => ["credit", "month-invoices", "account", customerId] as const,
};

const columns: ColumnDef<CreditMonthInvoiceDto>[] = [
  {
    id: "number",
    header: "Invoice",
    cell: ({ row }) => (
      <Link href={`${MONTH_INVOICES}/${row.original.id}`} className="font-mono hover:underline">
        {row.original.number}
      </Link>
    ),
    meta: { label: "Invoice", sortField: "number", csv: (row) => row.number },
  },
  {
    id: "period",
    header: "Month",
    cell: ({ row }) => monthLabel(row.original.period),
    meta: { label: "Month", sortField: "period", csv: (row) => row.period },
  },
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.customer.name}</span>
        <span className="text-xs text-muted-foreground">
          {CREDIT_ACCOUNT_TYPE_LABELS[row.original.customer.accountType]}
        </span>
      </span>
    ),
    meta: { label: "Customer", csv: (row) => row.customer.name },
  },
  {
    id: "credit",
    header: "Bought on credit",
    cell: ({ row }) => <Money value={paisa(row.original.totals.creditPaisa)} />,
    meta: { label: "Bought on credit", align: "right", csv: (row) => row.totals.creditPaisa },
  },
  {
    id: "closing",
    header: "Owed at month end",
    cell: ({ row }) => (
      <Money value={paisa(row.original.account.closingBalancePaisa)} className="font-medium" />
    ),
    meta: {
      label: "Owed at month end",
      align: "right",
      csv: (row) => row.account.closingBalancePaisa,
    },
  },
  {
    id: "due",
    header: "Due",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.dueDate)}</span>
    ),
    meta: { label: "Due", lowPriority: true, csv: (row) => row.dueDate },
  },
];

function useIssueInvoice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { id: string; customerId: string; period: string }) =>
      api.post<CreditMonthInvoiceDto>("/credit-month-invoices", body),
    onSuccess: (invoice) => {
      queryClient.setQueryData(monthKeys.one(invoice.id), invoice);
      return queryClient.invalidateQueries({ queryKey: monthKeys.all });
    },
  });
}

/** Issues one customer's invoice for a month that has ended. */
function IssueDialog({
  account,
  onClose,
}: {
  /** Fixed when issued from the account page. */
  account: Pick<CreditAccountDto, "customer"> | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const issue = useIssueInvoice();
  const today = businessDateOf(new Date());
  const [id] = useState(uuidv7);
  const [picked, setPicked] = useState<CreditAccountDto | null>(null);
  const chosen = account ?? picked;
  const [period, setPeriod] = useState(lastEndedMonth(today));
  const [errors, setErrors] = useState<Partial<Record<keyof IssueForm, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const submit = () => {
    const form = { customerId: chosen?.customer.id ?? "", period };
    const problems = issueProblems(form, today);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setFormError(null);
    issue.mutate(
      { id, ...form },
      {
        onSuccess: (invoice) => {
          toast.success(`Invoice ${invoice.number} issued`);
          onClose();
          router.push(`${MONTH_INVOICES}/${invoice.id}`);
        },
        onError: (failure) => setFormError(errorMessage(failure)),
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Issue a monthly invoice</DialogTitle>
            <DialogDescription>
              One invoice for every credit sale of the month, with each sale&apos;s tax invoice
              number. It is issued once and never changes.
            </DialogDescription>
          </DialogHeader>
          {account ? null : (
            <Field id="month-invoice-customer" label="Customer" required error={errors.customerId}>
              <EntityPicker<CreditAccountDto>
                id="month-invoice-customer"
                value={picked}
                onChange={setPicked}
                search={async (q) =>
                  (
                    await api.list<CreditAccountDto>("/credit-accounts", {
                      query: { q, pageSize: PICKER_SIZE },
                    })
                  ).data
                }
                getKey={(value) => value.customer.id}
                renderOption={(value) => (
                  <span className="truncate">
                    {value.customer.name}{" "}
                    <span className="text-muted-foreground">{value.customer.code}</span>
                  </span>
                )}
                renderValue={(value) => `${value.customer.name} (${value.customer.code})`}
                placeholder="Search credit customers"
                queryKey={["credit", "picker", "month-invoice"]}
                invalid={Boolean(errors.customerId)}
              />
            </Field>
          )}
          <Field
            id="month-invoice-period"
            label="Month"
            required
            hint="A month that has ended."
            error={errors.period}
          >
            <Input
              id="month-invoice-period"
              type="month"
              value={period}
              max={lastEndedMonth(today)}
              onChange={(event) => setPeriod(event.target.value)}
              aria-invalid={errors.period ? true : undefined}
            />
          </Field>
          <FormError message={formError} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={issue.isPending} aria-busy={issue.isPending}>
              Issue invoice
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** CRD-23 (D-199): every monthly consolidated invoice issued, newest month first. */
export function CreditMonthInvoices() {
  const router = useRouter();
  const { can } = useSession();
  const [issuing, setIssuing] = useState(false);
  const months = recentMonths(businessDateOf(new Date()), RECENT_MONTHS);
  const screen = useListScreen<CreditMonthInvoiceDto>({
    screen: "credit.month-invoices",
    path: "/credit-month-invoices",
    queryKey: (query) => [...monthKeys.all, query],
    sort: "-period",
    filters: { period: "", accountType: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Monthly invoices"
        description="One invoice a month for each institutional credit account: every credit sale with its tax invoice number, the VAT and the month's account. Issued on the 1st, or here."
        primaryAction={
          can("credit.account.manage") ? (
            <Button onClick={() => setIssuing(true)}>
              <FilePlus2 aria-hidden />
              Issue invoice
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(`${MONTH_INVOICES}/${row.id}`)}
        caption="Monthly invoices"
        exportName="credit-monthly-invoices"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "period",
                label: "Month",
                value: state.filters.period || "any",
                options: [
                  { value: "any", label: "Every month" },
                  ...months.map((month) => ({ value: month, label: monthLabel(month) })),
                ],
                onChange: (value) => update({ period: value === "any" ? "" : value }),
              },
              {
                key: "accountType",
                label: "Account type",
                value: state.filters.accountType || "any",
                options: [
                  { value: "any", label: "Every type" },
                  ...CREDIT_ACCOUNT_TYPES.map((type) => ({
                    value: type,
                    label: CREDIT_ACCOUNT_TYPE_LABELS[type],
                  })),
                ],
                onChange: (value) => update({ accountType: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{row.customer.name}</span>
              <Money value={paisa(row.account.closingBalancePaisa)} className="font-medium" />
            </div>
            <span className="font-mono text-sm">{row.number}</span>
            <span className="text-sm text-muted-foreground">
              {monthLabel(row.period)} · due {formatDate(row.dueDate)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ReceiptText}
            title={screen.filtered ? "No invoice matches" : "No monthly invoices yet"}
            description={
              screen.filtered
                ? "Try another month or account type."
                : "They are issued on the 1st for the account types chosen on the rules page."
            }
          />
        }
      />
      {issuing ? <IssueDialog account={null} onClose={() => setIssuing(false)} /> : null}
    </>
  );
}

function PdfButton({ invoice }: { invoice: Pick<CreditMonthInvoiceDto, "id" | "number"> }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const { blob, fileName } = await api.download(
        `/credit-month-invoices/${invoice.id}/invoice.pdf`,
        `${invoice.number}.pdf`,
      );
      saveBlob(fileName, blob);
    } catch (failure) {
      toast.error(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" onClick={() => void download()} disabled={busy} aria-busy={busy}>
      <FileDown aria-hidden />
      {busy ? "Preparing…" : "Invoice PDF"}
    </Button>
  );
}

/** One monthly invoice: its sales, VAT by rate and the month's account. */
export function CreditMonthInvoicePage({ id }: { id: string }) {
  const invoice = useQuery({
    queryKey: monthKeys.one(id),
    queryFn: () => api.get<CreditMonthInvoiceDto>(`/credit-month-invoices/${id}`),
  });
  const crumbs = [
    { label: "Credit", href: "/credit" },
    { label: "Monthly invoices", href: MONTH_INVOICES },
  ];
  if (invoice.isPending || invoice.isError)
    return (
      <>
        <PageHeader title="Monthly invoice" breadcrumbs={crumbs} />
        {invoice.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={invoice.error} onRetry={() => void invoice.refetch()} />
        )}
      </>
    );
  const data = invoice.data;
  return (
    <>
      <PageHeader
        title={`${data.customer.name} · ${monthLabel(data.period)}`}
        description={`Invoice ${data.number}, issued ${formatDate(data.issuedOn)}, due ${formatDate(data.dueDate)}.`}
        breadcrumbs={[...crumbs, { label: data.number }]}
        primaryAction={<PdfButton invoice={data} />}
      />
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Bought on credit", data.totals.creditPaisa],
            ["Sales total", data.totals.totalPaisa],
            ["VAT in it", data.totals.vatPaisa],
            ["Owed at month end", data.account.closingBalancePaisa],
          ].map(([label, value]) => (
            <Card key={label}>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold">
                <Money value={paisa(Number(value))} />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Customer</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">Name</dt>
                <dd>
                  <Link
                    href={`/credit/${data.customer.id}`}
                    className="font-medium hover:underline"
                  >
                    {data.customer.name}
                  </Link>{" "}
                  <span className="text-muted-foreground">{data.customer.code}</span>
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">BIN</dt>
                <dd className="font-mono">{data.customer.bin ?? "—"}</dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">Account type</dt>
                <dd>{CREDIT_ACCOUNT_TYPE_LABELS[data.customer.accountType]}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <section className="flex flex-col gap-2" aria-labelledby="month-invoice-sales">
          <h2 id="month-invoice-sales" className="text-base font-semibold">
            Sales of the month
          </h2>
          {data.sales.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title="No sales"
              description="Only payments and returns moved the account this month."
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-lg border md:block">
                <Table>
                  <caption className="sr-only">Sales of the month</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Tax invoice</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Branch</TableHead>
                      <TableHead className="text-right">Before VAT</TableHead>
                      <TableHead className="text-right">VAT</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">On credit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.sales.map((sale) => (
                      <TableRow key={sale.saleId}>
                        <TableCell>
                          <Link
                            href={`/sales/${sale.saleId}`}
                            className="font-mono hover:underline"
                          >
                            {sale.invoiceNo}
                          </Link>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(sale.businessDate)}
                        </TableCell>
                        <TableCell>{sale.branch.name}</TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(sale.netPaisa)} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(sale.vatPaisa)} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(sale.totalPaisa)} />
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          <Money value={paisa(sale.creditPaisa)} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableBody>
                    <TableRow className="bg-muted/40 font-medium hover:bg-muted/40">
                      <TableCell colSpan={3}>Total</TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(data.totals.netPaisa)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(data.totals.vatPaisa)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(data.totals.totalPaisa)} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(data.totals.creditPaisa)} />
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
              <ul className="flex flex-col gap-2 md:hidden" aria-label="Sales of the month">
                {data.sales.map((sale) => (
                  <li key={sale.saleId} className="flex flex-col gap-1 rounded-lg border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/sales/${sale.saleId}`}
                        className="font-mono text-sm hover:underline"
                      >
                        {sale.invoiceNo}
                      </Link>
                      <Money value={paisa(sale.creditPaisa)} className="font-medium" />
                    </div>
                    <span className="text-sm text-muted-foreground">
                      {formatDate(sale.businessDate)} · {sale.branch.name} · total{" "}
                      <Money value={paisa(sale.totalPaisa)} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">VAT by rate</CardTitle>
            </CardHeader>
            <CardContent>
              {data.vatByRate.length === 0 ? (
                <p className="text-sm text-muted-foreground">No VAT this month.</p>
              ) : (
                <dl className="flex flex-col gap-2 text-sm">
                  {data.vatByRate.map((rate) => (
                    <div key={rate.vatRateBp} className="flex items-center justify-between gap-2">
                      <dt>
                        {rateLabel(rate.vatRateBp)} on <Money value={paisa(rate.netPaisa)} />
                      </dt>
                      <dd className="font-medium">
                        <Money value={paisa(rate.vatPaisa)} />
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">The month&apos;s account</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-col gap-2 text-sm">
                {movementRows(data.account).map((row) => (
                  <div
                    key={row.label}
                    className={
                      row.total
                        ? "flex items-center justify-between gap-2 font-medium"
                        : "flex items-center justify-between gap-2 text-muted-foreground"
                    }
                  >
                    <dt>{row.label}</dt>
                    <dd>
                      {row.less ? "less " : ""}
                      <Money value={paisa(row.amountPaisa)} />
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

/** The account page's tab: this customer's monthly invoices, and issuing one. */
export function AccountMonthInvoices({ account }: { account: Pick<CreditAccountDto, "customer"> }) {
  const { can } = useSession();
  const [issuing, setIssuing] = useState(false);
  const invoices = useQuery({
    queryKey: monthKeys.account(account.customer.id),
    queryFn: () =>
      api.list<CreditMonthInvoiceDto>("/credit-month-invoices", {
        query: { customerId: account.customer.id, pageSize: ACCOUNT_INVOICES_SHOWN },
      }),
  });
  return (
    <div className="flex flex-col gap-3">
      {can("credit.account.manage") ? (
        <Button variant="outline" className="self-start" onClick={() => setIssuing(true)}>
          <FilePlus2 aria-hidden />
          Issue invoice
        </Button>
      ) : null}
      {invoices.isPending ? <PageSkeleton rows={2} /> : null}
      {invoices.isError ? (
        <ErrorState error={invoices.error} onRetry={() => void invoices.refetch()} />
      ) : null}
      {invoices.data && invoices.data.data.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="No monthly invoices"
          description="Institutional accounts get one on the 1st for the month before."
        />
      ) : null}
      {invoices.data && invoices.data.data.length > 0 ? (
        <ul className="flex flex-col gap-2" aria-label="Monthly invoices">
          {invoices.data.data.map((invoice) => (
            <li key={invoice.id}>
              <Link
                href={`${MONTH_INVOICES}/${invoice.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 hover:bg-muted/50"
              >
                <span className="flex flex-col">
                  <span className="font-medium">{monthLabel(invoice.period)}</span>
                  <span className="font-mono text-xs text-muted-foreground">{invoice.number}</span>
                </span>
                <span className="flex flex-col items-end text-sm">
                  <Money
                    value={paisa(invoice.account.closingBalancePaisa)}
                    className="font-medium"
                  />
                  <span className="text-muted-foreground">due {formatDate(invoice.dueDate)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {issuing ? <IssueDialog account={account} onClose={() => setIssuing(false)} /> : null}
    </div>
  );
}
