import type { CourierLocationMapDto, GeocodedAddressDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  EMPTY_MAP,
  formFromMap,
  geocodedNote,
  geocodedText,
  geocodeProblem,
  importProblem,
  levelsText,
  locationsHref,
  mapBody,
  mapProblems,
  needsText,
  placeText,
  readLocationFile,
  withGeocoded,
  withLocation,
} from "./locations-model";

const TOO_MANY = 5001;
const TOWN_LINE = 5;
const ORPHAN_LINE = 6;
const NINETY_PERCENT_BP = 9000;
const READ: GeocodedAddressDto = {
  provider: "barikoi",
  formatted: "Mirpur 10, Mirpur, Dhaka",
  location: { lat: 23.8069, lng: 90.3687 },
  division: "Dhaka",
  district: "Dhaka",
  upazila: "Mirpur",
  union: null,
  area: "Mirpur 10",
  postcode: "1216",
  confidenceBp: NINETY_PERCENT_BP,
  complete: true,
  geocodedAt: "2026-12-08T10:00:00.000Z",
};
const MAP: CourierLocationMapDto = {
  id: "m1",
  courier: "ecourier",
  district: "Dhaka",
  upazila: "Gulshan",
  area: null,
  city: { id: "1", name: "Dhaka", isActive: true },
  zone: { id: "11", name: "Gulshan", isActive: true },
  courierArea: null,
  updatedAt: "2026-12-08T10:00:00.000Z",
};

describe("courier location mapping (INT-14)", () => {
  it("names places and levels as people say them", () => {
    expect(placeText({ district: "Dhaka", upazila: "Gulshan", area: "Gulshan 1" })).toBe(
      "Gulshan 1, Gulshan, Dhaka",
    );
    expect(placeText({ district: null, upazila: null, area: null })).toBe("No district");
    expect(levelsText(["city", "zone", "area"])).toBe("city / district, zone / thana and area");
    expect(levelsText(["area"])).toBe("area");
    expect(needsText("steadfast")).toBe("Reads the address as written: no mapping needed.");
    expect(needsText("pathao")).toBe("Every booking needs its city / district and zone / thana.");
  });

  it("links the screen with a place to map", () => {
    expect(locationsHref("ecourier")).toBe("/couriers/locations?courier=ecourier");
    expect(locationsHref("ecourier", { district: "Dhaka", upazila: "Mirpur", area: null })).toBe(
      "/couriers/locations?courier=ecourier&district=Dhaka&upazila=Mirpur",
    );
  });

  it("checks a mapping with the API's rules", () => {
    expect(mapProblems("ecourier", EMPTY_MAP)).toEqual({ district: "Choose the district" });
    expect(mapProblems("ecourier", { ...EMPTY_MAP, district: "Dhaka" }).cityId).toBe(
      "Choose at least one of the courier's locations",
    );
    expect(
      mapProblems("ecourier", { ...EMPTY_MAP, district: "Dhaka", area: "Gulshan 1", cityId: "1" })
        .upazila,
    ).toBe("Give the upazila of the area");
    expect(mapProblems("ecourier", formFromMap(MAP))).toEqual({});
  });

  it("sends empty places and ids as none", () => {
    expect(mapBody("ecourier", formFromMap(MAP))).toEqual({
      courier: "ecourier",
      district: "Dhaka",
      upazila: "Gulshan",
      area: null,
      cityId: "1",
      zoneId: "11",
      areaId: null,
    });
  });

  it("clears what lies under a changed city or zone", () => {
    const full = { ...formFromMap(MAP), areaId: "111" };
    expect(withLocation(full, "city", "2")).toMatchObject({ cityId: "2", zoneId: "", areaId: "" });
    expect(withLocation(full, "zone", "12")).toMatchObject({
      cityId: "1",
      zoneId: "12",
      areaId: "",
    });
    expect(withLocation(full, "area", "121")).toMatchObject({ zoneId: "11", areaId: "121" });
  });
});

describe("a courier's location file", () => {
  it("reads CSV lines and lists the bad ones", () => {
    const file = [
      "level,id,name,parent,postcode",
      "city,1,Dhaka",
      "zone,11,Gulshan,1",
      "area,111,Gulshan 1,11,1212",
      "town,9,Nowhere",
      "zone,12,Mirpur",
      "",
    ].join("\n");
    const { rows, problems } = readLocationFile(file);
    expect(rows).toEqual([
      { level: "city", externalId: "1", name: "Dhaka", parentId: null, postcode: null },
      { level: "zone", externalId: "11", name: "Gulshan", parentId: "1", postcode: null },
      { level: "area", externalId: "111", name: "Gulshan 1", parentId: "11", postcode: "1212" },
    ]);
    expect(problems.map((problem) => [problem.line, problem.reason])).toEqual([
      [TOWN_LINE, "The level is not city, zone or area"],
      [ORPHAN_LINE, "Give its parent's id"],
    ]);
  });

  it("refuses an empty file, too many rows and ids listed twice", () => {
    const city = {
      level: "city" as const,
      externalId: "1",
      name: "Dhaka",
      parentId: null,
      postcode: null,
    };
    expect(importProblem("ecourier", [])).toBe("Paste at least one location");
    expect(
      importProblem(
        "ecourier",
        Array.from({ length: TOO_MANY }, () => city),
      ),
    ).toBe("At most 5,000 locations at a time");
    expect(importProblem("ecourier", [city, city])).toBe("Listed twice");
    expect(importProblem("ecourier", [city])).toBeNull();
  });
});

describe("an address read by the map service (INT-15)", () => {
  it("says what was read and how surely", () => {
    expect(geocodedText(READ)).toBe("Mirpur 10, Mirpur, Dhaka · 1216");
    expect(geocodedNote(READ)).toBe("Read by Barikoi · 90% sure · down to the area");
    const partial = { ...READ, area: null, postcode: null, confidenceBp: null, complete: false };
    expect(geocodedText(partial)).toBe("Mirpur, Dhaka");
    expect(geocodedNote(partial)).toBe("Read by Barikoi · not down to the area");
  });

  it("checks the address before sending it", () => {
    expect(geocodeProblem("  ")).toBe("Type the address to read");
    expect(geocodeProblem("Dhk")).toBe("Type 5 to 300 characters of the address");
    expect(geocodeProblem("House 12, Mirpur 10")).toBeNull();
  });

  it("fills our place from the reading, keeping the courier's ids", () => {
    const form = { ...EMPTY_MAP, district: "Gazipur", cityId: "1" };
    expect(withGeocoded(form, READ)).toEqual({
      ...form,
      district: "Dhaka",
      upazila: "Mirpur",
      area: "Mirpur 10",
    });
    expect(withGeocoded(form, { ...READ, district: "Nowhere", upazila: null }).district).toBe(
      "Gazipur",
    );
  });
});
