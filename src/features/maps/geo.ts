/**
 * Map pins and drawn outlines as staff type or paste them (task 7.19 on 7.9: INT-11, D-171):
 * "latitude, longitude" as Google Maps copies it, one corner per line for a zone, and the
 * outline scaled into a small picture to check its shape. Pure; the forms call these.
 */
import { geoPointSchema, geoPolygonSchema, type GeoPoint } from "@supershop/shared";

/**
 * A point as Google Maps copies it: "24.8465, 89.3773" and "24.8465 89.3773" match (two signed
 * decimals); "24.8465" and "north 24" do not.
 * https://regex101.com/?regex=%5E(-%3F%5Cd%2B(%3F%3A%5C.%5Cd%2B)%3F)%5Cs*%5B%2C%5Cs%5D%5Cs*(-%3F%5Cd%2B(%3F%3A%5C.%5Cd%2B)%3F)%24
 */
const POINT = /^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/;

/**
 * A line break, Windows or Unix: "a\r\nb" and "a\nb" split, "a b" does not.
 * https://regex101.com/?regex=%5Cr%3F%5Cn
 */
const LINE_BREAK = /\r?\n/;

export type PointReading =
  | { readonly point: GeoPoint; readonly error?: undefined }
  | { readonly point?: undefined; readonly error: string };

/** A typed pin, or why it cannot be one (the API takes points in Bangladesh only). */
export function readPoint(text: string): PointReading {
  const match = POINT.exec(text.trim());
  if (!match) return { error: "Write it as latitude, longitude (e.g. 24.8465, 89.3773)" };
  const parsed = geoPointSchema.safeParse({ lat: Number(match[1]), lng: Number(match[2]) });
  if (!parsed.success) return { error: "This point is not in Bangladesh" };
  return { point: parsed.data };
}

/** "24.8465, 89.3773": how a pin is shown and typed. */
export const pointText = (point: GeoPoint): string => `${point.lat}, ${point.lng}`;

export type OutlineReading =
  | { readonly corners: readonly GeoPoint[]; readonly error?: undefined }
  | { readonly corners?: undefined; readonly error: string };

/** A zone's outline from one corner per line; blank lines are skipped. */
export function readOutline(text: string): OutlineReading {
  const readings = text
    .split(LINE_BREAK)
    .map((row, index) => ({ row, line: index + 1 }))
    .filter(({ row }) => row.trim() !== "")
    .map(({ row, line }) => ({ line, reading: readPoint(row) }));
  const wrong = readings.find(({ reading }) => reading.error !== undefined);
  if (wrong?.reading.error) return { error: `Line ${wrong.line}: ${wrong.reading.error}` };
  const corners = readings.flatMap(({ reading }) => (reading.point ? [reading.point] : []));
  const outline = geoPolygonSchema.safeParse(corners);
  if (!outline.success)
    return { error: outline.error.issues[0]?.message ?? "Draw at least three corners" };
  return { corners: outline.data };
}

export const outlineText = (corners: readonly GeoPoint[]): string =>
  corners.map(pointText).join("\n");

/** The picture's size; the outline is fitted inside with a margin. */
export const PICTURE_SIZE = 200;
const MARGIN = 12;
const DEGREES_PER_HALF_TURN = 180;
/** A single point still gets a box to sit in. */
const MIN_SPAN = 1e-6;
const HALF = 2;
/** Picture coordinates to one decimal place. */
const TENTHS = 10;
const tenths = (value: number) => Math.round(value * TENTHS) / TENTHS;

export interface OutlinePicture {
  /** The corners as SVG "x,y x,y …" in a PICTURE_SIZE square, north up. */
  readonly points: string;
  /** Where the pin sits in the same picture, when there is one. */
  readonly pin: { readonly x: number; readonly y: number } | null;
}

/**
 * Fits the outline (and the branch pin) into the picture, keeping its shape: a degree of
 * longitude is shorter than one of latitude by the cosine of the latitude.
 */
export function outlinePicture(
  corners: readonly GeoPoint[],
  pin: GeoPoint | null = null,
): OutlinePicture {
  const all = pin ? [...corners, pin] : [...corners];
  if (all.length === 0) return { points: "", pin: null };
  const lats = all.map((point) => point.lat);
  const lngs = all.map((point) => point.lng);
  const north = Math.max(...lats);
  const south = Math.min(...lats);
  const west = Math.min(...lngs);
  const east = Math.max(...lngs);
  const squeeze = Math.cos((((north + south) / HALF) * Math.PI) / DEGREES_PER_HALF_TURN);
  const width = (east - west) * squeeze;
  const height = north - south;
  const scale = (PICTURE_SIZE - HALF * MARGIN) / Math.max(width, height, MIN_SPAN);
  const offsetX = (PICTURE_SIZE - width * scale) / HALF;
  const offsetY = (PICTURE_SIZE - height * scale) / HALF;
  const place = (point: GeoPoint) => ({
    x: tenths(offsetX + (point.lng - west) * squeeze * scale),
    y: tenths(offsetY + (north - point.lat) * scale),
  });
  return {
    points: corners
      .map(place)
      .map(({ x, y }) => `${x},${y}`)
      .join(" "),
    pin: pin ? place(pin) : null,
  };
}

/** A link to see the pin on Google Maps. */
export const mapLink = (point: GeoPoint): string =>
  `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`;
