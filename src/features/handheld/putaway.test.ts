import type { BinDto, PutawayTaskDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { enqueue, isOffline, parseQueue, type QueuedPutaway } from "./putaway-queue";
import { nextLine } from "./pick";
import { enqueuePick, parsePickQueue } from "./pick-queue";
import { binByCode, tasksBySku } from "./scan-match";

const entry = (taskId: string, binCode = "A-01-01-1"): QueuedPutaway => ({
  taskId,
  binId: `bin-${binCode}`,
  binCode,
  label: `Rice → ${binCode}`,
  queuedAt: "2026-12-02T10:00:00.000Z",
});

describe("handheld put-away queue (05 §6)", () => {
  it("reads back what it stored and drops anything unreadable", () => {
    const stored = [entry("t1"), { ...entry("t2"), qtyMilli: 2_000 }];
    expect(parseQueue(JSON.stringify(stored))).toEqual(stored);
    expect(parseQueue(null)).toEqual([]);
    expect(parseQueue("not json")).toEqual([]);
    expect(parseQueue(JSON.stringify({ taskId: "t1" }))).toEqual([]);
    expect(
      parseQueue(
        JSON.stringify([entry("t1"), { taskId: "t2" }, { ...entry("t3"), qtyMilli: 1.5 }]),
      ),
    ).toEqual([entry("t1")]);
  });

  it("keeps one put-away per task, the latest", () => {
    const queue = enqueue([entry("t1"), entry("t2")], entry("t1", "B-02-01-1"));
    expect(queue.map((queued) => `${queued.taskId}:${queued.binCode}`)).toEqual([
      "t2:A-01-01-1",
      "t1:B-02-01-1",
    ]);
  });

  it("queues only when the server was not reached", () => {
    expect(isOffline(new ApiError(0, "INTERNAL", "offline", null, null))).toBe(true);
    expect(isOffline(new TypeError("Failed to fetch"))).toBe(true);
    expect(isOffline(new ApiError(422, "BUSINESS_RULE", "Full", null, "r1"))).toBe(false);
  });
});

describe("handheld scan matching", () => {
  const task = (id: string, sku: string) => ({ id, variant: { sku } }) as unknown as PutawayTaskDto;
  const bin = (code: string) => ({ id: code, code }) as unknown as BinDto;

  it("finds the tasks of a scanned SKU, whatever the case", () => {
    const tasks = [task("a", "P000005"), task("b", "P000007"), task("c", "P000005")];
    expect(tasksBySku(tasks, " p000005 ").map((found) => found.id)).toEqual(["a", "c"]);
    expect(tasksBySku(tasks, "8901234567890")).toEqual([]);
  });

  it("finds the bin a label names", () => {
    const bins = [bin("A-01-01-1"), bin("A-01-01-2")];
    expect(binByCode(bins, "a-01-01-2")?.code).toBe("A-01-01-2");
    expect(binByCode(bins, "Z-9")).toBeNull();
  });
});

describe("handheld picking (WMS-05)", () => {
  const line = (id: string, lineNo: number, pickedMilli: number | null) => ({
    id,
    lineNo,
    pickedMilli,
  });

  it("walks to the first line not picked or waiting to send, in walking order", () => {
    const lines = [line("c", 3, null), line("a", 1, 2_000), line("b", 2, null)];
    expect(nextLine(lines, new Set())?.id).toBe("b");
    expect(nextLine(lines, new Set(["b"]))?.id).toBe("c");
    expect(nextLine(lines, new Set(["b", "c"]))).toBeNull();
  });

  it("keeps one queued count per line, the latest", () => {
    const entry = (lineId: string, pickedMilli: number) => ({
      listId: "l",
      lineId,
      body: { pickedMilli, productCode: "P1" },
      label: lineId,
      queuedAt: "2026-12-02T10:00:00.000Z",
    });
    const queue = enqueuePick([entry("x", 1_000), entry("y", 2_000)], entry("x", 3_000));
    expect(queue.map((queued) => `${queued.lineId}:${queued.body.pickedMilli}`)).toEqual([
      "y:2000",
      "x:3000",
    ]);
    expect(parsePickQueue(JSON.stringify(queue))).toEqual(queue);
    expect(parsePickQueue(JSON.stringify([{ lineId: "x" }]))).toEqual([]);
  });
});
