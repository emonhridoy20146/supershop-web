"use client";

import {
  INVESTOR_CHARGE_KIND_LABELS,
  INVESTOR_CHARGE_KINDS,
  INVESTOR_SETTLEMENT_STATUS_LABELS,
  paisa,
  type InvestorChargeDto,
  type InvestorLedgerEntryDto,
  type InvestorSettlementDetailDto,
  type InvestorSettlementDto,
  type InvestorStoreDto,
} from "@supershop/shared";
import { useMutation } from "@tanstack/react-query";
import {
  BookText,
  Building2,
  Download,
  Handshake,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Money } from "@/components/money";
import { ReportLayout } from "@/components/report/report-layout";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useLogout, useMe } from "@/features/auth/api";
import { PORTALS } from "@/features/auth/portals";
import { periodText as rangeText } from "@/features/analytics/insight-parts";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { DateFilter, PortalList, Title, type Column } from "@/features/supplier-portal/pages";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import { ledgerTotals, agreementPeriodText, pnlRange } from "./investor-model";
import {
  AgreementBadge,
  Balance,
  businessToday,
  ChargeStateBadge,
  shareText,
  useInvestorPeriod,
} from "./investor-ui";
import { statementColumns } from "./investors";
import {
  downloadPortalStatement,
  useInvestorOverview,
  usePortalCharges,
  usePortalLedger,
  usePortalSettlement,
  usePortalSettlements,
  usePortalStore,
  usePortalStorePnl,
} from "./portal-api";
import {
  Calculation,
  Net,
  periodText,
  SettlementCharges,
  SettlementPayment,
  SettlementStatusBadge,
} from "./settlements";
import { pnlColumns, pnlNotice, type PnlRow } from "./stores";

/**
 * FRN-05 (D-222): the investor portal — the investor's own stores with their profit and loss to
 * gross margin, approved and paid settlements with the signed statement, charges and the account.
 * Read only; every figure comes from the API under row-level security.
 */

export const INVESTOR_HOME = PORTALS.investor.home;
const SETTLEMENTS = `${INVESTOR_HOME}/settlements`;
const CHARGES = `${INVESTOR_HOME}/charges`;
const ACCOUNT = `${INVESTOR_HOME}/account`;
const STORES = `${INVESTOR_HOME}/stores`;
const RECENT_SETTLEMENTS = 5;
/** The session ended: back to the portal's sign-in. */
const UNAUTHENTICATED = 401;
/** Drafts and cancelled settlements are the business's working papers: the portal never has them. */
const PORTAL_SETTLEMENT_STATUSES = ["approved", "paid"] as const;

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

const NAV: readonly NavItem[] = [
  { href: INVESTOR_HOME, label: "Overview", icon: LayoutDashboard },
  { href: SETTLEMENTS, label: "Settlements", icon: Handshake },
  { href: CHARGES, label: "Charges", icon: ReceiptText },
  { href: ACCOUNT, label: "Account", icon: BookText },
];

/** The nav entry a path belongs to: the overview for itself and its stores, others for sub-pages. */
export function investorNavCurrent(href: string, pathname: string): boolean {
  if (href === INVESTOR_HOME) return pathname === href || pathname.startsWith(`${STORES}/`);
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Shell -------------------------------------------------------------------------------------------

/** AUTH-05, FRN-05: the investor portal's frame — who is signed in and the sections. */
export function InvestorShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const me = useMe();
  const isInvestor = me.data?.user.type === "investor";
  const mustChange = me.data?.user.mustChangePassword === true;
  const overview = useInvestorOverview();
  const logout = useLogout();
  const expired =
    (me.error instanceof ApiError && me.error.status === UNAUTHENTICATED) ||
    (overview.error instanceof ApiError && overview.error.status === UNAUTHENTICATED);
  useEffect(() => {
    const next = encodeURIComponent(pathname);
    if (expired) router.replace(`${PORTALS.investor.login}?next=${next}`);
    else if (mustChange) router.replace(`${PORTALS.investor.changePassword}?next=${next}`);
  }, [expired, mustChange, pathname, router]);

  if (me.isPending || expired || mustChange)
    return (
      <div className="mx-auto w-full max-w-6xl p-4">
        <PageSkeleton rows={4} />
      </div>
    );
  if (me.isError) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />;
  if (!isInvestor)
    return (
      <div className="mx-auto w-full max-w-md p-4">
        <EmptyState
          icon={Handshake}
          title="This is the investor portal"
          description="You are not signed in as an investor. Investors' stores, settlements and accounts are in the back office."
          action={
            <Button asChild>
              <Link href="/franchise">Open investor stores</Link>
            </Button>
          }
        />
      </div>
    );
  return (
    <div className="flex min-h-dvh flex-col bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="flex min-w-0 flex-col">
            <span className="text-xs text-muted-foreground">
              {me.data.business.name} · investor portal
            </span>
            <span className="truncate font-semibold">
              {overview.data?.investor.name ?? me.data.user.name}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-sm text-muted-foreground sm:inline">
              {me.data.user.name}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={logout.isPending}
              onClick={() =>
                logout.mutate(undefined, {
                  onSettled: () => router.replace(PORTALS.investor.login),
                })
              }
            >
              <LogOut aria-hidden />
              Sign out
            </Button>
          </div>
        </div>
        <nav aria-label="Portal" className="mx-auto w-full max-w-6xl overflow-x-auto px-4">
          <ul className="flex w-max gap-1">
            {NAV.map((item) => {
              const current = investorNavCurrent(item.href, pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center gap-2 border-b-2 px-3 text-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring",
                      current
                        ? "border-primary font-medium text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <item.icon className="size-4" aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-6">
        {overview.isError && !expired ? (
          <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
        ) : (
          children
        )}
      </main>
    </div>
  );
}

/** The reader of a portal report: their name on the print; their own figures may be downloaded. */
function usePortalViewer() {
  const me = useMe();
  return { name: me.data?.user.name ?? "", mayExport: true };
}

// Overview ----------------------------------------------------------------------------------------

function StoreCard({ store, today }: { store: InvestorStoreDto; today: string }) {
  return (
    <Link
      href={`${STORES}/${store.id}`}
      className="block rounded-lg hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Card className="h-full">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <CardTitle className="min-w-0 text-base break-words">{store.branch.name}</CardTitle>
          <span className="shrink-0">
            <AgreementBadge store={store} today={today} />
          </span>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="col-span-2">
              <dt className="text-xs text-muted-foreground">Agreement</dt>
              <dd>
                {store.agreementRef}, {agreementPeriodText(store)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Your share</dt>
              <dd>{shareText(store)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">You put in</dt>
              <dd>
                <Money value={paisa(store.investedPaisa)} />
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </Link>
  );
}

function RecentSettlements() {
  const settlements = usePortalSettlements({ page: 1, sort: "-periodTo" });
  if (settlements.isPending) return <PageSkeleton rows={2} />;
  if (settlements.isError)
    return <ErrorState error={settlements.error} onRetry={() => void settlements.refetch()} />;
  const rows = settlements.data.data.slice(0, RECENT_SETTLEMENTS);
  if (rows.length === 0)
    return (
      <EmptyState
        icon={Handshake}
        title="No settlements yet"
        description="Each period's share of the gross profit, less the charges, shows here once the business approves it."
      />
    );
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {rows.map((settlement) => (
        <li key={settlement.id}>
          <Link
            href={`${SETTLEMENTS}/${settlement.id}`}
            className="flex flex-col gap-1 px-4 py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:flex-row sm:items-center sm:gap-4"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-mono break-all">{settlement.number}</span>
              <span className="text-xs text-muted-foreground">
                {settlement.investorStore.branch.name} · {periodText(settlement)}
              </span>
            </span>
            <Net netPaisa={settlement.netPaisa} forInvestor />
            <SettlementStatusBadge settlement={settlement} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** FRN-05: the investor's home — the account, the stores and the latest settlements. */
export function InvestorHome() {
  const overview = useInvestorOverview();
  const today = businessToday();
  if (overview.isPending) return <PageSkeleton rows={4} />;
  if (overview.isError)
    return <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />;
  const { investor, stores } = overview.data;
  return (
    <>
      <Title
        title="Overview"
        description="Your stores with the business, your account and your settlements."
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your account</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-2xl font-semibold">
            <Balance balancePaisa={investor.balancePaisa} forInvestor />
          </span>
          <Button asChild variant="outline">
            <Link href={ACCOUNT}>
              <BookText aria-hidden />
              Account statement
            </Link>
          </Button>
        </CardContent>
      </Card>
      <section className="flex flex-col gap-3" aria-labelledby="investor-stores">
        <h2 id="investor-stores" className="text-lg font-semibold">
          Your stores
        </h2>
        {stores.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No store agreements"
            description="A store shows here once the business signs an agreement with you."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {stores.map((store) => (
              <StoreCard key={store.id} store={store} today={today} />
            ))}
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="investor-settlements">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="investor-settlements" className="text-lg font-semibold">
            Latest settlements
          </h2>
          <Link href={SETTLEMENTS} className="text-sm underline-offset-2 hover:underline">
            All settlements
          </Link>
        </div>
        <RecentSettlements />
      </section>
    </>
  );
}

// Store profit and loss ---------------------------------------------------------------------------

/** The day filter of a portal report, in the address like the back office's. */
function PortalDates({
  period,
  set,
}: {
  period: { from: string; to: string };
  set: (patch: Record<string, string | null>) => void;
}) {
  return (
    <DateFilter
      from={period.from}
      to={period.to}
      onChange={(range) => set({ from: range.from || null, to: range.to || null })}
    />
  );
}

/** FRN-02 on the portal: one store's profit and loss to gross margin for any dates of the agreement. */
export function InvestorPortalStore({ id }: { id: string }) {
  const storeQuery = usePortalStore(id);
  const { period, set } = useInvestorPeriod();
  const viewer = usePortalViewer();
  const store = storeQuery.data;
  const range = store && period.from && period.to ? pnlRange(store, period.from, period.to) : null;
  const pnl = usePortalStorePnl(id, range);
  const outside = Boolean(store) && range === null;
  const data = pnl.data;
  return (
    <ReportLayout<PnlRow>
      title={store ? `Profit and loss: ${store.branch.name}` : "Profit and loss"}
      description={
        store
          ? `Agreement ${store.agreementRef}, ${agreementPeriodText(store)}, at ${shareText(store)}. Down to gross margin from the store's books: sales less returns, less the cost of what was sold, plus supplier rebates. Your share of a month at a loss is nothing.`
          : "Down to gross margin from the store's books."
      }
      breadcrumbs={[
        { label: "Overview", href: INVESTOR_HOME },
        { label: store?.branch.name ?? "Store" },
      ]}
      filters={<PortalDates period={period} set={set} />}
      notice={pnlNotice(store, data, period.from, period.to)}
      figures={
        data
          ? [
              { label: "Net sales", value: <Money value={paisa(data.totals.netSalesPaisa)} /> },
              {
                label: "Gross profit",
                value: <Money value={paisa(data.totals.grossProfitPaisa)} />,
                tone: data.totals.grossProfitPaisa < 0 ? "negative" : "default",
              },
              {
                label: "Your share",
                value: <Money value={paisa(data.totals.investorSharePaisa)} />,
                hint: store ? shareText(store) : undefined,
              },
              {
                label: "Charged to you",
                value: <Money value={paisa(data.totals.chargesPaisa)} />,
              },
            ]
          : []
      }
      columns={pnlColumns(data?.totals)}
      rows={outside ? [] : data?.months}
      rowKey={(row) => row.month}
      loading={storeQuery.isPending || (!outside && pnl.isPending)}
      error={storeQuery.error ?? pnl.error}
      onRetry={() => void (storeQuery.error ? storeQuery.refetch() : pnl.refetch())}
      empty={{ title: "No months to show", description: "Choose dates inside the agreement." }}
      exportName={`store-pnl-${store?.branch.code ?? id}-${period.from}-${period.to}`}
      period={data ? rangeText(data.from, data.to) : rangeText(period.from, period.to)}
      scope={store ? `${store.branch.name} · ${store.investor.name}` : "Store"}
      viewer={viewer}
    />
  );
}

// Settlements -------------------------------------------------------------------------------------

const settlementColumns: readonly Column<InvestorSettlementDto>[] = [
  {
    header: "Settlement",
    cell: (settlement) => <span className="font-mono">{settlement.number}</span>,
  },
  { header: "Store", cell: (settlement) => settlement.investorStore.branch.name },
  {
    header: "Period",
    cell: (settlement) => <span className="whitespace-nowrap">{periodText(settlement)}</span>,
  },
  {
    header: "Your share",
    align: "right",
    cell: (settlement) => <Money value={paisa(settlement.sharePaisa)} />,
  },
  {
    header: "Charges",
    align: "right",
    cell: (settlement) => <Money value={paisa(settlement.chargesPaisa)} />,
  },
  {
    header: "Net",
    align: "right",
    cell: (settlement) => <Net netPaisa={settlement.netPaisa} forInvestor />,
  },
  { header: "Status", cell: (settlement) => <SettlementStatusBadge settlement={settlement} /> },
];

/** A filter of the investor's own stores, from the overview. */
function StoreFilter({ value, onChange }: { value: string; onChange: (storeId: string) => void }) {
  const overview = useInvestorOverview();
  const stores = overview.data?.stores ?? [];
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="portal-store">Store</Label>
      <div className="w-56">
        <SelectControl
          id="portal-store"
          value={value}
          onChange={onChange}
          options={stores.map((store) => ({ value: store.id, label: store.branch.name }))}
          placeholder="Every store"
          noneLabel="Every store"
        />
      </div>
    </div>
  );
}

/** FRN-03 on the portal: the investor's approved and paid settlements, the latest period first. */
export function InvestorPortalSettlements() {
  const [page, setPage] = useState(1);
  const [storeId, setStoreId] = useState("");
  const [status, setStatus] = useState("");
  const query = usePortalSettlements({
    page,
    sort: "-periodTo",
    ...(storeId ? { investorStoreId: storeId } : {}),
    ...(status ? { status } : {}),
  });
  return (
    <>
      <Title
        title="Settlements"
        description="Your share of each store's gross profit for a period, less what you were charged, once the business approves it."
      />
      <div className="flex flex-wrap items-end gap-3">
        <StoreFilter
          value={storeId}
          onChange={(next) => {
            setStoreId(next);
            setPage(1);
          }}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="portal-status">Status</Label>
          <div className="w-48">
            <SelectControl
              id="portal-status"
              value={status}
              onChange={(next) => {
                setStatus(next);
                setPage(1);
              }}
              options={PORTAL_SETTLEMENT_STATUSES.map((value) => ({
                value,
                label: INVESTOR_SETTLEMENT_STATUS_LABELS[value],
              }))}
              placeholder="Any status"
              noneLabel="Any status"
            />
          </div>
        </div>
      </div>
      <PortalList
        caption="Settlements"
        query={query}
        page={page}
        onPage={setPage}
        columns={settlementColumns}
        href={(settlement) => `${SETTLEMENTS}/${settlement.id}`}
        card={(settlement) => (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-mono break-all">{settlement.number}</span>
              <span className="shrink-0">
                <SettlementStatusBadge settlement={settlement} />
              </span>
            </span>
            <span className="text-sm">{settlement.investorStore.branch.name}</span>
            <span className="text-sm text-muted-foreground">{periodText(settlement)}</span>
            <Net netPaisa={settlement.netPaisa} forInvestor />
          </>
        )}
        empty={{
          icon: Handshake,
          title: storeId || status ? "No settlements match" : "No settlements yet",
          description:
            storeId || status
              ? "Try another store or status."
              : "Each period's share shows here once the business approves it.",
        }}
      />
    </>
  );
}

function PortalSettlementDocument({ settlement }: { settlement: InvestorSettlementDetailDto }) {
  const pdf = useMutation({
    mutationFn: () => downloadPortalStatement(settlement),
    onSuccess: ({ blob, fileName }) => saveBlob(fileName, blob),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <>
      <Title
        title={`Settlement ${settlement.number}`}
        back={{ href: SETTLEMENTS, label: "Settlements" }}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <SettlementStatusBadge settlement={settlement} />
        <span>
          <span className="text-muted-foreground">Store: </span>
          <Link
            href={`${STORES}/${settlement.investorStore.id}`}
            className="underline-offset-2 hover:underline"
          >
            {settlement.investorStore.branch.name}
          </Link>
        </span>
        <span>
          <span className="text-muted-foreground">Period: </span>
          {periodText(settlement)}
        </span>
        <Net netPaisa={settlement.netPaisa} forInvestor />
        <Button
          variant="outline"
          size="sm"
          className="sm:ml-auto"
          disabled={pdf.isPending}
          aria-busy={pdf.isPending}
          onClick={() => pdf.mutate()}
        >
          <Download aria-hidden />
          {pdf.isPending ? "Preparing the statement…" : "Statement PDF"}
        </Button>
      </div>
      <Calculation settlement={settlement} ownDraft={false} />
      <section className="flex flex-col gap-3" aria-labelledby="settlement-charges">
        <h2 id="settlement-charges" className="text-lg font-semibold">
          Charges ({settlement.charges.length})
        </h2>
        <Card>
          <CardContent className="p-0">
            <SettlementCharges settlement={settlement} linkCharges={false} />
          </CardContent>
        </Card>
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="settlement-payment">
        <h2 id="settlement-payment" className="text-lg font-semibold">
          Payment
        </h2>
        <SettlementPayment settlement={settlement} forInvestor />
      </section>
    </>
  );
}

export function InvestorPortalSettlement({ id }: { id: string }) {
  const settlement = usePortalSettlement(id);
  if (settlement.isPending) return <PageSkeleton rows={5} />;
  if (settlement.isError)
    return <ErrorState error={settlement.error} onRetry={() => void settlement.refetch()} />;
  return <PortalSettlementDocument settlement={settlement.data} />;
}

// Charges -----------------------------------------------------------------------------------------

const chargeColumns: readonly Column<InvestorChargeDto>[] = [
  {
    header: "Date",
    cell: (charge) => <span className="whitespace-nowrap">{formatDate(charge.chargedOn)}</span>,
  },
  {
    header: "Charge",
    cell: (charge) => (
      <span className="flex flex-col">
        <span className="font-medium">{INVESTOR_CHARGE_KIND_LABELS[charge.kind]}</span>
        <span className="text-xs text-muted-foreground">{charge.description}</span>
      </span>
    ),
  },
  { header: "Store", cell: (charge) => charge.investorStore.branch.name },
  {
    header: "Amount",
    align: "right",
    cell: (charge) => <Money value={paisa(charge.amountPaisa)} />,
  },
  { header: "State", cell: (charge) => <ChargeStateBadge charge={charge} /> },
];

const KIND_OPTIONS = INVESTOR_CHARGE_KINDS.map((kind) => ({
  value: kind,
  label: INVESTOR_CHARGE_KIND_LABELS[kind],
}));

/** FRN-04 on the portal: rent, electricity, maintenance and other charges to the investor. */
export function InvestorPortalCharges() {
  const [page, setPage] = useState(1);
  const [storeId, setStoreId] = useState("");
  const [kind, setKind] = useState("");
  const query = usePortalCharges({
    page,
    sort: "-chargedOn",
    ...(storeId ? { investorStoreId: storeId } : {}),
    ...(kind ? { kind } : {}),
  });
  return (
    <>
      <Title
        title="Charges"
        description="What the business charged to your account for your stores. Each is set against your share at the next settlement; a cancelled one is credited back."
      />
      <div className="flex flex-wrap items-end gap-3">
        <StoreFilter
          value={storeId}
          onChange={(next) => {
            setStoreId(next);
            setPage(1);
          }}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="portal-kind">Kind</Label>
          <div className="w-48">
            <SelectControl
              id="portal-kind"
              value={kind}
              onChange={(next) => {
                setKind(next);
                setPage(1);
              }}
              options={KIND_OPTIONS}
              placeholder="Any kind"
              noneLabel="Any kind"
            />
          </div>
        </div>
      </div>
      <PortalList
        caption="Charges"
        query={query}
        page={page}
        onPage={setPage}
        columns={chargeColumns}
        href={(charge) => (charge.settlementId ? `${SETTLEMENTS}/${charge.settlementId}` : null)}
        card={(charge) => (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="font-medium">{INVESTOR_CHARGE_KIND_LABELS[charge.kind]}</span>
              <span className="shrink-0">
                <ChargeStateBadge charge={charge} />
              </span>
            </span>
            <span className="text-sm text-muted-foreground">{charge.description}</span>
            <span className="text-sm">
              {formatDate(charge.chargedOn)} · {charge.investorStore.branch.name}
            </span>
            <Money value={paisa(charge.amountPaisa)} />
          </>
        )}
        empty={{
          icon: ReceiptText,
          title: storeId || kind ? "No charges match" : "No charges",
          description:
            storeId || kind
              ? "Try another store or kind."
              : "Rent, electricity and maintenance charged to you show here.",
        }}
      />
    </>
  );
}

// Account -----------------------------------------------------------------------------------------

const PORTAL_STATEMENT_COLUMNS = statementColumns(true);

/** FRN-04 on the portal: the investor's account for a period — opening, each entry, closing. */
export function InvestorPortalAccount() {
  const { period, set } = useInvestorPeriod();
  const viewer = usePortalViewer();
  const valid = Boolean(period.from && period.to && period.from <= period.to);
  const ledger = usePortalLedger({ from: period.from, to: period.to }, valid);
  const data = ledger.data;
  const totals = data ? ledgerTotals(data.entries) : null;
  return (
    <ReportLayout<InvestorLedgerEntryDto>
      title="Account statement"
      description="Your account with the business. Charges lower what the business owes you; profit shares raise it; payments settle it. The balance after each entry is shown."
      breadcrumbs={[{ label: "Overview", href: INVESTOR_HOME }, { label: "Account" }]}
      filters={<PortalDates period={period} set={set} />}
      figures={
        data && totals
          ? [
              {
                label: "Opening",
                value: <Balance balancePaisa={data.openingPaisa} forInvestor />,
              },
              { label: "Charged", value: <Money value={totals.charged} /> },
              { label: "Credited", value: <Money value={totals.credited} /> },
              {
                label: "Closing",
                value: <Balance balancePaisa={data.closingPaisa} forInvestor />,
              },
            ]
          : []
      }
      columns={PORTAL_STATEMENT_COLUMNS}
      rows={data?.entries}
      rowKey={(entry) => entry.id}
      loading={valid && ledger.isPending}
      error={ledger.error}
      onRetry={() => void ledger.refetch()}
      empty={{
        title: valid ? "Nothing on the account in these days" : "Choose the dates",
        description: valid
          ? "Charges, profit shares and payments in the period show here. Try other dates."
          : "Choose a start and an end date, the start first.",
      }}
      exportName={`account-statement-${period.from}-${period.to}`}
      period={rangeText(period.from, period.to)}
      scope={data ? `${data.investor.code} · ${data.investor.name}` : "Your account"}
      viewer={viewer}
    />
  );
}
