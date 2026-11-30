import { describe, expect, it } from "vitest";
import { groupBySupplier, orderLines } from "@/features/purchasing/reorder";
import { daysLeftText } from "@/features/catalog/markdowns";
import { sortSignals } from "@/features/shifts/signals";
import { cronText, runDetail, runDuration } from "./jobs";

describe("background jobs", () => {
  it("says when a job runs", () => {
    expect(cronText("* * * * *")).toBe("Every minute");
    expect(cronText("5 * * * *")).toBe("Every hour at :05");
    expect(cronText("30 2 * * *")).toBe("Daily at 02:30");
    expect(cronText("40 7,15 * * *")).toBe("Daily at 07:40 and 15:40");
    expect(cronText("0 9 * * 1")).toBe("0 9 * * 1");
  });
  it("sums up a run", () => {
    expect(runDetail({ created: 3, skipped: 1, final: true })).toBe("created 3 · skipped 1");
    expect(runDetail({ notificationsSent: 2 })).toBe("notifications sent 2");
    expect(runDetail({ error: "connect ECONNREFUSED" })).toBe("connect ECONNREFUSED");
    expect(runDetail(null)).toBe("—");
    expect(
      runDuration({
        startedAt: "2026-11-30T08:00:00.000Z",
        finishedAt: "2026-11-30T08:00:01.250Z",
      }),
    ).toBe("1.3 s");
    expect(runDuration({ startedAt: "2026-11-30T08:00:00.000Z", finishedAt: null })).toBe(
      "running",
    );
  });
});

const suggestion = (
  variant: string,
  supplier: string | null,
  qty: number,
  cost: number | null,
) => ({
  variant: { id: variant, sku: variant, name: variant },
  supplier: supplier ? { id: supplier, code: supplier, name: supplier } : null,
  onHandMilli: 0,
  onOrderMilli: 0,
  dailySalesMilli: 1000,
  leadTimeDays: 3,
  minQtyMilli: null,
  maxQtyMilli: null,
  suggestedQtyMilli: qty,
  packFactorMilli: null,
  lastCostPaisa: cost,
  estimatedCostPaisa: null,
  reason: "out_of_stock" as const,
});

describe("reorder suggestions", () => {
  it("groups by supplier, products without one last", () => {
    const groups = groupBySupplier([
      suggestion("a", null, 1000, null),
      suggestion("b", "Zed", 1000, 10),
      suggestion("c", "Acme", 1000, 10),
      suggestion("d", "Zed", 1000, 10),
    ]);
    expect(groups.map((group) => group.supplier?.name ?? "none")).toEqual(["Acme", "Zed", "none"]);
    expect(groups[1]?.rows.map((row) => row.variant.id)).toEqual(["b", "d"]);
  });
  it("orders the chosen rows at their last cost", () => {
    const rows = [suggestion("a", "S", 6000, 2500), suggestion("b", "S", 1000, null)];
    expect(orderLines(rows, { a: 12000 as never, b: null })).toEqual([
      { variantId: "a", qtyMilli: 12000, costPaisa: 2500 },
    ]);
  });
});

describe("markdowns and signals", () => {
  it("says how long a batch has left", () => {
    expect(daysLeftText(0)).toBe("Expires today");
    expect(daysLeftText(1)).toBe("1 day left");
    expect(daysLeftText(5)).toBe("5 days left");
  });
  it("puts flagged cashiers first", () => {
    const row = (name: string, flags: string[]) =>
      ({
        cashier: { id: name, name },
        branch: { id: "b", code: "B", name: "B" },
        date: "2026-11-30",
        voids: 0,
        lineRemoves: 0,
        drawerOpens: 0,
        discountApprovals: 0,
        flags,
      }) as never;
    expect(
      sortSignals([row("Bina", []), row("Arif", []), row("Karim", ["voids"])]).map(
        (entry: { cashier: { name: string } }) => entry.cashier.name,
      ),
    ).toEqual(["Karim", "Arif", "Bina"]);
  });
});
