import type {
  LineVariantDto,
  RequisitionDto,
  RequisitionStatus,
  RfqComparisonDto,
  RfqStatus,
  SupplierPriceListStatus,
  SupplierRefDto,
} from "@supershop/shared";
import type { Status } from "@/components/status-badge";

export const REQUISITION_STATUS: Readonly<
  Record<RequisitionStatus, { status: Status; label: string }>
> = {
  draft: { status: "draft", label: "Draft" },
  submitted: { status: "pending", label: "Waiting for approval" },
  approved: { status: "approved", label: "Approved" },
  rejected: { status: "rejected", label: "Rejected" },
  ordered: { status: "completed", label: "Ordered" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

export const RFQ_STATUS: Readonly<Record<RfqStatus, { status: Status; label: string }>> = {
  draft: { status: "draft", label: "Draft" },
  sent: { status: "pending", label: "Out for quotes" },
  closed: { status: "approved", label: "Quotes closed" },
  awarded: { status: "completed", label: "Awarded" },
  cancelled: { status: "cancelled", label: "Cancelled" },
};

export const PRICE_LIST_STATUS: Readonly<
  Record<SupplierPriceListStatus, { status: Status; label: string }>
> = {
  draft: { status: "draft", label: "Draft" },
  submitted: { status: "pending", label: "Waiting for approval" },
  approved: { status: "approved", label: "Approved" },
  rejected: { status: "rejected", label: "Rejected" },
};

/** One product to order across the chosen requisitions: approved, not yet on a PO. */
export interface ConsolidationRow {
  readonly variant: LineVariantDto;
  readonly qtyMilli: number;
  readonly preferredSupplier: SupplierRefDto | null;
  readonly requisitionCount: number;
}

/** SRM-01: the approved, unordered lines of these requisitions, added up per product. */
export function consolidationRows(
  requisitions: readonly Pick<RequisitionDto, "id" | "lines">[],
): ConsolidationRow[] {
  const rows = new Map<
    string,
    {
      variant: LineVariantDto;
      qtyMilli: number;
      supplier: SupplierRefDto | null;
      from: Set<string>;
    }
  >();
  for (const requisition of requisitions) {
    for (const line of requisition.lines) {
      if (!line.approvedMilli || line.purchaseOrder) continue;
      const row = rows.get(line.variant.id) ?? {
        variant: line.variant,
        qtyMilli: 0,
        supplier: line.preferredSupplier,
        from: new Set<string>(),
      };
      row.qtyMilli += line.approvedMilli;
      row.from.add(requisition.id);
      rows.set(line.variant.id, row);
    }
  }
  return [...rows.values()].map((row) => ({
    variant: row.variant,
    qtyMilli: row.qtyMilli,
    preferredSupplier: row.supplier,
    requisitionCount: row.from.size,
  }));
}

export interface ConsolidationChoice {
  readonly supplierId: string;
  /** Empty: the supplier's approved price list in force, else its last cost. */
  readonly costPaisa: number | null;
}

/** The body of `POST /requisitions/consolidate`; a product with no supplier is a problem. */
export function consolidateBody(
  requisitionIds: readonly string[],
  rows: readonly ConsolidationRow[],
  choices: Readonly<Record<string, ConsolidationChoice>>,
  expectedDate: string,
):
  | {
      requisitionIds: string[];
      suppliers: { variantId: string; supplierId: string }[];
      costs: { supplierId: string; variantId: string; costPaisa: number }[];
      expectedDate: string | null;
    }
  | { missing: string[] } {
  const missing = rows
    .filter((row) => !(choices[row.variant.id]?.supplierId || row.preferredSupplier))
    .map((row) => row.variant.id);
  if (missing.length > 0) return { missing };
  const supplierOf = (row: ConsolidationRow) =>
    choices[row.variant.id]?.supplierId || row.preferredSupplier?.id || "";
  return {
    requisitionIds: [...requisitionIds],
    suppliers: rows.map((row) => ({ variantId: row.variant.id, supplierId: supplierOf(row) })),
    costs: rows.flatMap((row) => {
      const cost = choices[row.variant.id]?.costPaisa;
      return cost === null || cost === undefined
        ? []
        : [{ supplierId: supplierOf(row), variantId: row.variant.id, costPaisa: cost }];
    }),
    expectedDate: expectedDate || null,
  };
}

/** SRM-02: each line awarded by default to its cheapest quote (the comparison's order). */
export function defaultAward(comparison: Pick<RfqComparisonDto, "lines">): Record<string, string> {
  return Object.fromEntries(
    comparison.lines.flatMap((line) => {
      const best = line.quotes.find((quote) => quote.isLowest) ?? line.quotes[0];
      return best ? [[line.rfqItemId, best.supplier.id]] : [];
    }),
  );
}

/** "+5.0 %" / "−2.5 %" / "new" for a price-list line's change against the cost before it. */
export function changeText(changeBp: number | null): string {
  if (changeBp === null) return "new";
  if (changeBp === 0) return "no change";
  const sign = changeBp > 0 ? "+" : "−";
  const abs = Math.abs(changeBp);
  return `${sign}${Math.floor(abs / 100)}.${String(Math.floor((abs % 100) / 10))} %`;
}
