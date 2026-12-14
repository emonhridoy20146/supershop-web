"use client";

import {
  paisa,
  SUPPLIER_CLAIM_STATUSES,
  MANUAL_SUPPLIER_CLAIM_TYPES,
  SUPPLIER_CLAIM_TYPES,
  uuidv7,
  type GoodsReceiptListItemDto,
  type Paisa,
  type PurchaseReturnDto,
  type SupplierClaimDto,
  type SupplierClaimType,
  type SupplierDto,
  type SupplierListItemDto,
  type SupplierRefDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, FileWarning, Plus, Receipt, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker, CREATE_SUPPLIER } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { procurementKeys, searchSuppliers, useProcurementMutation } from "./api";
import {
  CLAIM_STATUS,
  CLAIM_TYPE_LABELS,
  claimRefHref,
  claimRefLabel,
  claimRefOf,
} from "./trade-model";
import { debitNoteRoute } from "./debit-note-route";

const route = (id: string) => `/purchasing/claims/${id}`;

/** SRM-05: claims on suppliers for damaged, expired or short goods and price differences. */
export function ClaimsList() {
  const { can } = useSession();
  const router = useRouter();
  const screen = useListScreen<SupplierClaimDto>({
    screen: "purchasing.claims",
    path: "/supplier-claims",
    queryKey: (query) => procurementKeys.trade("claims", query),
    sort: "-raisedAt",
    filters: { status: "", type: "" },
  });
  const { state, update } = screen;
  const columns: ColumnDef<SupplierClaimDto>[] = [
    {
      id: "number",
      header: "Number",
      cell: ({ row }) => (
        <Link href={route(row.original.id)} className="font-mono font-medium hover:underline">
          {row.original.number}
        </Link>
      ),
      meta: { label: "Number", sortField: "number", csv: (entry) => entry.number },
    },
    {
      id: "raisedAt",
      header: "Raised",
      cell: ({ row }) => formatDate(row.original.raisedAt),
      meta: { label: "Raised", sortField: "raisedAt", csv: (entry) => entry.raisedAt },
    },
    {
      id: "supplier",
      header: "Supplier",
      cell: ({ row }) => row.original.supplier.name,
      meta: { label: "Supplier", csv: (entry) => entry.supplier.name },
    },
    {
      id: "type",
      header: "Kind",
      cell: ({ row }) => CLAIM_TYPE_LABELS[row.original.type],
      meta: { label: "Kind", csv: (entry) => CLAIM_TYPE_LABELS[entry.type] },
    },
    {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.name,
      meta: { label: "Branch", lowPriority: true, csv: (entry) => entry.branch.name },
    },
    {
      id: "amount",
      header: "Claimed",
      cell: ({ row }) => <Money value={paisa(row.original.amountPaisa)} />,
      meta: { label: "Claimed", align: "right", csv: (entry) => entry.amountPaisa / 100 },
    },
    {
      id: "accepted",
      header: "Accepted",
      cell: ({ row }) =>
        row.original.acceptedPaisa === null ? (
          "—"
        ) : (
          <Money value={paisa(row.original.acceptedPaisa)} />
        ),
      meta: {
        label: "Accepted",
        align: "right",
        lowPriority: true,
        csv: (entry) => (entry.acceptedPaisa === null ? "" : entry.acceptedPaisa / 100),
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => {
        const style = CLAIM_STATUS[row.original.status];
        return <StatusBadge status={style.status} label={style.label} />;
      },
      meta: { label: "Status", csv: (entry) => CLAIM_STATUS[entry.status].label },
    },
  ];
  return (
    <>
      <PageHeader
        title="Supplier claims"
        description="Damaged, expired or short goods and price differences, claimed from the supplier, decided and recovered with a debit note."
        primaryAction={
          can("claim.manage") ? (
            <Button asChild>
              <Link href="/purchasing/claims/new">
                <Plus aria-hidden />
                New claim
              </Link>
            </Button>
          ) : undefined
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(entry) => entry.id}
        onOpen={(entry) => router.push(route(entry.id))}
        caption="Supplier claims"
        exportName="supplier-claims"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search number",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status || "any",
                options: [
                  { value: "any", label: "Any status" },
                  ...SUPPLIER_CLAIM_STATUSES.map((value) => ({
                    value,
                    label: CLAIM_STATUS[value].label,
                  })),
                ],
                onChange: (value) => update({ status: value === "any" ? "" : value }),
              },
              {
                key: "type",
                label: "Kind",
                value: state.filters.type || "any",
                options: [
                  { value: "any", label: "Any kind" },
                  ...SUPPLIER_CLAIM_TYPES.map((value) => ({
                    value,
                    label: CLAIM_TYPE_LABELS[value],
                  })),
                ],
                onChange: (value) => update({ type: value === "any" ? "" : value }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(entry) => {
          const style = CLAIM_STATUS[entry.status];
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono font-medium">{entry.number}</span>
                <StatusBadge status={style.status} label={style.label} />
              </div>
              <span className="text-sm">
                {entry.supplier.name} · {CLAIM_TYPE_LABELS[entry.type]}
              </span>
              <span className="text-sm text-muted-foreground">
                {formatDate(entry.raisedAt)} · claimed <Money value={paisa(entry.amountPaisa)} />
              </span>
            </div>
          );
        }}
        empty={
          <EmptyState
            icon={FileWarning}
            title={screen.filtered ? "No claims match" : "No supplier claims"}
            description="Raise a claim when goods arrive damaged, expired or short, or were billed above the agreed price."
          />
        }
      />
    </>
  );
}

/** A document of the supplier's the claim can be about: "goods_receipt:<id>". */
function useClaimDocuments(supplierId: string | null) {
  return useQuery({
    queryKey: ["procurement", "claim-documents", supplierId],
    queryFn: async () => {
      const query = { supplierId, status: "posted", pageSize: 50, sort: "-businessDate" };
      const [receipts, returns] = await Promise.all([
        api.list<GoodsReceiptListItemDto>("/goods-receipts", { query }),
        api.list<PurchaseReturnDto>("/purchase-returns", { query }),
      ]);
      return [
        ...receipts.data.map((receipt) => ({
          value: `goods_receipt:${receipt.id}`,
          label: `Goods receipt ${receipt.number ?? ""} · ${formatDate(receipt.businessDate)}${receipt.supplierInvoiceNo ? ` · bill ${receipt.supplierInvoiceNo}` : ""}`,
        })),
        ...returns.data.map((entry) => ({
          value: `purchase_return:${entry.id}`,
          label: `Purchase return ${entry.number ?? ""} · ${formatDate(entry.businessDate)}`,
        })),
      ];
    },
    enabled: supplierId !== null,
  });
}

/** SRM-05: raise a claim on a supplier for the acting branch, optionally about one document. */
export function ClaimForm({
  supplierId,
  refType,
  refId,
}: {
  supplierId?: string;
  refType?: string;
  refId?: string;
}) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const mutation = useProcurementMutation<SupplierClaimDto>();
  const [id] = useState(uuidv7);
  const preset = useQuery({
    queryKey: ["suppliers", "one", supplierId ?? ""],
    queryFn: () => api.get<SupplierDto>(`/suppliers/${supplierId ?? ""}`),
    enabled: Boolean(supplierId),
  });
  const [chosen, setChosen] = useState<SupplierRefDto | null>(null);
  const supplier =
    chosen ??
    (preset.data ? { id: preset.data.id, code: preset.data.code, name: preset.data.name } : null);
  const [type, setType] = useState<SupplierClaimType | "">("");
  const [about, setAbout] = useState(
    refType && refId && claimRefOf(`${refType}:${refId}`) ? `${refType}:${refId}` : "",
  );
  const [saved, setSaved] = useState(false);
  const [amount, setAmount] = useState<Paisa | null>(null);
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const documents = useClaimDocuments(supplier?.id ?? null);
  const ref = claimRefOf(about);

  return (
    <>
      <PageHeader
        title="New supplier claim"
        breadcrumbs={[{ label: "Claims", href: "/purchasing/claims" }, { label: "New" }]}
      />
      <FormLayout
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!supplier) problems.supplier = "Choose the supplier";
          if (!type) problems.type = "Choose what the claim is for";
          if (amount === null || amount <= 0) problems.amount = "Enter the amount claimed";
          if (description.trim() === "") problems.description = "Describe what happened";
          setErrors(problems);
          if (Object.keys(problems).length > 0 || !supplier || !type || amount === null) return;
          mutation.mutate(
            {
              method: "post",
              path: "/supplier-claims",
              body: {
                id,
                supplierId: supplier.id,
                type,
                refType: ref?.refType ?? null,
                refId: ref?.refId ?? null,
                amountPaisa: amount,
                description: description.trim(),
              },
            },
            {
              onSuccess: (claim) => {
                setSaved(true);
                toast.success(`Claim ${claim.number} raised`);
                router.push(route(claim.id));
              },
            },
          );
        }}
        dirty={
          !saved &&
          (Boolean(chosen ?? preset.data) || type !== "" || amount !== null || description !== "")
        }
        pending={mutation.isPending}
        submitLabel="Raise claim"
        onCancel={() => router.back()}
        error={<FormError message={mutation.isError ? errorMessage(mutation.error) : null} />}
      >
        <FormSection
          title="Claim"
          description={`Raised for ${activeBranch?.name ?? "the branch you are working in"}; someone with authority accepts or rejects it once the supplier answers.`}
        >
          <Field id="claim-supplier" label="Supplier" required error={errors.supplier}>
            <EntityPicker<SupplierListItemDto | SupplierRefDto>
              create={CREATE_SUPPLIER}
              id="claim-supplier"
              value={supplier}
              onChange={(value) => {
                setChosen(value ? { id: value.id, code: value.code, name: value.name } : null);
                setAbout("");
              }}
              search={searchSuppliers}
              getKey={(value) => value.id}
              renderOption={(value) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{value.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{value.code}</span>
                </span>
              )}
              renderValue={(value) => value.name}
              placeholder="Search suppliers"
              queryKey={["procurement", "suppliers", "search"]}
            />
          </Field>
          <Field id="claim-type" label="Kind" required error={errors.type}>
            <SelectControl
              id="claim-type"
              value={type}
              onChange={(value) => setType(value as SupplierClaimType)}
              placeholder="Choose"
              invalid={Boolean(errors.type)}
              options={MANUAL_SUPPLIER_CLAIM_TYPES.map((value) => ({
                value,
                label: CLAIM_TYPE_LABELS[value],
              }))}
            />
          </Field>
          <Field
            id="claim-about"
            label="About"
            hint={
              supplier ? "Optional: the receipt or return it concerns" : "Choose the supplier first"
            }
          >
            <SelectControl
              id="claim-about"
              value={about}
              onChange={setAbout}
              placeholder={documents.isFetching ? "Loading documents…" : "No particular document"}
              noneLabel="No particular document"
              disabled={!supplier}
              options={[
                ...(documents.data ?? []),
                ...(about && !(documents.data ?? []).some((entry) => entry.value === about)
                  ? [
                      {
                        value: about,
                        label: `${ref ? claimRefLabel(ref.refType) : "Document"} (chosen)`,
                      },
                    ]
                  : []),
              ]}
            />
          </Field>
          <Field id="claim-amount" label="Amount claimed" required error={errors.amount}>
            <MoneyInput id="claim-amount" value={amount} onChange={setAmount} />
          </Field>
          <Field
            id="claim-description"
            label="What happened"
            required
            error={errors.description}
            className="md:col-span-2"
          >
            <Textarea
              id="claim-description"
              value={description}
              maxLength={1000}
              placeholder="e.g. 12 cartons crushed in transit; photos sent to the supplier"
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** SRM-05: one claim — what was claimed, the supplier's answer, and its debit note. */
export function ClaimPage({ id }: { id: string }) {
  const { can } = useSession();
  const router = useRouter();
  const mutation = useProcurementMutation<SupplierClaimDto>();
  const claim = useQuery({
    queryKey: procurementKeys.tradeOne("claims", id),
    queryFn: () => api.get<SupplierClaimDto>(`/supplier-claims/${encodeURIComponent(id)}`),
  });
  const [dialog, setDialog] = useState<"accept" | "reject" | "settle" | null>(null);
  const [debitNoteId] = useState(uuidv7);
  const crumbs = [{ label: "Claims", href: "/purchasing/claims" }];
  if (claim.isPending || claim.isError)
    return (
      <>
        <PageHeader title="Supplier claim" breadcrumbs={crumbs} />
        {claim.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={claim.error} onRetry={() => void claim.refetch()} />
        )}
      </>
    );
  const data = claim.data;
  const style = CLAIM_STATUS[data.status];
  const refHref = claimRefHref(data.refType, data.refId);
  const canDecide = data.status === "raised" && can("claim.manage");
  const canSettle = data.status === "accepted" && can("claim.settle");
  const facts: { label: string; value: ReactNode }[] = [
    { label: "Supplier", value: data.supplier.name },
    { label: "Kind", value: CLAIM_TYPE_LABELS[data.type] },
    { label: "Claimed", value: <Money value={paisa(data.amountPaisa)} className="font-medium" /> },
    ...(data.acceptedPaisa === null
      ? []
      : [{ label: "Accepted", value: <Money value={paisa(data.acceptedPaisa)} /> }]),
  ];
  const history: { label: string; value: string }[] = [
    {
      label: "Raised",
      value: `${formatDateTime(data.raisedAt)} by ${data.raisedBy.name} at ${data.branch.name}`,
    },
    ...(data.decidedAt
      ? [
          {
            label: data.status === "rejected" ? "Rejected" : "Accepted",
            value: `${formatDateTime(data.decidedAt)}${data.decidedBy ? ` by ${data.decidedBy.name}` : ""}`,
          },
        ]
      : []),
    ...(data.settledAt
      ? [
          {
            label: "Settled",
            value: `${formatDateTime(data.settledAt)}${data.settledBy ? ` by ${data.settledBy.name}` : ""}`,
          },
        ]
      : []),
  ];
  const primary = canDecide ? (
    <Button onClick={() => setDialog("accept")}>
      <Check aria-hidden />
      Accept
    </Button>
  ) : canSettle ? (
    <Button onClick={() => setDialog("settle")}>
      <Receipt aria-hidden />
      Settle with a debit note
    </Button>
  ) : undefined;
  return (
    <>
      <DocumentPage
        title={<span className="font-mono">{data.number}</span>}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<StatusBadge status={style.status} label={style.label} />}
        facts={facts}
        primaryAction={primary}
        actions={
          canDecide
            ? [{ label: "Reject", icon: X, destructive: true, onSelect: () => setDialog("reject") }]
            : []
        }
        tabs={[
          {
            value: "claim",
            label: "Claim",
            content: (
              <div className="flex flex-col gap-4 text-sm">
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">What happened</span>
                  <p className="whitespace-pre-line">{data.description}</p>
                </div>
                {data.refType ? (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-muted-foreground">About</span>
                    {refHref ? (
                      <Link href={refHref} className="underline">
                        Open the {claimRefLabel(data.refType).toLowerCase()}
                      </Link>
                    ) : (
                      <span>{claimRefLabel(data.refType)}</span>
                    )}
                  </div>
                ) : null}
                {data.debitNote ? (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-muted-foreground">Recovered with</span>
                    <Link href={debitNoteRoute(data.debitNote.id)} className="font-mono underline">
                      Debit note {data.debitNote.number}
                    </Link>
                  </div>
                ) : null}
                <dl className="grid gap-3 sm:grid-cols-2">
                  {history.map((entry) => (
                    <div key={entry.label} className="flex flex-col gap-0.5">
                      <dt className="text-muted-foreground">{entry.label}</dt>
                      <dd>{entry.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "supplier_claim", entityId: data.id }}
      />
      <Dialog open={dialog === "accept"} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent>
          {dialog === "accept" ? <AcceptForm claim={data} onDone={() => setDialog(null)} /> : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog === "reject" || dialog === "settle"}
        onOpenChange={(open) => (open ? null : setDialog(null))}
        title={dialog === "reject" ? `Reject ${data.number}?` : `Settle ${data.number}?`}
        description={
          dialog === "reject" ? (
            "The supplier did not accept it, or it was raised in error. Say why."
          ) : (
            <>
              A debit note for{" "}
              {data.acceptedPaisa === null ? (
                "the accepted amount"
              ) : (
                <Money value={paisa(data.acceptedPaisa)} />
              )}{" "}
              is raised on {data.supplier.name} and taken off what we owe them.
            </>
          )
        }
        confirmLabel={dialog === "reject" ? "Reject claim" : "Raise debit note"}
        destructive={dialog === "reject"}
        requireReason={dialog === "reject"}
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            dialog === "reject"
              ? { method: "post", path: `/supplier-claims/${data.id}/reject`, body: { reason } }
              : {
                  method: "post",
                  path: `/supplier-claims/${data.id}/settle`,
                  body: { debitNoteId },
                },
            {
              onSuccess: (updated) => {
                toast.success(
                  dialog === "reject"
                    ? "Claim rejected"
                    : `Settled with debit note ${updated.debitNote?.number ?? ""}`,
                );
                setDialog(null);
                if (dialog === "settle" && updated.debitNote)
                  router.push(debitNoteRoute(updated.debitNote.id));
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

function AcceptForm({ claim, onDone }: { claim: SupplierClaimDto; onDone: () => void }) {
  const mutation = useProcurementMutation<SupplierClaimDto>();
  const [amount, setAmount] = useState<Paisa | null>(paisa(claim.amountPaisa));
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (amount === null || amount <= 0) return setProblem("Enter the amount accepted");
        if (amount > claim.amountPaisa) return setProblem("More than was claimed");
        setProblem(null);
        mutation.mutate(
          {
            method: "post",
            path: `/supplier-claims/${claim.id}/accept`,
            body: { acceptedPaisa: amount, note: note.trim() || null },
          },
          {
            onSuccess: () => {
              toast.success("Claim accepted");
              onDone();
            },
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Accept {claim.number}</DialogTitle>
        <DialogDescription>
          Enter what {claim.supplier.name} agreed to — the full claim or less. It is then settled
          with a debit note.
        </DialogDescription>
      </DialogHeader>
      <Field id="accept-amount" label="Amount accepted" required>
        <MoneyInput id="accept-amount" value={amount} onChange={setAmount} />
      </Field>
      <Field id="accept-note" label="Note" hint="Optional">
        <Textarea
          id="accept-note"
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <FormError message={problem ?? (mutation.isError ? errorMessage(mutation.error) : null)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          Accept
        </Button>
      </DialogFooter>
    </form>
  );
}
