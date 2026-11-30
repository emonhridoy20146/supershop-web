import { PosDataError, type QueuedBill } from "@supershop/pos-ui";
import type { ReceiptDto } from "@supershop/shared";
import { describe, expect, it, vi } from "vitest";
import { backoffMs, memoryStore, OfflineOutbox } from "./offline-outbox";

const bill = (id: string, queuedAt: string, userId = "u1"): QueuedBill => ({
  id,
  userId,
  userName: userId === "u1" ? "Rina" : "Karim",
  branchId: "b1",
  body: {
    id,
    lines: [{ id: `${id}-l`, variantId: "v1", qtyMilli: 1000, counterUnitPricePaisa: 9000 }],
    payments: [{ method: "cash", amountPaisa: 9000 }],
    expectedTotalPaisa: 9000,
    origin: "offline",
    soldAt: queuedAt,
  },
  receipt: { invoiceNo: `OFF-${id}` } as ReceiptDto,
  totalPaisa: 9000,
  queuedAt,
  attempts: 0,
  lastError: null,
  refused: null,
});

const outboxWith = (bills: QueuedBill[], upload: (bill: QueuedBill) => Promise<unknown>) => {
  let now = 1_000_000;
  const store = memoryStore(bills);
  const outbox = new OfflineOutbox({ store, userId: "u1", branchId: "b1", upload, now: () => now });
  return { outbox, store, advance: (ms: number) => (now += ms) };
};

describe("backoffMs", () => {
  it("starts at 5 seconds and doubles up to 5 minutes", () => {
    expect([1, 2, 3, 7, 20].map(backoffMs)).toEqual([5_000, 10_000, 20_000, 300_000, 300_000]);
  });
});

describe("OfflineOutbox", () => {
  it("sends this cashier's bills oldest first and forgets each one the server took", async () => {
    const sent: string[] = [];
    const { outbox, store } = outboxWith(
      [
        bill("b", "2026-11-30T05:02:00Z"),
        bill("a", "2026-11-30T05:01:00Z"),
        bill("c", "2026-11-30T05:00:00Z", "u2"),
      ],
      async (entry) => sent.push(entry.id),
    );
    await outbox.uploadNow();
    expect(sent).toEqual(["a", "b"]);
    expect((await store.all()).map((entry) => entry.id)).toEqual(["c"]);
    expect(outbox.snapshot()).toMatchObject({ online: true, uploading: false });
  });

  it("keeps the order when the server cannot be reached, and waits before the next try", async () => {
    const upload = vi.fn(async () => {
      throw new PosDataError("Cannot reach the server.", null, null, 0);
    });
    const { outbox, advance } = outboxWith(
      [bill("a", "2026-11-30T05:01:00Z"), bill("b", "2026-11-30T05:02:00Z")],
      upload,
    );
    await outbox.uploadNow();
    expect(upload).toHaveBeenCalledTimes(1);
    expect(outbox.snapshot().online).toBe(false);
    expect(outbox.snapshot().bills[0]).toMatchObject({ id: "a", attempts: 1, refused: null });
    await outbox.uploadNow(false);
    expect(upload).toHaveBeenCalledTimes(1);
    advance(5_000);
    await outbox.uploadNow(false);
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("keeps a refused bill for a manager and goes on with the next", async () => {
    const sent: string[] = [];
    const { outbox, store } = outboxWith(
      [bill("a", "2026-11-30T05:01:00Z"), bill("b", "2026-11-30T05:02:00Z")],
      async (entry) => {
        if (entry.id === "a")
          throw new PosDataError(
            "This bill is older than 24 hours",
            "OFFLINE_UPLOAD_TOO_OLD",
            null,
            422,
          );
        sent.push(entry.id);
      },
    );
    await outbox.uploadNow();
    expect(sent).toEqual(["b"]);
    const [kept] = await store.all();
    expect(kept).toMatchObject({ id: "a", refused: { rule: "OFFLINE_UPLOAD_TOO_OLD" } });
    await outbox.uploadNow();
    expect(sent).toEqual(["b"]);
    await outbox.discard("a");
    expect(await store.all()).toEqual([]);
  });

  it("retries a bill refused only because the sign-in lapsed", async () => {
    const { outbox } = outboxWith([bill("a", "2026-11-30T05:01:00Z")], async () => {
      throw new PosDataError("Sign in again", null, null, 401);
    });
    await outbox.uploadNow();
    expect(outbox.snapshot().bills[0]).toMatchObject({ attempts: 1, refused: null });
    await expect(outbox.discard("a")).rejects.toThrow(/Only a refused bill/);
  });

  it("keeps a new bill durably and marks the counter offline", async () => {
    const { outbox, store } = outboxWith([], async () => undefined);
    await outbox.add(bill("n", "2026-11-30T05:05:00Z"));
    expect((await store.all()).map((entry) => entry.id)).toEqual(["n"]);
    expect(outbox.snapshot()).toMatchObject({ online: false, bills: [{ id: "n" }] });
  });
});
