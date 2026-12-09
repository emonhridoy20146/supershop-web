"use client";

import { paisa, PRODUCT_STATUS_LABELS } from "@supershop/shared";
import { Tags } from "lucide-react";
import { useState } from "react";
import { DocumentPage } from "@/components/document-page";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/features/auth/session";
import { formatPercent } from "@/lib/format";
import { useProduct } from "./api";
import { reasonsText } from "./courier-model";
import { BundleTab, QuantityPricesTab } from "./product-extras";
import { ProductForm } from "./product-form";
import { BranchesTab, ImagesTab, PricesTab } from "./product-tabs";
import { StatusDialog, VariantsTab } from "./product-variants";
import { ProductStatusBadge, ProductThumb } from "./product-parts";

const crumbs = [{ label: "Products", href: "/products" }];

/** CAT-02…08, 13, 16, PRC-01, 02: one product — variants, details, pictures, branches, prices. */
export function ProductPage({ id }: { id: string }) {
  const product = useProduct(id);
  const { can } = useSession();
  const [changingStatus, setChangingStatus] = useState(false);
  const canEdit = can("product.update");

  if (product.isPending || product.isError) {
    return (
      <>
        <PageHeader title="Product" breadcrumbs={crumbs} />
        {product.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={product.error} onRetry={() => void product.refetch()} />
        )}
      </>
    );
  }
  const data = product.data;
  const main = data.variants.find((variant) => variant.isDefault) ?? data.variants[0];
  const image = [...data.images].sort((left, right) => left.sortOrder - right.sortOrder)[0];

  return (
    <>
      <DocumentPage
        title={
          <span className="flex items-center gap-3">
            <ProductThumb url={image?.url} size="lg" />
            <span className="min-w-0">{data.name}</span>
          </span>
        }
        breadcrumbs={[...crumbs, { label: main?.sku ?? data.name }]}
        status={
          <span className="flex flex-wrap items-center gap-2">
            <ProductStatusBadge status={data.status} />
            {(data.courierBlockedBy ?? []).length > 0 ? (
              <Badge
                tone="warning"
                title={`Not by courier: ${reasonsText(data.courierBlockedBy ?? [])}`}
              >
                Not by courier
              </Badge>
            ) : null}
          </span>
        }
        facts={[
          {
            label: "Category",
            value:
              data.category.path.length > 0 ? data.category.path.join(" › ") : data.category.name,
          },
          ...(main ? [{ label: "Price", value: <Money value={paisa(main.pricePaisa)} /> }] : []),
          { label: "VAT", value: data.vatExempt ? "Exempt" : formatPercent(data.vatRateBp) },
          { label: "Unit", value: data.baseUnit.code },
        ]}
        actions={
          canEdit
            ? [{ label: "Change status", icon: Tags, onSelect: () => setChangingStatus(true) }]
            : []
        }
        tabs={[
          {
            value: "variants",
            label: "Variants",
            content: (
              <div className="flex flex-col gap-3">
                {data.status === "active" ? null : (
                  <Alert
                    tone={data.status === "blocked" ? "destructive" : "warning"}
                    title={PRODUCT_STATUS_LABELS[data.status]}
                  >
                    {data.statusReason}
                  </Alert>
                )}
                <VariantsTab product={data} canEdit={canEdit} />
              </div>
            ),
          },
          {
            value: "details",
            label: "Details",
            content: <ProductForm key={data.updatedAt} product={data} />,
          },
          {
            value: "images",
            label: "Pictures",
            content: <ImagesTab product={data} canEdit={canEdit} />,
          },
          {
            value: "branches",
            label: "Branches",
            content: <BranchesTab product={data} canEdit={canEdit} />,
          },
          { value: "prices", label: "Prices", content: <PricesTab product={data} /> },
          {
            value: "quantity-prices",
            label: "Quantity prices",
            content: <QuantityPricesTab product={data} />,
          },
          { value: "bundle", label: "Bundle", content: <BundleTab product={data} /> },
        ]}
        timeline={{ entityType: "product", entityId: data.id }}
      />
      {changingStatus ? (
        <StatusDialog
          title={`Change the status of ${data.name}`}
          current={data.status}
          path={`/products/${data.id}/status`}
          productId={data.id}
          onClose={() => setChangingStatus(false)}
        />
      ) : null}
    </>
  );
}
