import { describe, expect, it } from "vitest";
import { changedFields } from "./activity-timeline";

describe("changedFields", () => {
  it("lists only the fields that differ", () => {
    expect(changedFields({ name: "A", phone: null }, { name: "B", phone: null })).toEqual([
      { field: "name", from: "A", to: "B", list: false },
    ]);
  });

  it("shows an unset value as a dash, skips unset → unset, and handles a missing snapshot", () => {
    expect(changedFields(null, { name: "A", note: "" })).toEqual([
      { field: "name", from: "—", to: "A", list: false },
    ]);
  });

  it("reduces a changed list to what was removed and added", () => {
    expect(
      changedFields(
        { permissions: ["a.view", "b.view", "c.view"] },
        { permissions: ["a.view", "c.view", "d.view"] },
      ),
    ).toEqual([{ field: "permissions", from: "b.view", to: "d.view", list: true }]);
  });
});
