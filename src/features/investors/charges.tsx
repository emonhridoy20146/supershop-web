"use client";

import {
  formatTakaPlain,
  INVESTOR_CHARGE_KIND_LABELS,
  INVESTOR_CHARGE_KINDS,
  paisa,
  uuidv7,
  type InvestorChargeDto,
  type InvestorChargeKind,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Plus, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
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
import { FileLinks, ScansField } from "@/features/compliance/registers-parts";
import { RefPicker } from "@/features/service/service-ui";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDate, formatDateTime } from "@/lib/format";
import { investorKeys, useInvestorCharge, useInvestorMutation } from "./api";
import {
  canVoid,
  CHARGE_STATE_LABELS,
  chargeBody,
  chargeProblems,
  chargeState,
  emptyCharge,
  voidProblems,
  type ChargeForm,
  type Ref,
} from "./investor-model";
import {
  AgreementSelect,
  businessToday,
  ChargeStateBadge,
  storeLabel,
  useAgreements,
} from "./investor-ui";
import { INVESTOR_CHARGES, INVESTOR_SETTLEMENTS, INVESTOR_STORES, INVESTORS } from "./nav";

/**
 * FRN-04 (D-220): rent, electricity, maintenance and other costs charged to an investor's
 * account, by hand or by the agreement's monthly rent. A charge not yet settled may be cancelled,
 * which credits the investor back.
 */

const KIND_OPTIONS = INVESTOR_CHARGE_KINDS.map((kind) => ({
  value: kind,
  label: INVESTOR_CHARGE_KIND_LABELS[kind],
}));

const kindText = (charge: Pick<InvestorChargeDto, "kind" | "source" | "period">) =>
  charge.source === "monthly_rent" && charge.period
    ? `Monthly rent, ${charge.period}`
    : INVESTOR_CHARGE_KIND_LABELS[charge.kind];

// List --------------------------------------------------------------------------------------------

const columns: ColumnDef<InvestorChargeDto>[] = [
  {
    id: "chargedOn",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">{formatDate(row.original.chargedOn)}</span>
    ),
    meta: { label: "Date", sortField: "chargedOn", csv: (charge) => charge.chargedOn },
  },
  {
    id: "charge",
    header: "Charge",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{kindText(row.original)}</span>
        <span className="line-clamp-1 text-xs text-muted-foreground">
          {row.original.description}
        </span>
      </span>
    ),
    meta: {
      label: "Charge",
      csv: (charge) => `${kindText(charge)}: ${charge.description}`,
    },
  },
  {
    id: "store",
    header: "Investor and store",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.investorStore.investor.name}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.investorStore.branch.name}
        </span>
      </span>
    ),
    meta: { label: "Investor and store", csv: (charge) => storeLabel(charge.investorStore) },
  },
  {
    id: "amountPaisa",
    header: "Amount",
    cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
    meta: {
      label: "Amount",
      align: "right",
      sortField: "amountPaisa",
      csv: (charge) => formatTakaPlain(paisa(charge.amountPaisa)),
    },
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) => <ChargeStateBadge charge={row.original} />,
    meta: { label: "State", csv: (charge) => CHARGE_STATE_LABELS[chargeState(charge)] },
  },
];

function ChargeButton({ onClick }: { onClick: () => void }) {
  const { can } = useSession();
  if (!can("investor.charge")) return null;
  return (
    <Button onClick={onClick}>
      <Plus aria-hidden />
      Charge an investor
    </Button>
  );
}

/** FRN-04: every charge to an investor, newest first. */
export function InvestorChargesList() {
  const router = useRouter();
  const [charging, setCharging] = useState(false);
  const screen = useListScreen<InvestorChargeDto>({
    screen: "franchise.charges",
    path: "/investor-charges",
    queryKey: (query) => [...investorKeys.charges, "list", query],
    sort: "-chargedOn",
    sortFields: ["chargedOn", "amountPaisa"],
    filters: { kind: "", voided: "false", from: "", to: "" },
  });
  const { state, update } = screen;
  const add = <ChargeButton onClick={() => setCharging(true)} />;
  return (
    <>
      <PageHeader
        title="Charges to investors"
        description="Rent, electricity, maintenance and other costs of an investor store, charged to the investor's account. Monthly rent is charged by the agreement itself."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(charge) => charge.id}
        onOpen={(charge) => router.push(`${INVESTOR_CHARGES}/${charge.id}`)}
        caption="Charges to investors"
        exportName="investor-charges"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "kind",
                label: "Kind",
                value: state.filters.kind ?? "",
                options: [{ value: "", label: "Every kind" }, ...KIND_OPTIONS],
                onChange: (kind) => update({ kind }),
              },
              {
                key: "voided",
                label: "Cancelled or not",
                value: state.filters.voided ?? "",
                options: [
                  { value: "", label: "Every charge" },
                  { value: "false", label: "Standing" },
                  { value: "true", label: "Cancelled" },
                ],
                onChange: (voided) => update({ voided }),
              },
            ]}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(charge) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{kindText(charge)}</span>
              <span className="shrink-0">
                <ChargeStateBadge charge={charge} />
              </span>
            </div>
            <span className="text-sm">{charge.description}</span>
            <span className="text-sm text-muted-foreground">
              {storeLabel(charge.investorStore)} · {formatDate(charge.chargedOn)}
            </span>
            <Money value={paisa(charge.amountPaisa)} className="font-medium" />
          </div>
        )}
        empty={
          <EmptyState
            icon={ReceiptText}
            title={screen.filtered ? "No charges match" : "No charges yet"}
            description={
              screen.filtered
                ? "Try another filter, or show every charge."
                : "Charge an investor for the electricity bill, maintenance or other costs of their store."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      <Dialog open={charging} onOpenChange={setCharging}>
        <DialogContent className="sm:max-w-lg">
          {charging ? (
            <ChargeDialog
              onDone={(charge) => {
                setCharging(false);
                if (charge) router.push(`${INVESTOR_CHARGES}/${charge.id}`);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

// Charge an investor ------------------------------------------------------------------------------

/**
 * A new charge. On a store's page the store is given; on an investor's page the investor's
 * agreements are offered; on the charges list, every agreement.
 */
export function ChargeDialog({
  storeId,
  investorId = null,
  onDone,
}: {
  storeId?: string;
  investorId?: string | null;
  onDone: (charge: InvestorChargeDto | null) => void;
}) {
  const today = businessToday();
  const agreements = useAgreements(storeId ? null : investorId);
  const mutation = useInvestorMutation<InvestorChargeDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<ChargeForm>(() => emptyCharge(storeId ?? "", today));
  const [tried, setTried] = useState(false);
  const stores = agreements.data ?? [];
  const store = stores.find((entry) => entry.id === form.storeId) ?? null;
  // On a store's page the store is known even before the agreements load.
  const known = storeId ? (store ?? { startsOn: "", endsOn: null }) : store;
  const all = chargeProblems(form, known, today);
  const problems = tried ? all : {};
  const set = (patch: Partial<ChargeForm>) => setForm((current) => ({ ...current, ...patch }));
  const noStores = !storeId && agreements.isSuccess && stores.length === 0;
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(all).length > 0) return;
        mutation.mutate(
          { method: "post", path: "/investor-charges", body: chargeBody(id, form) },
          {
            onSuccess: (charge) => {
              toast.success("Investor charged");
              onDone(charge);
            },
            onError: () => setId(uuidv7()),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Charge the investor</DialogTitle>
        <DialogDescription>
          The amount is taken from what the business owes the investor, and recovered at the next
          settlement.
        </DialogDescription>
      </DialogHeader>
      {noStores ? (
        <Alert tone="warning" title="No store agreements">
          An investor is charged through a store agreement. Sign one first.
        </Alert>
      ) : null}
      {storeId ? null : (
        <Field id="charge-store" label="Investor store" required error={problems.storeId}>
          {agreements.isPending ? (
            <Input id="charge-store" disabled value="Loading the agreements…" readOnly />
          ) : (
            <AgreementSelect
              id="charge-store"
              stores={stores}
              value={form.storeId}
              onChange={(next) => set({ storeId: next })}
              today={today}
            />
          )}
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="charge-kind" label="Kind" required>
          <SelectControl
            id="charge-kind"
            value={form.kind}
            onChange={(kind) => set({ kind: kind as InvestorChargeKind })}
            options={KIND_OPTIONS}
            placeholder="Choose"
          />
        </Field>
        <Field id="charge-date" label="Date" required error={problems.chargedOn}>
          <Input
            id="charge-date"
            type="date"
            value={form.chargedOn}
            min={store?.startsOn}
            max={store?.endsOn && store.endsOn < today ? store.endsOn : today}
            onChange={(event) => set({ chargedOn: event.target.value })}
            aria-invalid={Boolean(problems.chargedOn)}
          />
        </Field>
        <Field id="charge-amount" label="Amount" required error={problems.amount}>
          <MoneyInput
            id="charge-amount"
            value={form.amount}
            onChange={(amount) => set({ amount })}
            aria-invalid={Boolean(problems.amount)}
          />
        </Field>
      </div>
      <Field id="charge-description" label="What it is for" required error={problems.description}>
        <Input
          id="charge-description"
          value={form.description}
          onChange={(event) => set({ description: event.target.value })}
          aria-invalid={Boolean(problems.description)}
        />
      </Field>
      <Field
        id="charge-expense"
        label="The bill it recovers"
        hint="Optional: the store's own expense for the same cost."
      >
        <RefPicker
          id="charge-expense"
          kind="expense"
          value={form.expense}
          onChange={(expense: Ref | null) => set({ expense })}
        />
      </Field>
      <ScansField files={[...form.files]} onChange={(files) => set({ files })} />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending || noStores}>
          {mutation.isPending ? "Saving…" : "Charge"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// Charge page -------------------------------------------------------------------------------------

export function InvestorChargePage({ id }: { id: string }) {
  const query = useInvestorCharge(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Charge" breadcrumbs={[{ label: "Charges", href: INVESTOR_CHARGES }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <ChargeDocument charge={query.data} />;
}

function ChargeDocument({ charge }: { charge: InvestorChargeDto }) {
  const { can } = useSession();
  const [voiding, setVoiding] = useState(false);
  const store = charge.investorStore;
  return (
    <>
      <DocumentPage
        title={`${kindText(charge)}: ${charge.description}`}
        breadcrumbs={[{ label: "Charges", href: INVESTOR_CHARGES }, { label: kindText(charge) }]}
        status={<ChargeStateBadge charge={charge} />}
        facts={[
          { label: "Amount", value: <Money value={paisa(charge.amountPaisa)} /> },
          { label: "Date", value: formatDate(charge.chargedOn) },
          {
            label: "Investor",
            value: (
              <Link href={`${INVESTORS}/${store.investor.id}`} className="hover:underline">
                {store.investor.name}
              </Link>
            ),
          },
          {
            label: "Store",
            value: (
              <Link href={`${INVESTOR_STORES}/${store.id}`} className="hover:underline">
                {store.branch.name}
              </Link>
            ),
          },
        ]}
        primaryAction={
          can("investor.charge") && canVoid(charge) ? (
            <Button variant="outline" onClick={() => setVoiding(true)}>
              <Ban aria-hidden />
              Cancel the charge
            </Button>
          ) : undefined
        }
        tabs={[
          {
            value: "details",
            label: "Details",
            content: <ChargeDetails charge={charge} />,
          },
        ]}
        timeline={{ entityType: "investor_charge", entityId: charge.id }}
      />
      <Dialog open={voiding} onOpenChange={setVoiding}>
        <DialogContent className="sm:max-w-md">
          {voiding ? <VoidDialog charge={charge} onDone={() => setVoiding(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ChargeDetails({ charge }: { charge: InvestorChargeDto }) {
  const state = chargeState(charge);
  return (
    <div className="flex flex-col gap-4">
      {state === "cancelled" ? (
        <Alert
          tone="info"
          title={`Cancelled ${charge.voidedAt ? formatDateTime(charge.voidedAt) : ""}`}
        >
          {charge.voidReason ?? "No reason given."} The investor was credited back.
        </Alert>
      ) : null}
      {state === "settled" ? (
        <Alert tone="success" title="Settled">
          It was taken into a profit-share settlement and cannot be cancelled now.{" "}
          {charge.settlementId ? (
            <Link href={`${INVESTOR_SETTLEMENTS}/${charge.settlementId}`} className="underline">
              Open the settlement
            </Link>
          ) : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>The charge</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Kind</dt>
              <dd className="text-sm">{INVESTOR_CHARGE_KIND_LABELS[charge.kind]}</dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Entered</dt>
              <dd className="text-sm">
                {charge.source === "monthly_rent" ? (
                  <Badge tone="info">By the agreement&apos;s monthly rent</Badge>
                ) : (
                  `${charge.createdBy?.name ?? "Staff"}, ${formatDateTime(charge.createdAt)}`
                )}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">The bill it recovers</dt>
              <dd className="text-sm">
                {charge.expenseId ? (
                  <Link href={`/expenses/${charge.expenseId}`} className="hover:underline">
                    Open the expense
                  </Link>
                ) : (
                  "None linked"
                )}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Scans</CardTitle>
        </CardHeader>
        <CardContent>
          <FileLinks fileIds={charge.fileIds} />
        </CardContent>
      </Card>
    </div>
  );
}

function VoidDialog({ charge, onDone }: { charge: InvestorChargeDto; onDone: () => void }) {
  const mutation = useInvestorMutation<InvestorChargeDto>();
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const problems = tried ? voidProblems(reason) : {};
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(voidProblems(reason)).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/investor-charges/${charge.id}/void`,
            body: { reason: reason.trim() },
          },
          {
            onSuccess: () => {
              toast.success("Charge cancelled");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Cancel the charge</DialogTitle>
        <DialogDescription>
          <Money value={paisa(charge.amountPaisa)} /> is credited back to{" "}
          {charge.investorStore.investor.name} today. The charge stays on record as cancelled.
        </DialogDescription>
      </DialogHeader>
      <Field id="void-reason" label="Why" required error={problems.reason}>
        <Textarea
          id="void-reason"
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={Boolean(problems.reason)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Keep it
        </Button>
        <Button type="submit" variant="destructive" disabled={mutation.isPending}>
          {mutation.isPending ? "Cancelling…" : "Cancel the charge"}
        </Button>
      </DialogFooter>
    </form>
  );
}
