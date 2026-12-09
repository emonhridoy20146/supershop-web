"use client";

import dynamic from "next/dynamic";
import {
  GIFT_CARD_SOURCE_LABELS,
  paisa,
  uuidv7,
  type CustomerDto,
  type GiftCardSaleDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Plus, Printer, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DocumentPage } from "@/components/document-page";
import { describedBy, Field } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { storedValueKeys, useStoredValueMutation } from "./api";
import {
  emptySaleForm,
  hasSaleProblems,
  newSaleLine,
  saleBody,
  saleProblems,
  saleTotal,
  type SaleForm,
  type SaleLine,
  type SaleProblems,
} from "./model";
import { CustomerField, MethodFields, methodLabel } from "./shared-ui";

/** Shown only after cards are issued, so it loads then. */
const ShownOnceCodes = dynamic(async () => (await import("./codes")).ShownOnceCodes);

/** The API takes up to 20 cards in one sale. */
const MAX_LINES = 20;
const NO_PROBLEMS: SaleProblems = { lines: {} };

function SaleLineFields({
  line,
  index,
  count,
  problems,
  onChange,
  onRemove,
}: {
  line: SaleLine;
  index: number;
  count: number;
  problems: { code?: string; amount?: string } | undefined;
  onChange: (patch: Partial<SaleLine>) => void;
  onRemove: () => void;
}) {
  const prefix = `gc-line-${line.key}`;
  return (
    <fieldset className="grid grid-cols-1 gap-3 rounded-lg border p-3 md:col-span-2 md:grid-cols-[12rem_1fr_12rem_auto] md:items-start">
      <legend className="px-1 text-sm font-medium">Card {index + 1}</legend>
      <Field id={`${prefix}-kind`} label="Card">
        <SelectControl
          id={`${prefix}-kind`}
          value={line.kind}
          onChange={(value) => onChange({ kind: value === "printed" ? "printed" : "ecard" })}
          options={[
            { value: "ecard", label: "New e-card" },
            { value: "printed", label: "Printed card" },
          ]}
          placeholder="Choose"
        />
      </Field>
      {line.kind === "printed" ? (
        <Field id={`${prefix}-code`} label="Card number" required error={problems?.code}>
          <Input
            {...describedBy(`${prefix}-code`, problems?.code)}
            value={line.code}
            inputMode="numeric"
            autoComplete="off"
            maxLength={24}
            className="font-mono"
            placeholder="Scan or type 16 digits"
            onChange={(event) => onChange({ code: event.target.value })}
          />
        </Field>
      ) : (
        <p className="self-center text-sm text-muted-foreground md:pt-6">
          A new number is made and shown once, to give to the buyer.
        </p>
      )}
      <Field id={`${prefix}-amount`} label="Amount to load" required error={problems?.amount}>
        <MoneyInput
          {...describedBy(`${prefix}-amount`, problems?.amount)}
          value={line.amount}
          onChange={(amount) => onChange({ amount })}
        />
      </Field>
      <div className="flex justify-end md:pt-6">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={count <= 1}
          aria-label={`Remove card ${index + 1}`}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
          <span className="md:sr-only">Remove</span>
        </Button>
      </div>
    </fieldset>
  );
}

function SoldResult({ sale, onMore }: { sale: GiftCardSaleDto; onMore: () => void }) {
  const codes = sale.cards.flatMap((card) => (card.code ? [card.code] : []));
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Alert tone="success" title={`Sold · ${sale.number}`}>
        <Money value={paisa(sale.amountPaisa)} />{" "}
        {sale.method ? `taken by ${methodLabel(sale.method)}` : ""} for{" "}
        {sale.cards.length === 1 ? "one card" : `${sale.cards.length} cards`}.
      </Alert>
      {codes.length > 0 ? (
        <section aria-labelledby="gc-new-codes" className="flex flex-col gap-2">
          <h2 id="gc-new-codes" className="text-base font-semibold">
            New e-card {codes.length === 1 ? "number" : "numbers"}
          </h2>
          <ShownOnceCodes codes={codes} fileName={`gift-cards-${sale.number}.csv`} />
        </section>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href={`/gift-cards/sales/${sale.id}`}>
            <Printer aria-hidden />
            Open the sale
          </Link>
        </Button>
        <Button variant="outline" onClick={onMore}>
          <Plus aria-hidden />
          Sell more cards
        </Button>
      </div>
    </div>
  );
}

/**
 * MKT-05 at the counter: load one or more cards (new e-cards or printed stock), take the money
 * into the open drawer or a payment rail, and hand over the new numbers once.
 */
export function SellGiftCards() {
  const router = useRouter();
  const { activeBranch } = useSession();
  const mutation = useStoredValueMutation<GiftCardSaleDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<SaleForm>(() => emptySaleForm(uuidv7()));
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const [problems, setProblems] = useState<SaleProblems>(NO_PROBLEMS);
  const [failure, setFailure] = useState<string | null>(null);
  const [sold, setSold] = useState<GiftCardSaleDto | null>(null);
  const set = (patch: Partial<SaleForm>) => setForm((current) => ({ ...current, ...patch }));
  const setLine = (key: string, patch: Partial<SaleLine>) =>
    set({
      lines: form.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    });
  const crumbs = [{ label: "Gift cards", href: "/gift-cards" }, { label: "Sell" }];
  const dirty = form.lines.some((line) => line.amount !== null || line.code !== "");
  if (sold)
    return (
      <>
        <PageHeader title="Gift cards sold" breadcrumbs={crumbs} />
        <SoldResult
          sale={sold}
          onMore={() => {
            setSold(null);
            setId(uuidv7());
            setForm(emptySaleForm(uuidv7()));
            setCustomer(null);
            setProblems(NO_PROBLEMS);
            setFailure(null);
          }}
        />
      </>
    );
  return (
    <>
      <PageHeader
        title="Sell gift cards"
        breadcrumbs={crumbs}
        description={
          activeBranch
            ? `Sold at ${activeBranch.name}. Cash goes into your open drawer.`
            : "Choose a branch first."
        }
      />
      <FormLayout
        dirty={dirty}
        pending={mutation.isPending}
        submitLabel="Take payment and load"
        onCancel={() => router.push("/gift-cards")}
        error={failure}
        onSubmit={(event) => {
          event.preventDefault();
          const found = saleProblems(form, id);
          setProblems(found);
          setFailure(found.form ?? null);
          if (hasSaleProblems(found)) return;
          mutation.mutate(
            { path: "/gift-cards/sales", body: saleBody(form, id) },
            {
              onSuccess: (sale) => {
                toast.success(`Sold ${sale.number}`);
                setSold(sale);
              },
              onError: (error) => {
                const fields = fieldErrorsOf(error);
                setProblems({ lines: {}, reference: fields.reference });
                setFailure(errorMessage(error));
              },
            },
          );
        }}
      >
        <FormSection
          title="Cards"
          description="Up to 20 cards in one sale. Each card is loaded with its own amount."
        >
          {form.lines.map((line, index) => (
            <SaleLineFields
              key={line.key}
              line={line}
              index={index}
              count={form.lines.length}
              problems={problems.lines[index]}
              onChange={(patch) => setLine(line.key, patch)}
              onRemove={() => set({ lines: form.lines.filter((entry) => entry.key !== line.key) })}
            />
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-2">
            <Button
              type="button"
              variant="outline"
              disabled={form.lines.length >= MAX_LINES}
              onClick={() => set({ lines: [...form.lines, newSaleLine(uuidv7())] })}
            >
              <Plus aria-hidden />
              Add a card
            </Button>
            <p className="text-base">
              To collect <Money value={saleTotal(form.lines)} className="text-lg font-semibold" />
            </p>
          </div>
        </FormSection>
        <FormSection title="Payment">
          <MethodFields
            prefix="gc-sale"
            method={form.method}
            reference={form.reference}
            onMethod={(method) => set({ method })}
            onReference={(reference) => set({ reference })}
            error={problems.reference}
          />
          <CustomerField
            id="gc-sale-customer"
            label="Buyer"
            hint="Optional: the cards can be given to anyone."
            value={customer}
            onChange={(picked) => {
              setCustomer(picked);
              set({ customerId: picked?.id ?? null });
            }}
          />
          <Field id="gc-sale-notes" label="Notes">
            <Textarea
              id="gc-sale-notes"
              value={form.notes}
              maxLength={300}
              rows={2}
              onChange={(event) => set({ notes: event.target.value })}
            />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** The sale (or complimentary issue) document: what was loaded, on which cards, and how paid. */
export function GiftCardSalePage({ id }: { id: string }) {
  const sale = useQuery({
    queryKey: storedValueKeys.sale(id),
    queryFn: () => api.get<GiftCardSaleDto>(`/gift-cards/sales/${id}`),
  });
  const crumbs = [{ label: "Gift cards", href: "/gift-cards" }];
  if (!sale.data)
    return (
      <>
        <PageHeader title="Gift card sale" breadcrumbs={crumbs} />
        {sale.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={sale.error} onRetry={() => void sale.refetch()} />
        )}
      </>
    );
  const data = sale.data;
  const complimentary = data.source === "complimentary";
  return (
    <DocumentPage
      title={complimentary ? "Complimentary gift card" : "Gift cards sold"}
      breadcrumbs={[...crumbs, { label: data.number }]}
      facts={[
        { label: "Number", value: <span className="font-mono">{data.number}</span> },
        { label: "Amount", value: <Money value={paisa(data.amountPaisa)} /> },
        { label: "Date", value: formatDate(data.businessDate) },
        { label: "Branch", value: data.branch.code },
      ]}
      tabs={[
        {
          value: "cards",
          label: "Cards",
          content: (
            <div className="flex flex-col gap-4">
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <caption className="sr-only">Cards loaded</caption>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Card</TableHead>
                      <TableHead>Expires</TableHead>
                      <TableHead className="text-right">Loaded</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.cards.map((card) => (
                      <TableRow key={card.id}>
                        <TableCell>
                          <Link
                            href={`/gift-cards/${card.id}`}
                            className="font-mono whitespace-nowrap hover:underline"
                          >
                            {card.maskedCode}
                          </Link>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {card.expiresOn ? formatDate(card.expiresOn) : "Does not expire"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Money value={paisa(card.amountPaisa)} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <dl className="grid gap-x-6 gap-y-3 rounded-lg border p-4 sm:grid-cols-[max-content_1fr]">
                <dt className="text-sm text-muted-foreground">Kind</dt>
                <dd className="text-sm">{GIFT_CARD_SOURCE_LABELS[data.source]}</dd>
                <dt className="text-sm text-muted-foreground">Paid by</dt>
                <dd className="text-sm">
                  {data.method ? methodLabel(data.method) : "Not paid (complimentary)"}
                  {data.reference ? (
                    <span className="font-mono text-muted-foreground"> · {data.reference}</span>
                  ) : null}
                </dd>
                <dt className="text-sm text-muted-foreground">Buyer</dt>
                <dd className="text-sm">
                  {data.customer ? (
                    <Link href={`/customers/${data.customer.id}`} className="hover:underline">
                      {data.customer.name}
                    </Link>
                  ) : (
                    "Not recorded"
                  )}
                </dd>
                {data.reason ? (
                  <>
                    <dt className="text-sm text-muted-foreground">Reason</dt>
                    <dd className="text-sm break-words">{data.reason}</dd>
                  </>
                ) : null}
                <dt className="text-sm text-muted-foreground">Branch</dt>
                <dd className="text-sm">{data.branch.name}</dd>
                <dt className="text-sm text-muted-foreground">Recorded</dt>
                <dd className="text-sm">
                  {formatDateTime(data.createdAt)}
                  {data.createdBy ? ` · ${data.createdBy.name}` : ""}
                </dd>
              </dl>
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CreditCard className="size-4" aria-hidden />
                Card numbers are never shown again after the sale; only the last four digits are
                kept.
              </p>
            </div>
          ),
        },
      ]}
      timeline={{ entityType: "stored_value", entityId: data.id }}
    />
  );
}
