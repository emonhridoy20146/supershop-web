"use client";

import { MAX_CATEGORY_DEPTH, type CategoryDto } from "@supershop/shared";
import {
  Ban,
  CornerDownRight,
  FolderTree,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/states";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSession } from "@/features/auth/session";
import { errorMessage, STATUS_FILTER_OPTIONS } from "@/features/settings/common";
import { SelectControl } from "@/features/settings/form-controls";
import { cn } from "@/lib/cn";
import { useAllCategories, useMasterMutation } from "./api";
import { buildCategoryTree, flattenCategories } from "./category-tree";
import type { Editing } from "./category-form";

// The add/edit form brings the form library and the slug rules; it loads when opened (05 §11).
const CategoryDialog = dynamic(async () => (await import("./category-form")).CategoryDialog);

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
      {editing ? (
        <CategoryDialog
          key={editing.mode === "edit" ? editing.category.id : `new-${editing.parentId}`}
          editing={editing}
          tree={tree}
          onClose={() => setEditing(null)}
        />
      ) : null}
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
