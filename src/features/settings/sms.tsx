"use client";

import {
  formatTakaPlain,
  paisa,
  renderSmsTemplate,
  SMS_PURPOSES,
  SMS_ROUTE_LABELS,
  SMS_ROUTES,
  smsRouteFor,
  SMS_STATUSES,
  SMS_TEMPLATE_KEYS,
  SMS_TEMPLATES,
  smsSegments,
  unknownSmsPlaceholders,
  type SmsBudgetDto,
  type SmsMessageDto,
  type SmsPurpose,
  type SmsStatus,
  type SmsTemplateDto,
  type SmsTemplateKey,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { MessageSquareText, Pencil, PhoneOff, RotateCcw, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { currentMonth, monthLabel } from "@/features/vat/api";
import { api } from "@/lib/api";
import { formatDateTime, formatPercent } from "@/lib/format";
import { errorMessage } from "./common";
import { useListScreen } from "./list-screen";

type Tone = "neutral" | "success" | "warning" | "destructive" | "info";

export const SMS_STATUS_LABELS: Readonly<Record<SmsStatus, string>> = {
  queued: "Queued",
  sent: "Sent",
  delivered: "Delivered",
  failed: "Failed",
  skipped: "Skipped",
};

const STATUS_TONES: Readonly<Record<SmsStatus, Tone>> = {
  queued: "info",
  sent: "neutral",
  delivered: "success",
  failed: "destructive",
  skipped: "warning",
};

export const SMS_PURPOSE_LABELS: Readonly<Record<SmsPurpose, string>> = {
  otp: "Sign-in code",
  transactional: "Service",
  marketing: "Marketing",
};

/** The template's name, or the stored key for one this web does not know yet. */
export function templateLabel(key: string): string {
  return (SMS_TEMPLATES as Readonly<Record<string, { label: string }>>)[key]?.label ?? key;
}

/** How full the month's budget is: fine below 80 %, a warning from 80 %, spent at 100 %. */
export function budgetTone(budget: Pick<SmsBudgetDto, "budgetPaisa" | "usedBp">): Tone {
  if (budget.budgetPaisa === 0) return "neutral";
  if (budget.usedBp >= 10_000) return "destructive";
  if (budget.usedBp >= 8000) return "warning";
  return "success";
}

/** Example values for each placeholder, so a template can be read as the customer sees it. */
const SAMPLE_VALUES: Readonly<Record<string, string>> = {
  shop: "SuperShop",
  code: "482913",
  minutes: "5",
  name: "Rahima",
  order: "ON-000123",
  total: "Tk 1,250.00",
  slot: "today 5-7 pm",
  rider: "Karim (01711-000000)",
  amount: "Tk 3,400.00",
  due_date: "15 Dec 2026",
  invoice: "BMN-1-2627-000045",
  link: "https://shop.example/r/AbC123",
  date: "30 Nov",
  sales: "Tk 85,420.00",
  bills: "212",
  cash: "Tk 41,300.00",
  receivable: "Tk 12,900.00",
};

/** The template as a customer would read it, with example values. */
export function templatePreview(body: string): string {
  return renderSmsTemplate(body, SAMPLE_VALUES);
}

/** "1 SMS part" or "3 SMS parts", for the preview. */
export function partsText(text: string): string {
  const parts = smsSegments(text);
  return `${parts} SMS part${parts === 1 ? "" : "s"}`;
}

/** Why a template text cannot be saved, or null. */
export function templateProblem(key: SmsTemplateKey, body: string): string | null {
  const text = body.trim();
  if (!text) return "Write the message, or restore the default";
  if (text.length > 480) return "Keep it to 480 characters";
  const unknown = unknownSmsPlaceholders(key, text);
  if (unknown.length > 0)
    return `This message cannot use ${unknown.map((name) => `{${name}}`).join(", ")}`;
  return null;
}

const smsKeys = {
  all: ["sms"] as const,
  budget: (month: string) => ["sms", "budget", month] as const,
  templates: ["sms", "templates"] as const,
  messages: (query: object) => ["sms", "messages", query] as const,
};

function BudgetCard() {
  const { can } = useSession();
  const [month, setMonth] = useState(currentMonth());
  const budget = useQuery({
    queryKey: smsKeys.budget(month),
    queryFn: () => api.get<SmsBudgetDto>(`/sms/budget?month=${month}`),
  });
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle>Monthly budget</CardTitle>
          <CardDescription>
            Above the budget, order updates and other messages are skipped; sign-in codes are always
            sent.
          </CardDescription>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sms-month">Month</Label>
          <Input
            id="sms-month"
            type="month"
            value={month}
            max={currentMonth()}
            onChange={(event) => setMonth(event.target.value || currentMonth())}
            className="w-44"
          />
        </div>
      </CardHeader>
      <CardContent>
        {budget.isPending ? (
          <PageSkeleton rows={2} />
        ) : budget.isError ? (
          <ErrorState error={budget.error} onRetry={() => void budget.refetch()} />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-2xl font-semibold tabular-nums">
                <Money value={paisa(budget.data.spentPaisa)} />
              </span>
              <span className="text-muted-foreground">
                spent of{" "}
                {budget.data.budgetPaisa === 0 ? (
                  "no budget set"
                ) : (
                  <Money value={paisa(budget.data.budgetPaisa)} />
                )}{" "}
                in {monthLabel(budget.data.month)}
              </span>
              {budget.data.budgetPaisa > 0 ? (
                <Badge tone={budgetTone(budget.data)}>
                  {formatPercent(budget.data.usedBp)} used
                </Badge>
              ) : null}
            </div>
            {budget.data.budgetPaisa > 0 ? (
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="meter"
                aria-label="Budget used"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.round(budget.data.usedBp / 100))}
                aria-valuetext={`${formatPercent(budget.data.usedBp)} of the budget used`}
              >
                <div
                  className={
                    budgetTone(budget.data) === "destructive"
                      ? "h-full bg-destructive"
                      : budgetTone(budget.data) === "warning"
                        ? "h-full bg-warning"
                        : "h-full bg-primary"
                  }
                  // A width that follows the data cannot be a utility class.
                  style={{ width: `${Math.min(100, budget.data.usedBp / 100)}%` }}
                />
              </div>
            ) : null}
            <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">Left</dt>
                <dd className="font-medium tabular-nums">
                  <Money value={paisa(Math.max(0, budget.data.remainingPaisa))} />
                </dd>
              </div>
              {SMS_STATUSES.map((status) => (
                <div key={status} className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">{SMS_STATUS_LABELS[status]}</dt>
                  <dd className="font-medium tabular-nums">{budget.data.counts[status] ?? 0}</dd>
                </div>
              ))}
            </dl>
            {can("settings.update") ? (
              <Button asChild variant="outline" size="sm" className="self-start">
                <Link href="/settings/rules#rules-sms">
                  <SlidersHorizontal aria-hidden />
                  Change the budget or the cost per part
                </Link>
              </Button>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TemplateForm({ template, onDone }: { template: SmsTemplateDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState(template.body);
  const [tried, setTried] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const save = useMutation({
    mutationFn: () =>
      api.put<SmsTemplateDto>(`/sms/templates/${template.key}`, { body: body.trim() }),
    onSuccess: () => {
      toast.success(`${template.label} saved`);
      onDone();
      return queryClient.invalidateQueries({ queryKey: smsKeys.templates });
    },
  });
  const problem = templateProblem(template.key, body);
  const preview = templatePreview(body);
  const insert = (name: string) => {
    const field = area.current;
    const token = `{${name}}`;
    if (!field) {
      setBody((current) => `${current}${token}`);
      return;
    }
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const next = `${body.slice(0, start)}${token}${body.slice(end)}`;
    setBody(next);
    window.requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + token.length, start + token.length);
    });
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!problem) save.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>{template.label}</DialogTitle>
        <DialogDescription>
          The system fills in the words in braces. Bangla or other non-English letters make each SMS
          part shorter (70 characters instead of 160).
        </DialogDescription>
      </DialogHeader>
      <Field
        id="sms-template-body"
        label="Message"
        error={tried && problem ? problem : undefined}
        hint={`${body.trim().length} of 480 characters`}
      >
        <Textarea
          id="sms-template-body"
          ref={area}
          rows={4}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          aria-invalid={tried && problem ? true : undefined}
        />
      </Field>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium" id="sms-placeholders">
          Insert
        </span>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="sms-placeholders">
          {template.placeholders.map((name) => (
            <Button
              key={name}
              type="button"
              variant="outline"
              size="sm"
              className="font-mono"
              onClick={() => insert(name)}
            >
              {`{${name}}`}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1 rounded-md border bg-muted/40 p-3 text-sm">
        <span className="font-medium">How it reads · {partsText(preview)}</span>
        <p className="break-words text-muted-foreground">{preview || "—"}</p>
      </div>
      <FormError message={save.error ? errorMessage(save.error) : null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

function TemplatesCard() {
  const { can } = useSession();
  const manage = can("sms.template.manage");
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<SmsTemplateDto | null>(null);
  const [restoring, setRestoring] = useState<SmsTemplateDto | null>(null);
  const templates = useQuery({
    queryKey: smsKeys.templates,
    queryFn: () => api.get<SmsTemplateDto[]>("/sms/templates"),
  });
  const restore = useMutation({
    mutationFn: (key: SmsTemplateKey) =>
      api.put<SmsTemplateDto>(`/sms/templates/${key}`, { body: null }),
    onSuccess: (template) => {
      toast.success(`${template.label} is back to the default text`);
      setRestoring(null);
      return queryClient.invalidateQueries({ queryKey: smsKeys.templates });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Messages</CardTitle>
        <CardDescription>
          What each SMS says, shown with example values. Sign-in codes and order messages go out
          under the shop&apos;s name (masking); promotions from a number (non-masking).
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {templates.isPending ? (
          <div className="p-4">
            <PageSkeleton rows={4} />
          </div>
        ) : templates.isError ? (
          <div className="p-4">
            <ErrorState error={templates.error} onRetry={() => void templates.refetch()} />
          </div>
        ) : (
          <ul className="divide-y">
            {templates.data.map((template) => {
              const preview = templatePreview(template.body);
              return (
                <li
                  key={template.key}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-4 sm:px-6"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{template.label}</span>
                      <Badge tone="outline">{SMS_PURPOSE_LABELS[template.purpose]}</Badge>
                      <Badge tone="neutral">
                        {SMS_ROUTE_LABELS[smsRouteFor(template.purpose)]}
                      </Badge>
                      {template.isDefault ? null : <Badge tone="info">Edited</Badge>}
                    </span>
                    <span className="text-sm break-words text-muted-foreground">{preview}</span>
                    <span className="text-xs text-muted-foreground">
                      {partsText(preview)}
                      {template.updatedAt ? ` · changed ${formatDateTime(template.updatedAt)}` : ""}
                    </span>
                  </span>
                  {manage ? (
                    <span className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditing(template)}>
                        <Pencil aria-hidden />
                        Edit
                        <span className="sr-only"> {template.label}</span>
                      </Button>
                      {template.isDefault ? null : (
                        <Button variant="outline" size="sm" onClick={() => setRestoring(template)}>
                          <RotateCcw aria-hidden />
                          Default
                          <span className="sr-only"> text for {template.label}</span>
                        </Button>
                      )}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
      <Dialog open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent className="sm:max-w-xl">
          {editing ? (
            <TemplateForm key={editing.key} template={editing} onDone={() => setEditing(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={restoring !== null}
        onOpenChange={(open) => (open ? null : setRestoring(null))}
        title="Go back to the default text?"
        description={
          restoring ? (
            <>
              {restoring.label} will read: “{templatePreview(restoring.defaultBody)}”
            </>
          ) : null
        }
        confirmLabel="Use the default"
        pending={restore.isPending}
        onConfirm={() => (restoring ? restore.mutate(restoring.key) : undefined)}
      />
    </Card>
  );
}

function MessageLog() {
  const screen = useListScreen<SmsMessageDto>({
    screen: "settings.sms-messages",
    path: "/sms/messages",
    queryKey: (query) => smsKeys.messages(query),
    sort: "-createdAt",
    filters: { status: "", purpose: "", route: "", template: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<SmsMessageDto>[] = [
    {
      id: "createdAt",
      header: "When",
      cell: ({ row }) => (
        <span className="whitespace-nowrap">{formatDateTime(row.original.createdAt)}</span>
      ),
      meta: { label: "When", sortField: "createdAt", csv: (entry) => entry.createdAt },
    },
    {
      id: "to",
      header: "To",
      cell: ({ row }) => <span className="font-mono text-sm">{row.original.toPhone}</span>,
      meta: { label: "To", csv: (entry) => entry.toPhone },
    },
    {
      id: "message",
      header: "Message",
      cell: ({ row }) => (
        <span className="flex max-w-md flex-col gap-0.5">
          <span className="font-medium">{templateLabel(row.original.template)}</span>
          <span className="line-clamp-2 text-sm text-muted-foreground">{row.original.body}</span>
        </span>
      ),
      meta: { label: "Message", csv: (entry) => `${templateLabel(entry.template)}: ${entry.body}` },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => (
        <span className="flex flex-col gap-0.5">
          <Badge tone={STATUS_TONES[row.original.status]} className="self-start">
            {SMS_STATUS_LABELS[row.original.status]}
          </Badge>
          {row.original.error ? (
            <span className="text-xs text-destructive-strong">{row.original.error}</span>
          ) : null}
        </span>
      ),
      meta: {
        label: "Status",
        csv: (entry) =>
          `${SMS_STATUS_LABELS[entry.status]}${entry.error ? ` (${entry.error})` : ""}`,
      },
    },
    {
      id: "purpose",
      header: "Kind",
      cell: ({ row }) => SMS_PURPOSE_LABELS[row.original.purpose],
      meta: {
        label: "Kind",
        lowPriority: true,
        csv: (entry) => SMS_PURPOSE_LABELS[entry.purpose],
      },
    },
    {
      id: "route",
      header: "Route",
      cell: ({ row }) => (row.original.route ? SMS_ROUTE_LABELS[row.original.route] : "—"),
      meta: {
        label: "Route",
        lowPriority: true,
        csv: (entry) => (entry.route ? SMS_ROUTE_LABELS[entry.route] : ""),
      },
    },
    {
      id: "segments",
      header: "Parts",
      cell: ({ row }) => row.original.segments,
      meta: { label: "Parts", align: "right", lowPriority: true, csv: (entry) => entry.segments },
    },
    {
      id: "cost",
      header: "Cost",
      cell: ({ row }) => <Money value={paisa(row.original.costPaisa)} />,
      meta: {
        label: "Cost",
        align: "right",
        csv: (entry) => formatTakaPlain(paisa(entry.costPaisa)),
      },
    },
  ];
  return (
    <section className="flex flex-col gap-3" aria-labelledby="sms-log">
      <h2 id="sms-log" className="text-base font-semibold">
        Sent messages
      </h2>
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        caption="Sent messages"
        exportName="sms-log"
        toolbar={
          <FilterBar
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...SMS_STATUSES.map((status) => ({
                    value: status,
                    label: SMS_STATUS_LABELS[status],
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "template",
                label: "Message",
                value: state.filters.template || "any",
                options: [
                  { value: "any", label: "Every message" },
                  ...SMS_TEMPLATE_KEYS.map((key) => ({ value: key, label: templateLabel(key) })),
                ],
                onChange: (value) => update({ template: value === "any" ? "" : value }),
              },
              {
                key: "purpose",
                label: "Kind",
                value: state.filters.purpose || "any",
                options: [
                  { value: "any", label: "Every kind" },
                  ...SMS_PURPOSES.map((purpose) => ({
                    value: purpose,
                    label: SMS_PURPOSE_LABELS[purpose],
                  })),
                ],
                onChange: (value) => update({ purpose: value === "any" ? "" : value }),
              },
              {
                key: "route",
                label: "Route",
                value: state.filters.route || "any",
                options: [
                  { value: "any", label: "Every route" },
                  ...SMS_ROUTES.map((route) => ({ value: route, label: SMS_ROUTE_LABELS[route] })),
                ],
                onChange: (value) => update({ route: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{templateLabel(entry.template)}</span>
              <Badge tone={STATUS_TONES[entry.status]}>{SMS_STATUS_LABELS[entry.status]}</Badge>
            </div>
            <span className="text-sm break-words">{entry.body}</span>
            {entry.error ? (
              <span className="text-xs text-destructive-strong">{entry.error}</span>
            ) : null}
            <span className="text-sm text-muted-foreground">
              {entry.toPhone} · {formatDateTime(entry.createdAt)} · {entry.segments} part
              {entry.segments === 1 ? "" : "s"} · <Money value={paisa(entry.costPaisa)} />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={MessageSquareText}
            title={screen.filtered ? "No messages match" : "No SMS sent yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Receipt links, order updates, sign-in codes and reminders appear here once sent."
            }
          />
        }
      />
    </section>
  );
}

/** NTF-01, 02, 04: the month's SMS budget, the message texts and the log of what was sent. */
export function SmsSettings() {
  return (
    <>
      <PageHeader
        title="SMS"
        description="What SMS cost this month, what each message says, and every message sent with its status and cost. Phone numbers are partly hidden."
        primaryAction={
          <Button asChild variant="outline">
            <Link href="/settings/sms/do-not-call">
              <PhoneOff aria-hidden />
              Do-not-call list
            </Link>
          </Button>
        }
      />
      <div className="flex flex-col gap-6">
        <BudgetCard />
        <TemplatesCard />
        <MessageLog />
      </div>
    </>
  );
}
