import {
  formatQty,
  milliQty,
  parseQty,
  WHATSAPP_MESSAGE_TYPE_LABELS,
  WHATSAPP_TEXT_MAX,
  type WhatsappConversationDto,
  type WhatsappMessageDto,
  type WhatsappOrderSuggestionDto,
} from "@supershop/shared";
import { MESSAGE_STATUS_LABELS } from "@/features/messaging/model";

/**
 * ONL-26 (D-208): the agent console's WhatsApp inbox — what a conversation shows in the queue,
 * whether free text may be sent, and the order lines the agent confirms from the messages.
 */

const MICRO_DIGITS = 6;
const MICRO = 1_000_000;
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
/** One unit when the customer typed no quantity. */
const ONE_UNIT_MILLI = 1000;

/** "Rahim (01712345678)", or the number alone when WhatsApp gave no name. */
export function conversationTitle(
  conversation: Pick<WhatsappConversationDto, "customer" | "profileName" | "phone">,
): string {
  const name = conversation.customer?.name ?? conversation.profileName;
  return name ? `${name} (${conversation.phone})` : conversation.phone;
}

/** The queue's one-line preview of the newest message. */
export function lastMessageText(
  conversation: Pick<WhatsappConversationDto, "lastMessage">,
): string {
  const last = conversation.lastMessage;
  if (!last) return "No messages yet";
  const body = last.text?.trim() ? last.text.trim() : WHATSAPP_MESSAGE_TYPE_LABELS[last.type];
  return last.direction === "out" ? `You: ${body}` : body;
}

/** How long free text can still be sent: "5 h 20 min left", or why it cannot. */
export function replyWindowText(
  conversation: Pick<WhatsappConversationDto, "replyWindowEndsAt" | "replyWindowOpen">,
  now: Date,
): string {
  if (!conversation.replyWindowEndsAt) return "The customer has not written yet";
  if (!conversation.replyWindowOpen) return "Over 24 hours since their last message";
  const minutes = Math.max(
    0,
    Math.floor(
      (new Date(conversation.replyWindowEndsAt).getTime() - now.getTime()) / MS_PER_MINUTE,
    ),
  );
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  return hours > 0 ? `${hours} h ${rest} min left to reply` : `${rest} min left to reply`;
}

export function replyProblem(text: string): string | undefined {
  if (text.trim() === "") return "Type a reply";
  if (text.length > WHATSAPP_TEXT_MAX) return `At most ${WHATSAPP_TEXT_MAX} characters`;
  return undefined;
}

/** A coordinate in millionths of a degree as text, "24.848100", with integers only. */
function micro(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  return `${sign}${Math.trunc(abs / MICRO)}.${String(abs % MICRO).padStart(MICRO_DIGITS, "0")}`;
}

/** The customer's shared location on Google Maps. */
export function locationUrl(location: NonNullable<WhatsappMessageDto["location"]>): string {
  return `https://www.google.com/maps/search/?api=1&query=${micro(location.latE6)},${micro(location.lngE6)}`;
}

/** One line of the customer's message, with the product and quantity the agent settles on. */
export interface OrderPick {
  readonly text: string;
  /** "" while the agent has not chosen a product (or leaves the line out). */
  readonly variantId: string;
  readonly qty: string;
}

/** The parser's best guess per line: its first match and the quantity it read (else 1). */
export function picksFrom(suggestion: WhatsappOrderSuggestionDto): OrderPick[] {
  return suggestion.lines.map((line) => ({
    text: line.text,
    variantId: line.matches[0]?.variantId ?? "",
    qty: formatQty(milliQty(line.qtyMilli ?? ONE_UNIT_MILLI)),
  }));
}

function parsed(text: string): number | null {
  try {
    const qty = parseQty(text);
    return qty > 0 ? qty : null;
  } catch {
    return null;
  }
}

/** Problems keyed by line index, for the lines that have a product chosen. */
export function pickProblems(picks: readonly OrderPick[]): Record<number, string> {
  return Object.fromEntries(
    picks.flatMap((pick, index): [number, string][] =>
      pick.variantId && parsed(pick.qty) === null ? [[index, "Enter a quantity"]] : [],
    ),
  );
}

/** A chosen line as it travels to the order form: variant, quantity and SKU. */
export interface PrefillLine {
  readonly variantId: string;
  readonly qtyMilli: number;
  readonly sku: string;
}

/** The chosen lines with a valid quantity, once per product (quantities added up). */
export function chosenLines(
  picks: readonly OrderPick[],
  skuOf: (variantId: string) => string | undefined,
): PrefillLine[] {
  const byVariant = new Map<string, PrefillLine>();
  picks.forEach((pick) => {
    const qty = parsed(pick.qty);
    const sku = pick.variantId ? skuOf(pick.variantId) : undefined;
    if (!pick.variantId || qty === null || sku === undefined) return;
    const before = byVariant.get(pick.variantId);
    byVariant.set(pick.variantId, {
      variantId: pick.variantId,
      qtyMilli: (before?.qtyMilli ?? 0) + qty,
      sku,
    });
  });
  return [...byVariant.values()];
}

const LINE_SEPARATOR = "~";

/** The phone-order form opened for this conversation, with the chosen lines. */
export function orderFormPath(conversationId: string, lines: readonly PrefillLine[]): string {
  const query = new URLSearchParams({ conversation: conversationId });
  lines.forEach((line) =>
    query.append("line", [line.variantId, line.qtyMilli, line.sku].join(LINE_SEPARATOR)),
  );
  return `/online-orders/new?${query.toString()}`;
}

/** Reads the `line` values back; anything malformed is dropped. */
export function prefillLines(values: readonly string[]): PrefillLine[] {
  return values.flatMap((value) => {
    const [variantId = "", qty = "", ...sku] = value.split(LINE_SEPARATOR);
    const qtyMilli = Number(qty);
    const code = sku.join(LINE_SEPARATOR);
    return variantId && code && Number.isSafeInteger(qtyMilli) && qtyMilli > 0
      ? [{ variantId, qtyMilli, sku: code }]
      : [];
  });
}

/** Outbound delivery status, said plainly. */
export function deliveryText(message: Pick<WhatsappMessageDto, "status" | "error">): string | null {
  if (message.error) return `Not delivered: ${message.error}`;
  const known = Object.entries(MESSAGE_STATUS_LABELS).find(([status]) => status === message.status);
  return known ? known[1] : message.status;
}
