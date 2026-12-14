"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  MAX_CATEGORY_DEPTH,
  slugSchema,
  textSchema,
  uuidv7,
  type CategoryDto,
} from "@supershop/shared";
import { ImageIcon, Trash2 } from "lucide-react";
import Image from "next/image";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { applyServerErrors, describedBy, Field, FormError } from "@/components/form/field";
import { ImageUploadButton } from "@/components/image-upload";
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
import { isStale } from "@/features/settings/common";
import { SelectControl, SwitchRow } from "@/features/settings/form-controls";
import { blankToNull, wholeNumber } from "@/features/settings/form-values";
import { useMasterMutation } from "./api";
import { flattenCategories, type CategoryNode } from "./category-tree";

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

export type Editing =
  { mode: "create"; parentId: string } | { mode: "edit"; category: CategoryDto };

export function CategoryForm({
  editing,
  tree,
  onClose,
  onSaved,
}: {
  editing: Editing;
  tree: readonly CategoryNode[];
  onClose: () => void;
  /** A new category, once added (the "+" quick-create picks it, 05 §6a). */
  onSaved?: (created: CategoryDto) => void;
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
        const created = await mutation.mutateAsync({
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
        onSaved?.(created);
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

/** The add/edit form in its dialog; loaded only when a category is being added or edited. */
export function CategoryDialog({
  editing,
  tree,
  onClose,
}: {
  editing: Editing;
  tree: readonly CategoryNode[];
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <CategoryForm editing={editing} tree={tree} onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}
