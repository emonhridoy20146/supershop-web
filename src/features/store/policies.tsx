"use client";

import type { StoreLegalDto } from "@supershop/shared";
import { FileText } from "lucide-react";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { useStoreInfo } from "./api";

/** ONL-34: the business's registrations as the storefront lists them, only those it has. */
export function legalFacts(legal: StoreLegalDto): { label: string; value: string }[] {
  return [
    { label: "Trade licence", value: legal.tradeLicenceNo },
    { label: "VAT registration (BIN)", value: legal.vatRegistered ? legal.bin : null },
    { label: "TIN", value: legal.tin },
    { label: "DBID", value: legal.dbid },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));
}

const TERMS: readonly { key: "refundPolicy" | "returnPolicy" | "deliveryTerms"; title: string }[] =
  [
    { key: "returnPolicy", title: "Returns" },
    { key: "refundPolicy", title: "Refunds" },
    { key: "deliveryTerms", title: "Delivery" },
  ];

/** ONL-34: who the shop is and its published return, refund and delivery terms. */
export function StorePolicies() {
  const info = useStoreInfo();
  if (info.isPending) return <PageSkeleton rows={5} />;
  if (info.isError) return <ErrorState error={info.error} onRetry={() => void info.refetch()} />;
  const legal = info.data.legal;
  if (!legal)
    return (
      <EmptyState
        as="h1"
        icon={FileText}
        title="Terms are not published yet"
        description="Ask the shop for its return, refund and delivery terms."
      />
    );
  const facts = legalFacts(legal);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">Terms and shop details</h1>
        <p className="text-sm text-muted-foreground">
          {legal.legalName ?? info.data.name}
          {info.data.address ? ` · ${info.data.address}` : ""}
        </p>
      </header>
      {facts.length > 0 ? (
        <section aria-labelledby="terms-registration" className="flex flex-col gap-2">
          <h2 id="terms-registration" className="text-base font-semibold">
            Registration
          </h2>
          <dl className="grid gap-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
            {facts.map((fact) => (
              <div key={fact.label} className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{fact.label}</dt>
                <dd className="font-mono break-all">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {TERMS.map((term) => {
        const text = legal[term.key].trim();
        return (
          <section
            key={term.key}
            id={term.key}
            aria-labelledby={`terms-${term.key}`}
            className="flex flex-col gap-2"
          >
            <h2 id={`terms-${term.key}`} className="text-base font-semibold">
              {term.title}
            </h2>
            <div className="rounded-lg border bg-card p-4 text-sm">
              {text ? (
                <p className="whitespace-pre-line break-words">{text}</p>
              ) : (
                <p className="text-muted-foreground">
                  The shop has not published this yet. Call the shop
                  {info.data.phone ? ` on ${info.data.phone}` : ""} to ask.
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
