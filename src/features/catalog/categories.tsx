"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  MAX_CATEGORY_DEPTH,
  slugSchema,
  textSchema,
  uuidv7,
  type CategoryDto,
} from "@supershop/shared";
import {
  Ban,
  CornerDownRight,
  FolderTree,
  ImageIcon,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useSession } from "@/features/auth/session";
import { errorMessage, isStale, STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { blankToNull, wholeNumber } from "@/features/settings/form-values";
import { cn } from "@/lib/cn";
import { useAllCategories, useMasterMutation } from "./api";

export interface CategoryNode {
  readonly category: CategoryDto;
  readonly children: CategoryNode[];
}

/** Categories as a tree in the shop's order; a category whose parent is missing is a root. */
export function buildCategoryTree(categories: readonly CategoryDto[]): CategoryNode[] {
  const nodes = new Map(
    categories.map((category) => [category.id, { category, children: [] as CategoryNode[] }]),
  );
  const roots: CategoryNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.category.parent ? nodes.get(node.category.parent.id) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sort = (list: CategoryNode[]) => {
    list.sort(
      (left, right) =>
        left.category.sortOrder - right.category.sortOrder ||
        left.category.name.localeCompare(right.category.name),
    );
    for (const node of list) sort(node.children);
  };
  sort(roots);
  return roots;
}

export function flattenCategories(
  nodes: readonly CategoryNode[],
  level = 0,
): { category: CategoryDto; level: number }[] {
  return nodes.flatMap((node) => [
    { category: node.category, level },
    ...flattenCategories(node.children, level + 1),
  ]);
}

function heightOf(node: CategoryNode): number {
  return node.children.length === 0 ? 0 : 1 + Math.max(...node.children.map(heightOf));
}

function findNode(nodes: readonly CategoryNode[], id: string): CategoryNode | undefined {
  for (const node of nodes) {
    if (node.category.id === id) return node;
    const below = findNode(node.children, id);
    if (below) return below;
  }
  return undefined;
}

/** Category choices for a picker: the full path of each, in tree order. */
export function categoryOptions(
  categories: readonly CategoryDto[],
): { value: string; label: string }[] {
  return flattenCategories(buildCategoryTree(categories)).map(({ category }) => ({
    value: category.id,
    label: category.path.length > 0 ? category.path.join(" › ") : category.name,
  }));
}

const formSchema = z.object({
  name: textSchema(80),
  slug: blankToNull(slugSchema),
  parentId: z.string(),
  sortOrder: wholeNumber({ min: 0, max: 100_000, label: "the position" }),
  image: z.object({ id: z.string(), url: z.string() }).nullable(),
  pointsExcluded: z.boolean(),
  promotionExcluded: z.boolean(),
});
type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

type Editing = { mode: "create"; parentId: string } | { mode: "edit"; category: CategoryDto };

function CategoryForm({
  editing,
  tree,
  onClose,
}: {
  editing: Editing;
  tree: readonly CategoryNode[];
  onClose: () => void;
}) {
  const mutation = useMasterMutation<CategoryDto>("categories");
  const [id] = useState(() => uuidv7());
  const [formError, setFormError] = useState<string | null>(null);
  const current = editing.mode === "edit" ? editing.category : null;
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: current?.name ?? "",
      slug: current?.slug ?? "",
      parentId: current
        ? (current.parent?.id ?? "")
        : editing.mode === "create"
          ? editing.parentId
          : "",
      sortOrder: String(current?.sortOrder ?? 0),
      image: current?.image ? { id: current.image.id, url: current.image.url } : null,
      pointsExcluded: current?.pointsExcluded ?? false,
      promotionExcluded: current?.promotionExcluded ?? false,
    },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  // A parent must leave room for this category and everything under it (three levels at most)
  // and can never be the category itself or one below it.
  const parentOptions = useMemo(() => {
    const own = current ? findNode(tree, current.id) : undefined;
    const height = own ? heightOf(own) : 0;
    const inside = new Set(own ? flattenCategories([own]).map((item) => item.category.id) : []);
    return flattenCategories(tree)
      .filter(
        (item) =>
          !inside.has(item.category.id) &&
          (item.category.isActive || item.category.id === current?.parent?.id) &&
          item.level + 1 + height < MAX_CATEGORY_DEPTH,
      )
      .map((item) => ({
        value: item.category.id,
        label: item.category.path.length > 0 ? item.category.path.join(" › ") : item.category.name,
      }));
  }, [current, tree]);

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    const parentId = values.parentId === "" ? null : values.parentId;
    const imageFileId = values.image?.id ?? null;
    const sortOrder = values.sortOrder ?? 0;
    try {
      if (current) {
        const changes = {
          ...(values.name !== current.name ? { name: values.name } : {}),
          ...(values.slug && values.slug !== current.slug ? { slug: values.slug } : {}),
          ...(parentId !== (current.parent?.id ?? null) ? { parentId } : {}),
          ...(sortOrder !== current.sortOrder ? { sortOrder } : {}),
          ...(imageFileId !== (current.image?.id ?? null) ? { imageFileId } : {}),
          ...(values.pointsExcluded !== current.pointsExcluded
            ? { pointsExcluded: values.pointsExcluded }
            : {}),
          ...(values.promotionExcluded !== (current.promotionExcluded ?? false)
            ? { promotionExcluded: values.promotionExcluded }
            : {}),
        };
        if (Object.keys(changes).length > 0)
          await mutation.mutateAsync({
            id: current.id,
            update: { ...changes, ifUnmodifiedSince: current.updatedAt },
          });
        toast.success("Category saved");
      } else {
        await mutation.mutateAsync({
          id,
          create: {
            id,
            name: values.name,
            ...(values.slug ? { slug: values.slug } : {}),
            parentId,
            sortOrder,
            imageFileId,
            pointsExcluded: values.pointsExcluded,
            promotionExcluded: values.promotionExcluded,
          },
        });
        toast.success(`Category ${values.name} added`);
      }
      onClose();
    } catch (error) {
      setFormError(
        isStale(error)
          ? "Someone else changed this category. Close this and open it again."
          : applyServerErrors(error, form.setError, ["name", "slug", "parentId", "sortOrder"], {
              imageFileId: "image",
            }),
      );
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{current ? `Edit ${current.name}` : "Add category"}</DialogTitle>
        <DialogDescription>
          Categories arrange products on the POS, the storefront and in reports, up to{" "}
          {MAX_CATEGORY_DEPTH} levels deep.
        </DialogDescription>
      </DialogHeader>
      <FormError message={formError} />
      <Field id="category-name" label="Name" required error={errors.name?.message}>
        <Input
          {...describedBy("category-name", errors.name?.message)}
          {...form.register("name")}
          maxLength={80}
          autoComplete="off"
        />
      </Field>
      <Field
        id="category-parent"
        label="Inside"
        hint="Leave as a top-level category, or place it inside another."
        error={errors.parentId?.message}
      >
        <Controller
          control={form.control}
          name="parentId"
          render={({ field }) => (
            <SelectControl
              id="category-parent"
              value={field.value}
              onChange={field.onChange}
              placeholder="Top level"
              noneLabel="Top level"
              options={parentOptions}
              invalid={Boolean(errors.parentId)}
              describedById={errors.parentId ? "category-parent-error" : "category-parent-hint"}
            />
          )}
        />
      </Field>
      <Controller
        control={form.control}
        name="promotionExcluded"
        render={({ field }) => (
          <SwitchRow
            id="category-no-promotions"
            label="No promotions"
            description="No promotion or member discount applies to items in this category or below it (PRC-17)."
            checked={field.value}
            onCheckedChange={field.onChange}
          />
        )}
      />
      <Controller
        control={form.control}
        name="pointsExcluded"
        render={({ field }) => (
          <SwitchRow
            id="category-points"
            label="No loyalty points"
            description="Purchases in this category (and its sub-categories) earn no points, e.g. infant formula or cigarettes."
            checked={field.value}
            onCheckedChange={field.onChange}
          />
        )}
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field
          id="category-order"
          label="Position"
          hint="Lower numbers come first among its siblings."
          error={errors.sortOrder?.message}
        >
          <Input
            {...describedBy("category-order", errors.sortOrder?.message)}
            {...form.register("sortOrder")}
            inputMode="numeric"
            autoComplete="off"
            className="tabular-nums"
          />
        </Field>
        <Field
          id="category-slug"
          label="Web address name"
          hint="Made from the name when left empty."
          error={errors.slug?.message}
        >
          <Input
            {...describedBy("category-slug", errors.slug?.message)}
            {...form.register("slug")}
            maxLength={120}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
          />
        </Field>
      </div>
      <Controller
        control={form.control}
        name="image"
        render={({ field }) => (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Picture</span>
            <div className="flex flex-wrap items-center gap-4">
              <div className="grid size-20 shrink-0 place-content-center overflow-hidden rounded-lg border bg-muted/40">
                {field.value ? (
                  <Image
                    src={field.value.url}
                    alt=""
                    width={80}
                    height={80}
                    unoptimized
                    className="size-20 object-cover"
                  />
                ) : (
                  <ImageIcon className="size-6 text-muted-foreground" aria-hidden />
                )}
              </div>
              <div className="flex flex-wrap items-start gap-2">
                <ImageUploadButton
                  purpose="catalog_image"
                  onUploaded={(file) => field.onChange({ id: file.id, url: file.url })}
                >
                  {field.value ? "Replace picture" : "Upload picture"}
                </ImageUploadButton>
                {field.value ? (
                  <Button variant="ghost" onClick={() => field.onChange(null)}>
                    <Trash2 aria-hidden />
                    Remove
                  </Button>
                ) : null}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Square JPEG, PNG or WebP, up to 5 MB. Shown on the POS and the storefront.
            </p>
          </div>
        )}
      />
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting || (current !== null && !isDirty)}
          aria-busy={isSubmitting}
        >
          {isSubmitting ? "Saving…" : current ? "Save category" : "Add category"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** CAT-01: the category tree (at most three levels). */
export function CategoriesManager() {
  const { can } = useSession();
  const categories = useAllCategories("all");
  const mutation = useMasterMutation<CategoryDto>("categories");
  const [status, setStatus] = useState<"active" | "inactive" | "all">("active");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [confirming, setConfirming] = useState<CategoryDto | null>(null);
  const canManage = can("category.manage");

  const tree = useMemo(() => buildCategoryTree(categories.data ?? []), [categories.data]);
  const rows = useMemo(() => {
    const shown = (categories.data ?? []).filter(
      (category) => status === "all" || category.isActive === (status === "active"),
    );
    return flattenCategories(buildCategoryTree(shown));
  }, [categories.data, status]);
  const none = (categories.data ?? []).length === 0;
  const deactivating = confirming?.isActive ?? false;

  const addButton = canManage ? (
    <Button onClick={() => setEditing({ mode: "create", parentId: "" })}>
      <Plus aria-hidden />
      Add category
    </Button>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Categories"
        description="How products are arranged on the POS, the storefront and in reports."
        breadcrumbs={[{ label: "Products", href: "/products" }, { label: "Categories" }]}
        primaryAction={addButton}
      />
      {categories.isError ? (
        <ErrorState error={categories.error} onRetry={() => void categories.refetch()} />
      ) : categories.isPending ? (
        <PageSkeleton rows={5} />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="w-full sm:w-44">
              <SelectControl
                id="category-status"
                value={status}
                onChange={(next) => setStatus(next as typeof status)}
                placeholder="Status"
                ariaLabel="Status"
                options={STATUS_FILTER_OPTIONS}
              />
            </div>
            <span className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
              {rows.length} categor{rows.length === 1 ? "y" : "ies"}
            </span>
          </div>
          {rows.length === 0 ? (
            <div className="rounded-lg border">
              <EmptyState
                icon={FolderTree}
                title={none ? "No categories yet" : "No categories match"}
                description={
                  none
                    ? "Add categories such as Grocery › Rice and pulses before adding products."
                    : "Choose another status to see the rest."
                }
                action={none ? addButton : undefined}
              />
            </div>
          ) : (
            <ul
              className="flex flex-col divide-y rounded-lg border bg-card"
              aria-label="Categories"
            >
              {rows.map(({ category, level }) => (
                <li
                  key={category.id}
                  className={cn(
                    "flex items-center gap-3 py-2.5 pr-2 sm:pr-3",
                    level === 0 && "pl-3 sm:pl-4",
                    level === 1 && "pl-6 sm:pl-10",
                    level >= 2 && "pl-9 sm:pl-16",
                  )}
                >
                  {level > 0 ? (
                    <CornerDownRight
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  ) : null}
                  <span className="grid size-10 shrink-0 place-content-center overflow-hidden rounded-md border bg-muted/40">
                    {category.image ? (
                      <Image
                        src={category.image.url}
                        alt=""
                        width={40}
                        height={40}
                        unoptimized
                        className="size-10 object-cover"
                      />
                    ) : (
                      <FolderTree className="size-4 text-muted-foreground" aria-hidden />
                    )}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{category.name}</span>
                      {category.isActive ? null : <StatusBadge status="inactive" />}
                      {category.pointsExcluded ? <Badge tone="neutral">No points</Badge> : null}
                      {category.promotionExcluded ? (
                        <Badge tone="neutral">No promotions</Badge>
                      ) : null}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {category.productCount > 0 ? (
                        <Link
                          href={`/products?categoryId=${category.id}`}
                          className="underline-offset-4 hover:text-foreground hover:underline"
                        >
                          {category.productCount} product{category.productCount === 1 ? "" : "s"}
                        </Link>
                      ) : (
                        "No products"
                      )}
                    </span>
                  </div>
                  {canManage ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for ${category.name}`}
                        >
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing({ mode: "edit", category })}>
                          <Pencil aria-hidden />
                          Edit
                        </DropdownMenuItem>
                        {category.isActive && category.depth < MAX_CATEGORY_DEPTH ? (
                          <DropdownMenuItem
                            onSelect={() => setEditing({ mode: "create", parentId: category.id })}
                          >
                            <Plus aria-hidden />
                            Add a category inside
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem
                          destructive={category.isActive}
                          onSelect={() => setConfirming(category)}
                        >
                          {category.isActive ? <Ban aria-hidden /> : <RotateCcw aria-hidden />}
                          {category.isActive ? "Deactivate" : "Reactivate"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          {editing ? (
            <CategoryForm
              key={editing.mode === "edit" ? editing.category.id : `new-${editing.parentId}`}
              editing={editing}
              tree={tree}
              onClose={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={
          confirming ? `${deactivating ? "Deactivate" : "Reactivate"} ${confirming.name}?` : ""
        }
        description={
          deactivating
            ? "It can no longer be chosen for products and disappears from the POS and the storefront. A category that still has active products or categories inside cannot be deactivated."
            : "The category can be chosen for products again."
        }
        confirmLabel={deactivating ? "Deactivate category" : "Reactivate category"}
        destructive={deactivating}
        requireReason={deactivating}
        pending={mutation.isPending}
        onConfirm={(reason) => {
          if (!confirming) return;
          mutation.mutate(
            { id: confirming.id, action: deactivating ? "deactivate" : "activate", reason },
            {
              onSuccess: () => {
                toast.success(deactivating ? "Category deactivated" : "Category reactivated");
                setConfirming(null);
              },
              onError: (error) => toast.error(errorMessage(error)),
            },
          );
        }}
      />
    </>
  );
}
