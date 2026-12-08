import {
  addPaisa,
  formatQty,
  lineAmount,
  MAX_ORDER_PROBLEM_PHOTOS,
  milliQty,
  paisa,
  parseQty,
  type OrderProblemKind,
  type OrderProblemRemedy,
  type Paisa,
  type ReportOrderProblemBody,
  type StoreOrderDto,
} from "@supershop/shared";
import { formatDateTime } from "@/lib/format";

/**
 * ONL-24 (D-207): the customer's "Report a problem" with a delivered order — which lines can be
 * reported, until when, and the report the form sends.
 */

const NOTE_MAX = 1000;

type OrderItem = StoreOrderDto["items"][number];

/** A line the customer can still report: on the order, with units left inside its window. */
export interface ReportableItem {
  readonly id: string;
  readonly name: string;
  readonly unitPricePaisa: number;
  readonly reportableQtyMilli: number;
  readonly fresh: boolean;
}

export function reportableItems(order: Pick<StoreOrderDto, "status" | "items">): ReportableItem[] {
  if (order.status !== "delivered") return [];
  return order.items.flatMap((item: OrderItem) =>
    item.id && (item.reportableQtyMilli ?? 0) > 0
      ? [
          {
            id: item.id,
            name: item.substitute
              ? `${item.substitute.name} (sent instead of ${item.name})`
              : item.name,
            unitPricePaisa: item.unitPricePaisa,
            reportableQtyMilli: item.reportableQtyMilli ?? 0,
            fresh: item.fresh ?? false,
          },
        ]
      : [],
  );
}

/** Until when a problem can be reported, said plainly; null before delivery. */
export function windowText(
  order: Pick<StoreOrderDto, "status" | "items" | "problemWindow">,
  now: Date,
): string | null {
  const window = order.problemWindow;
  if (order.status !== "delivered" || !window) return null;
  const open = reportableItems(order);
  if (open.length === 0) {
    return now.getTime() > new Date(window.endsAt).getTime()
      ? "The time to report a problem with this order has passed."
      : null;
  }
  const fresh = open.some((item) => item.fresh);
  const until = `Something wrong? Report it by ${formatDateTime(window.endsAt)}`;
  return fresh ? `${until}; fresh items by ${formatDateTime(window.freshEndsAt)}.` : `${until}.`;
}

/** One line of the form: ticked or not, how many units, and what was wrong. */
export interface ReportLine {
  readonly on: boolean;
  readonly qty: string;
  readonly kind: OrderProblemKind | "";
}

export interface ReportForm {
  readonly lines: Readonly<Record<string, ReportLine>>;
  readonly note: string;
  readonly photoIds: readonly string[];
  readonly remedy: OrderProblemRemedy | "";
}

export function emptyReport(items: readonly ReportableItem[], only?: string): ReportForm {
  return {
    lines: Object.fromEntries(
      items.map((item) => [
        item.id,
        { on: item.id === only, qty: formatQty(milliQty(item.reportableQtyMilli)), kind: "" },
      ]),
    ),
    note: "",
    photoIds: [],
    remedy: "",
  };
}

function units(text: string): number | null {
  try {
    const qty = parseQty(text);
    return qty > 0 ? qty : null;
  } catch {
    return null;
  }
}

/** The ticked lines, in the order's order. */
function ticked(form: ReportForm, items: readonly ReportableItem[]) {
  return items.flatMap((item) => {
    const line = form.lines[item.id];
    return line?.on ? [{ item, line }] : [];
  });
}

/** Problems keyed `lines`, `qty-<id>`, `kind-<id>`, `note`, `photos`, `remedy`. */
export function reportProblems(
  form: ReportForm,
  items: readonly ReportableItem[],
): Record<string, string> {
  const chosen = ticked(form, items);
  const problems: Record<string, string> = {};
  if (chosen.length === 0) problems.lines = "Tick the items that had a problem";
  chosen.forEach(({ item, line }) => {
    const qty = units(line.qty);
    if (qty === null) problems[`qty-${item.id}`] = "Enter how many";
    else if (qty > item.reportableQtyMilli)
      problems[`qty-${item.id}`] =
        `At most ${formatQty(milliQty(item.reportableQtyMilli))}, as delivered`;
    if (!line.kind) problems[`kind-${item.id}`] = "Say what was wrong";
  });
  if (!form.note.trim()) problems.note = "Tell us what happened";
  else if (form.note.trim().length > NOTE_MAX) problems.note = `At most ${NOTE_MAX} characters`;
  if (form.photoIds.length > MAX_ORDER_PROBLEM_PHOTOS)
    problems.photos = `At most ${MAX_ORDER_PROBLEM_PHOTOS} photos`;
  if (!form.remedy) problems.remedy = "Choose what you would like";
  return problems;
}

/** What the ticked units cost on the order: a guide, the shop confirms the amount. */
export function reportValue(form: ReportForm, items: readonly ReportableItem[]): Paisa {
  return addPaisa(
    ...ticked(form, items).map(({ item, line }) =>
      lineAmount(paisa(item.unitPricePaisa), milliQty(units(line.qty) ?? 0)),
    ),
  );
}

/** The report as the API takes it; call once `reportProblems` is empty. */
export function reportBody(
  id: string,
  form: ReportForm,
  items: readonly ReportableItem[],
): ReportOrderProblemBody {
  if (!form.remedy) throw new Error("Choose the remedy before sending the report");
  return {
    id,
    lines: ticked(form, items).flatMap(({ item, line }) => {
      const qty = units(line.qty);
      return qty !== null && line.kind ? [{ itemId: item.id, qtyMilli: qty, kind: line.kind }] : [];
    }),
    note: form.note.trim(),
    photoFileIds: [...form.photoIds],
    remedy: form.remedy,
  };
}
