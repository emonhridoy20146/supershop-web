import type { LineVariantDto } from "@supershop/shared";

/** "Product · Variant", or just the product when the variant adds nothing. */
export function itemName(variant: Pick<LineVariantDto, "productName" | "name">): string {
  return variant.name && variant.name !== variant.productName
    ? `${variant.productName} · ${variant.name}`
    : variant.productName;
}
