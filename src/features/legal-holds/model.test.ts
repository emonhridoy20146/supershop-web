import type { LegalHoldDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  newHoldHref,
  parseHoldPrefill,
  periodText,
  releaseBlock,
  subjectRoute,
  subjectText,
} from "./model";

const ID = "0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b";
const OTHER = "0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5c";

const params = (values: Record<string, string>) => new URLSearchParams(values);

const hold = (
  over: Partial<LegalHoldDto>,
): Pick<LegalHoldDto, "subjectType" | "documentType" | "subject" | "status" | "placedBy"> => ({
  subjectType: "customer",
  documentType: null,
  subject: { id: ID, label: "C000123 · Rahima Begum" },
  status: "active",
  placedBy: { id: ID, name: "Owner" },
  ...over,
});

describe("legal hold subject", () => {
  it("names the held record with its kind", () => {
    expect(subjectText(hold({}))).toBe("Customer · C000123 · Rahima Begum");
    expect(
      subjectText(
        hold({
          subjectType: "document",
          documentType: "sale",
          subject: { id: ID, label: "MN-C1-2627-000482" },
        }),
      ),
    ).toBe("Sale · MN-C1-2627-000482");
    expect(subjectText(hold({ subjectType: "business", subject: null }))).toBe("Whole business");
  });

  it("links the held record's own page", () => {
    expect(subjectRoute(hold({}))).toBe(`/customers/${ID}`);
    expect(subjectRoute(hold({ subjectType: "user" }))).toBe(`/settings/users/${ID}`);
    expect(subjectRoute(hold({ subjectType: "document", documentType: "supplier_invoice" }))).toBe(
      `/purchasing/invoices/${ID}`,
    );
    expect(subjectRoute(hold({ subjectType: "document", documentType: "consumer_case" }))).toBe(
      `/service/consumer-cases/${ID}`,
    );
    expect(subjectRoute(hold({ subjectType: "business", subject: null }))).toBeNull();
  });
});

describe("legal hold period", () => {
  it("says an open period keeps new records too", () => {
    expect(periodText("2026-01-01", null)).toBe("From 1 Jan 2026, and every record after");
    expect(periodText("2025-07-01", "2026-06-30")).toBe("1 Jul 2025 to 30 Jun 2026");
  });
});

describe("legal hold prefill", () => {
  it("round-trips a record from its own page", () => {
    const prefill = {
      subjectType: "document",
      documentType: "goods_receipt",
      subject: { id: ID, label: "GRN-MN-2627-000012" },
    } as const;
    const href = newHoldHref(prefill);
    expect(href.startsWith("/compliance/legal-holds/new?")).toBe(true);
    expect(parseHoldPrefill(new URL(href, "https://x.test").searchParams)).toEqual(prefill);
  });

  it("ignores anything malformed", () => {
    expect(parseHoldPrefill(params({}))).toBeNull();
    expect(
      parseHoldPrefill(params({ subjectType: "business", subjectId: ID, label: "x" })),
    ).toBeNull();
    expect(
      parseHoldPrefill(params({ subjectType: "customer", subjectId: "1", label: "x" })),
    ).toBeNull();
    expect(
      parseHoldPrefill(params({ subjectType: "customer", subjectId: ID, label: " " })),
    ).toBeNull();
    expect(
      parseHoldPrefill(
        params({ subjectType: "document", subjectId: ID, label: "x", documentType: "memo" }),
      ),
    ).toBeNull();
    expect(
      parseHoldPrefill(
        params({ subjectType: "supplier", subjectId: ID, label: "S1", documentType: "sale" }),
      ),
    ).toEqual({ subjectType: "supplier", documentType: null, subject: { id: ID, label: "S1" } });
  });
});

describe("legal hold release", () => {
  it("is someone else's when the rule asks for two people", () => {
    expect(releaseBlock(hold({}), ID, true)).toMatch(/another person/);
    expect(releaseBlock(hold({}), OTHER, true)).toBeNull();
    expect(releaseBlock(hold({}), ID, false)).toBeNull();
    expect(releaseBlock(hold({}), ID, null)).toBeNull();
    expect(releaseBlock(hold({ status: "released" }), ID, true)).toBeNull();
  });
});
