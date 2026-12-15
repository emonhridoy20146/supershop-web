import {
  formatBDT,
  formatQty,
  groupLakh,
  formatTakaPlain,
  milliQty,
  paisa,
  type MilliQty,
  type ReportCell,
  type ReportColumnKind,
  type ReportRowDto,
  formatSignedPercentBp,
} from "@supershop/shared";
import { formatDate, formatDateTime } from "@/lib/format";

/** A quantity on screen, grouped like money: "4,489.100", "1,20,000" (D-278). CSV and inputs
 * keep formatQty's plain form. */
export function formatQtyGrouped(qty: MilliQty): string {
  const [whole = "0", fraction] = formatQty(qty).split(".");
  const sign = whole.startsWith("-") ? "-" : "";
  const grouped = sign + groupLakh(Math.abs(Number(whole)));
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

/** Numbers line up on the right; words and dates on the left. */
export function isNumericKind(kind: ReportColumnKind): boolean {
  return kind === "money" || kind === "qty" || kind === "int" || kind === "percent_bp";
}

/** A cell as the screen shows it (money in ৳, quantity in units, rates in %). */
export function formatCell(kind: ReportColumnKind, value: ReportCell): string {
  if (value === null || value === "") return "—";
  if (typeof value === "string" && kind === "text") {
    // A day written as text (a "by day" grouping) reads like every other date on screen.
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : value;
  }
  switch (kind) {
    case "money":
      return formatBDT(paisa(Number(value)));
    case "qty":
      return formatQtyGrouped(milliQty(Number(value)));
    case "int":
      return Number(value).toLocaleString("en-US");
    case "percent_bp": {
      const bp = Number(value);
      return `${formatSignedPercentBp(bp)}%`;
    }
    case "date":
      return formatDate(String(value));
    case "datetime":
      return formatDateTime(String(value));
    default:
      return String(value);
  }
}

/** A cell as the CSV holds it: plain numbers a spreadsheet can add up, ISO dates. */
export function csvCell(kind: ReportColumnKind, value: ReportCell): string | number {
  if (value === null) return "";
  switch (kind) {
    case "money":
      return formatTakaPlain(paisa(Number(value)));
    case "qty":
      return formatQty(milliQty(Number(value)));
    case "percent_bp": {
      const bp = Number(value);
      return formatSignedPercentBp(bp);
    }
    default:
      return value;
  }
}

/** Sorts nulls last; numbers by value, text by the English collation. */
export function compareCells(a: ReportCell, b: ReportCell): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "en", { numeric: true });
}

/** Where a row's first column leads: the record behind it, or a narrower report. */
export function linkHref(link: ReportRowDto["link"], query: string = ""): string | null {
  if (!link) return null;
  switch (link.type) {
    case "sale":
      return `/sales/${link.id}`;
    case "sale_return":
      return `/sales/returns/${link.id}`;
    case "goods_receipt":
      return `/purchasing/receipts/${link.id}`;
    case "journal_entry":
      return `/accounting/journals/${link.id}`;
    case "shift":
      return `/shifts/${link.id}`;
    case "user":
      return `/settings/users/${link.id}`;
    case "variant":
      return `/inventory/stock/${link.id}`;
    case "branch":
      return `/settings/branches/${link.id}`;
    case "promotion":
      return `/promotions/${link.id}`;
    case "customer":
      return `/customers/${link.id}`;
    case "supplier":
      return `/suppliers/${link.id}`;
    case "account":
      // An account opens its general ledger for the same period and branch.
      return `/reports/general_ledger?account=${link.id}${query ? `&${query}` : ""}`;
    default:
      return null;
  }
}

const GROUP_BY_LABELS: Readonly<Record<string, string>> = {
  day: "By day",
  hour: "By hour of the day",
  branch: "By branch",
  terminal: "By counter",
  cashier: "By cashier",
  customer: "By customer",
  product: "By product",
  category: "By category",
  brand: "By brand",
  supplier: "By supplier",
  month: "By month",
  cost_centre: "By cost centre (departments)",
  none: "Whole period",
};

export function groupByLabel(value: string): string {
  return GROUP_BY_LABELS[value] ?? value;
}
