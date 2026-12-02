import type { StoreLegalDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { legalFacts } from "./policies";

const legal: StoreLegalDto = {
  legalName: "SuperShop Ltd",
  tradeLicenceNo: "TRAD/DNCC/1234",
  vatRegistered: true,
  bin: "000123456-0101",
  tin: null,
  dbid: "DBID-77",
  refundPolicy: "",
  returnPolicy: "",
  deliveryTerms: "",
};

describe("legalFacts", () => {
  it("lists only the registrations the business has", () => {
    expect(legalFacts(legal)).toEqual([
      { label: "Trade licence", value: "TRAD/DNCC/1234" },
      { label: "VAT registration (BIN)", value: "000123456-0101" },
      { label: "DBID", value: "DBID-77" },
    ]);
  });

  it("does not show a BIN when the business is not VAT-registered", () => {
    expect(legalFacts({ ...legal, vatRegistered: false }).map((fact) => fact.label)).toEqual([
      "Trade licence",
      "DBID",
    ]);
  });
});
