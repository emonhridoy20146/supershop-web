import {
  BD_DISTRICTS,
  COURIER_LOCATION_LEVEL_LABELS,
  COURIER_LOCATION_LEVELS,
  COURIER_LOCATION_NEEDS,
  courierLocationMapBodySchema,
  geocodeAddressBodySchema,
  importCourierLocationsBodySchema,
  type GeocodedAddressDto,
  type Geocoder,
  type CourierLocationLevel,
  type CourierLocationMapDto,
  type CourierProvider,
} from "@supershop/shared";
import { formatPercent } from "@/lib/format";

/** INT-14 (D-215): where the mapping screen lives. */
export const LOCATIONS_PATH = "/couriers/locations";

export const LOCATION_TABS = ["maps", "gaps", "list"] as const;
export type LocationTab = (typeof LOCATION_TABS)[number];

/** Our place, most specific first: "Gulshan 1, Gulshan, Dhaka". */
export function placeText(place: {
  readonly district: string | null;
  readonly upazila: string | null;
  readonly area: string | null;
}): string {
  return [place.area, place.upazila, place.district].filter(Boolean).join(", ") || "No district";
}

/** "zone and area", "city, zone and area". */
export function levelsText(levels: readonly CourierLocationLevel[]): string {
  const names = levels.map((level) => COURIER_LOCATION_LEVEL_LABELS[level].toLowerCase());
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

/** What a courier needs on its bookings, in words. */
export function needsText(courier: CourierProvider): string {
  const needs = COURIER_LOCATION_NEEDS[courier];
  return needs.length === 0
    ? "Reads the address as written: no mapping needed."
    : `Every booking needs its ${levelsText(needs)}.`;
}

/** The mapping screen for a courier, optionally opening the editor for a place. */
export function locationsHref(
  courier: CourierProvider,
  place?: { district: string | null; upazila: string | null; area: string | null },
): string {
  const query = new URLSearchParams({ courier });
  if (place?.district) {
    query.set("district", place.district);
    if (place.upazila) query.set("upazila", place.upazila);
    if (place.area) query.set("area", place.area);
  }
  return `${LOCATIONS_PATH}?${query.toString()}`;
}

export interface MapForm {
  readonly district: string;
  readonly upazila: string;
  readonly area: string;
  readonly cityId: string;
  readonly zoneId: string;
  readonly areaId: string;
}

export const EMPTY_MAP: MapForm = {
  district: "",
  upazila: "",
  area: "",
  cityId: "",
  zoneId: "",
  areaId: "",
};

export function formFromMap(map: CourierLocationMapDto): MapForm {
  return {
    district: map.district,
    upazila: map.upazila ?? "",
    area: map.area ?? "",
    cityId: map.city?.id ?? "",
    zoneId: map.zone?.id ?? "",
    areaId: map.courierArea?.id ?? "",
  };
}

const orNull = (text: string) => (text.trim() === "" ? null : text.trim());

export function mapBody(courier: CourierProvider, form: MapForm) {
  return {
    courier,
    district: form.district,
    upazila: orNull(form.upazila),
    area: orNull(form.area),
    cityId: orNull(form.cityId),
    zoneId: orNull(form.zoneId),
    areaId: orNull(form.areaId),
  };
}

export type MapProblems = Partial<Record<keyof MapForm, string>>;

const FIELD_OF: Readonly<Record<string, keyof MapForm>> = {
  district: "district",
  upazila: "upazila",
  area: "area",
  cityId: "cityId",
  zoneId: "zoneId",
  areaId: "areaId",
};

/** The API's own rules, read before sending. */
export function mapProblems(courier: CourierProvider, form: MapForm): MapProblems {
  if (form.district === "") return { district: "Choose the district" };
  const parsed = courierLocationMapBodySchema.safeParse(mapBody(courier, form));
  if (parsed.success) return {};
  return parsed.error.issues.reduce<MapProblems>((problems, issue) => {
    const field = FIELD_OF[String(issue.path[0])];
    return field && !problems[field] ? { ...problems, [field]: issue.message } : problems;
  }, {});
}

/** Changing the city clears the zone and area under it; changing the zone clears the area. */
export function withLocation(
  form: MapForm,
  level: CourierLocationLevel,
  externalId: string,
): MapForm {
  if (level === "city") return { ...form, cityId: externalId, zoneId: "", areaId: "" };
  if (level === "zone") return { ...form, zoneId: externalId, areaId: "" };
  return { ...form, areaId: externalId };
}

// A courier's location file -----------------------------------------------------------------------

export type ImportRow = {
  level: CourierLocationLevel;
  externalId: string;
  name: string;
  parentId: string | null;
  postcode: string | null;
};

const LEVEL_OF: Readonly<Record<string, CourierLocationLevel>> = Object.fromEntries(
  COURIER_LOCATION_LEVELS.map((level) => [level, level]),
);
const HEADER_LEVEL = "level";
const IMPORT_MAX_ROWS = 5000;

/**
 * A courier's location file pasted as CSV, one location a line: level, id, name, parent id,
 * postcode. A first line naming the columns is skipped. Bad lines are listed by number.
 */
export function readLocationFile(text: string): {
  rows: ImportRow[];
  problems: { line: number; text: string; reason: string }[];
} {
  const lines = text.split("\n").map((line, index) => ({ line: index + 1, text: line.trim() }));
  const filled = lines.filter(
    (entry) => entry.text !== "" && !entry.text.toLowerCase().startsWith(HEADER_LEVEL),
  );
  return filled.reduce<ReturnType<typeof readLocationFile>>(
    (result, entry) => {
      const [level = "", externalId = "", name = "", parentId = "", postcode = ""] = entry.text
        .split(",")
        .map((cell) => cell.trim());
      const known = LEVEL_OF[level.toLowerCase()];
      if (!known)
        return {
          ...result,
          problems: [
            ...result.problems,
            { ...entry, reason: "The level is not city, zone or area" },
          ],
        };
      if (externalId === "" || name === "")
        return {
          ...result,
          problems: [...result.problems, { ...entry, reason: "Give the id and the name" }],
        };
      if (known !== "city" && parentId === "")
        return {
          ...result,
          problems: [...result.problems, { ...entry, reason: "Give its parent's id" }],
        };
      return {
        ...result,
        rows: [
          ...result.rows,
          {
            level: known,
            externalId,
            name,
            parentId: parentId === "" ? null : parentId,
            postcode: postcode === "" ? null : postcode,
          },
        ],
      };
    },
    { rows: [], problems: [] },
  );
}

/** The import body, or why it cannot go (too many rows, ids listed twice). */
export function importProblem(courier: CourierProvider, rows: readonly ImportRow[]): string | null {
  if (rows.length === 0) return "Paste at least one location";
  if (rows.length > IMPORT_MAX_ROWS) return "At most 5,000 locations at a time";
  const parsed = importCourierLocationsBodySchema.safeParse({ courier, rows });
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Check the file");
}

export const GAP_DAY_CHOICES = [
  { value: "30", label: "Orders of the last 30 days" },
  { value: "90", label: "Orders of the last 90 days" },
  { value: "365", label: "Orders of the last year" },
] as const;

// Reading an address with the map service (INT-15, D-216) ----------------------------------------

export const GEOCODER_LABELS: Readonly<Record<Geocoder, string>> = {
  barikoi: "Barikoi",
  fake: "the test map service",
};

/** What the map service read: "Mirpur 10, Mirpur, Dhaka · 1216". */
export function geocodedText(geocoded: GeocodedAddressDto): string {
  const place = placeText(geocoded);
  return geocoded.postcode ? `${place} · ${geocoded.postcode}` : place;
}

/** How it was read: "Read by Barikoi · 90% sure · down to the area". */
export function geocodedNote(geocoded: GeocodedAddressDto): string {
  return [
    `Read by ${GEOCODER_LABELS[geocoded.provider]}`,
    geocoded.confidenceBp === null ? null : `${formatPercent(geocoded.confidenceBp)} sure`,
    geocoded.complete ? "down to the area" : "not down to the area",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Why an address cannot be sent for reading, or null. */
export function geocodeProblem(address: string): string | null {
  const parsed = geocodeAddressBodySchema.safeParse({ address });
  if (parsed.success) return null;
  return address.trim().length === 0
    ? "Type the address to read"
    : "Type 5 to 300 characters of the address";
}

const KNOWN_DISTRICTS = new Set(BD_DISTRICTS);

/** Our place filled from what the map service read; the courier's ids are left as they were. */
export function withGeocoded(form: MapForm, geocoded: GeocodedAddressDto): MapForm {
  const district =
    geocoded.district && KNOWN_DISTRICTS.has(geocoded.district) ? geocoded.district : form.district;
  return { ...form, district, upazila: geocoded.upazila ?? "", area: geocoded.area ?? "" };
}
