"use client";

import {
  formatTakaPlain,
  INVESTOR_CHARGE_KIND_LABELS,
  INVESTOR_LEDGER_KIND_LABELS,
  paisa,
  uuidv7,
  type InvestorChargeDto,
  type InvestorDto,
  type InvestorLedgerEntryDto,
  type InvestorStoreDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Building2, FileText, HandCoins, Handshake, Pencil, Plus, ReceiptText } from "lucide-react";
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
import { PageHeader } from "@/components/page-header";
import { ReportLayout, type ReportColumn } from "@/components/report/report-layout";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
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
import { PortalUsersCard } from "@/features/auth/portal-users";
import { PORTALS } from "@/features/auth/portals";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatPercent, formatPhone } from "@/lib/format";
import {
  EVERY_BRANCH,
  investorKeys,
  useInvestor,
  useInvestorLedger,
  useInvestorMutation,
} from "./api";
import {
  agreementPeriodText,
  EMPTY_INVESTOR,
  entrySides,
  investorBody,
  investorEditBody,
  investorFormOf,
  investorProblems,
  ledgerTotals,
  type InvestorForm,
} from "./investor-model";
import {
  AgreementBadge,
  Balance,
  businessToday,
  ChargeStateBadge,
  useInvestorPeriod,
} from "./investor-ui";
import { INVESTOR_CHARGES, INVESTOR_SETTLEMENTS, INVESTOR_STORES, INVESTORS } from "./nav";

// Code-split (05 §11): the charge and settlement dialogs open on demand, and the settlements
// table sits in a tab, so the investor pages do not carry them up front.
const ChargeDialog = dynamic(async () => (await import("./charges")).ChargeDialog);
const DraftDialog = dynamic(async () => (await import("./settlements")).DraftDialog);
const SettlementsTable = dynamic(async () => (await import("./settlements")).SettlementsTable, {
  loading: () => <PageSkeleton rows={3} />,
});

/**
 * FRN-01 (D-220): the people who fund investor stores — their contact and bank details, the
 * stores they hold, and their account with the business (positive: the business owes them).
 */

/** The most rows a tab on the investor page shows (the API's page limit). */
const TAB_ROWS = 100;

function ActiveBadge({ investor }: { investor: Pick<InvestorDto, "isActive"> }) {
  return investor.isActive ? (
    <Badge tone="success">Active</Badge>
  ) : (
    <Badge tone="neutral">Inactive</Badge>
  );
}

// List --------------------------------------------------------------------------------------------

const columns: ColumnDef<InvestorDto>[] = [
  {
    id: "code",
    header: "Investor",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-medium">{row.original.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{row.original.code}</span>
      </span>
    ),
    meta: {
      label: "Investor",
      sortField: "code",
      csv: (investor) => `${investor.code} ${investor.name}`,
    },
  },
  {
    id: "phone",
    header: "Phone",
    cell: ({ row }) => formatPhone(row.original.phone),
    meta: { label: "Phone", lowPriority: true, csv: (investor) => investor.phone },
  },
  {
    id: "activeStores",
    header: "Stores in force",
    cell: ({ row }) => row.original.activeStores,
    meta: { label: "Stores in force", align: "right", csv: (investor) => investor.activeStores },
  },
  {
    id: "balance",
    header: "Account",
    cell: ({ row }) => <Balance balancePaisa={row.original.balancePaisa} />,
    meta: {
      label: "Account (+ we owe the investor)",
      align: "right",
      csv: (investor) => formatTakaPlain(paisa(investor.balancePaisa)),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <ActiveBadge investor={row.original} />,
    meta: {
      label: "Status",
      lowPriority: true,
      csv: (investor) => (investor.isActive ? "Active" : "Inactive"),
    },
  },
];

function AddInvestorButton() {
  const { can } = useSession();
  if (!can("investor.manage")) return null;
  return (
    <Button asChild>
      <Link href={`${INVESTORS}/new`}>
        <Plus aria-hidden />
        Add an investor
      </Link>
    </Button>
  );
}

/** FRN-01: everyone who funds an investor store, with what each is owed or owes. */
export function InvestorsList() {
  const router = useRouter();
  const screen = useListScreen<InvestorDto>({
    screen: "franchise.investors",
    path: "/investors",
    queryKey: (query) => [...investorKeys.investors, "list", query],
    sort: "code",
    sortFields: ["code", "name", "createdAt"],
    filters: { isActive: "true" },
  });
  const { state, update } = screen;
  const add = <AddInvestorButton />;
  return (
    <>
      <PageHeader
        title="Investors"
        description="People who fund an investor store. The business owns the stock and runs the store; the investor gets a share of its gross profit and pays its rent, electricity and upkeep."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(investor) => investor.id}
        onOpen={(investor) => router.push(`${INVESTORS}/${investor.id}`)}
        caption="Investors"
        exportName="investors"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search code, name or phone",
            }}
            filters={[
              {
                key: "isActive",
                label: "Active or not",
                value: state.filters.isActive ?? "",
                options: [
                  { value: "", label: "Every investor" },
                  { value: "true", label: "Active" },
                  { value: "false", label: "Inactive" },
                ],
                onChange: (isActive) => update({ isActive }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(investor) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium">{investor.name}</span>
              <span className="shrink-0">
                <ActiveBadge investor={investor} />
              </span>
            </div>
            <span className="font-mono text-xs text-muted-foreground">{investor.code}</span>
            <span className="text-sm">
              {investor.activeStores === 1 ? "1 store" : `${investor.activeStores} stores`} in force
            </span>
            <Balance balancePaisa={investor.balancePaisa} />
          </div>
        )}
        empty={
          <EmptyState
            icon={HandCoins}
            title={screen.filtered ? "No investors match" : "No investors yet"}
            description={
              screen.filtered
                ? "Try another search, or show every investor."
                : "Add an investor, then sign the agreement for the store they fund."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

// Add and change ----------------------------------------------------------------------------------

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  required,
  hint,
  type,
  wide,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  hint?: string;
  type?: "tel" | "email";
  wide?: boolean;
}) {
  return (
    <Field
      id={id}
      label={label}
      required={required}
      hint={hint}
      error={error}
      className={wide ? "md:col-span-2" : undefined}
    >
      <Input
        id={id}
        type={type}
        inputMode={type === "tel" ? "tel" : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
      />
    </Field>
  );
}

/** The investor's details, for adding one or changing them. */
function InvestorFields({
  form,
  set,
  shown,
  codeLocked,
}: {
  form: InvestorForm;
  set: (patch: Partial<InvestorForm>) => void;
  shown: (key: string) => string | undefined;
  codeLocked: boolean;
}) {
  return (
    <>
      <FormSection title="The investor">
        {codeLocked ? null : (
          <TextField
            id="investor-code"
            label="Code"
            required
            hint="Short and unique, e.g. INV-001."
            value={form.code}
            onChange={(code) => set({ code })}
            error={shown("code")}
          />
        )}
        <TextField
          id="investor-name"
          label="Name"
          required
          value={form.name}
          onChange={(name) => set({ name })}
          error={shown("name")}
        />
        <TextField
          id="investor-phone"
          label="Phone"
          type="tel"
          required
          value={form.phone}
          onChange={(phone) => set({ phone })}
          error={shown("phone")}
        />
        <TextField
          id="investor-email"
          label="E-mail"
          type="email"
          value={form.email}
          onChange={(email) => set({ email })}
          error={shown("email")}
        />
        <TextField
          id="investor-nid"
          label="National ID or passport"
          value={form.nationalId}
          onChange={(nationalId) => set({ nationalId })}
          error={shown("nationalId")}
        />
        <TextField
          id="investor-tin"
          label="TIN"
          value={form.tin}
          onChange={(tin) => set({ tin })}
          error={shown("tin")}
        />
        <TextField
          id="investor-address"
          label="Address"
          wide
          value={form.address}
          onChange={(address) => set({ address })}
          error={shown("address")}
        />
      </FormSection>
      <FormSection
        title="Where settlements are paid"
        description="The investor's bank account for profit-share payments."
      >
        <TextField
          id="investor-bank"
          label="Bank"
          value={form.bankName}
          onChange={(bankName) => set({ bankName })}
          error={shown("bankName")}
        />
        <TextField
          id="investor-account-name"
          label="Account name"
          value={form.bankAccountName}
          onChange={(bankAccountName) => set({ bankAccountName })}
          error={shown("bankAccountName")}
        />
        <TextField
          id="investor-account-no"
          label="Account number"
          value={form.bankAccountNo}
          onChange={(bankAccountNo) => set({ bankAccountNo })}
          error={shown("bankAccountNo")}
        />
        <TextField
          id="investor-routing"
          label="Routing number"
          value={form.routingNo}
          onChange={(routingNo) => set({ routingNo })}
          error={shown("routingNo")}
        />
        <Field id="investor-note" label="Note" error={shown("note")} className="md:col-span-2">
          <Textarea
            id="investor-note"
            rows={3}
            value={form.note}
            onChange={(event) => set({ note: event.target.value })}
            aria-invalid={Boolean(shown("note"))}
          />
        </Field>
      </FormSection>
    </>
  );
}

function useInvestorForm(initial: InvestorForm) {
  const [form, setForm] = useState<InvestorForm>(initial);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const problems = investorProblems(form);
  return {
    form,
    problems,
    tried,
    setTried,
    touched,
    setTouched,
    shown: (key: string) => (tried ? problems[key] : undefined),
    set: (patch: Partial<InvestorForm>) => {
      setTouched(true);
      setForm((current) => ({ ...current, ...patch }));
    },
  };
}

export function InvestorNew() {
  const router = useRouter();
  const mutation = useInvestorMutation<InvestorDto>();
  const [id, setId] = useState(uuidv7);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const state = useInvestorForm(EMPTY_INVESTOR);
  const submit = () => {
    state.setTried(true);
    if (Object.keys(state.problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    setFormError(null);
    mutation.mutate(
      { method: "post", path: "/investors", body: investorBody(id, state.form) },
      {
        onSuccess: (investor) => {
          setSaved(true);
          toast.success(`${investor.name} added`);
          router.push(`${INVESTORS}/${investor.id}`);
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
        title="Add an investor"
        breadcrumbs={[{ label: "Investors", href: INVESTORS }, { label: "New" }]}
        description="The store agreement — which store, the money put in and the share of gross profit — is signed on the investor's page afterwards."
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        dirty={state.touched && !saved}
        pending={mutation.isPending}
        submitLabel="Add the investor"
        onCancel={() => router.push(INVESTORS)}
        error={<FormError message={formError} />}
      >
        <InvestorFields form={state.form} set={state.set} shown={state.shown} codeLocked={false} />
      </FormLayout>
    </>
  );
}

export function InvestorEdit({ id }: { id: string }) {
  const query = useInvestor(id);
  if (!query.data)
    return (
      <>
        <PageHeader
          title="Change investor"
          breadcrumbs={[{ label: "Investors", href: INVESTORS }]}
        />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <InvestorEditForm investor={query.data} />;
}

function InvestorEditForm({ investor }: { investor: InvestorDto }) {
  const router = useRouter();
  const mutation = useInvestorMutation<InvestorDto>();
  const state = useInvestorForm(investorFormOf(investor));
  const [isActive, setIsActive] = useState(investor.isActive);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const page = `${INVESTORS}/${investor.id}`;
  const submit = () => {
    state.setTried(true);
    if (Object.keys(state.problems).length > 0) {
      setFormError("Check the fields marked in red.");
      return;
    }
    const body = investorEditBody(investor, state.form, isActive);
    if (!body) {
      router.push(page);
      return;
    }
    setFormError(null);
    mutation.mutate(
      { method: "patch", path: `/investors/${investor.id}`, body },
      {
        onSuccess: () => {
          setSaved(true);
          toast.success("Investor saved");
          router.push(page);
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };
  return (
    <>
      <PageHeader
        title={`Change ${investor.name}`}
        breadcrumbs={[
          { label: "Investors", href: INVESTORS },
          { label: investor.code, href: page },
          { label: "Change" },
        ]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        dirty={state.touched && !saved}
        pending={mutation.isPending}
        submitLabel="Save"
        onCancel={() => router.push(page)}
        error={<FormError message={formError} />}
      >
        <InvestorFields form={state.form} set={state.set} shown={state.shown} codeLocked />
        <FormSection title="Status">
          <SwitchRow
            id="investor-active"
            label="Active"
            description="Only an active investor can sign a new store agreement. Agreements already signed carry on."
            checked={isActive}
            onCheckedChange={(next) => {
              state.setTouched(true);
              setIsActive(next);
            }}
            className="md:col-span-2"
          />
        </FormSection>
      </FormLayout>
    </>
  );
}

// Investor page -----------------------------------------------------------------------------------

export function InvestorPage({ id }: { id: string }) {
  const query = useInvestor(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Investor" breadcrumbs={[{ label: "Investors", href: INVESTORS }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <InvestorDocument investor={query.data} />;
}

function InvestorDocument({ investor }: { investor: InvestorDto }) {
  const router = useRouter();
  const { can } = useSession();
  const [dialog, setDialog] = useState<"charge" | "settle" | null>(null);
  const close = () => setDialog(null);
  const page = `${INVESTORS}/${investor.id}`;
  return (
    <>
      <DocumentPage
        title={investor.name}
        breadcrumbs={[{ label: "Investors", href: INVESTORS }, { label: investor.code }]}
        status={<ActiveBadge investor={investor} />}
        facts={[
          { label: "Code", value: investor.code },
          { label: "Phone", value: formatPhone(investor.phone) },
          { label: "Stores in force", value: String(investor.activeStores) },
          { label: "Account", value: <Balance balancePaisa={investor.balancePaisa} /> },
        ]}
        primaryAction={
          <Button asChild>
            <Link href={`${page}/statement`}>
              <FileText aria-hidden />
              Account statement
            </Link>
          </Button>
        }
        actions={[
          ...(can("investor.manage") && investor.isActive
            ? [
                {
                  label: "Sign a store agreement",
                  icon: Building2,
                  onSelect: () => router.push(`${INVESTOR_STORES}/new?investorId=${investor.id}`),
                },
              ]
            : []),
          ...(can("investor.charge")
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
          ...(can("investor.manage")
            ? [{ label: "Change", icon: Pencil, onSelect: () => router.push(`${page}/edit`) }]
            : []),
        ]}
        tabs={[
          {
            value: "stores",
            label: "Stores",
            content: <InvestorStores investor={investor} />,
          },
          {
            value: "charges",
            label: "Charges",
            content: <InvestorCharges investor={investor} />,
          },
          {
            value: "settlements",
            label: "Settlements",
            content: <SettlementsTable query={{ investorId: investor.id }} />,
          },
          { value: "details", label: "Details", content: <InvestorDetails investor={investor} /> },
          ...(can("investor.portal.manage")
            ? [
                {
                  value: "portal",
                  label: "Portal sign-ins",
                  content: (
                    <PortalUsersCard
                      path={`/investors/${investor.id}/users`}
                      queryKey={investorKeys.portalUsers(investor.id)}
                      ownerName={investor.name}
                      portalName="investor portal"
                      loginPath={PORTALS.investor.login}
                      emptyDescription="Add the investor, or the person who looks after their money, so they can read their stores' profit, settlements and account themselves."
                    />
                  ),
                },
              ]
            : []),
        ]}
        timeline={{ entityType: "investor", entityId: investor.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(next) => (next ? undefined : close())}>
        <DialogContent className="sm:max-w-lg">
          {dialog === "charge" ? <ChargeDialog investorId={investor.id} onDone={close} /> : null}
          {dialog === "settle" ? (
            <DraftDialog
              investorId={investor.id}
              onDone={(created) => {
                close();
                if (created) router.push(`${INVESTOR_SETTLEMENTS}/${created.id}`);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function useInvestorRows<T>(path: string, investorId: string) {
  const query = { investorId, pageSize: String(TAB_ROWS) };
  return useQuery({
    queryKey: [...investorKeys.all, path, query],
    queryFn: () => api.list<T>(path, { ...EVERY_BRANCH, query }),
  });
}

function TabState({
  query,
  empty,
  children,
}: {
  query: { isPending: boolean; error: unknown; refetch: () => unknown };
  empty: ReactNode | null;
  children: ReactNode;
}) {
  if (query.isPending) return <PageSkeleton />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return empty ?? children;
}

function InvestorStores({ investor }: { investor: InvestorDto }) {
  const query = useInvestorRows<InvestorStoreDto>("/investor-stores", investor.id);
  const today = businessToday();
  const stores = query.data?.data ?? [];
  return (
    <TabState
      query={query}
      empty={
        stores.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No store agreements"
            description="Sign an agreement for the store this investor funds: the money put in, the share of gross profit and any monthly rent."
          />
        ) : null
      }
    >
      <Table aria-label="Store agreements">
        <TableHeader>
          <TableRow>
            <TableHead>Store</TableHead>
            <TableHead>Period</TableHead>
            <TableHead className="text-right">Share</TableHead>
            <TableHead className="text-right">Put in</TableHead>
            <TableHead>State</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {stores.map((store) => (
            <TableRow key={store.id}>
              <TableCell>
                <Link
                  href={`${INVESTOR_STORES}/${store.id}`}
                  className="font-medium hover:underline"
                >
                  {store.branch.name}
                </Link>
                <span className="block font-mono text-xs text-muted-foreground">
                  {store.agreementRef}
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap">{agreementPeriodText(store)}</TableCell>
              <TableCell className="text-right">{formatPercent(store.profitShareBp)}</TableCell>
              <TableCell className="text-right">
                <Money value={paisa(store.investedPaisa)} />
              </TableCell>
              <TableCell>
                <AgreementBadge store={store} today={today} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TabState>
  );
}

function InvestorCharges({ investor }: { investor: InvestorDto }) {
  const query = useInvestorRows<InvestorChargeDto>("/investor-charges", investor.id);
  const charges = query.data?.data ?? [];
  const more = (query.data?.meta.total ?? 0) > charges.length;
  return (
    <TabState
      query={query}
      empty={
        charges.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="No charges"
            description="Rent, electricity and maintenance charged to this investor show here, with the monthly rent the agreement charges by itself."
          />
        ) : null
      }
    >
      <div className="flex flex-col gap-2">
        <Table aria-label="Charges">
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Charge</TableHead>
              <TableHead>Store</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>State</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {charges.map((charge) => (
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
                <TableCell>{charge.investorStore.branch.name}</TableCell>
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
        {more ? (
          <p className="text-sm text-muted-foreground">
            The latest {charges.length} charges. The account statement has every one.
          </p>
        ) : null}
      </div>
    </TabState>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

const orDash = (value: string | null) => value ?? "—";

function InvestorDetails({ investor }: { investor: InvestorDto }) {
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Contact and identity</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Fact label="Phone">{formatPhone(investor.phone)}</Fact>
            <Fact label="E-mail">{orDash(investor.email)}</Fact>
            <Fact label="National ID or passport">{orDash(investor.nationalId)}</Fact>
            <Fact label="TIN">{orDash(investor.tin)}</Fact>
            <Fact label="Address">{orDash(investor.address)}</Fact>
            <Fact label="Added">{formatDate(investor.createdAt)}</Fact>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Where settlements are paid</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="Bank">{orDash(investor.bankName)}</Fact>
            <Fact label="Account name">{orDash(investor.bankAccountName)}</Fact>
            <Fact label="Account number">{orDash(investor.bankAccountNo)}</Fact>
            <Fact label="Routing number">{orDash(investor.routingNo)}</Fact>
          </dl>
        </CardContent>
      </Card>
      {investor.note ? (
        <Card>
          <CardHeader>
            <CardTitle>Note</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-line">{investor.note}</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

// Account statement -------------------------------------------------------------------------------

/** The statement's columns; on the portal the balance is in the investor's words. */
export const statementColumns = (
  forInvestor = false,
): readonly ReportColumn<InvestorLedgerEntryDto>[] => [
  {
    id: "date",
    header: "Date",
    cell: (entry) => <span className="whitespace-nowrap">{formatDate(entry.businessDate)}</span>,
    csv: (entry) => entry.businessDate,
  },
  {
    id: "kind",
    header: "Entry",
    cell: (entry) => (
      <span className="flex flex-col">
        <span className="font-medium">{INVESTOR_LEDGER_KIND_LABELS[entry.kind]}</span>
        <span className="text-xs text-muted-foreground">{entry.description}</span>
      </span>
    ),
    csv: (entry) => `${INVESTOR_LEDGER_KIND_LABELS[entry.kind]}: ${entry.description}`,
  },
  {
    id: "store",
    header: "Store",
    cell: (entry) => entry.branch?.name ?? "—",
    csv: (entry) => entry.branch?.name ?? "",
  },
  {
    id: "charged",
    header: "Charged",
    align: "right",
    cell: (entry) => {
      const { charged } = entrySides(entry.amountPaisa);
      return charged === null ? "" : <Money value={charged} />;
    },
    csv: (entry) => {
      const { charged } = entrySides(entry.amountPaisa);
      return charged === null ? "" : formatTakaPlain(charged);
    },
  },
  {
    id: "credited",
    header: "Credited",
    align: "right",
    cell: (entry) => {
      const { credited } = entrySides(entry.amountPaisa);
      return credited === null ? "" : <Money value={credited} />;
    },
    csv: (entry) => {
      const { credited } = entrySides(entry.amountPaisa);
      return credited === null ? "" : formatTakaPlain(credited);
    },
  },
  {
    id: "balance",
    header: "Balance",
    align: "right",
    cell: (entry) => <Balance balancePaisa={entry.balancePaisa} forInvestor={forInvestor} />,
    csv: (entry) => formatTakaPlain(paisa(entry.balancePaisa)),
  },
];

/** FRN-04: the investor's account for a period — opening, each entry, closing. */
export function InvestorStatement({ id }: { id: string }) {
  const investor = useInvestor(id);
  const { period, set } = useInvestorPeriod();
  const query = { from: period.from, to: period.to };
  const ledger = useInvestorLedger(id, query, Boolean(period.from && period.to));
  const data = ledger.data;
  const page = `${INVESTORS}/${id}`;
  const name = investor.data?.name ?? data?.investor.name ?? "Investor";
  const totals = data ? ledgerTotals(data.entries) : null;
  return (
    <ReportLayout<InvestorLedgerEntryDto>
      title={`Account statement: ${name}`}
      description="Charges lower what the business owes the investor; profit shares raise it; payments settle it. The balance after each entry is shown; positive means the business owes the investor."
      breadcrumbs={[
        { label: "Investors", href: INVESTORS },
        { label: investor.data?.code ?? data?.investor.code ?? "Investor", href: page },
        { label: "Statement" },
      ]}
      filters={<PeriodFilters period={period} set={set} branch={false} />}
      figures={
        data && totals
          ? [
              { label: "Opening", value: <Balance balancePaisa={data.openingPaisa} /> },
              { label: "Charged", value: <Money value={totals.charged} /> },
              { label: "Credited", value: <Money value={totals.credited} /> },
              { label: "Closing", value: <Balance balancePaisa={data.closingPaisa} /> },
            ]
          : []
      }
      columns={statementColumns()}
      rows={data?.entries}
      rowKey={(entry) => entry.id}
      loading={ledger.isPending}
      error={ledger.error}
      onRetry={() => void ledger.refetch()}
      empty={{
        title: "Nothing on the account in these days",
        description:
          "Charges, profit shares and payments in the period show here. Try other dates.",
      }}
      exportName={`investor-statement-${investor.data?.code ?? id}-${period.from}-${period.to}`}
      period={periodText(period.from, period.to)}
      scope={investor.data ? `${investor.data.code} · ${investor.data.name}` : "Investor"}
    />
  );
}
