"use client";

import {
  CONSENT_PURPOSE_LABELS,
  CONSENT_PURPOSES,
  CONSENT_SOURCE_LABELS,
  CONSENT_SOURCES,
  MESSAGE_CHANNEL_LABELS,
  MESSAGE_CHANNELS,
  uuidv7,
  type ConsentAction,
  type ConsentPurpose,
  type CustomerConsentsDto,
} from "@supershop/shared";
import {
  emptyGuardian,
  guardianNeeded,
  guardianOf,
  guardianProblems,
  guardianText,
  isGuardianRequired,
  type GuardianForm,
} from "@supershop/pos-ui";
import { useQuery } from "@tanstack/react-query";
import { Check, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, FormError } from "@/components/form/field";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { GuardianFields } from "@/features/customers/guardian-fields";
import { errorMessage, fieldErrorsOf } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { messagingKeys, useMessagingMutation } from "./api";
import {
  consentBody,
  consentCellText,
  consentEventText,
  consentProblems,
  consentRows,
  emptyConsentForm,
  EVERY_CHANNEL,
  type ConsentCell,
  type ConsentForm,
} from "./model";

function CellMark({ cell }: { cell: ConsentCell }) {
  return (
    <span className="flex items-start gap-1.5" title={consentCellText(cell)}>
      {cell.allowed ? (
        <Check className="mt-0.5 size-4 shrink-0 text-success-strong" aria-hidden />
      ) : (
        <X className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      )}
      <span className="flex flex-col">
        <span className="text-sm">{cell.allowed ? "Allowed" : "Not allowed"}</span>
        {cell.recorded ? null : <span className="text-xs text-muted-foreground">Default</span>}
      </span>
    </span>
  );
}

function ConsentDialog({
  customerId,
  customerName,
  initial,
  minor,
  onClose,
}: {
  customerId: string;
  customerName: string;
  initial: ConsentForm;
  /** CUS-13: under the guardian age today. */
  minor: boolean;
  onClose: () => void;
}) {
  const mutation = useMessagingMutation<CustomerConsentsDto>();
  const [id] = useState(uuidv7);
  const [form, setForm] = useState<ConsentForm>(initial);
  const [guardian, setGuardian] = useState<GuardianForm>(emptyGuardian);
  const [serverAsks, setServerAsks] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [guardianErrors, setGuardianErrors] = useState<Partial<Record<keyof GuardianForm, string>>>(
    {},
  );
  const askGuardian = guardianNeeded(minor || serverAsks, form.action, form.purpose);
  const set = (patch: Partial<ConsentForm>) => setForm((current) => ({ ...current, ...patch }));
  const submit = () => {
    const problems = consentProblems(form);
    const missing = askGuardian ? guardianProblems(guardian) : {};
    setGuardianErrors(missing);
    if (Object.keys(problems).length > 0 || Object.keys(missing).length > 0)
      return setErrors(problems);
    setErrors({});
    mutation.mutate(
      {
        path: "/consents",
        body: consentBody(form, customerId, id, askGuardian ? guardianOf(guardian) : null),
      },
      {
        onSuccess: () => {
          toast.success(
            `${consentEventText({ ...form, channel: form.channel === EVERY_CHANNEL ? null : form.channel })} recorded`,
          );
          onClose();
        },
        onError: (failure) => {
          if (isGuardianRequired(failure)) {
            setServerAsks(true);
            return setErrors({ form: errorMessage(failure) });
          }
          const fields = fieldErrorsOf(failure);
          setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
        },
      },
    );
  };
  const error = (key: string) => errors[key] || undefined;
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Record consent</DialogTitle>
            <DialogDescription>
              What {customerName} agreed to or withdrew. Every record is kept; a later one replaces
              the earlier for the same purpose and channel.
            </DialogDescription>
          </DialogHeader>
          {minor ? (
            <Alert tone="warning" title="Under the guardian age">
              A parent or guardian must give any consent other than order and delivery messages.
              The customer can withdraw on their own.
            </Alert>
          ) : null}
          <Field id="consent-action" label="The customer">
            <SelectControl
              id="consent-action"
              value={form.action}
              onChange={(value) => set({ action: value === "withdraw" ? "withdraw" : "grant" })}
              options={[
                { value: "grant", label: "Gives consent" },
                { value: "withdraw", label: "Withdraws consent" },
              ]}
              placeholder="Choose"
            />
          </Field>
          <Field id="consent-purpose" label="To" error={error("purpose")}>
            <SelectControl
              id="consent-purpose"
              value={form.purpose}
              onChange={(value) =>
                set({ purpose: CONSENT_PURPOSES.find((entry) => entry === value) ?? form.purpose })
              }
              options={CONSENT_PURPOSES.map((purpose) => ({
                value: purpose,
                label: CONSENT_PURPOSE_LABELS[purpose],
              }))}
              placeholder="Choose the purpose"
            />
          </Field>
          <Field id="consent-channel" label="On" error={error("channel")}>
            <SelectControl
              id="consent-channel"
              value={form.channel}
              onChange={(value) =>
                set({
                  channel: MESSAGE_CHANNELS.find((entry) => entry === value) ?? EVERY_CHANNEL,
                })
              }
              options={[
                { value: EVERY_CHANNEL, label: "Every channel" },
                ...MESSAGE_CHANNELS.map((channel) => ({
                  value: channel,
                  label: MESSAGE_CHANNEL_LABELS[channel],
                })),
              ]}
              placeholder="Choose the channel"
            />
          </Field>
          <Field id="consent-source" label="How they told you" required error={error("source")}>
            <SelectControl
              id="consent-source"
              value={form.source}
              onChange={(value) =>
                set({ source: CONSENT_SOURCES.find((entry) => entry === value) ?? "" })
              }
              options={CONSENT_SOURCES.map((source) => ({
                value: source,
                label: CONSENT_SOURCE_LABELS[source],
              }))}
              placeholder="Choose"
              invalid={Boolean(error("source"))}
            />
          </Field>
          {askGuardian ? (
            <GuardianFields
              idPrefix="consent"
              value={guardian}
              onChange={setGuardian}
              errors={guardianErrors}
            />
          ) : null}
          <Field
            id="consent-notice"
            label="Privacy notice version"
            hint="Leave blank for the notice in use now."
            error={error("noticeVersion")}
          >
            <Input
              id="consent-notice"
              value={form.noticeVersion}
              maxLength={40}
              onChange={(event) => set({ noticeVersion: event.target.value })}
            />
          </Field>
          <Field id="consent-note" label="Note" error={error("note")}>
            <Textarea
              id="consent-note"
              value={form.note}
              maxLength={300}
              rows={2}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
          <FormError message={errors.form ?? null} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Record
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** CUS-07: what the customer allows on each channel now, and every record behind it. */
export function CustomerConsents({
  customerId,
  customerName,
}: {
  customerId: string;
  customerName: string;
}) {
  const { can } = useSession();
  const [editing, setEditing] = useState<ConsentForm | null>(null);
  const consents = useQuery({
    queryKey: messagingKeys.consents(customerId),
    queryFn: () => api.get<CustomerConsentsDto>("/consents", { query: { customerId } }),
  });
  const canRecord = can("consent.manage");
  const record = (purpose: ConsentPurpose, action: ConsentAction) =>
    setEditing(emptyConsentForm(purpose, action));
  if (consents.isPending) return <PageSkeleton rows={4} />;
  if (consents.isError)
    return <ErrorState error={consents.error} onRetry={() => void consents.refetch()} />;
  const rows = consentRows(consents.data.states);
  const minor = consents.data.minor ?? false;
  return (
    <div className="flex flex-col gap-6">
      {minor ? (
        <Alert tone="warning" title="Under the guardian age">
          {customerName} is younger than the guardian age. A &ldquo;yes&rdquo; to offers, profiling
          or loyalty counts only when a parent or guardian gave it.
        </Alert>
      ) : null}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <CardTitle>What they allow now</CardTitle>
            <CardDescription>
              Messages are sent only where allowed. Without a record, order and delivery messages
              are allowed and the rest are not.
            </CardDescription>
          </div>
          {canRecord ? (
            <Button onClick={() => record("marketing", "grant")}>
              <ShieldCheck aria-hidden />
              Record consent
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="hidden overflow-x-auto rounded-lg border lg:block">
            <Table>
              <caption className="sr-only">Consent by purpose and channel</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Purpose</TableHead>
                  {MESSAGE_CHANNELS.map((channel) => (
                    <TableHead key={channel}>{MESSAGE_CHANNEL_LABELS[channel]}</TableHead>
                  ))}
                  {canRecord ? <TableHead className="sr-only">Change</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.purpose}>
                    <TableCell className="font-medium">{row.label}</TableCell>
                    {row.cells.map((cell) => (
                      <TableCell key={cell.channel}>
                        <CellMark cell={cell} />
                      </TableCell>
                    ))}
                    {canRecord ? (
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Change consent: ${row.label}`}
                          onClick={() =>
                            record(
                              row.purpose,
                              row.cells.every((cell) => cell.allowed) ? "withdraw" : "grant",
                            )
                          }
                        >
                          Change
                        </Button>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="grid gap-3 md:grid-cols-2 lg:hidden" aria-label="Consent by purpose">
            {rows.map((row) => (
              <li key={row.purpose} className="flex flex-col gap-2 rounded-lg border p-3">
                <span className="font-medium">{row.label}</span>
                <dl className="grid grid-cols-1 gap-1">
                  {row.cells.map((cell) => (
                    <div key={cell.channel} className="flex items-center justify-between gap-2">
                      <dt className="text-sm text-muted-foreground">
                        {MESSAGE_CHANNEL_LABELS[cell.channel]}
                      </dt>
                      <dd>
                        <CellMark cell={cell} />
                      </dd>
                    </div>
                  ))}
                </dl>
                {canRecord ? (
                  <PurposeActions row={row.purpose} label={row.label} onRecord={record} />
                ) : null}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <section className="flex flex-col gap-3" aria-labelledby="consent-history">
        <h2 id="consent-history" className="text-base font-semibold">
          History
        </h2>
        {consents.data.history.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Nothing recorded yet"
            description="Consents given at the counter, online, on a paper form or by replying STOP appear here."
          />
        ) : (
          <ol className="flex flex-col gap-2">
            {consents.data.history.map((event) => (
              <li key={event.id} className="flex flex-col gap-1 rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={event.action === "grant" ? "success" : "warning"}>
                    {event.action === "grant" ? "Given" : "Withdrawn"}
                  </Badge>
                  <span className="font-medium">{consentEventText(event)}</span>
                </div>
                <span className="text-sm text-muted-foreground">
                  {CONSENT_SOURCE_LABELS[event.source]} · {formatDateTime(event.recordedAt)}
                  {event.recordedBy ? ` · by ${event.recordedBy.name}` : ""}
                  {event.noticeVersion ? ` · notice ${event.noticeVersion}` : ""}
                </span>
                {event.guardian ? (
                  <span className="text-sm">{guardianText(event.guardian)}</span>
                ) : null}
                {event.note ? <span className="text-sm">{event.note}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
      {editing ? (
        <ConsentDialog
          customerId={customerId}
          customerName={customerName}
          initial={editing}
          minor={minor}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function PurposeActions({
  row,
  label,
  onRecord,
}: {
  row: ConsentPurpose;
  label: string;
  onRecord: (purpose: ConsentPurpose, action: ConsentAction) => void;
}) {
  return (
    <span className="flex flex-wrap justify-end gap-2">
      <Button
        variant="outline"
        size="sm"
        aria-label={`Give consent: ${label}`}
        onClick={() => onRecord(row, "grant")}
      >
        Give
      </Button>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Withdraw consent: ${label}`}
        onClick={() => onRecord(row, "withdraw")}
      >
        Withdraw
      </Button>
    </span>
  );
}
