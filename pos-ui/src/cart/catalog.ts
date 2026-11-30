import {
  barcodeLookupKeys,
  normalizeScannedCode,
  parseGs1,
  parseScaleBarcode,
  qtyFromLabelPrice,
  type PosCatalogDto,
  type PosCatalogItemDto,
  type ScaleBarcodeFormat,
} from "@supershop/shared";

/** The branch catalog indexed for the counter: by variant, barcode and SKU, and searchable. */
export interface CatalogIndex {
  readonly version: string;
  readonly items: readonly PosCatalogItemDto[];
  readonly byVariant: ReadonlyMap<string, PosCatalogItemDto>;
  readonly byBarcode: ReadonlyMap<string, { item: PosCatalogItemDto; packQtyMilli: number }>;
  readonly bySku: ReadonlyMap<string, PosCatalogItemDto>;
  /** Lower-cased "name sku barcodes" per variant, for search. */
  readonly haystack: ReadonlyMap<string, string>;
}

export function indexCatalog(catalog: Pick<PosCatalogDto, "version" | "items">): CatalogIndex {
  const byVariant = new Map<string, PosCatalogItemDto>();
  const byBarcode = new Map<string, { item: PosCatalogItemDto; packQtyMilli: number }>();
  const bySku = new Map<string, PosCatalogItemDto>();
  const haystack = new Map<string, string>();
  for (const item of catalog.items) {
    byVariant.set(item.variantId, item);
    bySku.set(item.sku.toUpperCase(), item);
    for (const barcode of item.barcodes) {
      if (!byBarcode.has(barcode.code))
        byBarcode.set(barcode.code, { item, packQtyMilli: barcode.packQtyMilli });
    }
    haystack.set(
      item.variantId,
      [item.name, item.sku, ...item.barcodes.map((barcode) => barcode.code)]
        .join(" ")
        .toLowerCase(),
    );
  }
  return { version: catalog.version, items: catalog.items, byVariant, byBarcode, bySku, haystack };
}

/** Items whose name, SKU or barcode contain every word typed; exact SKU matches first. */
export function searchCatalog(index: CatalogIndex, query: string, limit = 30): PosCatalogItemDto[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const exact = index.bySku.get(query.trim().toUpperCase());
  const found: PosCatalogItemDto[] = exact ? [exact] : [];
  for (const item of index.items) {
    if (found.length >= limit) break;
    if (item === exact) continue;
    const text = index.haystack.get(item.variantId) ?? "";
    if (words.every((word) => text.includes(word))) found.push(item);
  }
  return found;
}

/** Scale labels (CAT-06): their formats and the SKU behind each five-digit scale code. */
export interface ScaleSetup {
  readonly formats: readonly ScaleBarcodeFormat[];
  readonly variantByScaleCode: ReadonlyMap<string, string>;
}

export type ScanResult =
  | {
      readonly kind: "item";
      readonly item: PosCatalogItemDto;
      readonly qtyMilli: number;
      /** Set for a price-embedded scale label: the line costs exactly this. */
      readonly labelPricePaisa: number | null;
      /** A GS1 code's expiry date (CAT-24), to stop an expired pack at the counter. */
      readonly expiryDate?: string | null;
    }
  | { readonly kind: "unknown"; readonly code: string };

/** The unit price a label's quantity is worked out from (branch, else zone, else base). */
function shelfPrice(item: PosCatalogItemDto): number {
  return item.branchPricePaisa ?? item.zonePricePaisa ?? item.basePricePaisa;
}

/**
 * What a scan adds (POS-01): a barcode (a pack barcode adds its pack quantity), a scale label
 * (weight or price embedded), or a SKU typed into the box.
 */
export function resolveScan(index: CatalogIndex, raw: string, scale?: ScaleSetup): ScanResult {
  const code = normalizeScannedCode(raw);
  if (code === "") return { kind: "unknown", code };
  for (const key of barcodeLookupKeys(code)) {
    const hit = index.byBarcode.get(key);
    if (hit)
      return { kind: "item", item: hit.item, qtyMilli: hit.packQtyMilli, labelPricePaisa: null };
  }
  // CAT-24: a GS1 DataMatrix / QR / GS1-128 element string or a Digital Link URL.
  // Plain barcodes were tried above; GS1 data starts with "(", with AI 01 followed by more data,
  // is a Digital Link URL, or carries the GS separator.
  const looksGs1 = /^\(|^01\d{14}\d|^https?:\/\//i.test(code) || code.includes("\u001d");
  const gs1 = looksGs1 ? parseGs1(code) : null;
  if (gs1?.gtin) {
    for (const key of barcodeLookupKeys(gs1.gtin.replace(/^0(?=\d{13}$)/, ""))) {
      const hit = index.byBarcode.get(key);
      if (!hit) continue;
      const expiryDate = gs1.expiryDate ?? gs1.bestBeforeDate ?? null;
      if (gs1.pricePaisa !== null && gs1.pricePaisa > 0 && shelfPrice(hit.item) > 0)
        return {
          kind: "item",
          item: hit.item,
          qtyMilli: Math.max(1, qtyFromLabelPrice(gs1.pricePaisa, shelfPrice(hit.item))),
          labelPricePaisa: gs1.pricePaisa,
          expiryDate,
        };
      const qtyMilli =
        gs1.netWeightMilli !== null && gs1.netWeightMilli > 0
          ? gs1.netWeightMilli
          : gs1.count !== null && gs1.count > 0
            ? gs1.count * hit.packQtyMilli
            : hit.packQtyMilli;
      return { kind: "item", item: hit.item, qtyMilli, labelPricePaisa: null, expiryDate };
    }
  }
  if (scale && scale.formats.length > 0) {
    const label = parseScaleBarcode(code, scale.formats);
    const variantId = label ? scale.variantByScaleCode.get(label.scaleCode) : undefined;
    const item = variantId ? index.byVariant.get(variantId) : undefined;
    if (label && item) {
      if (label.qtyMilli !== null && label.qtyMilli > 0)
        return { kind: "item", item, qtyMilli: label.qtyMilli, labelPricePaisa: null };
      if (label.pricePaisa !== null && label.pricePaisa > 0 && shelfPrice(item) > 0)
        return {
          kind: "item",
          item,
          qtyMilli: Math.max(1, qtyFromLabelPrice(label.pricePaisa, shelfPrice(item))),
          labelPricePaisa: label.pricePaisa,
        };
    }
  }
  const bySku = index.bySku.get(code.toUpperCase());
  if (bySku) return { kind: "item", item: bySku, qtyMilli: 1000, labelPricePaisa: null };
  return { kind: "unknown", code };
}

/** Whether the item is sold in parts of a unit (weighed or measured). */
export function sellsInFractions(item: Pick<PosCatalogItemDto, "saleType">): boolean {
  return item.saleType !== "piece";
}
