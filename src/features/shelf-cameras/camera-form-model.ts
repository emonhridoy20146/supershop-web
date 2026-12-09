import { createShelfCameraBodySchema, type ShelfCameraDto } from "@supershop/shared";

/*
 * INT-17 (D-218): the camera form's values and checks. Apart from the shared model because the
 * check reads the API's schema, which only the form should load (05 §11).
 */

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
