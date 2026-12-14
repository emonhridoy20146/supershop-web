"use client";

import {
  formatPercentBp,
  milliQty,
  parsePercentBp,
  uuidv7,
  type CatalogSearchResultDto,
  type MilliQty,
  type RecipeDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EntityPicker, CREATE_PRODUCT } from "@/components/entity-picker";
import { describedBy, Field, FormError } from "@/components/form/field";
import { FormLayout, FormSection } from "@/components/form/form-layout";
import { PageHeader } from "@/components/page-header";
import { QtyInput } from "@/components/qty-input";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Fact } from "@/features/compliance/registers-parts";
import { LineItemsEditor, searchResultName, type ItemLine } from "@/features/inventory/line-items";
import { errorMessage } from "@/features/settings/common";
import { searchCatalog } from "@/features/suppliers/api";
import { api, ApiError } from "@/lib/api";
import { allowsFraction, variantName } from "./model";
import { productionKeys, recipeRoute, useProductionMutation } from "./recipe-parts";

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
                create={CREATE_PRODUCT}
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
