import {
  createShelfCameraBodySchema,
  SHELF_FINDING_KIND_LABELS,
  SHELF_FINDING_KINDS,
  type ShelfCameraDto,
  type ShelfFindingCounts,
  type ShelfFindingDto,
  type ShelfFindingKind,
  type ShelfFindingStatus,
} from "@supershop/shared";
import { formatPercent } from "@/lib/format";

/** INT-17 (D-218): the shelf camera pilot lives under Inventory. */
export const SHELF_CAMERAS = "/inventory/shelf-cameras";
export const FINDINGS = `${SHELF_CAMERAS}/findings`;
export const PICTURES = `${SHELF_CAMERAS}/pictures`;
export const PILOT_REPORT = `${SHELF_CAMERAS}/report`;
export const cameraHref = (id: string): string => `${SHELF_CAMERAS}/${id}`;
export const pictureHref = (id: string): string => `${PICTURES}/${id}`;

export const PILOT_SETTING = "inventory.shelfCameraPilotBranchId";

export const STATUS_TONES: Readonly<
  Record<ShelfFindingStatus, "neutral" | "warning" | "success" | "info">
> = {
  open: "warning",
  fixed: "success",
  cleared: "info",
  dismissed: "neutral",
};

/** Finding kinds that put a wrong price or no product in front of a shopper. */
export const URGENT_KINDS: ReadonlySet<ShelfFindingKind> = new Set(["gap", "price_mismatch"]);

// The camera form --------------------------------------------------------------------------------

export interface CameraForm {
  readonly code: string;
  readonly name: string;
  readonly vendor: string;
  readonly fixtureId: string;
  readonly bays: readonly string[];
  readonly note: string;
}

export const EMPTY_CAMERA: CameraForm = {
  code: "",
  name: "",
  vendor: "",
  fixtureId: "",
  bays: [],
  note: "",
};

export function formFromCamera(camera: ShelfCameraDto): CameraForm {
  return {
    code: camera.code,
    name: camera.name,
    vendor: camera.vendor,
    fixtureId: camera.fixture.id,
    bays: camera.bays.map(String),
    note: camera.note ?? "",
  };
}

const orNull = (text: string): string | null => (text.trim() === "" ? null : text.trim());

function fieldsOf(form: CameraForm) {
  return {
    code: form.code,
    name: form.name,
    vendor: form.vendor,
    fixtureId: form.fixtureId,
    bays: form.bays.map(Number).toSorted((left, right) => left - right),
    note: orNull(form.note),
  };
}

export function createBody(form: CameraForm, id: string, branchId: string) {
  return { id, branchId, ...fieldsOf(form) };
}

/** Only the fields that changed, with the version the form was opened on. */
export function patchBody(form: CameraForm, camera: ShelfCameraDto) {
  const next = fieldsOf(form);
  const before = fieldsOf(formFromCamera(camera));
  const changed = Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(before[key as keyof typeof before]),
    ),
  );
  return { ...changed, ifUnmodifiedSince: camera.updatedAt };
}

export type CameraProblems = Partial<Record<keyof CameraForm, string>>;

const CAMERA_FIELDS: ReadonlySet<string> = new Set(Object.keys(EMPTY_CAMERA));
const PROBE_ID = "01900000-0000-7000-8000-000000000000";
const FIELD_MESSAGES: Partial<Record<keyof CameraForm, string>> = {
  name: "Give the camera a name",
  vendor: "Name the camera system's maker",
  fixtureId: "Choose the fixture it watches",
  note: "At most 300 characters",
};

/** The API's own rules, read before sending; one message per field. */
export function cameraProblems(form: CameraForm): CameraProblems {
  const parsed = createShelfCameraBodySchema.safeParse(createBody(form, PROBE_ID, PROBE_ID));
  if (parsed.success) return {};
  return parsed.error.issues.reduce<CameraProblems>((found, issue) => {
    const field = String(issue.path[0]);
    if (!CAMERA_FIELDS.has(field)) return found;
    const key = field as keyof CameraForm;
    return found[key] ? found : { ...found, [key]: FIELD_MESSAGES[key] ?? issue.message };
  }, {});
}

/** The bays a fixture has, for the "bays in view" choice. */
export function bayOptions(bays: number): { value: string; label: string }[] {
  return Array.from({ length: bays }, (_, index) => ({
    value: String(index + 1),
    label: `Bay ${index + 1}`,
  }));
}

// What the screens say ----------------------------------------------------------------------------

export function baysText(bays: readonly number[]): string {
  if (bays.length === 0) return "The whole fixture";
  return `Bay${bays.length === 1 ? "" : "s"} ${bays.join(", ")}`;
}

export function slotText(slot: Pick<ShelfFindingDto, "bay" | "shelf" | "position">): string {
  return `Bay ${slot.bay}, shelf ${slot.shelf}, place ${slot.position}`;
}

/** "92.5%" on-shelf availability, or a dash when nothing was checked. */
export function osaText(osaBp: number | null): string {
  return osaBp === null ? "Nothing checked" : formatPercent(osaBp);
}

/** Where a camera stands, in a word: off, outside the pilot, silent or watching. */
export function cameraStateText(
  camera: Pick<ShelfCameraDto, "isActive" | "inPilot" | "silent" | "lastCaptureAt">,
): string {
  if (!camera.isActive) return "Switched off";
  if (!camera.inPilot) return "Outside the pilot";
  if (!camera.lastCaptureAt) return "No picture yet";
  return camera.silent ? "Silent" : "Sending";
}

export function cameraStateTone(
  camera: Pick<ShelfCameraDto, "isActive" | "inPilot" | "silent" | "lastCaptureAt">,
): "neutral" | "warning" | "success" | "destructive" {
  if (!camera.isActive || !camera.lastCaptureAt) return "neutral";
  if (!camera.inPilot) return "warning";
  return camera.silent ? "destructive" : "success";
}

/** "2 empty slots · 1 label price differs" — only the kinds found. */
export function countsText(counts: ShelfFindingCounts): string {
  const found = SHELF_FINDING_KINDS.filter((kind) => counts[kind] > 0);
  if (found.length === 0) return "Nothing wrong";
  return found.map((kind) => `${counts[kind]} × ${SHELF_FINDING_KIND_LABELS[kind]}`).join(" · ");
}

const MINUTES_PER_HOUR = 60;

/** "45 min", "3 h 20 min", or "None fixed yet". */
export function minutesText(minutes: number | null): string {
  if (minutes === null) return "None fixed yet";
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** What the camera saw against the planogram, in words (prices are shown with <Money>). */
export function findingText(
  finding: Pick<
    ShelfFindingDto,
    "kind" | "expected" | "seen" | "seenCode" | "facingsExpected" | "facingsSeen"
  >,
): string {
  const planned = finding.expected ? finding.expected.name : "nothing planned";
  if (finding.kind === "gap") return `${planned}: the slot is empty`;
  if (finding.kind === "low_facings")
    return `${planned}: ${finding.facingsSeen ?? 0} of ${finding.facingsExpected ?? 0} facings`;
  if (finding.kind === "misplaced")
    return `${finding.seen?.name ?? "Another item"} where ${planned} belongs`;
  if (finding.kind === "unknown_item")
    return `Code ${finding.seenCode ?? "unread"} matches no item; ${planned} belongs here`;
  if (finding.kind === "label_missing") return `${planned}: no shelf label`;
  return `${planned}: the label price differs from the till`;
}

/** A fridge or shelf with stock in the back: the slot needs filling, not reordering. */
export function refillText(onHandMilli: number | null): string | null {
  if (onHandMilli === null) return null;
  return onHandMilli > 0 ? "Stock in the branch: refill it" : "None in stock";
}

/** Whether a link the vendor sent can be opened (the picture stays with the vendor). */
export function imageLink(imageRef: string | null): string | null {
  if (!imageRef) return null;
  return imageRef.startsWith("https://") || imageRef.startsWith("http://") ? imageRef : null;
}
