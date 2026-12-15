"use client";

import {
  businessDateOf,
  ingredientRequirement,
  milliQty,
  paisa,
  PRODUCTION_ORDER_STATUS_LABELS,
  PRODUCTION_ORDER_STATUSES,
  uuidv7,
  type CatalogSearchResultDto,
  type MilliQty,
  type Paisa,
  type ProductionOrderDto,
  type ProductionSheetDto,
  type ProductionSuggestionDto,
  type ProductionVarianceDto,
  type RecipeDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Factory,
  PlayCircle,
  Plus,
  Printer,
  Tag,
  Trash2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";
import { PrintRoot } from "@/components/print-root";
import { QtyInput } from "@/components/qty-input";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session";
import { Fact } from "@/features/compliance/registers-parts";
import { useLocations } from "@/features/inventory/api";
import { searchResultName } from "@/features/inventory/line-items";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  allowsFraction,
  batchesText,
  bpPercent,
  isWholeBatches,
  ORDER_TONE,
  qtyText,
  signedQtyText,
  variantName,
  yieldTone,
} from "./model";
import {
  productionKeys,
  recipeRoute,
  useActiveRecipes,
  useProductionMutation,
} from "./recipe-parts";
import { WithQuickCreate } from "@/features/quick-create/lazy-button";

const orderRoute = (id: string) => `/production/orders/${id}`;
const today = () => businessDateOf(new Date());
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

function OrderStatusBadge({ status }: { status: ProductionOrderDto["status"] }) {
  return <Badge tone={ORDER_TONE[status]}>{PRODUCTION_ORDER_STATUS_LABELS[status]}</Badge>;
}

/** The branch a production screen works on: the active one, else the first the user has. */
function useWorkingBranch() {
  const { activeBranch } = useSession();
  const branches = useAllBranches("active");
  const [chosen, setChosen] = useState(activeBranch?.id ?? "");
  const branchId = chosen || branches.data?.[0]?.id || "";
  const select = (id: string) => (
    <div className="flex w-full flex-col gap-1.5 sm:w-64">
      <Label htmlFor={id}>Branch</Label>
      <SelectControl
        id={id}
        value={branchId}
        onChange={setChosen}
        placeholder={branches.isPending ? "Loading…" : "Choose the branch"}
        options={(branches.data ?? []).map((branch) => ({
          value: branch.id,
          label: `${branch.code} · ${branch.name}`,
        }))}
      />
    </div>
  );
  return { branchId, select, loading: branches.isPending };
}

function DateInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full sm:w-44"
      />
    </div>
  );
}

// Orders list ------------------------------------------------------------------------------------

const orderColumns: ColumnDef<ProductionOrderDto>[] = [
  {
    id: "plannedDate",
    header: "Order",
    cell: ({ row }) => (
      <Link href={orderRoute(row.original.id)} className="flex min-w-36 flex-col hover:underline">
        <span className="font-mono font-medium">{row.original.number}</span>
        <span className="text-xs text-muted-foreground">
          {formatDate(row.original.plannedDate)} · {row.original.branch.code}
        </span>
      </Link>
    ),
    meta: { label: "Order", sortField: "plannedDate", csv: (row) => row.number },
  },
  {
    id: "recipe",
    header: "Makes",
    cell: ({ row }) => (
      <span className="flex flex-col">
        <span>{variantName(row.original.outputVariant)}</span>
        <span className="text-xs text-muted-foreground">
          {row.original.recipe.code} v{row.original.recipe.version}
        </span>
      </span>
    ),
    meta: { label: "Makes", csv: (row) => variantName(row.outputVariant) },
  },
  {
    id: "planned",
    header: "Planned",
    cell: ({ row }) => qtyText(row.original.plannedQtyMilli, row.original.outputVariant.unitCode),
    meta: {
      label: "Planned",
      align: "right",
      csv: (row) => qtyText(row.plannedQtyMilli, row.outputVariant.unitCode),
    },
  },
  {
    id: "made",
    header: "Made",
    cell: ({ row }) =>
      row.original.output ? (
        <span className="flex flex-col items-end">
          <span>{qtyText(row.original.output.qtyMilli, row.original.outputVariant.unitCode)}</span>
          {row.original.output.yieldBp !== null ? (
            <Badge tone={yieldTone(row.original.output.yieldBp)}>
              {bpPercent(row.original.output.yieldBp)}
            </Badge>
          ) : null}
        </span>
      ) : (
        "—"
      ),
    meta: {
      label: "Made",
      align: "right",
      csv: (row) => (row.output ? qtyText(row.output.qtyMilli, row.outputVariant.unitCode) : ""),
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <OrderStatusBadge status={row.original.status} />,
    meta: { label: "Status", csv: (row) => PRODUCTION_ORDER_STATUS_LABELS[row.status] },
  },
];

/** PRD-01: every production order, planned to completed. */
export function ProductionOrdersList() {
  const router = useRouter();
  const { can } = useSession();
  const branches = useAllBranches("active");
  const screen = useListScreen<ProductionOrderDto>({
    screen: "production.orders",
    path: "/production/orders",
    queryKey: (query) => productionKeys.list("orders", query),
    sort: "-plannedDate",
    filters: { status: "open", branchId: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Production orders"
        description="Each order takes its ingredients out of stock and puts the finished goods in, at their full cost."
        actions={
          can("production.run")
            ? [
                {
                  label: "New order",
                  icon: Plus,
                  onSelect: () => router.push("/production/orders/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={orderColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(orderRoute(row.id))}
        caption="Production orders"
        exportName="production-orders"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  { value: "open", label: "Not finished" },
                  ...PRODUCTION_ORDER_STATUSES.map((status) => ({
                    value: status,
                    label: PRODUCTION_ORDER_STATUS_LABELS[status],
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "branchId",
                label: "Branch",
                value: state.filters.branchId ?? "",
                options: [
                  { value: "", label: "Every branch" },
                  ...(branches.data ?? []).map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  })),
                ],
                onChange: (branchId) => update({ branchId }),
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
              <span className="font-mono font-medium">{row.number}</span>
              <OrderStatusBadge status={row.status} />
            </div>
            <span className="text-sm">
              {qtyText(row.plannedQtyMilli, row.outputVariant.unitCode)} of{" "}
              {variantName(row.outputVariant)}
            </span>
            <span className="text-sm text-muted-foreground">
              {formatDate(row.plannedDate)} · {row.branch.code}
              {row.output
                ? ` · made ${qtyText(row.output.qtyMilli, row.outputVariant.unitCode)}`
                : ""}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={Factory}
            title={screen.filtered ? "No orders match" : "No production orders yet"}
            description={
              screen.filtered
                ? "Try other filters or clear them."
                : "Plan the day's baking from the forecast, or make a single batch from a recipe."
            }
          />
        }
      />
    </>
  );
}

// New order --------------------------------------------------------------------------------------

/** PRD-01: one production order from an active recipe, with what it will take out of stock. */
export function ProductionOrderNew() {
  const router = useRouter();
  const params = useSearchParams();
  const mutation = useProductionMutation<ProductionOrderDto>();
  const recipes = useActiveRecipes();
  const working = useWorkingBranch();
  const [id] = useState(uuidv7);
  const [recipeId, setRecipeId] = useState(params.get("recipe") ?? "");
  const [qty, setQty] = useState<MilliQty | null>(null);
  const [date, setDate] = useState(today);
  const [locationId, setLocationId] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const locations = useLocations(working.branchId || null);
  const recipe: RecipeDto | undefined = recipes.data?.data.find((entry) => entry.id === recipeId);
  const unit = recipe?.outputVariant.unitCode ?? "pc";
  const amount = qty ?? (recipe ? milliQty(recipe.batchOutputQtyMilli) : null);
  const setError = (key: string, message: string) =>
    setErrors((current) => ({ ...current, [key]: message }));
  return (
    <>
      <PageHeader
        title="New production order"
        breadcrumbs={[{ label: "Orders", href: "/production/orders" }, { label: "New" }]}
      />
      <FormLayout
        dirty={Boolean(recipeId || notes || locationId || qty !== null)}
        pending={mutation.isPending}
        submitLabel="Plan the order"
        onCancel={() => router.push("/production/orders")}
        error={<FormError message={errors.form || null} />}
        onSubmit={(event) => {
          event.preventDefault();
          const problems: Record<string, string> = {};
          if (!working.branchId) problems.branch = "Choose the branch";
          if (!recipe) problems.recipe = "Choose what to make";
          if (amount === null || amount <= 0) problems.qty = "How much to make";
          if (!date) problems.date = "Choose the day";
          if (Object.keys(problems).length > 0) return setErrors(problems);
          setErrors({});
          mutation.mutate(
            {
              method: "post",
              path: "/production/orders",
              body: {
                id,
                branchId: working.branchId,
                recipeId,
                plannedQtyMilli: amount,
                plannedDate: date,
                locationId: locationId || null,
                notes: notes.trim() || null,
              },
            },
            {
              onSuccess: (order) => {
                toast.success(`${order.number} planned`);
                router.push(orderRoute(order.id));
              },
              onError: (failure) => setErrors({ form: errorMessage(failure) }),
            },
          );
        }}
      >
        <FormSection title="What and when">
          <div className="sm:col-span-2">{working.select("order-branch")}</div>
          <Field id="order-recipe" label="Recipe" required error={errors.recipe}>
            <SelectControl
              id="order-recipe"
              value={recipeId}
              onChange={(value) => {
                setRecipeId(value);
                setQty(null);
                setError("recipe", "");
              }}
              placeholder={recipes.isPending ? "Loading…" : "Choose"}
              invalid={Boolean(errors.recipe)}
              describedById={errors.recipe ? "order-recipe-error" : undefined}
              options={(recipes.data?.data ?? []).map((entry) => ({
                value: entry.id,
                label: `${entry.code} · ${entry.name}`,
              }))}
            />
          </Field>
          <Field
            id="order-qty"
            label="To make"
            required
            hint={
              recipe
                ? `One batch makes ${qtyText(recipe.batchOutputQtyMilli, unit)}`
                : "Choose a recipe first"
            }
            error={errors.qty}
          >
            <QtyInput
              {...describedBy("order-qty", errors.qty)}
              value={amount}
              onChange={(value) => {
                setQty(value);
                setError("qty", "");
              }}
              onInputError={(message) => setError("qty", message ?? "")}
              unit={unit}
              allowsFraction={allowsFraction(unit)}
              disabled={!recipe}
            />
          </Field>
          <Field id="order-date" label="Day" required error={errors.date}>
            <Input
              {...describedBy("order-date", errors.date)}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
          <Field
            id="order-location"
            label="Kitchen location"
            hint="Where ingredients are taken from and goods put; empty for the branch's default"
          >
            <WithQuickCreate entity="location" onCreated={(created) => setLocationId(created.id)}>
              <SelectControl
                id="order-location"
                value={locationId}
                onChange={setLocationId}
                placeholder={locations.isPending ? "Loading…" : "The default location"}
                noneLabel="The default location"
                options={(locations.data ?? [])
                  .filter((location) => location.type !== "quarantine")
                  .map((location) => ({
                    value: location.id,
                    label: `${location.code} · ${location.name}`,
                  }))}
              />
            </WithQuickCreate>
          </Field>
          <Field id="order-notes" label="Notes" hint="Optional" className="sm:col-span-2">
            <Textarea
              id="order-notes"
              value={notes}
              maxLength={500}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </FormSection>
        {recipe && amount !== null && amount > 0 ? (
          <FormSection
            title="It will take out"
            description={
              isWholeBatches(amount, recipe.batchOutputQtyMilli)
                ? batchesText(amount / recipe.batchOutputQtyMilli, recipe.batchOutputQtyMilli, unit)
                : "Not a whole number of batches: the quantities are scaled."
            }
          >
            <ul
              className="flex flex-col divide-y rounded-md border sm:col-span-2"
              aria-label="Ingredients needed"
            >
              {recipe.items.map((item) => (
                <li
                  key={item.lineNo}
                  className="flex items-center justify-between gap-2 p-2 text-sm"
                >
                  <span>{variantName(item.variant)}</span>
                  <span className="tabular-nums">
                    {qtyText(
                      ingredientRequirement({
                        qtyPerBatchMilli: item.qtyMilli,
                        wastageBp: item.wastageBp,
                        batchOutputMilli: recipe.batchOutputQtyMilli,
                        outputMilli: amount,
                      }),
                      item.variant.unitCode,
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </FormSection>
        ) : null}
      </FormLayout>
    </>
  );
}

// Order page -------------------------------------------------------------------------------------

/** PRD-01: one production order — start it, record what was made and used, print its labels. */
export function ProductionOrderPage({ id }: { id: string }) {
  const { can } = useSession();
  const mutation = useProductionMutation<ProductionOrderDto>();
  const [dialog, setDialog] = useState<"complete" | "cancel" | null>(null);
  const order = useQuery({
    queryKey: productionKeys.one("orders", id),
    queryFn: () => api.get<ProductionOrderDto>(`/production/orders/${id}`),
  });
  const crumbs = [{ label: "Orders", href: "/production/orders" }];
  if (order.isPending || order.isError)
    return (
      <>
        <PageHeader title="Production order" breadcrumbs={crumbs} />
        {order.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={order.error} onRetry={() => void order.refetch()} />
        )}
      </>
    );
  const data = order.data;
  const unit = data.outputVariant.unitCode;
  const run = can("production.run");
  const open = data.status === "planned" || data.status === "in_progress";
  return (
    <>
      <DocumentPage
        title={`${data.number} · ${variantName(data.outputVariant)}`}
        breadcrumbs={[...crumbs, { label: data.number }]}
        status={<OrderStatusBadge status={data.status} />}
        facts={[
          {
            label: "Planned",
            value: `${qtyText(data.plannedQtyMilli, unit)} on ${formatDate(data.plannedDate)}`,
          },
          {
            label: "Recipe",
            value: (
              <Link href={recipeRoute(data.recipe.id)} className="underline underline-offset-2">
                {data.recipe.code} v{data.recipe.version}
              </Link>
            ),
          },
          {
            label: "Branch",
            value: `${data.branch.code}${data.location ? ` · ${data.location.name}` : ""}`,
          },
          ...(data.output
            ? [
                {
                  label: "Made",
                  value: (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {qtyText(data.output.qtyMilli, unit)}
                      {data.output.yieldBp !== null ? (
                        <Badge tone={yieldTone(data.output.yieldBp)}>
                          {bpPercent(data.output.yieldBp)} of plan
                        </Badge>
                      ) : null}
                    </span>
                  ),
                },
              ]
            : []),
        ]}
        primaryAction={
          run && data.status === "planned" ? (
            <Button
              disabled={mutation.isPending}
              onClick={() =>
                mutation.mutate(
                  { method: "post", path: `/production/orders/${data.id}/start`, body: {} },
                  {
                    onSuccess: () => toast.success(`${data.number} started`),
                    onError: (failure) => toast.error(errorMessage(failure)),
                  },
                )
              }
            >
              <PlayCircle aria-hidden />
              Start
            </Button>
          ) : run && data.status === "in_progress" ? (
            <Button onClick={() => setDialog("complete")}>
              <CheckCircle2 aria-hidden />
              Record what was made
            </Button>
          ) : data.status === "completed" && can("label.print") ? (
            <Button asChild>
              <Link href={`/products/labels?production=${data.id}`}>
                <Tag aria-hidden />
                Print labels
              </Link>
            </Button>
          ) : undefined
        }
        actions={
          run && open
            ? [
                {
                  label: "Cancel the order",
                  icon: XCircle,
                  destructive: true,
                  onSelect: () => setDialog("cancel"),
                },
              ]
            : []
        }
        tabs={[
          {
            value: "ingredients",
            label: "Ingredients",
            content: <OrderLines order={data} />,
          },
          ...(data.output
            ? [{ value: "output", label: "What was made", content: <OrderOutput order={data} /> }]
            : []),
          ...(data.notes || data.cancelReason
            ? [
                {
                  value: "notes",
                  label: "Notes",
                  content: (
                    <dl className="grid max-w-2xl gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm">
                      {data.notes ? <Fact label="Notes">{data.notes}</Fact> : null}
                      {data.cancelReason ? (
                        <Fact label="Cancelled because">{data.cancelReason}</Fact>
                      ) : null}
                    </dl>
                  ),
                },
              ]
            : []),
        ]}
        timeline={{ entityType: "production_order", entityId: data.id }}
      />
      <Dialog
        open={dialog === "complete"}
        onOpenChange={(value) => setDialog(value ? "complete" : null)}
      >
        <DialogContent className="sm:max-w-2xl">
          {dialog === "complete" ? (
            <CompleteForm order={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={dialog === "cancel"}
        onOpenChange={(value) => setDialog(value ? "cancel" : null)}
        title={`Cancel ${data.number}?`}
        description="Nothing has been taken out of stock yet, so no stock moves."
        confirmLabel="Cancel the order"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/production/orders/${data.id}/cancel`, body: { reason } },
            {
              onSuccess: () => {
                toast.success(`${data.number} cancelled`);
                setDialog(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
    </>
  );
}

function OrderLines({ order }: { order: ProductionOrderDto }) {
  const done = order.status === "completed";
  const costs = order.lines.some((line) => line.valuePaisa !== undefined);
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2 md:hidden" aria-label="Ingredients">
        {order.lines.map((line) => (
          <li
            key={line.lineNo}
            className="flex flex-col gap-0.5 rounded-lg border bg-card p-3 text-sm"
          >
            <span className="flex flex-wrap items-center gap-2 font-medium">
              {variantName(line.variant)}
              {line.inRecipe ? null : <Badge tone="info">Not in the recipe</Badge>}
            </span>
            <span>Planned {qtyText(line.plannedQtyMilli, line.variant.unitCode)}</span>
            {done && line.actualQtyMilli !== null ? (
              <span>
                Used {qtyText(line.actualQtyMilli, line.variant.unitCode)}
                {line.varianceMilli !== null && line.varianceMilli !== 0
                  ? ` (${signedQtyText(line.varianceMilli, line.variant.unitCode)} against the recipe)`
                  : ""}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <div
        role="region"
        aria-label="Ingredients, scrolls sideways"
        tabIndex={0}
        className="hidden overflow-x-auto rounded-lg border bg-card focus-visible:outline-2 focus-visible:outline-ring md:block"
      >
        <table className="w-full text-sm">
          <caption className="sr-only">Ingredients of {order.number}</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-medium">
                Ingredient
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Planned
              </th>
              {done ? (
                <>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Recipe allows
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Used
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Difference
                  </th>
                </>
              ) : null}
              {costs ? (
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Value
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => (
              <tr key={line.lineNo} className="border-b last:border-0">
                <td className="px-4 py-2">
                  <span className="flex flex-wrap items-center gap-2">
                    {variantName(line.variant)}
                    {line.inRecipe ? null : <Badge tone="info">Not in the recipe</Badge>}
                  </span>
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {qtyText(line.plannedQtyMilli, line.variant.unitCode)}
                </td>
                {done ? (
                  <>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {line.standardQtyMilli === null
                        ? "—"
                        : qtyText(line.standardQtyMilli, line.variant.unitCode)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {line.actualQtyMilli === null
                        ? "—"
                        : qtyText(line.actualQtyMilli, line.variant.unitCode)}
                    </td>
                    <td
                      className={`px-4 py-2 text-right tabular-nums ${line.varianceMilli !== null && line.varianceMilli > 0 ? "text-destructive-strong" : ""}`}
                    >
                      {line.varianceMilli === null
                        ? "—"
                        : signedQtyText(line.varianceMilli, line.variant.unitCode)}
                    </td>
                  </>
                ) : null}
                {costs ? (
                  <td className="px-4 py-2 text-right tabular-nums">
                    {line.valuePaisa === undefined || line.valuePaisa === null ? (
                      "—"
                    ) : (
                      <Money value={paisa(line.valuePaisa)} />
                    )}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function OrderOutput({ order }: { order: ProductionOrderDto }) {
  const output = order.output;
  if (!output) return null;
  const unit = order.outputVariant.unitCode;
  return (
    <dl className="grid max-w-2xl gap-x-6 gap-y-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2">
      <Fact label="Good, into stock">{qtyText(output.qtyMilli, unit)}</Fact>
      <Fact label="Rejected">{qtyText(output.rejectedMilli, unit)}</Fact>
      <Fact label="Against the plan">
        {output.yieldBp === null ? "—" : bpPercent(output.yieldBp)}
      </Fact>
      <Fact label="Made on">{formatDate(output.businessDate)}</Fact>
      {output.batch ? (
        <>
          <Fact label="Batch">{output.batch.batchNo ?? "—"}</Fact>
          <Fact label="Use by">
            {output.batch.expiryDate ? formatDate(output.batch.expiryDate) : "—"}
          </Fact>
        </>
      ) : null}
      {output.unitCostPaisa !== undefined ? (
        <Fact label={`Cost of one ${unit}`}>
          <Money value={paisa(output.unitCostPaisa)} />
        </Fact>
      ) : null}
      {output.valuePaisa !== undefined ? (
        <Fact label="Value into stock">
          <Money value={paisa(output.valuePaisa)} />
        </Fact>
      ) : null}
      {order.completedAt ? (
        <Fact label="Recorded">
          {formatDateTime(order.completedAt)}
          {order.completedBy ? ` by ${order.completedBy.name}` : ""}
        </Fact>
      ) : null}
    </dl>
  );
}

interface UsedLine {
  readonly variantId: string;
  readonly name: string;
  readonly unitCode: string;
  readonly qty: MilliQty | null;
  readonly inRecipe: boolean;
}

/** PRD-01: the good and rejected units made, the batch, and — if it differed — what was used. */
function CompleteForm({ order, onDone }: { order: ProductionOrderDto; onDone: () => void }) {
  const mutation = useProductionMutation<ProductionOrderDto>();
  const unit = order.outputVariant.unitCode;
  const [output, setOutput] = useState<MilliQty | null>(milliQty(order.plannedQtyMilli));
  const [rejected, setRejected] = useState<MilliQty | null>(milliQty(0));
  const [batchNo, setBatchNo] = useState("");
  const [expiry, setExpiry] = useState("");
  const [mrp, setMrp] = useState<Paisa | null>(null);
  const [notes, setNotes] = useState("");
  const [asRecipe, setAsRecipe] = useState(true);
  const [used, setUsed] = useState<UsedLine[]>(() =>
    order.lines.map((line) => ({
      variantId: line.variant.id,
      name: variantName(line.variant),
      unitCode: line.variant.unitCode,
      qty: milliQty(line.plannedQtyMilli),
      inRecipe: line.inRecipe,
    })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const setError = (key: string, message: string) =>
    setErrors((current) => ({ ...current, [key]: message }));
  const addExtra = (item: CatalogSearchResultDto | null) => {
    if (!item) return;
    if (used.some((line) => line.variantId === item.variantId)) {
      toast.info(`${item.sku} is already on the list`);
      return;
    }
    setUsed((all) => [
      ...all,
      {
        variantId: item.variantId,
        name: searchResultName(item),
        unitCode: item.unitCode,
        qty: null,
        inRecipe: false,
      },
    ]);
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (output === null || output <= 0) problems.output = "How many good ones were made";
        if (!asRecipe)
          for (const line of used)
            if (line.qty === null) problems[`used-${line.variantId}`] = "Enter what was used, or 0";
        if (Object.keys(problems).length > 0) return setErrors(problems);
        setErrors({});
        mutation.mutate(
          {
            method: "post",
            path: `/production/orders/${order.id}/complete`,
            body: {
              outputQtyMilli: output,
              rejectedQtyMilli: rejected ?? 0,
              ...(asRecipe
                ? {}
                : {
                    consumptions: used.map((line) => ({
                      variantId: line.variantId,
                      qtyMilli: line.qty ?? 0,
                      batchId: null,
                    })),
                  }),
              batchNo: batchNo.trim() || null,
              expiryDate: expiry || null,
              mrpPaisa: mrp,
              notes: notes.trim() || null,
            },
          },
          {
            onSuccess: () => {
              toast.success(`${order.number} completed: the goods are in stock`);
              onDone();
            },
            onError: (failure) =>
              setErrors({
                form:
                  failure instanceof ApiError && failure.rule === "PRICE_ABOVE_MRP"
                    ? "The selling price is above this MRP: enter the MRP printed on the pack"
                    : errorMessage(failure),
              }),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Record what was made · {order.number}</DialogTitle>
        <DialogDescription>
          The ingredients come out of stock and the good units go in, carrying the full cost —
          rejected units included.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="complete-output" label="Good units made" required error={errors.output}>
          <QtyInput
            {...describedBy("complete-output", errors.output)}
            value={output}
            onChange={(value) => {
              setOutput(value);
              setError("output", "");
            }}
            onInputError={(message) => setError("output", message ?? "")}
            unit={unit}
            allowsFraction={allowsFraction(unit)}
          />
        </Field>
        <Field id="complete-rejected" label="Rejected" hint="Burnt, broken or misshapen">
          <QtyInput
            id="complete-rejected"
            value={rejected}
            onChange={setRejected}
            unit={unit}
            allowsFraction={allowsFraction(unit)}
          />
        </Field>
        <Field id="complete-batch" label="Batch number" hint="Optional">
          <Input
            id="complete-batch"
            value={batchNo}
            maxLength={40}
            autoComplete="off"
            onChange={(event) => setBatchNo(event.target.value)}
          />
        </Field>
        <Field id="complete-expiry" label="Use by" hint="Empty: from the recipe's shelf life">
          <Input
            id="complete-expiry"
            type="date"
            value={expiry}
            min={order.plannedDate}
            onChange={(event) => setExpiry(event.target.value)}
          />
        </Field>
        <Field id="complete-mrp" label="MRP on the pack" hint="Optional; printed on the labels">
          <MoneyInput id="complete-mrp" value={mrp} onChange={setMrp} />
        </Field>
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id="complete-as-recipe"
          checked={asRecipe}
          onCheckedChange={(checked) => setAsRecipe(checked === true)}
        />
        <Label htmlFor="complete-as-recipe" className="font-normal leading-snug">
          Ingredients used as the recipe says, for the units made
        </Label>
      </div>
      {asRecipe ? null : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">What was actually used</legend>
          <ul className="flex flex-col divide-y rounded-md border" aria-label="What was used">
            {used.map((line) => {
              const error = errors[`used-${line.variantId}`];
              return (
                <li key={line.variantId} className="flex flex-wrap items-start gap-2 p-2">
                  <span className="flex min-w-0 flex-1 basis-40 flex-col text-sm">
                    <span className="truncate font-medium">{line.name}</span>
                    {line.inRecipe ? null : (
                      <span className="text-xs text-muted-foreground">Not in the recipe</span>
                    )}
                  </span>
                  <div className="flex w-36 flex-col gap-0.5">
                    <QtyInput
                      aria-label={`Used of ${line.name}`}
                      aria-invalid={error ? true : undefined}
                      value={line.qty}
                      onChange={(qty) => {
                        setError(`used-${line.variantId}`, "");
                        setUsed((all) =>
                          all.map((entry) =>
                            entry.variantId === line.variantId ? { ...entry, qty } : entry,
                          ),
                        );
                      }}
                      unit={line.unitCode}
                      allowsFraction={allowsFraction(line.unitCode)}
                    />
                    {error ? (
                      <span role="alert" className="text-xs font-medium text-destructive-strong">
                        {error}
                      </span>
                    ) : null}
                  </div>
                  {line.inRecipe ? (
                    <span className="size-9" aria-hidden />
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${line.name}`}
                      onClick={() =>
                        setUsed((all) => all.filter((entry) => entry.variantId !== line.variantId))
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="complete-extra">Add an ingredient not in the recipe</Label>
            <EntityPicker<CatalogSearchResultDto>
              id="complete-extra"
              value={null}
              onChange={addExtra}
              search={searchCatalog}
              getKey={(item) => item.variantId}
              renderOption={(item) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{searchResultName(item)}</span>
                  <span className="font-mono text-xs text-muted-foreground">{item.sku}</span>
                </span>
              )}
              renderValue={(item) => searchResultName(item)}
              placeholder="Search…"
              queryKey={["catalog", "search"]}
            />
          </div>
        </fieldset>
      )}
      <Field id="complete-notes" label="Notes" hint="Optional">
        <Textarea
          id="complete-notes"
          value={notes}
          maxLength={500}
          onChange={(event) => setNotes(event.target.value)}
        />
      </Field>
      {errors.form ? <FormError message={errors.form} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Complete the order
        </Button>
      </DialogFooter>
    </form>
  );
}

// Daily sheet ------------------------------------------------------------------------------------

/** PRD-02: the day's production — its orders and the ingredients they still need against stock. */
export function ProductionSheet() {
  const { can } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const working = useWorkingBranch();
  const [date, setDate] = useState(params.get("date") ?? today());
  const sheet = useQuery({
    queryKey: productionKeys.list("sheet", { branchId: working.branchId, date }),
    queryFn: () =>
      api.get<ProductionSheetDto>("/production/sheet", {
        query: { branchId: working.branchId, date },
      }),
    enabled: Boolean(working.branchId && date),
  });
  return (
    <>
      <PageHeader
        title="Production sheet"
        description="What the kitchen makes on the day and the ingredients it still needs, against what is in stock."
        actions={
          can("production.run")
            ? [
                {
                  label: "Plan the day",
                  icon: CalendarClock,
                  onSelect: () => router.push("/production/plan"),
                },
              ]
            : []
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        {working.select("sheet-branch")}
        <DateInput id="sheet-date" label="Day" value={date} onChange={setDate} />
        <Button
          variant="outline"
          onClick={() => window.print()}
          disabled={!sheet.isSuccess || sheet.data.orders.length === 0}
        >
          <Printer aria-hidden />
          Print the sheet
        </Button>
      </div>
      {!working.branchId || sheet.isPending ? (
        <PageSkeleton rows={4} />
      ) : sheet.isError ? (
        <ErrorState error={sheet.error} onRetry={() => void sheet.refetch()} />
      ) : sheet.data.orders.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Nothing planned for this day"
          description="Plan the day from the forecast, or add a single order."
          action={
            can("production.run") ? (
              <Button asChild>
                <Link href="/production/plan">
                  <CalendarClock aria-hidden />
                  Plan the day
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <SheetBody sheet={sheet.data} links />
          <PrintRoot page="A4" margin="12mm">
            <SheetBody sheet={sheet.data} links={false} />
          </PrintRoot>
        </>
      )}
    </>
  );
}

function SheetBody({ sheet, links }: { sheet: ProductionSheetDto; links: boolean }) {
  const short = sheet.ingredients.filter((entry) => entry.shortMilli > 0).length;
  return (
    <div className="flex flex-col gap-6">
      {links ? null : (
        <h2 className="text-lg font-semibold">
          Production sheet · {sheet.branch.code} {sheet.branch.name} · {formatDate(sheet.date)}
        </h2>
      )}
      <section className="flex flex-col gap-3" aria-labelledby={`sheet-orders-${links}`}>
        <h2 id={`sheet-orders-${links}`} className="text-lg font-semibold">
          To make
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="To make">
          {sheet.orders.map((order) => (
            <li key={order.id} className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <span className="flex items-start justify-between gap-2">
                {links ? (
                  <Link
                    href={orderRoute(order.id)}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {variantName(order.outputVariant)}
                  </Link>
                ) : (
                  <span className="font-medium">{variantName(order.outputVariant)}</span>
                )}
                <OrderStatusBadge status={order.status} />
              </span>
              <span className="text-2xl font-semibold tabular-nums">
                {qtyText(order.plannedQtyMilli, order.outputVariant.unitCode)}
              </span>
              <span className="text-sm text-muted-foreground">
                {order.number} · {order.recipe.code} v{order.recipe.version}
                {order.output
                  ? ` · made ${qtyText(order.output.qtyMilli, order.outputVariant.unitCode)}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-3" aria-labelledby={`sheet-ingredients-${links}`}>
        <h2 id={`sheet-ingredients-${links}`} className="text-lg font-semibold">
          Ingredients still needed
        </h2>
        {short > 0 && links ? (
          <Alert tone="warning" title={`${short} ingredient${short === 1 ? " is" : "s are"} short`}>
            Move stock in or reduce the orders before starting them.
          </Alert>
        ) : null}
        {sheet.ingredients.length === 0 ? (
          <p className="text-sm text-muted-foreground">Every order is finished.</p>
        ) : (
          <div
            role="region"
            aria-label="Ingredients, scrolls sideways"
            tabIndex={links ? 0 : -1}
            className="overflow-x-auto rounded-lg border bg-card focus-visible:outline-2 focus-visible:outline-ring"
          >
            <table className="w-full min-w-120 text-sm">
              <caption className="sr-only">Ingredients still needed</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Ingredient
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Needed
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    In stock
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Short
                  </th>
                </tr>
              </thead>
              <tbody>
                {sheet.ingredients.map((entry) => (
                  <tr key={entry.variant.id} className="border-b last:border-0">
                    <td className="px-4 py-2">{variantName(entry.variant)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {qtyText(entry.requiredMilli, entry.variant.unitCode)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {qtyText(entry.onHandMilli, entry.variant.unitCode)}
                    </td>
                    <td
                      className={`px-4 py-2 text-right font-medium tabular-nums ${entry.shortMilli > 0 ? "text-destructive-strong" : ""}`}
                    >
                      {entry.shortMilli > 0
                        ? qtyText(entry.shortMilli, entry.variant.unitCode)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// Plan -------------------------------------------------------------------------------------------

/** PRD-02: tomorrow's production from the same weekday's sales, in whole batches, one click. */
export function ProductionPlan() {
  const router = useRouter();
  const { can } = useSession();
  const working = useWorkingBranch();
  const mutation = useProductionMutation<ProductionOrderDto[]>();
  const [date, setDate] = useState(() => addDays(today(), 1));
  const [edits, setEdits] = useState<Record<string, MilliQty | null>>({});
  // One id per recipe for this screen, so planning twice does not double the orders.
  const ids = useRef<Record<string, string>>({});
  const [locationId, setLocationId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const locations = useLocations(working.branchId || null);
  const suggestions = useQuery({
    queryKey: productionKeys.list("suggestions", { branchId: working.branchId, date }),
    queryFn: () =>
      api.get<ProductionSuggestionDto[]>("/production/suggestions", {
        query: { branchId: working.branchId, date },
      }),
    enabled: Boolean(working.branchId && date),
  });
  const qtyOf = (entry: ProductionSuggestionDto) =>
    entry.recipe.id in edits ? (edits[entry.recipe.id] ?? null) : milliQty(entry.suggestedMilli);
  const idOf = (recipeId: string) => (ids.current[recipeId] ??= uuidv7());
  const lines = (suggestions.data ?? [])
    .map((entry) => ({ entry, qty: qtyOf(entry) }))
    .filter((line) => line.qty !== null && line.qty > 0);
  return (
    <>
      <PageHeader
        title="Plan production"
        description="Each recipe in use, with the average sales on the same weekday, a safety margin, what is in stock and what is already planned. Change any quantity, then plan the orders in one go."
      />
      <div className="flex flex-wrap items-end gap-3">
        {working.select("plan-branch")}
        <DateInput
          id="plan-date"
          label="For"
          value={date}
          onChange={(value) => {
            setDate(value);
            setEdits({});
          }}
        />
        <div className="flex w-full flex-col gap-1.5 sm:w-64">
          <Label htmlFor="plan-location">Kitchen location</Label>
          <WithQuickCreate entity="location" onCreated={(created) => setLocationId(created.id)}>
            <SelectControl
              id="plan-location"
              value={locationId}
              onChange={setLocationId}
              placeholder={locations.isPending ? "Loading…" : "The default location"}
              noneLabel="The default location"
              options={(locations.data ?? [])
                .filter((location) => location.type !== "quarantine")
                .map((location) => ({
                  value: location.id,
                  label: `${location.code} · ${location.name}`,
                }))}
            />
          </WithQuickCreate>
        </div>
      </div>
      {!working.branchId || suggestions.isPending ? (
        <PageSkeleton rows={4} />
      ) : suggestions.isError ? (
        <ErrorState error={suggestions.error} onRetry={() => void suggestions.refetch()} />
      ) : suggestions.data.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No recipes in use"
          description="Put a recipe in use to plan its production."
          action={
            <Button asChild variant="outline">
              <Link href="/production/recipes">Recipes</Link>
            </Button>
          }
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3" aria-label="Suggestions">
            {suggestions.data.map((entry) => {
              const unit = entry.outputVariant.unitCode;
              const qty = qtyOf(entry);
              return (
                <li
                  key={entry.recipe.id}
                  className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="font-medium">
                      {variantName(entry.outputVariant)}{" "}
                      <span className="font-normal text-muted-foreground">
                        · {entry.recipe.code}
                      </span>
                    </span>
                    <span className="text-sm">
                      Sells about {qtyText(entry.forecastMilli, unit)} (+{bpPercent(entry.safetyBp)}{" "}
                      safety) · in stock {qtyText(entry.onHandMilli, unit)}
                      {entry.plannedMilli > 0
                        ? ` · already planned ${qtyText(entry.plannedMilli, unit)}`
                        : ""}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Same weekday:{" "}
                      {entry.samples
                        .map(
                          (sample) =>
                            `${formatDate(sample.date)} ${qtyText(sample.soldMilli, unit)}`,
                        )
                        .join(" · ")}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      Suggested:{" "}
                      {entry.batches === 0
                        ? "nothing needed"
                        : batchesText(entry.batches, entry.batchOutputQtyMilli, unit)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1 md:w-40">
                    <Label htmlFor={`plan-${entry.recipe.id}`}>To make</Label>
                    <QtyInput
                      id={`plan-${entry.recipe.id}`}
                      value={qty}
                      onChange={(value) =>
                        setEdits((all) => ({ ...all, [entry.recipe.id]: value }))
                      }
                      unit={unit}
                      allowsFraction={allowsFraction(unit)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {problem ? <FormError message={problem} /> : null}
          {can("production.run") ? (
            <div className="flex flex-wrap items-center justify-end gap-3">
              <span className="text-sm text-muted-foreground">
                {lines.length} order{lines.length === 1 ? "" : "s"} for {formatDate(date)}
              </span>
              <Button
                disabled={lines.length === 0 || mutation.isPending}
                onClick={() => {
                  setProblem(null);
                  mutation.mutate(
                    {
                      method: "post",
                      path: "/production/plans",
                      body: {
                        branchId: working.branchId,
                        date,
                        locationId: locationId || null,
                        lines: lines.map(({ entry, qty }) => ({
                          id: idOf(entry.recipe.id),
                          recipeId: entry.recipe.id,
                          qtyMilli: qty,
                        })),
                      },
                    },
                    {
                      onSuccess: (orders) => {
                        toast.success(
                          `${orders.length} production order${orders.length === 1 ? "" : "s"} planned`,
                        );
                        router.push(`/production?date=${date}`);
                      },
                      onError: (failure) => setProblem(errorMessage(failure)),
                    },
                  );
                }}
              >
                <Factory aria-hidden />
                Plan {lines.length} order{lines.length === 1 ? "" : "s"}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}

// Variance ---------------------------------------------------------------------------------------

/** PRD-01: yield and ingredient use against the recipe — and the Mushak-4.3 declaration. */
export function ProductionVariance() {
  const branches = useAllBranches("active");
  const recipes = useActiveRecipes();
  const [from, setFrom] = useState(() => `${today().slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [branchId, setBranchId] = useState("");
  const [recipeId, setRecipeId] = useState("");
  const valid = Boolean(from && to && from <= to);
  const report = useQuery({
    queryKey: productionKeys.list("variance", { from, to, branchId, recipeId }),
    queryFn: () =>
      api.get<ProductionVarianceDto>("/production/variance", {
        query: {
          from,
          to,
          ...(branchId ? { branchId } : {}),
          ...(recipeId ? { recipeId } : {}),
        },
      }),
    enabled: valid,
  });
  return (
    <>
      <PageHeader
        title="Production variance"
        description="Completed orders against their recipes: how much was made against the plan, and each ingredient used against what the recipe allows. With a branch chosen, the quantity declared on Mushak-4.3 is shown too."
      />
      <div className="flex flex-wrap items-end gap-3">
        <DateInput id="variance-from" label="From" value={from} onChange={setFrom} />
        <DateInput id="variance-to" label="To" value={to} onChange={setTo} />
        <div className="flex w-full flex-col gap-1.5 sm:w-56">
          <Label htmlFor="variance-branch">Branch</Label>
          <SelectControl
            id="variance-branch"
            value={branchId}
            onChange={setBranchId}
            placeholder="Every branch"
            noneLabel="Every branch"
            options={(branches.data ?? []).map((branch) => ({
              value: branch.id,
              label: `${branch.code} · ${branch.name}`,
            }))}
          />
        </div>
        <div className="flex w-full flex-col gap-1.5 sm:w-56">
          <Label htmlFor="variance-recipe">Recipe</Label>
          <SelectControl
            id="variance-recipe"
            value={recipeId}
            onChange={setRecipeId}
            placeholder="Every recipe"
            noneLabel="Every recipe"
            options={(recipes.data?.data ?? []).map((entry) => ({
              value: entry.id,
              label: `${entry.code} · ${entry.name}`,
            }))}
          />
        </div>
      </div>
      {!valid ? (
        <Alert tone="warning" title="Choose a period">
          The start must be on or before the end.
        </Alert>
      ) : report.isPending ? (
        <PageSkeleton rows={4} />
      ) : report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : report.data.recipes.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No completed production in this period"
          description="Completed orders appear here with their yield and ingredient use."
        />
      ) : (
        <ul className="flex flex-col gap-4" aria-label="Recipes">
          {report.data.recipes.map((entry) => {
            const unit = entry.outputVariant.unitCode;
            const declared = entry.ingredients.some((line) => line.declaredMilli !== null);
            return (
              <li
                key={entry.recipe.id}
                className="flex flex-col gap-3 rounded-lg border bg-card p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="flex flex-col">
                    <Link
                      href={recipeRoute(entry.recipe.id)}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {entry.recipe.code} · {entry.recipe.name}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {entry.orders} order{entry.orders === 1 ? "" : "s"} · planned{" "}
                      {qtyText(entry.plannedMilli, unit)} · made {qtyText(entry.outputMilli, unit)}
                      {entry.rejectedMilli > 0
                        ? ` · rejected ${qtyText(entry.rejectedMilli, unit)}`
                        : ""}
                      {entry.valuePaisa !== undefined ? (
                        <>
                          {" "}
                          · value <Money value={paisa(entry.valuePaisa)} />
                        </>
                      ) : null}
                    </span>
                  </span>
                  {entry.yieldBp !== null ? (
                    <Badge tone={yieldTone(entry.yieldBp)}>Yield {bpPercent(entry.yieldBp)}</Badge>
                  ) : null}
                </div>
                <div
                  role="region"
                  aria-label={`${entry.recipe.code} ingredients, scrolls sideways`}
                  tabIndex={0}
                  className="overflow-x-auto rounded-md border focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <table className="w-full min-w-120 text-sm">
                    <caption className="sr-only">{entry.recipe.code} ingredients</caption>
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th scope="col" className="px-3 py-2 font-medium">
                          Ingredient
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">
                          Recipe allows
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">
                          Used
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">
                          Difference
                        </th>
                        {declared ? (
                          <th scope="col" className="px-3 py-2 text-right font-medium">
                            Declared (Mushak-4.3)
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {entry.ingredients.map((line) => (
                        <tr key={line.variant.id} className="border-b last:border-0">
                          <td className="px-3 py-2">{variantName(line.variant)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {qtyText(line.standardMilli, line.variant.unitCode)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {qtyText(line.actualMilli, line.variant.unitCode)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right tabular-nums ${line.varianceMilli > 0 ? "text-destructive-strong" : ""}`}
                          >
                            {signedQtyText(line.varianceMilli, line.variant.unitCode)}
                            {line.varianceBp !== null && line.varianceMilli !== 0
                              ? ` (${line.varianceBp > 0 ? "+" : ""}${bpPercent(line.varianceBp)})`
                              : ""}
                          </td>
                          {declared ? (
                            <td className="px-3 py-2 text-right tabular-nums">
                              {line.declaredMilli === null
                                ? "—"
                                : qtyText(line.declaredMilli, line.variant.unitCode)}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
