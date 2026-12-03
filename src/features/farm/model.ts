import {
  addPaisa,
  businessDateOf,
  farmLineTotal,
  formatTakaPlain,
  MFS_PROVIDER_LABELS,
  milliQty,
  paisa,
  type FarmBenchmarkDto,
  type FarmCollectionDto,
  type FarmGrade,
  type FarmPayoutDto,
  type MilliQty,
  type Paisa,
} from "@supershop/shared";
import { toCsv } from "@/components/data-table/csv";

/** One line typed at the collection centre. */
export interface DraftLine {
  readonly key: string;
  readonly variant: {
    readonly id: string;
    readonly name: string;
    readonly sku: string;
    readonly unitCode: string;
  } | null;
  readonly grade: FarmGrade;
  readonly qtyMilli: MilliQty | null;
}

export interface PricedLine {
  readonly key: string;
  /** The grade's price per unit today; null when the product has no benchmark today. */
  readonly unitPricePaisa: Paisa | null;
  readonly totalPaisa: Paisa | null;
}

/**
 * PUR-13: what each line pays at today's benchmark — the server computes the same with the same
 * shared functions and is the one that counts.
 */
export function priceLines(
  lines: readonly DraftLine[],
  benchmarks: readonly FarmBenchmarkDto[],
): { lines: PricedLine[]; totalPaisa: Paisa; missing: string[] } {
  const byVariant = new Map(benchmarks.map((row) => [row.variant.id, row]));
  const missing = new Set<string>();
  const priced = lines.map((line) => {
    if (!line.variant) return { key: line.key, unitPricePaisa: null, totalPaisa: null };
    const benchmark = byVariant.get(line.variant.id);
    if (!benchmark) {
      missing.add(line.variant.id);
      return { key: line.key, unitPricePaisa: null, totalPaisa: null };
    }
    const unit = paisa(benchmark.gradePrices[line.grade]);
    return {
      key: line.key,
      unitPricePaisa: unit,
      totalPaisa: line.qtyMilli === null ? null : farmLineTotal(unit, line.qtyMilli),
    };
  });
  return {
    lines: priced,
    totalPaisa: addPaisa(
      paisa(0),
      ...priced.flatMap((line) => (line.totalPaisa === null ? [] : [line.totalPaisa])),
    ),
    missing: [...missing],
  };
}

/** What is wrong with the typed lines; null when they can be sent. */
export function collectionProblem(lines: readonly DraftLine[]): string | null {
  if (lines.length === 0) return "Add the produce received";
  const index = lines.findIndex((line) => !line.variant);
  if (index >= 0) return `Line ${index + 1}: choose the product`;
  const empty = lines.findIndex((line) => line.qtyMilli === null || line.qtyMilli <= 0);
  if (empty >= 0) return `Line ${empty + 1}: enter the quantity`;
  return null;
}

/** Who a payout of these collections pays, and how much each. */
export function payoutGroups(collections: readonly FarmCollectionDto[]): {
  farmers: {
    farmer: FarmCollectionDto["farmer"];
    amountPaisa: Paisa;
    collections: number;
  }[];
  totalPaisa: Paisa;
} {
  const groups = new Map<
    string,
    { farmer: FarmCollectionDto["farmer"]; amountPaisa: Paisa; collections: number }
  >();
  for (const collection of collections) {
    const current = groups.get(collection.farmer.id);
    groups.set(collection.farmer.id, {
      farmer: collection.farmer,
      amountPaisa: addPaisa(current?.amountPaisa ?? paisa(0), paisa(collection.totalPaisa)),
      collections: (current?.collections ?? 0) + 1,
    });
  }
  const farmers = [...groups.values()].sort((a, b) => a.farmer.name.localeCompare(b.farmer.name));
  return {
    farmers,
    totalPaisa: addPaisa(paisa(0), ...farmers.map((entry) => entry.amountPaisa)),
  };
}

/** The bulk-disbursement list for the wallet provider's portal: one row per farmer. */
export function disbursementCsv(payout: FarmPayoutDto): string {
  return toCsv(payout.farmers, [
    { header: "Wallet number", value: (row) => row.wallet.number },
    { header: "Provider", value: (row) => MFS_PROVIDER_LABELS[row.wallet.provider] },
    { header: "Amount", value: (row) => formatTakaPlain(paisa(row.amountPaisa)) },
    { header: "Farmer code", value: (row) => row.farmer.code },
    { header: "Farmer", value: (row) => row.farmer.name },
    { header: "Reference", value: () => payout.reference },
  ]);
}

/** The quantity of a collection line, for display. */
export function lineQty(qtyMilli: number): MilliQty {
  return milliQty(qtyMilli);
}

/** Today's business date (Dhaka), outside components so render stays pure. */
export function farmToday(): string {
  return businessDateOf(new Date());
}
