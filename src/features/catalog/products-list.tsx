"use client";

import {
  paisa,
  PRODUCT_STATUSES,
  SALE_TYPE_LABELS,
  SALE_TYPES,
  type ProductListItemDto,
  type ProductStatus,
  type RestrictedClass,
} from "@supershop/shared";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, CircleCheck, Globe, Grid3x3, Package, PackageX, Plus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DataTable } from "@/components/data-table/data-table";
import { FilterBar } from "@/components/filter-bar";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session";
import { useListScreen } from "@/features/settings/list-screen";
import { formatPercent } from "@/lib/format";
import { queryKeys } from "@/lib/query";
import { useAllBrands, useAllCategories, useProductMutation } from "./api";
import { categoryOptions } from "./category-tree";
import { reasonsText } from "./courier-model";

export const PRODUCT_STATUS_SHORT: Readonly<Record<ProductStatus, string>> = {
  active: "Active",
  discontinued: "Discontinued",
  blocked: "Blocked",
};

/** CAT-13: active sells and buys; discontinued sells out but is not reordered; blocked is off sale. */
export function ProductStatusBadge({ status }: { status: ProductStatus }) {
  if (status === "active")
    return (
      <Badge tone="success">
        <CircleCheck aria-hidden />
        Active
      </Badge>
    );
  if (status === "discontinued")
    return (
      <Badge tone="warning">
        <PackageX aria-hidden />
        Discontinued
      </Badge>
    );
  return (
    <Badge tone="destructive">
      <Ban aria-hidden />
      Blocked
    </Badge>
  );
}

export function ProductThumb({
  url,
  size = "md",
}: {
  url: string | null | undefined;
  size?: "md" | "lg";
}) {
  const box = size === "lg" ? "size-14" : "size-10";
  const pixels = size === "lg" ? 56 : 40;
  return (
    <span
      className={`grid ${box} shrink-0 place-content-center overflow-hidden rounded-md border bg-muted/40`}
    >
      {url ? (
        <Image
          src={url}
          alt=""
          width={pixels}
          height={pixels}
          unoptimized
          className={`${box} object-cover`}
        />
      ) : (
        <Package className="size-4 text-muted-foreground" aria-hidden />
      )}
    </span>
  );
}

function Price({ product }: { product: ProductListItemDto }) {
  const variant = product.defaultVariant;
  if (!variant) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-col items-end">
      <Money value={paisa(variant.pricePaisa)} className="font-medium" />
      {variant.mrpPaisa !== null && variant.mrpPaisa !== variant.pricePaisa ? (
        <span className="text-xs text-muted-foreground">
          MRP <Money value={paisa(variant.mrpPaisa)} />
        </span>
      ) : null}
    </span>
  );
}

/** Short names of the restricted classes for list badges (CAT-20). */
const RESTRICTED_SHORT: Readonly<Record<RestrictedClass, string>> = {
  tobacco: "Tobacco",
  infant_formula: "Infant formula",
  banned_packaging: "Banned packaging",
};

/** CAT-23 (D-190): the item may not go by courier from this branch, and why. */
function CourierBadge({ reasons }: { reasons: ProductListItemDto["courierBlockedBy"] }) {
  if (!reasons || reasons.length === 0) return null;
  return <Badge tone="info">Not by courier: {reasonsText(reasons)}</Badge>;
}

const columns: ColumnDef<ProductListItemDto>[] = [
  {
    id: "name",
    header: "Product",
    cell: ({ row }) => (
      <div className="flex min-w-0 items-center gap-3">
        <ProductThumb url={row.original.image?.url} />
        <div className="flex min-w-0 flex-col">
          <span className="flex flex-wrap items-center gap-1.5">
            <Link href={`/products/${row.original.id}`} className="font-medium hover:underline">
              {row.original.name}
            </Link>
            {row.original.restrictedClass ? (
              <Badge tone="warning">{RESTRICTED_SHORT[row.original.restrictedClass]}</Badge>
            ) : null}
            <CourierBadge reasons={row.original.courierBlockedBy} />
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {row.original.defaultVariant ? (
              <span className="font-mono">{row.original.defaultVariant.sku}</span>
            ) : null}
            {row.original.variantCount > 1 ? ` · ${row.original.variantCount} variants` : ""}
            {row.original.brand ? ` · ${row.original.brand.name}` : ""}
          </span>
        </div>
      </div>
    ),
    meta: { label: "Product", sortField: "name", csv: (product) => product.name },
  },
  {
    id: "sku",
    header: "SKU",
    cell: ({ row }) => <span className="font-mono">{row.original.defaultVariant?.sku ?? "—"}</span>,
    meta: { label: "SKU", lowPriority: true, csv: (product) => product.defaultVariant?.sku ?? "" },
  },
  {
    id: "barcode",
    header: "Barcode",
    cell: ({ row }) => (
      <span className="font-mono">{row.original.defaultVariant?.barcode ?? "—"}</span>
    ),
    meta: {
      label: "Barcode",
      lowPriority: true,
      csv: (product) => product.defaultVariant?.barcode ?? "",
    },
  },
  {
    id: "category",
    header: "Category",
    cell: ({ row }) => (
      <span className="text-muted-foreground">
        {row.original.category.path.length > 0
          ? row.original.category.path.join(" › ")
          : row.original.category.name}
      </span>
    ),
    meta: {
      label: "Category",
      lowPriority: true,
      csv: (product) => product.category.path.join(" > ") || product.category.name,
    },
  },
  {
    id: "brand",
    header: "Brand",
    cell: ({ row }) => row.original.brand?.name ?? "—",
    meta: { label: "Brand", lowPriority: true, csv: (product) => product.brand?.name ?? "" },
  },
  {
    id: "vat",
    header: "VAT",
    cell: ({ row }) => (row.original.vatExempt ? "Exempt" : formatPercent(row.original.vatRateBp)),
    meta: {
      label: "VAT",
      align: "right",
      lowPriority: true,
      csv: (product) => (product.vatExempt ? "Exempt" : formatPercent(product.vatRateBp)),
    },
  },
  {
    id: "price",
    header: "Price",
    cell: ({ row }) => <Price product={row.original} />,
    meta: {
      label: "Price",
      align: "right",
      // Exact integer paisa, so a spreadsheet never rounds it.
      csv: (product) => product.defaultVariant?.pricePaisa ?? "",
    },
  },
  {
    id: "status",
    header: "Status",
    cell: ({ row }) => (
      <span className="flex flex-wrap gap-1">
        <ProductStatusBadge status={row.original.status} />
        {row.original.isOnline ? (
          <Badge tone="info">
            <Globe aria-hidden />
            Online
          </Badge>
        ) : null}
      </span>
    ),
    meta: { label: "Status", csv: (product) => PRODUCT_STATUS_SHORT[product.status] },
  },
];

const HIDDEN_BY_DEFAULT = { sku: false, barcode: false, brand: false, vat: false };

/** CAT-02, CAT-13, CAT-14: every product, with filters, saved views, export and bulk status. */
export function ProductsList() {
  const router = useRouter();
  const { can } = useSession();
  const categories = useAllCategories("all");
  const brands = useAllBrands("all");
  const mutation = useProductMutation();
  const screen = useListScreen<ProductListItemDto>({
    screen: "catalog.products",
    path: "/products",
    queryKey: queryKeys.products,
    sort: "name",
    filters: { status: "all", categoryId: "", brandId: "", saleType: "", isOnline: "" },
  });
  const { state, update } = screen;
  const canUpdate = can("product.update");

  const addButton = can("product.create") ? (
    <Button asChild>
      <Link href="/products/new">
        <Plus aria-hidden />
        Add product
      </Link>
    </Button>
  ) : undefined;

  const setStatus = (product: ProductListItemDto, status: ProductStatus, reason: string) =>
    mutation.mutateAsync({
      method: "post",
      path: `/products/${product.id}/status`,
      body: { status, reason },
    });

  return (
    <>
      <PageHeader
        title="Products"
        description="Everything you sell, with its variants, barcodes and prices."
        primaryAction={addButton}
        actions={
          can("product.price.update") || can("product.update")
            ? [
                {
                  label: "Bulk edit",
                  icon: Grid3x3,
                  onSelect: () => router.push("/products/bulk-edit"),
                },
              ]
            : []
        }
      />
      <DataTable
        {...screen.tableProps}
        hiddenColumns={{ ...HIDDEN_BY_DEFAULT, ...screen.tableProps.hiddenColumns }}
        columns={columns}
        getRowId={(product) => product.id}
        onOpen={(product) => router.push(`/products/${product.id}`)}
        caption="Products"
        exportName="products"
        toolbar={
          <FilterBar
            search={{
              value: state.q,
              onChange: (q) => update({ q }),
              placeholder: "Search name, SKU or barcode",
            }}
            filters={[
              {
                key: "status",
                label: "Status",
                value: state.filters.status ?? "all",
                options: [
                  { value: "all", label: "Any status" },
                  ...PRODUCT_STATUSES.map((status) => ({
                    value: status,
                    label: PRODUCT_STATUS_SHORT[status],
                  })),
                ],
                onChange: (status) => update({ status }),
              },
              {
                key: "categoryId",
                label: "Category",
                value: state.filters.categoryId ?? "",
                options: [
                  { value: "", label: "All categories" },
                  ...categoryOptions(categories.data ?? []),
                ],
                onChange: (categoryId) => update({ categoryId }),
              },
              {
                key: "brandId",
                label: "Brand",
                value: state.filters.brandId ?? "",
                options: [
                  { value: "", label: "All brands" },
                  ...(brands.data ?? []).map((brand) => ({ value: brand.id, label: brand.name })),
                ],
                onChange: (brandId) => update({ brandId }),
              },
              {
                key: "saleType",
                label: "Sold",
                value: state.filters.saleType ?? "",
                options: [
                  { value: "", label: "Sold any way" },
                  ...SALE_TYPES.map((type) => ({ value: type, label: SALE_TYPE_LABELS[type] })),
                ],
                onChange: (saleType) => update({ saleType }),
              },
              {
                key: "isOnline",
                label: "Online",
                value: state.filters.isOnline ?? "",
                options: [
                  { value: "", label: "Online or not" },
                  { value: "true", label: "Sold online" },
                  { value: "false", label: "Shop only" },
                ],
                onChange: (isOnline) => update({ isOnline }),
              },
            ]}
            activeCount={screen.activeCount}
            onClear={screen.clearFilters}
            extra={screen.savedViews}
          />
        }
        renderCard={(product) => (
          <div className="flex items-start gap-3">
            <ProductThumb url={product.image?.url} size="lg" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 font-medium">{product.name}</span>
                {product.defaultVariant ? (
                  <Money value={paisa(product.defaultVariant.pricePaisa)} className="font-medium" />
                ) : null}
              </div>
              <span className="text-xs text-muted-foreground">
                {product.defaultVariant ? (
                  <span className="font-mono">{product.defaultVariant.sku}</span>
                ) : null}
                {product.variantCount > 1 ? ` · ${product.variantCount} variants` : ""}
                {` · ${product.category.name}`}
              </span>
              <span className="flex flex-wrap gap-1.5">
                <ProductStatusBadge status={product.status} />
                <CourierBadge reasons={product.courierBlockedBy} />
              </span>
            </div>
          </div>
        )}
        empty={
          screen.filtered ? (
            <EmptyState
              icon={Package}
              title="No products match"
              description="Try another search or clear the filters."
              action={
                <Button variant="outline" onClick={screen.clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Package}
              title="No products yet"
              description="Add your first product, or set up categories and units first."
              action={addButton}
            />
          )
        }
        bulkActions={
          canUpdate
            ? [
                {
                  label: "Block from sale",
                  icon: Ban,
                  destructive: true,
                  requireReason: true,
                  appliesTo: (product) => product.status !== "blocked",
                  describe: (product) => product.name,
                  run: (product, reason) => setStatus(product, "blocked", reason ?? ""),
                },
                {
                  label: "Discontinue",
                  icon: PackageX,
                  requireReason: true,
                  appliesTo: (product) => product.status === "active",
                  describe: (product) => product.name,
                  run: (product, reason) => setStatus(product, "discontinued", reason ?? ""),
                },
                {
                  label: "Make active",
                  icon: CircleCheck,
                  requireReason: true,
                  appliesTo: (product) => product.status !== "active",
                  describe: (product) => product.name,
                  run: (product, reason) => setStatus(product, "active", reason ?? ""),
                },
              ]
            : undefined
        }
      />
    </>
  );
}
