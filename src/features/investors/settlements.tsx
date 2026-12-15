"use client";

import {
  formatTakaPlain,
  INVESTOR_CHARGE_KIND_LABELS,
  INVESTOR_PAYMENT_METHOD_LABELS,
  INVESTOR_PAYMENT_METHODS,
  INVESTOR_SETTLEMENT_STATUS_LABELS,
  INVESTOR_SETTLEMENT_STATUSES,
  paisa,
  uuidv7,
  type InvestorPaymentMethod,
  type InvestorSettlementDetailDto,
  type InvestorSettlementDto,
  type InvestorStoreDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CheckCheck, FileDown, Handshake, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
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
import { cashAccountLabel, useCashAccounts } from "@/features/cash/api";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";
import {
  EVERY_BRANCH,
  investorKeys,
  useInvestorMutation,
  useInvestorSettlement,
  useStoreSettlements,
} from "./api";
import { AgreementSelect, businessToday, ChargeStateBadge, useAgreements } from "./investor-ui";
import { INVESTOR_CHARGES, INVESTOR_SETTLEMENTS, INVESTOR_STORES, INVESTORS } from "./nav";
import {
  approvalState,
  approvedOnOf,
  calculationLines,
  canCancel,
  carriedLoss,
  cancelProblems,
  canPay,
  defaultPeriodTo,
  draftBody,
  draftProblems,
  emptyPayment,
  lastClosedDay,
  netView,
  nextPeriodFrom,
  nothingToSettle,
  openDraft,
  paymentAccounts,
  paymentBody,
  paymentProblems,
  SETTLEMENT_STATUS_TONES,
  type DraftForm,
  type PaymentForm,
} from "./settlement-model";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

/**
 * FRN-03 (D-221): the periodic gross-profit share settlement of an investor store — drafted by
 * one person, approved by another (which posts the share and locks the charges), then paid to the
 * investor or received from them. Losses and margin posted late are carried to the next one.
 */

const TAB_ROWS = 100;

export const periodText = (settlement: Pick<InvestorSettlementDto, "periodFrom" | "periodTo">) =>
  `${formatDate(settlement.periodFrom)} – ${formatDate(settlement.periodTo)}`;

export function SettlementStatusBadge({
  settlement,
}: {
  settlement: Pick<InvestorSettlementDto, "status">;
}) {
  return (
    <Badge tone={SETTLEMENT_STATUS_TONES[settlement.status]}>
      {INVESTOR_SETTLEMENT_STATUS_LABELS[settlement.status]}
    </Badge>
  );
}

/** What the net means: who pays whom. */
export function Net({
  netPaisa,
  forInvestor = false,
}: {
  netPaisa: number;
  /** In the investor's own words, on their portal. */
  forInvestor?: boolean;
}) {
  const view = netView(netPaisa, forInvestor);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-1">
      <span className="text-xs text-muted-foreground">{view.label}</span>
      <Money value={view.amount} />
    </span>
  );
}

// List --------------------------------------------------------------------------------------------

const columns: ColumnDef<InvestorSettlementDto>[] = [
  {
    id: "number",
    header: "Settlement",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span className="font-mono whitespace-nowrap">{row.original.number}</span>
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {periodText(row.original)}
        </span>
      </span>
    ),
    meta: {
      label: "Settlement",
      csv: (settlement) =>
        `${settlement.number} (${settlement.periodFrom} – ${settlement.periodTo})`,
    },
  },
  {
    id: "periodTo",
    header: "Investor and store",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{row.original.investorStore.investor.name}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.investorStore.branch.name}
        </span>
      </span>
    ),
    meta: {
      label: "Investor and store",
      sortField: "periodTo",
      csv: (settlement) =>
        `${settlement.investorStore.investor.name} · ${settlement.investorStore.branch.name}`,
    },
  },
  {
    id: "share",
    header: "Share",
    cell: ({ row }) => <Money value={paisa(row.original.sharePaisa)} />,
    meta: {
      label: "Share",
      align: "right",
      lowPriority: true,
      csv: (settlement) => formatTakaPlain(paisa(settlement.sharePaisa)),
    },
  },
  {
    id: "charges",
    header: "Charges",
    cell: ({ row }) => <Money value={paisa(row.original.chargesPaisa)} />,
    meta: {
      label: "Charges",
      align: "right",
      lowPriority: true,
      csv: (settlement) => formatTakaPlain(paisa(settlement.chargesPaisa)),
    },
  },
  {
    id: "net",
    header: "Net",
    cell: ({ row }) => <Net netPaisa={row.original.netPaisa} />,
    meta: {
      label: "Net (+ paid to the investor)",
      align: "right",
      csv: (settlement) => formatTakaPlain(paisa(settlement.netPaisa)),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <SettlementStatusBadge settlement={row.original} />,
    meta: {
      label: "Status",
      csv: (settlement) => INVESTOR_SETTLEMENT_STATUS_LABELS[settlement.status],
    },
  },
];

function DraftButton({ onClick }: { onClick: () => void }) {
  const { can } = useSession();
  if (!can("investor.settle")) return null;
  return (
    <Button onClick={onClick}>
      <Plus aria-hidden />
      Draft a settlement
    </Button>
  );
}

/** FRN-03: every settlement, the latest period first. */
export function InvestorSettlementsList() {
  const router = useRouter();
  const [drafting, setDrafting] = useState(false);
  const screen = useListScreen<InvestorSettlementDto>({
    screen: "franchise.settlements",
    path: "/investor-settlements",
    queryKey: (query) => [...investorKeys.settlements, "list", query],
    sort: "-periodTo",
    sortFields: ["periodTo", "createdAt"],
    filters: { status: "" },
  });
  const { state, update } = screen;
  const add = <DraftButton onClick={() => setDrafting(true)} />;
  return (
    <>
      <PageHeader
        title="Settlements"
        description="The investor's share of each store's gross profit for a period, less the charges, approved by a second person and then paid to the investor or received from them."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(settlement) => settlement.id}
        onOpen={(settlement) => router.push(`${INVESTOR_SETTLEMENTS}/${settlement.id}`)}
        caption="Settlements"
        exportName="investor-settlements"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...INVESTOR_SETTLEMENT_STATUSES.map((status) => ({
                    value: status,
                    label: INVESTOR_SETTLEMENT_STATUS_LABELS[status],
                  })),
                ],
                onChange: (status) => update({ status }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(settlement) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-mono break-all">{settlement.number}</span>
              <span className="shrink-0">
                <SettlementStatusBadge settlement={settlement} />
              </span>
            </div>
            <span className="text-sm">
              {settlement.investorStore.investor.name} · {settlement.investorStore.branch.name}
            </span>
            <span className="text-sm text-muted-foreground">{periodText(settlement)}</span>
            <Net netPaisa={settlement.netPaisa} />
          </div>
        )}
        empty={
          <EmptyState
            icon={Handshake}
            title={screen.filtered ? "No settlements match" : "No settlements yet"}
            description={
              screen.filtered
                ? "Try another status, or show every settlement."
                : "Draft a settlement for a store when a period closes, usually each month."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
      <Dialog open={drafting} onOpenChange={setDrafting}>
        <DialogContent className="sm:max-w-lg">
          {drafting ? (
            <DraftDialog
              onDone={(created) => {
                setDrafting(false);
                if (created) router.push(`${INVESTOR_SETTLEMENTS}/${created.id}`);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** One investor's or one agreement's settlements, for a tab on its page. */
export function SettlementsTable({ query }: { query: Record<string, string> }) {
  const full = { ...query, pageSize: String(TAB_ROWS) };
  const settlements = useQuery({
    queryKey: [...investorKeys.settlements, "tab", full],
    queryFn: () =>
      api.list<InvestorSettlementDto>("/investor-settlements", { ...EVERY_BRANCH, query: full }),
  });
  if (settlements.isPending) return <PageSkeleton />;
  if (settlements.error)
    return <ErrorState error={settlements.error} onRetry={() => void settlements.refetch()} />;
  const rows = settlements.data.data;
  if (rows.length === 0)
    return (
      <EmptyState
        icon={Handshake}
        title="No settlements"
        description="Each settlement shares a period's gross profit, less the charges, once a second person approves it."
      />
    );
  return (
    <Table aria-label="Settlements">
      <TableHeader>
        <TableRow>
          <TableHead>Settlement</TableHead>
          <TableHead>Period</TableHead>
          <TableHead className="text-right">Net</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((settlement) => (
          <TableRow key={settlement.id}>
            <TableCell>
              <Link
                href={`${INVESTOR_SETTLEMENTS}/${settlement.id}`}
                className="font-mono hover:underline"
              >
                {settlement.number}
              </Link>
              <span className="block text-xs text-muted-foreground">
                {settlement.investorStore.branch.name}
              </span>
            </TableCell>
            <TableCell className="whitespace-nowrap">{periodText(settlement)}</TableCell>
            <TableCell className="text-right">
              <Net netPaisa={settlement.netPaisa} />
            </TableCell>
            <TableCell>
              <SettlementStatusBadge settlement={settlement} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// Draft -------------------------------------------------------------------------------------------

/**
 * A new draft. On an agreement's page the agreement is given; on an investor's page the
 * investor's agreements are offered; on the list, every one. The period starts the day after the
 * last settlement; only its last day is chosen.
 */
export function DraftDialog({
  store,
  investorId = null,
  onDone,
}: {
  store?: InvestorStoreDto;
  investorId?: string | null;
  onDone: (settlement: InvestorSettlementDto | null) => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Draft a settlement</DialogTitle>
        <DialogDescription>
          The figures are worked out now and again at approval, so a draft never pays on old
          numbers. Another person with the right to settle approves it.
        </DialogDescription>
      </DialogHeader>
      {store ? (
        <DraftForStore store={store} onDone={onDone} />
      ) : (
        <ChooseAndDraft investorId={investorId} onDone={onDone} />
      )}
    </div>
  );
}

function ChooseAndDraft({
  investorId,
  onDone,
}: {
  investorId: string | null;
  onDone: (settlement: InvestorSettlementDto | null) => void;
}) {
  const today = businessToday();
  const agreements = useAgreements(investorId);
  const [storeId, setStoreId] = useState("");
  const stores = agreements.data ?? [];
  const store = stores.find((entry) => entry.id === storeId) ?? null;
  return (
    <>
      <Field id="settle-store" label="Investor store" required>
        {agreements.isPending ? (
          <Input id="settle-store" disabled value="Loading the agreements…" readOnly />
        ) : (
          <AgreementSelect
            id="settle-store"
            stores={stores}
            value={storeId}
            onChange={setStoreId}
            today={today}
          />
        )}
      </Field>
      {agreements.error ? <FormError message={errorMessage(agreements.error)} /> : null}
      {store ? (
        <DraftForStore key={store.id} store={store} onDone={onDone} />
      ) : (
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onDone(null)}>
            Cancel
          </Button>
        </DialogFooter>
      )}
    </>
  );
}

function DraftForStore({
  store,
  onDone,
}: {
  store: InvestorStoreDto;
  onDone: (settlement: InvestorSettlementDto | null) => void;
}) {
  const today = businessToday();
  const settlements = useStoreSettlements(store.id);
  if (settlements.isPending) return <PageSkeleton />;
  if (settlements.error)
    return <ErrorState error={settlements.error} onRetry={() => void settlements.refetch()} />;
  return <DraftForm store={store} settlements={settlements.data} today={today} onDone={onDone} />;
}

function DraftForm({
  store,
  settlements,
  today,
  onDone,
}: {
  store: InvestorStoreDto;
  settlements: readonly InvestorSettlementDto[];
  today: string;
  onDone: (settlement: InvestorSettlementDto | null) => void;
}) {
  const [form, setForm] = useState<DraftForm>({ storeId: store.id, periodTo: "", note: "" });
  const mutation = useInvestorMutation<InvestorSettlementDto>();
  const [id, setId] = useState(uuidv7);
  const [tried, setTried] = useState(false);
  const from = nextPeriodFrom(store, settlements);
  const lastClosed = lastClosedDay(store, today);
  const periodTo = form.periodTo || defaultPeriodTo(store, from, today);
  const filled = { ...form, periodTo };
  const all = draftProblems(filled, store, from, today);
  const problems = tried ? all : {};
  const draft = openDraft(settlements);
  const cancel = (
    <Button type="button" variant="outline" onClick={() => onDone(null)}>
      Cancel
    </Button>
  );
  if (draft)
    return (
      <>
        <Alert tone="info" title={`${draft.number} is waiting for approval`}>
          A store has one draft at a time.{" "}
          <Link href={`${INVESTOR_SETTLEMENTS}/${draft.id}`} className="underline">
            Open the draft
          </Link>
        </Alert>
        <DialogFooter>{cancel}</DialogFooter>
      </>
    );
  if (nothingToSettle(from, lastClosed))
    return (
      <>
        <Alert tone="info" title="Nothing to settle yet">
          The next period starts on {formatDate(from)}. A settlement covers closed days only.
        </Alert>
        <DialogFooter>{cancel}</DialogFooter>
      </>
    );
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(all).length > 0) return;
        mutation.mutate(
          { method: "post", path: "/investor-settlements", body: draftBody(id, filled) },
          {
            onSuccess: (settlement) => {
              toast.success(`Settlement ${settlement.number} drafted`);
              onDone(settlement);
            },
            onError: () => setId(uuidv7()),
          },
        );
      }}
    >
      <p className="text-sm">
        {store.branch.name} · {store.investor.name}: from{" "}
        <span className="font-medium">{formatDate(from)}</span>, the day after the last settlement,
        at {formatPercent(store.profitShareBp)} of gross profit.
      </p>
      <Field
        id="settle-to"
        label="Up to and including"
        required
        hint={`Closed days only: ${formatDate(lastClosed)} at the latest.`}
        error={problems.periodTo}
      >
        <Input
          id="settle-to"
          type="date"
          value={periodTo}
          min={from}
          max={lastClosed}
          onChange={(event) => setForm({ ...filled, periodTo: event.target.value })}
          aria-invalid={Boolean(problems.periodTo)}
        />
      </Field>
      <Field id="settle-note" label="Note" error={problems.note}>
        <Textarea
          id="settle-note"
          rows={2}
          value={form.note}
          onChange={(event) => setForm({ ...filled, note: event.target.value })}
          aria-invalid={Boolean(problems.note)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        {cancel}
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Working it out…" : "Draft the settlement"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// Settlement page ---------------------------------------------------------------------------------

export function InvestorSettlementPage({ id }: { id: string }) {
  const query = useInvestorSettlement(id);
  if (!query.data)
    return (
      <>
        <PageHeader
          title="Settlement"
          breadcrumbs={[{ label: "Settlements", href: INVESTOR_SETTLEMENTS }]}
        />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <SettlementDocument settlement={query.data} />;
}

type SettlementDialog = "approve" | "cancel" | "pay" | null;

function SettlementDocument({ settlement }: { settlement: InvestorSettlementDetailDto }) {
  const { can, me } = useSession();
  const [dialog, setDialog] = useState<SettlementDialog>(null);
  const [downloading, setDownloading] = useState(false);
  const close = () => setDialog(null);
  const settle = can("investor.settle");
  const approval = approvalState(settlement, me.user.id);
  const net = netView(settlement.netPaisa);
  const store = settlement.investorStore;
  const pdf = async () => {
    setDownloading(true);
    try {
      const { blob, fileName } = await api.download(
        `/investor-settlements/${settlement.id}/statement.pdf`,
        `settlement-${settlement.number}.pdf`,
        EVERY_BRANCH,
      );
      saveBlob(fileName, blob);
    } catch (failure: unknown) {
      toast.error(errorMessage(failure));
    } finally {
      setDownloading(false);
    }
  };
  const approve =
    settle && approval === "approve" ? (
      <Button onClick={() => setDialog("approve")}>
        <CheckCheck aria-hidden />
        Approve
      </Button>
    ) : undefined;
  const pay =
    settle && canPay(settlement) ? (
      <Button onClick={() => setDialog("pay")}>
        <Wallet aria-hidden />
        {net.direction === "to_investor" ? "Record payment" : "Record receipt"}
      </Button>
    ) : undefined;
  return (
    <>
      <DocumentPage
        title={`Settlement ${settlement.number}`}
        breadcrumbs={[
          { label: "Settlements", href: INVESTOR_SETTLEMENTS },
          { label: settlement.number },
        ]}
        status={<SettlementStatusBadge settlement={settlement} />}
        facts={[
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
          { label: "Period", value: periodText(settlement) },
          { label: "Net", value: <Net netPaisa={settlement.netPaisa} /> },
        ]}
        primaryAction={approve ?? pay}
        actions={[
          {
            label: downloading ? "Preparing the statement…" : "Statement PDF",
            icon: FileDown,
            onSelect: () => void pdf(),
          },
          ...(settle && canCancel(settlement)
            ? [{ label: "Cancel the settlement", icon: Ban, onSelect: () => setDialog("cancel") }]
            : []),
        ]}
        tabs={[
          {
            value: "calculation",
            label: "Calculation",
            content: <Calculation settlement={settlement} ownDraft={approval === "own_draft"} />,
          },
          {
            value: "charges",
            label: `Charges (${settlement.charges.length})`,
            content: <SettlementCharges settlement={settlement} />,
          },
          {
            value: "payment",
            label: "Payment",
            content: <SettlementPayment settlement={settlement} />,
          },
        ]}
        timeline={{ entityType: "investor_settlement", entityId: settlement.id }}
      />
      <Dialog open={dialog !== null} onOpenChange={(next) => (next ? undefined : close())}>
        <DialogContent className="sm:max-w-lg">
          {dialog === "approve" ? <ApproveDialog settlement={settlement} onDone={close} /> : null}
          {dialog === "cancel" ? <CancelDialog settlement={settlement} onDone={close} /> : null}
          {dialog === "pay" ? <PayDialog settlement={settlement} onDone={close} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Calculation({
  settlement,
  ownDraft,
}: {
  settlement: InvestorSettlementDetailDto;
  ownDraft: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      {settlement.status === "draft" ? (
        <Alert tone="info" title="Draft: the figures are worked out again at approval">
          {ownDraft
            ? "You drafted it, so another person with the right to settle approves it."
            : "Approving posts the investor's share and locks the charges into this settlement."}
        </Alert>
      ) : null}
      {settlement.status === "cancelled" ? (
        <Alert
          tone="info"
          title={`Cancelled ${settlement.cancelledAt ? formatDateTime(settlement.cancelledAt) : ""}`}
        >
          {settlement.cancelReason ?? "No reason given."} Its charges go to the next settlement.
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>
            {settlement.investorStore.branch.name}, {periodText(settlement)}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Table aria-label="Calculation">
            <TableBody>
              {calculationLines(settlement).map((line) => (
                <TableRow key={line.key}>
                  <TableCell className={cn(line.total && "font-semibold")}>
                    {line.key === "share"
                      ? `${line.label} (${formatPercent(settlement.profitShareBp)})`
                      : line.label}
                  </TableCell>
                  <TableCell className={cn("text-right", line.total && "font-semibold")}>
                    <Money value={paisa(line.amount)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {settlement.lossCarriedPaisa !== 0 ? (
        <Alert tone="warning" title="A loss is carried to the next settlement">
          A loss of <Money value={carriedLoss(settlement)} /> is set against the next period&apos;s
          profit. The investor&apos;s share of a loss is nothing.
        </Alert>
      ) : null}
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Drafted</dt>
          <dd>
            {settlement.createdBy.name}, {formatDateTime(settlement.createdAt)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Approved</dt>
          <dd>
            {settlement.approvedBy && settlement.approvedAt
              ? `${settlement.approvedBy.name}, ${formatDateTime(settlement.approvedAt)}`
              : "Not yet"}
          </dd>
        </div>
      </dl>
      {settlement.note ? <p className="text-sm whitespace-pre-line">{settlement.note}</p> : null}
    </div>
  );
}

export function SettlementCharges({
  settlement,
  linkCharges = true,
}: {
  settlement: InvestorSettlementDetailDto;
  /** Staff open each charge; the investor portal has no charge pages. */
  linkCharges?: boolean;
}) {
  if (settlement.charges.length === 0)
    return (
      <EmptyState
        icon={Handshake}
        title="No charges"
        description="No rent, electricity or maintenance was charged to the investor up to the end of this period."
      />
    );
  return (
    <Table aria-label="Charges in this settlement">
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Charge</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>State</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {settlement.charges.map((charge) => (
          <TableRow key={charge.id}>
            <TableCell className="whitespace-nowrap">{formatDate(charge.chargedOn)}</TableCell>
            <TableCell>
              {linkCharges ? (
                <Link
                  href={`${INVESTOR_CHARGES}/${charge.id}`}
                  className="font-medium hover:underline"
                >
                  {INVESTOR_CHARGE_KIND_LABELS[charge.kind]}
                </Link>
              ) : (
                <span className="font-medium">{INVESTOR_CHARGE_KIND_LABELS[charge.kind]}</span>
              )}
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

/** Which way the money went, in the words of who is reading. */
const PAYMENT_TITLES = {
  staff: { to_investor: "Paid to the investor", from_investor: "Received from the investor" },
  investor: { to_investor: "Paid to you", from_investor: "Received from you" },
} as const;

/** Why there is no payment yet, in the words of who is reading. */
function noPaymentText(status: InvestorSettlementDetailDto["status"], forInvestor: boolean) {
  if (status === "paid")
    return "The share and the charges came to the same amount, so it settled at approval.";
  if (forInvestor) return "The business records the payment or receipt here once it is made.";
  return "Once approved, record the bank transfer, wallet payment or cash from the safe here.";
}

export function SettlementPayment({
  settlement,
  forInvestor = false,
}: {
  settlement: InvestorSettlementDetailDto;
  forInvestor?: boolean;
}) {
  const payment = settlement.payment;
  if (!payment)
    return (
      <EmptyState
        icon={Wallet}
        title={settlement.status === "paid" ? "Nothing to pay" : "Not paid yet"}
        description={noPaymentText(settlement.status, forInvestor)}
      />
    );
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {PAYMENT_TITLES[forInvestor ? "investor" : "staff"][payment.direction]}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Amount</dt>
            <dd>
              <Money value={paisa(payment.amountPaisa)} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Date</dt>
            <dd>{formatDate(payment.paidOn)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">How</dt>
            <dd>
              {INVESTOR_PAYMENT_METHOD_LABELS[payment.method]}, {payment.cashAccount.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Reference</dt>
            <dd className="break-all">{payment.reference}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Recorded by</dt>
            <dd>{payment.paidBy.name}</dd>
          </div>
          {payment.note ? (
            <div>
              <dt className="text-xs text-muted-foreground">Note</dt>
              <dd className="whitespace-pre-line">{payment.note}</dd>
            </div>
          ) : null}
        </dl>
      </CardContent>
    </Card>
  );
}

// Dialogs -----------------------------------------------------------------------------------------

function ApproveDialog({
  settlement,
  onDone,
}: {
  settlement: InvestorSettlementDetailDto;
  onDone: () => void;
}) {
  const mutation = useInvestorMutation<InvestorSettlementDetailDto>();
  const [note, setNote] = useState("");
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            method: "post",
            path: `/investor-settlements/${settlement.id}/approve`,
            body: { note: note.trim() || null },
          },
          {
            onSuccess: (approved) => {
              toast.success(
                approved.status === "paid"
                  ? `Settlement ${approved.number} approved and settled`
                  : `Settlement ${approved.number} approved`,
              );
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Approve the settlement</DialogTitle>
        <DialogDescription>
          The figures are worked out again now. The investor&apos;s share is posted to their account
          and the charges are locked into this settlement.
        </DialogDescription>
      </DialogHeader>
      <Field id="approve-note" label="Note">
        <Textarea
          id="approve-note"
          rows={2}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Not now
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Approving…" : "Approve"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function CancelDialog({
  settlement,
  onDone,
}: {
  settlement: InvestorSettlementDetailDto;
  onDone: () => void;
}) {
  const mutation = useInvestorMutation<InvestorSettlementDetailDto>();
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const problems = tried ? cancelProblems(reason) : {};
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(cancelProblems(reason)).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/investor-settlements/${settlement.id}/cancel`,
            body: { reason: reason.trim() },
          },
          {
            onSuccess: () => {
              toast.success("Settlement cancelled");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Cancel the settlement</DialogTitle>
        <DialogDescription>
          {settlement.status === "approved"
            ? "The investor's share is taken back from their account and the charges go to the next settlement."
            : "The draft is set aside; its period is settled again later."}{" "}
          Only the store&apos;s latest settlement can be cancelled.
        </DialogDescription>
      </DialogHeader>
      <Field id="cancel-reason" label="Why" required error={problems.reason}>
        <Textarea
          id="cancel-reason"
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
          {mutation.isPending ? "Cancelling…" : "Cancel the settlement"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const METHOD_OPTIONS = INVESTOR_PAYMENT_METHODS.map((method) => ({
  value: method,
  label: INVESTOR_PAYMENT_METHOD_LABELS[method],
}));

function PayDialog({
  settlement,
  onDone,
}: {
  settlement: InvestorSettlementDetailDto;
  onDone: () => void;
}) {
  const today = businessToday();
  const mutation = useInvestorMutation<InvestorSettlementDetailDto>();
  const accounts = useCashAccounts();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<PaymentForm>(() => emptyPayment(today));
  const [tried, setTried] = useState(false);
  const approvedOn = approvedOnOf(settlement);
  const all = paymentProblems(form, approvedOn, today);
  const problems = tried ? all : {};
  const net = netView(settlement.netPaisa);
  const toInvestor = net.direction === "to_investor";
  const action = toInvestor ? "Record payment" : "Record receipt";
  const usable = paymentAccounts(
    accounts.data ?? [],
    form.method,
    settlement.investorStore.branch.id,
  );
  const set = (patch: Partial<PaymentForm>) => setForm((current) => ({ ...current, ...patch }));
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(all).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/investor-settlements/${settlement.id}/payment`,
            body: paymentBody(id, form),
          },
          {
            onSuccess: () => {
              toast.success(toInvestor ? "Payment recorded" : "Receipt recorded");
              onDone();
            },
            onError: () => setId(uuidv7()),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>{action}</DialogTitle>
        <DialogDescription>
          <Money value={net.amount} />{" "}
          {toInvestor
            ? `paid to ${settlement.investorStore.investor.name}`
            : `received from ${settlement.investorStore.investor.name}`}{" "}
          for {settlement.number}. A paid settlement is final.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pay-date" label="Date" required error={problems.paidOn}>
          <Input
            id="pay-date"
            type="date"
            value={form.paidOn}
            min={approvedOn}
            max={today}
            onChange={(event) => set({ paidOn: event.target.value })}
            aria-invalid={Boolean(problems.paidOn)}
          />
        </Field>
        <Field id="pay-method" label="How" required>
          <SelectControl
            id="pay-method"
            value={form.method}
            onChange={(method) =>
              set({ method: method as InvestorPaymentMethod, cashAccountId: "" })
            }
            options={METHOD_OPTIONS}
            placeholder="Choose"
          />
        </Field>
      </div>
      <Field
        id="pay-account"
        label={toInvestor ? "Paid from" : "Received into"}
        required
        hint="The store's own accounts or the company's. Never a till drawer."
        error={problems.cashAccountId}
      >
        {accounts.isPending || accounts.error ? (
          <Input
            id="pay-account"
            disabled
            value={accounts.error ? errorMessage(accounts.error) : "Loading the accounts…"}
            readOnly
          />
        ) : (
          <WithQuickCreate
            entity="cashAccount"
            onCreated={(created) => {
              const cashAccountId = created.id;
              set({ cashAccountId });
            }}
          >
            <SelectControl
              id="pay-account"
              value={form.cashAccountId}
              onChange={(cashAccountId) => set({ cashAccountId })}
              options={usable.map((account) => ({
                value: account.id,
                label: cashAccountLabel(account),
              }))}
              placeholder={usable.length === 0 ? "No account of this kind" : "Choose the account"}
              invalid={Boolean(problems.cashAccountId)}
            />
          </WithQuickCreate>
        )}
      </Field>
      <Field
        id="pay-reference"
        label="Reference"
        required
        hint="The bank transfer, wallet transaction or voucher number."
        error={problems.reference}
      >
        <Input
          id="pay-reference"
          value={form.reference}
          onChange={(event) => set({ reference: event.target.value })}
          aria-invalid={Boolean(problems.reference)}
        />
      </Field>
      <Field id="pay-note" label="Note" error={problems.note}>
        <Textarea
          id="pay-note"
          rows={2}
          value={form.note}
          onChange={(event) => set({ note: event.target.value })}
          aria-invalid={Boolean(problems.note)}
        />
      </Field>
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Saving…" : action}
        </Button>
      </DialogFooter>
    </form>
  );
}
