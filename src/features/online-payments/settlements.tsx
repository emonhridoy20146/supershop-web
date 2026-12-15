"use client";

import {
  formatTakaPlain,
  paisa,
  PAYMENT_INTENT_PROVIDER_LABELS,
  PAYMENT_INTENT_PROVIDERS,
  PAYMENT_SETTLEMENT_STATUS_LABELS,
  PAYMENT_SETTLEMENT_STATUSES,
  SETTLEMENT_LINE_MATCH_LABELS,
  uuidv7,
  type GatewaySettlementDto,
  type GatewaySettlementLineDto,
  type PaymentIntentProvider,
  MAX_IMPORT_FILE_BYTES,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import {
  ClipboardPaste,
  Download,
  FileUp,
  Landmark,
  Plus,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { downloadText, toCsv, type CsvColumn } from "@/components/data-table/csv";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { fileSizeProblem } from "@/lib/file-limits";
import { formatDate, formatDateTime } from "@/lib/format";
import { pastedLinesText } from "@/lib/pasted-lines";
import { api } from "@/lib/api";
import {
  onlinePaymentKeys,
  useBanglaQrSetup,
  useOnlinePaymentMutation,
  useSettlement,
} from "./api";
import {
  emptyImport,
  importFields,
  importProblems,
  SETTLEMENT_FILE_ACCEPT,
  type ImportForm,
  type ImportProblems,
} from "./dispute-model";
import {
  dhakaToday,
  emptySettlementForm,
  emptySettlementLine,
  isException,
  parsePastedLines,
  settlementBody,
  settlementProblems,
  settlementTotals,
  type SettlementForm,
  type SettlementLineForm,
} from "./model";
import { DetailList, LineMatch, SettlementStatus } from "./shared-ui";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const ROOT = "/payments/online";
const SETTLEMENTS = `${ROOT}/settlements`;
const NOTE_MAX = 500;
const REFERENCE_MAX = 60;

/** PAY-07: the gateways' payouts into the bank, matched against what we took. */
export function SettlementsList() {
  const router = useRouter();
  const { can } = useSession();
  const [importing, setImporting] = useState(false);
  const screen = useListScreen<GatewaySettlementDto>({
    screen: "online-payments.settlements",
    path: "/online-payments/settlements",
    queryKey: (query) => [...onlinePaymentKeys.settlements, "list", query],
    sort: "-settledOn",
    filters: { provider: "", status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<GatewaySettlementDto>[] = [
    {
      id: "reference",
      header: "Settlement",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="font-mono whitespace-nowrap">{row.original.reference}</span>
          <span className="text-xs text-muted-foreground">
            {PAYMENT_INTENT_PROVIDER_LABELS[row.original.provider]}
          </span>
        </span>
      ),
      meta: { label: "Settlement", csv: (settlement) => settlement.reference },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <SettlementStatus status={row.original.status} />,
      meta: {
        label: "Status",
        csv: (settlement) => PAYMENT_SETTLEMENT_STATUS_LABELS[settlement.status],
      },
    },
    {
      id: "settledOn",
      header: "Paid in",
      cell: ({ row }) => formatDate(row.original.settledOn),
      meta: { label: "Paid in", sortField: "settledOn", csv: (settlement) => settlement.settledOn },
    },
    {
      id: "account",
      header: "Bank account",
      cell: ({ row }) => row.original.cashAccount.name,
      meta: {
        label: "Bank account",
        lowPriority: true,
        csv: (settlement) => settlement.cashAccount.name,
      },
    },
    {
      id: "lines",
      header: "Lines",
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {row.original.matchedLines} matched
          {row.original.exceptionLines > 0 ? (
            <span className="text-destructive-strong">
              {" "}
              · {row.original.exceptionLines} to check
            </span>
          ) : null}
        </span>
      ),
      meta: {
        label: "Lines",
        lowPriority: true,
        csv: (settlement) => `${settlement.matchedLines}/${settlement.exceptionLines}`,
      },
    },
    {
      id: "fees",
      header: "Fees",
      cell: ({ row }) => <Money value={paisa(row.original.feePaisa)} />,
      meta: {
        label: "Fees",
        align: "right",
        lowPriority: true,
        csv: (settlement) => formatTakaPlain(paisa(settlement.feePaisa)),
      },
    },
    {
      id: "net",
      header: "Net",
      cell: ({ row }) => <Money value={paisa(row.original.netPaisa)} />,
      meta: {
        label: "Net",
        align: "right",
        sortField: "netPaisa",
        csv: (settlement) => formatTakaPlain(paisa(settlement.netPaisa)),
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Gateway settlements"
        description="Each payout a gateway made into the bank, line by line. Posting moves the money from the gateway clearing account into the bank and books the fees."
        primaryAction={
          can("payment_gateway.reconcile") ? (
            <Button asChild>
              <Link href={`${SETTLEMENTS}/new`}>
                <Plus aria-hidden />
                New settlement
              </Link>
            </Button>
          ) : undefined
        }
        actions={
          can("payment_gateway.reconcile")
            ? [
                {
                  label: "Import a settlement file",
                  icon: FileUp,
                  onSelect: () => setImporting(true),
                },
              ]
            : []
        }
      />
      {importing ? <ImportDialog onClose={() => setImporting(false)} /> : null}
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(settlement) => settlement.id}
        caption="Gateway settlements"
        exportName="gateway-settlements"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Settlement reference",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "provider",
                label: "Gateway",
                value: state.filters.provider || ANY,
                options: [
                  { value: ANY, label: "Any gateway" },
                  ...PAYMENT_INTENT_PROVIDERS.map((provider) => ({
                    value: provider,
                    label: PAYMENT_INTENT_PROVIDER_LABELS[provider],
                  })),
                ],
                onChange: (value) => update({ provider: fromAny(value) }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  { value: ANY, label: "Any status" },
                  ...PAYMENT_SETTLEMENT_STATUSES.map((status) => ({
                    value: status,
                    label: PAYMENT_SETTLEMENT_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: fromAny(value) }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        onOpen={(settlement) => router.push(`${SETTLEMENTS}/${settlement.id}`)}
        renderCard={(settlement) => (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-mono">{settlement.reference}</span>
              <SettlementStatus status={settlement.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {PAYMENT_INTENT_PROVIDER_LABELS[settlement.provider]} ·{" "}
                {formatDate(settlement.settledOn)}
              </span>
              <Money value={paisa(settlement.netPaisa)} />
            </span>
            {settlement.exceptionLines > 0 ? (
              <span className="text-xs text-destructive-strong">
                {settlement.exceptionLines} lines to check
              </span>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={Landmark}
            title={screen.filtered ? "No settlements match" : "No settlements yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Key in or paste each payout from the gateway's settlement report when it reaches the bank."
            }
          />
        }
      />
    </>
  );
}

// The acquirer's settlement file ------------------------------------------------------------------

/**
 * PAY-11 (D-203): the acquirer's daily file (CSV or XLSX) becomes a draft settlement, matched line
 * by line. A Bangla QR file without an account lands in the central settlement account.
 */
function ImportDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const banks = useCashAccounts({ type: "bank", status: "active" });
  const setup = useBanglaQrSetup();
  const central = setup.data?.settlementAccount ?? null;
  const today = dhakaToday();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<ImportForm>(() => emptyImport(today));
  const [file, setFile] = useState<File | null>(null);
  const [problems, setProblems] = useState<ImportProblems>({});
  const set = (patch: Partial<ImportForm>) => setForm((current) => ({ ...current, ...patch }));
  const upload = useMutation({
    mutationFn: (chosen: File) => {
      const data = new FormData();
      importFields(form, id).forEach(([name, value]) => data.set(name, value));
      data.set("file", chosen);
      return api.upload<GatewaySettlementDto>("/online-payments/settlements/import", data);
    },
    onSuccess: async (settlement) => {
      await queryClient.invalidateQueries({ queryKey: onlinePaymentKeys.all });
      toast.success(
        `${settlement.lines.length} lines imported, ${settlement.exceptionLines} to check`,
      );
      onClose();
      router.push(`${SETTLEMENTS}/${settlement.id}`);
    },
  });
  const failure = upload.error
    ? (Object.values(fieldErrorsOf(upload.error))[0] ?? errorMessage(upload.error))
    : null;
  const centralApplies = central !== null && form.provider === "bangla_qr";
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const found = importProblems(form, file?.name ?? null, {
              today,
              centralAccount: central !== null,
            });
            const tooLarge = fileSizeProblem(file, MAX_IMPORT_FILE_BYTES);
            if (!found.file && tooLarge) found.file = tooLarge;
            setProblems(found);
            if (Object.keys(found).length > 0 || !file) return;
            upload.mutate(file);
          }}
        >
          <DialogHeader>
            <DialogTitle>Import a settlement file</DialogTitle>
            <DialogDescription>
              The acquirer&apos;s daily file, CSV or Excel. Columns are found by their header:
              transaction id, amount, fee, outlet and type. Refund and chargeback rows are debits.
            </DialogDescription>
          </DialogHeader>
          <Field id="si-file" label="Settlement file" required error={problems.file}>
            <Input
              {...describedBy("si-file", problems.file)}
              type="file"
              accept={SETTLEMENT_FILE_ACCEPT}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="si-provider" label="Gateway" required>
              <SelectControl
                id="si-provider"
                value={form.provider}
                onChange={(provider) => set({ provider: provider as PaymentIntentProvider })}
                placeholder="Choose the gateway"
                options={PAYMENT_INTENT_PROVIDERS.map((provider) => ({
                  value: provider,
                  label: PAYMENT_INTENT_PROVIDER_LABELS[provider],
                }))}
              />
            </Field>
            <Field id="si-day" label="Paid into the bank on" required error={problems.settledOn}>
              <Input
                {...describedBy("si-day", problems.settledOn)}
                type="date"
                max={today}
                value={form.settledOn}
                onChange={(event) => set({ settledOn: event.target.value })}
              />
            </Field>
          </div>
          <Field id="si-reference" label="Settlement reference" required error={problems.reference}>
            <Input
              {...describedBy("si-reference", problems.reference)}
              value={form.reference}
              maxLength={REFERENCE_MAX}
              autoComplete="off"
              onChange={(event) => set({ reference: event.target.value })}
            />
          </Field>
          <Field
            id="si-bank"
            label="Bank account"
            required={!centralApplies}
            error={problems.cashAccountId}
            hint={
              centralApplies
                ? `Leave empty for the central settlement account, ${central.name}.`
                : undefined
            }
          >
            <WithQuickCreate
              entity="cashAccount"
              onCreated={(created) => {
                const cashAccountId = created.id;
                set({ cashAccountId });
              }}
            >
              <SelectControl
                id="si-bank"
                value={form.cashAccountId}
                onChange={(cashAccountId) => set({ cashAccountId })}
                placeholder={banks.isPending ? "Loading…" : "Choose the bank account"}
                noneLabel={centralApplies ? "The central settlement account" : undefined}
                invalid={Boolean(problems.cashAccountId)}
                options={(banks.data ?? []).map((bank) => ({
                  value: bank.id,
                  label: cashAccountLabel(bank),
                }))}
              />
            </WithQuickCreate>
          </Field>
          <Field
            id="si-net"
            label="The bank credited"
            hint="Optional. When given, the file must come to exactly this."
          >
            <MoneyInput
              id="si-net"
              value={form.netPaisa}
              onChange={(netPaisa) => set({ netPaisa })}
            />
          </Field>
          <Field id="si-note" label="Note">
            <Textarea
              id="si-note"
              value={form.note}
              maxLength={NOTE_MAX}
              rows={2}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={upload.isPending}>
              {upload.isPending ? "Importing…" : "Import"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// A new settlement -------------------------------------------------------------------------------

const LINE_WORDS = { one: "line", other: "lines" };

function PasteDialog({
  onClose,
  onPaste,
}: {
  onClose: () => void;
  onPaste: (lines: readonly Omit<SettlementLineForm, "key">[], skipped: readonly number[]) => void;
}) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const pasted = parsePastedLines(text);
            if (pasted.lines.length === 0) {
              setProblem("No row could be read. Each row needs a transaction id and an amount.");
              return;
            }
            onPaste(pasted.lines, pasted.skipped);
            onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>Paste lines</DialogTitle>
            <DialogDescription>
              Copy the columns transaction id, amount and fee from the gateway&apos;s report or a
              spreadsheet. A refund taken back is a negative amount. A heading row is skipped.
            </DialogDescription>
          </DialogHeader>
          <Field id="op-paste" label="Rows" required error={problem ?? undefined}>
            <Textarea
              {...describedBy("op-paste", problem ?? undefined)}
              value={text}
              rows={8}
              className="font-mono text-xs"
              placeholder={"TRX8H2K1\t1250.00\t18.75\nTRX8H2K2\t-300.00\t0"}
              onChange={(event) => {
                setText(event.target.value);
                setProblem(null);
              }}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">
              <ClipboardPaste aria-hidden />
              Add the lines
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LineRow({
  line,
  index,
  problems,
  onChange,
  onRemove,
}: {
  line: SettlementLineForm;
  index: number;
  problems: Record<string, string>;
  onChange: (patch: Partial<SettlementLineForm>) => void;
  onRemove: () => void;
}) {
  const prefix = `op-line-${line.key}`;
  const error = (field: string) => problems[`line.${line.key}.${field}`];
  return (
    <li className="grid grid-cols-[1fr_auto] gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_10rem_8rem_auto] sm:items-start sm:border-0 sm:p-0">
      <Field
        id={`${prefix}-tx`}
        label={`Line ${index + 1} transaction id`}
        error={error("transactionId")}
        className="col-span-2 sm:col-span-1 [&_label]:sr-only"
      >
        <Input
          {...describedBy(`${prefix}-tx`, error("transactionId"))}
          value={line.transactionId}
          maxLength={REFERENCE_MAX}
          autoComplete="off"
          className="font-mono"
          placeholder="Transaction id"
          onChange={(event) => onChange({ transactionId: event.target.value })}
        />
      </Field>
      <Field
        id={`${prefix}-amount`}
        label={`Line ${index + 1} amount`}
        error={error("amount")}
        className="[&_label]:sr-only"
      >
        <MoneyInput
          {...describedBy(`${prefix}-amount`, error("amount"))}
          value={line.amount}
          allowNegative
          placeholder="Amount"
          onChange={(amount) => onChange({ amount })}
        />
      </Field>
      <Field
        id={`${prefix}-fee`}
        label={`Line ${index + 1} fee`}
        error={error("fee")}
        className="[&_label]:sr-only"
      >
        <MoneyInput
          {...describedBy(`${prefix}-fee`, error("fee"))}
          value={line.fee}
          placeholder="Fee"
          onChange={(fee) => onChange({ fee })}
        />
      </Field>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Remove line ${index + 1}`}
        className="col-start-2 row-start-2 sm:col-start-auto sm:row-start-auto"
        onClick={onRemove}
      >
        <Trash2 aria-hidden />
      </Button>
    </li>
  );
}

const providerOf = (value: string): PaymentIntentProvider | "" =>
  PAYMENT_INTENT_PROVIDERS.find((provider) => provider === value) ?? "";

/** PAY-07: key or paste a gateway payout; it is saved as a draft and matched line by line. */
export function NewSettlement() {
  const router = useRouter();
  const mutation = useOnlinePaymentMutation<GatewaySettlementDto>();
  const accounts = useCashAccounts({ type: "bank", status: "active" });
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<SettlementForm>(() =>
    emptySettlementForm(dhakaToday(), uuidv7()),
  );
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  /** What the last paste added, said beside the lines (a toast would cover the form's actions). */
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const set = (patch: Partial<SettlementForm>) => setForm((current) => ({ ...current, ...patch }));
  const setLine = (key: string, patch: Partial<SettlementLineForm>) =>
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    }));
  const totals = settlementTotals(form.lines);
  const dirty =
    form.provider !== "" ||
    form.reference !== "" ||
    form.net !== null ||
    form.lines.some((line) => line.transactionId !== "" || line.amount !== null);
  const crumbs = [
    { label: "Online payments", href: ROOT },
    { label: "Settlements", href: SETTLEMENTS },
    { label: "New" },
  ];
  return (
    <>
      <PageHeader
        title="New gateway settlement"
        breadcrumbs={crumbs}
        description="Enter one payout from the gateway's settlement report. It is saved as a draft and each line is matched with our payments and refunds; you post it after checking."
      />
      <FormLayout
        dirty={dirty}
        pending={mutation.isPending}
        submitLabel="Save and match"
        stickyActions
        onCancel={() => router.push(SETTLEMENTS)}
        error={
          failure ? (
            <Alert tone="destructive" title="Not saved">
              {failure}
            </Alert>
          ) : null
        }
        onSubmit={(event) => {
          event.preventDefault();
          const found = settlementProblems(form);
          setProblems(found);
          setFailure(null);
          if (Object.keys(found).length > 0) return;
          mutation.mutate(
            { path: "/online-payments/settlements", body: settlementBody(form, id) },
            {
              onSuccess: (settlement) => {
                toast.success("Settlement saved as a draft");
                router.push(`${SETTLEMENTS}/${settlement.id}`);
              },
              onError: (error) => {
                setProblems(fieldErrorsOf(error));
                setFailure(errorMessage(error));
              },
            },
          );
        }}
      >
        <FormSection
          title="Payout"
          description="As the gateway's report and the bank statement show it."
        >
          <Field id="op-provider" label="Gateway" required error={problems.provider}>
            <SelectControl
              id="op-provider"
              value={form.provider}
              onChange={(value) => set({ provider: providerOf(value) })}
              options={PAYMENT_INTENT_PROVIDERS.map((provider) => ({
                value: provider,
                label: PAYMENT_INTENT_PROVIDER_LABELS[provider],
              }))}
              placeholder="Choose the gateway"
            />
          </Field>
          <Field id="op-reference" label="Settlement reference" required error={problems.reference}>
            <Input
              {...describedBy("op-reference", problems.reference)}
              value={form.reference}
              maxLength={REFERENCE_MAX}
              autoComplete="off"
              className="font-mono"
              onChange={(event) => set({ reference: event.target.value })}
            />
          </Field>
          <Field
            id="op-settled-on"
            label="Paid into the bank on"
            required
            error={problems.settledOn}
          >
            <Input
              {...describedBy("op-settled-on", problems.settledOn)}
              type="date"
              value={form.settledOn}
              max={dhakaToday()}
              onChange={(event) => set({ settledOn: event.target.value })}
            />
          </Field>
          <Field
            id="op-account"
            label="Bank account"
            required
            error={problems.cashAccountId}
            hint={
              accounts.data?.length === 0
                ? "No active bank account. Add one under Cash and bank."
                : undefined
            }
          >
            <WithQuickCreate
              entity="cashAccount"
              onCreated={(created) => {
                const cashAccountId = created.id;
                set({ cashAccountId });
              }}
            >
              <SelectControl
                id="op-account"
                value={form.cashAccountId}
                onChange={(cashAccountId) => set({ cashAccountId })}
                options={(accounts.data ?? []).map((account) => ({
                  value: account.id,
                  label: cashAccountLabel(account),
                }))}
                placeholder={accounts.isPending ? "Loading…" : "Choose the account"}
              />
            </WithQuickCreate>
          </Field>
          <Field
            id="op-net"
            label="Net paid in"
            required
            error={problems.net}
            hint="What the bank statement shows arrived."
          >
            <MoneyInput
              {...describedBy("op-net", problems.net)}
              value={form.net}
              allowNegative
              onChange={(net) => set({ net })}
            />
          </Field>
          <Field id="op-note" label="Note">
            <Textarea
              value={form.note}
              rows={2}
              maxLength={NOTE_MAX}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
        </FormSection>
        <FormSection
          title="Lines"
          description="One line per payment (positive) or refund taken back (negative), with the gateway's fee on it."
        >
          <div className="flex flex-col gap-3 md:col-span-2">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setPasting(true)}>
                <ClipboardPaste aria-hidden />
                Paste lines
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => set({ lines: [...form.lines, emptySettlementLine(uuidv7())] })}
              >
                <Plus aria-hidden />
                Add a line
              </Button>
            </div>
            {pasteNote ? (
              <p role="status" className="text-sm text-muted-foreground">
                {pasteNote}
              </p>
            ) : null}
            {problems.lines ? <FormError message={problems.lines} /> : null}
            <div
              className="hidden grid-cols-[minmax(0,1fr)_10rem_8rem_2.5rem] gap-2 text-xs font-medium text-muted-foreground sm:grid"
              aria-hidden
            >
              <span>Transaction id</span>
              <span className="text-right">Amount</span>
              <span className="text-right">Fee</span>
            </div>
            <ol className="flex flex-col gap-2" aria-label="Settlement lines">
              {form.lines.map((line, index) => (
                <LineRow
                  key={line.key}
                  line={line}
                  index={index}
                  problems={problems}
                  onChange={(patch) => setLine(line.key, patch)}
                  onRemove={() =>
                    set({
                      lines:
                        form.lines.length > 1
                          ? form.lines.filter((entry) => entry.key !== line.key)
                          : [emptySettlementLine(uuidv7())],
                    })
                  }
                />
              ))}
            </ol>
            <dl
              className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg border bg-muted/40 p-3 text-sm sm:grid-cols-4"
              aria-label="Totals of the lines"
            >
              <dt className="text-muted-foreground">Lines</dt>
              <dd className="text-right tabular-nums sm:text-left">{totals.counted}</dd>
              <dt className="text-muted-foreground">Gross</dt>
              <dd className="text-right sm:text-left">
                <Money value={totals.gross} />
              </dd>
              <dt className="text-muted-foreground">Fees</dt>
              <dd className="text-right sm:text-left">
                <Money value={totals.fees} />
              </dd>
              <dt className="text-muted-foreground">Gross less fees</dt>
              <dd className="text-right font-medium sm:text-left">
                <Money value={totals.expectedNet} />
              </dd>
            </dl>
          </div>
        </FormSection>
      </FormLayout>
      {pasting ? (
        <PasteDialog
          onClose={() => setPasting(false)}
          onPaste={(lines, skipped) => {
            setPasteNote(pastedLinesText(lines.length, skipped, LINE_WORDS));
            setForm((current) => {
              const kept = current.lines.filter(
                (line) => line.transactionId !== "" || line.amount !== null || line.fee !== null,
              );
              return {
                ...current,
                lines: [...kept, ...lines.map((line) => ({ ...line, key: uuidv7() }))],
              };
            });
          }}
        />
      ) : null}
    </>
  );
}

// One settlement ---------------------------------------------------------------------------------

/** Lines shown at a time; "Show more" adds as many again. */
const LINES_PAGE = 100;

const LINE_CSV: readonly CsvColumn<GatewaySettlementLineDto>[] = [
  { header: "Line", value: (line) => line.lineNo },
  { header: "Transaction", value: (line) => line.transactionId },
  { header: "Match", value: (line) => SETTLEMENT_LINE_MATCH_LABELS[line.match] },
  { header: "Amount", value: (line) => formatTakaPlain(paisa(line.amountPaisa)) },
  { header: "Fee", value: (line) => formatTakaPlain(paisa(line.feePaisa)) },
  {
    header: "Our amount",
    value: (line) =>
      line.expectedPaisa === null ? "" : formatTakaPlain(paisa(line.expectedPaisa)),
  },
  { header: "Branch", value: (line) => line.branch?.code ?? "" },
  { header: "Outlet", value: (line) => line.subMerchantId ?? "" },
];

function TransactionCell({ line }: { line: GatewaySettlementLineDto }) {
  if (!line.intentId) return <span className="font-mono">{line.transactionId}</span>;
  return (
    <Link href={`${ROOT}/intents/${line.intentId}`} className="font-mono hover:underline">
      {line.transactionId}
    </Link>
  );
}

/** PAY-11: the outlet the acquirer named, and the dispute a debit line took back. */
function OutletCell({ line }: { line: GatewaySettlementLineDto }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span>{line.branch?.code ?? "—"}</span>
      {line.subMerchantId ? (
        <span className="font-mono text-xs text-muted-foreground">Outlet {line.subMerchantId}</span>
      ) : null}
      {line.disputeId ? (
        <Link
          href={`${ROOT}/disputes/${line.disputeId}`}
          className="text-xs text-primary hover:underline"
        >
          Open the dispute
        </Link>
      ) : null}
    </span>
  );
}

function OursCell({ line }: { line: GatewaySettlementLineDto }) {
  if (line.match !== "amount_mismatch" || line.expectedPaisa === null) return null;
  return (
    <span className="block text-xs text-muted-foreground">
      Ours <Money value={paisa(line.expectedPaisa)} />
    </span>
  );
}

function LinesTable({ settlement }: { settlement: GatewaySettlementDto }) {
  const [onlyExceptions, setOnlyExceptions] = useState(settlement.exceptionLines > 0);
  const [shown, setShown] = useState(LINES_PAGE);
  const rows = onlyExceptions
    ? settlement.lines.filter((line) => isException(line.match))
    : settlement.lines;
  const visible = rows.slice(0, shown);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {settlement.exceptionLines > 0 ? (
          <SwitchRow
            id="op-only-exceptions"
            label="Only the lines to check"
            description={`${settlement.exceptionLines} of ${settlement.lines.length} lines are not ours, differ in amount, or were settled before.`}
            checked={onlyExceptions}
            onCheckedChange={setOnlyExceptions}
            className="min-w-0 flex-1"
          />
        ) : (
          <p className="text-sm text-muted-foreground">Every line matched a payment or a refund.</p>
        )}
        <Button
          variant="outline"
          onClick={() =>
            downloadText(`settlement-${settlement.reference}.csv`, toCsv(rows, LINE_CSV))
          }
        >
          <Download aria-hidden />
          Download CSV
        </Button>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="No lines to check"
          description="Every line matched a payment or a refund."
        />
      ) : (
        <>
          <ul className="flex flex-col gap-2 sm:hidden" aria-label="Settlement lines">
            {visible.map((line) => (
              <li key={line.id} className="flex flex-col gap-1 rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <TransactionCell line={line} />
                  <LineMatch match={line.match} />
                </div>
                <span className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">
                    Line {line.lineNo} · fee <Money value={paisa(line.feePaisa)} />
                  </span>
                  <OutletCell line={line} />
                  <span className="text-right">
                    <Money value={paisa(line.amountPaisa)} />
                    <OursCell line={line} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="hidden rounded-lg border sm:block">
            <Table>
              <caption className="sr-only">Settlement lines</caption>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Transaction</TableHead>
                  <TableHead>Match</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Fee</TableHead>
                  <TableHead>Branch / outlet</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell className="tabular-nums">{line.lineNo}</TableCell>
                    <TableCell>
                      <TransactionCell line={line} />
                    </TableCell>
                    <TableCell>
                      <LineMatch match={line.match} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(line.amountPaisa)} />
                      <OursCell line={line} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(line.feePaisa)} />
                    </TableCell>
                    <TableCell>
                      <OutletCell line={line} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {rows.length > shown ? (
            <Button
              variant="outline"
              className="self-center"
              onClick={() => setShown((current) => current + LINES_PAGE)}
            >
              Show more ({rows.length - shown} left)
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}

function PostDialog({
  settlement,
  onClose,
}: {
  settlement: GatewaySettlementDto;
  onClose: () => void;
}) {
  const mutation = useOnlinePaymentMutation<GatewaySettlementDto>();
  const exceptions = settlement.exceptionLines > 0;
  const [accept, setAccept] = useState(false);
  const [note, setNote] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const noteMissing = exceptions && accept && note.trim() === "";
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setFailure(null);
            if (exceptions && !accept) {
              setFailure("Lines still need checking. Accept them below to post anyway.");
              return;
            }
            if (noteMissing) {
              setFailure("Say why the lines that do not match are accepted.");
              return;
            }
            mutation.mutate(
              {
                path: `/online-payments/settlements/${settlement.id}/post`,
                body: { acceptExceptions: exceptions && accept, note: note.trim() || null },
              },
              {
                onSuccess: () => {
                  toast.success("Settlement posted");
                  onClose();
                },
                onError: (error) => setFailure(errorMessage(error)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Post settlement {settlement.reference}?</DialogTitle>
            <DialogDescription>
              <Money value={paisa(settlement.netPaisa)} /> moves from the gateway clearing account
              into {settlement.cashAccount.name}, and the fees of{" "}
              <Money value={paisa(settlement.feePaisa)} /> are booked as gateway charges. A posted
              settlement is corrected by a journal, not edited.
            </DialogDescription>
          </DialogHeader>
          {exceptions ? (
            <>
              <Alert tone="warning" title={`${settlement.exceptionLines} lines do not match`}>
                Posting them anyway books money we cannot explain as other income, and money missing
                as gateway charges.
              </Alert>
              <SwitchRow
                id="op-accept"
                label="Post the lines that do not match"
                checked={accept}
                onCheckedChange={setAccept}
              />
            </>
          ) : null}
          <Field
            id="op-post-note"
            label="Note"
            required={exceptions && accept}
            error={noteMissing && failure ? "Say why" : undefined}
          >
            <Textarea
              {...describedBy("op-post-note", noteMissing && failure ? "Say why" : undefined)}
              value={note}
              rows={2}
              maxLength={NOTE_MAX}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <FormError message={failure} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              <Send aria-hidden />
              Post settlement
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SettlementDetails({ settlement }: { settlement: GatewaySettlementDto }) {
  return (
    <DetailList
      rows={[
        { label: "Gateway", value: PAYMENT_INTENT_PROVIDER_LABELS[settlement.provider] },
        {
          label: "Reference",
          value: <span className="font-mono">{settlement.reference}</span>,
        },
        { label: "Paid into the bank on", value: formatDate(settlement.settledOn) },
        { label: "Bank account", value: settlement.cashAccount.name },
        { label: "Gross", value: <Money value={paisa(settlement.grossPaisa)} /> },
        { label: "Fees", value: <Money value={paisa(settlement.feePaisa)} /> },
        { label: "Net", value: <Money value={paisa(settlement.netPaisa)} /> },
        {
          label: "Lines",
          value: `${settlement.matchedLines} matched, ${settlement.exceptionLines} to check`,
        },
        ...(settlement.note ? [{ label: "Note", value: settlement.note }] : []),
        ...(settlement.journalEntryId
          ? [
              {
                label: "Journal entry",
                value: (
                  <Link
                    href={`/accounting/journals/${settlement.journalEntryId}`}
                    className="hover:underline"
                  >
                    Open the entry
                  </Link>
                ),
              },
            ]
          : []),
        {
          label: "Keyed by",
          value: `${settlement.createdBy.name}, ${formatDateTime(settlement.createdAt)}`,
        },
        ...(settlement.postedBy && settlement.postedAt
          ? [
              {
                label: "Posted by",
                value: `${settlement.postedBy.name}, ${formatDateTime(settlement.postedAt)}`,
              },
            ]
          : []),
      ]}
    />
  );
}

/** One payout: its lines and how they matched; a draft is posted or cancelled. */
export function SettlementPage({ id }: { id: string }) {
  const { can } = useSession();
  const query = useSettlement(id);
  const cancel = useOnlinePaymentMutation<GatewaySettlementDto>();
  const [posting, setPosting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const crumbs = [
    { label: "Online payments", href: ROOT },
    { label: "Settlements", href: SETTLEMENTS },
  ];
  if (!query.data)
    return (
      <>
        <PageHeader title="Settlement" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  const settlement = query.data;
  const editable = can("payment_gateway.reconcile") && settlement.status === "draft";
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{settlement.reference}</span>}
        breadcrumbs={[...crumbs, { label: settlement.reference }]}
        status={<SettlementStatus status={settlement.status} />}
        facts={[
          { label: "Gateway", value: PAYMENT_INTENT_PROVIDER_LABELS[settlement.provider] },
          { label: "Paid in", value: formatDate(settlement.settledOn) },
          { label: "Net", value: <Money value={paisa(settlement.netPaisa)} /> },
          { label: "Fees", value: <Money value={paisa(settlement.feePaisa)} /> },
        ]}
        primaryAction={
          editable ? (
            <Button onClick={() => setPosting(true)}>
              <Send aria-hidden />
              Post
            </Button>
          ) : undefined
        }
        actions={
          editable
            ? [
                {
                  label: "Cancel settlement",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setCancelling(true),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "lines",
            label: `Lines (${settlement.lines.length})`,
            content: <LinesTable settlement={settlement} />,
          },
          {
            value: "details",
            label: "Details",
            content: <SettlementDetails settlement={settlement} />,
          },
        ]}
        timeline={{ entityType: "payment_settlement", entityId: settlement.id }}
      />
      {posting ? <PostDialog settlement={settlement} onClose={() => setPosting(false)} /> : null}
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title="Cancel this settlement?"
        description="The draft is kept as cancelled and its lines are freed for another settlement. Nothing was posted."
        confirmLabel="Cancel settlement"
        destructive
        pending={cancel.isPending}
        onConfirm={() =>
          cancel.mutate(
            { path: `/online-payments/settlements/${settlement.id}/cancel`, body: {} },
            {
              onSuccess: () => {
                toast.success("Settlement cancelled");
                setCancelling(false);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}
