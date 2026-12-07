"use client";

import {
  ADJUSTMENT_REASON_DIRECTION,
  ADJUSTMENT_REASON_LABELS,
  ADJUSTMENT_REASONS,
  ADJUSTMENT_STATUSES,
  milliQty,
  paisa,
  permissionInfo,
  uuidv7,
  type AdjustmentDto,
  type AdjustmentReason,
  type AdjustmentStatus,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  Send,
  SlidersHorizontal,
  Trash2,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { approvedText, DocumentApprovalPanel } from "@/features/workflow/approvals";
import { stillAwaiting } from "@/features/workflow/model";
import { useSession } from "@/features/auth/session";
import { serialsRefusal, useSerialPrompt } from "@/features/serials/serial-prompt";
import { errorMessage, isStale } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { inventoryKeys, useFractionUnits, useInventoryMutation, useLocations } from "./api";
import { LineItemsEditor, lineErrors, type ItemLine } from "./line-items";
import { itemName } from "./stock-list";

const STATUS: Readonly<Record<AdjustmentStatus, { status: Status; label: string }>> = {
  draft: { status: "draft", label: "Draft" },
  pending: { status: "pending", label: "Waiting for approval" },
  posted: { status: "posted", label: "Posted" },
  rejected: { status: "rejected", label: "Rejected" },
};

export function AdjustmentStatusBadge({ status }: { status: AdjustmentStatus }) {
  return <StatusBadge status={STATUS[status].status} label={STATUS[status].label} />;
}

const columns: ColumnDef<AdjustmentDto>[] = [
  {
    id: "number",
    header: "Adjustment",
    cell: ({ row }) => (
      <Link
        href={`/inventory/adjustments/${row.original.id}`}
        className="font-mono font-medium hover:underline"
      >
        {row.original.number ?? "Draft"}
      </Link>
    ),
    meta: { label: "Adjustment", sortField: "number", csv: (item) => item.number ?? "Draft" },
  },
  {
    id: "reason",
    header: "Reason",
    cell: ({ row }) => ADJUSTMENT_REASON_LABELS[row.original.reason],
    meta: { label: "Reason", csv: (item) => ADJUSTMENT_REASON_LABELS[item.reason] },
  },
  {
    id: "lines",
    header: "Items",
    cell: ({ row }) => row.original.lines.length,
    meta: { label: "Items", align: "right", lowPriority: true, csv: (item) => item.lines.length },
  },
  {
    id: "value",
    header: "Value",
    cell: ({ row }) =>
      row.original.valuePaisa === undefined ? (
        "—"
      ) : (
        <Money value={paisa(row.original.valuePaisa)} />
      ),
    meta: { label: "Value", align: "right", csv: (item) => item.valuePaisa ?? "" },
  },
  {
    id: "createdAt",
    header: "Date",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDate(row.original.businessDate)}
      </span>
    ),
    meta: {
      label: "Date",
      sortField: "createdAt",
      lowPriority: true,
      csv: (item) => item.businessDate,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <AdjustmentStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (item) => STATUS[item.status].label },
  },
];

/** INV-05: stock written off or found, with approval above the threshold. */
export function AdjustmentsList() {
  const router = useRouter();
  const { can, activeBranch } = useSession();
  const screen = useListScreen<AdjustmentDto>({
    screen: "inventory.adjustments",
    path: "/adjustments",
    queryKey: (query) =>
      inventoryKeys.documents("adjustments", { ...query, branch: activeBranch?.id ?? null }),
    sort: "-createdAt",
    filters: { status: "", reason: "", from: "", to: "" },
  });
  const { state, update } = screen;
  const addButton = can("stock.adjust") ? (
    <Button asChild>
      <Link href="/inventory/adjustments/new">
        <Plus aria-hidden />
        New adjustment
      </Link>
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Adjustments"
        description="Damage, expiry, theft, samples and stock found. Large ones need a second person to approve."
        primaryAction={addButton}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(item) => item.id}
        onOpen={(item) => router.push(`/inventory/adjustments/${item.id}`)}
        caption="Adjustments"
        exportName="adjustments"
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
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...ADJUSTMENT_STATUSES.map((value) => ({ value, label: STATUS[value].label })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "reason",
                label: "Reason",
                value: state.filters.reason ?? "",
                options: [
                  { value: "", label: "Any reason" },
                  ...ADJUSTMENT_REASONS.map((value) => ({
                    value,
                    label: ADJUSTMENT_REASON_LABELS[value],
                  })),
                ],
                onChange: (reason) => update({ reason }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(item) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-medium">{item.number ?? "Draft"}</span>
              <AdjustmentStatusBadge status={item.status} />
            </div>
            <span className="text-sm text-muted-foreground">
              {ADJUSTMENT_REASON_LABELS[item.reason]} · {item.lines.length} item
              {item.lines.length === 1 ? "" : "s"} · {formatDate(item.businessDate)}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={SlidersHorizontal}
            title={screen.filtered ? "No adjustments match" : "No adjustments yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Record damaged, expired or missing stock here."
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

// Form (new or draft) -------------------------------------------------------------------------------
type Direction = "out" | "in";

/** INV-05: an adjustment draft. Quantities are entered as positive; the reason sets the sign. */
export function AdjustmentForm({ adjustment }: { adjustment?: AdjustmentDto }) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const locations = useLocations(activeBranch?.id ?? null);
  const allowsFraction = useFractionUnits();
  const mutation = useInventoryMutation();
  const current = adjustment ?? null;
  const [id] = useState(() => current?.id ?? uuidv7());
  const [reason, setReason] = useState<AdjustmentReason>(current?.reason ?? "damage");
  const [notes, setNotes] = useState(current?.notes ?? "");
  const [locationId, setLocationId] = useState(current?.lines[0]?.location.id ?? "");
  const [attachment, setAttachment] = useState(current?.attachment ?? null);
  const [directions, setDirections] = useState<Record<string, Direction>>(() =>
    Object.fromEntries(
      (current?.lines ?? []).map((line) => [line.variant.id, line.qtyMilli > 0 ? "in" : "out"]),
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
      qty: milliQty(Math.abs(line.qtyMilli)),
    })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** Q-SER1: one serial per piece of a serial-tracked line, checked when the draft is saved. */
  const serials = useSerialPrompt(
    "adjustment",
    (current?.lines ?? [])
      .filter((line) => (line.serialNos ?? []).length > 0)
      .map((line) => ({
        key: line.variant.id,
        label: itemName(line.variant),
        required: (line.serialNos ?? []).length,
        serialNos: line.serialNos ?? [],
      })),
  );
  const [saved, setSaved] = useState(false);
  const fixed = ADJUSTMENT_REASON_DIRECTION[reason];
  const directionOf = (key: string): Direction =>
    fixed === "either" ? (directions[key] ?? "out") : fixed;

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
    if (lines.length === 0) problems.lines = "Add at least one item";
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    if (!serials.complete) {
      setFormError("Scan the serial of every piece first");
      return;
    }
    setFormError(null);
    const body = {
      reason,
      notes: notes.trim() || null,
      attachmentFileId: attachment?.id ?? null,
      lines: lines.map((line) => ({
        variantId: line.item.variantId,
        serialNos: serials.serialsOf(line.key),
        locationId: locationId || null,
        qtyMilli: directionOf(line.key) === "out" ? -(line.qty ?? 0) : (line.qty ?? 0),
      })),
    };
    mutation.mutate(
      current
        ? {
            method: "patch",
            path: `/adjustments/${current.id}`,
            body: { ...body, ifUnmodifiedSince: current.updatedAt },
          }
        : { method: "post", path: "/adjustments", body: { id, ...body } },
      {
        onSuccess: () => {
          setSaved(true);
          toast.success(current ? "Draft saved" : "Adjustment saved as a draft");
          router.push(`/inventory/adjustments/${id}`);
        },
        onError: (error) => {
          if (askSerials(error)) return;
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
      dirty={!saved}
      pending={mutation.isPending}
      submitLabel="Save draft"
      onCancel={() =>
        router.push(current ? `/inventory/adjustments/${current.id}` : "/inventory/adjustments")
      }
      error={<FormError message={formError} />}
    >
      <FormSection
        title="Why"
        description="Nothing changes in stock until the adjustment is submitted (and approved when it is large)."
      >
        <Field id="adjustment-reason" label="Reason" required>
          <SelectControl
            id="adjustment-reason"
            value={reason}
            onChange={(next) => setReason(next as AdjustmentReason)}
            placeholder="Choose"
            options={ADJUSTMENT_REASONS.filter(
              (value) => value !== "transit_loss" || reason === "transit_loss",
            ).map((value) => ({
              value,
              label: ADJUSTMENT_REASON_LABELS[value],
            }))}
          />
        </Field>
        <Field id="adjustment-location" label="Location" hint="Where the stock is (or is found).">
          <SelectControl
            id="adjustment-location"
            value={locationId}
            onChange={setLocationId}
            placeholder="The default location"
            noneLabel="The default location"
            options={(locations.data ?? []).map((location) => ({
              value: location.id,
              label: `${location.code} · ${location.name}`,
            }))}
          />
        </Field>
        <Field
          id="adjustment-notes"
          label="Notes"
          hint="What happened; approvers read this."
          className="md:col-span-2"
        >
          <Textarea
            id="adjustment-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
            rows={2}
          />
        </Field>
        <div className="flex flex-col gap-2 md:col-span-2">
          <span className="text-sm font-medium">Evidence</span>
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
              onUploaded={(file) => setAttachment({ id: file.id, url: file.url })}
            >
              {attachment ? "Replace file" : "Attach photo or report"}
            </ImageUploadButton>
            {attachment ? (
              <Button variant="ghost" onClick={() => setAttachment(null)}>
                <Trash2 aria-hidden />
                Remove
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            A photo of the damage or a police report; JPEG, PNG or PDF up to 10 MB.
          </p>
        </div>
      </FormSection>
      <section className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          {fixed === "out"
            ? "Enter how much is lost; it is taken out of stock."
            : fixed === "in"
              ? "Enter how much was found; it is added to stock."
              : "Choose for each item whether it goes out or comes in."}
        </p>
        <LineItemsEditor
          id="adjustment-add"
          label="Items"
          lines={lines}
          onChange={setLines}
          errors={errors}
          onError={(key, message) => setErrors((all) => ({ ...all, [key]: message }))}
          extra={
            fixed === "either"
              ? (line) => (
                  <div className="w-28">
                    <SelectControl
                      id={`direction-${line.key}`}
                      value={directionOf(line.key)}
                      onChange={(next) =>
                        setDirections((all) => ({ ...all, [line.key]: next as Direction }))
                      }
                      placeholder="Out"
                      ariaLabel={`Direction for ${line.item.sku}`}
                      options={[
                        { value: "out", label: "Out" },
                        { value: "in", label: "In" },
                      ]}
                    />
                  </div>
                )
              : undefined
          }
        />
        {serials.fields}
      </section>
    </FormLayout>
  );
}

export function AdjustmentNew() {
  return (
    <>
      <PageHeader
        title="New adjustment"
        breadcrumbs={[{ label: "Adjustments", href: "/inventory/adjustments" }, { label: "New" }]}
      />
      <AdjustmentForm />
    </>
  );
}

function useAdjustment(id: string) {
  return useQuery({
    queryKey: inventoryKeys.document("adjustments", id),
    queryFn: () => api.get<AdjustmentDto>(`/adjustments/${id}`),
  });
}

export function AdjustmentEdit({ id }: { id: string }) {
  const adjustment = useAdjustment(id);
  // Whether each unit takes decimals must be known before the draft's lines are filled in.
  const units = useFractionUnits();
  const crumbs = [{ label: "Adjustments", href: "/inventory/adjustments" }];
  if (adjustment.isPending || adjustment.isError || !units.ready)
    return (
      <>
        <PageHeader title="Edit adjustment" breadcrumbs={crumbs} />
        {!adjustment.isError ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={adjustment.error} onRetry={() => void adjustment.refetch()} />
        )}
      </>
    );
  return (
    <>
      <PageHeader title="Edit draft adjustment" breadcrumbs={[...crumbs, { label: "Edit" }]} />
      {adjustment.data.status === "draft" ? (
        <AdjustmentForm key={adjustment.data.updatedAt} adjustment={adjustment.data} />
      ) : (
        <Alert tone="info" title="Only drafts can be edited">
          This adjustment has been submitted. A posted adjustment is corrected with a new one.
        </Alert>
      )}
    </>
  );
}

// Document page ---------------------------------------------------------------------------------------
type Confirming = "submit" | "approve" | "reject" | "delete" | null;

/** INV-05: one adjustment — its lines and value, and who must act on it (05 §6a approval context). */
export function AdjustmentPage({ id }: { id: string }) {
  const router = useRouter();
  const { can, me } = useSession();
  const adjustment = useAdjustment(id);
  const mutation = useInventoryMutation();
  const [confirming, setConfirming] = useState<Confirming>(null);
  const crumbs = [{ label: "Adjustments", href: "/inventory/adjustments" }];

  if (adjustment.isPending || adjustment.isError)
    return (
      <>
        <PageHeader title="Adjustment" breadcrumbs={crumbs} />
        {adjustment.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={adjustment.error} onRetry={() => void adjustment.refetch()} />
        )}
      </>
    );
  const data = adjustment.data;
  const mine = data.createdBy?.id === me.user.id || data.submittedBy?.id === me.user.id;
  const canApprove = can("stock.adjust.approve") && !mine;
  const showCost = can("cost.view");
  const run = (kind: Exclude<Confirming, null>, reason: string) => {
    const request =
      kind === "delete"
        ? { method: "delete" as const, path: `/adjustments/${data.id}` }
        : {
            method: "post" as const,
            path: `/adjustments/${data.id}/${kind}`,
            body:
              kind === "reject"
                ? { reason }
                : kind === "approve"
                  ? { note: reason || null }
                  : undefined,
          };
    mutation.mutate(request, {
      onSuccess: (result) => {
        setConfirming(null);
        if (kind === "approve" && stillAwaiting(result, "pending")) {
          toast.success(approvedText("the adjustment", true));
          return;
        }
        toast.success(
          kind === "submit"
            ? "Adjustment submitted"
            : kind === "approve"
              ? "Adjustment approved and posted"
              : kind === "reject"
                ? "Adjustment rejected"
                : "Draft deleted",
        );
        if (kind === "delete") router.push("/inventory/adjustments");
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  const primary =
    data.status === "draft" && can("stock.adjust") ? (
      <Button onClick={() => setConfirming("submit")}>
        <Send aria-hidden />
        Submit
      </Button>
    ) : data.status === "pending" && canApprove ? (
      <Button onClick={() => setConfirming("approve")}>
        <CheckCircle2 aria-hidden />
        Approve and post
      </Button>
    ) : undefined;

  const actions = [
    ...(data.status === "draft" && can("stock.adjust")
      ? [
          {
            label: "Edit draft",
            icon: Pencil,
            onSelect: () => router.push(`/inventory/adjustments/${data.id}/edit`),
          },
          {
            label: "Delete draft",
            icon: Trash2,
            destructive: true,
            onSelect: () => setConfirming("delete"),
          },
        ]
      : []),
    ...(data.status === "pending" && canApprove
      ? [
          {
            label: "Reject",
            icon: XCircle,
            destructive: true,
            onSelect: () => setConfirming("reject"),
          },
        ]
      : []),
  ];

  const text = {
    submit: {
      title: `Submit this adjustment?`,
      description: data.requiresApproval
        ? "It is above the approval limit, so it waits for a manager; stock changes when it is approved."
        : "Stock changes at once and the adjustment cannot be edited afterwards.",
      label: "Submit adjustment",
    },
    approve: {
      title: `Approve ${data.number ?? "this adjustment"}?`,
      description: "Stock changes at once. You can add a note for the record.",
      label: "Approve and post",
    },
    reject: {
      title: `Reject ${data.number ?? "this adjustment"}?`,
      description: "Nothing changes in stock. The person who submitted it sees your reason.",
      label: "Reject adjustment",
    },
    delete: {
      title: "Delete this draft?",
      description: "Drafts have changed nothing, so nothing else is affected.",
      label: "Delete draft",
    },
  } as const;

  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number ?? "Draft adjustment"}</span>}
        breadcrumbs={[...crumbs, { label: data.number ?? "Draft" }]}
        status={<AdjustmentStatusBadge status={data.status} />}
        facts={[
          { label: "Reason", value: ADJUSTMENT_REASON_LABELS[data.reason] },
          { label: "Branch", value: data.branch.code },
          { label: "Date", value: formatDate(data.businessDate) },
          ...(showCost && data.valuePaisa !== undefined
            ? [{ label: "Value", value: <Money value={paisa(data.valuePaisa)} /> }]
            : []),
        ]}
        primaryAction={primary}
        actions={actions}
        tabs={[
          {
            value: "lines",
            label: "Items",
            content: (
              <div className="flex flex-col gap-3">
                <DocumentApprovalPanel docType="stock_adjustment" refId={data.id} />
                {data.status === "pending" ? (
                  <Alert tone="warning" title="Waiting for approval">
                    Above the approval limit, so a person with “
                    {permissionInfo("stock.adjust.approve").label}” must approve it — not the person
                    who submitted it{mine ? " (you)" : ""}.
                  </Alert>
                ) : null}
                {data.status === "rejected" ? (
                  <Alert tone="destructive" title="Rejected">
                    {data.rejectReason}
                    {data.rejectedBy ? ` · ${data.rejectedBy.name}` : ""}
                  </Alert>
                ) : null}
                {data.ref ? (
                  <Alert tone="info" title="Created by another document">
                    {data.ref.type === "transfer" ? (
                      <Link
                        href={`/inventory/transfers/${data.ref.id}`}
                        className="font-medium text-primary underline-offset-4 hover:underline"
                      >
                        {data.ref.number ?? "Transfer"}
                      </Link>
                    ) : (
                      (data.ref.number ?? data.ref.type)
                    )}
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Adjustment items</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Item</TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead className="text-right">In / out</TableHead>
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
                                {line.batch?.batchNo ? ` · batch ${line.batch.batchNo}` : ""}
                                {line.note ? ` · ${line.note}` : ""}
                              </span>
                              {(line.serialNos ?? []).length > 0 ? (
                                <span className="font-mono text-xs text-muted-foreground">
                                  Serials: {(line.serialNos ?? []).join(", ")}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono">{line.location.code}</TableCell>
                          <TableCell className="text-right font-medium">
                            <Qty
                              value={milliQty(line.qtyMilli)}
                              unit={line.variant.unitCode}
                              className={line.qtyMilli > 0 ? "text-success-strong" : undefined}
                            />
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
                {data.notes ? (
                  <p className="text-sm text-muted-foreground">Notes: {data.notes}</p>
                ) : null}
                {data.attachment ? (
                  <a
                    href={data.attachment.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    <FileText className="size-4" aria-hidden />
                    Evidence
                  </a>
                ) : null}
                <ol
                  className="flex flex-col gap-1 text-sm text-muted-foreground"
                  aria-label="Progress"
                >
                  <li>
                    Created {formatDateTime(data.createdAt)}
                    {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                  </li>
                  {data.submittedAt ? (
                    <li>
                      Submitted {formatDateTime(data.submittedAt)}
                      {data.submittedBy ? ` by ${data.submittedBy.name}` : ""}
                    </li>
                  ) : null}
                  {data.approvedAt ? (
                    <li>
                      Approved {formatDateTime(data.approvedAt)}
                      {data.approvedBy ? ` by ${data.approvedBy.name}` : ""}
                      {data.approvalNote ? ` — “${data.approvalNote}”` : ""}
                    </li>
                  ) : null}
                </ol>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "adjustment", entityId: data.id }}
      />
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={confirming ? text[confirming].title : ""}
        description={confirming ? text[confirming].description : undefined}
        confirmLabel={confirming ? text[confirming].label : ""}
        destructive={confirming === "reject" || confirming === "delete"}
        requireReason={confirming === "reject"}
        pending={mutation.isPending}
        onConfirm={(reason) => confirming && run(confirming, reason)}
      />
    </>
  );
}
