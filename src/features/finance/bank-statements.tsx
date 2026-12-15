"use client";

import {
  paisa,
  type AccountDto,
  type BankJournalLineDto,
  type BankLineStatus,
  type BankReconciliationDto,
  type BankStatementDto,
  type BankStatementLineDto,
  type Paisa,
  MAX_IMPORT_FILE_BYTES,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { FileUp, Landmark, Link2, Link2Off, Lock, Plus, Sparkles, Wand2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { accountKeys } from "@/features/accounting/account-keys";
import { sourceLabel } from "@/features/accounting/journals";
import { useCashAccounts } from "@/features/cash/api";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { fileSizeProblem } from "@/lib/file-limits";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  BANK_LINE_STATUS,
  direction,
  reconciliationSteps,
  statementProgress,
} from "./bank-rec-model";
import { detailedError, financeKeys } from "./common";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const route = (id: string) => `/cash/bank-statements/${id}`;
const keys = {
  one: (id: string) => financeKeys.one("bank-statements", id),
  report: (id: string) => ["finance", "bank-statements", "report", id] as const,
};

/** A signed amount as money in (green) or out. */
function Signed({ amountPaisa }: { amountPaisa: number }) {
  const into = direction(amountPaisa) === "in";
  return (
    <span className={into ? "text-success-strong" : undefined}>
      {into ? "+" : "−"}
      <Money value={paisa(Math.abs(amountPaisa))} className="text-inherit" />
    </span>
  );
}

function periodText(statement: Pick<BankStatementDto, "periodFrom" | "periodTo">) {
  return `${formatDate(statement.periodFrom)} – ${formatDate(statement.periodTo)}`;
}

/** FIN-03: imported bank statements and how far each is reconciled. */
export function BankStatementsList() {
  const router = useRouter();
  const banks = useCashAccounts({ type: "bank", status: "all" });
  const [importing, setImporting] = useState(false);
  const screen = useListScreen<BankStatementDto>({
    screen: "cash.bank-statements",
    path: "/bank-statements",
    queryKey: (query) => financeKeys.list("bank-statements", query),
    sort: "-periodTo",
    filters: { cashAccountId: "", reconciled: "all" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<BankStatementDto>[] = [
    {
      id: "period",
      header: "Period",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-medium hover:underline">
          {periodText(row.original)}
        </Link>
      ),
      meta: {
        label: "Period",
        sortField: "periodTo",
        csv: (entry) => `${entry.periodFrom} to ${entry.periodTo}`,
      },
    },
    {
      id: "account",
      header: "Bank account",
      cell: ({ row }) => row.original.cashAccount.name,
      meta: { label: "Bank account", csv: (entry) => entry.cashAccount.name },
    },
    {
      id: "closing",
      header: "Closing",
      cell: ({ row }) => <Money value={paisa(row.original.closingPaisa)} />,
      meta: { label: "Closing", align: "right", csv: (entry) => entry.closingPaisa / 100 },
    },
    {
      id: "progress",
      header: "Matched",
      cell: ({ row }) => {
        const progress = statementProgress(row.original.counts);
        return `${progress.done} of ${progress.total}`;
      },
      meta: {
        label: "Matched",
        csv: (entry) =>
          `${statementProgress(entry.counts).done}/${statementProgress(entry.counts).total}`,
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) =>
        row.original.reconciledAt ? (
          <StatusBadge status="locked" label="Reconciled" />
        ) : (
          <StatusBadge status="pending" label="Open" />
        ),
      meta: { label: "Status", csv: (entry) => (entry.reconciledAt ? "Reconciled" : "Open") },
    },
  ];
  return (
    <>
      <PageHeader
        title="Bank statements"
        description="Import a bank's statement, match each line to the books, and reconcile the account."
        primaryAction={
          <Button onClick={() => setImporting(true)}>
            <FileUp aria-hidden />
            Import statement
          </Button>
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Bank statements"
        exportName="bank-statements"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "cashAccountId",
                label: "Bank account",
                value: state.filters.cashAccountId || "any",
                options: [
                  { value: "any", label: "Every bank account" },
                  ...(banks.data ?? []).map((bank) => ({ value: bank.id, label: bank.name })),
                ],
                onChange: (value) => update({ cashAccountId: value === "any" ? "" : value }),
              },
              {
                key: "reconciled",
                label: "Status",
                value: state.filters.reconciled || "all",
                options: [
                  { value: "all", label: "Open and reconciled" },
                  { value: "no", label: "Open" },
                  { value: "yes", label: "Reconciled" },
                ],
                onChange: (value) => update({ reconciled: value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => {
          const progress = statementProgress(entry.counts);
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{entry.cashAccount.name}</span>
                {entry.reconciledAt ? (
                  <StatusBadge status="locked" label="Reconciled" />
                ) : (
                  <StatusBadge status="pending" label="Open" />
                )}
              </div>
              <span className="text-sm">{periodText(entry)}</span>
              <span className="text-sm text-muted-foreground">
                {progress.done} of {progress.total} matched · closing{" "}
                <Money value={paisa(entry.closingPaisa)} />
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={Landmark}
            title={screen.filtered ? "No statements match" : "No bank statements yet"}
            description="Download the statement from the bank's internet banking as CSV or Excel and import it here."
          />
        }
      />
      <Dialog open={importing} onOpenChange={setImporting}>
        <DialogContent>
          {importing ? (
            <ImportForm
              onDone={(statement) => {
                setImporting(false);
                if (statement) router.push(route(statement.id));
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** "Row 12: …" lines from an import's validation issues. */
function importProblems(error: unknown): string[] {
  if (!(error instanceof ApiError)) return [];
  return error.fieldErrors.map((issue) =>
    issue.path.startsWith("rows.") ? `Row ${issue.path.slice(5)}: ${issue.message}` : issue.message,
  );
}

function ImportForm({ onDone }: { onDone: (statement: BankStatementDto | null) => void }) {
  const queryClient = useQueryClient();
  const banks = useCashAccounts({ type: "bank", status: "active" });
  const [cashAccountId, setCashAccountId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [opening, setOpening] = useState<Paisa | null>(null);
  const [closing, setClosing] = useState<Paisa | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set("cashAccountId", cashAccountId);
      if (opening !== null) form.set("openingPaisa", String(opening));
      if (closing !== null) form.set("closingPaisa", String(closing));
      if (file) form.set("file", file);
      return api.upload<BankStatementDto>("/bank-statements", form);
    },
    onSuccess: async (statement) => {
      await queryClient.invalidateQueries({ queryKey: financeKeys.all });
      toast.success(`${statement.lines?.length ?? 0} lines imported`);
      onDone(statement);
    },
  });
  const rows = importProblems(upload.error);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!cashAccountId) return setProblem("Choose the bank account");
        if (!file) return setProblem("Choose the statement file");
        const tooLarge = fileSizeProblem(file, MAX_IMPORT_FILE_BYTES);
        if (tooLarge) return setProblem(tooLarge);
        setProblem(null);
        upload.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Import a bank statement</DialogTitle>
        <DialogDescription>
          CSV or Excel, as the bank gives it: date, description, reference, an amount (or debit and
          credit) and, ideally, the balance. Without a balance column, enter the opening and closing
          balances so the lines can be checked.
        </DialogDescription>
      </DialogHeader>
      <Field id="statement-bank" label="Bank account" required>
        <WithQuickCreate entity="cashAccount" onCreated={(created) => setCashAccountId(created.id)}>
          <SelectControl
            id="statement-bank"
            value={cashAccountId}
            onChange={setCashAccountId}
            placeholder={banks.isPending ? "Loading…" : "Choose the bank account"}
            options={(banks.data ?? []).map((bank) => ({ value: bank.id, label: bank.name }))}
          />
        </WithQuickCreate>
      </Field>
      <Field id="statement-file" label="Statement file" required>
        <Input
          id="statement-file"
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="statement-opening" label="Opening balance" hint="Only without a balance column">
          <MoneyInput id="statement-opening" value={opening} onChange={setOpening} />
        </Field>
        <Field id="statement-closing" label="Closing balance" hint="Only without a balance column">
          <MoneyInput id="statement-closing" value={closing} onChange={setClosing} />
        </Field>
      </div>
      {rows.length > 0 ? (
        <Alert tone="destructive" title="The file could not be read">
          <ul className="mt-1 flex max-h-40 flex-col gap-0.5 overflow-y-auto">
            {rows.map((row) => (
              <li key={row}>{row}</li>
            ))}
          </ul>
        </Alert>
      ) : (
        <FormError message={problem ?? (upload.isError ? detailedError(upload.error) : null)} />
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button type="submit" disabled={upload.isPending} aria-busy={upload.isPending}>
          <Plus aria-hidden />
          Import
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Statement writes return the whole statement: put it in place and refresh the report. */
function useStatementMutation(statementId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { path: string; body?: unknown }) =>
      api.post<BankStatementDto | { matched: number; statement: BankStatementDto }>(
        `/bank-statements/${statementId}${input.path}`,
        input.body ?? {},
      ),
    onSuccess: async (result) => {
      const statement = "statement" in result ? result.statement : result;
      queryClient.setQueryData(keys.one(statementId), statement);
      await Promise.all(
        [keys.report(statementId), financeKeys.all, ["accounts"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
    },
  });
}

type LineDialog =
  | { kind: "match"; line: BankStatementLineDto }
  | { kind: "ignore"; line: BankStatementLineDto }
  | { kind: "post"; line: BankStatementLineDto }
  | null;

/** FIN-03: one statement — its lines against the books, and the reconciliation. */
export function BankStatementPage({ id }: { id: string }) {
  const statement = useQuery({
    queryKey: keys.one(id),
    queryFn: () => api.get<BankStatementDto>(`/bank-statements/${encodeURIComponent(id)}`),
  });
  const mutation = useStatementMutation(id);
  const [show, setShow] = useState<BankLineStatus | "all">("unmatched");
  const [dialog, setDialog] = useState<LineDialog>(null);
  const [confirm, setConfirm] = useState<"auto" | "reconcile" | null>(null);
  const crumbs = [{ label: "Bank statements", href: "/cash/bank-statements" }];
  if (statement.isPending || statement.isError)
    return (
      <>
        <PageHeader title="Bank statement" breadcrumbs={crumbs} />
        {statement.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={statement.error} onRetry={() => void statement.refetch()} />
        )}
      </>
    );
  const data = statement.data;
  const locked = data.reconciledAt !== null;
  const progress = statementProgress(data.counts);
  const lines = (data.lines ?? []).filter((line) => show === "all" || line.status === show);
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Opening", value: <Money value={paisa(data.openingPaisa)} /> },
    { label: "Closing", value: <Money value={paisa(data.closingPaisa)} /> },
    { label: "Matched", value: `${progress.done} of ${progress.total}` },
  ];
  const act = (path: string, body: unknown, done: string) =>
    mutation.mutate(
      { path, body },
      {
        onSuccess: () => {
          toast.success(done);
          setDialog(null);
        },
        onError: (failure) => toast.error(detailedError(failure)),
      },
    );
  return (
    <>
      <DocumentPage
        title={`${data.cashAccount.name} · ${periodText(data)}`}
        breadcrumbs={[...crumbs, { label: periodText(data) }]}
        status={
          locked ? (
            <StatusBadge status="locked" label="Reconciled" />
          ) : (
            <StatusBadge status="pending" label="Open" />
          )
        }
        facts={facts}
        primaryAction={
          locked ? undefined : progress.complete ? (
            <Button onClick={() => setConfirm("reconcile")}>
              <Lock aria-hidden />
              Reconcile
            </Button>
          ) : (
            <Button onClick={() => setConfirm("auto")}>
              <Wand2 aria-hidden />
              Match automatically
            </Button>
          )
        }
        actions={
          locked
            ? []
            : progress.complete
              ? [{ label: "Match automatically", icon: Wand2, onSelect: () => setConfirm("auto") }]
              : [{ label: "Reconcile", icon: Lock, onSelect: () => setConfirm("reconcile") }]
        }
        tabs={[
          {
            value: "lines",
            label: `Lines (${progress.total})`,
            content: (
              <div className="flex flex-col gap-3">
                {locked ? (
                  <Alert tone="info" title="Reconciled">
                    {data.reconciledBy ? `${data.reconciledBy.name}, ` : ""}
                    {formatDateTime(data.reconciledAt ?? "")}. The statement is locked.
                  </Alert>
                ) : null}
                <div className="w-full sm:w-56">
                  <SelectControl
                    id="lines-show"
                    ariaLabel="Lines to show"
                    value={show}
                    onChange={(value) => setShow(value as BankLineStatus | "all")}
                    placeholder="Every line"
                    options={[
                      { value: "unmatched", label: `To match (${data.counts.unmatched})` },
                      { value: "matched", label: `Matched (${data.counts.matched})` },
                      { value: "ignored", label: `Ignored (${data.counts.ignored})` },
                      { value: "all", label: `Every line (${progress.total})` },
                    ]}
                  />
                </div>
                {lines.length === 0 ? (
                  <EmptyState
                    icon={Sparkles}
                    title={show === "unmatched" ? "Every line is matched or ignored" : "No lines"}
                    description={
                      show === "unmatched" && !locked
                        ? "Check the reconciliation tab, then reconcile to lock the statement."
                        : "Choose another set of lines."
                    }
                  />
                ) : (
                  <ul
                    className="flex flex-col divide-y rounded-md border text-sm"
                    aria-label="Statement lines"
                  >
                    {lines.map((line) => (
                      <StatementLine
                        key={line.id}
                        line={line}
                        locked={locked}
                        pending={mutation.isPending}
                        onMatch={() => setDialog({ kind: "match", line })}
                        onIgnore={() => setDialog({ kind: "ignore", line })}
                        onPost={() => setDialog({ kind: "post", line })}
                        onUnmatch={() =>
                          act(`/lines/${line.id}/unmatch`, {}, `Line ${line.lineNo} unmatched`)
                        }
                      />
                    ))}
                  </ul>
                )}
              </div>
            ),
          },
          {
            value: "reconciliation",
            label: "Reconciliation",
            content: <ReconciliationTab statementId={data.id} />,
          },
        ]}
        timeline={{ entityType: "bank_statement", entityId: data.id }}
      />
      <Dialog
        open={dialog?.kind === "match" || dialog?.kind === "post"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
      >
        <DialogContent className="sm:max-w-xl">
          {dialog?.kind === "match" ? (
            <MatchForm
              statementId={data.id}
              line={dialog.line}
              pending={mutation.isPending}
              onMatch={(journalLineId) =>
                act(
                  `/lines/${dialog.line.id}/match`,
                  { journalLineId },
                  `Line ${dialog.line.lineNo} matched`,
                )
              }
              onCancel={() => setDialog(null)}
            />
          ) : dialog?.kind === "post" ? (
            <PostForm
              line={dialog.line}
              pending={mutation.isPending}
              error={mutation.isError ? detailedError(mutation.error) : null}
              onPost={(body) =>
                act(`/lines/${dialog.line.id}/post`, body, `Line ${dialog.line.lineNo} booked`)
              }
              onCancel={() => setDialog(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog?.kind === "ignore"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        title={`Ignore line ${dialog?.line.lineNo ?? ""}?`}
        description="It needs no entry in the books (for example a reversal the bank made the same day). Say why."
        confirmLabel="Ignore line"
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) => {
          if (dialog?.kind !== "ignore") return;
          act(`/lines/${dialog.line.id}/ignore`, { reason }, `Line ${dialog.line.lineNo} ignored`);
        }}
      />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => (open ? null : setConfirm(null))}
        title={confirm === "reconcile" ? "Reconcile this statement?" : "Match automatically?"}
        description={
          confirm === "reconcile"
            ? "Every line is matched or ignored. The statement is locked; nothing on it can be changed afterwards."
            : "Each line still to match is paired with a book entry of the same amount within seven days, a matching reference first. Check the result before reconciling."
        }
        confirmLabel={confirm === "reconcile" ? "Reconcile" : "Match"}
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            confirm === "reconcile"
              ? { path: "/reconcile" }
              : { path: "/auto-match", body: { windowDays: 7 } },
            {
              onSuccess: (result) => {
                toast.success(
                  confirm === "reconcile"
                    ? "Statement reconciled"
                    : `${"matched" in result ? result.matched : 0} line${"matched" in result && result.matched === 1 ? "" : "s"} matched`,
                );
                setConfirm(null);
              },
              onError: (failure) => toast.error(detailedError(failure)),
            },
          )
        }
      />
    </>
  );
}

function StatementLine({
  line,
  locked,
  pending,
  onMatch,
  onIgnore,
  onPost,
  onUnmatch,
}: {
  line: BankStatementLineDto;
  locked: boolean;
  pending: boolean;
  onMatch: () => void;
  onIgnore: () => void;
  onPost: () => void;
  onUnmatch: () => void;
}) {
  const style = BANK_LINE_STATUS[line.status];
  return (
    <li className="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
        <span className="w-24 shrink-0 tabular-nums text-muted-foreground">
          {formatDate(line.valueDate)}
        </span>
        <span className="flex min-w-0 flex-1 basis-48 flex-col">
          <span className="break-words">{line.description}</span>
          {line.reference ? (
            <span className="font-mono text-xs text-muted-foreground">{line.reference}</span>
          ) : null}
        </span>
        <span className="font-medium tabular-nums">
          <Signed amountPaisa={line.amountPaisa} />
        </span>
        <StatusBadge status={style.status} label={style.label} />
      </div>
      {line.match ? (
        <p className="text-xs text-muted-foreground">
          <Link2 className="mr-1 inline size-3" aria-hidden />
          {formatDate(line.match.businessDate)} ·{" "}
          {line.match.sourceType ? sourceLabel(line.match.sourceType) : "Journal"}
          {line.match.memo ? ` · ${line.match.memo}` : ""}
        </p>
      ) : null}
      {locked ? null : (
        <div className="flex flex-wrap gap-1">
          {line.status === "unmatched" ? (
            <>
              <Button size="sm" variant="outline" onClick={onMatch} disabled={pending}>
                <Link2 aria-hidden />
                Match
              </Button>
              <Button size="sm" variant="ghost" onClick={onPost} disabled={pending}>
                <Plus aria-hidden />
                Book it
              </Button>
              <Button size="sm" variant="ghost" onClick={onIgnore} disabled={pending}>
                <X aria-hidden />
                Ignore
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={onUnmatch} disabled={pending}>
              <Link2Off aria-hidden />
              {line.status === "ignored" ? "Undo ignore" : "Unmatch"}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function MatchForm({
  statementId,
  line,
  pending,
  onMatch,
  onCancel,
}: {
  statementId: string;
  line: BankStatementLineDto;
  pending: boolean;
  onMatch: (journalLineId: string) => void;
  onCancel: () => void;
}) {
  const [wide, setWide] = useState(false);
  const [anyAmount, setAnyAmount] = useState(false);
  const candidates = useQuery({
    queryKey: ["finance", "bank-candidates", line.id, wide, anyAmount],
    queryFn: () =>
      api.get<BankJournalLineDto[]>(`/bank-statements/${statementId}/lines/${line.id}/candidates`, {
        query: { windowDays: wide ? 31 : 7, anyAmount },
      }),
  });
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Match line {line.lineNo}</DialogTitle>
        <DialogDescription>
          {formatDate(line.valueDate)} · {line.description} ·{" "}
          <Signed amountPaisa={line.amountPaisa} />
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <SwitchRow
          id="match-wide"
          label="Look a month either side"
          description="Otherwise a week either side of the bank's date."
          checked={wide}
          onCheckedChange={setWide}
        />
        <SwitchRow
          id="match-any"
          label="Any amount"
          description="Matching still needs the same amount; this only shows nearby entries."
          checked={anyAmount}
          onCheckedChange={setAnyAmount}
        />
      </div>
      {candidates.isPending ? (
        <PageSkeleton rows={2} />
      ) : candidates.isError ? (
        <ErrorState error={candidates.error} onRetry={() => void candidates.refetch()} />
      ) : candidates.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No book entry on this bank account fits. Book it from the line if the books do not have it
          yet.
        </p>
      ) : (
        <ul
          className="flex max-h-80 flex-col divide-y overflow-y-auto rounded-md border text-sm"
          aria-label="Book entries"
        >
          {candidates.data.map((candidate) => {
            const same = candidate.amountPaisa === line.amountPaisa;
            return (
              <li
                key={candidate.journalLineId}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3"
              >
                <span className="w-24 tabular-nums text-muted-foreground">
                  {formatDate(candidate.businessDate)}
                </span>
                <span className="min-w-0 flex-1 basis-40">
                  {candidate.sourceType ? sourceLabel(candidate.sourceType) : "Journal"}
                  {candidate.memo ? (
                    <span className="block text-xs text-muted-foreground">{candidate.memo}</span>
                  ) : null}
                </span>
                <Signed amountPaisa={candidate.amountPaisa} />
                <Button
                  size="sm"
                  disabled={!same || pending}
                  onClick={() => onMatch(candidate.journalLineId)}
                  aria-label={`Match to the entry of ${formatDate(candidate.businessDate)}`}
                >
                  Match
                </Button>
                {same ? null : <Badge tone="neutral">Different amount</Badge>}
              </li>
            );
          })}
        </ul>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Close
        </Button>
      </DialogFooter>
    </div>
  );
}

function PostForm({
  line,
  pending,
  error,
  onPost,
  onCancel,
}: {
  line: BankStatementLineDto;
  pending: boolean;
  error: string | null;
  onPost: (body: { accountId: string; memo: string }) => void;
  onCancel: () => void;
}) {
  const accounts = useQuery({
    queryKey: accountKeys.all,
    queryFn: () => api.get<AccountDto[]>("/accounts"),
    staleTime: 60_000,
  });
  const into = direction(line.amountPaisa) === "in";
  const [accountId, setAccountId] = useState("");
  const [memo, setMemo] = useState(line.description.slice(0, 200));
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!accountId) return setProblem("Choose the account");
        if (memo.trim() === "") return setProblem("Say what it is");
        setProblem(null);
        onPost({ accountId, memo: memo.trim() });
      }}
    >
      <DialogHeader>
        <DialogTitle>Book line {line.lineNo}</DialogTitle>
        <DialogDescription>
          For what the books do not have yet — bank charges, interest, excise duty. A journal entry
          dated {formatDate(line.valueDate)} is posted and matched at once.
        </DialogDescription>
      </DialogHeader>
      <Field id="post-account" label={into ? "Income account" : "Expense account"} required>
        <SelectControl
          id="post-account"
          value={accountId}
          onChange={setAccountId}
          placeholder={accounts.isPending ? "Loading…" : "Choose the account"}
          options={(accounts.data ?? [])
            .filter(
              (account) =>
                account.isActive && (account.type === "income" || account.type === "expense"),
            )
            .map((account) => ({ value: account.id, label: `${account.code} · ${account.name}` }))}
        />
      </Field>
      <Field id="post-memo" label="Description" required>
        <Input
          id="post-memo"
          value={memo}
          maxLength={200}
          onChange={(event) => setMemo(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? error} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          Book <Signed amountPaisa={line.amountPaisa} />
        </Button>
      </DialogFooter>
    </form>
  );
}

function ReconciliationTab({ statementId }: { statementId: string }) {
  const report = useQuery({
    queryKey: keys.report(statementId),
    queryFn: () => api.get<BankReconciliationDto>(`/bank-statements/${statementId}/reconciliation`),
  });
  if (report.isPending) return <PageSkeleton rows={3} />;
  if (report.isError)
    return <ErrorState error={report.error} onRetry={() => void report.refetch()} />;
  const data = report.data;
  const steps = reconciliationSteps(data);
  return (
    <div className="flex flex-col gap-4 text-sm">
      {data.differencePaisa === 0 ? (
        <Alert tone="success" title="Books and bank agree">
          As of {formatDate(data.periodTo)}, every difference is explained.
        </Alert>
      ) : (
        <Alert tone="warning" title="Unexplained difference">
          <Money value={paisa(data.differencePaisa)} /> between the books and the bank as of{" "}
          {formatDate(data.periodTo)}. Match the remaining lines or look for a missing entry.
        </Alert>
      )}
      <dl className="flex flex-col divide-y rounded-md border" aria-label="Reconciliation">
        {steps.map((step) => (
          <div key={step.label} className="flex flex-wrap justify-between gap-2 p-3">
            <dt>{step.label}</dt>
            <dd className="font-medium tabular-nums">
              <Money value={paisa(step.amountPaisa)} />
            </dd>
          </div>
        ))}
      </dl>
      <section aria-labelledby="rec-outstanding" className="flex flex-col gap-2">
        <h2 id="rec-outstanding" className="font-medium">
          In the books, not yet on a statement ({data.outstanding.length})
        </h2>
        {data.outstanding.length === 0 ? (
          <p className="text-muted-foreground">None.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-md border">
            {data.outstanding.map((entry) => (
              <li
                key={entry.journalLineId}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3"
              >
                <span className="w-24 tabular-nums text-muted-foreground">
                  {formatDate(entry.businessDate)}
                </span>
                <span className="min-w-0 flex-1 basis-40">
                  {entry.sourceType ? sourceLabel(entry.sourceType) : "Journal"}
                  {entry.memo ? ` · ${entry.memo}` : ""}
                </span>
                <Signed amountPaisa={entry.amountPaisa} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-muted-foreground">
        Book lines are on the bank&apos;s ledger account; cheques written but not presented and
        deposits not yet credited stay outstanding until a statement shows them.
      </p>
    </div>
  );
}
