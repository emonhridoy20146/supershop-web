"use client";

import {
  businessDateOf,
  DESTRUCTION_METHOD_LABELS,
  DESTRUCTION_METHODS,
  DESTRUCTION_REASON_LABELS,
  DESTRUCTION_REASONS,
  milliQty,
  paisa,
  uuidv7,
  type DestructionDto,
  type DestructionMethod,
  type DestructionReason,
  type DestructionStatus,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CheckCircle2,
  FileText,
  Flame,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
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
import { ImageUploadButton } from "@/components/image-upload";
import { Money, Qty } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge, type Status } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { serialsRefusal, useSerialPrompt } from "@/features/serials/serial-prompt";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { ApiError, api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  inventoryKeys,
  useFractionUnits,
  useInventoryMutation,
  useLocations,
  useVariantStock,
} from "./api";
import { LineItemsEditor, lineErrors, type ItemLine } from "./line-items";
import { itemName } from "./item-name";
import {
  approvalByMaker,
  SelfApprovalNote,
  selfApprovalSuffix,
} from "@/features/workflow/self-approval";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const STATUS: Readonly<Record<DestructionStatus, { status: Status; label: string }>> = {
  draft: { status: "pending", label: "Awaiting approval" },
  posted: { status: "posted", label: "Destroyed" },
  rejected: { status: "rejected", label: "Rejected" },
};

export function DestructionStatusBadge({ status }: { status: DestructionStatus }) {
  return <StatusBadge status={STATUS[status].status} label={STATUS[status].label} />;
}

const recordNumber = (record: { number: string | null }) => record.number ?? "Draft";

const columns: ColumnDef<DestructionDto>[] = [
  {
    id: "number",
    header: "Record",
    cell: ({ row }) => (
      <Link
        href={`/inventory/destructions/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {recordNumber(row.original)}
      </Link>
    ),
    meta: { label: "Record", sortField: "number", csv: (record) => record.number ?? "" },
  },
  {
    id: "destroyedOn",
    header: "Destroyed on",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">{formatDate(row.original.destroyedOn)}</span>
    ),
    meta: { label: "Destroyed on", sortField: "destroyedOn", csv: (record) => record.destroyedOn },
  },
  {
    id: "reason",
    header: "Reason",
    cell: ({ row }) => DESTRUCTION_REASON_LABELS[row.original.reason],
    meta: { label: "Reason", csv: (record) => DESTRUCTION_REASON_LABELS[record.reason] },
  },
  {
    id: "method",
    header: "Method",
    cell: ({ row }) => DESTRUCTION_METHOD_LABELS[row.original.method],
    meta: {
      label: "Method",
      lowPriority: true,
      csv: (record) => DESTRUCTION_METHOD_LABELS[record.method],
    },
  },
  {
    id: "items",
    header: "Items",
    cell: ({ row }) => row.original.lines.length,
    meta: {
      label: "Items",
      align: "right",
      lowPriority: true,
      csv: (record) => record.lines.length,
    },
  },
  {
    id: "value",
    header: "Value",
    cell: ({ row }) =>
      row.original.valuePaisa == null ? "—" : <Money value={paisa(row.original.valuePaisa)} />,
    meta: { label: "Value", align: "right", csv: (record) => record.valuePaisa ?? "" },
  },
  {
    id: "witnesses",
    header: "Witnesses",
    cell: ({ row }) => (
      <span className="line-clamp-1 max-w-48">{row.original.witnesses.join(", ")}</span>
    ),
    meta: { label: "Witnesses", lowPriority: true, csv: (record) => record.witnesses.join("; ") },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <DestructionStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (record) => STATUS[record.status].label },
  },
];

/** INV-12: the destruction register — expired and unsafe goods destroyed, witnessed and approved. */
export function DestructionsList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<DestructionDto>({
    screen: "inventory.destructions",
    path: "/destructions",
    queryKey: (query) =>
      inventoryKeys.documents("destructions", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", reason: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("destruction.create") ? (
    <Button asChild>
      <Link href="/inventory/destructions/new">
        <Plus aria-hidden />
        Record destruction
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Destruction register"
        description="Goods destroyed with witnesses and evidence, as food-safety inspections ask; stock leaves when a second person approves."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(record) => record.id}
        onOpen={(record) => router.push(`/inventory/destructions/${record.id}`)}
        caption="Destruction register"
        exportName="destruction-register"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number",
            }}
            dateRange={{
              from: state.filters.from ?? "",
              to: state.filters.to ?? "",
              onChange: ({ from, to }) => update({ from, to }),
            }}
            filters={[
              {
                key: "reason",
                label: "Reason",
                value: state.filters.reason ?? "",
                options: [
                  { value: "", label: "Any reason" },
                  ...DESTRUCTION_REASONS.map((value) => ({
                    value,
                    label: DESTRUCTION_REASON_LABELS[value],
                  })),
                ],
                onChange: (reason) => update({ reason }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...(Object.keys(STATUS) as DestructionStatus[]).map((value) => ({
                    value,
                    label: STATUS[value].label,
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
        renderCard={(record) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{recordNumber(record)}</span>
              <DestructionStatusBadge status={record.status} />
            </div>
            <span className="text-sm">{DESTRUCTION_REASON_LABELS[record.reason]}</span>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {formatDate(record.destroyedOn)} · {record.lines.length} item
                {record.lines.length === 1 ? "" : "s"}
              </span>
              {record.valuePaisa == null ? null : (
                <Money value={paisa(record.valuePaisa)} className="text-foreground" />
              )}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Flame}
            title={screen.filtered ? "No records match" : "Nothing destroyed yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Record expired or unsafe goods when they are destroyed, with who saw it and a photo."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                addButton
              )
            }
          />
        }
      />
    </>
  );
}

// Form -----------------------------------------------------------------------------------------------

function BatchChoice({
  variantId,
  value,
  onChange,
  sku,
}: {
  variantId: string;
  value: string;
  onChange: (batchId: string) => void;
  sku: string;
}) {
  const { activeBranch } = useSession();
  const stock = useVariantStock(variantId, activeBranch?.id ?? null);
  const batches = (stock.data?.batches ?? []).filter((batch) => batch.onHandMilli > 0);
  return (
    <div className="w-48">
      <SelectControl
        id={`batch-${variantId}`}
        ariaLabel={`Batch of ${sku}`}
        value={value}
        onChange={onChange}
        placeholder="Expired first"
        noneLabel="Expired / oldest first"
        options={batches.map((batch) => ({
          value: batch.id,
          label: `${batch.batchNo ?? "No batch no."}${batch.expiryDate ? ` · exp ${formatDate(batch.expiryDate)}` : ""}${batch.expired ? " (expired)" : ""}`,
        }))}
        disabled={stock.isPending}
      />
    </div>
  );
}

function DestructionForm({ record }: { record?: DestructionDto }) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const locations = useLocations(activeBranch?.id ?? null);
  const allowsFraction = useFractionUnits();
  const mutation = useInventoryMutation();
  const current = record ?? null;
  const [id] = useState(() => current?.id ?? uuidv7());
  const [reason, setReason] = useState<DestructionReason>(current?.reason ?? "expired");
  const [method, setMethod] = useState<DestructionMethod>(current?.method ?? "authority");
  const [methodNote, setMethodNote] = useState(current?.methodNote ?? "");
  const [destroyedOn, setDestroyedOn] = useState(
    current?.destroyedOn ?? businessDateOf(new Date()),
  );
  const [witnesses, setWitnesses] = useState<string[]>(current ? [...current.witnesses] : [""]);
  const [authorityRef, setAuthorityRef] = useState(current?.authorityRef ?? "");
  const [locationId, setLocationId] = useState(current?.location.id ?? "");
  const [attachment, setAttachment] = useState(current?.attachment ?? null);
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [batches, setBatches] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (current?.lines ?? []).map((line) => [line.variant.id, line.batch?.id ?? ""]),
    ),
  );
  const [lines, setLines] = useState<ItemLine[]>(() =>
    (current?.lines ?? []).map((line) => ({
      key: line.variant.id,
      item: {
        variantId: line.variant.id,
        sku: line.variant.sku,
        name: itemName(line.variant),
        unitCode: line.variant.unitCode,
        allowsFraction: allowsFraction(line.variant.unitCode),
      },
      qty: milliQty(line.qtyMilli),
    })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** Q-SER1: one serial per piece of a serial-tracked line, checked when the draft is saved. */
  const serials = useSerialPrompt(
    "destruction",
    (current?.lines ?? [])
      .filter((line) => (line.serialNos ?? []).length > 0)
      .map((line) => ({
        key: line.variant.id,
        label: itemName(line.variant),
        required: (line.serialNos ?? []).length,
        serialNos: line.serialNos ?? [],
      })),
  );
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);
  const today = businessDateOf(new Date());
  const touch = () => setTouched(true);

  /** Q-SER1: the API names the draft line that needs serials; its field is added below. */
  const askSerials = (error: unknown) => {
    const refusal = serialsRefusal(error);
    const line = refusal?.lineNo ? lines[refusal.lineNo - 1] : undefined;
    if (!refusal || !line) return false;
    serials.ask({ key: line.key, label: line.item.name, required: refusal.required });
    setFormError("Scan the serial of each piece of the serial-tracked items");
    return true;
  };

  const submit = () => {
    const problems: Record<string, string> = { ...lineErrors(lines) };
    const named = witnesses.map((name) => name.trim()).filter(Boolean);
    if (lines.length === 0) problems.lines = "Add at least one item";
    if (named.length === 0) problems.witnesses = "Name at least one witness";
    if (destroyedOn > today) problems.destroyedOn = "Not in the future";
    if (method === "other" && !methodNote.trim()) problems.methodNote = "Say how it was destroyed";
    setErrors(problems);
    if (Object.values(problems).some(Boolean)) {
      setFormError("Check the highlighted fields");
      return;
    }
    if (!serials.complete) {
      setFormError("Scan the serial of every piece first");
      return;
    }
    setFormError(null);
    const body = {
      reason,
      method,
      methodNote: methodNote.trim() || null,
      destroyedOn,
      witnesses: named,
      authorityRef: authorityRef.trim() || null,
      locationId: locationId || null,
      attachmentFileId: attachment?.id ?? null,
      notes: notes.trim() || null,
      lines: lines.map((line) => ({
        variantId: line.item.variantId,
        serialNos: serials.serialsOf(line.key),
        batchId: batches[line.key] || null,
        qtyMilli: line.qty ?? 0,
        note: null,
      })),
    };
    mutation.mutate(
      current
        ? {
            method: "patch",
            path: `/destructions/${current.id}`,
            body: { ...body, ifUnmodifiedSince: current.updatedAt },
          }
        : { method: "post", path: "/destructions", body: { id, ...body } },
      {
        onSuccess: () => {
          setSaved(true);
          toast.success(
            current ? "Draft saved" : "Recorded; a manager approves it to take the stock out",
          );
          router.push(`/inventory/destructions/${id}`);
        },
        onError: (error) => {
          if (askSerials(error)) return;
          if (error instanceof ApiError) {
            const fields: Record<string, string> = {};
            for (const issue of error.fieldErrors) {
              const match = /^lines\.(\d+)\./.exec(issue.path);
              const line = match ? lines[Number(match[1])] : undefined;
              if (line) fields[`qty-${line.key}`] = issue.message;
              else fields[issue.path.split(".")[0] ?? "form"] = issue.message;
            }
            setErrors((all) => ({ ...all, ...fields }));
          }
          setFormError(
            isStale(error)
              ? "Someone else changed this draft. Reload the page and try again."
              : errorMessage(error),
          );
        },
      },
    );
  };

  return (
    <FormLayout
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      dirty={touched && !saved}
      pending={mutation.isPending}
      submitLabel={current ? "Save draft" : "Record for approval"}
      onCancel={() =>
        router.push(current ? `/inventory/destructions/${current.id}` : "/inventory/destructions")
      }
      error={<FormError message={formError} />}
      stickyActions
    >
      <FormSection title="What happened" description="Why and how the goods were destroyed.">
        <Field id="ds-reason" label="Reason" required>
          <SelectControl
            id="ds-reason"
            value={reason}
            onChange={(value) => {
              touch();
              setReason(value as DestructionReason);
            }}
            placeholder="Reason"
            options={DESTRUCTION_REASONS.map((value) => ({
              value,
              label: DESTRUCTION_REASON_LABELS[value],
            }))}
          />
        </Field>
        <Field id="ds-date" label="Destroyed on" required error={errors.destroyedOn}>
          <Input
            id="ds-date"
            type="date"
            max={today}
            value={destroyedOn}
            onChange={(event) => {
              touch();
              setDestroyedOn(event.target.value);
            }}
            aria-invalid={errors.destroyedOn ? true : undefined}
          />
        </Field>
        <Field id="ds-method" label="Method" required>
          <SelectControl
            id="ds-method"
            value={method}
            onChange={(value) => {
              touch();
              setMethod(value as DestructionMethod);
            }}
            placeholder="Method"
            options={DESTRUCTION_METHODS.map((value) => ({
              value,
              label: DESTRUCTION_METHOD_LABELS[value],
            }))}
          />
        </Field>
        <Field
          id="ds-method-note"
          label="How exactly"
          required={method === "other"}
          hint="e.g. Handed to Dhaka North City Corporation waste unit."
          error={errors.methodNote}
        >
          <Input
            id="ds-method-note"
            value={methodNote}
            onChange={(event) => {
              touch();
              setMethodNote(event.target.value);
            }}
            maxLength={300}
          />
        </Field>
        <Field
          id="ds-authority"
          label="Authority or contractor reference"
          hint="Certificate or memo number, when there is one."
        >
          <Input
            id="ds-authority"
            value={authorityRef}
            onChange={(event) => {
              touch();
              setAuthorityRef(event.target.value);
            }}
            maxLength={120}
          />
        </Field>
        <Field id="ds-location" label="Taken from">
          <WithQuickCreate
            entity="location"
            onCreated={(created) => {
              const value = created.id;
              touch();
              setLocationId(value);
            }}
          >
            <SelectControl
              id="ds-location"
              value={locationId}
              onChange={(value) => {
                touch();
                setLocationId(value);
              }}
              placeholder="Default location"
              noneLabel="Default location (sales floor)"
              options={(locations.data ?? []).map((location) => ({
                value: location.id,
                label: `${location.code} · ${location.name}`,
              }))}
            />
          </WithQuickCreate>
        </Field>
      </FormSection>
      <FormSection
        title="Witnesses"
        description="Who saw the goods destroyed: name and role or office."
      >
        <div className="flex flex-col gap-2 md:col-span-2">
          {witnesses.map((name, index) => (
            <div key={index} className="flex gap-2">
              <Input
                aria-label={`Witness ${index + 1}`}
                value={name}
                placeholder="e.g. Rahim Uddin, branch manager"
                onChange={(event) => {
                  touch();
                  setErrors((all) => ({ ...all, witnesses: "" }));
                  setWitnesses((all) =>
                    all.map((entry, at) => (at === index ? event.target.value : entry)),
                  );
                }}
                maxLength={120}
                aria-invalid={errors.witnesses && index === 0 ? true : undefined}
              />
              {witnesses.length > 1 ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove witness ${index + 1}`}
                  onClick={() => {
                    touch();
                    setWitnesses((all) => all.filter((_, at) => at !== index));
                  }}
                >
                  <X aria-hidden />
                </Button>
              ) : null}
            </div>
          ))}
          {errors.witnesses ? (
            <p role="alert" className="text-xs font-medium text-destructive-strong">
              {errors.witnesses}
            </p>
          ) : null}
          {witnesses.length < 10 ? (
            <Button
              variant="outline"
              className="self-start"
              onClick={() => setWitnesses((all) => [...all, ""])}
            >
              <UserPlus aria-hidden />
              Add witness
            </Button>
          ) : null}
        </div>
      </FormSection>
      <section className="flex flex-col gap-3" aria-label="Goods destroyed">
        <LineItemsEditor
          id="ds-add"
          label="Goods destroyed"
          lines={lines}
          onChange={(next) => {
            touch();
            setLines(next);
          }}
          errors={errors}
          onError={(key, message) => setErrors((all) => ({ ...all, [key]: message }))}
          extra={(line) => (
            <BatchChoice
              variantId={line.item.variantId}
              sku={line.item.sku}
              value={batches[line.key] ?? ""}
              onChange={(batchId) => {
                touch();
                setBatches((all) => ({ ...all, [line.key]: batchId }));
              }}
            />
          )}
        />
        {serials.fields}
      </section>
      <FormSection title="Evidence and notes">
        <div className="flex flex-col gap-2 md:col-span-2">
          <span className="text-sm font-medium">Photo or certificate</span>
          <div className="flex flex-wrap items-center gap-3">
            {attachment ? (
              <a
                href={attachment.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                <FileText className="size-4" aria-hidden />
                Attached file
              </a>
            ) : null}
            <ImageUploadButton
              purpose="document_attachment"
              onUploaded={(file) => {
                touch();
                setAttachment({ id: file.id, url: file.url });
              }}
            >
              {attachment ? "Replace file" : "Attach photo or certificate"}
            </ImageUploadButton>
            {attachment ? (
              <Button
                variant="ghost"
                onClick={() => {
                  touch();
                  setAttachment(null);
                }}
              >
                <Trash2 aria-hidden />
                Remove
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            Inspectors ask for it; the approver sees it before approving.
          </p>
        </div>
        <Field id="ds-notes" label="Notes" className="md:col-span-2">
          <Textarea
            id="ds-notes"
            value={notes}
            onChange={(event) => {
              touch();
              setNotes(event.target.value);
            }}
            maxLength={1000}
            rows={2}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

export function DestructionNew() {
  const units = useFractionUnits();
  return (
    <>
      <PageHeader
        title="Record destruction"
        breadcrumbs={[
          { label: "Destruction register", href: "/inventory/destructions" },
          { label: "New" },
        ]}
      />
      {units.ready ? <DestructionForm /> : <PageSkeleton />}
    </>
  );
}

function useDestruction(id: string) {
  return useQuery({
    queryKey: inventoryKeys.document("destructions", id),
    queryFn: () => api.get<DestructionDto>(`/destructions/${id}`),
  });
}

export function DestructionEdit({ id }: { id: string }) {
  const record = useDestruction(id);
  const units = useFractionUnits();
  const crumbs = [{ label: "Destruction register", href: "/inventory/destructions" }];
  if (record.isPending || record.isError || !units.ready)
    return (
      <>
        <PageHeader title="Edit destruction" breadcrumbs={crumbs} />
        {record.isError ? (
          <ErrorState error={record.error} onRetry={() => void record.refetch()} />
        ) : (
          <PageSkeleton />
        )}
      </>
    );
  return (
    <>
      <PageHeader title="Edit destruction record" breadcrumbs={[...crumbs, { label: "Edit" }]} />
      {record.data.status === "draft" ? (
        <DestructionForm key={record.data.updatedAt} record={record.data} />
      ) : (
        <Alert tone="info" title="Only records awaiting approval can be edited">
          This record is {STATUS[record.data.status].label.toLowerCase()} and stays in the register
          as it is.
        </Alert>
      )}
    </>
  );
}

type Confirming = "approve" | "reject" | "delete" | null;

/** INV-12: one destruction record, with the approval context (05 §6a). */
export function DestructionPage({ id }: { id: string }) {
  const router = useRouter();
  const { can, me } = useSession();
  const record = useDestruction(id);
  const mutation = useInventoryMutation();
  const [confirming, setConfirming] = useState<Confirming>(null);
  const crumbs = [{ label: "Destruction register", href: "/inventory/destructions" }];

  if (record.isPending || record.isError)
    return (
      <>
        <PageHeader title="Destruction" breadcrumbs={crumbs} />
        {record.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={record.error} onRetry={() => void record.refetch()} />
        )}
      </>
    );
  const data = record.data;
  const draft = data.status === "draft";
  // D-272: the owner may approve their own record (a self-approval); anyone else may not.
  const own = approvalByMaker(me, [data.createdBy?.id]);
  const mine = own.self && !own.allowed;
  const selfApproving = own.self && own.allowed;
  const canApprove = draft && can("stock.adjust.approve") && !mine;
  const showCost = data.valuePaisa !== undefined;
  const kind = confirming ?? "approve";
  const text = {
    approve: {
      title: "Approve and take the stock out?",
      description: `The goods leave ${data.location.code} at their average cost, dated today, and the record gets its number. Check the witnesses and the evidence first.`,
      label: "Approve",
      reason: false,
      destructive: false,
    },
    reject: {
      title: "Reject this record?",
      description: "Stock does not change. The record stays in the register as rejected.",
      label: "Reject",
      reason: true,
      destructive: true,
    },
    delete: {
      title: "Delete this draft?",
      description: "It was never approved, so stock is unchanged and nothing is kept.",
      label: "Delete draft",
      reason: false,
      destructive: true,
    },
  } as const;

  return (
    <>
      <DocumentPage
        title={
          data.number ? <span className="font-mono">{data.number}</span> : "Destruction record"
        }
        breadcrumbs={[...crumbs, { label: recordNumber(data) }]}
        status={<DestructionStatusBadge status={data.status} />}
        facts={[
          { label: "Reason", value: DESTRUCTION_REASON_LABELS[data.reason] },
          { label: "Destroyed on", value: formatDate(data.destroyedOn) },
          { label: "From", value: `${data.branch.code} · ${data.location.code}` },
          ...(showCost && data.valuePaisa != null
            ? [{ label: "Value", value: <Money value={paisa(data.valuePaisa)} /> }]
            : []),
        ]}
        primaryAction={
          canApprove ? (
            <Button onClick={() => setConfirming("approve")}>
              <CheckCircle2 aria-hidden />
              Approve
            </Button>
          ) : undefined
        }
        actions={[
          ...(canApprove
            ? [
                {
                  label: "Reject",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setConfirming("reject"),
                },
              ]
            : []),
          ...(draft && can("destruction.create")
            ? [
                {
                  label: "Edit",
                  icon: Pencil,
                  onSelect: () => router.push(`/inventory/destructions/${data.id}/edit`),
                },
                {
                  label: "Delete draft",
                  icon: Trash2,
                  destructive: true,
                  onSelect: () => setConfirming("delete"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "record",
            label: "Record",
            content: (
              <div className="flex flex-col gap-3">
                {draft && selfApproving && can("stock.adjust.approve") ? (
                  <SelfApprovalNote />
                ) : null}
                {draft && mine && can("stock.adjust.approve") ? (
                  <Alert tone="info" title="Waiting for approval">
                    You recorded this, so someone else must approve it.
                  </Alert>
                ) : draft && !can("stock.adjust.approve") ? (
                  <Alert tone="info" title="Waiting for approval">
                    A manager with the “Approve stock adjustments” permission approves it; stock
                    changes then.
                  </Alert>
                ) : null}
                {data.status === "rejected" ? (
                  <Alert tone="info" title="Rejected">
                    {data.rejectReason}
                    {data.rejectedBy ? ` · ${data.rejectedBy.name}` : ""}
                  </Alert>
                ) : null}
                <dl className="grid gap-x-6 gap-y-2 rounded-lg border p-4 text-sm sm:grid-cols-[auto_1fr]">
                  <dt className="text-muted-foreground">Method</dt>
                  <dd>
                    {DESTRUCTION_METHOD_LABELS[data.method]}
                    {data.methodNote ? ` — ${data.methodNote}` : ""}
                  </dd>
                  <dt className="text-muted-foreground">Witnesses</dt>
                  <dd>
                    <ul className="flex flex-col">
                      {data.witnesses.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                  </dd>
                  <dt className="text-muted-foreground">Authority reference</dt>
                  <dd>{data.authorityRef ?? "—"}</dd>
                  <dt className="text-muted-foreground">Evidence</dt>
                  <dd>
                    {data.attachment ? (
                      <a
                        href={data.attachment.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
                      >
                        <FileText className="size-4" aria-hidden />
                        Open photo or certificate
                      </a>
                    ) : (
                      <span className="text-warning-strong">None attached</span>
                    )}
                  </dd>
                  {data.notes ? (
                    <>
                      <dt className="text-muted-foreground">Notes</dt>
                      <dd>{data.notes}</dd>
                    </>
                  ) : null}
                </dl>
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Goods destroyed</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Item</TableHead>
                        <TableHead>Batch</TableHead>
                        <TableHead className="text-right">Quantity</TableHead>
                        {showCost ? <TableHead className="text-right">Value</TableHead> : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.lines.map((line) => (
                        <TableRow key={line.id}>
                          <TableCell>
                            <div className="flex min-w-40 flex-col">
                              <Link
                                href={`/inventory/stock/${line.variant.id}`}
                                className="font-medium hover:underline"
                              >
                                {itemName(line.variant)}
                              </Link>
                              <span className="font-mono text-xs text-muted-foreground">
                                {line.variant.sku}
                              </span>
                              {(line.serialNos ?? []).length > 0 ? (
                                <span className="font-mono text-xs text-muted-foreground">
                                  Serials: {(line.serialNos ?? []).join(", ")}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            {line.batch ? (
                              <span className="flex min-w-28 flex-col whitespace-nowrap">
                                <span className="font-mono">{line.batch.batchNo ?? "—"}</span>
                                {line.batch.expiryDate ? (
                                  <span className="text-muted-foreground">
                                    exp {formatDate(line.batch.expiryDate)}
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">Expired / oldest first</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Qty value={milliQty(line.qtyMilli)} unit={line.variant.unitCode} />
                          </TableCell>
                          {showCost ? (
                            <TableCell className="text-right">
                              {line.valuePaisa == null ? (
                                "—"
                              ) : (
                                <Money value={paisa(line.valuePaisa)} />
                              )}
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <ol
                  className="flex flex-col gap-1 text-sm text-muted-foreground"
                  aria-label="Progress"
                >
                  <li>
                    Recorded {formatDateTime(data.createdAt)}
                    {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                  </li>
                  {data.approvedAt ? (
                    <li>
                      Approved {formatDateTime(data.approvedAt)}
                      {data.approvedBy
                        ? ` by ${data.approvedBy.name}${selfApprovalSuffix(data.createdBy, data.approvedBy)}`
                        : ""}
                      {data.approvalNote ? ` — ${data.approvalNote}` : ""}
                    </li>
                  ) : null}
                  {data.rejectedAt ? (
                    <li>
                      Rejected {formatDateTime(data.rejectedAt)}
                      {data.rejectedBy ? ` by ${data.rejectedBy.name}` : ""}
                    </li>
                  ) : null}
                </ol>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "destruction", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(next) => (next ? undefined : setConfirming(null))}
        title={text[kind].title}
        description={text[kind].description}
        confirmLabel={text[kind].label}
        destructive={text[kind].destructive}
        requireReason={text[kind].reason}
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            kind === "delete"
              ? { method: "delete", path: `/destructions/${data.id}` }
              : {
                  method: "post",
                  path: `/destructions/${data.id}/${kind}`,
                  body: kind === "reject" ? { reason } : { note: null },
                },
            {
              onSuccess: () => {
                setConfirming(null);
                toast.success(
                  kind === "approve"
                    ? "Approved; the stock is out"
                    : kind === "reject"
                      ? "Record rejected"
                      : "Draft deleted",
                );
                if (kind === "delete") router.push("/inventory/destructions");
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          )
        }
      />
    </>
  );
}
