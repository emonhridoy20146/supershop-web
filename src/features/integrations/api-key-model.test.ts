import { API_KEY_SCOPES } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  apiKeyBody,
  apiKeyProblems,
  EMPTY_API_KEY,
  expiryDays,
  parseIps,
  scopeGroups,
  scopesText,
  type ApiKeyForm,
} from "./api-key-model";

const ID = "019a0000-0000-7000-8000-000000000001";
const BRANCH = "019a0000-0000-7000-8000-000000000002";
const CUSTOM_DAYS = 45;
const A_YEAR = 365;

const FORM: ApiKeyForm = {
  ...EMPTY_API_KEY,
  name: " Accounting sync ",
  scopes: ["sale.view", "branch.view"],
};

describe("parseIps", () => {
  it("splits on commas, spaces and new lines and drops repeats", () => {
    expect(parseIps(" 203.0.113.5, 203.0.113.6\n2001:db8::1  203.0.113.5\t")).toEqual([
      "203.0.113.5",
      "203.0.113.6",
      "2001:db8::1",
    ]);
    expect(parseIps("  ")).toEqual([]);
  });
});

describe("API key form", () => {
  it("needs a name and at least one right", () => {
    expect(apiKeyProblems(EMPTY_API_KEY)).toEqual({
      name: "Name the system that will use the key",
      scopes: "Choose at least one thing the key may do",
    });
    expect(apiKeyProblems(FORM)).toEqual({});
  });

  it("needs a branch when not every branch, a day count in range and real addresses", () => {
    expect(
      apiKeyProblems({
        ...FORM,
        allBranches: false,
        expiry: "custom",
        customDays: "731",
        allowedIps: "203.0.113.5, shop-pc",
      }),
    ).toEqual({
      branchIds: "Choose a branch",
      customDays: "A whole number of days from 1 to 730",
      allowedIps: "Not an IP address: shop-pc",
    });
    expect(apiKeyProblems({ ...FORM, expiry: "custom", customDays: "1.5" })).toHaveProperty(
      "customDays",
    );
  });

  it("works out the expiry", () => {
    expect(expiryDays({ expiry: "365", customDays: "" })).toBe(A_YEAR);
    expect(expiryDays({ expiry: "custom", customDays: String(CUSTOM_DAYS) })).toBe(CUSTOM_DAYS);
    expect(expiryDays({ expiry: "none", customDays: "9" })).toBeNull();
  });

  it("sends rights in catalogue order, branches only when limited", () => {
    expect(apiKeyBody(ID, { ...FORM, allowedIps: "203.0.113.5" })).toEqual({
      id: ID,
      name: "Accounting sync",
      scopes: ["branch.view", "sale.view"],
      branchIds: null,
      expiresInDays: A_YEAR,
      allowedIps: ["203.0.113.5"],
    });
    expect(
      apiKeyBody(ID, { ...FORM, allBranches: false, branchIds: [BRANCH], expiry: "none" }),
    ).toMatchObject({ branchIds: [BRANCH], expiresInDays: null });
  });
});

describe("scopeGroups", () => {
  it("lists every grantable right once, marking those the issuer lacks", () => {
    const groups = scopeGroups((scope) => scope !== "sale.view");
    const all = groups.flatMap((group) => group.scopes);
    expect(all.map((scope) => scope.value).toSorted()).toEqual([...API_KEY_SCOPES].toSorted());
    expect(all.find((scope) => scope.value === "sale.view")?.held).toBe(false);
    expect(all.find((scope) => scope.value === "branch.view")?.held).toBe(true);
    expect(groups.every((group) => group.label.length > 0)).toBe(true);
  });

  it("counts the rights", () => {
    expect(scopesText({ scopes: ["sale.view"] })).toBe(`1 of ${API_KEY_SCOPES.length} rights`);
  });
});
