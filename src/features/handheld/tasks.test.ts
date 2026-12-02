import { describe, expect, it } from "vitest";
import { HANDHELD_TASKS, tasksFor } from "./tasks";

describe("handheld tasks", () => {
  it("offers only the screens the person may open", () => {
    expect(tasksFor(() => false)).toEqual([]);
    expect(
      tasksFor((permission) => permission === "order.deliver").map((task) => task.href),
    ).toEqual(["/m/delivery"]);
  });

  it("keeps every task under /m/", () => {
    for (const task of HANDHELD_TASKS) expect(task.href).toMatch(/^\/m\/[a-z-]+$/);
  });
});
