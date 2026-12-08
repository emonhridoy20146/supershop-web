import type { Page } from "@playwright/test";
import type { OrderDto } from "@supershop/shared";
import { apiLogMark, doorCodeAfter, productWithStock, uuidv7 } from "./helpers";

const FEE_PAISA = 3_000;
const STAMP_DIGITS = 6;

/** How far a new phone order is taken before it is handed back. */
export type OrderStage = "confirmed" | "packed";

/**
 * A cash-on-delivery phone order for a new customer in its own delivery zone, taken to
 * `stage`: confirmed (waiting to be picked) or packed (waiting for a rider).
 */
export async function phoneOrder(page: Page, qtyMilli: number, stage: OrderStage) {
  const { api, variantId, branchId, name } = await productWithStock(page, { online: true });
  if (!branchId) throw new Error("The owner has no branch");
  const me = await api.get<{ user: { id: string } }>("/auth/me");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const area = `E2E order ${stamp}`;
  const phone = `01744${stamp}`;
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.riderCashLimitPaisa", { value: 0, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: FEE_PAISA,
    minOrderPaisa: 0,
  });
  const placed = await api.post<OrderDto>("/orders", {
    id: uuidv7(),
    branchId,
    source: "phone",
    customer: { phone, name: "E2E Order" },
    fulfilment: "delivery",
    speed: "next_day",
    address: { line: "House 4", area },
    paymentMethod: "cod",
    lines: [{ variantId, qtyMilli }],
  });
  await api.post(`/orders/${placed.id}/confirm`, {});
  if (stage === "packed") {
    await api.post(`/orders/${placed.id}/start-picking`, {});
    await api.post(`/orders/${placed.id}/pick`, {
      lines: placed.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
    });
    await api.post(`/orders/${placed.id}/pack`, {});
  }
  return { api, placed, phone, branchId, variantId, name, me: me.user.id };
}

/**
 * A phone order taken all the way to delivered (the door code read from the development SMS),
 * so the customer can report a problem with it (ONL-24).
 */
export async function deliveredOrder(page: Page, qtyMilli: number) {
  const { api, placed, phone, me } = await phoneOrder(page, qtyMilli, "packed");
  await api.post(`/orders/${placed.id}/assign`, { userId: me });
  const sent = apiLogMark();
  await api.post(`/orders/${placed.id}/dispatch`, {});
  const code = await doorCodeAfter(sent, phone);
  const out = await api.get<OrderDto>(`/orders/${placed.id}`);
  await api.post(`/orders/${placed.id}/deliver`, { codCollectedPaisa: out.codDuePaisa, otp: code });
  const item = placed.items[0];
  if (!item) throw new Error("The order has no item");
  return { api, placed, phone, item };
}
