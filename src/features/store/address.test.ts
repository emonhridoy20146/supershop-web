import { describe, expect, it } from "vitest";
import {
  addressBody,
  addressLine,
  addressProblems,
  EMPTY_ADDRESS,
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
