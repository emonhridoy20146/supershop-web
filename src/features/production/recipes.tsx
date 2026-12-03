"use client";

import {
  businessDateOf,
  formatPercentBp,
  ingredientRequirement,
  milliQty,
  paisa,
  parsePercentBp,
  RECIPE_STATUS_LABELS,
  RECIPE_STATUSES,
  uuidv7,
  type CatalogSearchResultDto,
  type MilliQty,
  type RecipeCostingDto,
  type RecipeDto,
  type VatCoefficientDto,
} from "@supershop/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Archive,
  BookOpen,
  CalendarClock,
  ChartNoAxesColumn,
  ChefHat,
  ClipboardList,
  CopyPlus,
  Factory,
  FileText,
  Pencil,
  PlayCircle,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentPage } from "@/components/document-page";
import { EntityPicker } from "@/components/entity-picker";
import { FilterBar } from "@/components/filter-bar";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { SectionTabs, type SectionTab } from "@/components/section-tabs";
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
import { Fact } from "@/features/compliance/registers";
import { LineItemsEditor, searchResultName, type ItemLine } from "@/features/inventory/line-items";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { useListScreen } from "@/features/settings/list-screen";
import { searchCatalog } from "@/features/suppliers/api";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { allowsFraction, bpPercent, qtyText, RECIPE_TONE, variantName } from "./model";

export const productionKeys = {
  all: ["production"] as const,
  list: (kind: string, query: object) => ["production", kind, query] as const,
  one: (kind: string, id: string) => ["production", kind, "one", id] as const,
};

/** Production writes move stock, so stock screens, VAT declarations and the audit refresh too. */
export function useProductionMutation<T = unknown>() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { method: "post" | "put"; path: string; body: unknown }) =>
      api[input.method]<T>(input.path, input.body),
    onSuccess: () =>
      Promise.all(
        [productionKeys.all, ["inventory"], ["stock"], ["vat"], ["audit"]].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

export const recipeRoute = (id: string) => `/production/recipes/${id}`;

/** PRD-01/02: the production module's sections. */
export function ProductionNav() {
  const tabs: SectionTab[] = [
    {
      href: "/production",
      label: "Today",
      icon: ClipboardList,
      match: (pathname) => pathname === "/production",
    },
    { href: "/production/plan", label: "Plan", icon: CalendarClock },
    { href: "/production/orders", label: "Orders", icon: Factory },
    { href: "/production/recipes", label: "Recipes", icon: BookOpen },
    { href: "/production/variance", label: "Variance", icon: ChartNoAxesColumn },
  ];
  return <SectionTabs label="Production" tabs={tabs} />;
}

export function RecipeStatusBadge({ recipe }: { recipe: Pick<RecipeDto, "status" | "version"> }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <Badge tone={RECIPE_TONE[recipe.status]}>{RECIPE_STATUS_LABELS[recipe.status]}</Badge>
      <Badge tone="neutral">Version {recipe.version}</Badge>
    </span>
  );
}

/** Active recipes, for choosing what to make. */
export function useActiveRecipes() {
  return useQuery({
    queryKey: productionKeys.list("recipes", { status: "active", pageSize: 100 }),
    queryFn: () =>
      api.list<RecipeDto>("/recipes", { query: { status: "active", pageSize: 100, sort: "name" } }),
    staleTime: 60_000,
  });
}

// List -------------------------------------------------------------------------------------------

const recipeColumns: ColumnDef<RecipeDto>[] = [
  {
    id: "code",
    header: "Recipe",
    cell: ({ row }) => (
      <Link href={recipeRoute(row.original.id)} className="flex min-w-40 flex-col hover:underline">
        <span className="font-medium">
          {row.original.code} · {row.original.name}
        </span>
        <span className="text-xs text-muted-foreground">
          Makes {variantName(row.original.outputVariant)}
        </span>
      </Link>
    ),
    meta: { label: "Recipe", sortField: "code", csv: (row) => `${row.code} ${row.name}` },
  },
  {
    id: "batch",
    header: "One batch",
    cell: ({ row }) =>
      qtyText(row.original.batchOutputQtyMilli, row.original.outputVariant.unitCode),
    meta: {
      label: "One batch",
      align: "right",
      csv: (row) => qtyText(row.batchOutputQtyMilli, row.outputVariant.unitCode),
    },
  },
  {
    id: "items",
    header: "Ingredients",
    cell: ({ row }) => row.original.items.length,
    meta: {
      label: "Ingredients",
      align: "right",
      lowPriority: true,
      csv: (row) => row.items.length,
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => <RecipeStatusBadge recipe={row.original} />,
    meta: { label: "Status", csv: (row) => `${RECIPE_STATUS_LABELS[row.status]} v${row.version}` },
  },
];

/** PRD-01: the bills of materials for the bakery and prepared food, one active version each. */
export function RecipesList() {
  const router = useRouter();
  const { can } = useSession();
  const screen = useListScreen<RecipeDto>({
    screen: "production.recipes",
    path: "/recipes",
    queryKey: (query) => productionKeys.list("recipes", query),
    sort: "code",
    filters: { status: "" },
  });
  const { state, update } = screen;
  return (
    <>
      <PageHeader
        title="Recipes"
        description="What goes into each batch of bread, cake or prepared food, with the expected loss. A recipe is changed by revising it: the new version replaces the old one when it is put in use."
        actions={
          can("production.manage")
            ? [
                {
                  label: "New recipe",
                  icon: Plus,
                  onSelect: () => router.push("/production/recipes/new"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        columns={recipeColumns}
        getRowId={(row) => row.id}
        onOpen={(row) => router.push(recipeRoute(row.id))}
        caption="Recipes"
        exportName="recipes"
        toolbar={
          <FilterBar
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "",
                options: [
                  { value: "", label: "Any status" },
                  ...RECIPE_STATUSES.map((status) => ({
                    value: status,
                    label: RECIPE_STATUS_LABELS[status],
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
              <span className="font-medium">
                {row.code} · {row.name}
              </span>
              <RecipeStatusBadge recipe={row} />
            </div>
            <span className="text-sm text-muted-foreground">
              {qtyText(row.batchOutputQtyMilli, row.outputVariant.unitCode)} of{" "}
              {variantName(row.outputVariant)} · {row.items.length} ingredient
              {row.items.length === 1 ? "" : "s"}
            </span>
          </div>
        )}
        empty={
          <EmptyState
            icon={ChefHat}
            title={screen.filtered ? "No recipes match" : "No recipes yet"}
            description={
              screen.filtered
                ? "Try another status or clear the filter."
                : "Write down each item made in-house: its ingredients per batch and what a batch makes."
            }
          />
        }
      />
    </>
  );
}

// Form -------------------------------------------------------------------------------------------

interface IngredientExtra {
  readonly wastage: string;
  readonly note: string;
}

/** PRD-01: a new recipe, or a draft's content. The code and the product it makes are fixed. */
export function RecipeForm({ recipe }: { recipe?: RecipeDto }) {
  const router = useRouter();
  const mutation = useProductionMutation<RecipeDto>();
  const [id] = useState(uuidv7);
  const [code, setCode] = useState(recipe?.code ?? "");
  const [output, setOutput] = useState<CatalogSearchResultDto | null>(null);
  const [name, setName] = useState(recipe?.name ?? "");
  const outputUnit = recipe?.outputVariant.unitCode ?? output?.unitCode ?? "pc";
  const [batch, setBatch] = useState<MilliQty | null>(
    recipe ? milliQty(recipe.batchOutputQtyMilli) : null,
  );
  const [shelfLife, setShelfLife] = useState(
    recipe?.shelfLifeDays === null || recipe?.shelfLifeDays === undefined
      ? ""
      : String(recipe.shelfLifeDays),
  );
  const [instructions, setInstructions] = useState(recipe?.instructions ?? "");
  const [lines, setLines] = useState<ItemLine[]>(
    (recipe?.items ?? []).map((item) => ({
      key: item.variant.id,
      item: {
        variantId: item.variant.id,
        sku: item.variant.sku,
        name: variantName(item.variant),
        unitCode: item.variant.unitCode,
        allowsFraction: allowsFraction(item.variant.unitCode),
      },
      qty: milliQty(item.qtyMilli),
    })),
  );
  const [extras, setExtras] = useState<Record<string, IngredientExtra>>(
    Object.fromEntries(
      (recipe?.items ?? []).map((item) => [
        item.variant.id,
        { wastage: item.wastageBp ? formatPercentBp(item.wastageBp) : "", note: item.note ?? "" },
      ]),
    ),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const touch = () => setDirty(true);
  const setError = (key: string, message: string) =>
    setErrors((current) => ({ ...current, [key]: message }));
  const extraOf = (key: string): IngredientExtra => extras[key] ?? { wastage: "", note: "" };

  return (
    <FormLayout
      dirty={dirty}
      pending={mutation.isPending}
      submitLabel={recipe ? "Save draft" : "Create recipe"}
      onCancel={() => router.push(recipe ? recipeRoute(recipe.id) : "/production/recipes")}
      error={<FormError message={errors.form || null} />}
      onSubmit={(event) => {
        event.preventDefault();
        const problems: Record<string, string> = {};
        if (!recipe && !code.trim()) problems.code = "Give it a short code, e.g. BRD-01";
        if (!recipe && !output) problems.output = "Choose what the recipe makes";
        if (!name.trim()) problems.name = "Give it a name";
        if (batch === null || batch <= 0) problems.batch = "How much one batch makes";
        if (shelfLife.trim() && !/^\d{1,4}$/.test(shelfLife.trim()))
          problems.shelfLife = "Whole days, or empty for the product's shelf life";
        if (lines.length === 0) problems.lines = "Add at least one ingredient";
        const outputId = recipe?.outputVariant.id ?? output?.variantId;
        if (lines.some((line) => line.item.variantId === outputId))
          problems.lines = "A recipe cannot use its own product";
        const items = lines.map((line) => {
          const extra = extraOf(line.key);
          let wastageBp = 0;
          if (extra.wastage.trim()) {
            try {
              wastageBp = parsePercentBp(extra.wastage);
            } catch {
              wastageBp = -1;
            }
            if (wastageBp < 0 || wastageBp > 5000) problems[`wastage-${line.key}`] = "0 to 50 %";
          }
          if (line.qty === null || line.qty <= 0) problems[`qty-${line.key}`] = "Enter a quantity";
          return {
            variantId: line.item.variantId,
            qtyMilli: line.qty ?? 0,
            wastageBp,
            note: extra.note.trim() || null,
          };
        });
        if (Object.keys(problems).length > 0) return setErrors(problems);
        setErrors({});
        const content = {
          name: name.trim(),
          batchOutputQtyMilli: batch,
          shelfLifeDays: shelfLife.trim() ? Number(shelfLife) : null,
          instructions: instructions.trim() || null,
          items,
        };
        mutation.mutate(
          recipe
            ? { method: "put", path: `/recipes/${recipe.id}`, body: content }
            : {
                method: "post",
                path: "/recipes",
                body: { id, code: code.trim(), outputVariantId: output?.variantId, ...content },
              },
          {
            onSuccess: (saved) => {
              toast.success(recipe ? "Draft saved" : `${saved.code} created as a draft`);
              router.push(recipeRoute(saved.id));
            },
            onError: (failure) => {
              const fields: Record<string, string> = {};
              if (failure instanceof ApiError)
                for (const issue of failure.fieldErrors) {
                  const key = issue.path.startsWith("items") ? "lines" : issue.path;
                  fields[key] ??= issue.message;
                }
              setErrors(Object.keys(fields).length > 0 ? fields : { form: errorMessage(failure) });
            },
          },
        );
      }}
    >
      <FormSection title="What it makes">
        {recipe ? (
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Fact label="Code">{recipe.code}</Fact>
            <Fact label="Makes">{variantName(recipe.outputVariant)}</Fact>
          </dl>
        ) : (
          <>
            <Field id="recipe-code" label="Code" required error={errors.code}>
              <Input
                {...describedBy("recipe-code", errors.code)}
                value={code}
                maxLength={30}
                autoComplete="off"
                className="font-mono"
                onChange={(event) => {
                  setCode(event.target.value);
                  setError("code", "");
                  touch();
                }}
              />
            </Field>
            <Field
              id="recipe-output"
              label="Makes"
              required
              hint="The finished item that goes into stock"
              error={errors.output}
            >
              <EntityPicker<CatalogSearchResultDto>
                id="recipe-output"
                value={output}
                onChange={(item) => {
                  setOutput(item);
                  setError("output", "");
                  if (item && !name.trim()) setName(searchResultName(item));
                  touch();
                }}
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
                invalid={Boolean(errors.output)}
              />
            </Field>
          </>
        )}
        <Field id="recipe-name" label="Name" required error={errors.name}>
          <Input
            {...describedBy("recipe-name", errors.name)}
            value={name}
            maxLength={120}
            onChange={(event) => {
              setName(event.target.value);
              setError("name", "");
              touch();
            }}
          />
        </Field>
        <Field
          id="recipe-batch"
          label="One batch makes"
          required
          hint={`In ${outputUnit}, e.g. 24 loaves`}
          error={errors.batch}
        >
          <QtyInput
            {...describedBy("recipe-batch", errors.batch)}
            value={batch}
            onChange={(value) => {
              setBatch(value);
              setError("batch", "");
              touch();
            }}
            onInputError={(message) => setError("batch", message ?? "")}
            unit={outputUnit}
            allowsFraction={allowsFraction(outputUnit)}
          />
        </Field>
        <Field
          id="recipe-shelf"
          label="Keeps for (days)"
          hint="Sets the expiry date on labels; empty uses the product's shelf life"
          error={errors.shelfLife}
        >
          <Input
            {...describedBy("recipe-shelf", errors.shelfLife)}
            inputMode="numeric"
            value={shelfLife}
            onChange={(event) => {
              setShelfLife(event.target.value);
              setError("shelfLife", "");
              touch();
            }}
          />
        </Field>
      </FormSection>
      <FormSection
        title="Ingredients for one batch"
        description="The net quantity each batch uses, and the share usually lost in trimming, spills or evaporation. Planned orders add the loss on top."
      >
        <div className="sm:col-span-2">
          <LineItemsEditor
            id="recipe-items"
            label="Ingredients"
            lines={lines}
            onChange={(next) => {
              setLines(next);
              setError("lines", "");
              touch();
            }}
            errors={errors}
            onError={setError}
            extra={(line) => {
              const extra = extraOf(line.key);
              const wastageError = errors[`wastage-${line.key}`];
              return (
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  <div className="flex w-24 flex-col gap-0.5">
                    <Input
                      aria-label={`Loss % of ${line.item.sku}`}
                      aria-invalid={wastageError ? true : undefined}
                      inputMode="decimal"
                      placeholder="Loss %"
                      value={extra.wastage}
                      onChange={(event) => {
                        setExtras((all) => ({
                          ...all,
                          [line.key]: { ...extra, wastage: event.target.value },
                        }));
                        setError(`wastage-${line.key}`, "");
                        touch();
                      }}
                    />
                    {wastageError ? (
                      <span role="alert" className="text-xs font-medium text-destructive-strong">
                        {wastageError}
                      </span>
                    ) : null}
                  </div>
                  <Input
                    aria-label={`Note for ${line.item.sku}`}
                    placeholder="Note"
                    className="w-40 flex-1"
                    maxLength={200}
                    value={extra.note}
                    onChange={(event) => {
                      setExtras((all) => ({
                        ...all,
                        [line.key]: { ...extra, note: event.target.value },
                      }));
                      touch();
                    }}
                  />
                </div>
              );
            }}
          />
        </div>
      </FormSection>
      <FormSection title="Method">
        <Field
          id="recipe-instructions"
          label="Instructions"
          hint="Optional"
          className="sm:col-span-2"
        >
          <Textarea
            id="recipe-instructions"
            value={instructions}
            rows={6}
            maxLength={4000}
            onChange={(event) => {
              setInstructions(event.target.value);
              touch();
            }}
          />
        </Field>
      </FormSection>
    </FormLayout>
  );
}

export function RecipeNew() {
  return (
    <>
      <PageHeader
        title="New recipe"
        breadcrumbs={[{ label: "Recipes", href: "/production/recipes" }, { label: "New" }]}
        description="It starts as a draft; put it in use when it is right."
      />
      <RecipeForm />
    </>
  );
}

export function RecipeEdit({ id }: { id: string }) {
  const recipe = useQuery({
    queryKey: productionKeys.one("recipes", id),
    queryFn: () => api.get<RecipeDto>(`/recipes/${id}`),
  });
  const crumbs = [{ label: "Recipes", href: "/production/recipes" }];
  if (recipe.isPending || recipe.isError)
    return (
      <>
        <PageHeader title="Edit recipe" breadcrumbs={crumbs} />
        {recipe.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={recipe.error} onRetry={() => void recipe.refetch()} />
        )}
      </>
    );
  return (
    <>
      <PageHeader
        title={`Edit ${recipe.data.code}`}
        breadcrumbs={[
          ...crumbs,
          { label: recipe.data.code, href: recipeRoute(recipe.data.id) },
          { label: "Edit" },
        ]}
      />
      {recipe.data.status === "draft" ? (
        <RecipeForm recipe={recipe.data} />
      ) : (
        <Alert tone="info" title="Only a draft can be changed">
          Revise the recipe to make a new draft version.
        </Alert>
      )}
    </>
  );
}

// Page -------------------------------------------------------------------------------------------

/** PRD-01: one recipe version — ingredients, costing, versions; activate, revise, retire. */
export function RecipePage({ id }: { id: string }) {
  const router = useRouter();
  const { can } = useSession();
  const mutation = useProductionMutation<RecipeDto>();
  const [dialog, setDialog] = useState<"activate" | "retire" | "vat" | null>(null);
  const recipe = useQuery({
    queryKey: productionKeys.one("recipes", id),
    queryFn: () => api.get<RecipeDto>(`/recipes/${id}`),
  });
  const crumbs = [{ label: "Recipes", href: "/production/recipes" }];
  if (recipe.isPending || recipe.isError)
    return (
      <>
        <PageHeader title="Recipe" breadcrumbs={crumbs} />
        {recipe.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={recipe.error} onRetry={() => void recipe.refetch()} />
        )}
      </>
    );
  const data = recipe.data;
  const manage = can("production.manage");
  const actions = [
    ...(manage && data.status === "draft"
      ? [
          {
            label: "Edit draft",
            icon: Pencil,
            onSelect: () => router.push(`${recipeRoute(data.id)}/edit`),
          },
        ]
      : []),
    ...(manage && data.status === "active"
      ? [
          {
            label: "Revise",
            icon: CopyPlus,
            disabled: mutation.isPending,
            onSelect: () =>
              mutation.mutate(
                { method: "post", path: `/recipes/${data.id}/revise`, body: { id: uuidv7() } },
                {
                  onSuccess: (draft) => {
                    toast.success(`Version ${draft.version} drafted`);
                    router.push(`${recipeRoute(draft.id)}/edit`);
                  },
                  onError: (failure) => toast.error(errorMessage(failure)),
                },
              ),
          },
        ]
      : []),
    ...(can("vat.adjust") && data.status === "active"
      ? [
          {
            label: "Draft a Mushak-4.3 declaration",
            icon: FileText,
            onSelect: () => setDialog("vat"),
          },
        ]
      : []),
    ...(manage && data.status !== "retired"
      ? [
          {
            label: "Retire",
            icon: Archive,
            destructive: true,
            onSelect: () => setDialog("retire"),
          },
        ]
      : []),
  ];
  return (
    <>
      <DocumentPage
        title={`${data.code} · ${data.name}`}
        breadcrumbs={[...crumbs, { label: `${data.code} v${data.version}` }]}
        status={<RecipeStatusBadge recipe={data} />}
        facts={[
          { label: "Makes", value: variantName(data.outputVariant) },
          {
            label: "One batch",
            value: qtyText(data.batchOutputQtyMilli, data.outputVariant.unitCode),
          },
          {
            label: "Keeps for",
            value:
              data.shelfLifeDays === null
                ? "The product's shelf life"
                : `${data.shelfLifeDays} day${data.shelfLifeDays === 1 ? "" : "s"}`,
          },
          ...(data.activatedAt
            ? [{ label: "In use since", value: formatDateTime(data.activatedAt) }]
            : []),
        ]}
        primaryAction={
          manage && data.status === "draft" ? (
            <Button onClick={() => setDialog("activate")}>
              <PlayCircle aria-hidden />
              Put in use
            </Button>
          ) : can("production.run") && data.status === "active" ? (
            <Button asChild>
              <Link href={`/production/orders/new?recipe=${data.id}`}>
                <Factory aria-hidden />
                Make a batch
              </Link>
            </Button>
          ) : undefined
        }
        actions={actions}
        tabs={[
          { value: "ingredients", label: "Ingredients", content: <Ingredients recipe={data} /> },
          ...(can("cost.view")
            ? [{ value: "costing", label: "Costing", content: <Costing recipe={data} /> }]
            : []),
          {
            value: "method",
            label: "Method",
            content: data.instructions ? (
              <p className="max-w-3xl whitespace-pre-line rounded-lg border bg-card p-4 text-sm">
                {data.instructions}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">No instructions written.</p>
            ),
          },
          { value: "versions", label: "Versions", content: <Versions recipe={data} /> },
        ]}
        timeline={{ entityType: "recipe", entityId: data.id }}
      />
      <ConfirmDialog
        open={dialog === "activate"}
        onOpenChange={(open) => setDialog(open ? "activate" : null)}
        title={`Put ${data.code} version ${data.version} in use?`}
        description={
          data.revisesRecipeId
            ? "It replaces the version in use now, which is retired. Orders already planned keep their quantities."
            : "Production orders can then be made from it. A draft cannot be changed once it is in use."
        }
        confirmLabel="Put in use"
        pending={mutation.isPending}
        onConfirm={() =>
          mutation.mutate(
            { method: "post", path: `/recipes/${data.id}/activate`, body: {} },
            {
              onSuccess: () => {
                toast.success(`${data.code} version ${data.version} is in use`);
                setDialog(null);
              },
              onError: (failure) => {
                toast.error(errorMessage(failure));
                setDialog(null);
              },
            },
          )
        }
      />
      <ConfirmDialog
        open={dialog === "retire"}
        onOpenChange={(open) => setDialog(open ? "retire" : null)}
        title={`Retire ${data.code}?`}
        description="No new production orders can be made from it. Orders already planned are not changed."
        confirmLabel="Retire"
        destructive
        requireReason
        pending={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate(
            { method: "post", path: `/recipes/${data.id}/retire`, body: { reason } },
            {
              onSuccess: () => {
                toast.success(`${data.code} retired`);
                setDialog(null);
              },
              onError: (failure) => toast.error(errorMessage(failure)),
            },
          )
        }
      />
      <Dialog open={dialog === "vat"} onOpenChange={(open) => setDialog(open ? "vat" : null)}>
        <DialogContent>
          {dialog === "vat" ? (
            <VatDeclarationForm recipe={data} onDone={() => setDialog(null)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Ingredients({ recipe }: { recipe: RecipeDto }) {
  return (
    <div className="flex max-w-4xl flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        For one batch of {qtyText(recipe.batchOutputQtyMilli, recipe.outputVariant.unitCode)}.
        &quot;To take out&quot; includes the expected loss.
      </p>
      <ul className="flex flex-col gap-2 sm:hidden" aria-label="Ingredients">
        {recipe.items.map((item) => (
          <li key={item.lineNo} className="flex flex-col gap-0.5 rounded-lg border bg-card p-3">
            <span className="font-medium">{variantName(item.variant)}</span>
            <span className="text-sm">
              {qtyText(item.qtyMilli, item.variant.unitCode)}
              {item.wastageBp ? ` + ${formatPercentBp(item.wastageBp)}% loss` : ""}
            </span>
            {item.note ? <span className="text-sm text-muted-foreground">{item.note}</span> : null}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-lg border bg-card sm:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Ingredients for one batch</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-medium">
                Ingredient
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Net
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Loss
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                To take out
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Note
              </th>
            </tr>
          </thead>
          <tbody>
            {recipe.items.map((item) => (
              <tr key={item.lineNo} className="border-b last:border-0">
                <td className="px-4 py-2">
                  <span className="flex flex-col">
                    <span className="font-medium">{variantName(item.variant)}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {item.variant.sku}
                    </span>
                  </span>
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {qtyText(item.qtyMilli, item.variant.unitCode)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {item.wastageBp ? `${formatPercentBp(item.wastageBp)}%` : "—"}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {qtyText(
                    ingredientRequirement({
                      qtyPerBatchMilli: item.qtyMilli,
                      wastageBp: item.wastageBp,
                      batchOutputMilli: recipe.batchOutputQtyMilli,
                      outputMilli: recipe.batchOutputQtyMilli,
                    }),
                    item.variant.unitCode,
                  )}
                </td>
                <td className="px-4 py-2">{item.note ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** PRD-01: the standard cost of a batch and of one item at a branch's current costs. */
function Costing({ recipe }: { recipe: RecipeDto }) {
  const { activeBranch } = useSession();
  const branches = useAllBranches("active");
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const chosen = branchId || branches.data?.[0]?.id || "";
  const costing = useQuery({
    queryKey: productionKeys.list("costing", { recipeId: recipe.id, branchId: chosen }),
    queryFn: () =>
      api.get<RecipeCostingDto>(`/recipes/${recipe.id}/costing`, { query: { branchId: chosen } }),
    enabled: Boolean(chosen),
  });
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex w-full flex-col gap-1.5 sm:w-72">
        <label htmlFor="costing-branch" className="text-sm font-medium">
          At the costs of
        </label>
        <SelectControl
          id="costing-branch"
          value={chosen}
          onChange={setBranchId}
          placeholder={branches.isPending ? "Loading…" : "Choose the branch"}
          options={(branches.data ?? []).map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
        />
      </div>
      {!chosen || costing.isPending ? (
        <PageSkeleton rows={3} />
      ) : costing.isError ? (
        <ErrorState error={costing.error} onRetry={() => void costing.refetch()} />
      ) : (
        <>
          {costing.data.missingCosts > 0 ? (
            <Alert tone="warning" title="Some ingredients have no cost at this branch">
              {costing.data.missingCosts} ingredient{costing.data.missingCosts === 1 ? "" : "s"}{" "}
              counted as free until they are received here.
            </Alert>
          ) : null}
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Costing at a glance">
            <li className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <span className="text-sm text-muted-foreground">One batch</span>
              <span className="text-xl font-semibold tabular-nums">
                <Money value={paisa(costing.data.batchCostPaisa)} />
              </span>
            </li>
            <li className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <span className="text-sm text-muted-foreground">
                One {recipe.outputVariant.unitCode}
              </span>
              <span className="text-xl font-semibold tabular-nums">
                <Money value={paisa(costing.data.unitCostPaisa)} />
              </span>
            </li>
            <li className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <span className="text-sm text-muted-foreground">Sells for</span>
              <span className="text-xl font-semibold tabular-nums">
                <Money value={paisa(costing.data.sellingPricePaisa)} />
              </span>
            </li>
            <li className="flex flex-col gap-1 rounded-lg border bg-card p-4">
              <span className="text-sm text-muted-foreground">Margin</span>
              <span
                className={`text-xl font-semibold tabular-nums ${costing.data.marginBp !== null && costing.data.marginBp < 0 ? "text-destructive-strong" : ""}`}
              >
                {costing.data.marginBp === null ? "—" : bpPercent(costing.data.marginBp)}
              </span>
            </li>
          </ul>
          <div
            role="region"
            aria-label="Cost by ingredient, scrolls sideways"
            tabIndex={0}
            className="overflow-x-auto rounded-lg border bg-card focus-visible:outline-2 focus-visible:outline-ring"
          >
            <table className="w-full min-w-120 text-sm">
              <caption className="sr-only">Cost of one batch by ingredient</caption>
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Ingredient
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Taken out
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Cost each
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {costing.data.lines.map((line) => (
                  <tr key={line.variant.id} className="border-b last:border-0">
                    <td className="px-4 py-2">{variantName(line.variant)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {qtyText(line.grossQtyMilli, line.variant.unitCode)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {line.unitCostPaisa === null ? (
                        <Badge tone="warning">No cost</Badge>
                      ) : (
                        <Money value={paisa(line.unitCostPaisa)} />
                      )}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <Money value={paisa(line.amountPaisa)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/** Every version of the same recipe code, newest first. */
function Versions({ recipe }: { recipe: RecipeDto }) {
  const versions = useQuery({
    queryKey: productionKeys.list("recipes", { outputVariantId: recipe.outputVariant.id }),
    queryFn: () =>
      api.list<RecipeDto>("/recipes", {
        query: { outputVariantId: recipe.outputVariant.id, pageSize: 100, sort: "-createdAt" },
      }),
  });
  if (versions.isPending) return <PageSkeleton rows={2} />;
  if (versions.isError)
    return <ErrorState error={versions.error} onRetry={() => void versions.refetch()} />;
  const same = versions.data.data.filter((entry) => entry.code === recipe.code);
  return (
    <ul className="flex max-w-3xl flex-col gap-2" aria-label="Versions">
      {same.map((entry) => (
        <li
          key={entry.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3"
        >
          <span className="flex flex-col">
            {entry.id === recipe.id ? (
              <span className="font-medium">Version {entry.version} (this one)</span>
            ) : (
              <Link
                href={recipeRoute(entry.id)}
                className="font-medium underline underline-offset-2"
              >
                Version {entry.version}
              </Link>
            )}
            <span className="text-sm text-muted-foreground">
              Drafted {formatDate(entry.createdAt)}
              {entry.createdBy ? ` by ${entry.createdBy.name}` : ""}
              {entry.retireReason ? ` · ${entry.retireReason}` : ""}
            </span>
          </span>
          <Badge tone={RECIPE_TONE[entry.status]}>{RECIPE_STATUS_LABELS[entry.status]}</Badge>
        </li>
      ))}
    </ul>
  );
}

/** VAT-13: a Mushak-4.3 input-output declaration drafted from the recipe, finished on its page. */
function VatDeclarationForm({ recipe, onDone }: { recipe: RecipeDto; onDone: () => void }) {
  const router = useRouter();
  const { activeBranch } = useSession();
  const branches = useAllBranches("active");
  const mutation = useProductionMutation<VatCoefficientDto>();
  const [id] = useState(uuidv7);
  const [branchId, setBranchId] = useState(activeBranch?.id ?? "");
  const [from, setFrom] = useState(() => businessDateOf(new Date()));
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!branchId) return setProblem("Choose the branch that makes it");
        if (!from) return setProblem("Choose the date it applies from");
        mutation.mutate(
          {
            method: "post",
            path: `/recipes/${recipe.id}/vat-coefficient`,
            body: { id, branchId, effectiveFrom: from },
          },
          {
            onSuccess: (declaration) => {
              toast.success("Declaration drafted");
              onDone();
              router.push(`/vat/coefficients/${declaration.id}`);
            },
            onError: (failure) => setProblem(errorMessage(failure)),
          },
        );
      }}
    >
      <DialogHeader>
        <DialogTitle>Draft a Mushak-4.3 declaration</DialogTitle>
        <DialogDescription>
          The input-output coefficient for {variantName(recipe.outputVariant)}, filled in from this
          recipe and the branch&apos;s costs. Check it and submit it on its own page.
        </DialogDescription>
      </DialogHeader>
      <Field id="vat-branch" label="Made at" required>
        <SelectControl
          id="vat-branch"
          value={branchId}
          onChange={setBranchId}
          placeholder={branches.isPending ? "Loading…" : "Choose"}
          options={(branches.data ?? []).map((branch) => ({
            value: branch.id,
            label: `${branch.code} · ${branch.name}`,
          }))}
        />
      </Field>
      <Field id="vat-from" label="Applies from" required>
        <Input
          id="vat-from"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
      </Field>
      {problem ? <FormError message={problem} /> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          Draft it
        </Button>
      </DialogFooter>
    </form>
  );
}
