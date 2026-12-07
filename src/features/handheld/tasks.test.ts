import { describe, expect, it } from "vitest";
import { HANDHELD_TASKS, tasksFor } from "./tasks";

describe("handheld tasks", () => {
  it("offers only the screens the person may open", () => {
    expect(tasksFor(() => false)).toEqual([]);
    expect(
      tasksFor((permission) => permission === "order.deliver").map((task) => task.href),
    ).toEqual(["/m/delivery"]);
    expect(
      tasksFor((permission) => permission === "putaway.perform").map((task) => task.href),
    ).toEqual(["/m/putaway"]);
    expect(
      tasksFor((permission) => permission === "pick.perform").map((task) => task.href),
    ).toEqual(["/m/pick"]);
    expect(
      tasksFor((permission) => permission === "shipment.receive").map((task) => task.href),
    ).toEqual(["/m/receive"]);
    expect(tasksFor((permission) => permission === "stock.count").map((task) => task.href)).toEqual(
      ["/m/count"],
    );
    expect(
      tasksFor((permission) => permission === "farm.collect").map((task) => task.href),
    ).toEqual(["/m/farm"]);
    expect(
      tasksFor((permission) => permission === "field_sales.access").map((task) => task.href),
    ).toEqual(["/m/field-sales"]);
    expect(tasksFor((permission) => permission === "hr.self").map((task) => task.href)).toEqual([
      "/m/me",
    ]);
  });

  it("keeps every task under /m/", () => {
    for (const task of HANDHELD_TASKS) expect(task.href).toMatch(/^\/m\/[a-z-]+$/);
  });
});
