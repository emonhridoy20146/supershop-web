import { permissionInfo } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { PERMISSION_NAMES } from "./permission-names";

/** Every key of PERMISSION_NAMES; the last check fails when one is added and not listed here. */
const NAMED = ["stock.adjust.approve", "supplier_payment.view"] as const;

describe("PERMISSION_NAMES", () => {
  it.each(NAMED)("names %s as the catalogue does", (key) => {
    expect(PERMISSION_NAMES[key]).toBe(permissionInfo(key).label);
  });

  it("lists every name it holds", () => {
    expect(Object.keys(PERMISSION_NAMES)).toEqual([...NAMED]);
  });
});
