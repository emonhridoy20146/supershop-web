"use client";

import {
  DATA_REQUEST_CHANNEL_LABELS,
  DATA_REQUEST_STATUS_LABELS,
  DATA_REQUEST_TEXT_MAX,
  DATA_REQUEST_TYPE_LABELS,
  DATA_REQUEST_TYPES,
  IDENTITY_CHECK_METHOD_LABELS,
  IDENTITY_CHECK_METHODS,
  uuidv7,
  type CustomerDto,
  type DataRequestChannel,
  type DataRequestDto,
  type DataRequestStatus,
  type DataRequestType,
  type IdentityCheckMethod,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CheckCheck, Download, FileUser, Plus, UserCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { SubjectPicker, type SubjectRef } from "@/features/legal-holds/subject-picker";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { formErrorsOf, NoteStepForm, TextBlock, usePrivacyMutation } from "./common";
import { ErasureBlockers, RequestStatusBadges } from "./request-parts";
import { downloadRequestCopy } from "./requests-download";
import {
  FULFIL_HELP,
  isOpenRequest,
  privacyKeys,
  requestDueText,
  requestRoute,
  REQUESTS_PATH,
} from "./model";

/** How staff take a request; the app and online account are the customer's own. */
const STAFF_CHANNELS: readonly DataRequestChannel[] = ["counter", "phone", "email", "letter"];

const customerText = (request: DataRequestDto): string =>
  `${request.customer.code} · ${request.customer.name}`;

const columns: ColumnDef<DataRequestDto>[] = [
  {
    id: "number",
    header: "Request",
    cell: ({ row }) => <span className="font-mono text-sm">{row.original.number}</span>,
    meta: { label: "Request", csv: (row) => row.number },
  },
  {
    id: "customer",
    header: "Customer",
    cell: ({ row }) => <span className="font-medium">{customerText(row.original)}</span>,
    meta: { label: "Customer", csv: customerText },
  },
  {
    id: "type",
    header: "Asks for",
    cell: ({ row }) => DATA_REQUEST_TYPE_LABELS[row.original.type],
    meta: { label: "Asks for", csv: (row) => DATA_REQUEST_TYPE_LABELS[row.type] },
  },
  {
    id: "channel",
    header: "Taken",
    cell: ({ row }) => DATA_REQUEST_CHANNEL_LABELS[row.original.channel],
    meta: {
      label: "Taken",
      lowPriority: true,
      csv: (row) => DATA_REQUEST_CHANNEL_LABELS[row.channel],
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <RequestStatusBadges request={row.original} />,
    meta: { label: "Status", csv: (row) => DATA_REQUEST_STATUS_LABELS[row.status] },
  },
  {
    id: "dueAt",
    header: "Due",
    cell: ({ row }) => <span className="text-sm">{requestDueText(row.original)}</span>,
    meta: { label: "Due", sortField: "dueAt", csv: (row) => requestDueText(row) },
  },
  {
    id: "receivedAt",
    header: "Received",
    cell: ({ row }) => <span className="text-sm">{formatDateTime(row.original.receivedAt)}</span>,
    meta: {
      label: "Received",
      sortField: "receivedAt",
      lowPriority: true,
      csv: (row) => formatDateTime(row.receivedAt),
    },
  },
];

/** CUS-09: customers' requests for their data, oldest due first. */
export function DataRequestsList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<DataRequestDto>({
    screen: "privacy.requests",
    path: "/privacy/requests",
    queryKey: privacyKeys.requests,
    sort: "dueAt",
    filters: { status: "open", type: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Data requests"
        description="Customers may ask for a copy of their data, a correction, erasure, or an end to marketing and profiling. Check who is asking, then answer within the time the rules allow."
        actions={
          can("privacy.manage")
            ? [
                {
                  label: "Take a request",
                  icon: Plus,
                  onSelect: () => router.push(`${REQUESTS_PATH}/new`),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(requestRoute(row.id))}
        caption="Data requests"
        exportName="data-requests"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "open",
                options: [
                  { value: "open", label: "Waiting for an answer" },
                  { value: "received", label: DATA_REQUEST_STATUS_LABELS.received },
                  { value: "verified", label: DATA_REQUEST_STATUS_LABELS.verified },
                  { value: "fulfilled", label: DATA_REQUEST_STATUS_LABELS.fulfilled },
                  { value: "rejected", label: DATA_REQUEST_STATUS_LABELS.rejected },
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "type",
                label: "Asks for",
                value: state.filters.type ?? "",
                options: [
                  { value: "", label: "Any request" },
                  ...DATA_REQUEST_TYPES.map((value) => ({
                    value,
                    label: DATA_REQUEST_TYPE_LABELS[value],
                  })),
                ],
                onChange: (type) => update({ type }),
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
              <span className="font-medium break-words">{customerText(row)}</span>
              <RequestStatusBadges request={row} />
            </div>
            <span className="text-sm">
              {DATA_REQUEST_TYPE_LABELS[row.type]} · <span className="font-mono">{row.number}</span>
            </span>
            <span className="text-sm text-muted-foreground">{requestDueText(row)}</span>
          </div>
        )}
        empty={
          <EmptyState
            icon={FileUser}
            title={screen.filtered ? "No data requests match" : "No requests waiting"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Requests taken at the counter, by phone or letter, and those customers make online, appear here."
            }
          />
        }
      />
    </>
  );
}

/** The customer the form was opened for, by id, shown in the picker. */
function usePrefilledCustomer(customerId: string | null) {
  return useQuery({
    queryKey: ["customers", "one", customerId],
    queryFn: () => api.get<CustomerDto>(`/customers/${customerId ?? ""}`),
    enabled: customerId !== null,
    select: (customer): SubjectRef => ({
      id: customer.id,
      label: `${customer.code} · ${customer.name}`,
    }),
  });
}

/** CUS-09: staff record a request taken at the counter, by phone, email or letter. */
export function DataRequestNew() {
  const router = useRouter();
  const params = useSearchParams();
  const [prefillId] = useState(() => params.get("customerId"));
  const prefilled = usePrefilledCustomer(prefillId);
  const mutation = usePrivacyMutation<DataRequestDto>();
  const [id] = useState(uuidv7);
  const [picked, setPicked] = useState<SubjectRef | null>(null);
  const [type, setType] = useState<DataRequestType | "">("");
  const [channel, setChannel] = useState<DataRequestChannel | "">("counter");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clear = (key: string) => setErrors((current) => ({ ...current, [key]: "" }));
  const customer = picked ?? prefilled.data ?? null;
  return (
    <>
      <PageHeader
        title="Take a data request"
        breadcrumbs={[{ label: "Data requests", href: REQUESTS_PATH }, { label: "New" }]}
      />
      <FormLayout
        dirty={Boolean(picked || type || details)}
        pending={mutation.isPending}
        submitLabel="Record request"
        onCancel={() => router.push(REQUESTS_PATH)}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!customer) problems.customerId = "Find the customer who is asking";
          if (!type) problems.type = "Choose what the customer asks for";
          if (!channel) problems.channel = "Choose how the request came in";
          if (!details.trim()) problems.details = "Write what the customer asked, in their words";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              path: "/privacy/requests",
              body: { id, customerId: customer?.id, type, channel, details: details.trim() },
            },
            {
              onSuccess: (created) => {
                toast.success(`Request ${created.number} recorded`);
                router.push(requestRoute(created.id));
              },
              onError: (failure) => setErrors(formErrorsOf(failure)),
            },
          );
        }}
      >
        <FormSection
          title="Who is asking"
          description="Record the request now, even before the identity is checked: the time to answer starts when it is received."
        >
          <Field
            id="request-customer"
            label="Customer"
            required
            error={errors.customerId || undefined}
          >
            {prefillId && prefilled.isPending ? (
              <p className="text-sm text-muted-foreground">Loading the customer…</p>
            ) : (
              <SubjectPicker
                id="request-customer"
                kind="customer"
                value={customer}
                onChange={(value) => {
                  setPicked(value);
                  clear("customerId");
                }}
                invalid={Boolean(errors.customerId)}
              />
            )}
          </Field>
          {prefilled.isError ? (
            <Alert
              tone="warning"
              title="The customer could not be loaded"
              className="md:col-span-2"
            >
              Find them by typing instead.
            </Alert>
          ) : null}
        </FormSection>
        <FormSection title="The request">
          <Field id="request-type" label="Asks for" required error={errors.type || undefined}>
            <SelectControl
              id="request-type"
              value={type}
              onChange={(value) => {
                setType(value as DataRequestType);
                clear("type");
              }}
              placeholder="Choose"
              invalid={Boolean(errors.type)}
              describedById={errors.type ? "request-type-error" : undefined}
              options={DATA_REQUEST_TYPES.map((value) => ({
                value,
                label: DATA_REQUEST_TYPE_LABELS[value],
              }))}
            />
          </Field>
          <Field id="request-channel" label="Taken" required error={errors.channel || undefined}>
            <SelectControl
              id="request-channel"
              value={channel}
              onChange={(value) => {
                setChannel(value as DataRequestChannel);
                clear("channel");
              }}
              placeholder="Choose"
              invalid={Boolean(errors.channel)}
              describedById={errors.channel ? "request-channel-error" : undefined}
              options={STAFF_CHANNELS.map((value) => ({
                value,
                label: DATA_REQUEST_CHANNEL_LABELS[value],
              }))}
            />
          </Field>
          {type ? (
            <Alert tone="info" title="When it is answered" className="md:col-span-2">
              {FULFIL_HELP[type]}
            </Alert>
          ) : null}
          <Field
            id="request-details"
            label="What the customer asked"
            required
            error={errors.details || undefined}
            className="md:col-span-2"
          >
            <Textarea
              {...describedBy("request-details", errors.details || undefined)}
              value={details}
              maxLength={DATA_REQUEST_TEXT_MAX}
              rows={4}
              onChange={(event) => {
                setDetails(event.target.value);
                clear("details");
              }}
            />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}

type RequestStep = "verify" | "fulfil" | "reject";

/** The button that moves an open request on; none once it is answered. */
const NEXT_STEP: Readonly<
  Partial<Record<DataRequestStatus, { step: RequestStep; label: string; icon: typeof UserCheck }>>
> = {
  received: { step: "verify", label: "Check identity", icon: UserCheck },
  verified: { step: "fulfil", label: "Mark done", icon: CheckCheck },
};

type StepProps = { data: DataRequestDto; onDone: () => void };

function StepForm({ step, ...props }: StepProps & { step: RequestStep }) {
  const forms: Readonly<Record<RequestStep, (stepProps: StepProps) => React.JSX.Element>> = {
    verify: VerifyForm,
    fulfil: FulfilForm,
    reject: RejectForm,
  };
  const Form = forms[step];
  return <Form {...props} />;
}

/** CUS-09: one request — who asked, for what, the identity check and the answer. */
export function DataRequestPage({ id }: { id: string }) {
  const { can } = useSession();
  const [step, setStep] = useState<RequestStep | null>(null);
  const item = useQuery({
    queryKey: privacyKeys.request(id),
    queryFn: () => api.get<DataRequestDto>(`/privacy/requests/${id}`),
  });
  const crumbs = [{ label: "Data requests", href: REQUESTS_PATH }];
  if (item.isPending || item.isError)
    return (
      <>
        <PageHeader title="Data request" breadcrumbs={crumbs} />
        {item.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </>
    );
  const data = item.data;
  const manage = can("privacy.manage");
  const open = isOpenRequest(data);
  const copyReady =
    data.type === "access" && data.verifiedAt !== null && data.status !== "rejected";
  const next = manage ? NEXT_STEP[data.status] : undefined;
  const primaryAction = next ? (
    <Button onClick={() => setStep(next.step)}>
      <next.icon aria-hidden />
      {next.label}
    </Button>
  ) : undefined;
  return (
    <>
      <DocumentPage
        title={`${DATA_REQUEST_TYPE_LABELS[data.type]} · ${data.customer.name}`}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<RequestStatusBadges request={data} />}
        facts={[
          { label: "Request", value: <span className="font-mono">{data.number}</span> },
          {
            label: "Customer",
            value: (
              <Link
                href={`/customers/${data.customer.id}`}
                className="text-primary hover:underline"
              >
                {customerText(data)}
              </Link>
            ),
          },
          { label: "Taken", value: DATA_REQUEST_CHANNEL_LABELS[data.channel] },
          {
            label: "Received",
            value: `${formatDateTime(data.receivedAt)}${data.receivedBy ? ` · ${data.receivedBy.name}` : ""}`,
          },
          { label: "Due", value: requestDueText(data) },
          ...(data.verifiedAt && data.verifyMethod
            ? [
                {
                  label: "Identity checked",
                  value: `${IDENTITY_CHECK_METHOD_LABELS[data.verifyMethod]} · ${formatDateTime(data.verifiedAt)}${data.verifiedBy ? ` · ${data.verifiedBy.name}` : ""}`,
                },
              ]
            : []),
          ...(data.closedAt
            ? [
                {
                  label: data.status === "rejected" ? "Refused" : "Done",
                  value: `${formatDateTime(data.closedAt)}${data.closedBy ? ` · ${data.closedBy.name}` : ""}`,
                },
              ]
            : []),
        ]}
        primaryAction={primaryAction}
        actions={
          manage && open
            ? [{ label: "Refuse", icon: Ban, destructive: true, onSelect: () => setStep("reject") }]
            : []
        }
        tabs={[
          {
            value: "request",
            label: "Request",
            content: (
              <div className="flex max-w-3xl flex-col gap-4">
                {data.status === "received" ? (
                  <Alert tone="info" title="Check who is asking first">
                    Nothing is given out or changed until the identity is checked: photo ID in
                    person, a code sent to the registered mobile, or a signed letter with a copy of
                    ID.
                  </Alert>
                ) : null}
                {data.status === "verified" ? (
                  <Alert tone={data.type === "erasure" ? "warning" : "info"} title="To answer">
                    {FULFIL_HELP[data.type]}
                  </Alert>
                ) : null}
                <TextBlock
                  id="request-details-title"
                  title="What the customer asked"
                  text={data.details}
                />
                <TextBlock
                  id="request-verify-title"
                  title="How the identity was checked"
                  text={data.verifyNote}
                />
                <TextBlock id="request-response-title" title="What was done" text={data.response} />
                <TextBlock
                  id="request-reject-title"
                  title="Why it was refused"
                  text={data.rejectedReason}
                />
                {data.type === "erasure" && open ? (
                  <ErasureBlockers customerId={data.customer.id} />
                ) : null}
                {copyReady && manage ? (
                  <div>
                    <Button
                      variant="outline"
                      onClick={() =>
                        void downloadRequestCopy(`/privacy/requests/${data.id}/export`, data.number)
                      }
                    >
                      <Download aria-hidden />
                      Download the copy (Excel)
                    </Button>
                  </div>
                ) : null}
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "data_request", entityId: data.id }}
      />
      <Dialog open={step !== null} onOpenChange={(next) => (next ? null : setStep(null))}>
        <DialogContent>
          {step ? <StepForm step={step} data={data} onDone={() => setStep(null)} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function VerifyForm({ data, onDone }: { data: DataRequestDto; onDone: () => void }) {
  const mutation = usePrivacyMutation<DataRequestDto>();
  const [method, setMethod] = useState<IdentityCheckMethod | "">("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!method) problems.method = "Choose how the identity was checked";
        if (!note.trim()) problems.note = "Write what was seen, such as the ID's last four digits";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        setErrors({});
        mutation.mutate(
          { path: `/privacy/requests/${data.id}/verify`, body: { method, note: note.trim() } },
          {
            onSuccess: () => {
              toast.success("Identity checked");
              onDone();
            },
            onError: (failure) => setErrors(formErrorsOf(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Check who is asking</DialogTitle>
        <DialogDescription>
          {data.number}, {data.customer.name}. Only the customer, or someone they authorised in
          writing, may have their data.
        </DialogDescription>
      </DialogHeader>
      <Field
        id="verify-method"
        label="How it was checked"
        required
        error={errors.method || undefined}
      >
        <SelectControl
          id="verify-method"
          value={method}
          onChange={(value) => setMethod(value as IdentityCheckMethod)}
          placeholder="Choose"
          invalid={Boolean(errors.method)}
          describedById={errors.method ? "verify-method-error" : undefined}
          options={IDENTITY_CHECK_METHODS.filter((value) => value !== "signed_in_account").map(
            (value) => ({ value, label: IDENTITY_CHECK_METHOD_LABELS[value] }),
          )}
        />
      </Field>
      <Field
        id="verify-note"
        label="What was seen"
        hint="Do not copy a whole ID number: the last four digits are enough."
        required
        error={errors.note || undefined}
      >
        <Textarea
          {...describedBy("verify-note", errors.note || undefined)}
          value={note}
          maxLength={DATA_REQUEST_TEXT_MAX}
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
          Identity checked
        </Button>
      </DialogFooter>
    </form>
  );
}

function FulfilForm({ data, onDone }: { data: DataRequestDto; onDone: () => void }) {
  const mutation = usePrivacyMutation<DataRequestDto>();
  const erasure = data.type === "erasure";
  return (
    <NoteStepForm
      title={erasure ? "Erase the customer's data" : "Mark the request done"}
      description={FULFIL_HELP[data.type]}
      label={erasure ? "Note for the record" : "What was done"}
      submitLabel={erasure ? "Erase and mark done" : "Mark done"}
      emptyMessage="Write what was done"
      maxLength={DATA_REQUEST_TEXT_MAX}
      destructive={erasure}
      pending={mutation.isPending}
      onCancel={onDone}
      onSubmit={(response, fail) =>
        mutation.mutate(
          { path: `/privacy/requests/${data.id}/fulfil`, body: { response } },
          {
            onSuccess: () => {
              toast.success(erasure ? "Customer erased; request done" : "Request done");
              onDone();
            },
            onError: (failure) => fail(errorMessage(failure)),
          },
        )
      }
    >
      {erasure ? <ErasureBlockers customerId={data.customer.id} /> : null}
    </NoteStepForm>
  );
}

function RejectForm({ data, onDone }: { data: DataRequestDto; onDone: () => void }) {
  const mutation = usePrivacyMutation<DataRequestDto>();
  return (
    <NoteStepForm
      title="Refuse the request"
      description={`${data.number}, ${data.customer.name}. Tell the customer why, for example when the identity could not be checked or the law needs the data kept.`}
      label="Why it is refused"
      submitLabel="Refuse request"
      emptyMessage="Write why the request is refused"
      maxLength={DATA_REQUEST_TEXT_MAX}
      destructive
      pending={mutation.isPending}
      onCancel={onDone}
      onSubmit={(reason, fail) =>
        mutation.mutate(
          { path: `/privacy/requests/${data.id}/reject`, body: { reason } },
          {
            onSuccess: () => {
              toast.success("Request refused");
              onDone();
            },
            onError: (failure) => fail(errorMessage(failure)),
          },
        )
      }
    />
  );
}
