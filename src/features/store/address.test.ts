import { describe, expect, it } from "vitest";
import {
  addressBody,
  addressLine,
  addressProblems,
  EMPTY_ADDRESS,
  placeToAddress,
  withDistrict,
  withDivision,
} from "./address";

const full = {
  line: " House 4, Road 2 ",
  area: "College Road",
  upazila: "Tangail Sadar",
  district: "Tangail",
  division: "Dhaka",
  postcode: "1900",
  landmark: "",
};

describe("structured address (ONL-35)", () => {
  it("sends what was given, trimmed, without blank parts", () => {
    expect(addressBody(full)).toEqual({
      line: "House 4, Road 2",
      area: "College Road",
      upazila: "Tangail Sadar",
      district: "Tangail",
      division: "Dhaka",
      postcode: "1900",
    });
    expect(addressBody({ ...EMPTY_ADDRESS, line: "Ward 3", area: "Kachari" })).toEqual({
      line: "Ward 3",
      area: "Kachari",
    });
  });

  it("needs the house and area, a 4-digit postcode, a district in its division", () => {
    expect(addressProblems(full)).toEqual({});
    expect(addressProblems(EMPTY_ADDRESS)).toEqual({
      line: "Enter the house and road",
      area: "Enter the area",
    });
    expect(addressProblems({ ...full, postcode: "190", division: "Khulna" })).toEqual({
      postcode: "A postcode has 4 digits",
      district: "This district is not in that division",
    });
  });

  it("fills the division from the district and drops a district outside a new division", () => {
    expect(withDistrict(EMPTY_ADDRESS, "Bogura").division).toBe("Rajshahi");
    expect(withDivision(full, "Dhaka").district).toBe("Tangail");
    expect(withDivision(full, "Sylhet").district).toBe("");
  });

  it("reads a stored address as one line", () => {
    expect(addressLine({ ...full, landmark: "the mosque" })).toBe(
      "House 4, Road 2, College Road, Tangail Sadar, Tangail 1900 (near the mosque)",
    );
    expect(addressLine({ line: "", area: "Kachari Bazar" })).toBe("Kachari Bazar");
    expect(addressLine(null)).toBeNull();
  });
});

describe("address from the map (INT-11)", () => {
  const satmatha = {
    placeId: "p1",
    text: "Satmatha, Bogura",
    location: { lat: 24.8465, lng: 89.3773 },
    area: "Sadar",
    upazila: "Bogura Sadar",
    district: "Bogura",
    postcode: "5800",
  };

  it("fills the parts the map knows, with the pin and the district's division", () => {
    expect(placeToAddress(EMPTY_ADDRESS, satmatha)).toEqual({
      line: "Satmatha, Bogura",
      area: "Sadar",
      upazila: "Bogura Sadar",
      district: "Bogura",
      division: "Rajshahi",
      postcode: "5800",
      landmark: "",
      location: satmatha.location,
    });
  });

  it("keeps the house typed and what the map does not know", () => {
    const typed = { ...full, line: "House 4, Road 2" };
    const vague = { ...satmatha, area: null, upazila: null, district: "Nowhere", postcode: null };
    expect(placeToAddress(typed, vague)).toEqual({ ...typed, location: satmatha.location });
  });

  it("sends the pin, and asks for the district when a courier takes the parcel", () => {
    expect(addressBody({ ...full, location: satmatha.location }).location).toEqual(
      satmatha.location,
    );
    expect(addressProblems({ ...full, district: "" }, { needDistrict: true })).toEqual({
      district: "Choose the district",
    });
    expect(addressProblems({ ...full, district: "" })).toEqual({});
  });
});
