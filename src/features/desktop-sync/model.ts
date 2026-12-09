/**
 * Desktop counters and the offline-sync review queue (task 9.10, docs/08 §5–7, D-252): how a
 * counter's sync state, a review flag and an unsent-export file are said on screen. Pure, so the
 * list, the dialogs and the flag page say it the same way, and the tests can pin it.
 */
import {
  formatBDT,
  formatQty,
  milliQty,
  paisa,
  SYNC_DOCUMENT_TYPE_LABELS,
  SYNC_REJECT_REASON_LABELS,
  SYNC_UNSENT_BLOCK_DAYS,
  SYNC_EXPORT_MAX_BYTES,
  SYNC_UNSENT_WARN_HOURS,
  unsentExportBodySchema,
  type SyncFlagDto,
  type SyncPushResultDto,
  type SyncRejectReason,
  type TerminalSyncDto,
  type UnsentExportBody,
} from "@supershop/shared";
import { formatDateTime } from "@/lib/format";

export {
  counterFlagsHref,
  DESKTOP_COUNTERS_PATH,
  SYNC_REVIEW_PATH,
  syncFlagRoute,
  syncReviewRedirect,
} from "./paths";

export const desktopSyncKeys = {
  counters: (query: object) => ["desktop-terminals", query] as const,
  countersAll: ["desktop-terminals"] as const,
  flags: (query: object) => ["sync-flags", "list", query] as const,
  flagsAll: ["sync-flags"] as const,
  flag: (id: string) => ["sync-flags", "one", id] as const,
};

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** A counter clock off by more than this is shown as a warning (the API's own threshold). */
export const CLOCK_WARN_MS = 5 * MINUTE_MS;
/**
 * The API reads an export body up to this size; a larger one is refused before it reaches the
 * sync service, so the page says so before reading the file.
 */
export const EXPORT_MAX_BYTES = SYNC_EXPORT_MAX_BYTES;

export type Level = "ok" | "warn" | "alert";

// Health -------------------------------------------------------------------------------------

export const HEALTH_TEXT: Readonly<
  Record<
    TerminalSyncDto["health"],
    { readonly label: string; readonly tone: "success" | "warning" | "destructive" | "neutral" }
  >
> = {
  ok: { label: "Healthy", tone: "success" },
  warn: { label: "Needs a look", tone: "warning" },
  alert: { label: "Action needed", tone: "destructive" },
  unregistered: { label: "Not registered", tone: "neutral" },
};

/** "45 min", "5 hours", "3 days" — how long something has waited. */
export function durationText(ms: number): string {
  if (ms < MINUTE_MS) return "under a minute";
  if (ms < HOUR_MS) return `${Math.floor(ms / MINUTE_MS)} min`;
  if (ms < 2 * DAY_MS) {
    const hours = Math.floor(ms / HOUR_MS);
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  return `${Math.floor(ms / DAY_MS)} days`;
}

/** docs/08 §7: unsent documents warn after 24 hours and block shift close after 7 days. */
export function unsentLevel(
  counter: Pick<TerminalSyncDto, "unsentCount" | "oldestUnsentAt">,
  now: Date,
): Level {
  if (!counter.unsentCount || !counter.oldestUnsentAt) return "ok";
  const age = now.getTime() - new Date(counter.oldestUnsentAt).getTime();
  if (age > SYNC_UNSENT_BLOCK_DAYS * DAY_MS) return "alert";
  if (age > SYNC_UNSENT_WARN_HOURS * HOUR_MS) return "warn";
  return "ok";
}

/** "None", "Not reported yet", or "12 unsent, oldest 5 hours". */
export function unsentText(
  counter: Pick<TerminalSyncDto, "unsentCount" | "oldestUnsentAt">,
  now: Date,
): string {
  if (counter.unsentCount === null) return "Not reported yet";
  if (counter.unsentCount === 0) return "None";
  const count = counter.unsentCount.toLocaleString("en-US");
  if (!counter.oldestUnsentAt) return `${count} unsent`;
  const age = Math.max(0, now.getTime() - new Date(counter.oldestUnsentAt).getTime());
  return `${count} unsent, oldest ${durationText(age)}`;
}

export function clockLevel(offsetMs: number | null): Level {
  return offsetMs !== null && Math.abs(offsetMs) > CLOCK_WARN_MS ? "warn" : "ok";
}

/**
 * The counter's clock against the server's. The offset is server − counter: positive means the
 * counter is behind.
 */
export function clockText(offsetMs: number | null): string {
  if (offsetMs === null) return "Not reported yet";
  const size = Math.abs(offsetMs);
  if (size < MINUTE_MS) return "In step";
  return `${durationText(size)} ${offsetMs > 0 ? "behind" : "ahead"}`;
}

/** "14:59" until the code expires, or null once it has. */
export function countdownText(expiresAt: string, now: Date): string | null {
  const left = new Date(expiresAt).getTime() - now.getTime();
  if (left <= 0) return null;
  const seconds = Math.ceil(left / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export function counterTitle(counter: Pick<TerminalSyncDto, "branch" | "code" | "name">): string {
  return `${counter.branch.code}-${counter.code} · ${counter.name}`;
}

/** Whether re-registering, revoking or deactivating needs the forced path (docs/08 §7). */
export const hasUnsent = (counter: Pick<TerminalSyncDto, "unsentCount">): boolean =>
  (counter.unsentCount ?? 0) > 0;

// Flags --------------------------------------------------------------------------------------

/** The document a flag concerns: "Sale INV-DH-D1-2627-000123", or its type alone. */
export function documentText(flag: Pick<SyncFlagDto, "docType" | "docRef">): string {
  const type = SYNC_DOCUMENT_TYPE_LABELS[flag.docType];
  return flag.docRef ? `${type} ${flag.docRef}` : type;
}

/**
 * The sale's own page for a flag on a sale the server stored. A refused sale was never stored, so
 * it has no page.
 */
export function documentHref(flag: Pick<SyncFlagDto, "docType" | "docId" | "kind">): string | null {
  if (flag.docType !== "sale" || flag.kind === "rejected") return null;
  return `/sales/${flag.docId}`;
}

export interface DetailEntry {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  /** Codes and ids, shown in monospace. */
  readonly mono: boolean;
}

const KEY_LABELS: Readonly<Record<string, string>> = {
  reason: "Why it was refused",
  rule: "Rule",
  documentAt: "Made at the counter",
  receivedAt: "Received by the server",
  lastDocumentAt: "The counter's previous document",
  offlineId: "Id given offline",
  customerId: "Existing customer",
  userActive: "User active",
  atBranch: "Works at this branch",
};

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** `expectedTotalPaisa` → "Expected total", `user_active` → "User active". */
export function humanizeKey(key: string): string {
  const known = KEY_LABELS[key];
  if (known) return known;
  const words = key
    .replace(/(Paisa|Milli)$/, "")
    .replace(/_/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

function isRejectReason(value: string): value is SyncRejectReason {
  return value in SYNC_REJECT_REASON_LABELS;
}

function valueText(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (key.endsWith("Paisa") && Number.isSafeInteger(value)) return formatBDT(paisa(value));
    if (key.endsWith("Milli") && Number.isSafeInteger(value)) return formatQty(milliQty(value));
    return value.toLocaleString("en-US");
  }
  if (typeof value === "string") {
    if (key === "reason" && isRejectReason(value)) return SYNC_REJECT_REASON_LABELS[value];
    if (ISO_INSTANT.test(value)) return formatDateTime(value);
    return value;
  }
  if (Array.isArray(value) && value.every((item) => typeof item !== "object" || item === null)) {
    return value.length === 0 ? "—" : value.map((item) => valueText(key, item)).join(", ");
  }
  return JSON.stringify(value);
}

const looksLikeCode = (key: string): boolean =>
  key === "id" || key.endsWith("Id") || key === "code" || key === "rule" || key === "permission";

/**
 * A flag's details as label/value rows: nested objects are walked ("Line › Expected price"),
 * amounts in paisa are shown as taka, quantities in milli-units as quantities, instants as dates.
 */
export function detailEntries(
  details: Readonly<Record<string, unknown>>,
  prefix = "",
): DetailEntry[] {
  return Object.entries(details).flatMap(([key, value]): DetailEntry[] => {
    const path = prefix ? `${prefix}.${key}` : key;
    const label = humanizeKey(key);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return detailEntries(value as Record<string, unknown>, path).map((entry) => ({
        ...entry,
        label: `${label} › ${entry.label}`,
      }));
    }
    return [{ key: path, label, value: valueText(key, value), mono: looksLikeCode(key) }];
  });
}

// Unsent export ------------------------------------------------------------------------------

export type ExportFileCheck =
  | {
      readonly ok: true;
      readonly body: UnsentExportBody;
      readonly documents: number;
      readonly exportedAt: string;
    }
  | { readonly ok: false; readonly problem: string };

/**
 * Reads a counter's unsent-export file (docs/08 §7) far enough to say what it is before it is
 * sent. The server checks the signature; this only catches the wrong file.
 */
export function checkExportFile(text: string, expectedTerminalId: string | null): ExportFileCheck {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, problem: "This is not a JSON file. Choose the file the counter exported." };
  }
  const result = unsentExportBodySchema.safeParse(parsed);
  if (!result.success) {
    return {
      ok: false,
      problem:
        "This is not a desktop counter's unsent export. Choose the .json file from the counter's “Export unsent” button.",
    };
  }
  if (expectedTerminalId && result.data.terminalId !== expectedTerminalId) {
    return {
      ok: false,
      problem: "This file was exported by another counter. Upload it from that counter's row.",
    };
  }
  return {
    ok: true,
    body: parsed as UnsentExportBody,
    documents: result.data.documents.length,
    exportedAt: result.data.exportedAt,
  };
}

export interface UploadSummary {
  readonly accepted: number;
  readonly duplicate: number;
  readonly rejected: number;
  readonly flagged: number;
}

export function uploadSummary(results: readonly SyncPushResultDto[]): UploadSummary {
  return {
    accepted: results.filter((result) => result.status === "accepted").length,
    duplicate: results.filter((result) => result.status === "duplicate").length,
    rejected: results.filter((result) => result.status === "rejected").length,
    flagged: results.filter((result) => result.flags.length > 0).length,
  };
}

/** What happened to one uploaded document, in words. */
export function resultText(result: SyncPushResultDto): string {
  if (result.status === "accepted") {
    return result.flags.length > 0 ? "Stored, flagged for review" : "Stored";
  }
  if (result.status === "duplicate") return "Already on the server";
  const reason = result.reason ? SYNC_REJECT_REASON_LABELS[result.reason] : "Refused";
  return result.message && result.message !== reason ? `${reason}: ${result.message}` : reason;
}
