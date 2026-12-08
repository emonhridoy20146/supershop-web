import type { LabelScaleDto, LabelScalePluDto, ScalePluAttributesDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  BLOCK_FIXES,
  blocksText,
  capacityText,
  createBody,
  detailsBody,
  detailsProblems,
  EMPTY_SCALE,
  emptyLoad,
  formFromDetails,
  formFromScale,
  loadBody,
  loadProblems,
  loadText,
  MANUAL_BRIDGE,
  patchBody,
  pluPage,
  priceUnitText,
  refusalOf,
  scaleHref,
  scaleProblems,
  tareText,
  expiryText,
  verificationText,
  whereText,
} from "./model";

const ID = "01900000-0000-7000-8000-000000000001";
const BRANCH = "01900000-0000-7000-8000-000000000002";
const CHECKSUM_LENGTH = 64;
const CHECKSUM = "a".repeat(CHECKSUM_LENGTH);
const PORT = 5001;
const CODE_DIGITS = 5;
const MANY_PLUS = 1250;
const OVER = 5;
const UNDER = 4;
const ONE_SHORT = 2;
const TOO_LONG_NAME = 41;
const [PLU_ONE, PLU_TWO, PLU_THREE] = [1, 2, 3];
const PLU_COUNT = 3;
const CAPACITY = 4000;
const TARE_GRAMS = 250;
const PAGE_SIZE = 2;
const LOW_PRICE = 18_000;
const HIGH_PRICE = 95_000;
const MID_PRICE = 32_000;

const SCALE: LabelScaleDto = {
  id: ID,
  branchId: BRANCH,
  code: "FISH-1",
  name: "Fish counter",
  vendor: "digi",
  model: "SM-120",
  host: "192.168.1.40",
  port: PORT,
  categoryIds: [],
  pluCapacity: CAPACITY,
  weighingScaleId: null,
  verification: null,
  note: null,
  isActive: true,
  state: "never_loaded",
  blocks: [],
  current: null,
  lastLoad: null,
  lastGoodLoad: null,
  createdAt: "2026-12-08T10:00:00.000Z",
  updatedAt: "2026-12-08T10:00:00.000Z",
};

function plu(number: number, labelName: string, unitPricePaisa: number): LabelScalePluDto {
  return {
    plu: number,
    scaleCode: String(number).padStart(CODE_DIGITS, "0"),
    variantId: `v${number}`,
    sku: `SKU-${number}`,
    labelName,
    name: labelName,
    pricing: "weight",
    unitCode: "kg",
    unitPricePaisa,
    mrpPaisa: null,
    tareMilli: 0,
    useByDays: null,
    labelText: null,
  };
}

const PLUS = [
  plu(PLU_THREE, "Rui", MID_PRICE),
  plu(PLU_ONE, "Ilish", HIGH_PRICE),
  plu(PLU_TWO, "Pangas", LOW_PRICE),
];

describe("label-scale form (INT-12)", () => {
  it("needs a code, a name and a make, and a host for a port", () => {
    expect(scaleProblems(EMPTY_SCALE)).toMatchObject({
      vendor: "Choose the make",
      code: "Use 1 to 12 capitals, digits or dashes",
      name: "Give the scale a name",
    });
    const ready = { ...EMPTY_SCALE, code: "fish-1", name: "Fish counter", vendor: "digi" as const };
    expect(scaleProblems(ready)).toEqual({});
    expect(scaleProblems({ ...ready, port: "5001" }).host).toBe(
      "Give the host the port belongs to",
    );
    expect(scaleProblems({ ...ready, host: "192.168.1.40", port: "70000" }).port).toBe(
      "A port from 1 to 65535",
    );
    expect(scaleProblems({ ...ready, host: "http://x" }).host).toBe(
      "Enter an IP address or host name",
    );
    expect(scaleProblems({ ...ready, pluCapacity: "0" }).pluCapacity).toBe("From 1 to 99,999 PLUs");
  });

  it("sends the new scale with empty fields as none", () => {
    expect(
      createBody({ ...EMPTY_SCALE, code: "FISH-1", name: " Fish ", vendor: "cas" }, ID, BRANCH),
    ).toEqual({
      id: ID,
      branchId: BRANCH,
      code: "FISH-1",
      name: " Fish ",
      vendor: "cas",
      model: null,
      host: null,
      port: null,
      categoryIds: [],
      pluCapacity: CAPACITY,
      weighingScaleId: null,
      note: null,
    });
  });

  it("sends only what changed, with the version it was opened on", () => {
    const form = { ...formFromScale(SCALE), name: "Fish and meat", port: "" };
    expect(patchBody(form, SCALE)).toEqual({
      name: "Fish and meat",
      port: null,
      ifUnmodifiedSince: SCALE.updatedAt,
    });
  });
});

describe("what a scale screen says", () => {
  it("names where it is, how full it is and its last load", () => {
    expect(scaleHref(ID)).toBe(`/inventory/label-scales/${ID}`);
    expect(whereText(SCALE)).toBe("192.168.1.40:5001");
    expect(whereText({ host: null, port: null })).toBe(
      "Not on the network: its PLU file is imported by hand",
    );
    expect(capacityText(MANY_PLUS, CAPACITY)).toBe("1,250 of 4,000 PLUs");
    expect(loadText(null)).toBe("Never loaded");
    expect(
      loadText({
        status: "failed",
        checksum: CHECKSUM,
        pluCount: 0,
        error: "No answer",
        at: "2026-12-08T10:00:00.000Z",
      }),
    ).toContain("Failed: No answer, ");
  });

  it("says why it is blocked and how to fix it", () => {
    expect(verificationText(null)).toBe("Not linked to a weighing scale");
    expect(
      verificationText({
        serialNo: "S1",
        verificationNo: "BSTI-77",
        expiresOn: "2026-01-31",
        expired: true,
      }),
    ).toBe("Verification BSTI-77 expired on 31 Jan 2026");
    expect(blocksText(["unverified", "over_capacity"])).toBe(
      "Not linked to a verified weighing scale; More PLUs than the scale holds",
    );
    expect(BLOCK_FIXES.over_capacity).toContain("fewer categories");
    expect(
      refusalOf({ blocks: ["over_capacity", "bogus"], pluCount: OVER, pluCapacity: UNDER }),
    ).toEqual({ blocks: ["over_capacity"], inactive: false, pluCount: OVER, pluCapacity: UNDER });
    expect(refusalOf({ blocks: [], inactive: true })?.inactive).toBe(true);
    expect(refusalOf("nope")).toBeNull();
  });

  it("words a PLU's unit, tare and use-by days", () => {
    expect(priceUnitText({ pricing: "weight", unitCode: "kg" })).toBe("per kg");
    expect(priceUnitText({ pricing: "piece", unitCode: "pc" })).toBe("each");
    expect(tareText(0)).toBe("None");
    expect(tareText(TARE_GRAMS)).toBe("250 g");
    expect(expiryText(null)).toBe("None printed");
    expect(expiryText(1)).toBe("1 day");
  });
});

describe("the PLU list on the page", () => {
  it("finds, sorts and pages the PLUs", () => {
    const first = pluPage(PLUS, { q: "", sort: "plu", page: 1, pageSize: PAGE_SIZE });
    expect(first.total).toBe(PLU_COUNT);
    expect(first.rows.map((row) => row.plu)).toEqual([PLU_ONE, PLU_TWO]);
    expect(
      pluPage(PLUS, { q: "", sort: "-unitPricePaisa", page: 1, pageSize: PAGE_SIZE }).rows.map(
        (row) => row.labelName,
      ),
    ).toEqual(["Ilish", "Rui"]);
    expect(pluPage(PLUS, { q: "pang", sort: "plu", page: 1, pageSize: PAGE_SIZE }).rows).toEqual([
      PLUS[2],
    ]);
    expect(
      pluPage(PLUS, { q: "", sort: "labelName", page: PLU_TWO, pageSize: PAGE_SIZE }).rows,
    ).toEqual([PLUS[0]]);
  });
});

describe("a load recorded by hand", () => {
  const feed = { checksum: CHECKSUM, pluCount: PLU_COUNT };

  it("reports the list's checksum and the back office as the bridge", () => {
    expect(loadBody(emptyLoad(feed), feed, ID)).toEqual({
      id: ID,
      checksum: CHECKSUM,
      status: "loaded",
      pluCount: PLU_COUNT,
      error: null,
      bridge: MANUAL_BRIDGE,
    });
  });

  it("refuses a loaded count that differs from the list, and a failure without a reason", () => {
    expect(loadProblems(emptyLoad(feed), feed)).toEqual({});
    expect(
      loadProblems({ ...emptyLoad(feed), pluCount: String(ONE_SHORT) }, feed).pluCount,
    ).toContain("The list has 3 PLUs");
    expect(loadProblems({ status: "failed", pluCount: "0", error: " " }, feed)).toEqual({
      error: "Say why the load failed",
    });
    expect(loadProblems({ status: "failed", pluCount: "0", error: "Paper out" }, feed)).toEqual({});
  });
});

describe("PLU details of an SKU", () => {
  const details: ScalePluAttributesDto = {
    variantId: "v1",
    scaleCode: "00001",
    labelName: null,
    tareMilli: 0,
    useByDays: null,
    labelText: null,
    updatedAt: null,
  };

  it("sends empty fields as defaults and checks the limits", () => {
    const form = formFromDetails(details);
    expect(detailsBody(form, details)).toEqual({
      labelName: null,
      tareMilli: 0,
      useByDays: null,
      labelText: null,
    });
    expect(
      detailsBody(
        { ...form, tareGrams: "250" },
        { ...details, updatedAt: "2026-12-08T10:00:00.000Z" },
      ),
    ).toMatchObject({ tareMilli: TARE_GRAMS, ifUnmodifiedSince: "2026-12-08T10:00:00.000Z" });
    expect(detailsProblems({ ...form, tareGrams: "10000", useByDays: "0" }, details)).toEqual({
      tareGrams: "From 0 to 9,999 g",
      useByDays: "From 1 to 3,650 days, or empty",
    });
    expect(
      detailsProblems({ ...form, labelName: "x".repeat(TOO_LONG_NAME) }, details).labelName,
    ).toBe("At most 40 characters");
  });
});
