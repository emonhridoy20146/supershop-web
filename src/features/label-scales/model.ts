import {
  createLabelScaleBodySchema,
  DEFAULT_SCALE_PLU_CAPACITY,
  LABEL_SCALE_BLOCK_LABELS,
  LABEL_SCALE_BLOCKS,
  labelScaleLoadBodySchema,
  scaleLabelName,
  scalePluAttributesBodySchema,
  type LabelScaleBlock,
  type LabelScaleDto,
  type LabelScaleFeedDto,
  type LabelScaleLoadStatus,
  type LabelScaleLoadSummary,
  type LabelScalePluDto,
  type LabelScaleState,
  type LabelScaleVendor,
  type ScalePluAttributesDto,
} from "@supershop/shared";
import { formatDate, formatDateTime } from "@/lib/format";

/** INT-12 (D-217): where the label-printing scales live; the API's notifications link here. */
export const LABEL_SCALES = "/inventory/label-scales";
export const scaleHref = (id: string): string => `${LABEL_SCALES}/${id}`;

/** What a bridge-less load is reported as (the operator imported the file by hand). */
export const MANUAL_BRIDGE = "Back office (file imported by hand)";

export const STATE_TONES: Readonly<
  Record<LabelScaleState, "neutral" | "info" | "warning" | "success" | "destructive">
> = {
  never_loaded: "neutral",
  current: "success",
  out_of_date: "warning",
  failed: "destructive",
  blocked: "destructive",
  inactive: "neutral",
};

const NUMBER = new Intl.NumberFormat("en-US");

// The scale form ---------------------------------------------------------------------------------

export interface ScaleForm {
  readonly code: string;
  readonly name: string;
  readonly vendor: LabelScaleVendor | "";
  readonly model: string;
  readonly host: string;
  readonly port: string;
  readonly categoryIds: readonly string[];
  readonly pluCapacity: string;
  readonly weighingScaleId: string;
  readonly note: string;
}

export const EMPTY_SCALE: ScaleForm = {
  code: "",
  name: "",
  vendor: "",
  model: "",
  host: "",
  port: "",
  categoryIds: [],
  pluCapacity: String(DEFAULT_SCALE_PLU_CAPACITY),
  weighingScaleId: "",
  note: "",
};

export function formFromScale(scale: LabelScaleDto): ScaleForm {
  return {
    code: scale.code,
    name: scale.name,
    vendor: scale.vendor,
    model: scale.model ?? "",
    host: scale.host ?? "",
    port: scale.port === null ? "" : String(scale.port),
    categoryIds: scale.categoryIds,
    pluCapacity: String(scale.pluCapacity),
    weighingScaleId: scale.weighingScaleId ?? "",
    note: scale.note ?? "",
  };
}

const orNull = (text: string): string | null => (text.trim() === "" ? null : text.trim());

/** A whole number as typed, or NaN so the schema names the field. */
function wholeOf(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? Number.NaN : Number(trimmed);
}

function fieldsOf(form: ScaleForm) {
  return {
    code: form.code,
    name: form.name,
    vendor: form.vendor,
    model: orNull(form.model),
    host: orNull(form.host),
    port: form.port.trim() === "" ? null : wholeOf(form.port),
    categoryIds: [...form.categoryIds],
    pluCapacity: wholeOf(form.pluCapacity),
    weighingScaleId: orNull(form.weighingScaleId),
    note: orNull(form.note),
  };
}

export function createBody(form: ScaleForm, id: string, branchId: string) {
  return { id, branchId, ...fieldsOf(form) };
}

/** Only the fields that changed, with the version the form was opened on. */
export function patchBody(form: ScaleForm, scale: LabelScaleDto) {
  const next = fieldsOf(form);
  const before = fieldsOf(formFromScale(scale));
  const changed = Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(before[key as keyof typeof before]),
    ),
  );
  return { ...changed, ifUnmodifiedSince: scale.updatedAt };
}

export type ScaleProblems = Partial<Record<keyof ScaleForm, string>>;

const SCALE_FIELDS: ReadonlySet<string> = new Set(Object.keys(EMPTY_SCALE));
const PROBE_ID = "01900000-0000-7000-8000-000000000000";

/** The API's own rules, read before sending; one message per field. */
export function scaleProblems(form: ScaleForm): ScaleProblems {
  const problems: ScaleProblems = {
    ...(form.vendor === "" ? { vendor: "Choose the make" } : {}),
    ...(form.port.trim() !== "" && form.host.trim() === ""
      ? { host: "Give the host the port belongs to" }
      : {}),
  };
  const parsed = createLabelScaleBodySchema.safeParse(createBody(form, PROBE_ID, PROBE_ID));
  if (parsed.success) return problems;
  return parsed.error.issues.reduce<ScaleProblems>((found, issue) => {
    const field = String(issue.path[0]);
    if (!SCALE_FIELDS.has(field)) return found;
    const key = field as keyof ScaleForm;
    return found[key] ? found : { ...found, [key]: issueText(key, issue.message) };
  }, problems);
}

/** Plain words where the schema speaks of numbers and types. */
function issueText(key: keyof ScaleForm, message: string): string {
  if (key === "port") return "A port from 1 to 65535";
  if (key === "pluCapacity") return "From 1 to 99,999 PLUs";
  if (key === "name") return "Give the scale a name";
  return message;
}

// What the screens say ----------------------------------------------------------------------------

/** Where the bridge reaches it: "192.168.1.40:5001", or how its PLUs get there. */
export function whereText(scale: Pick<LabelScaleDto, "host" | "port">): string {
  if (!scale.host) return "Not on the network: its PLU file is imported by hand";
  return scale.port === null ? scale.host : `${scale.host}:${scale.port}`;
}

/** "120 of 4,000 PLUs". */
export function capacityText(count: number, capacity: number): string {
  return `${NUMBER.format(count)} of ${NUMBER.format(capacity)} PLUs`;
}

/** Enough of a list's checksum to tell two lists apart by eye. */
const CHECKSUM_SHOWN = 12;
export const checksumText = (checksum: string): string => checksum.slice(0, CHECKSUM_SHOWN);

export function pluCountText(count: number): string {
  return `${NUMBER.format(count)} PLU${count === 1 ? "" : "s"}`;
}

/** "Loaded 120 PLUs, 8 Dec 2026, 4:30 PM" or "Failed: Scale did not answer, …". */
export function loadText(load: LabelScaleLoadSummary | null): string {
  if (!load) return "Never loaded";
  const when = formatDateTime(load.at);
  return load.status === "loaded"
    ? `Loaded ${pluCountText(load.pluCount)}, ${when}`
    : `Failed: ${load.error ?? "no reason given"}, ${when}`;
}

export function verificationText(verification: LabelScaleDto["verification"]): string {
  if (!verification) return "Not linked to a weighing scale";
  const until = formatDate(verification.expiresOn);
  return verification.expired
    ? `Verification ${verification.verificationNo} expired on ${until}`
    : `Verification ${verification.verificationNo}, valid until ${until}`;
}

export function blocksText(blocks: readonly LabelScaleBlock[]): string {
  return blocks.map((block) => LABEL_SCALE_BLOCK_LABELS[block]).join("; ");
}

/** How to clear each block. */
export const BLOCK_FIXES: Readonly<Record<LabelScaleBlock, string>> = {
  unverified: "Link it to the weighing scale register entry that carries its BSTI verification.",
  verification_expired: "Record the new verification on the weighing scale register.",
  over_capacity: "Limit it to fewer categories, or raise its PLU capacity if the scale holds more.",
};

/** What a refused PLU list (422 LABEL_SCALE_BLOCKED) says about the scale. */
export interface ScaleRefusal {
  readonly blocks: readonly LabelScaleBlock[];
  readonly inactive: boolean;
  readonly pluCount: number | null;
  readonly pluCapacity: number | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const BLOCK_SET: ReadonlySet<string> = new Set(LABEL_SCALE_BLOCKS);

export function refusalOf(details: unknown): ScaleRefusal | null {
  if (!isRecord(details) || !Array.isArray(details.blocks)) return null;
  const raw: readonly unknown[] = details.blocks;
  const count = (value: unknown) => (typeof value === "number" ? value : null);
  return {
    blocks: LABEL_SCALE_BLOCKS.filter((block) => raw.includes(block) && BLOCK_SET.has(block)),
    inactive: details.inactive === true,
    pluCount: count(details.pluCount),
    pluCapacity: count(details.pluCapacity),
  };
}

/** "per kg" for a weighed item, "each" for one sold by the piece. */
export function priceUnitText(plu: Pick<LabelScalePluDto, "pricing" | "unitCode">): string {
  return plu.pricing === "weight" ? `per ${plu.unitCode}` : "each";
}

export function tareText(tareMilli: number): string {
  return tareMilli === 0 ? "None" : `${NUMBER.format(tareMilli)} g`;
}

export function expiryText(days: number | null): string {
  if (days === null) return "None printed";
  return `${NUMBER.format(days)} day${days === 1 ? "" : "s"}`;
}

// The PLU list, paged and sorted on the page -------------------------------------------------------

export const PLU_SORTS = ["plu", "labelName", "unitPricePaisa"] as const;
type PluSort = (typeof PLU_SORTS)[number];

const SORTERS: Readonly<
  Record<PluSort, (left: LabelScalePluDto, right: LabelScalePluDto) => number>
> = {
  plu: (left, right) => left.plu - right.plu,
  labelName: (left, right) => left.labelName.localeCompare(right.labelName),
  unitPricePaisa: (left, right) => left.unitPricePaisa - right.unitPricePaisa,
};

function sorterOf(sort: string) {
  const field = sort.startsWith("-") ? sort.slice(1) : sort;
  const known = PLU_SORTS.find((name) => name === field) ?? "plu";
  const compare = SORTERS[known];
  return sort.startsWith("-")
    ? (left: LabelScalePluDto, right: LabelScalePluDto) => compare(right, left)
    : compare;
}

/** One page of the PLU list, found by PLU, scale code, SKU or name. */
export function pluPage(
  plus: readonly LabelScalePluDto[],
  view: { q: string; sort: string; page: number; pageSize: number },
): { rows: LabelScalePluDto[]; total: number } {
  const q = view.q.trim().toLowerCase();
  const found = q
    ? plus.filter((plu) =>
        [String(plu.plu), plu.scaleCode, plu.sku, plu.labelName, plu.name].some((text) =>
          text.toLowerCase().includes(q),
        ),
      )
    : [...plus];
  const sorted = found.sort(sorterOf(view.sort));
  const start = (view.page - 1) * view.pageSize;
  return { rows: sorted.slice(start, start + view.pageSize), total: sorted.length };
}

// Recording a load by hand -----------------------------------------------------------------------

export interface LoadForm {
  readonly status: LabelScaleLoadStatus;
  readonly pluCount: string;
  readonly error: string;
}

export function emptyLoad(feed: Pick<LabelScaleFeedDto, "pluCount">): LoadForm {
  return { status: "loaded", pluCount: String(feed.pluCount), error: "" };
}

export function loadBody(form: LoadForm, feed: Pick<LabelScaleFeedDto, "checksum">, id: string) {
  return {
    id,
    checksum: feed.checksum,
    status: form.status,
    pluCount: wholeOf(form.pluCount),
    error: form.status === "failed" ? orNull(form.error) : null,
    bridge: MANUAL_BRIDGE,
  };
}

export function loadProblems(
  form: LoadForm,
  feed: Pick<LabelScaleFeedDto, "checksum" | "pluCount">,
): Partial<Record<keyof LoadForm, string>> {
  const count = wholeOf(form.pluCount);
  if (!Number.isInteger(count) || count < 0) return { pluCount: "Give the PLUs the scale holds" };
  if (form.status === "loaded" && count !== feed.pluCount) {
    return {
      pluCount: `The list has ${pluCountText(feed.pluCount)}: if the scale holds a different number, record the load as failed`,
    };
  }
  const parsed = labelScaleLoadBodySchema.safeParse(loadBody(form, feed, PROBE_ID));
  if (parsed.success) return {};
  return form.status === "failed" && orNull(form.error) === null
    ? { error: "Say why the load failed" }
    : { error: parsed.error.issues[0]?.message ?? "Check the load" };
}

// PLU details on the SKU -------------------------------------------------------------------------

export interface PluDetailsForm {
  readonly labelName: string;
  readonly tareGrams: string;
  readonly useByDays: string;
  readonly labelText: string;
}

export function formFromDetails(details: ScalePluAttributesDto): PluDetailsForm {
  return {
    labelName: details.labelName ?? "",
    tareGrams: String(details.tareMilli),
    useByDays: details.useByDays === null ? "" : String(details.useByDays),
    labelText: details.labelText ?? "",
  };
}

export function detailsBody(form: PluDetailsForm, details: ScalePluAttributesDto) {
  return {
    labelName: orNull(form.labelName),
    tareMilli: form.tareGrams.trim() === "" ? 0 : wholeOf(form.tareGrams),
    useByDays: form.useByDays.trim() === "" ? null : wholeOf(form.useByDays),
    labelText: orNull(form.labelText),
    ...(details.updatedAt ? { ifUnmodifiedSince: details.updatedAt } : {}),
  };
}

const DETAIL_MESSAGES: Readonly<Record<string, string>> = {
  labelName: "At most 40 characters",
  tareMilli: "From 0 to 9,999 g",
  useByDays: "From 1 to 3,650 days, or empty",
  labelText: "At most 500 characters",
};
const DETAIL_FIELDS: Readonly<Record<string, keyof PluDetailsForm>> = {
  labelName: "labelName",
  tareMilli: "tareGrams",
  useByDays: "useByDays",
  labelText: "labelText",
};

export function detailsProblems(
  form: PluDetailsForm,
  details: ScalePluAttributesDto,
): Partial<Record<keyof PluDetailsForm, string>> {
  const parsed = scalePluAttributesBodySchema.safeParse(detailsBody(form, details));
  if (parsed.success) return {};
  return parsed.error.issues.reduce<Partial<Record<keyof PluDetailsForm, string>>>(
    (found, issue) => {
      const path = String(issue.path[0]);
      const field = DETAIL_FIELDS[path];
      const message = DETAIL_MESSAGES[path];
      return field && message && !found[field] ? { ...found, [field]: message } : found;
    },
    {},
  );
}

/** The name line the label prints when none is set. */
export const defaultLabelName = (variantName: string): string => scaleLabelName(variantName);
