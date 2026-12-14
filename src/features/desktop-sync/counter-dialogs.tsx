"use client";

/**
 * The desktop-counter actions (task 9.10, docs/08 §2 and §7): a registration code, revoking the
 * device key, and uploading a counter's unsent export. Loaded when first opened (05 §11).
 */
import {
  SYNC_DOCUMENT_TYPE_LABELS,
  SYNC_FLAG_KIND_LABELS,
  type SyncPushDto,
  type TerminalRegistrationCodeDto,
  type TerminalSyncDto,
} from "@supershop/shared";
import {
  CheckCircle2,
  Copy,
  FileUp,
  Flag,
  KeyRound,
  RotateCw,
  Upload,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { Alert } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/features/settings/common";
import { DetailList } from "@/features/settings/detail-list";
import { ApiError } from "@/lib/api";
import { fileSizeProblem } from "@/lib/file-limits";
import { formatDateTime } from "@/lib/format";
import { TERMINAL_RULES, useIssueRegistrationCode, useRevokeKey, useUploadExport } from "./api";
import { useNow } from "./badges";
import type { ExportFileCheck } from "./export-file";
import {
  counterFlagsHref,
  counterTitle,
  countdownText,
  EXPORT_MAX_BYTES,
  hasUnsent,
  resultText,
  unsentText,
  uploadSummary,
} from "./model";

const REASON_MAX = 300;
/** Results listed one by one after an upload; the rest are counted. */
const RESULTS_SHOWN = 200;

const isRule = (error: unknown, rule: string): boolean =>
  error instanceof ApiError && error.rule === rule;

/**
 * "I know the unsent documents are lost unless exported": the forced path every action that
 * replaces or removes the counter's key needs while the counter reports unsent ones (docs/08 §7).
 */
function ForceFields({
  id,
  counter,
  force,
  onForce,
  reason,
  onReason,
  reasonError,
  withReason = true,
}: {
  id: string;
  counter: TerminalSyncDto;
  force: boolean;
  onForce: (force: boolean) => void;
  reason: string;
  onReason: (reason: string) => void;
  reasonError: string | undefined;
  /** False when the dialog asks for its reason anyway. */
  withReason?: boolean;
}) {
  return (
    <>
      <Alert tone="warning" title="This counter has documents it has not sent">
        {counter.unsentCount
          ? `${unsentText(counter, new Date())}. `
          : "The server refused the action because the counter reported unsent documents. "}
        Export the unsent bills on the counter first (Sync problems → Export unsent) and upload the
        file here. Without that, the bills on the counter are lost.
      </Alert>
      <label htmlFor={`${id}-force`} className="flex min-h-11 items-start gap-3 text-sm">
        <Checkbox
          id={`${id}-force`}
          checked={force}
          onCheckedChange={(next) => onForce(next === true)}
          className="mt-0.5"
        />
        <span>The unsent documents were exported and uploaded, or cannot be recovered.</span>
      </label>
      {force && withReason ? (
        <Field id={`${id}-reason`} label="Reason" required error={reasonError}>
          <Textarea
            id={`${id}-reason`}
            value={reason}
            maxLength={REASON_MAX}
            rows={3}
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonError ? `${id}-reason-error` : undefined}
            onChange={(event) => onReason(event.target.value)}
          />
        </Field>
      ) : null}
    </>
  );
}

// Registration code ---------------------------------------------------------------------------

/** DSK-03: a one-time code a manager reads out to the counter (15 minutes, one use). */
export function RegistrationCodeDialog({
  counter,
  onOpenChange,
}: {
  counter: TerminalSyncDto | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={counter !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        {counter ? (
          <RegistrationCodeBody
            key={counter.terminalId}
            counter={counter}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RegistrationCodeBody({
  counter,
  onClose,
}: {
  counter: TerminalSyncDto;
  onClose: () => void;
}) {
  const mutation = useIssueRegistrationCode();
  const [code, setCode] = useState<TerminalRegistrationCodeDto | null>(null);
  const [needsForce, setNeedsForce] = useState(hasUnsent(counter));
  const [force, setForce] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);

  if (code)
    return (
      <ShownCode code={code} counter={counter} onAgain={() => setCode(null)} onClose={onClose} />
    );

  const issue = () => {
    setProblem(null);
    if (needsForce && !force) {
      setProblem("Confirm the unsent documents were exported, or cannot be recovered.");
      return;
    }
    if (force && !reason.trim()) {
      setReasonError("Give a reason");
      return;
    }
    setReasonError(undefined);
    mutation.mutate(
      {
        terminalId: counter.terminalId,
        body: { force, reason: force ? reason.trim() : null },
      },
      {
        onSuccess: (issued) => setCode(issued),
        onError: (error) => {
          if (isRule(error, TERMINAL_RULES.hasUnsent)) setNeedsForce(true);
          setProblem(errorMessage(error));
        },
      },
    );
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        issue();
      }}
    >
      <DialogHeader>
        <DialogTitle>Registration code</DialogTitle>
        <DialogDescription>
          For {counterTitle(counter)}. The person at the counter types it into the desktop POS when
          it first starts, or after the computer is replaced. The code works once, for 15 minutes.
        </DialogDescription>
      </DialogHeader>
      {counter.registered ? (
        <Alert tone="info" title="This counter is already registered">
          {counter.deviceName ? `It runs on ${counter.deviceName}. ` : ""}
          Registering again replaces that computer&apos;s key: the old computer stops syncing and
          everyone signed in on it is signed out.
        </Alert>
      ) : null}
      {counter.pendingCodeExpiresAt ? (
        <p className="text-sm text-muted-foreground">
          A code issued earlier is still unused (valid until{" "}
          {formatDateTime(counter.pendingCodeExpiresAt)}). A new code replaces it.
        </p>
      ) : null}
      {needsForce ? (
        <ForceFields
          id="code"
          counter={counter}
          force={force}
          onForce={setForce}
          reason={reason}
          onReason={setReason}
          reasonError={reasonError}
        />
      ) : null}
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <KeyRound aria-hidden />
          {mutation.isPending ? "Issuing…" : "Issue code"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ShownCode({
  code,
  counter,
  onAgain,
  onClose,
}: {
  code: TerminalRegistrationCodeDto;
  counter: TerminalSyncDto;
  onAgain: () => void;
  onClose: () => void;
}) {
  const now = useNow(1000);
  const left = countdownText(code.expiresAt, now);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code.code);
      toast.success("Code copied");
    } catch {
      toast.error("Copy is blocked by the browser. Read the code out instead.");
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Registration code</DialogTitle>
        <DialogDescription>
          Read it out to the person at {counterTitle(counter)}. It is shown only now.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col items-center gap-2 rounded-md border bg-muted/40 p-4">
        <code
          aria-label="Registration code"
          className={
            left
              ? "font-mono text-3xl font-semibold tracking-widest select-all sm:text-4xl"
              : "font-mono text-3xl font-semibold tracking-widest text-muted-foreground line-through sm:text-4xl"
          }
        >
          {code.code}
        </code>
        {left ? (
          <p className="text-sm text-muted-foreground">
            Expires in{" "}
            <span role="timer" className="font-mono tabular-nums text-foreground">
              {left}
            </span>{" "}
            (at {formatDateTime(code.expiresAt)})
          </p>
        ) : null}
      </div>
      {left ? null : (
        <Alert tone="warning" title="This code has expired">
          Issue a new code if the counter was not registered in time.
        </Alert>
      )}
      <DialogFooter>
        {left ? (
          <Button variant="outline" onClick={() => void copy()}>
            <Copy aria-hidden />
            Copy code
          </Button>
        ) : (
          <Button variant="outline" onClick={onAgain}>
            <RotateCw aria-hidden />
            Issue a new code
          </Button>
        )}
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </div>
  );
}

// Revoke key -----------------------------------------------------------------------------------

/** Removes the counter's device key: it stops syncing until it is registered again. */
export function RevokeKeyDialog({
  counter,
  onOpenChange,
}: {
  counter: TerminalSyncDto | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={counter !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        {counter ? (
          <RevokeKeyBody
            key={counter.terminalId}
            counter={counter}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RevokeKeyBody({ counter, onClose }: { counter: TerminalSyncDto; onClose: () => void }) {
  const mutation = useRevokeKey();
  const [needsForce, setNeedsForce] = useState(hasUnsent(counter));
  const [force, setForce] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setProblem(null);
        if (!reason.trim()) return setReasonError("Give a reason");
        setReasonError(undefined);
        if (needsForce && !force) {
          return setProblem("Confirm the unsent documents were exported, or cannot be recovered.");
        }
        mutation.mutate(
          { terminalId: counter.terminalId, body: { reason: reason.trim(), force } },
          {
            onSuccess: () => {
              toast.success(`Key of ${counter.branch.code}-${counter.code} revoked`);
              onClose();
            },
            onError: (error) => {
              if (isRule(error, TERMINAL_RULES.hasUnsent)) setNeedsForce(true);
              setProblem(errorMessage(error));
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          Revoke the key of {counter.branch.code}-{counter.code}?
        </DialogTitle>
        <DialogDescription>
          {counter.deviceName ? `${counter.deviceName} ` : "The computer "}stops syncing at once and
          cannot send anything more. Use it when the computer is lost, stolen or replaced. The
          counter can be registered again with a new code.
        </DialogDescription>
      </DialogHeader>
      <Alert tone="info" title="Upload the export first">
        The server checks an unsent export against the current key. Upload the counter&apos;s export
        before revoking the key; afterwards it cannot be checked.
      </Alert>
      <Field id="revoke-reason" label="Reason" required error={reasonError}>
        <Textarea
          id="revoke-reason"
          value={reason}
          maxLength={REASON_MAX}
          rows={3}
          aria-invalid={reasonError ? true : undefined}
          aria-describedby={reasonError ? "revoke-reason-error" : undefined}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      {needsForce ? (
        <ForceFields
          id="revoke"
          counter={counter}
          force={force}
          onForce={setForce}
          reason={reason}
          onReason={setReason}
          reasonError={reasonError}
          withReason={false}
        />
      ) : null}
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="destructive"
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          {mutation.isPending ? "Revoking…" : "Revoke key"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// Unsent export --------------------------------------------------------------------------------

/**
 * docs/08 §7: a dead counter's signed export, read here and uploaded for the server to store
 * every document as if the counter had sent it. `counter` null: any counter's file.
 */
export function UploadExportDialog({
  open,
  counter,
  counters,
  onOpenChange,
}: {
  open: boolean;
  counter: TerminalSyncDto | null;
  /** To name the counter a file came from when it was not picked first. */
  counters: readonly TerminalSyncDto[];
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        {open ? (
          <UploadExportBody
            counter={counter}
            counters={counters}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function UploadExportBody({
  counter,
  counters,
  onClose,
}: {
  counter: TerminalSyncDto | null;
  counters: readonly TerminalSyncDto[];
  onClose: () => void;
}) {
  const mutation = useUploadExport();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [check, setCheck] = useState<ExportFileCheck | null>(null);
  const [result, setResult] = useState<SyncPushDto | null>(null);
  const [reading, setReading] = useState(false);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setResult(null);
    mutation.reset();
    setFileName(file.name);
    if (fileSizeProblem(file, EXPORT_MAX_BYTES)) {
      setCheck({
        ok: false,
        problem: `The file is larger than the ${EXPORT_MAX_BYTES / (1024 * 1024)} MB the server takes. A signed export cannot be split; ask support to upload it.`,
      });
      return;
    }
    setReading(true);
    try {
      const [{ checkExportFile }, text] = await Promise.all([import("./export-file"), file.text()]);
      setCheck(checkExportFile(text, counter?.terminalId ?? null));
    } catch {
      setCheck({ ok: false, problem: "The file could not be read. Choose it again." });
    } finally {
      setReading(false);
    }
  };

  const source =
    check?.ok === true
      ? (counter ?? counters.find((row) => row.terminalId === check.body.terminalId) ?? null)
      : null;

  if (result) {
    return <UploadResult result={result} counter={source} onClose={onClose} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Upload unsent export</DialogTitle>
        <DialogDescription>
          {counter ? `For ${counterTitle(counter)}. ` : ""}When a counter cannot sync (a dead
          computer, no connection for days), export its unsent documents on the counter and upload
          the .json file here. Documents already on the server are skipped.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col items-start gap-2 rounded-md border border-dashed p-4">
        <Button
          variant="outline"
          onClick={() => input.current?.click()}
          disabled={reading || mutation.isPending}
          aria-busy={reading}
        >
          <FileUp aria-hidden />
          {reading
            ? "Reading the file…"
            : fileName
              ? "Choose another file"
              : "Choose the export file"}
        </Button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label="Unsent export file"
          tabIndex={-1}
          onChange={(event) => void choose(event)}
        />
        {fileName ? <p className="text-sm break-all text-muted-foreground">{fileName}</p> : null}
      </div>
      {check && !check.ok ? <FormError message={check.problem} /> : null}
      {check?.ok ? (
        <DetailList
          items={[
            {
              label: "Counter",
              value: source ? (
                counterTitle(source)
              ) : (
                <span className="font-mono">{check.body.terminalId}</span>
              ),
            },
            { label: "Exported", value: formatDateTime(check.exportedAt) },
            { label: "Documents", value: check.documents.toLocaleString("en-US") },
          ]}
        />
      ) : null}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
          Cancel
        </Button>
        <Button
          disabled={!check?.ok || mutation.isPending}
          aria-busy={mutation.isPending}
          onClick={() => {
            if (check?.ok) mutation.mutate(check.body, { onSuccess: setResult });
          }}
        >
          <Upload aria-hidden />
          {mutation.isPending
            ? "Uploading…"
            : check?.ok
              ? `Upload ${check.documents.toLocaleString("en-US")} document${check.documents === 1 ? "" : "s"}`
              : "Upload"}
        </Button>
      </DialogFooter>
    </div>
  );
}

function UploadResult({
  result,
  counter,
  onClose,
}: {
  result: SyncPushDto;
  counter: TerminalSyncDto | null;
  onClose: () => void;
}) {
  const summary = uploadSummary(result.results);
  const shown = result.results.slice(0, RESULTS_SHOWN);
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Export uploaded</DialogTitle>
        <DialogDescription aria-live="polite">
          {summary.accepted} stored, {summary.duplicate} already on the server, {summary.rejected}{" "}
          refused. {summary.flagged} flagged for review.
        </DialogDescription>
      </DialogHeader>
      {result.stoppedAt ? (
        <Alert tone="warning" title="The upload stopped part-way">
          The server had a passing problem at document{" "}
          <span className="font-mono">{result.stoppedAt}</span>. Upload the same file again to send
          the rest; documents already stored are skipped.
        </Alert>
      ) : null}
      {summary.rejected > 0 ? (
        <Alert tone="destructive" title="Some documents were refused">
          They are in the review queue with the reason. Settle them with the cashier who made them.
        </Alert>
      ) : null}
      <ul
        aria-label="Uploaded documents"
        className="flex max-h-72 flex-col divide-y overflow-y-auto rounded-md border text-sm"
      >
        {shown.map((row) => (
          <li key={row.id} className="flex items-start gap-2 px-3 py-2">
            {row.status === "rejected" ? (
              <XCircle
                className="mt-0.5 size-4 shrink-0 text-destructive-strong"
                aria-label="Refused"
              />
            ) : row.flags.length > 0 ? (
              <Flag className="mt-0.5 size-4 shrink-0 text-warning-strong" aria-label="Flagged" />
            ) : (
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-success-strong"
                aria-label="Stored"
              />
            )}
            <span className="flex min-w-0 flex-col">
              <span className="font-medium">
                {row.docType ? SYNC_DOCUMENT_TYPE_LABELS[row.docType] : "Unknown document"}
                {row.number ? <span className="font-mono"> {row.number}</span> : null}
              </span>
              <span className="text-muted-foreground">{resultText(row)}</span>
              {row.flags.length > 0 ? (
                <span className="text-muted-foreground">
                  {row.flags.map((kind) => SYNC_FLAG_KIND_LABELS[kind]).join(" · ")}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {result.results.length > shown.length ? (
        <p className="text-sm text-muted-foreground">
          And {(result.results.length - shown.length).toLocaleString("en-US")} more.
        </p>
      ) : null}
      <DialogFooter>
        {counter && (summary.flagged > 0 || summary.rejected > 0) ? (
          <Button variant="outline" asChild>
            <Link href={counterFlagsHref(counter.terminalId)}>
              <Flag aria-hidden />
              Review flags
            </Link>
          </Button>
        ) : null}
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </div>
  );
}
