import { describe, expect, it } from "vitest";
import { isDue } from "./cheques";

describe("isDue", () => {
  it("is a pending cheque whose date has come", () => {
    expect(isDue({ status: "pending", dueDate: "2026-11-30" }, "2026-11-30")).toBe(true);
    expect(isDue({ status: "pending", dueDate: "2026-12-01" }, "2026-11-30")).toBe(false);
    expect(isDue({ status: "cleared", dueDate: "2026-11-01" }, "2026-11-30")).toBe(false);
  });
});
