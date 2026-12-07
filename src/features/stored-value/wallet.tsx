"use client";

import {
  paisa,
  STORE_CREDIT_ENTRY_TYPE_LABELS,
  STORED_VALUE_KIND_LABELS,
  uuidv7,
  type WalletDto,
  type WalletEntryDto,
  type WalletTransactionDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowUpFromLine, Sparkles, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DocumentPage } from "@/components/document-page";
import { describedBy, Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { storedValueKeys, useStoredValueMutation, useWallet } from "./api";
import { LedgerTable } from "./ledger";
import {
  emptyMoneyMoveForm,
  emptyWalletAdjustForm,
  roomLeft,
  topupBody,
  topupProblems,
  walletAdjustBody,
  walletAdjustProblems,
  withdrawBody,
  withdrawProblems,
  type MoneyMoveForm,
  type WalletAdjustForm,
} from "./model";
import { MethodFields, methodLabel } from "./shared-ui";

type Customer = { readonly id: string; readonly name: string };

/** The API's field names, renamed to the form's. */
const MOVE_FIELDS: Readonly<Record<string, string>> = {
  amountPaisa: "amount",
  reference: "reference",
  notes: "text",
  reason: "text",
};

function apiProblems(failure: unknown, rename: Readonly<Record<string, string>>) {
  return Object.entries(fieldErrorsOf(failure)).reduce<Record<string, string>>(
    (found, [key, message]) => {
      const field = rename[key];
      return field ? { ...found, [field]: message } : found;
    },
    {},
  );
}

/** Top-up (money in) or pay-out (money back out): both are cash or rail documents. */
function MoneyMoveDialog({
  customer,
  wallet,
  kind,
  onClose,
}: {
  customer: Customer;
  wallet: WalletDto;
  kind: "topup" | "withdraw";
  onClose: () => void;
}) {
  const router = useRouter();
  const mutation = useStoredValueMutation<WalletTransactionDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<MoneyMoveForm>(emptyMoneyMoveForm);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<MoneyMoveForm>) => setForm((current) => ({ ...current, ...patch }));
  const topup = kind === "topup";
  const room = roomLeft(paisa(wallet.balancePaisa), paisa(wallet.maxBalancePaisa));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = topup
              ? topupProblems(form, id, customer.id)
              : withdrawProblems(form, id, customer.id);
            setProblems(found);
            setFailure(null);
            if (Object.keys(found).length > 0) return;
            mutation.mutate(
              topup
                ? { path: "/wallets/topups", body: topupBody(form, id, customer.id) }
                : { path: "/wallets/withdrawals", body: withdrawBody(form, id, customer.id) },
              {
                onSuccess: (transaction) => {
                  toast.success(
                    `${STORED_VALUE_KIND_LABELS[topup ? "wallet_topup" : "wallet_withdraw"]} ${transaction.number}`,
                  );
                  onClose();
                  router.push(`/wallets/transactions/${transaction.id}`);
                },
                onError: (error) => {
                  setProblems(apiProblems(error, MOVE_FIELDS));
                  setFailure(errorMessage(error));
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {topup ? `Top up ${customer.name}'s wallet` : `Pay out of ${customer.name}'s wallet`}
            </DialogTitle>
            <DialogDescription>
              {topup ? (
                <>
                  Room left under the limit: <Money value={room} />. Cash goes into your open
                  drawer.
                </>
              ) : (
                <>
                  The wallet holds <Money value={paisa(wallet.balancePaisa)} />. Cash comes out of
                  your open drawer.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <Field id="wal-move-amount" label="Amount" required error={problems.amount}>
            <MoneyInput
              {...describedBy("wal-move-amount", problems.amount)}
              value={form.amount}
              onChange={(amount) => set({ amount })}
            />
          </Field>
          <MethodFields
            prefix="wal-move"
            method={form.method}
            reference={form.reference}
            onMethod={(method) => set({ method })}
            onReference={(reference) => set({ reference })}
            error={problems.reference}
            label={topup ? "Paid by" : "Paid out by"}
          />
          <Field
            id="wal-move-text"
            label={topup ? "Note" : "Reason"}
            required={!topup}
            error={problems.text}
          >
            <Textarea
              {...describedBy("wal-move-text", problems.text)}
              value={form.text}
              maxLength={300}
              rows={2}
              onChange={(event) => set({ text: event.target.value })}
            />
          </Field>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {topup ? "Take payment and top up" : "Pay out"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AdjustWalletDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const mutation = useStoredValueMutation<WalletDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<WalletAdjustForm>(emptyWalletAdjustForm);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<WalletAdjustForm>) =>
    setForm((current) => ({ ...current, ...patch }));
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = walletAdjustProblems(form, id, customer.id);
            setProblems(found);
            setFailure(null);
            if (Object.keys(found).length > 0) return;
            mutation.mutate(
              { path: "/wallets/adjustments", body: walletAdjustBody(form, id, customer.id) },
              {
                onSuccess: () => {
                  toast.success(form.kind === "cashback" ? "Cashback added" : "Wallet adjusted");
                  onClose();
                },
                onError: (error) => {
                  setProblems(apiProblems(error, { amountPaisa: "amount", reason: "reason" }));
                  setFailure(errorMessage(error));
                },
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Cashback or correction</DialogTitle>
            <DialogDescription>
              No money changes hands. Cashback is booked as a marketing cost; a correction fixes a
              mistake either way.
            </DialogDescription>
          </DialogHeader>
          <Field id="wal-adj-kind" label="What" required>
            <SelectControl
              id="wal-adj-kind"
              value={form.kind}
              onChange={(value) => set({ kind: value === "adjust" ? "adjust" : "cashback" })}
              options={[
                { value: "cashback", label: "Cashback (adds to the wallet)" },
                { value: "adjust", label: "Correction by hand" },
              ]}
              placeholder="Choose"
            />
          </Field>
          {form.kind === "adjust" ? (
            <Field id="wal-adj-direction" label="Change" required>
              <SelectControl
                id="wal-adj-direction"
                value={form.direction}
                onChange={(value) => set({ direction: value === "remove" ? "remove" : "add" })}
                options={[
                  { value: "add", label: "Add to the balance" },
                  { value: "remove", label: "Take off the balance" },
                ]}
                placeholder="Choose"
              />
            </Field>
          ) : null}
          <Field id="wal-adj-amount" label="Amount" required error={problems.amount}>
            <MoneyInput
              {...describedBy("wal-adj-amount", problems.amount)}
              value={form.amount}
              onChange={(amount) => set({ amount })}
            />
          </Field>
          <Field id="wal-adj-reason" label="Reason" required error={problems.reason}>
            <Textarea
              {...describedBy("wal-adj-reason", problems.reason)}
              value={form.reason}
              maxLength={300}
              rows={2}
              onChange={(event) => set({ reason: event.target.value })}
            />
          </Field>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Tile({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent className="text-2xl font-semibold">{children}</CardContent>
    </Card>
  );
}

/**
 * MKT-06 on the customer page: the wallet balance (store credit), the room under the limit,
 * top-up, pay-out and cashback, and every movement.
 */
export function CustomerWallet({ customer }: { customer: Customer }) {
  const { can } = useSession();
  const wallet = useWallet(customer.id);
  const [dialog, setDialog] = useState<"topup" | "withdraw" | "adjust" | null>(null);
  if (wallet.isPending) return <PageSkeleton rows={4} />;
  if (wallet.isError)
    return <ErrorState error={wallet.error} onRetry={() => void wallet.refetch()} />;
  const data = wallet.data;
  const balance = paisa(data.balancePaisa);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile title="Balance">
          <Money value={balance} />
        </Tile>
        <Tile title="Limit">
          <Money value={paisa(data.maxBalancePaisa)} />
        </Tile>
        <Tile title="Room for top-ups">
          <Money value={roomLeft(balance, paisa(data.maxBalancePaisa))} />
        </Tile>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Wallet history</h2>
        <div className="flex flex-wrap gap-2">
          {can("wallet.topup") ? (
            <Button variant="outline" size="sm" onClick={() => setDialog("topup")}>
              <ArrowDownToLine aria-hidden />
              Top up
            </Button>
          ) : null}
          {can("wallet.adjust") ? (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={balance <= 0}
                onClick={() => setDialog("withdraw")}
              >
                <ArrowUpFromLine aria-hidden />
                Pay out
              </Button>
              <Button variant="outline" size="sm" onClick={() => setDialog("adjust")}>
                <Sparkles aria-hidden />
                Cashback or correction
              </Button>
            </>
          ) : null}
        </div>
      </div>
      <LedgerTable<WalletEntryDto>
        title="Wallet history"
        path={`/wallets/${customer.id}/entries`}
        queryKey={(query) => storedValueKeys.walletEntries(customer.id, query)}
        ledger="wallet"
        label={(entry) => STORE_CREDIT_ENTRY_TYPE_LABELS[entry.type]}
        empty={{
          icon: Wallet,
          title: "Nothing in the wallet yet",
          description:
            "A top-up, a refund kept as store credit or cashback puts money here; it pays bills at any counter.",
        }}
      />
      {dialog === "topup" || dialog === "withdraw" ? (
        <MoneyMoveDialog
          customer={customer}
          wallet={data}
          kind={dialog}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "adjust" ? (
        <AdjustWalletDialog customer={customer} onClose={() => setDialog(null)} />
      ) : null}
    </div>
  );
}

/** A wallet top-up or pay-out document. */
export function WalletTransactionPage({ id }: { id: string }) {
  const transaction = useQuery({
    queryKey: storedValueKeys.transaction(id),
    queryFn: () => api.get<WalletTransactionDto>(`/wallets/transactions/${id}`),
  });
  const crumbs = [{ label: "Customers", href: "/customers" }];
  if (!transaction.data)
    return (
      <>
        <PageHeader title="Wallet transaction" breadcrumbs={crumbs} />
        {transaction.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={transaction.error} onRetry={() => void transaction.refetch()} />
        )}
      </>
    );
  const data = transaction.data;
  const title =
    STORED_VALUE_KIND_LABELS[data.kind === "topup" ? "wallet_topup" : "wallet_withdraw"];
  const rows: { label: string; value: ReactNode }[] = [
    {
      label: "Customer",
      value: (
        <Link href={`/customers/${data.customer.id}?tab=wallet`} className="hover:underline">
          {data.customer.name}
        </Link>
      ),
    },
    {
      label: data.kind === "topup" ? "Taken" : "Paid out",
      value: <Money value={paisa(data.amountPaisa)} />,
    },
    {
      label: data.kind === "topup" ? "Paid by" : "Paid out by",
      value: (
        <>
          {methodLabel(data.method)}
          {data.reference ? (
            <span className="font-mono text-muted-foreground"> · {data.reference}</span>
          ) : null}
        </>
      ),
    },
    { label: "Wallet after", value: <Money value={paisa(data.balanceAfterPaisa)} /> },
    ...(data.note ? [{ label: data.kind === "topup" ? "Note" : "Reason", value: data.note }] : []),
    { label: "Branch", value: data.branch.name },
    {
      label: "Recorded",
      value: `${formatDateTime(data.createdAt)}${data.createdBy ? ` · ${data.createdBy.name}` : ""}`,
    },
  ];
  return (
    <DocumentPage
      title={title}
      breadcrumbs={[
        ...crumbs,
        { label: data.customer.name, href: `/customers/${data.customer.id}?tab=wallet` },
        { label: data.number },
      ]}
      facts={[
        { label: "Number", value: <span className="font-mono">{data.number}</span> },
        { label: "Amount", value: <Money value={paisa(data.amountPaisa)} /> },
        { label: "Date", value: formatDate(data.businessDate) },
      ]}
      tabs={[
        {
          value: "details",
          label: "Details",
          content: (
            <dl className="grid gap-x-6 gap-y-3 rounded-lg border p-4 sm:grid-cols-[max-content_1fr]">
              {rows.map((row) => (
                <div key={row.label} className="contents">
                  <dt className="text-sm text-muted-foreground">{row.label}</dt>
                  <dd className="min-w-0 text-sm break-words">{row.value}</dd>
                </div>
              ))}
            </dl>
          ),
        },
      ]}
      timeline={{ entityType: "stored_value", entityId: data.id }}
    />
  );
}
