"use client";

import {
  businessDateOf,
  formatPercentBp,
  ingredientRequirement,
  paisa,
  RECIPE_STATUS_LABELS,
  uuidv7,
  type RecipeCostingDto,
  type RecipeDto,
  type VatCoefficientDto,
} from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import { Archive, CopyPlus, Factory, FileText, Pencil, PlayCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DocumentPage } from "@/components/document-page";
import { Field, FormError } from "@/components/form/field";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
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
import { useSession } from "@/features/auth/session";
import { errorMessage, useAllBranches } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { api } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { bpPercent, qtyText, RECIPE_TONE, variantName } from "./model";
import {
  productionKeys,
  recipeRoute,
  RecipeStatusBadge,
  useProductionMutation,
} from "./recipe-parts";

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
