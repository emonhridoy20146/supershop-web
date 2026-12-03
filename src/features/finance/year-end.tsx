"use client";

import {
  ACCOUNTING_EXPORT_FORMATS,
  businessDateOf,
  paisa,
  type FiscalYearDto,
  type FiscalYearStatus,
} from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarCheck, FileSpreadsheet, FileDown, Lock, LockOpen } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import { detailedError, financeKeys, useFinanceMutation } from "./common";

const STATUS: Readonly<
  Record<FiscalYearStatus, { label: string; tone: "success" | "warning" | "neutral" }>
> = {
  open: { label: "Open", tone: "success" },
  closing: { label: "Closing", tone: "warning" },
  closed: { label: "Closed", tone: "neutral" },
};

function useFiscalYears() {
  return useQuery({
    queryKey: financeKeys.list("fiscal-years", {}),
    queryFn: () => api.get<FiscalYearDto[]>("/fiscal-years"),
  });
}

type Step = { year: FiscalYearDto; step: "start-closing" | "close" };

/** FIN-10: open → closing (audit adjustments only) → closed, with profit to retained earnings. */
export function YearEndScreen() {
  const { can } = useSession();
  const years = useFiscalYears();
  const [step, setStep] = useState<Step | null>(null);
  const today = businessDateOf(new Date());
  return (
    <>
      <PageHeader
        title="Year-end closing"
        description="Close a fiscal year in two steps: stop ordinary posting while the auditor's adjustments go in, then close it — the year's profit moves to retained earnings and the year is locked."
      />
      {years.isPending ? (
        <PageSkeleton rows={3} />
      ) : years.isError ? (
        <ErrorState error={years.error} onRetry={() => void years.refetch()} />
      ) : years.data.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="No fiscal years yet"
          description="Years appear once the books have entries in them."
        />
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Fiscal years">
          {years.data.map((year) => {
            const status = STATUS[year.status];
            const ended = year.endsOn < today;
            return (
              <li key={year.startYear} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold">{year.label}</span>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {formatDate(year.startsOn)} to {formatDate(year.endsOn)}
                    </span>
                  </div>
                  <div className="text-right text-sm">
                    <span className="block text-muted-foreground">
                      {year.profitPaisa < 0 ? "Loss" : "Profit"}
                    </span>
                    <Money
                      value={paisa(Math.abs(year.profitPaisa))}
                      className="text-lg font-semibold"
                    />
                  </div>
                </div>
                {year.status === "closing" ? (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Ordinary posting into this year is stopped. Audit adjustments go in as manual
                    journals by those who may close the year.
                  </p>
                ) : null}
                {year.status === "closed" ? (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Closed {year.closedAt ? formatDateTime(year.closedAt) : ""}
                    {year.closedBy ? ` by ${year.closedBy.name}` : ""}.{" "}
                    {year.closingEntryId ? (
                      <Link
                        href={`/accounting/journals/${year.closingEntryId}`}
                        className="underline"
                      >
                        See the closing entry
                      </Link>
                    ) : null}
                  </p>
                ) : null}
                {can("year_end.close") && year.status !== "closed" ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {year.status === "open" ? (
                      <Button
                        variant="outline"
                        onClick={() => setStep({ year, step: "start-closing" })}
                        disabled={!ended}
                      >
                        <LockOpen aria-hidden />
                        Start closing
                      </Button>
                    ) : (
                      <Button onClick={() => setStep({ year, step: "close" })}>
                        <Lock aria-hidden />
                        Close the year
                      </Button>
                    )}
                    {year.status === "open" && !ended ? (
                      <span className="text-xs text-muted-foreground">
                        Can start once the year has ended on {formatDate(year.endsOn)}.
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={step !== null} onOpenChange={(open) => (open ? null : setStep(null))}>
        <DialogContent>
          {step ? (
            <StepForm
              key={`${step.year.startYear}-${step.step}`}
              {...step}
              onDone={() => setStep(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function StepForm({ year, step, onDone }: Step & { onDone: () => void }) {
  const mutation = useFinanceMutation<FiscalYearDto>();
  const [reason, setReason] = useState("");
  const closing = step === "close";
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            method: "post",
            path: `/fiscal-years/${year.startYear}/${step}`,
            body: reason.trim() ? { reason: reason.trim() } : {},
          },
          {
            onSuccess: () => {
              toast.success(closing ? `${year.label} closed` : `${year.label} is closing`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {closing ? `Close ${year.label}?` : `Start closing ${year.label}?`}
        </DialogTitle>
        <DialogDescription>
          {closing
            ? "The income and expense accounts are cleared into retained earnings by a closing entry, and nothing more can be posted into the year."
            : "Sales, purchases, payments and other ordinary posting dated in the year are refused from now; only audit adjustments can still go in."}
        </DialogDescription>
      </DialogHeader>
      {closing ? (
        <Alert tone="warning" title="This cannot be undone">
          {year.profitPaisa < 0 ? "A loss of " : "A profit of "}
          <Money value={paisa(Math.abs(year.profitPaisa))} /> moves to retained earnings.
        </Alert>
      ) : null}
      <Field id="step-reason" label="Note" hint="Optional; kept in the audit log">
        <Textarea
          id="step-reason"
          value={reason}
          maxLength={300}
          placeholder={closing ? "e.g. Audit signed off" : "e.g. Books handed to the auditor"}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <FormError message={mutation.isError ? detailedError(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant={closing ? "destructive" : "default"}
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          {closing ? "Close the year" : "Start closing"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const FORMAT_LABELS: Readonly<Record<(typeof ACCOUNTING_EXPORT_FORMATS)[number], string>> = {
  tally_xml: "Tally (XML vouchers)",
  xlsx: "Excel workbook",
};

/** A period: a fiscal year to pick from, or any dates. */
function Period({
  idPrefix,
  from,
  to,
  onChange,
  years,
}: {
  idPrefix: string;
  from: string;
  to: string;
  onChange: (period: { from: string; to: string }) => void;
  years: readonly FiscalYearDto[];
}) {
  const matching = years.find((year) => year.startsOn === from && year.endsOn === to);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field id={`${idPrefix}-year`} label="Fiscal year" className="min-w-0">
        <SelectControl
          id={`${idPrefix}-year`}
          value={matching ? String(matching.startYear) : ""}
          onChange={(value) => {
            const year = years.find((entry) => String(entry.startYear) === value);
            if (year) onChange({ from: year.startsOn, to: year.endsOn });
          }}
          placeholder="Other dates"
          options={years.map((year) => ({ value: String(year.startYear), label: year.label }))}
        />
      </Field>
      <Field id={`${idPrefix}-from`} label="From" className="min-w-0">
        <Input
          id={`${idPrefix}-from`}
          type="date"
          value={from}
          max={to || undefined}
          onChange={(event) => onChange({ from: event.target.value, to })}
        />
      </Field>
      <Field id={`${idPrefix}-to`} label="To" className="min-w-0">
        <Input
          id={`${idPrefix}-to`}
          type="date"
          value={to}
          min={from || undefined}
          onChange={(event) => onChange({ from, to: event.target.value })}
        />
      </Field>
    </div>
  );
}

function useDownload(path: string, fallback: string) {
  return useMutation({
    mutationFn: async (query: Record<string, string>) => {
      const { blob, fileName } = await api.download(path, fallback, { query });
      saveBlob(fileName, blob);
    },
    onError: (error) => toast.error(detailedError(error)),
  });
}

/** FIN-12 and INT-08: the books for the external auditor and for accounting software. */
export function BookExportsScreen() {
  const { me } = useSession();
  const years = useFiscalYears();
  const yearList = years.data ?? [];
  const today = businessDateOf(new Date());
  const current = yearList.find((year) => year.startsOn <= today && year.endsOn >= today);
  const [auditor, setAuditor] = useState<{ from: string; to: string } | null>(null);
  const [books, setBooks] = useState<{ from: string; to: string } | null>(null);
  const fallback = { from: current?.startsOn ?? `${today.slice(0, 4)}-01-01`, to: today };
  const auditorPeriod = auditor ?? fallback;
  const booksPeriod = books ?? fallback;
  const [auditorBranch, setAuditorBranch] = useState("");
  const [booksBranch, setBooksBranch] = useState("");
  const [format, setFormat] = useState<(typeof ACCOUNTING_EXPORT_FORMATS)[number]>("tally_xml");
  const [problem, setProblem] = useState<{ auditor?: string; books?: string }>({});
  const auditorDownload = useDownload("/book-exports/auditor", "auditor-workbook.xlsx");
  const booksDownload = useDownload(
    "/book-exports/accounting",
    format === "tally_xml" ? "tally-vouchers.xml" : "vouchers.xlsx",
  );
  const branchOptions = me.branches.map((branch) => ({
    value: branch.id,
    label: `${branch.code} · ${branch.name}`,
  }));
  const valid = (period: { from: string; to: string }) =>
    !period.from || !period.to
      ? "Choose both dates"
      : period.from > period.to
        ? "It ends before it starts"
        : null;
  return (
    <>
      <PageHeader
        title="Exports for auditors"
        description="The books of a period as files: a workbook for the external auditor, and vouchers for Tally or another accounting package."
      />
      {years.isError ? (
        <div className="mb-4">
          <ErrorState error={years.error} onRetry={() => void years.refetch()} />
        </div>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Auditor&apos;s workbook</CardTitle>
            <p className="text-sm text-muted-foreground">
              One Excel file with every voucher, the general ledger, the trial balance and a list of
              attached documents.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Period
              idPrefix="auditor"
              from={auditorPeriod.from}
              to={auditorPeriod.to}
              onChange={setAuditor}
              years={yearList}
            />
            <Field id="auditor-branch" label="Branch">
              <SelectControl
                id="auditor-branch"
                value={auditorBranch}
                onChange={setAuditorBranch}
                placeholder="Every branch"
                noneLabel="Every branch"
                options={branchOptions}
              />
            </Field>
            <FormError message={problem.auditor ?? null} />
            <Button
              className="self-start"
              disabled={auditorDownload.isPending}
              aria-busy={auditorDownload.isPending}
              onClick={() => {
                const issue = valid(auditorPeriod);
                setProblem((current) => ({ ...current, auditor: issue ?? undefined }));
                if (issue) return;
                auditorDownload.mutate({
                  ...auditorPeriod,
                  ...(auditorBranch ? { branchId: auditorBranch } : {}),
                });
              }}
            >
              <FileSpreadsheet aria-hidden />
              {auditorDownload.isPending ? "Preparing…" : "Download workbook"}
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Accounting software</CardTitle>
            <p className="text-sm text-muted-foreground">
              The period&apos;s vouchers to import into Tally, or as a workbook for another package.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Period
              idPrefix="books"
              from={booksPeriod.from}
              to={booksPeriod.to}
              onChange={setBooks}
              years={yearList}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="books-branch" label="Branch" className="min-w-0">
                <SelectControl
                  id="books-branch"
                  value={booksBranch}
                  onChange={setBooksBranch}
                  placeholder="Every branch"
                  noneLabel="Every branch"
                  options={branchOptions}
                />
              </Field>
              <Field id="books-format" label="Format" className="min-w-0">
                <SelectControl
                  id="books-format"
                  value={format}
                  onChange={(value) => setFormat(value as typeof format)}
                  placeholder="Format"
                  options={ACCOUNTING_EXPORT_FORMATS.map((value) => ({
                    value,
                    label: FORMAT_LABELS[value],
                  }))}
                />
              </Field>
            </div>
            <FormError message={problem.books ?? null} />
            <Button
              className="self-start"
              disabled={booksDownload.isPending}
              aria-busy={booksDownload.isPending}
              onClick={() => {
                const issue = valid(booksPeriod);
                setProblem((current) => ({ ...current, books: issue ?? undefined }));
                if (issue) return;
                booksDownload.mutate({
                  ...booksPeriod,
                  format,
                  ...(booksBranch ? { branchId: booksBranch } : {}),
                });
              }}
            >
              <FileDown aria-hidden />
              {booksDownload.isPending ? "Preparing…" : "Download vouchers"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
