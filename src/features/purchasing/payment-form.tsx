"use client";

import {
  addPaisa,
  businessDateOf,
  CASH_ACCOUNT_TYPE_LABELS,
  formatPercentBp,
  paisa,
  subtractPaisa,
  SUPPLIER_PAYMENT_ACCOUNT_TYPES,
  SUPPLIER_PAYMENT_METHOD_LABELS,
  SUPPLIER_PAYMENT_METHODS,
  uuidv7,
  type OpenBillDto,
  type Paisa,
  type SupplierDto,
  type SupplierListItemDto,
  type SupplierPaymentDto,
  type SupplierPaymentMethod,
  type WithholdingRuleDto,
  type WithholdingType,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { useSession } from "@/features/auth/session";
import { cashAccountLabel, useCashAccounts } from "@/features/cash/api";
import {
  defaultRules,
  rulesFor,
  WITHHOLDING_SHORT,
  WITHHOLDING_TYPE_LABELS,
  withholdingPreview,
} from "@/features/finance/withholding-model";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { purchasingKeys, usePurchasingMutation } from "./api";
import { allocationProblem, autoAllocate } from "./supplier-payments";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

/** What part of the payment stays an advance after the bills it is applied to. */
export function advanceLeft(
  amountPaisa: number | null,
  allocations: Readonly<Record<string, Paisa | null>>,
): number {
  const applied = addPaisa(
    ...Object.values(allocations).flatMap((value) => (value && value > 0 ? [value] : [])),
  );
  return Math.max(0, subtractPaisa(paisa(amountPaisa ?? 0), applied));
}

/** PAY-01: pay a supplier from a till, the safe, a bank (transfer or cheque) or a wallet. */
export function SupplierPaymentNew({ supplierId }: { supplierId: string | null }) {
  const router = useRouter();
  const { activeBranch, can } = useSession();
  const mutation = usePurchasingMutation();
  // The acting branch's own accounts and the company-wide ones (D-100).
  const accounts = useCashAccounts(activeBranch ? { branchId: activeBranch.id } : {});
  const today = businessDateOf(new Date());
  const [id] = useState(() => uuidv7());
  const [supplier, setSupplier] = useState<SupplierListItemDto | null>(null);
  const preset = useQuery({
    queryKey: ["suppliers", "detail", supplierId ?? "none"],
    queryFn: () => api.get<SupplierListItemDto>(`/suppliers/${supplierId ?? ""}`),
    enabled: supplierId !== null && supplier === null,
  });
  const who = supplier ?? preset.data ?? null;
  const [method, setMethod] = useState<SupplierPaymentMethod>("cash");
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [cheque, setCheque] = useState({ bank: "", number: "", dueDate: today });
  const [allocations, setAllocations] = useState<Record<string, Paisa | null>>({});
  // FIN-08: the rule chosen per type; null until touched, when the applicable defaults stand.
  const [picked, setPicked] = useState<Record<WithholdingType, string> | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const bills = useQuery({
    queryKey: purchasingKeys.documents("open-bills", {
      supplier: who?.id ?? null,
      branch: activeBranch?.id ?? null,
    }),
    queryFn: () =>
      api.get<OpenBillDto[]>("/payables/open-bills", {
        query: {
          supplierId: who?.id ?? "",
          ...(activeBranch ? { branchId: activeBranch.id } : {}),
        },
      }),
    enabled: who !== null,
  });
  const usable = (accounts.data ?? []).filter((account) =>
    SUPPLIER_PAYMENT_ACCOUNT_TYPES[method].includes(account.type),
  );
  const account = usable.find((entry) => entry.id === accountId) ?? null;
  const fromTill = account?.type === "till";
  const rules = useQuery({
    queryKey: ["finance", "withholding-rules", { supplierId: who?.id ?? null }],
    queryFn: () =>
      api.get<WithholdingRuleDto[]>("/withholding-rules", {
        query: { supplierId: who?.id ?? "", status: "active" },
      }),
    enabled: who !== null && can("withholding.view"),
  });
  const businessDate = fromTill ? today : date;
  // BIN and TIN decide the higher rate (FIN-18); they are on the supplier's own record.
  const identity = useQuery({
    queryKey: ["suppliers", "detail", who?.id ?? "none"],
    queryFn: () => api.get<SupplierDto>(`/suppliers/${who?.id ?? ""}`),
    enabled: who !== null && (rules.data?.length ?? 0) > 0,
  });
  const applicable = who ? rulesFor(rules.data ?? [], who.id, businessDate) : [];
  const choice = picked ?? defaultRules(applicable, amount);
  const withheldRules = applicable.filter((rule) => choice[rule.type] === rule.id);
  const withholding = withholdingPreview(withheldRules, amount, {
    supplierHasBin: Boolean(identity.data?.bin),
    supplierHasTin: Boolean(identity.data?.tin),
    viaBank: method !== "cash",
  });
  const open = bills.data ?? [];
  const advance = advanceLeft(amount, allocations);

  const submit = () => {
    const problems: Record<string, string> = {};
    if (!who) problems.supplier = "Choose the supplier";
    if (!account) problems.account = "Choose where the money comes from";
    if (amount === null || amount <= 0) problems.amount = "Enter the amount";
    if ((method === "bank" || method === "mfs") && !reference.trim())
      problems.reference = "Enter the transaction reference";
    if (method === "cheque") {
      if (!cheque.bank.trim()) problems.chequeBank = "Which bank";
      if (!/^[0-9A-Za-z-]{4,20}$/.test(cheque.number.trim()))
        problems.chequeNumber = "4–20 letters or digits";
      if (!cheque.dueDate || cheque.dueDate < date)
        problems.chequeDate = "On or after the payment date";
    }
    const chosen = Object.values(allocations).some((value) => value && value > 0);
    const allocationError = chosen ? allocationProblem(allocations, open, amount ?? 0) : null;
    if (allocationError) problems.allocations = allocationError;
    const below = withholding.lines.find((line) => line.problem);
    if (below?.problem) problems.withholding = below.problem;
    setErrors(problems);
    if (Object.keys(problems).length > 0 || !who || !account || amount === null) return;
    setFormError(null);
    mutation
      .mutateAsync({
        method: "post",
        path: "/supplier-payments",
        body: {
          id,
          supplierId: who.id,
          method,
          cashAccountId: account.id,
          amountPaisa: amount,
          businessDate: fromTill ? today : date,
          ...(reference.trim() ? { reference: reference.trim() } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(method === "cheque"
            ? {
                cheque: {
                  bank: cheque.bank.trim(),
                  number: cheque.number.trim(),
                  issueDate: date,
                  dueDate: cheque.dueDate,
                },
              }
            : {}),
          ...(withheldRules.length > 0
            ? { withholdingRuleIds: withheldRules.map((rule) => rule.id) }
            : {}),
          allocations: Object.entries(allocations).flatMap(([goodsReceiptId, amountPaisa]) =>
            amountPaisa && amountPaisa > 0 ? [{ goodsReceiptId, amountPaisa }] : [],
          ),
        },
      })
      .then(
        (saved) => {
          const payment = saved as SupplierPaymentDto;
          toast.success(`${payment.number} recorded`);
          router.push(`/purchasing/payments/${payment.id}`);
        },
        (error: unknown) => setFormError(errorMessage(error)),
      );
  };

  const crumbs = [{ label: "Supplier payments", href: "/purchasing/payments" }];
  if (supplierId && preset.isPending && !supplier) return <PageSkeleton />;

  return (
    <>
      <PageHeader
        title="Pay a supplier"
        description={`At ${activeBranch ? `${activeBranch.code} · ${activeBranch.name}` : "the acting branch"}. Apply it to open bills; anything left is an advance for later bills.`}
        breadcrumbs={[...crumbs, { label: "New payment" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        dirty={who !== null || amount !== null}
        pending={mutation.isPending}
        submitLabel="Record payment"
        onCancel={() => router.push("/purchasing/payments")}
        error={<FormError message={formError} />}
      >
        <FormSection title="Payment">
          <Field id="pay-supplier" label="Supplier" required error={errors.supplier}>
            <EntityPicker<SupplierListItemDto>
              create={CREATE_SUPPLIER}
              id="pay-supplier"
              value={null}
              onChange={(value) => {
                setSupplier(value);
                setAllocations({});
                setPicked(null);
              }}
              search={searchSuppliers}
              getKey={(value) => value.id}
              renderOption={(value) => value.name}
              renderValue={(value) => value.name}
              placeholder={who?.name ?? "Search suppliers"}
              queryKey={["suppliers", "picker"]}
              invalid={Boolean(errors.supplier)}
            />
          </Field>
          <Field id="pay-amount" label="Amount" required error={errors.amount}>
            <MoneyInput id="pay-amount" value={amount} onChange={setAmount} />
          </Field>
          <Field id="pay-method" label="Paid by">
            <SelectControl
              id="pay-method"
              value={method}
              onChange={(value) => {
                setMethod(value as SupplierPaymentMethod);
                setAccountId("");
              }}
              placeholder="Method"
              options={SUPPLIER_PAYMENT_METHODS.map((value) => ({
                value,
                label: SUPPLIER_PAYMENT_METHOD_LABELS[value],
              }))}
            />
          </Field>
          <Field
            id="pay-account"
            label="From"
            required
            error={errors.account}
            hint={
              account ? (
                <>
                  Holds <Money value={paisa(account.balancePaisa)} />
                  {fromTill ? " · leaves your open drawer, dated today" : ""}
                </>
              ) : usable.length === 0 && !accounts.isPending ? (
                `No ${SUPPLIER_PAYMENT_ACCOUNT_TYPES[method].map((type) => CASH_ACCOUNT_TYPE_LABELS[type].toLowerCase()).join(" or ")} in use here`
              ) : undefined
            }
          >
            <WithQuickCreate entity="cashAccount" onCreated={(created) => setAccountId(created.id)}>
              <SelectControl
                id="pay-account"
                value={accountId}
                onChange={setAccountId}
                placeholder={accounts.isPending ? "Loading…" : "Choose an account"}
                options={usable.map((entry) => ({
                  value: entry.id,
                  label: cashAccountLabel(entry),
                }))}
                invalid={Boolean(errors.account)}
              />
            </WithQuickCreate>
          </Field>
          <Field
            id="pay-date"
            label="Date"
            hint={fromTill ? "A till payment is dated today" : undefined}
          >
            <Input
              id="pay-date"
              type="date"
              value={fromTill ? today : date}
              max={today}
              disabled={fromTill}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          {method === "bank" || method === "mfs" ? (
            <Field
              id="pay-reference"
              label="Transaction reference"
              required
              error={errors.reference}
            >
              <Input
                id="pay-reference"
                maxLength={80}
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                className="font-mono"
              />
            </Field>
          ) : null}
          <Field id="pay-note" label="Note">
            <Input
              id="pay-note"
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </FormSection>
        {method === "cheque" ? (
          <FormSection
            title="Cheque"
            description="Written in the register; the bank is credited now and the cheque cleared when the bank pays it."
          >
            <Field id="pay-cheque-bank" label="Bank" required error={errors.chequeBank}>
              <Input
                id="pay-cheque-bank"
                maxLength={80}
                value={cheque.bank}
                onChange={(event) =>
                  setCheque((current) => ({ ...current, bank: event.target.value }))
                }
              />
            </Field>
            <Field
              id="pay-cheque-number"
              label="Cheque number"
              required
              error={errors.chequeNumber}
            >
              <Input
                id="pay-cheque-number"
                maxLength={20}
                value={cheque.number}
                onChange={(event) =>
                  setCheque((current) => ({ ...current, number: event.target.value }))
                }
                className="font-mono"
              />
            </Field>
            <Field
              id="pay-cheque-date"
              label="Cheque date"
              required
              error={errors.chequeDate}
              hint="The day it can be cashed"
            >
              <Input
                id="pay-cheque-date"
                type="date"
                value={cheque.dueDate}
                min={date}
                onChange={(event) =>
                  setCheque((current) => ({ ...current, dueDate: event.target.value }))
                }
              />
            </Field>
          </FormSection>
        ) : null}
        {applicable.length > 0 ? (
          <FormSection
            title="Withholding at source"
            description="VAT and tax withheld from this payment are paid to the government, not the supplier; the supplier gets a certificate for each."
          >
            {(["vds", "tds"] as const).map((type) => {
              const options = applicable.filter((rule) => rule.type === type);
              if (options.length === 0) return null;
              const line = withholding.lines.find((entry) => entry.rule.type === type);
              return (
                <Field
                  key={type}
                  id={`pay-withhold-${type}`}
                  label={WITHHOLDING_TYPE_LABELS[type]}
                  error={line?.problem ?? undefined}
                  hint={
                    line && !line.problem ? (
                      <>
                        {formatPercentBp(line.rateBp)}% ·{" "}
                        <Money value={line.amountPaisa} className="text-inherit" />
                        {line.rateBp !== line.rule.rateBp
                          ? type === "vds" && !identity.data?.bin
                            ? " · higher rate: no BIN on file"
                            : type === "tds" && !identity.data?.tin
                              ? " · higher rate: no TIN on file"
                              : " · higher rate: not paid through a bank"
                          : ""}
                      </>
                    ) : undefined
                  }
                >
                  <SelectControl
                    id={`pay-withhold-${type}`}
                    value={choice[type]}
                    onChange={(value) => setPicked({ ...choice, [type]: value })}
                    placeholder="Not withheld"
                    noneLabel="Not withheld"
                    options={options.map((rule) => ({
                      value: rule.id,
                      label: `${rule.name} (${formatPercentBp(rule.rateBp)}%)`,
                    }))}
                  />
                </Field>
              );
            })}
            {withholding.withheldPaisa > 0 ? (
              <p className="text-sm" aria-live="polite">
                Withheld <Money value={withholding.withheldPaisa} className="font-medium" /> (
                {withholding.lines.map((line) => WITHHOLDING_SHORT[line.rule.type]).join(" + ")}) ·
                paid out <Money value={withholding.paidPaisa} className="font-medium" /> · the
                supplier&apos;s balance goes down by the full amount.
              </p>
            ) : null}
          </FormSection>
        ) : null}
        <section className="flex flex-col gap-3" aria-labelledby="pay-bills-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="pay-bills-title" className="text-base font-semibold">
              Apply to bills
            </h2>
            {open.length > 0 && amount ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAllocations(autoAllocate(amount, open))}
              >
                Oldest first
              </Button>
            ) : null}
          </div>
          {errors.allocations ? <Alert tone="destructive" title={errors.allocations} /> : null}
          {!who ? (
            <p className="text-sm text-muted-foreground">
              Choose the supplier to see their open bills.
            </p>
          ) : bills.isPending ? (
            <PageSkeleton />
          ) : bills.isError ? (
            <ErrorState error={bills.error} onRetry={() => void bills.refetch()} />
          ) : open.length === 0 ? (
            <EmptyState
              title="No open bills here"
              description="Nothing is owed on posted bills at this branch: the whole payment will be an advance."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <caption className="sr-only">Open bills</caption>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Bill</TableHead>
                    <TableHead>Due</TableHead>
                    <TableHead className="text-right">Open</TableHead>
                    <TableHead className="w-40 text-right">Apply</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {open.map((bill) => (
                    <TableRow key={bill.id}>
                      <TableCell>
                        <span className="flex flex-col">
                          <span className="font-mono text-sm">{bill.number ?? "—"}</span>
                          {bill.supplierInvoiceNo ? (
                            <span className="text-xs text-muted-foreground">
                              Invoice {bill.supplierInvoiceNo}
                            </span>
                          ) : null}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(bill.dueDate)}
                        {bill.daysOverdue > 0 ? (
                          <span className="block text-xs text-destructive-strong">
                            {bill.daysOverdue} days late
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right">
                        <Money value={paisa(bill.openPaisa)} />
                      </TableCell>
                      <TableCell>
                        <MoneyInput
                          aria-label={`Apply to ${bill.number ?? "bill"}`}
                          value={allocations[bill.id] ?? null}
                          onChange={(value) =>
                            setAllocations((current) => ({ ...current, [bill.id]: value }))
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {amount ? (
            <p className="text-right text-sm">
              Advance left <Money value={paisa(advance)} className="font-medium" />
            </p>
          ) : null}
        </section>
      </FormLayout>
    </>
  );
}
