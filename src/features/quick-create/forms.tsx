"use client";

import type { VariantDto } from "@supershop/shared";
import { api } from "@/lib/api";
import type { QuickCreated } from "./entities";
import { BrandForm } from "@/features/catalog/brands";
import { useAllCategories } from "@/features/catalog/api";
import { CategoryForm } from "@/features/catalog/category-form";
import { buildCategoryTree } from "@/features/catalog/category-tree";
import { ProductForm } from "@/features/catalog/product-form";
import { UnitForm } from "@/features/catalog/units";
import { CustomerForm } from "@/features/customers/customer-form";
import { SupplierForm } from "@/features/suppliers/supplier-form";
import { PageSkeleton, ErrorState } from "@/components/states";

/**
 * Each record's own create form, unchanged, wired to hand the new record back (05 §6a). This
 * module loads only when a "+" is pressed.
 */
export interface QuickFormProps {
  readonly initialText?: string;
  readonly onCreated: (created: QuickCreated) => void;
  readonly onCancel: () => void;
}

export function ProductQuickForm({ initialText, onCreated, onCancel }: QuickFormProps) {
  const name = initialText?.trim() ?? "";
  return (
    <ProductForm
      prefill={
        name
          ? { name, description: null, shelfLifeDays: null, mrpPaisa: null, barcode: null }
          : undefined
      }
      onCancel={onCancel}
      onCreated={({ productId, variantId }) =>
        // The SKU finds the new variant exactly in any product search.
        void api
          .get<VariantDto>(`/variants/${variantId}`)
          .then((variant) => onCreated({ id: productId, variantId, label: variant.sku }))
      }
    />
  );
}

export function SupplierQuickForm({ initialText, onCreated, onCancel }: QuickFormProps) {
  return (
    <SupplierForm
      initialName={initialText?.trim() || undefined}
      onCancel={onCancel}
      onCreated={(supplier) => onCreated({ id: supplier.id, label: supplier.name })}
    />
  );
}

export function CustomerQuickForm({ initialText, onCreated, onCancel }: QuickFormProps) {
  return (
    <CustomerForm
      initialText={initialText}
      onCancel={onCancel}
      onCreated={(customer) =>
        onCreated({ id: customer.id, label: customer.phone ?? customer.name })
      }
    />
  );
}

export function BrandQuickForm({ onCreated, onCancel }: QuickFormProps) {
  return (
    <BrandForm
      brand={null}
      onClose={onCancel}
      onSaved={(brand) => onCreated({ id: brand.id, label: brand.name })}
    />
  );
}

export function UnitQuickForm({ onCreated, onCancel }: QuickFormProps) {
  return (
    <UnitForm
      unit={null}
      onClose={onCancel}
      onSaved={(unit) => onCreated({ id: unit.id, label: `${unit.name} (${unit.code})` })}
    />
  );
}

export function CategoryQuickForm({ onCreated, onCancel }: QuickFormProps) {
  const categories = useAllCategories("active");
  if (categories.isPending) return <PageSkeleton rows={3} />;
  if (categories.isError)
    return <ErrorState error={categories.error} onRetry={() => void categories.refetch()} />;
  return (
    <CategoryForm
      editing={{ mode: "create", parentId: "" }}
      tree={buildCategoryTree(categories.data)}
      onClose={onCancel}
      onSaved={(category) => onCreated({ id: category.id, label: category.name })}
    />
  );
}
