"use client";

import {
  COURIER_PROVIDER_LABELS,
  COURIER_PROVIDERS,
  COURIER_REMITTANCE_STATUS_LABELS,
  COURIER_REMITTANCE_STATUSES,
  formatTakaPlain,
  paisa,
  REMITTANCE_LINE_MATCH_LABELS,
  uuidv7,
  type CourierRemittanceDto,
  type CourierRemittanceLineDto,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { ClipboardPaste, Download, HandCoins, Plus, Send, Trash2, XCircle } from "lucide-react";
import Link from "next/link";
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
import { formatDate, formatDateTime } from "@/lib/format";
import { pastedLinesText } from "@/lib/pasted-lines";
import { dhakaToday } from "@/features/online-payments/model";
import { DetailList } from "@/features/online-payments/shared-ui";
import { courierKeys, useCourierMutation, useRemittance } from "./api";
import {
  courierOf,
  emptyRemittanceForm,
  emptyRemittanceLine,
  isRemittanceException,
  parseRemittanceLines,
  remittanceBody,
  remittanceProblems,
  remittanceTotals,
  type RemittanceForm,
  type RemittanceLineForm,
} from "./model";
import { RemittanceMatch, RemittanceStatus } from "./shared-ui";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const ANY = "any";
const fromAny = (value: string) => (value === ANY ? "" : value);
const ROOT = "/couriers";
const REMITTANCES = `${ROOT}/remittances`;
const NOTE_MAX = 500;
const REFERENCE_MAX = 60;

/** INT-03: each cash-on-delivery payout a courier made into the bank, parcel by parcel. */
export function RemittancesList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<CourierRemittanceDto>({
    screen: "couriers.remittances",
    path: "/couriers/remittances",
    queryKey: (query) => [...courierKeys.remittances, "list", query],
    sort: "-paidOn",
    filters: { courier: "", status: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<CourierRemittanceDto>[] = [
    {
      id: "reference",
      header: "Remittance",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <span className="font-mono whitespace-nowrap">{row.original.reference}</span>
          <span className="text-xs text-muted-foreground">
            {COURIER_PROVIDER_LABELS[row.original.courier]}
          </span>
        </span>
      ),
      meta: { label: "Remittance", csv: (remittance) => remittance.reference },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <RemittanceStatus status={row.original.status} />,
      meta: {
        label: "Status",
        csv: (remittance) => COURIER_REMITTANCE_STATUS_LABELS[remittance.status],
      },
    },
    {
      id: "paidOn",
      header: "Paid in",
      cell: ({ row }) => formatDate(row.original.paidOn),
      meta: { label: "Paid in", sortField: "paidOn", csv: (remittance) => remittance.paidOn },
    },
    {
      id: "account",
      header: "Bank account",
      cell: ({ row }) => row.original.cashAccount.name,
      meta: {
        label: "Bank account",
        lowPriority: true,
        csv: (remittance) => remittance.cashAccount.name,
      },
    },
    {
      id: "lines",
      header: "Parcels",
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
        label: "Parcels",
        lowPriority: true,
        csv: (remittance) => `${remittance.matchedLines}/${remittance.exceptionLines}`,
      },
    },
    {
      id: "fees",
      header: "Charges",
      cell: ({ row }) => <Money value={paisa(row.original.feePaisa)} />,
      meta: {
        label: "Charges",
        align: "right",
        lowPriority: true,
        csv: (remittance) => formatTakaPlain(paisa(remittance.feePaisa)),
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
        csv: (remittance) => formatTakaPlain(paisa(remittance.netPaisa)),
      },
    },
  ];
  return (
    <>
      <PageHeader
        title="Courier remittances"
        description="The cash couriers collected at the door, less their charges, as they paid it into the bank. Posting moves the cash from the courier's account into the bank and books the charges."
        primaryAction={
          can("payment_gateway.reconcile") ? (
            <Button asChild>
              <Link href={`${REMITTANCES}/new`}>
                <Plus aria-hidden />
                New remittance
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(remittance) => remittance.id}
        caption="Courier remittances"
        exportName="courier-remittances"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Payment reference",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "courier",
                label: "Courier",
                value: state.filters.courier || ANY,
                options: [
                  { value: ANY, label: "Any courier" },
                  ...COURIER_PROVIDERS.map((courier) => ({
                    value: courier,
                    label: COURIER_PROVIDER_LABELS[courier],
                  })),
                ],
                onChange: (value) => update({ courier: fromAny(value) }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status || ANY,
                options: [
                  { value: ANY, label: "Any status" },
                  ...COURIER_REMITTANCE_STATUSES.map((status) => ({
                    value: status,
                    label: COURIER_REMITTANCE_STATUS_LABELS[status],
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
        onOpen={(remittance) => router.push(`${REMITTANCES}/${remittance.id}`)}
        renderCard={(remittance) => (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="font-mono">{remittance.reference}</span>
              <RemittanceStatus status={remittance.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                {COURIER_PROVIDER_LABELS[remittance.courier]} · {formatDate(remittance.paidOn)}
              </span>
              <Money value={paisa(remittance.netPaisa)} />
            </span>
            {remittance.exceptionLines > 0 ? (
              <span className="text-xs text-destructive-strong">
                {remittance.exceptionLines} parcels to check
              </span>
            ) : null}
          </div>
        )}
        empty={
          <EmptyState
            icon={HandCoins}
            title={screen.filtered ? "No remittances match" : "No remittances yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Key in or paste each payout from the courier's payment sheet when it reaches the bank."
            }
          />
        }
      />
    </>
  );
}

// A new remittance -------------------------------------------------------------------------------

const PARCEL_WORDS = { one: "parcel", other: "parcels" };

function PasteDialog({
  onClose,
  onPaste,
}: {
  onClose: () => void;
  onPaste: (lines: readonly Omit<RemittanceLineForm, "key">[], skipped: readonly number[]) => void;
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
            const pasted = parseRemittanceLines(text);
            if (pasted.lines.length === 0) {
              setProblem("No row could be read. Each row needs a consignment id and the cash.");
              return;
            }
            onPaste(pasted.lines, pasted.skipped);
            onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>Paste parcels</DialogTitle>
            <DialogDescription>
              Copy the columns consignment id, cash collected and charge from the courier&apos;s
              payment sheet or a spreadsheet. A returned parcel has cash 0 and its return charge. A
              heading row is skipped.
            </DialogDescription>
          </DialogHeader>
          <Field id="cr-paste" label="Rows" required error={problem ?? undefined}>
            <Textarea
              {...describedBy("cr-paste", problem ?? undefined)}
              value={text}
              rows={8}
              className="font-mono text-xs"
              placeholder={"SF1204551\t1250\t70\nSF1204552\t0\t130"}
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
              Add the parcels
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
  line: RemittanceLineForm;
  index: number;
  problems: Record<string, string>;
  onChange: (patch: Partial<RemittanceLineForm>) => void;
  onRemove: () => void;
}) {
  const prefix = `cr-line-${line.key}`;
  const error = (field: string) => problems[`line.${line.key}.${field}`];
  return (
    <li className="grid grid-cols-[1fr_auto] gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_10rem_8rem_auto] sm:items-start sm:border-0 sm:p-0">
      <Field
        id={`${prefix}-id`}
        label={`Parcel ${index + 1} consignment id`}
        error={error("consignmentId")}
        className="col-span-2 sm:col-span-1 [&_label]:sr-only"
      >
        <Input
          {...describedBy(`${prefix}-id`, error("consignmentId"))}
          value={line.consignmentId}
          maxLength={REFERENCE_MAX}
          autoComplete="off"
          className="font-mono"
          placeholder="Consignment id"
          onChange={(event) => onChange({ consignmentId: event.target.value })}
        />
      </Field>
      <Field
        id={`${prefix}-cod`}
        label={`Parcel ${index + 1} cash`}
        error={error("cod")}
        className="[&_label]:sr-only"
      >
        <MoneyInput
          {...describedBy(`${prefix}-cod`, error("cod"))}
          value={line.cod}
          placeholder="Cash"
          onChange={(cod) => onChange({ cod })}
        />
      </Field>
      <Field
        id={`${prefix}-fee`}
        label={`Parcel ${index + 1} charge`}
        error={error("fee")}
        className="[&_label]:sr-only"
      >
        <MoneyInput
          {...describedBy(`${prefix}-fee`, error("fee"))}
          value={line.fee}
          placeholder="Charge"
          onChange={(fee) => onChange({ fee })}
        />
      </Field>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Remove parcel ${index + 1}`}
        className="col-start-2 row-start-2 sm:col-start-auto sm:row-start-auto"
        onClick={onRemove}
      >
        <Trash2 aria-hidden />
      </Button>
    </li>
  );
}

/** INT-03: key or paste a courier's payout; it is saved as a draft and matched parcel by parcel. */
export function NewRemittance() {
  const router = useRouter();
  const mutation = useCourierMutation<CourierRemittanceDto>();
  const accounts = useCashAccounts({ type: "bank", status: "active" });
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<RemittanceForm>(() =>
    emptyRemittanceForm(dhakaToday(), uuidv7()),
  );
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  /** What the last paste added, said beside the lines (a toast would cover the form's actions). */
  const [pasteNote, setPasteNote] = useState<string | null>(null);
  const set = (patch: Partial<RemittanceForm>) => setForm((current) => ({ ...current, ...patch }));
  const setLine = (key: string, patch: Partial<RemittanceLineForm>) =>
    setForm((current) => ({
      ...current,
      lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    }));
  const totals = remittanceTotals(form.lines);
  const dirty =
    form.courier !== "" ||
    form.reference !== "" ||
    form.net !== null ||
    form.lines.some((line) => line.consignmentId !== "" || line.cod !== null);
  const crumbs = [
    { label: "Couriers", href: ROOT },
    { label: "Remittances", href: REMITTANCES },
    { label: "New" },
  ];
  return (
    <>
      <PageHeader
        title="New courier remittance"
        breadcrumbs={crumbs}
        description="Enter one payout from the courier's payment sheet. It is saved as a draft and each parcel is matched with our bookings; you post it after checking."
      />
      <FormLayout
        dirty={dirty}
        pending={mutation.isPending}
        submitLabel="Save and match"
        stickyActions
        onCancel={() => router.push(REMITTANCES)}
        error={
          failure ? (
            <Alert tone="destructive" title="Not saved">
              {failure}
            </Alert>
          ) : null
        }
        onSubmit={(event) => {
          event.preventDefault();
          const found = remittanceProblems(form);
          setProblems(found);
          setFailure(null);
          if (Object.keys(found).length > 0) return;
          mutation.mutate(
            { path: "/couriers/remittances", body: remittanceBody(form, id) },
            {
              onSuccess: (remittance) => {
                toast.success("Remittance saved as a draft");
                router.push(`${REMITTANCES}/${remittance.id}`);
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
          description="As the courier's payment sheet and the bank statement show it."
        >
          <Field id="cr-courier" label="Courier" required error={problems.courier}>
            <SelectControl
              id="cr-courier"
              value={form.courier}
              onChange={(value) => set({ courier: courierOf(value) })}
              options={COURIER_PROVIDERS.map((courier) => ({
                value: courier,
                label: COURIER_PROVIDER_LABELS[courier],
              }))}
              placeholder="Choose the courier"
              invalid={Boolean(problems.courier)}
            />
          </Field>
          <Field id="cr-reference" label="Payment reference" required error={problems.reference}>
            <Input
              {...describedBy("cr-reference", problems.reference)}
              value={form.reference}
              maxLength={REFERENCE_MAX}
              autoComplete="off"
              className="font-mono"
              onChange={(event) => set({ reference: event.target.value })}
            />
          </Field>
          <Field id="cr-paid-on" label="Paid into the bank on" required error={problems.paidOn}>
            <Input
              {...describedBy("cr-paid-on", problems.paidOn)}
              type="date"
              value={form.paidOn}
              max={dhakaToday()}
              onChange={(event) => set({ paidOn: event.target.value })}
            />
          </Field>
          <Field
            id="cr-account"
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
                id="cr-account"
                value={form.cashAccountId}
                onChange={(cashAccountId) => set({ cashAccountId })}
                options={(accounts.data ?? []).map((account) => ({
                  value: account.id,
                  label: cashAccountLabel(account),
                }))}
                placeholder={accounts.isPending ? "Loading…" : "Choose the account"}
                invalid={Boolean(problems.cashAccountId)}
              />
            </WithQuickCreate>
          </Field>
          <Field
            id="cr-net"
            label="Net paid in"
            required
            error={problems.net}
            hint="What the bank statement shows arrived; negative when the charges were more."
          >
            <MoneyInput
              {...describedBy("cr-net", problems.net)}
              value={form.net}
              allowNegative
              onChange={(net) => set({ net })}
            />
          </Field>
          <Field id="cr-note" label="Note">
            <Textarea
              value={form.note}
              rows={2}
              maxLength={NOTE_MAX}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
        </FormSection>
        <FormSection
          title="Parcels"
          description="One line per parcel: the cash the courier collected (0 when paid or returned) and its charge."
        >
          <div className="flex flex-col gap-3 md:col-span-2">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setPasting(true)}>
                <ClipboardPaste aria-hidden />
                Paste parcels
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => set({ lines: [...form.lines, emptyRemittanceLine(uuidv7())] })}
              >
                <Plus aria-hidden />
                Add a parcel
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
              <span>Consignment id</span>
              <span className="text-right">Cash</span>
              <span className="text-right">Charge</span>
            </div>
            <ol className="flex flex-col gap-2" aria-label="Remittance parcels">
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
                          : [emptyRemittanceLine(uuidv7())],
                    })
                  }
                />
              ))}
            </ol>
            <dl
              className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg border bg-muted/40 p-3 text-sm sm:grid-cols-4"
              aria-label="Totals of the parcels"
            >
              <dt className="text-muted-foreground">Parcels</dt>
              <dd className="text-right tabular-nums sm:text-left">{totals.counted}</dd>
              <dt className="text-muted-foreground">Cash</dt>
              <dd className="text-right sm:text-left">
                <Money value={totals.cod} />
              </dd>
              <dt className="text-muted-foreground">Charges</dt>
              <dd className="text-right sm:text-left">
                <Money value={totals.fees} />
              </dd>
              <dt className="text-muted-foreground">Cash less charges</dt>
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
            setPasteNote(pastedLinesText(lines.length, skipped, PARCEL_WORDS));
            setForm((current) => {
              const kept = current.lines.filter(
                (line) => line.consignmentId !== "" || line.cod !== null || line.fee !== null,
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

// One remittance ---------------------------------------------------------------------------------

/** Lines shown at a time; "Show more" adds as many again. */
const LINES_PAGE = 100;

const LINE_CSV: readonly CsvColumn<CourierRemittanceLineDto>[] = [
  { header: "Line", value: (line) => line.lineNo },
  { header: "Consignment", value: (line) => line.consignmentId },
  { header: "Order", value: (line) => line.order?.number ?? "" },
  { header: "Match", value: (line) => REMITTANCE_LINE_MATCH_LABELS[line.match] },
  { header: "Cash", value: (line) => formatTakaPlain(paisa(line.codPaisa)) },
  { header: "Charge", value: (line) => formatTakaPlain(paisa(line.feePaisa)) },
  {
    header: "Our cash",
    value: (line) =>
      line.expectedPaisa === null ? "" : formatTakaPlain(paisa(line.expectedPaisa)),
  },
  { header: "Branch", value: (line) => line.branch?.code ?? "" },
];

function ParcelCell({ line }: { line: CourierRemittanceLineDto }) {
  return (
    <span className="flex flex-col gap-0.5">
      {line.bookingId ? (
        <Link href={`${ROOT}/${line.bookingId}`} className="font-mono hover:underline">
          {line.consignmentId}
        </Link>
      ) : (
        <span className="font-mono">{line.consignmentId}</span>
      )}
      {line.order ? (
        <span className="text-xs text-muted-foreground">Order {line.order.number}</span>
      ) : null}
    </span>
  );
}

function OursCell({ line }: { line: CourierRemittanceLineDto }) {
  if (line.match !== "amount_mismatch" || line.expectedPaisa === null) return null;
  return (
    <span className="block text-xs text-muted-foreground">
      Ours <Money value={paisa(line.expectedPaisa)} />
    </span>
  );
}

function LinesTable({ remittance }: { remittance: CourierRemittanceDto }) {
  const [onlyExceptions, setOnlyExceptions] = useState(remittance.exceptionLines > 0);
  const [shown, setShown] = useState(LINES_PAGE);
  const rows = onlyExceptions
    ? remittance.lines.filter((line) => isRemittanceException(line.match))
    : remittance.lines;
  const visible = rows.slice(0, shown);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {remittance.exceptionLines > 0 ? (
          <SwitchRow
            id="cr-only-exceptions"
            label="Only the parcels to check"
            description={`${remittance.exceptionLines} of ${remittance.lines.length} parcels are not ours, differ in cash, are not delivered in our records, or were remitted before.`}
            checked={onlyExceptions}
            onCheckedChange={setOnlyExceptions}
            className="min-w-0 flex-1"
          />
        ) : (
          <p className="text-sm text-muted-foreground">Every parcel matched a delivered booking.</p>
        )}
        <Button
          variant="outline"
          onClick={() =>
            downloadText(`remittance-${remittance.reference}.csv`, toCsv(rows, LINE_CSV))
          }
        >
          <Download aria-hidden />
          Download CSV
        </Button>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="No parcels to check"
          description="Every parcel matched a delivered booking."
        />
      ) : (
        <>
          <ul className="flex flex-col gap-2 sm:hidden" aria-label="Remittance parcels">
            {visible.map((line) => (
              <li key={line.id} className="flex flex-col gap-1 rounded-lg border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <ParcelCell line={line} />
                  <RemittanceMatch match={line.match} />
                </div>
                <span className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">
                    Line {line.lineNo} · charge <Money value={paisa(line.feePaisa)} />
                  </span>
                  <span className="text-right">
                    <Money value={paisa(line.codPaisa)} />
                    <OursCell line={line} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="hidden rounded-lg border sm:block">
            <Table>
              <caption className="sr-only">Remittance parcels</caption>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Parcel</TableHead>
                  <TableHead>Match</TableHead>
                  <TableHead className="text-right">Cash</TableHead>
                  <TableHead className="text-right">Charge</TableHead>
                  <TableHead>Branch</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((line) => (
                  <TableRow key={line.id}>
                    <TableCell className="tabular-nums">{line.lineNo}</TableCell>
                    <TableCell>
                      <ParcelCell line={line} />
                    </TableCell>
                    <TableCell>
                      <RemittanceMatch match={line.match} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(line.codPaisa)} />
                      <OursCell line={line} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(line.feePaisa)} />
                    </TableCell>
                    <TableCell>{line.branch?.code ?? "—"}</TableCell>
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
  remittance,
  onClose,
}: {
  remittance: CourierRemittanceDto;
  onClose: () => void;
}) {
  const mutation = useCourierMutation<CourierRemittanceDto>();
  const exceptions = remittance.exceptionLines > 0;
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
              setFailure("Parcels still need checking. Accept them below to post anyway.");
              return;
            }
            if (noteMissing) {
              setFailure("Say why the parcels that do not match are accepted.");
              return;
            }
            mutation.mutate(
              {
                path: `/couriers/remittances/${remittance.id}/post`,
                body: { acceptExceptions: exceptions && accept, note: note.trim() || null },
              },
              {
                onSuccess: () => {
                  toast.success("Remittance posted");
                  onClose();
                },
                onError: (error) => setFailure(errorMessage(error)),
              },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>Post remittance {remittance.reference}?</DialogTitle>
            <DialogDescription>
              <Money value={paisa(remittance.netPaisa)} /> moves from what{" "}
              {COURIER_PROVIDER_LABELS[remittance.courier]} owes us into{" "}
              {remittance.cashAccount.name}, and its charges of{" "}
              <Money value={paisa(remittance.feePaisa)} /> are booked as courier charges. A posted
              remittance is corrected by a journal, not edited.
            </DialogDescription>
          </DialogHeader>
          {exceptions ? (
            <>
              <Alert tone="warning" title={`${remittance.exceptionLines} parcels do not match`}>
                Posting them anyway books cash we cannot explain as other income, and charges on
                them as courier charges.
              </Alert>
              <SwitchRow
                id="cr-accept"
                label="Post the parcels that do not match"
                checked={accept}
                onCheckedChange={setAccept}
              />
            </>
          ) : null}
          <Field
            id="cr-post-note"
            label="Note"
            required={exceptions && accept}
            error={noteMissing && failure ? "Say why" : undefined}
          >
            <Textarea
              {...describedBy("cr-post-note", noteMissing && failure ? "Say why" : undefined)}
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
              Post remittance
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemittanceDetails({ remittance }: { remittance: CourierRemittanceDto }) {
  return (
    <DetailList
      rows={[
        { label: "Courier", value: COURIER_PROVIDER_LABELS[remittance.courier] },
        {
          label: "Reference",
          value: <span className="font-mono">{remittance.reference}</span>,
        },
        { label: "Paid into the bank on", value: formatDate(remittance.paidOn) },
        { label: "Bank account", value: remittance.cashAccount.name },
        { label: "Cash collected", value: <Money value={paisa(remittance.codPaisa)} /> },
        { label: "Charges", value: <Money value={paisa(remittance.feePaisa)} /> },
        { label: "Net", value: <Money value={paisa(remittance.netPaisa)} /> },
        {
          label: "Parcels",
          value: `${remittance.matchedLines} matched, ${remittance.exceptionLines} to check`,
        },
        ...(remittance.note ? [{ label: "Note", value: remittance.note }] : []),
        ...(remittance.journalEntryId
          ? [
              {
                label: "Journal entry",
                value: (
                  <Link
                    href={`/accounting/journals/${remittance.journalEntryId}`}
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
          value: `${remittance.createdBy.name}, ${formatDateTime(remittance.createdAt)}`,
        },
        ...(remittance.postedBy && remittance.postedAt
          ? [
              {
                label: "Posted by",
                value: `${remittance.postedBy.name}, ${formatDateTime(remittance.postedAt)}`,
              },
            ]
          : []),
      ]}
    />
  );
}

/** One courier payout: its parcels and how they matched; a draft is posted or cancelled. */
export function RemittancePage({ id }: { id: string }) {
  const { can } = useSession();
  const query = useRemittance(id);
  const cancel = useCourierMutation<CourierRemittanceDto>();
  const [posting, setPosting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const crumbs = [
    { label: "Couriers", href: ROOT },
    { label: "Remittances", href: REMITTANCES },
  ];
  if (!query.data)
    return (
      <>
        <PageHeader title="Remittance" breadcrumbs={crumbs} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  const remittance = query.data;
  const editable = can("payment_gateway.reconcile") && remittance.status === "draft";
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{remittance.reference}</span>}
        breadcrumbs={[...crumbs, { label: remittance.reference }]}
        status={<RemittanceStatus status={remittance.status} />}
        facts={[
          { label: "Courier", value: COURIER_PROVIDER_LABELS[remittance.courier] },
          { label: "Paid in", value: formatDate(remittance.paidOn) },
          { label: "Net", value: <Money value={paisa(remittance.netPaisa)} /> },
          { label: "Charges", value: <Money value={paisa(remittance.feePaisa)} /> },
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
                  label: "Cancel remittance",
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
            label: `Parcels (${remittance.lines.length})`,
            content: <LinesTable remittance={remittance} />,
          },
          {
            value: "details",
            label: "Details",
            content: <RemittanceDetails remittance={remittance} />,
          },
        ]}
        timeline={{ entityType: "courier_remittance", entityId: remittance.id }}
      />
      {posting ? <PostDialog remittance={remittance} onClose={() => setPosting(false)} /> : null}
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title="Cancel this remittance?"
        description="The draft is kept as cancelled and its parcels are freed for another remittance. Nothing was posted."
        confirmLabel="Cancel remittance"
        destructive
        pending={cancel.isPending}
        onConfirm={() =>
          cancel.mutate(
            { path: `/couriers/remittances/${remittance.id}/cancel`, body: {} },
            {
              onSuccess: () => {
                toast.success("Remittance cancelled");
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
