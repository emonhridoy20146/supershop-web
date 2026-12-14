import { describe, expect, it } from "vitest";
import { approvalByMaker, selfApprovalSuffix } from "./self-approval";

const person = (id: string, mayApproveOwn: boolean) => ({ user: { id }, mayApproveOwn });

describe("approval by the document's maker (D-272)", () => {
  it("lets the owner approve their own document, as a self-approval", () => {
    expect(approvalByMaker(person("owner", true), ["owner"])).toEqual({
      allowed: true,
      self: true,
    });
  });

  it("keeps everyone else, and the owner with the setting off, to a second person", () => {
    expect(approvalByMaker(person("clerk", false), ["clerk"])).toEqual({
      allowed: false,
      self: true,
    });
    expect(approvalByMaker(person("owner", false), [null, "owner"]).allowed).toBe(false);
  });

  it("is an ordinary approval for a document someone else made", () => {
    expect(approvalByMaker(person("clerk", false), ["owner"])).toEqual({
      allowed: true,
      self: false,
    });
  });
});

describe("a document's history (D-272)", () => {
  it("says when the maker approved it", () => {
    expect(selfApprovalSuffix({ id: "owner" }, { id: "owner" })).toBe(" (self-approval)");
    expect(selfApprovalSuffix({ id: "clerk" }, { id: "owner" })).toBe("");
    expect(selfApprovalSuffix(null, { id: "owner" })).toBe("");
  });
});
