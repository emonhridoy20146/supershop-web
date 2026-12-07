import { describe, expect, it } from "vitest";
import {
  mapLink,
  outlinePicture,
  outlineText,
  PICTURE_SIZE,
  pointText,
  readOutline,
  readPoint,
} from "./geo";

/** Degrees around Satmatha, Bogura. */
const SAT_LAT = 24.8465;
const SAT_LNG = 89.3773;
const NORTH = 24.85;
const SOUTH = 24.84;
const WEST = 89.37;
const EAST = 89.38;
const SATMATHA = { lat: SAT_LAT, lng: SAT_LNG };
const SQUARE = [
  { lat: NORTH, lng: WEST },
  { lat: NORTH, lng: EAST },
  { lat: SOUTH, lng: EAST },
  { lat: SOUTH, lng: WEST },
];
const HALF = 2;
const CENTRE = PICTURE_SIZE / HALF;
const CORNER_COUNT = 4;

describe("a map pin as typed", () => {
  it("reads latitude, longitude with a comma or a space", () => {
    expect(readPoint(" 24.8465, 89.3773 ")).toEqual({ point: SATMATHA });
    expect(readPoint("24.8465 89.3773")).toEqual({ point: SATMATHA });
  });
  it("refuses what is not a point in Bangladesh", () => {
    expect(readPoint("24.8465").error).toBe(
      "Write it as latitude, longitude (e.g. 24.8465, 89.3773)",
    );
    expect(readPoint("51.5, -0.12").error).toBe("This point is not in Bangladesh");
  });
  it("writes it back the same way, with a map link", () => {
    expect(pointText(SATMATHA)).toBe("24.8465, 89.3773");
    expect(mapLink(SATMATHA)).toContain("query=24.8465,89.3773");
  });
});

describe("a zone outline as typed", () => {
  it("reads one corner per line and skips blank lines", () => {
    const text = `${outlineText(SQUARE)}\n\n`;
    expect(readOutline(text)).toEqual({ corners: SQUARE });
  });
  it("names the line that is wrong, and wants three corners", () => {
    expect(readOutline("24.85, 89.37\nsomewhere").error).toBe(
      "Line 2: Write it as latitude, longitude (e.g. 24.8465, 89.3773)",
    );
    expect(readOutline("24.85, 89.37\n24.84, 89.38").error).toBe("Draw at least three corners");
  });
});

describe("the outline's picture", () => {
  it("fits the corners in the square, north up, keeping the shape", () => {
    const picture = outlinePicture(SQUARE, SATMATHA);
    const corners = picture.points.split(" ").map((pair) => pair.split(",").map(Number));
    expect(corners).toHaveLength(CORNER_COUNT);
    const [northWest, , southEast] = corners;
    expect(northWest?.[1]).toBeLessThan(southEast?.[1] ?? 0);
    expect(northWest?.[0]).toBeLessThan(southEast?.[0] ?? 0);
    corners.flat().forEach((value) => {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(PICTURE_SIZE);
    });
    expect(picture.pin?.x).toBeGreaterThan(0);
  });
  it("puts a lone pin in the middle", () => {
    expect(outlinePicture([], SATMATHA).pin).toEqual({ x: CENTRE, y: CENTRE });
    expect(outlinePicture([])).toEqual({ points: "", pin: null });
  });
});
