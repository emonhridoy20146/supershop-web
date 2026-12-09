"use client";

import {
  BREACH_NOTICE_METHOD_LABELS,
  BREACH_NOTICE_METHODS,
  BREACH_REFERENCE_MAX,
  BREACH_RISK_LABELS,
  BREACH_RISKS,
  BREACH_STATUS_LABELS,
  BREACH_STATUSES,
  BREACH_TEXT_MAX,
  BREACH_TITLE_MAX,
  PERSONAL_DATA_CLASS_LABELS,
  PERSONAL_DATA_CLASSES,
  uuidv7,
  type BreachEventKind,
  type BreachIncidentDto,
  type BreachNoticeMethod,
  type BreachRisk,
  type BreachStatus,
  type PersonalDataClass,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Check,
  CircleDot,
  Megaphone,
  MessageSquarePlus,
  Scale,
  ShieldAlert,
  ShieldCheck,
  SquareCheckBig,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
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
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { errorMessage } from "@/features/settings/common";
import { CheckboxList, SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { formErrorsOf, NoteStepForm, TextBlock, usePrivacyMutation } from "./common";
import {
  BREACHES_PATH,
  breachRoute,
  breachSteps,
  closeBlock,
  deadlineText,
  dhakaInputValue,
  instantOfDhakaInput,
  privacyKeys,
  type BreachStepKey,
} from "./model";

type Tone = "warning" | "info" | "primary" | "neutral" | "destructive" | "success";

const STATUS_TONES: Readonly<Record<BreachStatus, Tone>> = {
  open: "warning",
  assessed: "info",
  contained: "primary",
  closed: "neutral",
};

const RISK_TONES: Readonly<Record<BreachRisk, Tone>> = {
  low: "neutral",
  medium: "warning",
  high: "destructive",
};

const RISK_SHORT: Readonly<Record<BreachRisk, string>> = {
  low: "Low risk",
  medium: "Medium risk",
  high: "High risk",
};

const EVENT_LABELS: Readonly<Record<BreachEventKind, string>> = {
  reported: "Reported",
  assessed: "Risk assessed",
  authority_notified: "Authority told",
  subjects_notified: "People affected told",
  contained: "Contained",
  note: "Note",
  closed: "Closed",
};

const classesText = (classes: readonly PersonalDataClass[]): string =>
  classes.length === 0
    ? "Not known yet"
    : classes.map((value) => PERSONAL_DATA_CLASS_LABELS[value].split(" (")[0]).join(", ");

const branchText = (breach: BreachIncidentDto): string =>
  breach.branch ? `${breach.branch.code} · ${breach.branch.name}` : "Not one branch";

export function BreachBadges({ breach }: { breach: BreachIncidentDto }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <Badge tone={STATUS_TONES[breach.status]}>{BREACH_STATUS_LABELS[breach.status]}</Badge>
      {breach.risk ? <Badge tone={RISK_TONES[breach.risk]}>{RISK_SHORT[breach.risk]}</Badge> : null}
      {breach.overdue ? <Badge tone="destructive">Late</Badge> : null}
    </span>
  );
}

const columns: ColumnDef<BreachIncidentDto>[] = [
  {
    id: "number",
    header: "Breach",
    cell: ({ row }) => <span className="font-mono text-sm">{row.original.number}</span>,
    meta: { label: "Breach", csv: (row) => row.number },
  },
  {
    id: "title",
    header: "What happened",
    cell: ({ row }) => <span className="font-medium">{row.original.title}</span>,
    meta: { label: "What happened", csv: (row) => row.title },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <BreachBadges breach={row.original} />,
    meta: {
      label: "Status",
      csv: (row) =>
        [BREACH_STATUS_LABELS[row.status], row.risk ? RISK_SHORT[row.risk] : null]
          .filter(Boolean)
          .join(", "),
    },
  },
  {
    id: "authorityDueAt",
    header: "Authority deadline",
    cell: ({ row }) => <span className="text-sm">{deadlineText(row.original).text}</span>,
    meta: {
      label: "Authority deadline",
      sortField: "authorityDueAt",
      csv: (row) => deadlineText(row).text,
    },
  },
  {
    id: "detectedAt",
    header: "Found",
    cell: ({ row }) => <span className="text-sm">{formatDateTime(row.original.detectedAt)}</span>,
    meta: {
      label: "Found",
      sortField: "detectedAt",
      lowPriority: true,
      csv: (row) => formatDateTime(row.detectedAt),
    },
  },
  {
    id: "branch",
    header: "Branch",
    cell: ({ row }) => branchText(row.original),
    meta: { label: "Branch", lowPriority: true, csv: branchText },
  },
];

/** CUS-14: personal-data breaches, with the deadline to tell the authority. */
export function BreachesList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<BreachIncidentDto>({
    screen: "privacy.breaches",
    path: "/privacy/breaches",
    queryKey: privacyKeys.breaches,
    sort: "-detectedAt",
    filters: { status: "active", risk: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Data breaches"
        description="A lost or stolen record, a message sent to the wrong person, or a system opened by someone who should not have: assess the risk, tell the authority and the people affected when the risk needs it, contain it and close it with what was learnt."
        actions={
          can("breach.report")
            ? [
                {
                  label: "Report a breach",
                  icon: ShieldAlert,
                  onSelect: () => router.push(`${BREACHES_PATH}/new`),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(breachRoute(row.id))}
        caption="Data breaches"
        exportName="data-breaches"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "active",
                options: [
                  { value: "active", label: "Not closed" },
                  ...BREACH_STATUSES.map((value) => ({
                    value,
                    label: BREACH_STATUS_LABELS[value],
                  })),
                  { value: "", label: "Any status" },
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "risk",
                label: "Risk",
                value: state.filters.risk ?? "",
                options: [
                  { value: "", label: "Any risk" },
                  ...BREACH_RISKS.map((value) => ({ value, label: RISK_SHORT[value] })),
                ],
                onChange: (risk) => update({ risk }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium break-words">{row.title}</span>
              <BreachBadges breach={row} />
            </div>
            <span className="font-mono text-sm">{row.number}</span>
            <span className="text-sm text-muted-foreground">{deadlineText(row).text}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ShieldCheck}
            title={screen.filtered ? "No breaches match" : "No open breaches"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Breaches staff report appear here, with the deadline to tell the authority."
            }
          />
        }
      />
    </>
  );
}

/** CUS-14: anyone who handles personal data reports a suspected breach at once. */
export function BreachReport() {
  const router = useRouter();
  const { can, me, activeBranch } = useSession();
  const mutation = usePrivacyMutation<BreachIncidentDto>();
  const [id] = useState(uuidv7);
  const [now] = useState(() => new Date());
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [detectedAt, setDetectedAt] = useState(() => dhakaInputValue(now));
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const [classes, setClasses] = useState<PersonalDataClass[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reported, setReported] = useState<BreachIncidentDto | null>(null);
  const clear = (key: string) => setErrors((current) => ({ ...current, [key]: "" }));
  const crumbs = can("privacy.view")
    ? [{ label: "Data breaches", href: BREACHES_PATH }, { label: "Report" }]
    : [{ label: "Report a data breach" }];
  if (reported)
    return (
      <>
        <PageHeader title="Breach reported" breadcrumbs={crumbs} />
        <Alert tone="success" title={`Reported as ${reported.number}`} className="max-w-2xl">
          The owners have been told. Keep anything that shows what happened, and do not try to
          contact the people affected yourself: whoever handles privacy decides that.
        </Alert>
        <div className="mt-4">
          <Button variant="outline" onClick={() => router.push("/dashboard")}>
            Back to the dashboard
          </Button>
        </div>
      </>
    );
  return (
    <>
      <PageHeader
        title="Report a data breach"
        description="Report it as soon as you know, even if you are not sure. The time to tell the authority runs from when it was found."
        breadcrumbs={crumbs}
      />
      <FormLayout
        dirty={Boolean(title || description)}
        pending={mutation.isPending}
        submitLabel="Report breach"
        onCancel={() => router.push(can("privacy.view") ? BREACHES_PATH : "/dashboard")}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const at = instantOfDhakaInput(detectedAt);
          const problems: Record<string, string> = {};
          if (!title.trim()) problems.title = "Say in a few words what happened";
          if (!description.trim())
            problems.description = "Describe what happened, what data and how you found out";
          if (!at) problems.detectedAt = "Enter when it was found";
          else if (new Date(at) > new Date())
            problems.detectedAt = "It cannot be found in the future";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              path: "/privacy/breaches",
              body: {
                id,
                title: title.trim(),
                description: description.trim(),
                detectedAt: at,
                branchId: branchId || null,
                dataClasses: classes,
              },
              ...(branchId ? { branchId } : {}),
            },
            {
              onSuccess: (created) => {
                toast.success(`Breach ${created.number} reported`);
                if (can("privacy.view")) router.push(breachRoute(created.id));
                else setReported(created);
              },
              onError: (failure) => setErrors(formErrorsOf(failure)),
            },
          );
        }}
      >
        <FormSection title="What happened">
          <Field
            id="breach-title"
            label="In a few words"
            required
            error={errors.title || undefined}
            className="md:col-span-2"
          >
            <Input
              {...describedBy("breach-title", errors.title || undefined)}
              value={title}
              maxLength={BREACH_TITLE_MAX}
              autoComplete="off"
              placeholder="Credit register left at the bus stand"
              onChange={(event) => {
                setTitle(event.target.value);
                clear("title");
              }}
            />
          </Field>
          <Field
            id="breach-description"
            label="What happened"
            hint="What data, whose, how many people, and how you found out."
            required
            error={errors.description || undefined}
            className="md:col-span-2"
          >
            <Textarea
              {...describedBy("breach-description", errors.description || undefined)}
              value={description}
              maxLength={BREACH_TEXT_MAX}
              rows={5}
              onChange={(event) => {
                setDescription(event.target.value);
                clear("description");
              }}
            />
          </Field>
          <Field
            id="breach-detected"
            label="Found"
            hint="Dhaka time."
            required
            error={errors.detectedAt || undefined}
          >
            <Input
              {...describedBy("breach-detected", errors.detectedAt || undefined)}
              type="datetime-local"
              value={detectedAt}
              max={dhakaInputValue(now)}
              onChange={(event) => {
                setDetectedAt(event.target.value);
                clear("detectedAt");
              }}
            />
          </Field>
          <Field id="breach-branch" label="Branch" error={errors.branchId || undefined}>
            <SelectControl
              id="breach-branch"
              value={branchId}
              onChange={setBranchId}
              placeholder="Choose"
              options={[
                ...me.branches.map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                })),
                { value: "", label: "Not one branch (online, head office)" },
              ]}
            />
          </Field>
        </FormSection>
        <FormSection
          title="What data"
          description="Tick what you know; leave it empty if you are not sure. Whoever handles privacy assesses it."
        >
          <div className="md:col-span-2">
            <CheckboxList
              id="breach-classes"
              legend="Kinds of personal data involved"
              columns
              options={PERSONAL_DATA_CLASSES.map((value) => ({
                value,
                label: PERSONAL_DATA_CLASS_LABELS[value],
              }))}
              value={classes}
              onChange={(next) => setClasses(next as PersonalDataClass[])}
            />
          </div>
        </FormSection>
      </FormLayout>
    </>
  );
}

type BreachAction = BreachStepKey | "note";

const STEP_BUTTONS: Readonly<Record<BreachAction, { label: string; icon: LucideIcon }>> = {
  assess: { label: "Assess the risk", icon: Scale },
  authority: { label: "Record the authority notice", icon: Megaphone },
  subjects: { label: "Record the notice to people", icon: Users },
  contain: { label: "Record it contained", icon: ShieldCheck },
  close: { label: "Close the breach", icon: SquareCheckBig },
  note: { label: "Add a note", icon: MessageSquarePlus },
};

/** The steps a manager can take now: needed, not done, and not blocked. */
function openActions(breach: BreachIncidentDto): BreachAction[] {
  if (breach.status === "closed") return [];
  const steps = breachSteps(breach)
    .filter((step) => step.needed && !step.done)
    .filter((step) => breach.risk !== null || step.key === "assess" || step.key === "contain")
    .filter((step) => step.key !== "close" || closeBlock(breach) === null)
    .map((step) => step.key);
  const again: BreachAction[] = breach.risk !== null ? ["assess"] : [];
  const actions: BreachAction[] = [...steps, ...again, "note"];
  return actions.filter((key, index) => actions.indexOf(key) === index);
}

/** CUS-14: one breach — the checklist, the deadline and every step taken. */
export function BreachPage({ id }: { id: string }) {
  const { can } = useSession();
  const [action, setAction] = useState<BreachAction | null>(null);
  const item = useQuery({
    queryKey: privacyKeys.breach(id),
    queryFn: () => api.get<BreachIncidentDto>(`/privacy/breaches/${id}`),
  });
  const crumbs = [{ label: "Data breaches", href: BREACHES_PATH }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Data breach" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const manage = can("privacy.manage");
  const [first, ...rest] = manage ? openActions(data) : [];
  const deadline = deadlineText(data);
  const firstButton = first ? STEP_BUTTONS[first] : null;
  return (
    <>
      <DocumentPage
        title={data.title}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<BreachBadges breach={data} />}
        facts={[
          { label: "Breach", value: <span className="font-mono">{data.number}</span> },
          { label: "Found", value: formatDateTime(data.detectedAt) },
          { label: "Reported by", value: data.reportedBy.name },
          { label: "Branch", value: branchText(data) },
          { label: "Authority", value: deadline.text },
          {
            label: "People affected",
            value:
              data.subjectsAffected === null
                ? "Not known yet"
                : data.subjectsAffected.toLocaleString("en-US"),
          },
        ]}
        primaryAction={
          first && firstButton ? (
            <Button
              variant={first === "assess" && data.risk !== null ? "outline" : "default"}
              onClick={() => setAction(first)}
            >
              <firstButton.icon aria-hidden />
              {first === "assess" && data.risk !== null ? "Assess again" : firstButton.label}
            </Button>
          ) : undefined
        }
        actions={rest.map((key) => ({
          label: key === "assess" ? "Assess again" : STEP_BUTTONS[key].label,
          icon: STEP_BUTTONS[key].icon,
          onSelect: () => setAction(key),
        }))}
        tabs={[
          {
            value: "breach",
            label: "Breach",
            content: <BreachOverview data={data} deadline={deadline} manage={manage} />,
          },
          {
            value: "steps",
            label: "Steps taken",
            content: (
              <ol className="flex max-w-3xl flex-col gap-2">
                {data.events.map((event, index) => (
                  <li
                    key={`${event.kind}-${event.at}-${index}`}
                    className="flex flex-col gap-1 rounded-lg border p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium">{EVENT_LABELS[event.kind]}</span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(event.at)} · {event.by.name}
                      </span>
                    </div>
                    {event.note ? (
                      <p className="text-sm break-words whitespace-pre-line">{event.note}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            ),
          },
        ]}
        timeline={{ entityType: "breach_incident", entityId: data.id }}
      />
      <Dialog open={action !== null} onOpenChange={(next) => (next ? null : setAction(null))}>
        <DialogContent>
          {action ? (
            <BreachStepForm action={action} data={data} onDone={() => setAction(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The checklist state, for screen readers. */
function stepState(step: { done: boolean; needed: boolean }): string {
  if (step.done) return ": done";
  return step.needed ? ": to do" : ": not needed at this risk";
}

function BreachOverview({
  data,
  deadline,
  manage,
}: {
  data: BreachIncidentDto;
  deadline: ReturnType<typeof deadlineText>;
  manage: boolean;
}) {
  const block = closeBlock(data);
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {data.status !== "closed" &&
      (deadline.tone === "destructive" || deadline.tone === "warning") ? (
        <Alert tone={deadline.tone} title="The authority deadline">
          {deadline.text}. The data protection authority must be told about a medium or high risk
          breach; record the notice here once it is sent.
        </Alert>
      ) : null}
      <section aria-labelledby="breach-checklist-title" className="flex flex-col gap-2">
        <h2 id="breach-checklist-title" className="font-semibold">
          Checklist
        </h2>
        <ul className="flex flex-col gap-1">
          {breachSteps(data).map((step) => (
            <li
              key={step.key}
              className={cn(
                "flex items-center gap-2 text-sm",
                !step.needed && "text-muted-foreground line-through",
              )}
            >
              {step.done ? (
                <Check aria-hidden className="size-4 text-success-strong" />
              ) : (
                <CircleDot aria-hidden className="size-4 text-muted-foreground" />
              )}
              <span>
                {step.label}
                <span className="sr-only">{stepState(step)}</span>
              </span>
            </li>
          ))}
        </ul>
        {manage && block && data.status !== "closed" ? (
          <p className="text-sm text-muted-foreground">Before it can close: {block}</p>
        ) : null}
      </section>
      <TextBlock id="breach-description-title" title="What happened" text={data.description} />
      <section aria-labelledby="breach-data-title" className="flex flex-col gap-1">
        <h2 id="breach-data-title" className="font-semibold">
          Data involved
        </h2>
        <p className="text-sm">{classesText(data.dataClasses)}</p>
      </section>
      {data.authorityNotifiedAt ? (
        <section aria-labelledby="breach-authority-title" className="flex flex-col gap-1">
          <h2 id="breach-authority-title" className="font-semibold">
            Authority notice
          </h2>
          <p className="text-sm">
            {formatDateTime(data.authorityNotifiedAt)}
            {data.authorityReference ? (
              <>
                {" "}
                · reference <span className="font-mono">{data.authorityReference}</span>
              </>
            ) : null}
          </p>
        </section>
      ) : null}
      {data.subjectsNotifiedAt ? (
        <section aria-labelledby="breach-subjects-title" className="flex flex-col gap-1">
          <h2 id="breach-subjects-title" className="font-semibold">
            Notice to the people affected
          </h2>
          <p className="text-sm">
            {formatDateTime(data.subjectsNotifiedAt)}
            {data.subjectsNoticeMethod
              ? ` · ${BREACH_NOTICE_METHOD_LABELS[data.subjectsNoticeMethod]}`
              : ""}
            {data.subjectsNotified !== null
              ? ` · ${data.subjectsNotified.toLocaleString("en-US")} told`
              : ""}
          </p>
        </section>
      ) : null}
      <TextBlock id="breach-lessons-title" title="Lessons learnt" text={data.lessons} />
      {data.status === "closed" ? (
        <p className="text-sm text-muted-foreground">
          Closed breaches are kept with every step.{" "}
          <Link href={BREACHES_PATH}>See all breaches</Link>
        </p>
      ) : null}
    </div>
  );
}

type StepProps = { data: BreachIncidentDto; onDone: () => void };

function BreachStepForm({ action, ...props }: StepProps & { action: BreachAction }) {
  const forms: Readonly<Record<BreachAction, (stepProps: StepProps) => React.JSX.Element>> = {
    assess: AssessForm,
    authority: AuthorityForm,
    subjects: SubjectsForm,
    contain: ContainForm,
    note: NoteForm,
    close: CloseForm,
  };
  const Form = forms[action];
  return <Form {...props} />;
}

/** "0" or more people, or empty for not known. */
const countOf = (text: string): number | null | "bad" => {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isInteger(value) && value >= 0 ? value : "bad";
};

function AssessForm({ data, onDone }: StepProps) {
  const mutation = usePrivacyMutation<BreachIncidentDto>();
  const [risk, setRisk] = useState<BreachRisk | "">(data.risk ?? "");
  const [classes, setClasses] = useState<PersonalDataClass[]>([...data.dataClasses]);
  const [affected, setAffected] = useState(
    data.subjectsAffected === null ? "" : String(data.subjectsAffected),
  );
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const count = countOf(affected);
        const problems: Record<string, string> = {};
        if (!risk) problems.risk = "Choose the risk to the people affected";
        if (classes.length === 0) problems.dataClasses = "Tick at least one kind of data";
        if (count === "bad") problems.subjectsAffected = "Enter a whole number, or leave it empty";
        if (!note.trim()) problems.note = "Write how the risk was judged";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        setErrors({});
        mutation.mutate(
          {
            path: `/privacy/breaches/${data.id}/assess`,
            body: { risk, dataClasses: classes, subjectsAffected: count, note: note.trim() },
          },
          {
            onSuccess: () => {
              toast.success("Risk assessed");
              onDone();
            },
            onError: (failure) => setErrors(formErrorsOf(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Assess the risk</DialogTitle>
        <DialogDescription>
          {data.number}. A medium risk needs the authority told; a high risk needs the people
          affected told as well.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="assess-risk"
        label="Risk to the people affected"
        required
        error={errors.risk || undefined}
      >
        <SelectControl
          id="assess-risk"
          value={risk}
          onChange={(value) => setRisk(value as BreachRisk)}
          placeholder="Choose"
          invalid={Boolean(errors.risk)}
          describedById={errors.risk ? "assess-risk-error" : undefined}
          options={BREACH_RISKS.map((value) => ({ value, label: BREACH_RISK_LABELS[value] }))}
        />
      </Field>
      <CheckboxList
        id="assess-classes"
        legend="Kinds of personal data involved"
        options={PERSONAL_DATA_CLASSES.map((value) => ({
          value,
          label: PERSONAL_DATA_CLASS_LABELS[value],
        }))}
        value={classes}
        onChange={(next) => setClasses(next as PersonalDataClass[])}
        error={errors.dataClasses || undefined}
      />
      <Field
        id="assess-affected"
        label="People affected"
        hint="Empty if not known yet."
        error={errors.subjectsAffected || undefined}
      >
        <Input
          {...describedBy("assess-affected", errors.subjectsAffected || undefined)}
          inputMode="numeric"
          value={affected}
          onChange={(event) => setAffected(event.target.value)}
        />
      </Field>
      <Field
        id="assess-note"
        label="How the risk was judged"
        required
        error={errors.note || undefined}
      >
        <Textarea
          {...describedBy("assess-note", errors.note || undefined)}
          value={note}
          maxLength={BREACH_TEXT_MAX}
          rows={3}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={errors.form || null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Save assessment
        </Button>
      </DialogFooter>
    </form>
  );
}

/** When a notice was sent, typed in Dhaka time, between the breach being found and now. */
function NoticeTime({
  id,
  value,
  onChange,
  error,
  detectedAt,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
  detectedAt: string;
}) {
  return (
    <Field id={id} label="Sent" hint="Dhaka time." required error={error}>
      <Input
        {...describedBy(id, error)}
        type="datetime-local"
        value={value}
        min={dhakaInputValue(new Date(detectedAt))}
        max={dhakaInputValue(new Date())}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

function noticeTimeProblem(value: string, detectedAt: string): string | null {
  const at = instantOfDhakaInput(value);
  if (!at) return "Enter when the notice was sent";
  if (new Date(at) < new Date(detectedAt) || new Date(at) > new Date())
    return "It must be between the breach being found and now";
  return null;
}

function AuthorityForm({ data, onDone }: StepProps) {
  const mutation = usePrivacyMutation<BreachIncidentDto>();
  const [sent, setSent] = useState(() => dhakaInputValue(new Date()));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        const time = noticeTimeProblem(sent, data.detectedAt);
        if (time) problems.notifiedAt = time;
        if (!reference.trim())
          problems.reference = "Enter the authority's reference or tracking number";
        if (!note.trim()) problems.note = "Write how it was sent and to whom";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        setErrors({});
        mutation.mutate(
          {
            path: `/privacy/breaches/${data.id}/authority-notice`,
            body: {
              notifiedAt: instantOfDhakaInput(sent),
              reference: reference.trim(),
              note: note.trim(),
            },
          },
          {
            onSuccess: () => {
              toast.success("Authority notice recorded");
              onDone();
            },
            onError: (failure) => setErrors(formErrorsOf(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record the notice to the authority</DialogTitle>
        <DialogDescription>{deadlineText(data).text}.</DialogDescription>
      </DialogHeader>
      <NoticeTime
        id="authority-sent"
        value={sent}
        onChange={setSent}
        error={errors.notifiedAt || undefined}
        detectedAt={data.detectedAt}
      />
      <Field
        id="authority-reference"
        label="Reference"
        required
        error={errors.reference || undefined}
      >
        <Input
          {...describedBy("authority-reference", errors.reference || undefined)}
          value={reference}
          maxLength={BREACH_REFERENCE_MAX}
          autoComplete="off"
          onChange={(event) => setReference(event.target.value)}
        />
      </Field>
      <Field id="authority-note" label="How it was sent" required error={errors.note || undefined}>
        <Textarea
          {...describedBy("authority-note", errors.note || undefined)}
          value={note}
          maxLength={BREACH_TEXT_MAX}
          rows={3}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={errors.form || null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Record notice
        </Button>
      </DialogFooter>
    </form>
  );
}

function SubjectsForm({ data, onDone }: StepProps) {
  const mutation = usePrivacyMutation<BreachIncidentDto>();
  const [sent, setSent] = useState(() => dhakaInputValue(new Date()));
  const [method, setMethod] = useState<BreachNoticeMethod | "">("");
  const [told, setTold] = useState(
    data.subjectsAffected === null ? "" : String(data.subjectsAffected),
  );
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const count = countOf(told);
        const problems: Record<string, string> = {};
        const time = noticeTimeProblem(sent, data.detectedAt);
        if (time) problems.notifiedAt = time;
        if (!method) problems.method = "Choose how they were told";
        if (count === null || count === "bad")
          problems.subjectsNotified = "Enter how many people were told";
        if (!note.trim()) problems.note = "Write what they were told";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        setErrors({});
        mutation.mutate(
          {
            path: `/privacy/breaches/${data.id}/subject-notice`,
            body: {
              notifiedAt: instantOfDhakaInput(sent),
              method,
              subjectsNotified: count,
              note: note.trim(),
            },
          },
          {
            onSuccess: () => {
              toast.success("Notice to the people affected recorded");
              onDone();
            },
            onError: (failure) => setErrors(formErrorsOf(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record the notice to the people affected</DialogTitle>
        <DialogDescription>
          {data.number}. Say what happened, what it means for them, and what they can do.
        </DialogDescription>
      </DialogHeader>
      <NoticeTime
        id="subjects-sent"
        value={sent}
        onChange={setSent}
        error={errors.notifiedAt || undefined}
        detectedAt={data.detectedAt}
      />
      <Field id="subjects-method" label="How" required error={errors.method || undefined}>
        <SelectControl
          id="subjects-method"
          value={method}
          onChange={(value) => setMethod(value as BreachNoticeMethod)}
          placeholder="Choose"
          invalid={Boolean(errors.method)}
          describedById={errors.method ? "subjects-method-error" : undefined}
          options={BREACH_NOTICE_METHODS.map((value) => ({
            value,
            label: BREACH_NOTICE_METHOD_LABELS[value],
          }))}
        />
      </Field>
      <Field
        id="subjects-told"
        label="People told"
        required
        error={errors.subjectsNotified || undefined}
      >
        <Input
          {...describedBy("subjects-told", errors.subjectsNotified || undefined)}
          inputMode="numeric"
          value={told}
          onChange={(event) => setTold(event.target.value)}
        />
      </Field>
      <Field
        id="subjects-note"
        label="What they were told"
        required
        error={errors.note || undefined}
      >
        <Textarea
          {...describedBy("subjects-note", errors.note || undefined)}
          value={note}
          maxLength={BREACH_TEXT_MAX}
          rows={3}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={errors.form || null} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Record notice
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A step that is only a note: contain, add a note, close. */
function NoteStep({
  data,
  onDone,
  path,
  field,
  title,
  description,
  label,
  submitLabel,
  emptyMessage,
  success,
}: StepProps & {
  path: string;
  field: "note" | "lessons";
  title: string;
  description: string;
  label: string;
  submitLabel: string;
  emptyMessage: string;
  success: string;
}) {
  const mutation = usePrivacyMutation<BreachIncidentDto>();
  return (
    <NoteStepForm
      title={title}
      description={`${data.number}. ${description}`}
      label={label}
      submitLabel={submitLabel}
      emptyMessage={emptyMessage}
      maxLength={BREACH_TEXT_MAX}
      pending={mutation.isPending}
      onCancel={onDone}
      onSubmit={(text, fail) =>
        mutation.mutate(
          { path: `/privacy/breaches/${data.id}/${path}`, body: { [field]: text } },
          {
            onSuccess: () => {
              toast.success(success);
              onDone();
            },
            onError: (failure) => fail(errorMessage(failure)),
          },
        )
      }
    />
  );
}

function ContainForm(props: StepProps) {
  return (
    <NoteStep
      {...props}
      path="contain"
      field="note"
      title="Record the breach contained"
      description="The data is recovered, access is closed or passwords are changed: no more data can leak this way."
      label="What was done"
      submitLabel="Record contained"
      emptyMessage="Write what was done to contain it"
      success="Breach recorded as contained"
    />
  );
}

function NoteForm(props: StepProps) {
  return (
    <NoteStep
      {...props}
      path="notes"
      field="note"
      title="Add a note"
      description="Notes are kept in the breach's steps and cannot be changed."
      label="Note"
      submitLabel="Add note"
      emptyMessage="Write the note"
      success="Note added"
    />
  );
}

function CloseForm(props: StepProps) {
  return (
    <NoteStep
      {...props}
      path="close"
      field="lessons"
      title="Close the breach"
      description="A closed breach cannot be reopened. Record what changes so it does not happen again."
      label="Lessons learnt"
      submitLabel="Close breach"
      emptyMessage="Write what was learnt and what changes"
      success="Breach closed"
    />
  );
}
