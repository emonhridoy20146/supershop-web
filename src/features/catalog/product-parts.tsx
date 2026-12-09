"use client";

import { type ProductStatus } from "@supershop/shared";
import { Ban, CircleCheck, Package, PackageX } from "lucide-react";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";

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
