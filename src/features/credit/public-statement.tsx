"use client";

import {
  CREDIT_AGEING_BUCKET_LABELS,
  CREDIT_AGEING_BUCKETS,
  paisa,
  type CustomerLedgerType,
  type CustomerStatementDto,
} from "@supershop/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, FileText } from "lucide-react";
import { toast } from "sonner";
import { Money } from "@/components/money";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import { RepayPanel } from "./repay-panel";

/** How each ledger entry reads to the customer (not the shop's own words). */
export const PUBLIC_LEDGER_LABELS: Readonly<Record<CustomerLedgerType, string>> = {
  opening: "Opening balance",
  sale: "Bought on credit",
  return: "Returned",
  void: "Bill cancelled",
  payment: "Paid",
  adjustment: "Adjustment",
  write_off: "Written off",
};

/** "1 Nov 2026 – 30 Nov 2026", or "Up to 30 Nov 2026" without a start. */
export function periodText(from: string | null, to: string): string {
  return from ? `${formatDate(from)} – ${formatDate(to)}` : `Up to ${formatDate(to)}`;
}

/** The buckets that hold money, in age order, for the "how old is it" row. */
export function ageingRows(ageing: CustomerStatementDto["ageing"]) {
  return CREDIT_AGEING_BUCKETS.filter((bucket) => ageing[bucket] > 0).map((bucket) => ({
    bucket,
    label: CREDIT_AGEING_BUCKET_LABELS[bucket],
    amountPaisa: ageing[bucket],
  }));
}

const keys = {
  statement: (token: string) => ["public-statement", token] as const,
  repayment: (token: string) => ["public-statement", token, "repayment"] as const,
};

/** CRD-19 (D-201): paying the dues from the statement link (PUBLIC, the token is the credential). */
export function statementRepayEndpoints(token: string) {
  const base = `/public/statements/${encodeURIComponent(token)}`;
  return {
    page: `${base}/repayment`,
    pay: `${base}/repayment`,
    claim: `${base}/transfer-claims`,
    autoDebit: `${base}/auto-debit`,
  };
}

/** CRD-17: the monthly statement a credit customer opens from the SMS link (PUBLIC, D-125). */
export function PublicStatement({ token }: { token: string }) {
  const statement = useQuery({
    queryKey: keys.statement(token),
    queryFn: () =>
      api.get<CustomerStatementDto>(`/public/statements/${encodeURIComponent(token)}`, {
        branchId: null,
      }),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  const pdf = useMutation({
    mutationFn: () =>
      api.download(`/public/statements/${encodeURIComponent(token)}/pdf`, "statement.pdf", {
        branchId: null,
      }),
    onSuccess: ({ blob, fileName }) => saveBlob(fileName, blob),
    onError: () => toast.error("The PDF could not be made. Try again."),
  });

  return (
    <main className="flex min-h-dvh flex-col items-center bg-muted/40 px-4 py-8">
      <div className="flex w-full max-w-2xl flex-col gap-4">
        {statement.isPending ? (
          <PageSkeleton rows={6} />
        ) : statement.isError ? (
          statement.error instanceof ApiError && statement.error.status === 404 ? (
            <EmptyState
              icon={FileText}
              as="h1"
              title="This statement link does not open"
              description="It may have lapsed or been withdrawn. Ask the shop for your statement."
            />
          ) : (
            <ErrorState error={statement.error} onRetry={() => void statement.refetch()} />
          )
        ) : (
          <>
            <StatementBody
              data={statement.data}
              onPdf={() => pdf.mutate()}
              pdfPending={pdf.isPending}
            />
            <div className="rounded-lg border bg-background p-4">
              <RepayPanel
                endpoints={statementRepayEndpoints(token)}
                queryKey={keys.repayment(token)}
                slips={false}
              />
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export function StatementBody({
  data,
  onPdf,
  pdfPending,
  titleAs: Title = "h1",
}: {
  data: CustomerStatementDto;
  onPdf: () => void;
  pdfPending: boolean;
  /** The statement's own title is the page's h1, unless it sits under another page title. */
  titleAs?: "h1" | "h2";
}) {
  const ageing = ageingRows(data.ageing);
  const business = [data.business.address, data.business.phone].filter(Boolean).join(" · ");
  const summary: readonly [string, number][] = [
    ["Opening balance", data.openingBalancePaisa],
    ["Bought on credit", data.debitsPaisa],
    ["Paid and returned", data.creditsPaisa],
  ];
  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="text-sm font-medium">{data.business.name}</p>
        {business ? <p className="text-xs text-muted-foreground">{business}</p> : null}
        {data.business.bin ? (
          <p className="text-xs text-muted-foreground">BIN {data.business.bin}</p>
        ) : null}
        <Title className="mt-3 text-2xl font-semibold">Your credit statement</Title>
        <p className="text-sm text-muted-foreground">
          {data.customer.name} · <span className="font-mono">{data.customer.code}</span> ·{" "}
          {periodText(data.from, data.to)}
        </p>
        <Button
          variant="outline"
          className="mt-2 self-start"
          disabled={pdfPending}
          aria-busy={pdfPending}
          onClick={onPdf}
        >
          <Download aria-hidden />
          {pdfPending ? "Preparing…" : "Download PDF"}
        </Button>
      </header>

      <section aria-labelledby="statement-summary" className="rounded-lg border bg-card p-4">
        <h2 id="statement-summary" className="sr-only">
          Summary
        </h2>
        <dl className="flex flex-col gap-1.5 text-sm">
          {summary.map(([label, amount]) => (
            <div key={label} className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="tabular-nums">
                <Money value={paisa(amount)} />
              </dd>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-2 border-t pt-2 text-base font-semibold">
            <dt>You owe on {formatDate(data.to)}</dt>
            <dd className="tabular-nums">
              <Money value={paisa(data.closingBalancePaisa)} />
            </dd>
          </div>
          {data.limitPaisa > 0 ? (
            <div className="flex justify-between gap-2 text-xs text-muted-foreground">
              <dt>Your credit limit</dt>
              <dd className="tabular-nums">
                <Money value={paisa(data.limitPaisa)} />
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section aria-labelledby="statement-entries" className="flex flex-col gap-2">
        <h2 id="statement-entries" className="text-base font-semibold">
          This period
        </h2>
        {data.entries.length === 0 ? (
          <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
            Nothing was bought or paid in this period.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border bg-card">
            {data.entries.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{PUBLIC_LEDGER_LABELS[entry.type]}</span>
                  <span className="text-xs text-muted-foreground">
                    {[
                      formatDate(entry.businessDate),
                      entry.branch?.name,
                      entry.dueDate ? `due ${formatDate(entry.dueDate)}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="flex flex-col items-end tabular-nums">
                  {entry.debitPaisa > 0 ? (
                    <Money value={paisa(entry.debitPaisa)} />
                  ) : (
                    <span className="text-success-strong">
                      −<Money value={paisa(entry.creditPaisa)} />
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    Balance <Money value={paisa(entry.balanceAfterPaisa)} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.openItems.length > 0 ? (
        <section aria-labelledby="statement-open" className="flex flex-col gap-2">
          <h2 id="statement-open" className="text-base font-semibold">
            Bills still to pay
          </h2>
          <ul className="divide-y rounded-lg border bg-card">
            {data.openItems.map((item) => (
              <li key={item.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-mono font-medium">{item.reference}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(item.businessDate)} · due {formatDate(item.dueDate)}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="font-medium tabular-nums">
                    <Money value={paisa(item.outstandingPaisa)} />
                  </span>
                  {item.daysOverdue > 0 ? (
                    <Badge tone="warning">
                      {item.daysOverdue} day{item.daysOverdue === 1 ? "" : "s"} late
                    </Badge>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {ageing.length > 0 ? (
        <section aria-labelledby="statement-age" className="flex flex-col gap-2">
          <h2 id="statement-age" className="text-base font-semibold">
            How old the balance is
          </h2>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {ageing.map((row) => (
              <div key={row.bucket} className="rounded-lg border bg-card p-3">
                <dt className="text-xs text-muted-foreground">{row.label}</dt>
                <dd className="font-medium tabular-nums">
                  <Money value={paisa(row.amountPaisa)} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Made {formatDate(data.generatedAt)}. Questions? Call the shop
        {data.business.phone ? ` on ${data.business.phone}` : ""}.
      </p>
    </>
  );
}
