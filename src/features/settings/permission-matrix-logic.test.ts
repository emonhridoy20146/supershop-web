import { PERMISSIONS, permissionInfo, type Permission } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { dependantsOf, permissionDiff, togglePermissions } from "./permission-matrix-logic";

const set = (...permissions: Permission[]) => new Set<Permission>(permissions);

describe("togglePermissions", () => {
  it("adds what a ticked permission requires and reports it", () => {
    const result = togglePermissions(set(), ["branch.manage"], true);
    expect([...result.next].sort()).toEqual(["branch.manage", "branch.view"]);
    expect(result.alsoChanged).toEqual(["branch.view"]);
  });

  it("drops every dependant when a permission is unticked", () => {
    const result = togglePermissions(set("branch.view", "branch.manage"), ["branch.view"], false);
    expect(result.next.size).toBe(0);
    expect(result.alsoChanged).toEqual(["branch.manage"]);
  });

  it("does not report permissions that were asked for together", () => {
    const result = togglePermissions(set(), ["branch.view", "branch.manage"], true);
    expect(result.alsoChanged).toEqual([]);
  });

  it("keeps any result closed under requires, whatever is toggled", () => {
    let current: ReadonlySet<Permission> = set();
    PERMISSIONS.forEach((permission, index) => {
      current = togglePermissions(current, [permission], index % 3 !== 0).next;
      for (const held of current)
        for (const required of permissionInfo(held).requires)
          expect(current.has(required), `${held} needs ${required}`).toBe(true);
    });
  });
});

describe("dependantsOf", () => {
  it("lists transitive dependants only", () => {
    expect(dependantsOf("branch.view")).toContain("branch.manage");
    expect(dependantsOf("branch.manage")).not.toContain("branch.view");
  });
});

describe("permissionDiff", () => {
  it("reports additions and removals in catalogue order", () => {
    const diff = permissionDiff(set("branch.view", "user.view"), set("branch.view", "role.view"));
    expect(diff).toEqual({ added: ["role.view"], removed: ["user.view"] });
  });
});
