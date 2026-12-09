"use client";

import {
  formatQty,
  milliQty,
  RECALL_AUTHORITIES,
  RECALL_AUTHORITY_LABELS,
  RECALL_AUTHORITY_METHODS,
  RECALL_PUBLIC_CHANNEL_LABELS,
  RECALL_PUBLIC_CHANNELS,
  RECALL_SEVERITIES,
  RECALL_SEVERITY_LABELS,
  RECALL_STATUS_LABELS,
  RECALL_STATUSES,
  uuidv7,
  type RecallDisclosureDto,
  type RecallDto,
  type RecallNotifyResultDto,
  type RecallSaleDto,
  type RecallSeverity,
  type RecallStatus,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { FileSignature, Megaphone, Plus, ShieldAlert, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { FileLinks, ScansField } from "@/features/compliance/registers-parts";
import { errorMessage } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { formatDateTime } from "@/lib/format";
import { serviceKeys, useRecall, useServiceMutation } from "./api";
import { RECALLS } from "./nav";
import {
  addNotifyResults,
  authorityNoticeState,
  DISCLOSURE_KIND_LABELS,
  disclosureBody,
  disclosureProblems,
  disclosureWhere,
  emptyDisclosure,
  MAX_RECALL_ITEMS,
  missingNotices,
  publicNoticeState,
  RECALL_METHOD_LABELS,
  notifyText,
  onHandTotal,
  RECALL_SEVERITY_TONES,
  RECALL_STATUS_TONES,
  recallBody,
  recallProblems,
  type DisclosureForm,
  type RecallForm,
  type RecallItemForm,
} from "./recall-model";
import { RefPicker, useNow } from "./service-ui";

/**
 * SVC-05 (D-182): product recalls. Opening a recall blocks the products (or batches) at every
 * till at once; the desk sees the blocked stock still on hand, the sales that included them,
 * tells the buyers by SMS in batches, and closes the recall when it is done.
 */

const qty = (value: number) => formatQty(milliQty(value));

export function RecallStatusBadge({ status }: { status: RecallStatus }) {
  return <Badge tone={RECALL_STATUS_TONES[status]}>{RECALL_STATUS_LABELS[status]}</Badge>;
}

export function SeverityBadge({ severity }: { severity: RecallSeverity }) {
  return <Badge tone={RECALL_SEVERITY_TONES[severity]}>{RECALL_SEVERITY_LABELS[severity]}</Badge>;
}

const productsText = (recall: RecallDto) =>
  recall.items
    .map((item) =>
      item.batchNo ? `${item.variant.name} (batch ${item.batchNo})` : item.variant.name,
    )
    .join(", ");

// List ------------------------------------------------------------------------------------------

/** SVC-08: whether the authority and the public have been told. */
function NoticeBadges({ recall, now }: { recall: RecallDto; now: number }) {
  const authority = authorityNoticeState(recall, now);
  const published = publicNoticeState(recall);
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={authority.tone}>{authority.short}</Badge>
      <Badge tone={published.tone}>{published.short}</Badge>
    </span>
  );
}

const noticesCsv = (recall: RecallDto) =>
  [authorityNoticeState(recall, Date.now()).label, publicNoticeState(recall).label].join("; ");

const columns = (now: number): ColumnDef<RecallDto>[] => [
  {
    id: "number",
    header: "Recall",
    cell: ({ row }) => <span className="font-mono whitespace-nowrap">{row.original.number}</span>,
    meta: { label: "Recall", sortField: "number", csv: (recall) => recall.number },
  },
  {
    id: "products",
    header: "Products",
    cell: ({ row }) => <span className="line-clamp-2">{productsText(row.original)}</span>,
    meta: { label: "Products", csv: productsText },
  },
  {
    id: "severity",
    header: "Severity",
    cell: ({ row }) => <SeverityBadge severity={row.original.severity} />,
    meta: { label: "Severity", csv: (recall) => RECALL_SEVERITY_LABELS[recall.severity] },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <RecallStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (recall) => RECALL_STATUS_LABELS[recall.status] },
  },
  {
    id: "notices",
    header: "Notices",
    cell: ({ row }) => <NoticeBadges recall={row.original} now={now} />,
    meta: { label: "Notices", csv: noticesCsv },
  },
  {
    id: "buyers",
    header: "Buyers told",
    cell: ({ row }) => `${row.original.notifiedCount} of ${row.original.customersCount}`,
    meta: {
      label: "Buyers told",
      align: "right",
      lowPriority: true,
      csv: (recall) => `${recall.notifiedCount}/${recall.customersCount}`,
    },
  },
  {
    id: "openedAt",
    header: "Opened",
    cell: ({ row }) => formatDateTime(row.original.openedAt),
    meta: { label: "Opened", sortField: "openedAt", csv: (recall) => recall.openedAt },
  },
];

function NewRecallButton() {
  const { can } = useSession();
  if (!can("recall.manage")) return null;
  return (
    <Button asChild>
      <Link href={`${RECALLS}/new`}>
        <Plus aria-hidden />
        New recall
      </Link>
    </Button>
  );
}

export function RecallsList() {
  const router = useRouter();
  const now = useNow();
  const screen = useListScreen<RecallDto>({
    screen: "service.recalls",
    path: "/recalls",
    queryKey: (query) => [...serviceKeys.recalls, "list", query],
    sort: "-openedAt",
    filters: { status: "" },
  });
  const { state, update } = screen;
  const add = <NewRecallButton />;
  return (
    <>
      <PageHeader
        title="Recalls"
        description="Products or batches withdrawn from sale. An open recall blocks them at every till; buyers are told what to do, and the authority and the public get a notice."
        primaryAction={add}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns(now)}
        getRowId={(recall) => recall.id}
        onOpen={(recall) => router.push(`${RECALLS}/${recall.id}`)}
        caption="Recalls"
        exportName="recalls"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number, product or reason",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...RECALL_STATUSES.map((status) => ({
                    value: status,
                    label: RECALL_STATUS_LABELS[status],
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
        renderCard={(recall) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono">{recall.number}</span>
              <RecallStatusBadge status={recall.status} />
            </div>
            <span className="line-clamp-2">{productsText(recall)}</span>
            <span className="flex flex-wrap gap-1">
              <SeverityBadge severity={recall.severity} />
              <NoticeBadges recall={recall} now={now} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ShieldAlert}
            title={screen.filtered ? "No recalls match" : "No recalls"}
            description={
              screen.filtered
                ? "Try another status or clear the filters."
                : "Open a recall when a supplier or the authority withdraws a product or batch."
            }
            action={screen.filtered ? undefined : add}
          />
        }
      />
    </>
  );
}

// New recall ------------------------------------------------------------------------------------

const newItem = (): RecallItemForm => ({ key: uuidv7(), variant: null, batchNo: "" });

export function RecallNew() {
  const router = useRouter();
  const mutation = useServiceMutation<RecallDto>();
  const [id, setId] = useState(uuidv7);
  const [form, setForm] = useState<RecallForm>({
    reason: "",
    severity: "serious",
    customerAction: "",
    items: [newItem()],
  });
  const [confirming, setConfirming] = useState(false);
  const [tried, setTried] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const problems = recallProblems(form);
  const shown = (key: string) => (tried ? problems[key] : undefined);
  const set = (patch: Partial<RecallForm>) => {
    setTouched(true);
    setForm((current) => ({ ...current, ...patch }));
  };
  const setItem = (key: string, patch: Partial<RecallItemForm>) =>
    set({ items: form.items.map((item) => (item.key === key ? { ...item, ...patch } : item)) });
  const open = () =>
    mutation.mutate(
      { method: "post", path: "/recalls", body: recallBody(id, form) },
      {
        onSuccess: (recall) => {
          setSaved(true);
          setConfirming(false);
          toast.success(`Recall ${recall.number} opened: the stock is blocked at every till`);
          router.push(`${RECALLS}/${recall.id}`);
        },
        onError: (error) => {
          setConfirming(false);
          setId(uuidv7());
          setFormError(errorMessage(error));
        },
      },
    );
  return (
    <>
      <PageHeader
        title="New recall"
        breadcrumbs={[{ label: "Recalls", href: RECALLS }, { label: "New" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (Object.keys(problems).length > 0) {
            setFormError("Check the fields marked in red.");
            return;
          }
          setFormError(null);
          setConfirming(true);
        }}
        dirty={touched && !saved}
        pending={mutation.isPending}
        submitLabel="Open recall"
        onCancel={() => router.push(RECALLS)}
        error={<FormError message={formError} />}
      >
        <FormSection title="The recall">
          <Field id="recall-severity" label="Severity" required>
            <SelectControl
              id="recall-severity"
              value={form.severity}
              onChange={(severity) => set({ severity: severity as RecallSeverity })}
              options={RECALL_SEVERITIES.map((severity) => ({
                value: severity,
                label: RECALL_SEVERITY_LABELS[severity],
              }))}
              placeholder="Choose"
            />
          </Field>
          <Field
            id="recall-reason"
            label="Reason"
            required
            error={shown("reason")}
            className="md:col-span-2"
          >
            <Textarea
              id="recall-reason"
              rows={3}
              value={form.reason}
              onChange={(event) => set({ reason: event.target.value })}
            />
          </Field>
          <Field
            id="recall-action"
            label="What buyers should do"
            required
            hint="Sent to the buyers in the notice, e.g. “Stop using it and bring it back for a full refund”."
            error={shown("customerAction")}
            className="md:col-span-2"
          >
            <Input
              id="recall-action"
              value={form.customerAction}
              onChange={(event) => set({ customerAction: event.target.value })}
            />
          </Field>
        </FormSection>
        <FormSection
          title="Products"
          description="Leave the batch empty to recall every batch of the product, including stock without a batch."
        >
          <div className="flex flex-col gap-3 md:col-span-2">
            {shown("items") ? (
              <p className="text-sm text-destructive-strong" role="alert">
                {shown("items")}
              </p>
            ) : null}
            <ul className="flex flex-col gap-3" aria-label="Products recalled">
              {form.items.map((item, index) => (
                <li
                  key={item.key}
                  className="grid gap-3 rounded-md border p-3 md:grid-cols-[1fr_12rem_auto] md:items-end"
                >
                  <Field
                    id={`recall-item-${index}`}
                    label={`Product ${index + 1}`}
                    required
                    error={shown(`item-${index}`)}
                  >
                    <RefPicker
                      id={`recall-item-${index}`}
                      kind="product"
                      value={item.variant}
                      onChange={(variant) => setItem(item.key, { variant })}
                      invalid={Boolean(shown(`item-${index}`))}
                    />
                  </Field>
                  <Field id={`recall-batch-${index}`} label="Batch">
                    <Input
                      id={`recall-batch-${index}`}
                      value={item.batchNo}
                      placeholder="Every batch"
                      onChange={(event) => setItem(item.key, { batchNo: event.target.value })}
                    />
                  </Field>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove product ${index + 1}`}
                    disabled={form.items.length === 1}
                    onClick={() =>
                      set({ items: form.items.filter((entry) => entry.key !== item.key) })
                    }
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
            <div>
              <Button
                type="button"
                variant="outline"
                disabled={form.items.length >= MAX_RECALL_ITEMS}
                onClick={() => set({ items: [...form.items, newItem()] })}
              >
                <Plus aria-hidden />
                Add a product
              </Button>
            </div>
          </div>
        </FormSection>
      </FormLayout>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Open this recall?"
        description="The products are blocked at every till straight away and cannot be sold until the recall is closed."
        confirmLabel="Open recall"
        destructive
        pending={mutation.isPending}
        onConfirm={open}
      />
    </>
  );
}

// Recall page -----------------------------------------------------------------------------------

export function RecallPage({ id }: { id: string }) {
  const query = useRecall(id);
  if (!query.data)
    return (
      <>
        <PageHeader title="Recall" breadcrumbs={[{ label: "Recalls", href: RECALLS }]} />
        {query.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  return <RecallDocument recall={query.data} />;
}

function RecallDocument({ recall }: { recall: RecallDto }) {
  const { can } = useSession();
  const now = useNow();
  const mutation = useServiceMutation<RecallDto>();
  const [notifying, setNotifying] = useState(false);
  const [closing, setClosing] = useState(false);
  const [disclosing, setDisclosing] = useState(false);
  const manage = can("recall.manage") && recall.status === "open";
  const authority = authorityNoticeState(recall, now);
  const missing = missingNotices(recall);
  return (
    <>
      <DocumentPage
        title={`Recall ${recall.number}`}
        breadcrumbs={[{ label: "Recalls", href: RECALLS }, { label: recall.number }]}
        status={
          <>
            <RecallStatusBadge status={recall.status} />
            <SeverityBadge severity={recall.severity} />
          </>
        }
        facts={[
          { label: "Sales", value: recall.salesCount.toLocaleString("en-US") },
          {
            label: "Buyers told",
            value: `${recall.notifiedCount} of ${recall.customersCount}`,
          },
          { label: "Opened", value: formatDateTime(recall.openedAt) },
          {
            label: "Authority",
            value: <Badge tone={authority.tone}>{authority.label}</Badge>,
          },
          {
            label: "Public",
            value: (
              <Badge tone={publicNoticeState(recall).tone}>{publicNoticeState(recall).label}</Badge>
            ),
          },
        ]}
        primaryAction={
          manage ? (
            <Button onClick={() => setNotifying(true)}>
              <Megaphone aria-hidden />
              Tell the buyers
            </Button>
          ) : undefined
        }
        actions={
          manage
            ? [
                {
                  label: "Record a notice",
                  icon: FileSignature,
                  onSelect: () => setDisclosing(true),
                },
                { label: "Close recall", destructive: true, onSelect: () => setClosing(true) },
              ]
            : []
        }
        tabs={[
          {
            value: "products",
            label: `Products (${recall.items.length})`,
            content: <RecallProducts recall={recall} />,
          },
          {
            value: "notices",
            label: `Notices (${recall.disclosures.length})`,
            content: (
              <RecallNotices
                recall={recall}
                now={now}
                onRecord={manage ? () => setDisclosing(true) : undefined}
              />
            ),
          },
          ...(can("recall.manage")
            ? [{ value: "buyers", label: "Buyers", content: <RecallBuyers recall={recall} /> }]
            : []),
        ]}
        timeline={{ entityType: "recall", entityId: recall.id }}
      />
      <Dialog open={notifying} onOpenChange={setNotifying}>
        <DialogContent>{notifying ? <NotifyDialog recall={recall} /> : null}</DialogContent>
      </Dialog>
      <Dialog open={disclosing} onOpenChange={setDisclosing}>
        <DialogContent className="sm:max-w-lg">
          {disclosing ? (
            <DisclosureDialog recall={recall} onDone={() => setDisclosing(false)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={closing}
        onOpenChange={setClosing}
        title={`Close recall ${recall.number}?`}
        description="The products can be sold again. Say what was done with the stock and the buyers."
        confirmLabel="Close recall"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(note) =>
          mutation.mutate(
            { method: "post", path: `/recalls/${recall.id}/close`, body: { note } },
            {
              onSuccess: () => {
                toast.success(`Recall ${recall.number} closed`);
                setClosing(false);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      >
        {missing.length > 0 ? (
          <Alert tone="warning" title="Notices not recorded yet">
            Record {missing.join(" and ")} first. While the rule on the rules page is on, a recall
            closes only once both are recorded.
          </Alert>
        ) : null}
      </ConfirmDialog>
    </>
  );
}

/** SVC-08: the notices given to the authority and the public, and when the authority is due. */
function RecallNotices({
  recall,
  now,
  onRecord,
}: {
  recall: RecallDto;
  now: number;
  onRecord?: () => void;
}) {
  const authority = authorityNoticeState(recall, now);
  const record = onRecord ? (
    <Button variant="outline" onClick={onRecord}>
      <FileSignature aria-hidden />
      Record a notice
    </Button>
  ) : undefined;
  return (
    <div className="flex flex-col gap-4">
      {recall.authorityNotified ? null : (
        <Alert
          tone={authority.tone === "destructive" ? "destructive" : "warning"}
          title={authority.label}
        >
          The regulator for the product (food safety, standards, drugs or consumer rights) must be
          told about the recall. Record the letter, e-mail or portal submission here.
        </Alert>
      )}
      {recall.disclosures.length === 0 ? (
        <EmptyState
          icon={FileSignature}
          title="No notices recorded"
          description="Record the notice to the authority and the public notice (newspaper, website, in the shops) once they are made."
          action={record}
        />
      ) : (
        <>
          {record ? <div className="flex justify-end">{record}</div> : null}
          <ul className="flex flex-col gap-3" aria-label="Notices">
            {recall.disclosures.map((disclosure) => (
              <NoticeItem key={disclosure.id} disclosure={disclosure} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function NoticeItem({ disclosure }: { disclosure: RecallDisclosureDto }) {
  return (
    <li className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-2 font-medium">
          <Badge tone={disclosure.kind === "authority" ? "info" : "neutral"}>
            {DISCLOSURE_KIND_LABELS[disclosure.kind]}
          </Badge>
          {disclosureWhere(disclosure)}
        </span>
        <span className="text-xs text-muted-foreground">{formatDateTime(disclosure.madeAt)}</span>
      </div>
      <p className="text-sm">
        To {disclosure.recipient}
        {disclosure.reference ? ` · ref. ${disclosure.reference}` : ""}
      </p>
      <p className="text-sm whitespace-pre-line">{disclosure.summary}</p>
      <FileLinks fileIds={disclosure.fileIds} />
      <span className="text-xs text-muted-foreground">
        Recorded by {disclosure.createdBy.name}, {formatDateTime(disclosure.createdAt)}
      </span>
    </li>
  );
}

const choices = <T extends string>(
  values: readonly T[],
  labels: Readonly<Record<T, string>>,
): { value: string; label: string }[] => values.map((value) => ({ value, label: labels[value] }));

/** SVC-08: record a notice to the authority or the public. */
function DisclosureDialog({ recall, onDone }: { recall: RecallDto; onDone: () => void }) {
  const mutation = useServiceMutation<RecallDto>();
  const [id] = useState(uuidv7);
  const [opened] = useState(Date.now);
  const [form, setForm] = useState<DisclosureForm>(() => emptyDisclosure(recall, opened));
  const [tried, setTried] = useState(false);
  const now = useNow();
  const problems = tried ? disclosureProblems(form, recall, now) : {};
  const set = (patch: Partial<DisclosureForm>) => setForm((current) => ({ ...current, ...patch }));
  const authority = form.kind === "authority";
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (Object.keys(disclosureProblems(form, recall, Date.now())).length > 0) return;
        mutation.mutate(
          {
            method: "post",
            path: `/recalls/${recall.id}/disclosures`,
            body: disclosureBody(id, form, recall),
          },
          {
            onSuccess: () => {
              toast.success(authority ? "Authority notice recorded" : "Public notice recorded");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record a notice</DialogTitle>
        <DialogDescription>
          Recall {recall.number}. Notices are kept as they are recorded; add a new one to correct a
          mistake.
        </DialogDescription>
      </DialogHeader>
      <Field id="notice-kind" label="Notice" required>
        <SelectControl
          id="notice-kind"
          value={form.kind}
          onChange={(next) => set({ kind: next === "public" ? "public" : "authority" })}
          options={[
            { value: "authority", label: DISCLOSURE_KIND_LABELS.authority },
            { value: "public", label: DISCLOSURE_KIND_LABELS.public },
          ]}
          placeholder="Choose"
        />
      </Field>
      {authority ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="notice-authority" label="Authority" required error={problems.authority}>
            <SelectControl
              id="notice-authority"
              value={form.authority}
              onChange={(next) => set({ authority: next as DisclosureForm["authority"] })}
              options={choices(RECALL_AUTHORITIES, RECALL_AUTHORITY_LABELS)}
              placeholder="Choose"
              invalid={Boolean(problems.authority)}
            />
          </Field>
          <Field id="notice-method" label="How" required error={problems.method}>
            <SelectControl
              id="notice-method"
              value={form.method}
              onChange={(next) => set({ method: next as DisclosureForm["method"] })}
              options={choices(RECALL_AUTHORITY_METHODS, RECALL_METHOD_LABELS)}
              placeholder="Choose"
              invalid={Boolean(problems.method)}
            />
          </Field>
        </div>
      ) : (
        <Field id="notice-channel" label="Where it ran" required error={problems.channel}>
          <SelectControl
            id="notice-channel"
            value={form.channel}
            onChange={(next) => set({ channel: next as DisclosureForm["channel"] })}
            options={choices(RECALL_PUBLIC_CHANNELS, RECALL_PUBLIC_CHANNEL_LABELS)}
            placeholder="Choose"
            invalid={Boolean(problems.channel)}
          />
        </Field>
      )}
      <Field
        id="notice-recipient"
        label={authority ? "Office or officer" : "Publication or place"}
        required
        error={problems.recipient}
      >
        <Input
          id="notice-recipient"
          value={form.recipient}
          onChange={(event) => set({ recipient: event.target.value })}
          aria-invalid={Boolean(problems.recipient)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="notice-reference"
          label="Reference"
          hint="Letter number, e-mail, portal reference or link."
          error={problems.reference}
        >
          <Input
            id="notice-reference"
            value={form.reference}
            onChange={(event) => set({ reference: event.target.value })}
            aria-invalid={Boolean(problems.reference)}
          />
        </Field>
        <Field id="notice-made-at" label="Made at" required error={problems.madeAt}>
          <Input
            id="notice-made-at"
            type="datetime-local"
            value={form.madeAt}
            onChange={(event) => set({ madeAt: event.target.value })}
            aria-invalid={Boolean(problems.madeAt)}
          />
        </Field>
      </div>
      <Field id="notice-summary" label="What it said" required error={problems.summary}>
        <Textarea
          id="notice-summary"
          rows={3}
          value={form.summary}
          onChange={(event) => set({ summary: event.target.value })}
          aria-invalid={Boolean(problems.summary)}
        />
      </Field>
      <ScansField files={[...form.files]} onChange={(files) => set({ files })} />
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Recording…" : "Record the notice"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function RecallProducts({ recall }: { recall: RecallDto }) {
  return (
    <div className="flex flex-col gap-4">
      {recall.status === "closed" ? (
        <Alert tone="info" title={`Closed${recall.closedBy ? ` by ${recall.closedBy.name}` : ""}`}>
          {recall.closeNote ?? ""}
        </Alert>
      ) : (
        <Alert tone="destructive" title="Blocked at every till">
          These products cannot be sold until the recall is closed.
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Notice</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p className="whitespace-pre-line">{recall.reason}</p>
          <p>
            <span className="text-muted-foreground">Buyers are asked to: </span>
            {recall.customerAction}
          </p>
          <p className="text-xs text-muted-foreground">Opened by {recall.openedBy.name}</p>
        </CardContent>
      </Card>
      <ul className="flex flex-col gap-2" aria-label="Products recalled">
        {recall.items.map((item) => (
          <li
            key={`${item.variant.id}|${item.batchNo ?? ""}`}
            className="flex flex-col gap-2 rounded-md border p-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="flex flex-col">
                <span className="font-medium">{item.variant.name}</span>
                <span className="font-mono text-xs text-muted-foreground">
                  {item.variant.sku} · {item.batchNo ? `batch ${item.batchNo}` : "every batch"}
                </span>
              </span>
              <span className="flex flex-col items-end text-sm">
                <span>
                  On hand <span className="tabular-nums">{qty(onHandTotal(item))}</span>
                </span>
                <span className="text-muted-foreground">
                  Sold <span className="tabular-nums">{qty(item.soldQtyMilli)}</span>
                </span>
              </span>
            </div>
            {item.onHand.length > 0 ? (
              <ul className="flex flex-wrap gap-2 text-xs" aria-label="Blocked stock by branch">
                {item.onHand.map((entry) => (
                  <li key={entry.branch.id} className="rounded-md bg-muted px-2 py-1">
                    {entry.branch.name}: <span className="tabular-nums">{qty(entry.qtyMilli)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

const saleColumns: ColumnDef<RecallSaleDto>[] = [
  {
    id: "sale",
    header: "Receipt",
    cell: ({ row }) => (
      <Link href={`/sales/${row.original.sale.id}`} className="font-mono hover:underline">
        {row.original.sale.number}
      </Link>
    ),
    meta: { label: "Receipt", csv: (sale) => sale.sale.number },
  },
  {
    id: "soldAt",
    header: "Sold",
    cell: ({ row }) => formatDateTime(row.original.soldAt),
    meta: { label: "Sold", sortField: "soldAt", csv: (sale) => sale.soldAt },
  },
  {
    id: "customer",
    header: "Buyer",
    cell: ({ row }) => row.original.customer?.name ?? "Walk-in",
    meta: { label: "Buyer", csv: (sale) => sale.customer?.name ?? "" },
  },
  {
    id: "product",
    header: "Product",
    cell: ({ row }) => (
      <span className="font-mono text-xs">
        {row.original.variant.sku}
        {row.original.batchNo ? ` · ${row.original.batchNo}` : ""}
      </span>
    ),
    meta: { label: "Product", lowPriority: true, csv: (sale) => sale.variant.sku },
  },
  {
    id: "qty",
    header: "Quantity",
    cell: ({ row }) => <span className="tabular-nums">{qty(row.original.qtyMilli)}</span>,
    meta: { label: "Quantity", align: "right", csv: (sale) => qty(sale.qtyMilli) },
  },
  {
    id: "notified",
    header: "Told",
    cell: ({ row }) =>
      row.original.notified ? <Badge tone="success">Told</Badge> : <Badge>Not yet</Badge>,
    meta: { label: "Told", csv: (sale) => (sale.notified ? "yes" : "no") },
  },
];

function RecallBuyers({ recall }: { recall: RecallDto }) {
  const { me } = useSession();
  const screen = useListScreen<RecallSaleDto>({
    screen: "service.recall-sales",
    path: `/recalls/${recall.id}/sales`,
    queryKey: (query) => [...serviceKeys.recall(recall.id), "sales", query],
    sort: "-soldAt",
    filters: { branchId: "" },
  });
  const { state, update } = screen;
  return (
    <DataTable
      {...screen.tableProps}
      columns={saleColumns}
      getRowId={(sale) => `${sale.sale.id}|${sale.variant.id}|${sale.batchNo ?? ""}`}
      caption="Sales that included the recalled products"
      exportName={`recall-${recall.number}-buyers`}
      toolbar={
        me.branches.length > 1 ? (
          <FilterBar
            filters={[
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every branch" },
                  ...me.branches.map((branch) => ({ value: branch.id, label: branch.name })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
          />
        ) : undefined
      }
      renderCard={(sale) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <span className="font-mono">{sale.sale.number}</span>
            {sale.notified ? <Badge tone="success">Told</Badge> : <Badge>Not yet</Badge>}
          </div>
          <span className="text-sm">{sale.customer?.name ?? "Walk-in"}</span>
          <span className="text-xs text-muted-foreground">{formatDateTime(sale.soldAt)}</span>
        </div>
      )}
      empty={
        <EmptyState
          icon={ShieldAlert}
          title="No sales included these products"
          description="Nobody bought the recalled stock in the branches you can see."
        />
      }
    />
  );
}

/** Tells the buyers in batches of 200 until none remain (SVC-05). */
function NotifyDialog({ recall }: { recall: RecallDto }) {
  const mutation = useServiceMutation<RecallNotifyResultDto>();
  const [retryFailed, setRetryFailed] = useState(false);
  const [total, setTotal] = useState<RecallNotifyResultDto | null>(null);
  const sendBatch = (runningTotal: RecallNotifyResultDto | null) =>
    mutation.mutate(
      { method: "post", path: `/recalls/${recall.id}/notify`, body: { retryFailed } },
      {
        onSuccess: (result) => {
          const next = addNotifyResults(runningTotal, result);
          setTotal(next);
          if (result.remaining > 0 && result.sent + result.failed + result.unreachable > 0) {
            sendBatch(next);
            return;
          }
          toast.success(`Recall ${recall.number}: ${notifyText(next)}`);
        },
      },
    );
  const done = total !== null && total.remaining === 0 && !mutation.isPending;
  const sendLabel = done ? "Send again" : "Send the notice";
  return (
    <div className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Tell the buyers</DialogTitle>
        <DialogDescription>
          Every buyer with a phone number or e-mail gets the notice:{" "}
          <span className="text-foreground">{recall.customerAction}</span>
        </DialogDescription>
      </DialogHeader>
      <SwitchRow
        id="notify-retry"
        label="Try again the buyers a message failed to reach"
        checked={retryFailed}
        disabled={mutation.isPending}
        onCheckedChange={setRetryFailed}
      />
      {total ? (
        <p className="text-sm" role="status">
          {notifyText(total)}
        </p>
      ) : null}
      <FormError message={mutation.error ? errorMessage(mutation.error) : null} />
      <DialogFooter>
        <Button onClick={() => sendBatch(null)} disabled={mutation.isPending}>
          {mutation.isPending ? "Sending…" : sendLabel}
        </Button>
      </DialogFooter>
    </div>
  );
}
