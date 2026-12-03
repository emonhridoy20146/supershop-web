"use client";

import {
  addPaisa,
  businessDateOf,
  formatPercentBp,
  paisa,
  parsePercentBp,
  uuidv7,
  WITHHOLDING_TYPES,
  type Paisa,
  type SettingDto,
  type SupplierListItemDto,
  type WithholdingDto,
  type WithholdingRuleDto,
  type WithholdingType,
} from "@supershop/shared";
import { useQueries, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  FileDown,
  FileSpreadsheet,
  HandCoins,
  Landmark,
  Pencil,
  Plus,
  Power,
  PowerOff,
  ReceiptText,
  ScrollText,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section-tabs";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import {
  detailedError,
  financeKeys,
  LedgerAccountSelect,
  MoneyAccountSelect,
  useFinanceMutation,
} from "./common";
import { appliesToText, WITHHOLDING_SHORT, WITHHOLDING_TYPE_LABELS } from "./withholding-model";

const route = (id: string) => `/accounting/withholding/${id}`;

const searchSuppliers = async (q: string) =>
  (
    await api.list<SupplierListItemDto>("/suppliers", {
      query: { q, status: "active", pageSize: 20, sort: "name" },
    })
  ).data;

/** FIN-08: withheld amounts and their rules. */
export function WithholdingNav() {
  return (
    <SectionTabs
      label="Withholding at source"
      tabs={[
        {
          href: "/accounting/withholding",
          label: "Withheld",
          icon: HandCoins,
          match: (pathname) =>
            pathname.startsWith("/accounting/withholding") &&
            !pathname.startsWith("/accounting/withholding/rules") &&
            !pathname.startsWith("/accounting/withholding/return"),
        },
        {
          href: "/accounting/withholding/return",
          label: "Quarterly return",
          icon: FileSpreadsheet,
        },
        { href: "/accounting/withholding/rules", label: "Rules", icon: ScrollText },
      ]}
    />
  );
}

/** Says so when the business has not switched withholding on (shown to those who may see it). */
function SwitchedOffNotice() {
  const { can } = useSession();
  const settings = useQuery({
    queryKey: queryKeys.settings(),
    queryFn: () => api.get<SettingDto[]>("/settings"),
    enabled: can("settings.view"),
    staleTime: 60_000,
  });
  const enabled = settings.data?.find((setting) => setting.key === "purchasing.withholdingEnabled");
  if (!enabled || enabled.value === true) return null;
  return (
    <Alert tone="warning" title="Withholding is switched off">
      Supplier payments do not withhold VAT or tax until the business is set up as a withholding
      entity.{" "}
      <Link href="/settings/rules#rules-purchasing" className="underline">
        Open purchasing rules
      </Link>
    </Alert>
  );
}

async function downloadCertificate(withholding: WithholdingDto) {
  try {
    const { blob, fileName } = await api.download(
      `/withholdings/${withholding.id}/certificate`,
      `${withholding.certificateNo ?? "certificate"}.pdf`,
    );
    saveBlob(fileName, blob);
  } catch (error) {
    toast.error(detailedError(error));
  }
}

function DepositState({ withholding }: { withholding: WithholdingDto }) {
  if (withholding.voided) return <Badge tone="neutral">Voided</Badge>;
  if (withholding.depositedOn)
    return <Badge tone="success">Deposited {formatDate(withholding.depositedOn)}</Badge>;
  return (
    <Badge tone={withholding.overdue ? "destructive" : "warning"}>
      {withholding.overdue ? "Overdue" : "Due"} by {formatDate(withholding.depositDueOn)}
    </Badge>
  );
}

const columns: ColumnDef<WithholdingDto>[] = [
  {
    id: "date",
    header: "Date",
    cell: ({ row }) => formatDate(row.original.businessDate),
    meta: { label: "Date", sortField: "businessDate", csv: (entry) => entry.businessDate },
  },
  {
    id: "certificate",
    header: "Certificate",
    cell: ({ row }) => (
      <span className="font-mono text-sm">{row.original.certificateNo ?? "—"}</span>
    ),
    meta: { label: "Certificate", csv: (entry) => entry.certificateNo ?? "" },
  },
  {
    id: "supplier",
    header: "Supplier",
    cell: ({ row }) => row.original.supplier.name,
    meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
  },
  {
    id: "type",
    header: "Type",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{WITHHOLDING_SHORT[row.original.type]}</span>
        <span className="text-xs text-muted-foreground">{row.original.rule.name}</span>
      </span>
    ),
    meta: { label: "Type", csv: (entry) => WITHHOLDING_SHORT[entry.type] },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch.code },
  },
  {
    id: "base",
    header: "Paid",
    cell: ({ row }) => <Money value={paisa(row.original.basePaisa)} />,
    meta: {
      label: "Paid",
      align: "right",
      lowPriority: true,
      csv: (entry) => entry.basePaisa / 100,
    },
  },
  {
    id: "amount",
    header: "Withheld",
    cell: ({ row }) => (
      <span className="whitespace-nowrap">
        <Money value={paisa(row.original.amountPaisa)} className="font-medium" />
        <span className="block text-xs text-muted-foreground">
          {formatPercentBp(row.original.rateBp)}%
        </span>
      </span>
    ),
    meta: { label: "Withheld", align: "right", csv: (entry) => entry.amountPaisa / 100 },
  },
  {
    id: "state",
    header: "Deposit",
    cell: ({ row }) => <DepositState withholding={row.original} />,
    meta: {
      label: "Deposit",
      sortField: "depositDueOn",
      csv: (entry) => entry.depositedOn ?? `due ${entry.depositDueOn}`,
    },
  },
];

/** FIN-08/18: what was withheld from supplier payments and whether it has reached the treasury. */
export function WithholdingsList() {
  const { can } = useSession();
  const router = useRouter();
  const [depositing, setDepositing] = useState(false);
  const screen = useListScreen<WithholdingDto>({
    screen: "accounting.withholdings",
    path: "/withholdings",
    queryKey: (query) => financeKeys.list("withholdings", query),
    sort: "-businessDate",
    filters: { type: "", status: "all", from: "", to: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Withholding at source"
        description="VAT (VDS) and tax (TDS) withheld from supplier payments, their certificates, and their deposit to the treasury by the 15th of the next month."
        primaryAction={
          can("withholding.manage") ? (
            <Button onClick={() => setDepositing(true)}>
              <Landmark aria-hidden />
              Record a deposit
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4">
        <SwitchedOffNotice />
      </div>
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Withheld from supplier payments"
        exportName="withholdings"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Certificate, supplier or challan",
            }}
            filters={[
              {
                key: "type",
                label: "Type",
                value: state.filters.type || "any",
                options: [
                  { value: "any", label: "VDS and TDS" },
                  ...WITHHOLDING_TYPES.map((type) => ({
                    value: type,
                    label: WITHHOLDING_SHORT[type],
                  })),
                ],
                onChange: (value) => update({ type: value === "any" ? "" : value }),
              },
              {
                key: "status",
                label: "Deposit",
                value: state.filters.status ?? "all",
                options: [
                  { value: "all", label: "Any" },
                  { value: "due", label: "Still to deposit" },
                  { value: "deposited", label: "Deposited" },
                ],
                onChange: (value) => update({ status: value }),
              },
            ]}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{entry.supplier.name}</span>
              <Money value={paisa(entry.amountPaisa)} className="shrink-0 font-medium" />
            </div>
            <span className="text-sm text-muted-foreground">
              {formatDate(entry.businessDate)} · {WITHHOLDING_SHORT[entry.type]}{" "}
              {formatPercentBp(entry.rateBp)}% · {entry.certificateNo ?? "no certificate"}
            </span>
            <span>
              <DepositState withholding={entry} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={HandCoins}
            title="Nothing withheld"
            description="Amounts appear here when a supplier payment applies a VDS or TDS rule."
          />
        }
      />
      <Dialog open={depositing} onOpenChange={setDepositing}>
        <DialogContent className="md:max-w-2xl">
          {depositing ? <DepositForm onDone={() => setDepositing(false)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** FIN-18: one challan pays one type for one branch. */
function DepositForm({ onDone }: { onDone: () => void }) {
  const { me, activeBranch } = useSession();
  const mutation = useFinanceMutation<WithholdingDto[]>();
  const [type, setType] = useState<WithholdingType>("vds");
  const [branchId, setBranchId] = useState(activeBranch?.id ?? me.branches[0]?.id ?? "");
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [challanNo, setChallanNo] = useState("");
  const [date, setDate] = useState(businessDateOf(new Date()));
  const [bankId, setBankId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const due = useQuery({
    queryKey: financeKeys.list("withholdings-due", { type, branchId }),
    queryFn: () =>
      api.list<WithholdingDto>("/withholdings", {
        query: { type, branchId, status: "due", pageSize: 100, sort: "depositDueOn" },
      }),
    enabled: branchId !== "",
  });
  const rows = (due.data?.data ?? []).filter((entry) => !entry.voided);
  const picked = rows.filter((entry) => !left.has(entry.id));
  const total = addPaisa(...picked.map((entry) => paisa(entry.amountPaisa)));
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (picked.length === 0) return setProblem("Tick what this challan pays");
        if (challanNo.trim() === "") return setProblem("Enter the challan number");
        if (!bankId) return setProblem("Choose the bank account it was paid from");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/withholdings/deposit",
            body: {
              withholdingIds: picked.map((entry) => entry.id),
              challanNo: challanNo.trim(),
              depositedOn: date,
              cashAccountId: bankId,
            },
          },
          {
            onSuccess: () => {
              toast.success(`${picked.length} deposited under challan ${challanNo.trim()}`);
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record a treasury deposit</DialogTitle>
        <DialogDescription>
          The amounts withheld leave the payable account and the bank; each certificate shows the
          challan.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="deposit-type" label="Type">
          <SelectControl
            id="deposit-type"
            value={type}
            onChange={(value) => {
              setType(value as WithholdingType);
              setLeft(new Set());
            }}
            placeholder="Type"
            options={WITHHOLDING_TYPES.map((value) => ({
              value,
              label: WITHHOLDING_TYPE_LABELS[value],
            }))}
          />
        </Field>
        <Field id="deposit-branch" label="Branch">
          <SelectControl
            id="deposit-branch"
            value={branchId}
            onChange={(value) => {
              setBranchId(value);
              setLeft(new Set());
              setBankId("");
            }}
            placeholder="Choose the branch"
            options={me.branches.map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
      </div>
      {due.isPending ? (
        <PageSkeleton rows={2} />
      ) : due.isError ? (
        <ErrorState error={due.error} onRetry={() => void due.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="Nothing to deposit"
          description={`No ${WITHHOLDING_SHORT[type]} is waiting at this branch.`}
        />
      ) : (
        <ul
          className="flex max-h-64 flex-col divide-y overflow-y-auto rounded-md border text-sm"
          aria-label="Waiting to be deposited"
        >
          {rows.map((entry) => (
            <li key={entry.id} className="flex items-center gap-3 p-3">
              <Checkbox
                id={`deposit-${entry.id}`}
                checked={!left.has(entry.id)}
                onCheckedChange={(checked) =>
                  setLeft((current) => {
                    const next = new Set(current);
                    if (checked === true) next.delete(entry.id);
                    else next.add(entry.id);
                    return next;
                  })
                }
              />
              <label htmlFor={`deposit-${entry.id}`} className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{entry.supplier.name}</span>
                <span className="text-xs text-muted-foreground">
                  {entry.certificateNo ?? "—"} · {formatDate(entry.businessDate)}
                  {entry.overdue ? " · overdue" : ""}
                </span>
              </label>
              <Money value={paisa(entry.amountPaisa)} className="shrink-0" />
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 ? (
        <p className="text-sm" aria-live="polite">
          {picked.length} of {rows.length} ticked · <Money value={total} className="font-medium" />
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="deposit-challan" label="Challan number" required>
          <Input
            id="deposit-challan"
            value={challanNo}
            maxLength={60}
            className="font-mono"
            onChange={(event) => setChallanNo(event.target.value)}
          />
        </Field>
        <Field id="deposit-date" label="Deposited on">
          <Input
            id="deposit-date"
            type="date"
            value={date}
            max={businessDateOf(new Date())}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
      </div>
      <Field id="deposit-bank" label="Paid from" required>
        <MoneyAccountSelect
          id="deposit-bank"
          branchId={branchId || undefined}
          value={bankId}
          onChange={setBankId}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={mutation.isPending || rows.length === 0}
          aria-busy={mutation.isPending}
        >
          Record deposit
        </Button>
      </DialogFooter>
    </form>
  );
}

/** FIN-08: one amount withheld — its certificate and deposit. */
export function WithholdingPage({ id }: { id: string }) {
  const withholding = useQuery({
    queryKey: financeKeys.one("withholdings", id),
    queryFn: () => api.get<WithholdingDto>(`/withholdings/${encodeURIComponent(id)}`),
  });
  const crumbs = [{ label: "Withholding at source", href: "/accounting/withholding" }];
  if (withholding.isPending || withholding.isError)
    return (
      <>
        <PageHeader title="Withheld amount" breadcrumbs={crumbs} />
        {withholding.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={withholding.error} onRetry={() => void withholding.refetch()} />
        )}
      </>
    );
  const data = withholding.data;
  const title = data.certificateNo ?? `${WITHHOLDING_SHORT[data.type]} withheld`;
  return (
    <DocumentPage
      title={<span className="font-mono">{title}</span>}
      breadcrumbs={[...crumbs, { label: title }]}
      status={
        data.voided ? (
          <StatusBadge status="voided" label="Voided" />
        ) : (
          <DepositState withholding={data} />
        )
      }
      facts={[
        {
          label: "Supplier",
          value: (
            <Link href={`/suppliers/${data.supplier.id}`} className="hover:underline">
              {data.supplier.name}
            </Link>
          ),
        },
        { label: "Date", value: formatDate(data.businessDate) },
        { label: "Withheld", value: <Money value={paisa(data.amountPaisa)} /> },
      ]}
      primaryAction={
        data.certificateNo && !data.voided ? (
          <Button onClick={() => void downloadCertificate(data)}>
            <FileDown aria-hidden />
            {data.type === "vds" ? "Certificate (Mushak-6.6)" : "Certificate"}
          </Button>
        ) : undefined
      }
      tabs={[
        {
          value: "details",
          label: "Details",
          content: (
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {(
                [
                  ["Type", WITHHOLDING_TYPE_LABELS[data.type]],
                  ["Rule", data.rule.name],
                  ["Branch", `${data.branch.code} · ${data.branch.name}`],
                  [
                    "Payment",
                    data.supplierPayment ? (
                      <Link
                        key="p"
                        href={`/purchasing/payments/${data.supplierPayment.id}`}
                        className="font-mono hover:underline"
                      >
                        {data.supplierPayment.number}
                      </Link>
                    ) : (
                      "—"
                    ),
                  ],
                  ["Amount paid (base)", <Money key="b" value={paisa(data.basePaisa)} />],
                  ["Rate", `${formatPercentBp(data.rateBp)}%`],
                  ["Deposit due by", formatDate(data.depositDueOn)],
                  ["Deposited on", data.depositedOn ? formatDate(data.depositedOn) : "—"],
                  ["Challan", data.challanNo ?? "—"],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          ),
        },
      ]}
      timeline={{ entityType: "withholding", entityId: data.id }}
    />
  );
}

/** The withholdings of one supplier payment, for its page (FIN-08). */
export function PaymentWithholdings({
  paymentId,
  supplierId,
  businessDate,
}: {
  paymentId: string;
  supplierId: string;
  businessDate: string;
}) {
  const list = useQuery({
    queryKey: financeKeys.list("withholdings", { paymentId }),
    queryFn: () =>
      api.list<WithholdingDto>("/withholdings", {
        query: { supplierId, from: businessDate, to: businessDate, pageSize: 100 },
      }),
  });
  if (list.isPending) return <PageSkeleton rows={2} />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  const rows = list.data.data.filter((entry) => entry.supplierPayment?.id === paymentId);
  if (rows.length === 0)
    return (
      <EmptyState
        icon={ReceiptText}
        title="Nothing withheld"
        description="This payment withheld no VAT or tax."
      />
    );
  return (
    <ul className="flex flex-col divide-y rounded-md border text-sm" aria-label="Withheld">
      {rows.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
          <span className="min-w-0 flex-1 basis-48">
            <Link href={route(entry.id)} className="font-mono hover:underline">
              {entry.certificateNo ?? "—"}
            </Link>
            <span className="block text-xs text-muted-foreground">
              {entry.rule.name} · {formatPercentBp(entry.rateBp)}%
            </span>
          </span>
          <Money value={paisa(entry.amountPaisa)} className="font-medium" />
          <DepositState withholding={entry} />
          {entry.certificateNo && !entry.voided ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void downloadCertificate(entry)}
              aria-label={`Download certificate ${entry.certificateNo}`}
            >
              <FileDown aria-hidden />
              Certificate
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Supplier names for the rules that name suppliers. */
function useSupplierNames(rules: readonly WithholdingRuleDto[]) {
  const ids = [
    ...new Set(
      rules.flatMap((rule) =>
        rule.appliesTo.scope === "suppliers" ? rule.appliesTo.supplierIds : [],
      ),
    ),
  ];
  const results = useQueries({
    queries: ids.map((supplierId) => ({
      queryKey: ["suppliers", "detail", supplierId],
      queryFn: () => api.get<SupplierListItemDto>(`/suppliers/${supplierId}`),
      staleTime: 300_000,
    })),
  });
  const names = new Map<string, string>();
  results.forEach((result) => {
    if (result.data) names.set(result.data.id, result.data.name);
  });
  return (supplierId: string) => names.get(supplierId);
}

/** FIN-08/18: which payments withhold VDS or TDS, and at what rate. */
export function WithholdingRulesScreen() {
  const { can } = useSession();
  const manage = can("withholding.manage");
  const [status, setStatus] = useState<"active" | "all">("active");
  const rules = useQuery({
    queryKey: financeKeys.list("withholding-rules", { status }),
    queryFn: () => api.get<WithholdingRuleDto[]>("/withholding-rules", { query: { status } }),
  });
  const nameOf = useSupplierNames(rules.data ?? []);
  const mutation = useFinanceMutation<WithholdingRuleDto>();
  const [editing, setEditing] = useState<WithholdingRuleDto | "new" | null>(null);
  const toggle = (rule: WithholdingRuleDto) =>
    mutation.mutate(
      {
        method: "patch",
        path: `/withholding-rules/${rule.id}`,
        body: { isActive: !rule.isActive },
      },
      {
        onSuccess: () => toast.success(rule.isActive ? "Rule stopped" : "Rule in use again"),
        onError: (failure) => toast.error(detailedError(failure)),
      },
    );
  return (
    <>
      <PageHeader
        title="Withholding rules"
        description="The VDS and TDS rates set by the VAT and income tax rules for each kind of supplier, with the higher rate for a supplier without BIN or TIN or paid outside a bank."
        primaryAction={
          manage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              New rule
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 flex flex-col gap-3">
        <SwitchedOffNotice />
        <div className="w-full sm:w-56">
          <SelectControl
            id="rules-status"
            ariaLabel="Which rules"
            value={status}
            onChange={(value) => setStatus(value as "active" | "all")}
            placeholder="In use"
            options={[
              { value: "active", label: "In use" },
              { value: "all", label: "In use and stopped" },
            ]}
          />
        </div>
      </div>
      {rules.isPending ? (
        <PageSkeleton rows={4} />
      ) : rules.isError ? (
        <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />
      ) : rules.data.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No withholding rules"
          description="Add the rates that apply to your suppliers: VDS on goods and services, TDS on supplies, rent and transport."
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-md border" aria-label="Withholding rules">
          {rules.data.map((rule) => (
            <li key={rule.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 text-sm">
              <span className="min-w-0 flex-1 basis-56">
                <span className="font-medium">{rule.name}</span>{" "}
                <Badge tone="neutral">{WITHHOLDING_SHORT[rule.type]}</Badge>
                {rule.isActive ? null : (
                  <Badge tone="neutral" className="ml-1">
                    Stopped
                  </Badge>
                )}
                <span className="block text-xs text-muted-foreground">
                  {appliesToText(rule, nameOf)}
                  {rule.thresholdPaisa > 0 ? (
                    <>
                      {" "}
                      · from <Money value={paisa(rule.thresholdPaisa)} className="text-inherit" />
                    </>
                  ) : null}{" "}
                  · {formatDate(rule.validFrom)}
                  {rule.validTo ? ` to ${formatDate(rule.validTo)}` : " onwards"} ·{" "}
                  {rule.payableAccount.code}
                </span>
              </span>
              <span className="whitespace-nowrap font-medium">
                {formatPercentBp(rule.rateBp)}%
                {rule.higherRateBp !== null ? (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {formatPercentBp(rule.higherRateBp)}% higher
                  </span>
                ) : null}
              </span>
              {manage ? (
                <span className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(rule)}
                    aria-label={`Change ${rule.name}`}
                  >
                    <Pencil aria-hidden />
                    Change
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggle(rule)}
                    disabled={mutation.isPending}
                    aria-label={`${rule.isActive ? "Stop" : "Restart"} ${rule.name}`}
                  >
                    {rule.isActive ? <PowerOff aria-hidden /> : <Power aria-hidden />}
                    {rule.isActive ? "Stop" : "Restart"}
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent className="md:max-w-2xl">
          {editing === "new" ? (
            <RuleForm onDone={() => setEditing(null)} />
          ) : editing ? (
            <RuleChangeForm key={editing.id} rule={editing} onDone={() => setEditing(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function percentOrNull(text: string): number | null | "bad" {
  if (text.trim() === "") return null;
  try {
    return parsePercentBp(text);
  } catch {
    return "bad";
  }
}

function RuleForm({ onDone }: { onDone: () => void }) {
  const mutation = useFinanceMutation<WithholdingRuleDto>();
  const [id] = useState(uuidv7);
  const [type, setType] = useState<WithholdingType>("vds");
  const [name, setName] = useState("");
  const [rate, setRate] = useState("");
  const [higher, setHigher] = useState("");
  const [scope, setScope] = useState<"all_suppliers" | "suppliers">("all_suppliers");
  const [suppliers, setSuppliers] = useState<SupplierListItemDto[]>([]);
  const [service, setService] = useState("");
  const [threshold, setThreshold] = useState<Paisa | null>(null);
  const [accountId, setAccountId] = useState("");
  const [validFrom, setValidFrom] = useState(businessDateOf(new Date()));
  const [validTo, setValidTo] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const rateBp = percentOrNull(rate);
        const higherBp = percentOrNull(higher);
        if (name.trim() === "") return setProblem("Name the rule");
        if (rateBp === null || rateBp === "bad") return setProblem("Write the rate, e.g. 7.5");
        if (higherBp === "bad") return setProblem("Write the higher rate, e.g. 10");
        if (higherBp !== null && higherBp < rateBp)
          return setProblem("The higher rate cannot be below the rate");
        if (scope === "suppliers" && suppliers.length === 0)
          return setProblem("Add the suppliers it applies to");
        if (validTo && validTo < validFrom) return setProblem("It ends before it starts");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: "/withholding-rules",
            body: {
              id,
              type,
              name: name.trim(),
              rateBp,
              higherRateBp: higherBp,
              appliesTo:
                scope === "all_suppliers"
                  ? { scope }
                  : {
                      scope,
                      supplierIds: suppliers.map((supplier) => supplier.id),
                      ...(service.trim() ? { service: service.trim() } : {}),
                    },
              thresholdPaisa: threshold ?? 0,
              payableAccountId: accountId || null,
              validFrom,
              validTo: validTo || null,
            },
          },
          {
            onSuccess: () => {
              toast.success("Rule added");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>New withholding rule</DialogTitle>
        <DialogDescription>
          Applied when a supplier payment chooses it; the amount withheld is owed to the government
          until deposited.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="rule-type" label="Type">
          <SelectControl
            id="rule-type"
            value={type}
            onChange={(value) => setType(value as WithholdingType)}
            placeholder="Type"
            options={WITHHOLDING_TYPES.map((value) => ({
              value,
              label: WITHHOLDING_TYPE_LABELS[value],
            }))}
          />
        </Field>
        <Field id="rule-name" label="Name" required>
          <Input
            id="rule-name"
            value={name}
            maxLength={120}
            placeholder="e.g. VDS on transport"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field id="rule-rate" label="Rate (%)" required>
          <Input
            id="rule-rate"
            inputMode="decimal"
            value={rate}
            placeholder="e.g. 10"
            onChange={(event) => setRate(event.target.value)}
          />
        </Field>
        <Field
          id="rule-higher"
          label="Higher rate (%)"
          hint={`Without ${type === "vds" ? "BIN" : "TIN"}, or paid outside a bank`}
        >
          <Input
            id="rule-higher"
            inputMode="decimal"
            value={higher}
            placeholder="Optional"
            onChange={(event) => setHigher(event.target.value)}
          />
        </Field>
      </div>
      <Field id="rule-scope" label="Applies to">
        <SelectControl
          id="rule-scope"
          value={scope}
          onChange={(value) => setScope(value as "all_suppliers" | "suppliers")}
          placeholder="Applies to"
          options={[
            { value: "all_suppliers", label: "Every supplier" },
            { value: "suppliers", label: "Chosen suppliers" },
          ]}
        />
      </Field>
      {scope === "suppliers" ? (
        <div className="flex flex-col gap-3 rounded-md border p-3">
          <Field id="rule-supplier" label="Add a supplier">
            <EntityPicker<SupplierListItemDto>
              id="rule-supplier"
              value={null}
              onChange={(value) => {
                if (value && !suppliers.some((supplier) => supplier.id === value.id))
                  setSuppliers([...suppliers, value]);
              }}
              search={searchSuppliers}
              getKey={(value) => value.id}
              renderOption={(value) => value.name}
              renderValue={(value) => value.name}
              placeholder="Search suppliers"
              queryKey={["suppliers", "picker"]}
            />
          </Field>
          {suppliers.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label="Chosen suppliers">
              {suppliers.map((supplier) => (
                <li key={supplier.id}>
                  <Badge tone="neutral" className="gap-1">
                    {supplier.name}
                    <button
                      type="button"
                      className="rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                      onClick={() =>
                        setSuppliers(suppliers.filter((entry) => entry.id !== supplier.id))
                      }
                      aria-label={`Remove ${supplier.name}`}
                    >
                      <X aria-hidden className="size-3" />
                    </button>
                  </Badge>
                </li>
              ))}
            </ul>
          ) : null}
          <Field id="rule-service" label="For" hint="Printed on the certificate">
            <Input
              id="rule-service"
              value={service}
              maxLength={80}
              placeholder="e.g. Transport service"
              onChange={(event) => setService(event.target.value)}
            />
          </Field>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="rule-threshold" label="Only from" hint="Payments below this are not withheld">
          <MoneyInput id="rule-threshold" value={threshold} onChange={setThreshold} />
        </Field>
        <Field id="rule-account" label="Payable account">
          <LedgerAccountSelect
            id="rule-account"
            type="liability"
            value={accountId}
            onChange={setAccountId}
            defaultLabel={type === "vds" ? "2210 · VDS payable" : "2220 · TDS payable"}
          />
        </Field>
        <Field id="rule-from" label="From" required>
          <Input
            id="rule-from"
            type="date"
            value={validFrom}
            onChange={(event) => setValidFrom(event.target.value)}
          />
        </Field>
        <Field id="rule-to" label="Until" hint="Leave empty while it stands">
          <Input
            id="rule-to"
            type="date"
            value={validTo}
            min={validFrom}
            onChange={(event) => setValidTo(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={problem ?? (mutation.isError ? detailedError(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Add rule
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A rule's rate and reach stay as they were applied; a new rate is a new rule (FIN-08). */
function RuleChangeForm({ rule, onDone }: { rule: WithholdingRuleDto; onDone: () => void }) {
  const mutation = useFinanceMutation<WithholdingRuleDto>();
  const [name, setName] = useState(rule.name);
  const [validTo, setValidTo] = useState(rule.validTo ?? "");
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        mutation.mutate(
          {
            method: "patch",
            path: `/withholding-rules/${rule.id}`,
            body: {
              ...(name.trim() !== rule.name ? { name: name.trim() } : {}),
              ...(validTo !== (rule.validTo ?? "") ? { validTo: validTo || null } : {}),
            },
          },
          {
            onSuccess: () => {
              toast.success("Rule changed");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Change {rule.name}</DialogTitle>
        <DialogDescription>
          The rate and the suppliers stay as they are: when the law changes, end this rule and add a
          new one from the new date.
        </DialogDescription>
      </DialogHeader>
      <Field id="change-name" label="Name" required>
        <Input
          id="change-name"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field id="change-to" label="Until" hint="Leave empty while it stands">
        <Input
          id="change-to"
          type="date"
          value={validTo}
          min={rule.validFrom}
          onChange={(event) => setValidTo(event.target.value)}
        />
      </Field>
      <FormError message={mutation.isError ? detailedError(mutation.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={
            mutation.isPending ||
            name.trim() === "" ||
            (name.trim() === rule.name && validTo === (rule.validTo ?? ""))
          }
          aria-busy={mutation.isPending}
        >
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
