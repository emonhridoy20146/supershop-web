"use client";

import {
  formatPercentBp,
  milliQty,
  paisa,
  uuidv7,
  VALUE_ADDITION_KIND_LABELS,
  VALUE_ADDITION_KINDS,
  type CatalogSearchResultDto,
  type ValueAdditionKind,
  type VariantDto,
  type VatCoefficientDto,
  type VatCoefficientPriceCheckRowDto,
  type VatCoefficientStatus,
} from "@supershop/shared";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Ban,
  BadgeCheck,
  FileDown,
  FileStack,
  Pencil,
  Plus,
  Scale,
  Send,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money, Qty } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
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
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { api, ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  draftBody,
  draftOf,
  draftProblem,
  draftTotals,
  type CoefficientDraft,
  type DraftAddition,
  type DraftInput,
  type DraftVariant,
} from "./coefficient-model";

const route = (id: string) => `/vat/coefficients/${id}`;
const keys = {
  all: ["vat", "coefficients"] as const,
  list: (query: object) => ["vat", "coefficients", query] as const,
  one: (id: string) => ["vat", "coefficients", "one", id] as const,
  priceCheck: (branchId: string) => ["vat", "coefficients", "price-check", branchId] as const,
};

const STATUS: Readonly<
  Record<VatCoefficientStatus, { label: string; tone: "warning" | "success" | "neutral" }>
> = {
  draft: { label: "Draft", tone: "warning" },
  submitted: { label: "In force", tone: "success" },
  superseded: { label: "Superseded", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

function StatusBadge({ status }: { status: VatCoefficientStatus }) {
  return <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>;
}

function useCoefficientMutation<T>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (run: () => Promise<T>) => run(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
}

const columns: ColumnDef<VatCoefficientDto>[] = [
  {
    id: "output",
    header: "Item",
    cell: ({ row }) => (
      <Link href={route(row.original.id)} className="flex min-w-40 flex-col hover:underline">
        <span className="font-medium">{row.original.output.name}</span>
        <span className="font-mono text-xs text-muted-foreground">{row.original.output.sku}</span>
      </Link>
    ),
    meta: { label: "Item", csv: (row) => row.output.name },
  },
  {
    id: "branch",
    header: "Produced at",
    cell: ({ row }) => row.original.branch.code,
    meta: { label: "Produced at", csv: (row) => row.branch.code },
  },
  {
    id: "effectiveFrom",
    header: "From",
    cell: ({ row }) => (
      <span className="whitespace-nowrap tabular-nums">
        {formatDate(row.original.effectiveFrom)}
      </span>
    ),
    meta: { label: "From", sortField: "effectiveFrom", csv: (row) => row.effectiveFrom },
  },
  {
    id: "unitPrice",
    header: "Declared price",
    cell: ({ row }) => <Money value={paisa(row.original.unitPricePaisa)} />,
    meta: { label: "Declared price", align: "right", csv: (row) => row.unitPricePaisa / 100 },
  },
  {
    id: "valueAddition",
    header: "Value added",
    cell: ({ row }) => `${formatPercentBp(row.original.valueAdditionBp)}%`,
    meta: {
      label: "Value added",
      align: "right",
      lowPriority: true,
      csv: (row) => row.valueAdditionBp / 100,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (row) => row.status },
  },
];

/** VAT-13: Mushak-4.3 input–output declarations of the items produced in-house. */
export function CoefficientsList() {
  const router = useRouter();
  const { can, me } = useSession();
  const screen = useListScreen<VatCoefficientDto>({
    screen: "vat.coefficients",
    path: "/vat-coefficients",
    queryKey: (query) => keys.list(query),
    sort: "-effectiveFrom",
    filters: { branchId: "", status: "" },
  });
  const { state, update } = screen;
  const add = can("vat.adjust") ? (
    <Button asChild>
      <Link href="/vat/coefficients/new">
        <Plus aria-hidden />
        New declaration
      </Link>
    </Button>
  ) : undefined;
  return (
    <>
      <PageHeader
        title="Input–output declarations (Mushak 4.3)"
        description="For each item made in-house: what goes into a batch, the wastage, the cost and the value added. The price per unit it gives is the least it may be sold for, excluding VAT."
        primaryAction={add}
        actions={[
          {
            label: "Price check",
            icon: Scale,
            onSelect: () => router.push("/vat/coefficients/price-check"),
          },
        ]}
      />
      <DataTable
        {...screen.tableProps}
        columns={columns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(route(row.id))}
        caption="Mushak 4.3 declarations"
        exportName="mushak-4-3"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "branchId",
                label: "Produced at",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every branch" },
                  ...(me?.branches ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
              },
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...(Object.keys(STATUS) as VatCoefficientStatus[]).map((status) => ({
                    value: status,
                    label: STATUS[status].label,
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
        renderCard={(row) => (
          <div className="flex flex-col gap-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium">{row.output.name}</span>
              <StatusBadge status={row.status} />
            </div>
            <span className="flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
              <span>
                {row.branch.code} · from {formatDate(row.effectiveFrom)}
              </span>
              <Money value={paisa(row.unitPricePaisa)} className="text-foreground" />
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={FileStack}
            title={screen.filtered ? "No declarations match" : "No declarations yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Declare each item the business makes (bakery, prepared food, own packs) before supplying it."
            }
            action={
              screen.filtered ? (
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              ) : (
                add
              )
            }
          />
        }
      />
    </>
  );
}

function variantOf(result: CatalogSearchResultDto): DraftVariant {
  return {
    id: result.variantId,
    name: searchResultName(result),
    sku: result.sku,
    unitCode: result.unitCode,
  };
}

function ProductPicker({
  id,
  current,
  onPick,
}: {
  id: string;
  current: DraftVariant | null;
  onPick: (variant: DraftVariant | null) => void;
}) {
  return (
    <EntityPicker<CatalogSearchResultDto>
      id={id}
      value={null}
      onChange={(result) => onPick(result ? variantOf(result) : null)}
      search={searchCatalog}
      getKey={(result) => result.variantId}
      renderOption={(result) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{searchResultName(result)}</span>
          <span className="font-mono text-xs text-muted-foreground">{result.sku}</span>
        </span>
      )}
      renderValue={(result) => searchResultName(result)}
      placeholder={current ? current.name : "Search product"}
      queryKey={["vat-coefficient", id]}
    />
  );
}

const newInput = (): DraftInput => ({
  key: uuidv7(),
  variant: null,
  qtyMilli: null,
  wastage: "",
  unitCostPaisa: null,
});
const newAddition = (kind: ValueAdditionKind = "labour"): DraftAddition => ({
  key: uuidv7(),
  kind,
  description: "",
  amountPaisa: null,
});

/** The branch's average (else last) cost of each input, for the live totals. */
function useBranchCosts(branchId: string, variantIds: readonly string[]) {
  const results = useQueries({
    queries: variantIds.map((variantId) => ({
      queryKey: ["vat-coefficient", "cost", branchId, variantId],
      queryFn: () => api.get<VariantDto>(`/variants/${variantId}`, { branchId }),
      enabled: branchId !== "",
      staleTime: 60_000,
    })),
  });
  const costs = new Map<string, number | null>();
  variantIds.forEach((variantId, index) => {
    const cost = results[index]?.data?.cost;
    costs.set(variantId, cost ? cost.avgCostPaisa || cost.lastCostPaisa : null);
  });
  return (variantId: string) => costs.get(variantId) ?? null;
}

/** VAT-13: the declaration editor, new or a draft, with its figures worked out as it is typed. */
export function CoefficientEditor({ existing }: { existing?: VatCoefficientDto }) {
  const router = useRouter();
  const { me, activeBranch } = useSession();
  const mutation = useCoefficientMutation<VatCoefficientDto>();
  const [id] = useState(() => existing?.id ?? uuidv7());
  const [draft, setDraft] = useState<CoefficientDraft>(() =>
    existing
      ? draftOf(existing, uuidv7)
      : {
          branchId: activeBranch?.id ?? "",
          output: null,
          outputQtyMilli: null,
          effectiveFrom: "",
          inputs: [newInput()],
          additions: [newAddition("labour"), newAddition("profit")],
          note: "",
        },
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const set = (patch: Partial<CoefficientDraft>) => {
    setDirty(true);
    setDraft((current) => ({ ...current, ...patch }));
  };
  const setInput = (key: string, patch: Partial<DraftInput>) =>
    set({
      inputs: draft.inputs.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    });
  const setAddition = (key: string, patch: Partial<DraftAddition>) =>
    set({
      additions: draft.additions.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    });
  const branchCost = useBranchCosts(
    draft.branchId,
    draft.inputs.flatMap((line) => (line.variant ? [line.variant.id] : [])),
  );
  const totals = draftTotals(draft, branchCost);
  const crumbs = [{ label: "Mushak 4.3", href: "/vat/coefficients" }];
  return (
    <>
      <PageHeader
        title={existing ? `Edit declaration · ${existing.output.name}` : "New declaration"}
        description="Figures for one batch of the item; the price per unit follows from them."
        breadcrumbs={[
          ...crumbs,
          ...(existing ? [{ label: existing.output.name, href: route(existing.id) }] : []),
          { label: existing ? "Edit" : "New" },
        ]}
      />
      <FormLayout
        dirty={dirty || !existing}
        pending={mutation.isPending}
        submitLabel={existing ? "Save draft" : "Save as draft"}
        onCancel={() => router.push(existing ? route(existing.id) : "/vat/coefficients")}
        error={<FormError message={problem} />}
        onSubmit={(event) => {
          event.preventDefault();
          const found = draftProblem(draft);
          if (found) return setProblem(found);
          setProblem(null);
          const body = draftBody(draft);
          mutation.mutate(
            () =>
              existing
                ? api.put<VatCoefficientDto>(`/vat-coefficients/${existing.id}`, body)
                : api.post<VatCoefficientDto>("/vat-coefficients", { id, ...body }),
            {
              onSuccess: (saved) => {
                setDirty(false);
                toast.success(`Declaration for ${saved.output.name} saved as a draft`);
                router.push(route(saved.id));
              },
              onError: (failure) => {
                const missing =
                  failure instanceof ApiError
                    ? failure.fieldErrors.find((issue) => issue.path.endsWith("unitCostPaisa"))
                    : undefined;
                if (missing) {
                  const index = Number(missing.path.split(".")[1] ?? "0");
                  return setProblem(
                    `Input ${index + 1}: this branch has no cost for it; enter its cost.`,
                  );
                }
                setProblem(errorMessage(failure));
              },
            },
          );
        }}
      >
        <FormSection title="The item">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="coef-branch" label="Produced at" required>
              <SelectControl
                id="coef-branch"
                value={draft.branchId}
                onChange={(branchId) => set({ branchId })}
                placeholder="Branch"
                options={(me?.branches ?? []).map((branch) => ({
                  value: branch.id,
                  label: `${branch.code} · ${branch.name}`,
                }))}
              />
            </Field>
            <Field id="coef-output" label="Item produced" required>
              <ProductPicker
                id="coef-output"
                current={draft.output}
                onPick={(output) => set({ output })}
              />
            </Field>
            <Field
              id="coef-batch"
              label="Batch"
              required
              hint="How many units the figures below make, e.g. 100 pieces"
            >
              <QtyInput
                id="coef-batch"
                value={draft.outputQtyMilli}
                onChange={(outputQtyMilli) => set({ outputQtyMilli })}
                unit={draft.output?.unitCode ?? ""}
                allowsFraction
              />
            </Field>
            <Field id="coef-from" label="Applies from" required>
              <Input
                id="coef-from"
                type="date"
                value={draft.effectiveFrom}
                onChange={(event) => set({ effectiveFrom: event.target.value })}
              />
            </Field>
          </div>
        </FormSection>
        <FormSection
          title="Inputs"
          description="Net quantity for the batch, wastage on top; the cost is the branch's average unless you enter one."
        >
          <ol className="flex flex-col gap-3" aria-label="Inputs">
            {draft.inputs.map((line, index) => {
              const prefix = `coef-input-${index + 1}`;
              const cost = line.variant ? branchCost(line.variant.id) : null;
              const amount = totals?.inputs[index]?.amountPaisa;
              return (
                <li
                  key={line.key}
                  className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
                >
                  <Field id={`${prefix}-product`} label={`Input ${index + 1}`} required>
                    <ProductPicker
                      id={`${prefix}-product`}
                      current={line.variant}
                      onPick={(variant) => setInput(line.key, { variant })}
                    />
                  </Field>
                  <Field id={`${prefix}-qty`} label="Quantity" required>
                    <QtyInput
                      id={`${prefix}-qty`}
                      value={line.qtyMilli}
                      onChange={(qtyMilli) => setInput(line.key, { qtyMilli })}
                      unit={line.variant?.unitCode ?? ""}
                      allowsFraction
                    />
                  </Field>
                  <Field id={`${prefix}-wastage`} label="Wastage %" hint="0–50">
                    <Input
                      id={`${prefix}-wastage`}
                      inputMode="decimal"
                      value={line.wastage}
                      onChange={(event) => setInput(line.key, { wastage: event.target.value })}
                    />
                  </Field>
                  <Field
                    id={`${prefix}-cost`}
                    label="Cost per unit"
                    hint={
                      cost !== null && line.unitCostPaisa === null ? (
                        <>
                          Branch cost <Money value={paisa(cost)} />
                          {amount !== undefined ? (
                            <>
                              {" "}
                              · line <Money value={amount} />
                            </>
                          ) : null}
                        </>
                      ) : amount !== undefined ? (
                        <>
                          Line <Money value={amount} />
                        </>
                      ) : undefined
                    }
                  >
                    <MoneyInput
                      id={`${prefix}-cost`}
                      value={line.unitCostPaisa}
                      placeholder={cost !== null ? "Branch cost" : undefined}
                      onChange={(unitCostPaisa) => setInput(line.key, { unitCostPaisa })}
                    />
                  </Field>
                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={draft.inputs.length === 1}
                      aria-label={`Remove input ${index + 1}`}
                      onClick={() =>
                        set({ inputs: draft.inputs.filter((entry) => entry.key !== line.key) })
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={draft.inputs.length >= 100}
            onClick={() => set({ inputs: [...draft.inputs, newInput()] })}
          >
            <Plus aria-hidden />
            Add an input
          </Button>
        </FormSection>
        <FormSection title="Value added" description="For the whole batch.">
          <ol className="flex flex-col gap-3" aria-label="Value added">
            {draft.additions.map((line, index) => {
              const prefix = `coef-add-${index + 1}`;
              return (
                <li
                  key={line.key}
                  className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)_auto]"
                >
                  <Field id={`${prefix}-kind`} label={`Kind ${index + 1}`}>
                    <SelectControl
                      id={`${prefix}-kind`}
                      value={line.kind}
                      onChange={(kind) =>
                        setAddition(line.key, { kind: kind as ValueAdditionKind })
                      }
                      placeholder="Kind"
                      options={VALUE_ADDITION_KINDS.map((kind) => ({
                        value: kind,
                        label: VALUE_ADDITION_KIND_LABELS[kind],
                      }))}
                    />
                  </Field>
                  <Field id={`${prefix}-description`} label="Description" hint="Optional">
                    <Input
                      id={`${prefix}-description`}
                      value={line.description}
                      maxLength={120}
                      onChange={(event) =>
                        setAddition(line.key, { description: event.target.value })
                      }
                    />
                  </Field>
                  <Field id={`${prefix}-amount`} label="Amount" required>
                    <MoneyInput
                      id={`${prefix}-amount`}
                      value={line.amountPaisa}
                      onChange={(amountPaisa) => setAddition(line.key, { amountPaisa })}
                    />
                  </Field>
                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove value addition ${index + 1}`}
                      onClick={() =>
                        set({
                          additions: draft.additions.filter((entry) => entry.key !== line.key),
                        })
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={draft.additions.length >= 20}
            onClick={() => set({ additions: [...draft.additions, newAddition("other")] })}
          >
            <Plus aria-hidden />
            Add a cost
          </Button>
          <Field id="coef-note" label="Note" hint="Optional">
            <Textarea
              id="coef-note"
              rows={2}
              maxLength={500}
              value={draft.note}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
          <section aria-label="Declared figures" className="rounded-md border p-3 text-sm">
            {totals ? (
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                <dt className="text-muted-foreground">Inputs</dt>
                <dd className="text-right">
                  <Money value={totals.inputTotalPaisa} />
                </dd>
                <dt className="text-muted-foreground">Value added</dt>
                <dd className="text-right">
                  <Money value={totals.valueAdditionTotalPaisa} /> (
                  {formatPercentBp(totals.valueAdditionBp)}%)
                </dd>
                <dt className="text-muted-foreground">Batch total</dt>
                <dd className="text-right">
                  <Money value={totals.batchTotalPaisa} />
                </dd>
                <dt className="border-t pt-1 font-semibold">Declared price per unit</dt>
                <dd className="border-t pt-1 text-right font-semibold">
                  <Money value={totals.unitPricePaisa} />
                </dd>
              </dl>
            ) : (
              <p className="text-muted-foreground">
                The figures appear once the item, the batch and every input with its quantity and a
                cost (typed, or the branch&apos;s) are in.
              </p>
            )}
          </section>
        </FormSection>
      </FormLayout>
    </>
  );
}

/** Loads a draft into the editor; a declaration that is no longer a draft is shown, not edited. */
export function CoefficientEdit({ id }: { id: string }) {
  const coefficient = useQuery({
    queryKey: keys.one(id),
    queryFn: () => api.get<VatCoefficientDto>(`/vat-coefficients/${id}`),
  });
  if (coefficient.isPending) return <PageSkeleton />;
  if (coefficient.isError)
    return <ErrorState error={coefficient.error} onRetry={() => void coefficient.refetch()} />;
  if (coefficient.data.status !== "draft")
    return (
      <EmptyState
        icon={FileStack}
        title="Only a draft can be changed"
        description="This declaration has been submitted; draft a new one to change the figures."
        action={
          <Button variant="outline" asChild>
            <Link href={route(id)}>Open it</Link>
          </Button>
        }
      />
    );
  return <CoefficientEditor existing={coefficient.data} />;
}

type Dialogs = "submit" | "cancel" | null;

/** One declaration: its figures, and submitting, cancelling or printing it. */
export function CoefficientPage({ id }: { id: string }) {
  const router = useRouter();
  const { can } = useSession();
  const [open, setOpen] = useState<Dialogs>(null);
  const [downloading, setDownloading] = useState(false);
  const coefficient = useQuery({
    queryKey: keys.one(id),
    queryFn: () => api.get<VatCoefficientDto>(`/vat-coefficients/${id}`),
  });
  const crumbs = [{ label: "Mushak 4.3", href: "/vat/coefficients" }];
  if (coefficient.isPending || coefficient.isError)
    return (
      <>
        <PageHeader title="Declaration" breadcrumbs={crumbs} />
        {coefficient.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={coefficient.error} onRetry={() => void coefficient.refetch()} />
        )}
      </>
    );
  const data = coefficient.data;
  const manage = can("vat.adjust");
  const pdf = () => {
    setDownloading(true);
    api
      .download(`/vat-coefficients/${data.id}/pdf`, `mushak-4-3-${data.output.sku}.pdf`)
      .then(({ blob, fileName }) => saveBlob(fileName, blob))
      .catch((failure: unknown) => toast.error(errorMessage(failure)))
      .finally(() => setDownloading(false));
  };
  return (
    <>
      <DocumentPage
        title={data.output.name}
        breadcrumbs={[...crumbs, { label: data.output.name }]}
        status={<StatusBadge status={data.status} />}
        facts={[
          { label: "Produced at", value: `${data.branch.code} · ${data.branch.name}` },
          {
            label: "Producer",
            value: `${data.legalEntity.name}${data.legalEntity.bin ? ` · BIN ${data.legalEntity.bin}` : ""}`,
          },
          { label: "Applies from", value: formatDate(data.effectiveFrom) },
          {
            label: "Batch",
            value: (
              <Qty value={milliQty(data.outputQtyMilli)} unit={data.output.unit ?? undefined} />
            ),
          },
          { label: "Declared price", value: <Money value={paisa(data.unitPricePaisa)} /> },
          { label: "VAT rate", value: `${formatPercentBp(data.vatRateBp)}%` },
          ...(data.submittedOn
            ? [
                {
                  label: "Submitted",
                  value: `${formatDate(data.submittedOn)}${data.submissionRef ? ` · ${data.submissionRef}` : ""}`,
                },
              ]
            : []),
        ]}
        primaryAction={
          data.status === "draft" && manage ? (
            <Button onClick={() => setOpen("submit")}>
              <Send aria-hidden />
              Record as submitted
            </Button>
          ) : (
            <Button variant="outline" onClick={pdf} disabled={downloading} aria-busy={downloading}>
              <FileDown aria-hidden />
              {downloading ? "Preparing…" : "Mushak 4.3 (PDF)"}
            </Button>
          )
        }
        actions={[
          ...(data.status === "draft" && manage
            ? [
                {
                  label: "Edit draft",
                  icon: Pencil,
                  onSelect: () => router.push(`/vat/coefficients/${data.id}/edit`),
                },
                { label: "Mushak 4.3 (PDF)", icon: FileDown, onSelect: pdf },
              ]
            : []),
          ...((data.status === "draft" || data.status === "submitted") && manage
            ? [
                {
                  label: data.status === "draft" ? "Cancel draft" : "Cancel declaration",
                  icon: Ban,
                  destructive: true,
                  onSelect: () => setOpen("cancel"),
                },
              ]
            : []),
        ]}
        tabs={[
          {
            value: "figures",
            label: "Figures",
            content: (
              <div className="flex flex-col gap-4">
                {data.status === "superseded" ? (
                  <Alert tone="info" title="Superseded">
                    A newer declaration of this item at this branch is in force.
                    {data.supersededById ? (
                      <>
                        {" "}
                        <Link href={route(data.supersededById)} className="underline">
                          Open it
                        </Link>
                      </>
                    ) : null}
                  </Alert>
                ) : data.status === "cancelled" ? (
                  <Alert tone="warning" title="Cancelled">
                    {data.cancelReason ?? "This declaration was cancelled."}
                  </Alert>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <caption className="sr-only">Inputs</caption>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Input</TableHead>
                        <TableHead className="text-right">Net</TableHead>
                        <TableHead className="text-right">Wastage</TableHead>
                        <TableHead className="text-right">With wastage</TableHead>
                        <TableHead className="text-right">Cost</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.inputs.map((line) => (
                        <TableRow key={line.lineNo}>
                          <TableCell>
                            <span className="flex min-w-36 flex-col">
                              <span className="font-medium">{line.variant.name}</span>
                              <span className="font-mono text-xs text-muted-foreground">
                                {line.variant.sku}
                              </span>
                            </span>
                          </TableCell>
                          <TableCell className="text-right">
                            <Qty
                              value={milliQty(line.qtyMilli)}
                              unit={line.variant.unit ?? undefined}
                            />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatPercentBp(line.wastageBp)}%
                          </TableCell>
                          <TableCell className="text-right">
                            <Qty value={milliQty(line.grossQtyMilli)} />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(line.unitCostPaisa)} />
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={paisa(line.amountPaisa)} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {data.valueAdditions.length > 0 ? (
                  <ul className="flex flex-col divide-y rounded-lg border" aria-label="Value added">
                    {data.valueAdditions.map((line) => (
                      <li
                        key={line.lineNo}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                      >
                        <span>
                          {VALUE_ADDITION_KIND_LABELS[line.kind]}
                          {line.description ? (
                            <span className="text-muted-foreground"> · {line.description}</span>
                          ) : null}
                        </span>
                        <Money value={paisa(line.amountPaisa)} />
                      </li>
                    ))}
                  </ul>
                ) : null}
                <section aria-label="Declared figures" className="rounded-md border p-3 text-sm">
                  <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                    <dt className="text-muted-foreground">Inputs</dt>
                    <dd className="text-right">
                      <Money value={paisa(data.inputTotalPaisa)} />
                    </dd>
                    <dt className="text-muted-foreground">Value added</dt>
                    <dd className="text-right">
                      <Money value={paisa(data.valueAdditionTotalPaisa)} /> (
                      {formatPercentBp(data.valueAdditionBp)}%)
                    </dd>
                    <dt className="text-muted-foreground">Batch total</dt>
                    <dd className="text-right">
                      <Money value={paisa(data.batchTotalPaisa)} />
                    </dd>
                    <dt className="border-t pt-1 font-semibold">Declared price per unit</dt>
                    <dd className="border-t pt-1 text-right font-semibold">
                      <Money value={paisa(data.unitPricePaisa)} />
                    </dd>
                  </dl>
                </section>
                {data.note ? (
                  <p className="text-sm text-muted-foreground">Note: {data.note}</p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  Drafted {formatDateTime(data.createdAt)}
                  {data.createdBy ? ` by ${data.createdBy.name}` : ""}
                  {data.submittedBy ? ` · recorded as submitted by ${data.submittedBy.name}` : ""}
                </p>
              </div>
            ),
          },
        ]}
        timeline={{ entityType: "vat_coefficient", entityId: data.id }}
      />
      <Dialog open={open !== null} onOpenChange={(next) => (next ? undefined : setOpen(null))}>
        <DialogContent>
          {open === "submit" ? (
            <SubmitForm coefficient={data} onDone={() => setOpen(null)} />
          ) : open === "cancel" ? (
            <CancelForm coefficient={data} onDone={() => setOpen(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function SubmitForm({
  coefficient,
  onDone,
}: {
  coefficient: VatCoefficientDto;
  onDone: () => void;
}) {
  const mutation = useCoefficientMutation<VatCoefficientDto>();
  const [submittedOn, setSubmittedOn] = useState("");
  const [reference, setReference] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!submittedOn) return setProblem("Enter the day it was lodged with the VAT office");
        if (reference.trim() === "") return setProblem("Enter the VAT office's reference");
        setProblem(null);
        mutation.mutate(
          () =>
            api.post<VatCoefficientDto>(`/vat-coefficients/${coefficient.id}/submit`, {
              submittedOn,
              reference: reference.trim(),
            }),
          {
            onSuccess: () => {
              toast.success(`Declaration for ${coefficient.output.name} is in force`);
              onDone();
            },
            onError: (failure) =>
              setProblem(
                failure instanceof ApiError && failure.rule === "VAT_COEFFICIENT_STATE"
                  ? failure.message
                  : errorMessage(failure),
              ),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record as submitted</DialogTitle>
        <DialogDescription>
          Once lodged with the VAT office it is in force from{" "}
          {formatDate(coefficient.effectiveFrom)} and replaces the one before; it can no longer be
          changed.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="coef-submitted-on" label="Lodged on" required>
          <Input
            id="coef-submitted-on"
            type="date"
            value={submittedOn}
            onChange={(event) => setSubmittedOn(event.target.value)}
          />
        </Field>
        <Field id="coef-reference" label="VAT office reference" required>
          <Input
            id="coef-reference"
            value={reference}
            maxLength={60}
            onChange={(event) => setReference(event.target.value)}
          />
        </Field>
      </div>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending} aria-busy={mutation.isPending}>
          <BadgeCheck aria-hidden />
          {mutation.isPending ? "Recording…" : "Record"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function CancelForm({
  coefficient,
  onDone,
}: {
  coefficient: VatCoefficientDto;
  onDone: () => void;
}) {
  const mutation = useCoefficientMutation<VatCoefficientDto>();
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim() === "") return setProblem("Give the reason");
        setProblem(null);
        mutation.mutate(
          () =>
            api.post<VatCoefficientDto>(`/vat-coefficients/${coefficient.id}/cancel`, {
              reason: reason.trim(),
            }),
          {
            onSuccess: () => {
              toast.success("Declaration cancelled");
              onDone();
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {coefficient.status === "draft" ? "Cancel this draft?" : "Cancel this declaration?"}
        </DialogTitle>
        <DialogDescription>
          It is kept, marked cancelled, with the reason.
          {coefficient.status === "submitted"
            ? " The item then has no declaration in force at this branch."
            : ""}
        </DialogDescription>
      </DialogHeader>
      <Field id="coef-cancel-reason" label="Reason" required>
        <Textarea
          id="coef-cancel-reason"
          rows={2}
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <FormError message={problem} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Keep it
        </Button>
        <Button
          type="submit"
          variant="destructive"
          disabled={mutation.isPending}
          aria-busy={mutation.isPending}
        >
          {mutation.isPending ? "Cancelling…" : "Cancel it"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** VAT-13: items selling below their declared price, excluding VAT. */
export function CoefficientPriceCheck() {
  const { me } = useSession();
  const [branchId, setBranchId] = useState("");
  const rows = useQuery({
    queryKey: keys.priceCheck(branchId),
    queryFn: () =>
      api.get<VatCoefficientPriceCheckRowDto[]>("/vat-coefficients/price-check", {
        query: branchId ? { branchId } : {},
      }),
  });
  const below = (rows.data ?? []).filter((row) => row.belowDeclared).length;
  return (
    <>
      <PageHeader
        title="Price check"
        description="Each item's selling price without VAT against its declared Mushak 4.3 price. An item sold below it needs a new declaration or a higher price."
        breadcrumbs={[{ label: "Mushak 4.3", href: "/vat/coefficients" }, { label: "Price check" }]}
      />
      <div className="mb-4 max-w-xs">
        <Field id="price-check-branch" label="Branch">
          <SelectControl
            id="price-check-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder="Every branch"
            noneLabel="Every branch"
            options={(me?.branches ?? []).map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </Field>
      </div>
      {rows.isPending ? (
        <PageSkeleton rows={3} />
      ) : rows.isError ? (
        <ErrorState error={rows.error} onRetry={() => void rows.refetch()} />
      ) : rows.data.length === 0 ? (
        <EmptyState
          icon={Scale}
          title="No declarations in force"
          description="Submitted Mushak 4.3 declarations are checked against the selling prices here."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {below > 0 ? (
            <Alert
              tone="warning"
              title={`${below} item${below === 1 ? "" : "s"} below the declared price`}
            >
              Raise the price or declare again before selling more.
            </Alert>
          ) : (
            <Alert tone="success" title="Every item sells at or above its declared price" />
          )}
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <caption className="sr-only">Price check</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Item</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead className="text-right">Declared</TableHead>
                  <TableHead className="text-right">Selling (with VAT)</TableHead>
                  <TableHead className="text-right">Selling without VAT</TableHead>
                  <TableHead className="text-right">Difference</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.data.map((row) => (
                  <TableRow key={row.coefficientId}>
                    <TableCell>
                      <Link
                        href={route(row.coefficientId)}
                        className="flex min-w-36 flex-col hover:underline"
                      >
                        <span className="font-medium">{row.output.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {row.output.sku}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell>{row.branch.code}</TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(row.declaredUnitPricePaisa)} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(row.sellingPricePaisa)} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Money value={paisa(row.sellingPriceExVatPaisa)} />
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="flex flex-col items-end gap-1">
                        <Money value={paisa(row.differencePaisa)} />
                        {row.belowDeclared ? <Badge tone="destructive">Below</Badge> : null}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </>
  );
}
