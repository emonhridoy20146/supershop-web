"use client";

import {
  formatTakaPlain,
  INVESTOR_CHARGE_KIND_LABELS,
  paisa,
  uuidv7,
  type InvestorChargeDto,
  type InvestorStoreDto,
  type InvestorStorePnlDto,
  type StorePnlFiguresDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Building2,
  CalendarX,
  FileBarChart,
  Handshake,
  Pencil,
  Plus,
  ReceiptText,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { PeriodFilters, periodText } from "@/features/analytics/insight-parts";
import { useSession } from "@/features/auth/session";
import { FileLinks, ScansField } from "@/features/compliance/registers-parts";
import { monthLabel } from "@/features/finance/assets-model";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatPercent } from "@/lib/format";
import {
  EVERY_BRANCH,
  investorKeys,
  useInvestor,
  useInvestorMutation,
  useInvestorStore,
  useStorePnl,
} from "./api";
import {
  agreementBody,
  agreementEditBody,
  agreementEditProblems,
  agreementPeriodText,
  agreementProblems,
  agreementStateText,
  canCharge,
  canEnd,
  emptyAgreement,
  endProblems,
  pnlRange,
  recentFrom,
  type AgreementEditForm,
  type AgreementForm,
  type EndForm,
} from "./investor-model";
import {
  AgreementBadge,
  businessToday,
  ChargeStateBadge,
  InvestorPicker,
  shareText,
  useInvestorPeriod,
} from "./investor-ui";
import { INVESTOR_CHARGES, INVESTOR_SETTLEMENTS, INVESTOR_STORES, INVESTORS } from "./nav";

// Code-split (05 §11): the charge and settlement dialogs open on demand, and the settlements
// table sits in a tab, so the store pages do not carry them up front.
const ChargeDialog = dynamic(async () => (await import("./charges")).ChargeDialog);
const DraftDialog = dynamic(async () => (await import("./settlements")).DraftDialog);
const SettlementsTable = dynamic(async () => (await import("./settlements")).SettlementsTable, {
  loading: () => <PageSkeleton rows={3} />,
});

/**
 * FRN-01, 02 (D-220): an investor store's agreement — which branch, the money put in, the share
 * of gross profit, the monthly rent — and the store's profit and loss down to gross margin, read
 * from the branch's books. The share, capital and dates are the signed agreement's: a new rate is
 * a new agreement after this one ends.
 */

const TAB_ROWS = 100;

const marginText = (bp: number | null) => (bp === null ? "—" : formatPercent(bp));

// List --------------------------------------------------------------------------------------------

function columns(today: string): ColumnDef<InvestorStoreDto>[] {
  return [
    {
      id: "branch",
      header: "Store",
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span className="font-medium">{row.original.branch.name}</span>
          <span className="font-mono text-xs text-muted-foreground">
            {row.original.agreementRef}
          </span>
        </span>
      ),
      meta: {
        label: "Store",
        sortField: "branch",
        csv: (store) => `${store.branch.name} (${store.agreementRef})`,
      },
    },
    {
      id: "investor",
      header: "Investor",
      cell: ({ row }) => row.original.investor.name,
      meta: { label: "Investor", csv: (store) => store.investor.name },
    },
    {
      id: "startsOn",
      header: "Period",
      cell: ({ row }) => (
        <span className="whitespace-nowrap">{agreementPeriodText(row.original)}</span>
      ),
      meta: {
        label: "Period",
        sortField: "startsOn",
        csv: (store) => `${store.startsOn} – ${store.endsOn ?? ""}`,
      },
    },
    {
      id: "share",
      header: "Share of gross profit",
      cell: ({ row }) => formatPercent(row.original.profitShareBp),
      meta: {
        label: "Share of gross profit",
        align: "right",
        csv: (store) => formatPercent(store.profitShareBp),
      },
    },
    {
      id: "invested",
      header: "Put in",
      cell: ({ row }) => <Money value={paisa(row.original.investedPaisa)} />,
      meta: {
        label: "Put in",
        align: "right",
        lowPriority: true,
        csv: (store) => formatTakaPlain(paisa(store.investedPaisa)),
      },
    },
    {
      id: "rent",
      header: "Monthly rent",
      cell: ({ row }) =>
        row.original.monthlyRentPaisa === null ? (
          "None"
        ) : (
          <Money value={paisa(row.original.monthlyRentPaisa)} />
        ),
      meta: {
        label: "Monthly rent",
        align: "right",
        lowPriority: true,
        csv: (store) =>
          store.monthlyRentPaisa === null ? "" : formatTakaPlain(paisa(store.monthlyRentPaisa)),
      },
    },
    {
      id: "state",
      header: "State",
      cell: ({ row }) => <AgreementBadge store={row.original} today={today} />,
      meta: { label: "State", csv: (store) => agreementStateText(store, today) },
    },
  ];
}

function SignButton() {
  const { can } = useSession();
  if (!can("investor.manage")) return null;
  return (
    <Button asChild>
      <Link href={`${INVESTOR_STORES}/new`}>
        <Plus aria-hidden />
        Sign an agreement
      </Link>
    </Button>
  );
}

/** FRN-01: every investor store agreement, newest first. */
export function InvestorStoresList() {
  const router = useRouter();
  const { me } = useSession();
  const today = businessToday();
  const screen = useListScreen<InvestorStoreDto>({
    screen: "franchise.stores",
    path: "/investor-stores",
    queryKey: (query) => [...investorKeys.stores, "list", query],
    sort: "-startsOn",
    sortFields: ["startsOn", "branch"],
    filters: { current: "", branchId: "" },
  });
  const { state, update } = screen;
  const add = <SignButton />;
  return (
    <>
      <PageHeader
        title="Store agreements"
        description="Which investor funds which store, from when, with what money and what share of the store's gross profit."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns(today)}
        getRowId={(store) => store.id}
        onOpen={(store) => router.push(`${INVESTOR_STORES}/${store.id}`)}
        caption="Store agreements"
        exportName="investor-store-agreements"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "current",
                label: "In force or not",
                value: state.filters.current ?? "",
                options: [
                  { value: "", label: "Every agreement" },
                  { value: "true", label: "In force today" },
                  { value: "false", label: "Ended or not started" },
                ],
                onChange: (current) => update({ current }),
              },
              ...(me.branches.length > 1
                ? [
                    {
                      key: "branchId",
                      label: "Store",
                      value: state.filters.branchId ?? "",
                      options: [
                        { value: "", label: "Every store" },
                        ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                      ],
                      onChange: (branchId: string) => update({ branchId }),
                    },
                  ]
                : []),
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(store) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{store.branch.name}</span>
              <span className="shrink-0">
                <AgreementBadge store={store} today={today} />
              </span>
            </div>
            <span className="text-sm">{store.investor.name}</span>
            <span className="text-sm text-muted-foreground">
              {agreementPeriodText(store)} · {shareText(store)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Building2}
            title={screen.filtered ? "No agreements match" : "No store agreements yet"}
            description={
              screen.filtered
                ? "Try another filter, or show every agreement."
                : "Sign an agreement when an investor funds a store: the money put in, the share of gross profit and any monthly rent."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

// Sign an agreement -------------------------------------------------------------------------------

/** `investorId`: signed from the investor's page, the investor is filled in. */
export function InvestorStoreNew({ investorId }: { investorId: string | null }) {
  const investor = useInvestor(investorId);
  if (investorId && !investor.data) {
    return (
      <>
        <PageHeader
          title="Sign a store agreement"
          breadcrumbs={[{ label: "Store agreements", href: INVESTOR_STORES }, { label: "New" }]}
        />
        {investor.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={investor.error} onRetry={() => void investor.refetch()} />
        )}
      </>
    );
  }
  return (
    <AgreementNewForm
      investor={
        investor.data
          ? { id: investor.data.id, label: `${investor.data.code} · ${investor.data.name}` }
          : null
      }
    />
  );
}

function AgreementNewForm({ investor }: { investor: { id: string; label: string } | null }) {
  const router = useRouter();
  const { me, activeBranch } = useSession();
  const mutation = useInvestorMutation<InvestorStoreDto>();
  const today = businessToday();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<AgreementForm>(() =>
    emptyAgreement(today, investor, activeBranch?.id ?? ""),
  );
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = agreementProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<AgreementForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  const back = investor ? `${INVESTORS}/${investor.id}` : INVESTOR_STORES;
  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    mutation.mutate(
      { method: "post", path: "/investor-stores", body: agreementBody(id, form) },
      {
        onSuccess: (store) => {
          setSaved(true);
          toast.success(`Agreement for ${store.branch.name} signed`);
          router.push(`${INVESTOR_STORES}/${store.id}`);
        },
        onError: (error) => {
          setId(uuidv7());
          setFormError(errorMessage(error));
        },
      },
    );
  };
  return (
    <>
      <PageHeader
        title="Sign a store agreement"
        breadcrumbs={[{ label: "Store agreements", href: INVESTOR_STORES }, { label: "New" }]}
        description="As the signed agreement says. The share, the money put in and the dates do not change later: a new rate is a new agreement once this one ends."
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        dirty={touched && !saved}
        pending={mutation.isPending}
        submitLabel="Sign the agreement"
        onCancel={() => router.push(back)}
        error={<FormError message={formError} />}
      >
        <FormSection title="Who and where">
          <Field id="agreement-investor" label="Investor" required error={shown("investor")}>
            <InvestorPicker
              id="agreement-investor"
              value={form.investor}
              onChange={(next) => set({ investor: next })}
              invalid={Boolean(shown("investor"))}
            />
          </Field>
          <Field
            id="agreement-branch"
            label="Store"
            required
            hint="A store has one investor agreement at a time."
            error={shown("branchId")}
          >
            <SelectControl
              id="agreement-branch"
              value={form.branchId}
              onChange={(branchId) => set({ branchId })}
              options={me.branches.map((branch) => ({ value: branch.id, label: branch.name }))}
              placeholder="Choose the store"
              invalid={Boolean(shown("branchId"))}
            />
          </Field>
          <Field id="agreement-starts" label="Starts on" required error={shown("startsOn")}>
            <Input
              id="agreement-starts"
              type="date"
              value={form.startsOn}
              onChange={(event) => set({ startsOn: event.target.value })}
              aria-invalid={Boolean(shown("startsOn"))}
            />
          </Field>
          <Field
            id="agreement-ends"
            label="Ends on"
            hint="Leave empty if it runs until it is ended."
            error={shown("endsOn")}
          >
            <Input
              id="agreement-ends"
              type="date"
              value={form.endsOn}
              min={form.startsOn}
              onChange={(event) => set({ endsOn: event.target.value })}
              aria-invalid={Boolean(shown("endsOn"))}
            />
          </Field>
        </FormSection>
        <FormSection title="Money">
          <Field
            id="agreement-invested"
            label="Put in by the investor"
            required
            hint="Fit-out, deposit and equipment. Accounts book the money itself as a journal."
            error={shown("invested")}
          >
            <MoneyInput
              id="agreement-invested"
              value={form.invested}
              onChange={(invested) => set({ invested })}
              aria-invalid={Boolean(shown("invested"))}
            />
          </Field>
          <Field
            id="agreement-share"
            label="Share of gross profit (%)"
            required
            hint="The investor's part of the store's gross profit, e.g. 40 or 37.5."
            error={shown("share")}
          >
            <Input
              id="agreement-share"
              inputMode="decimal"
              value={form.share}
              onChange={(event) => set({ share: event.target.value })}
              aria-invalid={Boolean(shown("share"))}
            />
          </Field>
          <Field
            id="agreement-rent"
            label="Monthly rent"
            hint="Charged to the investor each month while the agreement runs. Leave empty for none."
            error={shown("rent")}
          >
            <MoneyInput
              id="agreement-rent"
              value={form.rent}
              onChange={(rent) => set({ rent })}
              aria-invalid={Boolean(shown("rent"))}
            />
          </Field>
        </FormSection>
        <FormSection title="The paper">
          <Field
            id="agreement-reference"
            label="Agreement reference"
            required
            error={shown("agreementRef")}
          >
            <Input
              id="agreement-reference"
              value={form.agreementRef}
              onChange={(event) => set({ agreementRef: event.target.value })}
              aria-invalid={Boolean(shown("agreementRef"))}
            />
          </Field>
          <Field id="agreement-note" label="Note" error={shown("note")} className="md:col-span-2">
            <Textarea
              id="agreement-note"
              rows={3}
              value={form.note}
              onChange={(event) => set({ note: event.target.value })}
              aria-invalid={Boolean(shown("note"))}
            />
          </Field>
          <ScansField files={[...form.files]} onChange={(files) => set({ files })} />
        </FormSection>
      </FormLayout>
    </>
  );
}

// Agreement page ----------------------------------------------------------------------------------

export function InvestorStorePage({ id }: { id: string }) {
  const query = useInvestorStore(id);
  if (!query.data)
    return (
      <>
        <PageHeader
          title="Store agreement"
          breadcrumbs={[{ label: "Store agreements", href: INVESTOR_STORES }]}
        />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <StoreDocument store={query.data} />;
}

type StoreDialog = "charge" | "settle" | "edit" | "end" | null;

function StoreDocument({ store }: { store: InvestorStoreDto }) {
  const router = useRouter();
  const { can } = useSession();
  const today = businessToday();
  const [dialog, setDialog] = useState<StoreDialog>(null);
  const close = () => setDialog(null);
  const page = `${INVESTOR_STORES}/${store.id}`;
  const manage = can("investor.manage");
  const charge = can("investor.charge") && canCharge(store, today);
  return (
    <>
      <DocumentPage
        title={`${store.branch.name}: ${store.investor.name}`}
        breadcrumbs={[
          { label: "Store agreements", href: INVESTOR_STORES },
          { label: store.agreementRef },
        ]}
        status={<AgreementBadge store={store} today={today} />}
        facts={[
          {
            label: "Investor",
            value: (
              <Link href={`${INVESTORS}/${store.investor.id}`} className="hover:underline">
                {store.investor.name}
              </Link>
            ),
          },
          { label: "Period", value: agreementPeriodText(store) },
          { label: "Share", value: shareText(store) },
          { label: "Put in", value: <Money value={paisa(store.investedPaisa)} /> },
          {
            label: "Monthly rent",
            value:
              store.monthlyRentPaisa === null ? (
                "None"
              ) : (
                <Money value={paisa(store.monthlyRentPaisa)} />
              ),
          },
        ]}
        primaryAction={
          <Button asChild>
            <Link href={`${page}/pnl`}>
              <FileBarChart aria-hidden />
              Profit and loss
            </Link>
          </Button>
        }
        actions={[
          ...(charge
            ? [
                {
                  label: "Charge the investor",
                  icon: ReceiptText,
                  onSelect: () => setDialog("charge"),
                },
              ]
            : []),
          ...(can("investor.settle")
            ? [
                {
                  label: "Draft a settlement",
                  icon: Handshake,
                  onSelect: () => setDialog("settle"),
                },
              ]
            : []),
          ...(manage
            ? [{ label: "Change rent or papers", icon: Pencil, onSelect: () => setDialog("edit") }]
            : []),
          ...(manage && canEnd(store, today)
            ? [{ label: "End the agreement", icon: CalendarX, onSelect: () => setDialog("end") }]
            : []),
        ]}
        tabs={[
          {
            value: "pnl",
            label: "Profit and loss",
            content: <RecentPnl store={store} today={today} />,
          },
          { value: "charges", label: "Charges", content: <StoreCharges store={store} /> },
          {
            value: "settlements",
            label: "Settlements",
            content: <SettlementsTable query={{ investorStoreId: store.id }} />,
          },
          { value: "agreement", label: "Agreement", content: <AgreementDetails store={store} /> },
        ]}
        timeline={{ entityType: "investor_store", entityId: store.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(next) => (next ? undefined : close())}>
        <DialogContent className="sm:max-w-lg">
          {dialog === "charge" ? (
            <ChargeDialog
              storeId={store.id}
              onDone={(created) => {
                close();
                if (created) router.push(`${INVESTOR_CHARGES}/${created.id}`);
              }}
            />
          ) : null}
          {dialog === "settle" ? (
            <DraftDialog
              store={store}
              onDone={(created) => {
                close();
                if (created) router.push(`${INVESTOR_SETTLEMENTS}/${created.id}`);
              }}
            />
          ) : null}
          {dialog === "edit" ? <EditDialog store={store} onDone={close} /> : null}
          {dialog === "end" ? <EndDialog store={store} onDone={close} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function PnlFigures({ totals }: { totals: StorePnlFiguresDto }) {
  const figures: readonly { label: string; value: ReactNode }[] = [
    { label: "Net sales", value: <Money value={paisa(totals.netSalesPaisa)} /> },
    { label: "Gross profit", value: <Money value={paisa(totals.grossProfitPaisa)} /> },
    { label: "Gross margin", value: marginText(totals.grossMarginBp) },
    { label: "Investor's share", value: <Money value={paisa(totals.investorSharePaisa)} /> },
    { label: "Charged to the investor", value: <Money value={paisa(totals.chargesPaisa)} /> },
  ];
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
      {figures.map((figure) => (
        <div key={figure.label} className="flex flex-col gap-0.5 rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">{figure.label}</dt>
          <dd className="text-lg font-semibold">{figure.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The store page's tab: the last twelve months of the agreement. */
function RecentPnl({ store, today }: { store: InvestorStoreDto; today: string }) {
  const range = pnlRange(store, recentFrom(today), today);
  const pnl = useStorePnl(store.id, range);
  const report = `${INVESTOR_STORES}/${store.id}/pnl`;
  if (!range)
    return (
      <EmptyState
        icon={FileBarChart}
        title="Nothing to show yet"
        description={`The agreement starts on ${formatDate(store.startsOn)}. Its profit and loss shows from then.`}
      />
    );
  if (pnl.isPending) return <PageSkeleton />;
  if (pnl.error) return <ErrorState error={pnl.error} onRetry={() => void pnl.refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {periodText(pnl.data.from, pnl.data.to)}, down to gross margin, from the store&apos;s books.
        The investor&apos;s share of a month at a loss is nothing.{" "}
        <Link href={report} className="text-foreground underline-offset-2 hover:underline">
          Other dates, CSV and print
        </Link>
      </p>
      <PnlFigures totals={pnl.data.totals} />
      <PnlMonths pnl={pnl.data} />
    </div>
  );
}

export function PnlMonths({ pnl }: { pnl: InvestorStorePnlDto }) {
  return (
    <Table aria-label="By month">
      <TableHeader>
        <TableRow>
          <TableHead>Month</TableHead>
          <TableHead className="text-right">Net sales</TableHead>
          <TableHead className="text-right">Gross profit</TableHead>
          <TableHead className="text-right">Margin</TableHead>
          <TableHead className="text-right">Investor&apos;s share</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {pnl.months.map((month) => (
          <TableRow key={month.month}>
            <TableCell className="whitespace-nowrap">{monthLabel(month.month)}</TableCell>
            <TableCell className="text-right">
              <Money value={paisa(month.netSalesPaisa)} />
            </TableCell>
            <TableCell className="text-right">
              <Money value={paisa(month.grossProfitPaisa)} />
            </TableCell>
            <TableCell className="text-right">{marginText(month.grossMarginBp)}</TableCell>
            <TableCell className="text-right">
              <Money value={paisa(month.investorSharePaisa)} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function StoreCharges({ store }: { store: InvestorStoreDto }) {
  const query = { investorStoreId: store.id, pageSize: String(TAB_ROWS) };
  const charges = useQuery({
    queryKey: [...investorKeys.charges, "store", query],
    queryFn: () => api.list<InvestorChargeDto>("/investor-charges", { ...EVERY_BRANCH, query }),
  });
  if (charges.isPending) return <PageSkeleton />;
  if (charges.error)
    return <ErrorState error={charges.error} onRetry={() => void charges.refetch()} />;
  const rows = charges.data.data;
  if (rows.length === 0)
    return (
      <EmptyState
        icon={ReceiptText}
        title="No charges"
        description="Rent, electricity and maintenance charged to the investor for this store show here."
      />
    );
  return (
    <Table aria-label="Charges">
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Charge</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>State</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((charge) => (
          <TableRow key={charge.id}>
            <TableCell className="whitespace-nowrap">{formatDate(charge.chargedOn)}</TableCell>
            <TableCell>
              <Link
                href={`${INVESTOR_CHARGES}/${charge.id}`}
                className="font-medium hover:underline"
              >
                {INVESTOR_CHARGE_KIND_LABELS[charge.kind]}
              </Link>
              <span className="block text-xs text-muted-foreground">{charge.description}</span>
            </TableCell>
            <TableCell className="text-right">
              <Money value={paisa(charge.amountPaisa)} />
            </TableCell>
            <TableCell>
              <ChargeStateBadge charge={charge} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function AgreementDetails({ store }: { store: InvestorStoreDto }) {
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>The agreement</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Reference</dt>
              <dd className="font-mono text-sm break-all">{store.agreementRef}</dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Store</dt>
              <dd className="text-sm">
                {store.branch.name} ({store.branch.code})
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">Signed in the system</dt>
              <dd className="text-sm">{formatDate(store.createdAt)}</dd>
            </div>
          </dl>
          {store.note ? <p className="text-sm whitespace-pre-line">{store.note}</p> : null}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Scans</CardTitle>
        </CardHeader>
        <CardContent>
          <FileLinks fileIds={store.fileIds} />
        </CardContent>
      </Card>
    </div>
  );
}

function EditDialog({ store, onDone }: { store: InvestorStoreDto; onDone: () => void }) {
  const mutation = useInvestorMutation<InvestorStoreDto>();
  const files = useQuery({
    queryKey: ["files", "meta", store.fileIds],
    queryFn: () =>
      Promise.all(
        store.fileIds.map((fileId) =>
          api.get<AgreementEditForm["files"][number]>(`/files/${fileId}`),
        ),
      ),
  });
  if (files.isPending) return <PageSkeleton />;
  if (files.error) return <ErrorState error={files.error} onRetry={() => void files.refetch()} />;
  return <EditForm store={store} initialFiles={files.data} mutation={mutation} onDone={onDone} />;
}

function EditForm({
  store,
  initialFiles,
  mutation,
  onDone,
}: {
  store: InvestorStoreDto;
  initialFiles: AgreementEditForm["files"];
  mutation: ReturnType<typeof useInvestorMutation<InvestorStoreDto>>;
  onDone: () => void;
}) {
  const [form, setForm] = useState<AgreementEditForm>({
    rent: store.monthlyRentPaisa === null ? null : paisa(store.monthlyRentPaisa),
    note: store.note ?? "",
    files: initialFiles,
  });
  const [tried, setTried] = useState(false);
  const problems = tried ? agreementEditProblems(form) : {};
  const set = (patch: Partial<AgreementEditForm>) =>
    setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(agreementEditProblems(form)).length > 0) return;
        const body = agreementEditBody(store, form);
        if (!body) {
          onDone();
          return;
        }
        mutation.mutate(
          { method: "patch", path: `/investor-stores/${store.id}`, body },
          {
            onSuccess: () => {
              toast.success("Agreement saved");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Change rent or papers</DialogTitle>
        <DialogDescription>
          The share, the money put in and the dates stay as signed. A new rent applies from the next
          monthly charge.
        </DialogDescription>
      </DialogHeader>
      <Field id="edit-rent" label="Monthly rent" hint="Leave empty for none." error={problems.rent}>
        <MoneyInput
          id="edit-rent"
          value={form.rent}
          onChange={(rent) => set({ rent })}
          aria-invalid={Boolean(problems.rent)}
        />
      </Field>
      <Field id="edit-note" label="Note" error={problems.note}>
        <Textarea
          id="edit-note"
          rows={3}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
          aria-invalid={Boolean(problems.note)}
        />
      </Field>
      <ScansField files={[...form.files]} onChange={(files) => set({ files })} />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function EndDialog({ store, onDone }: { store: InvestorStoreDto; onDone: () => void }) {
  const today = businessToday();
  const mutation = useInvestorMutation<InvestorStoreDto>();
  const [form, setForm] = useState<EndForm>({
    endsOn: store.endsOn !== null && store.endsOn < today ? store.endsOn : today,
    note: "",
  });
  const [tried, setTried] = useState(false);
  const problems = tried ? endProblems(form, store) : {};
  const set = (patch: Partial<EndForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(endProblems(form, store)).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/investor-stores/${store.id}/end`,
            body: { endsOn: form.endsOn, note: form.note.trim() },
          },
          {
            onSuccess: () => {
              toast.success("Agreement ended");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>End the agreement</DialogTitle>
        <DialogDescription>
          The store stops counting toward {store.investor.name} after the last day. It can end
          earlier than signed, never later, and not before a charge already made.
        </DialogDescription>
      </DialogHeader>
      <Field id="end-date" label="Last day" required error={problems.endsOn}>
        <Input
          id="end-date"
          type="date"
          value={form.endsOn}
          min={store.startsOn}
          max={store.endsOn ?? undefined}
          onChange={(event) => set({ endsOn: event.target.value })}
          aria-invalid={Boolean(problems.endsOn)}
        />
      </Field>
      <Field id="end-note" label="Why it ends" required error={problems.note}>
        <Textarea
          id="end-note"
          rows={3}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
          aria-invalid={Boolean(problems.note)}
        />
      </Field>
      {mutation.error ? (
        <Alert tone="destructive" title="Not ended">
          {errorMessage(mutation.error)}
        </Alert>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Keep it
        </Button>
        <Button type="submit" variant="destructive" disabled={mutation.isPending}>
          {mutation.isPending ? "Ending…" : "End the agreement"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// Full profit and loss report --------------------------------------------------------------------

export type PnlRow = InvestorStorePnlDto["months"][number];

const money = (value: number) => <Money value={paisa(value)} />;
const plain = (value: number) => formatTakaPlain(paisa(value));

function moneyColumn(
  id: keyof StorePnlFiguresDto,
  header: string,
  totals: StorePnlFiguresDto | undefined,
): ReportColumn<PnlRow> {
  const value = (row: StorePnlFiguresDto) => row[id] ?? 0;
  return {
    id,
    header,
    align: "right",
    cell: (row) => money(value(row)),
    csv: (row) => plain(value(row)),
    compare: (a, b) => value(a) - value(b),
    ...(totals ? { total: { display: money(value(totals)), csv: plain(value(totals)) } } : {}),
  };
}

export function pnlColumns(
  totals: StorePnlFiguresDto | undefined,
): readonly ReportColumn<PnlRow>[] {
  return [
    {
      id: "month",
      header: "Month",
      cell: (row) => <span className="whitespace-nowrap">{monthLabel(row.month)}</span>,
      csv: (row) => row.month,
      compare: (a, b) => a.month.localeCompare(b.month),
      ...(totals ? { total: { display: "Total", csv: "Total" } } : {}),
    },
    moneyColumn("salesPaisa", "Sales", totals),
    moneyColumn("returnsPaisa", "Returns", totals),
    moneyColumn("netSalesPaisa", "Net sales", totals),
    moneyColumn("costOfSalesPaisa", "Cost of sales", totals),
    moneyColumn("rebatesPaisa", "Supplier rebates", totals),
    moneyColumn("grossProfitPaisa", "Gross profit", totals),
    {
      id: "margin",
      header: "Margin",
      align: "right",
      cell: (row) => marginText(row.grossMarginBp),
      csv: (row) => (row.grossMarginBp === null ? "" : formatPercent(row.grossMarginBp)),
      compare: (a, b) => (a.grossMarginBp ?? 0) - (b.grossMarginBp ?? 0),
      ...(totals
        ? {
            total: {
              display: marginText(totals.grossMarginBp),
              csv: totals.grossMarginBp === null ? "" : formatPercent(totals.grossMarginBp),
            },
          }
        : {}),
    },
    moneyColumn("chargesPaisa", "Charged to the investor", totals),
    moneyColumn("investorSharePaisa", "Investor's share", totals),
  ];
}

/** Why the report shows other days than asked: outside the agreement, or clipped to it. */
export function pnlNotice(
  store: InvestorStoreDto | undefined,
  pnl: InvestorStorePnlDto | undefined,
  from: string,
  to: string,
): { title: string; body: string } | undefined {
  if (store && pnlRange(store, from, to) === null)
    return {
      title: "The agreement does not run in these days",
      body: `It runs ${agreementPeriodText(store)}. Choose dates inside it.`,
    };
  if (pnl && (pnl.from !== from || pnl.to !== to))
    return {
      title: "Clipped to the agreement",
      body: `Shown for ${periodText(pnl.from, pnl.to)}, the days the agreement runs.`,
    };
  return undefined;
}

/** FRN-02: the store's profit and loss to gross margin for any dates inside the agreement. */
export function InvestorStorePnl({ id }: { id: string }) {
  const storeQuery = useInvestorStore(id);
  const { period, set } = useInvestorPeriod();
  const store = storeQuery.data;
  const range = store && period.from && period.to ? pnlRange(store, period.from, period.to) : null;
  const pnl = useStorePnl(id, range);
  const page = `${INVESTOR_STORES}/${id}`;
  const outside = Boolean(store) && range === null;
  const data = pnl.data;
  return (
    <ReportLayout<PnlRow>
      title={store ? `Profit and loss: ${store.branch.name}` : "Profit and loss"}
      description="Down to gross margin, from the store's books: sales less returns, less the cost of what was sold, plus supplier rebates. Stock losses stay with the business. The investor's share of a month at a loss is nothing."
      breadcrumbs={[
        { label: "Store agreements", href: INVESTOR_STORES },
        { label: store?.agreementRef ?? "Agreement", href: page },
        { label: "Profit and loss" },
      ]}
      filters={<PeriodFilters period={period} set={set} branch={false} />}
      notice={pnlNotice(store, data, period.from, period.to)}
      figures={
        data
          ? [
              { label: "Net sales", value: money(data.totals.netSalesPaisa) },
              {
                label: "Gross profit",
                value: money(data.totals.grossProfitPaisa),
                hint: `Margin ${marginText(data.totals.grossMarginBp)}`,
                tone: data.totals.grossProfitPaisa < 0 ? "negative" : "default",
              },
              {
                label: "Investor's share",
                value: money(data.totals.investorSharePaisa),
                hint: store ? shareText(store) : undefined,
              },
              { label: "Charged to the investor", value: money(data.totals.chargesPaisa) },
            ]
          : []
      }
      columns={pnlColumns(data?.totals)}
      rows={outside ? [] : data?.months}
      rowKey={(row) => row.month}
      loading={storeQuery.isPending || (!outside && pnl.isPending)}
      error={storeQuery.error ?? pnl.error}
      onRetry={() => void (storeQuery.error ? storeQuery.refetch() : pnl.refetch())}
      empty={{
        title: "No months to show",
        description: "Choose dates inside the agreement.",
      }}
      exportName={`investor-store-pnl-${store?.branch.code ?? id}-${period.from}-${period.to}`}
      period={data ? periodText(data.from, data.to) : periodText(period.from, period.to)}
      scope={store ? `${store.branch.name} · ${store.investor.name}` : "Investor store"}
    />
  );
}
