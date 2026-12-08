import {
  createEdiConnectionBodySchema,
  EDI_DOCUMENT_TYPE_LABELS,
  EDI_DOCUMENT_TYPES,
  EDI_FORMAT_LABELS,
  EDI_MESSAGE_STATUS_LABELS,
  EDI_MESSAGE_STATUSES,
  type EdiConnectionDto,
  type EdiDirection,
  type EdiFormat,
  type EdiMessageDto,
  type EdiMessageStatus,
} from "@supershop/shared";

/**
 * SRM-12 (D-213): supplier EDI — one connection a supplier (orders out, order responses, despatch
 * advice and invoices in), its credentials shown once, and the message log with resend.
 */

export const EDI_PATH = "/purchasing/edi";
export const EDI_MESSAGES_PATH = `${EDI_PATH}/messages`;
export const connectionHref = (id: string) => `${EDI_PATH}/${id}`;
export const messageHref = (id: string) => `${EDI_MESSAGES_PATH}/${id}`;
export const newConnectionHref = (supplierId?: string) =>
  supplierId ? `${EDI_PATH}/new?supplier=${encodeURIComponent(supplierId)}` : `${EDI_PATH}/new`;

export type Tone = "neutral" | "info" | "success" | "warning" | "destructive";

export const MESSAGE_STATUS_TONES: Readonly<Record<EdiMessageStatus, Tone>> = {
  pending: "info",
  delivered: "success",
  failed: "warning",
  gave_up: "destructive",
  acknowledged: "success",
  accepted: "success",
  rejected: "destructive",
};

export const DIRECTION_LABELS: Readonly<Record<EdiDirection, string>> = {
  out: "To the supplier",
  in: "From the supplier",
};

export const FORMAT_OPTIONS = (Object.keys(EDI_FORMAT_LABELS) as EdiFormat[]).map((format) => ({
  value: format,
  label: EDI_FORMAT_LABELS[format],
}));
export const DOCUMENT_TYPE_OPTIONS = EDI_DOCUMENT_TYPES.map((type) => ({
  value: type,
  label: EDI_DOCUMENT_TYPE_LABELS[type],
}));
export const MESSAGE_STATUS_OPTIONS = EDI_MESSAGE_STATUSES.map((status) => ({
  value: status,
  label: EDI_MESSAGE_STATUS_LABELS[status],
}));
export const DIRECTION_OPTIONS = (["out", "in"] as const).map((direction) => ({
  value: direction,
  label: DIRECTION_LABELS[direction],
}));

type Entity = NonNullable<EdiMessageDto["entity"]>;

export const ENTITY_LABELS: Readonly<Record<Entity["type"], string>> = {
  purchase_order: "Purchase order",
  asn: "Shipping notice",
  supplier_invoice: "Supplier invoice",
  goods_receipt: "Goods receipt",
};

const ENTITY_PATHS: Readonly<Record<Entity["type"], string>> = {
  purchase_order: "/purchasing/orders",
  asn: "/purchasing/asns",
  supplier_invoice: "/purchasing/invoices",
  goods_receipt: "/purchasing/receipts",
};

/** Where the document a message created or carries is opened. */
export const entityHref = (entity: Entity) =>
  `${ENTITY_PATHS[entity.type]}/${encodeURIComponent(entity.id)}`;

/** "Purchase order PO-0012", or the type alone before it has a number. */
export const entityText = (entity: Entity) =>
  entity.number ? `${ENTITY_LABELS[entity.type]} ${entity.number}` : ENTITY_LABELS[entity.type];

// Connection form ------------------------------------------------------------------------------

export interface ConnectionForm {
  readonly supplierId: string;
  readonly actingUserId: string;
  readonly format: EdiFormat;
  readonly partnerId: string;
  readonly ourId: string;
  readonly outboundUrl: string;
  readonly sendPrices: boolean;
  /** One address a line (or separated by commas or spaces). */
  readonly allowedIps: string;
}

export const EMPTY_CONNECTION: ConnectionForm = {
  supplierId: "",
  actingUserId: "",
  format: "edifact",
  partnerId: "",
  ourId: "",
  outboundUrl: "",
  sendPrices: true,
  allowedIps: "",
};

/**
 * Address separators: spaces, line breaks and commas.
 * "10.0.0.1, 10.0.0.2\n2001:db8::1" splits into three; "2001:db8::1" stays whole.
 * https://regex101.com/?regex=%5B%5Cs%2C%5D%2B&testString=10.0.0.1%2C%2010.0.0.2
 */
const IP_SEPARATORS = /[\s,]+/u;

/** The addresses typed, blanks dropped, in order. */
export const ipsOf = (text: string): string[] =>
  text.split(IP_SEPARATORS).filter((value) => value !== "");

const orNull = (text: string) => (text.trim() === "" ? null : text.trim());

/** The `POST /edi/connections` body. */
export function connectionBody(id: string, form: ConnectionForm) {
  return {
    id,
    supplierId: form.supplierId,
    actingUserId: form.actingUserId,
    format: form.format,
    partnerId: form.partnerId.trim(),
    ourId: orNull(form.ourId),
    outboundUrl: orNull(form.outboundUrl),
    sendPrices: form.sendPrices,
    allowedIps: ipsOf(form.allowedIps),
  };
}

const REQUIRED: readonly (readonly [keyof ConnectionForm, string])[] = [
  ["supplierId", "Choose the supplier"],
  ["actingUserId", "Choose the portal user the supplier's system acts as"],
  ["partnerId", "Enter the supplier's EDI identifier"],
];

const IDENTIFIER_MAX = 35;
const LINE_OFFSET = 1;
const PLACEHOLDER_ID = "00000000-0000-7000-8000-000000000000";

/** The schema's words for an identifier's characters, a plain limit for its length. */
const identifierMessage = (schemaMessage: string) =>
  schemaMessage.startsWith("Letters") ? schemaMessage : `At most ${IDENTIFIER_MAX} characters`;

/**
 * The form's problems by field, checked with the same schema the API uses. An address list names
 * the first address that is not an IP.
 */
export function connectionProblems(form: ConnectionForm): Record<string, string> {
  const body = connectionBody(PLACEHOLDER_ID, form);
  const missing = Object.fromEntries(
    REQUIRED.filter(([field]) => String(form[field]).trim() === ""),
  ) as Record<string, string>;
  const result = createEdiConnectionBodySchema.safeParse(body);
  if (result.success) return missing;
  return result.error.issues.reduce<Record<string, string>>((problems, issue) => {
    const [field, index] = issue.path;
    if (typeof field !== "string" || problems[field]) return problems;
    if (field === "allowedIps") {
      const position = typeof index === "number" ? index : 0;
      const address = body.allowedIps[position] ?? `Line ${position + LINE_OFFSET}`;
      return { ...problems, allowedIps: `${address} is not an IP address` };
    }
    const identifier = field === "partnerId" || field === "ourId";
    return { ...problems, [field]: identifier ? identifierMessage(issue.message) : issue.message };
  }, missing);
}

/** The edit form filled from a saved connection. */
export function formFromConnection(connection: EdiConnectionDto): ConnectionForm {
  return {
    supplierId: connection.supplier.id,
    actingUserId: connection.actingUser.id,
    format: connection.format,
    partnerId: connection.partnerId,
    ourId: connection.ourId ?? "",
    outboundUrl: connection.outboundUrl ?? "",
    sendPrices: connection.sendPrices,
    allowedIps: connection.allowedIps.join("\n"),
  };
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => b[index] === value);

/** The `PATCH /edi/connections/:id` body: only what changed (empty when nothing did). */
export function connectionPatch(saved: EdiConnectionDto, form: ConnectionForm) {
  const next = connectionBody(saved.id, form);
  const patch: Record<string, unknown> = {};
  if (next.actingUserId !== saved.actingUser.id) patch.actingUserId = next.actingUserId;
  if (next.format !== saved.format) patch.format = next.format;
  if (next.partnerId !== saved.partnerId) patch.partnerId = next.partnerId;
  if (next.ourId !== saved.ourId) patch.ourId = next.ourId;
  if (next.outboundUrl !== saved.outboundUrl) patch.outboundUrl = next.outboundUrl;
  if (next.sendPrices !== saved.sendPrices) patch.sendPrices = next.sendPrices;
  if (!sameList(next.allowedIps, saved.allowedIps)) patch.allowedIps = next.allowedIps;
  return patch;
}

// Reading a connection --------------------------------------------------------------------------

/** "Pushed to edi.acme.com" or "The supplier collects them". */
export function modeText(connection: Pick<EdiConnectionDto, "mode" | "outboundUrl">): string {
  if (connection.mode === "pull" || !connection.outboundUrl) return "The supplier collects them";
  try {
    return `Pushed to ${new URL(connection.outboundUrl).host}`;
  } catch {
    return "Pushed to the supplier";
  }
}

/** "2 waiting · 1 failing · 1 gave up", or "Nothing waiting". */
export function backlogText(backlog: EdiConnectionDto["backlog"]): string {
  const parts = [
    backlog.pending > 0 ? `${backlog.pending.toLocaleString("en-US")} waiting` : null,
    backlog.failed > 0 ? `${backlog.failed.toLocaleString("en-US")} failing` : null,
    backlog.gaveUp > 0 ? `${backlog.gaveUp.toLocaleString("en-US")} gave up` : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : "Nothing waiting";
}

export const backlogTone = (backlog: EdiConnectionDto["backlog"]): Tone => {
  if (backlog.gaveUp > 0) return "destructive";
  if (backlog.failed > 0) return "warning";
  return "neutral";
};

// Messages --------------------------------------------------------------------------------------

/** Staff may send again any message we sent once it is no longer waiting. */
export const canResend = (message: Pick<EdiMessageDto, "direction" | "status">) =>
  message.direction === "out" && message.status !== "pending";

/** "HTTP 500 after 3 attempts", "Not tried yet", "1 attempt". */
export function attemptText(
  message: Pick<EdiMessageDto, "direction" | "attempts" | "lastStatusCode">,
): string {
  if (message.direction === "in") return "Received";
  if (message.attempts === 0) return "Not tried yet";
  const tries = `${message.attempts} ${message.attempts === 1 ? "attempt" : "attempts"}`;
  return message.lastStatusCode === null ? tries : `HTTP ${message.lastStatusCode} after ${tries}`;
}

const JSON_INDENT = 2;
const SEGMENT_END = "'";
const RELEASE = "?";

/**
 * The payload laid out for reading: JSON indented, EDIFACT one segment a line (a released
 * apostrophe, "?'", stays inside its segment).
 */
export function payloadText(payload: string, format: EdiFormat): string {
  if (format === "json") {
    try {
      return JSON.stringify(JSON.parse(payload), null, JSON_INDENT);
    } catch {
      return payload;
    }
  }
  const chars = [...payload.replaceAll("\r", "").replaceAll("\n", "")];
  const laid = chars.reduce(
    (state, char) => {
      const text = state.text + char;
      if (state.released) return { text, released: false };
      if (char === RELEASE) return { text, released: true };
      return { text: char === SEGMENT_END ? `${text}\n` : text, released: false };
    },
    { text: "", released: false },
  );
  return laid.text.trimEnd();
}
