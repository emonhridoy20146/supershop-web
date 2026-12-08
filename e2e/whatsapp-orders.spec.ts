import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { WhatsappConversationDetailDto, WhatsappConversationDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.E12 ONL-26 (D-208): a customer writes to the shop's WhatsApp number; the conversation is in
 * the agent console's queue, unread. The agent claims it, sees the text and the shared location,
 * replies, settles the order lines read from the message, places the order from the chat
 * (source WhatsApp, the conversation's branch) and closes the conversation.
 *
 * WhatsApp's webhook is signed with the app secret: run the API with WHATSAPP_PROVIDER=log and a
 * WHATSAPP_APP_SECRET, and give the same secret here as E2E_WHATSAPP_APP_SECRET.
 */
const SECRET = process.env.E2E_WHATSAPP_APP_SECRET ?? "";
test.skip(({ isMobile }) => isMobile, "Runs once; one conversation is enough");
test.skip(!SECRET, "Set E2E_WHATSAPP_APP_SECRET to the API's WHATSAPP_APP_SECRET");
test.beforeEach(requirePassword);

const STAMP_DIGITS = 8;
const PHONE_DIGITS = 7;
const LETTERS = "abcdefghij";
const LAT_E6 = 24848100;
const LNG_E6 = 89371200;
const MICRO = 1_000_000;
const OK = 200;
const SECONDS = 1000;

/** "20261208" → "cagbcbai": a word the order parser cannot read as a quantity. */
const lettersOf = (digits: string) =>
  [...digits].map((digit) => LETTERS[Number(digit)] ?? "a").join("");

/** WhatsApp calls the webhook with the customer's messages, signed with the app secret. */
async function deliver(page: Page, waId: string, name: string, messages: object[]) {
  const payload = JSON.stringify({
    entry: [
      {
        changes: [{ value: { contacts: [{ wa_id: waId, profile: { name } }], messages } }],
      },
    ],
  });
  const origin = new URL(page.url()).origin;
  const response = await page.request.fetch(`${origin}/api/v1/webhooks/whatsapp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Hub-Signature-256": `sha256=${createHmac("sha256", SECRET).update(payload).digest("hex")}`,
    },
    data: payload,
  });
  expect(response.status(), await response.text()).toBe(OK);
}

test("a WhatsApp message becomes an order placed from the chat", async ({ page }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const stamp = lettersOf(String(Date.now()).slice(-STAMP_DIGITS));
  const product = `Mustard oil ${stamp}`;
  const { api, branchId } = await productWithStock(page, { online: true, name: product });
  if (!branchId) throw new Error("The owner has no branch");
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.put("/settings/online.whatsappIntakeBranchId", { value: branchId });
  const phone = `0175${String(Date.now()).slice(-PHONE_DIGITS)}`;
  const waId = `88${phone}`;
  const shopper = `Shopper ${stamp}`;
  const at = () => String(Math.floor(Date.now() / SECONDS));
  await deliver(page, waId, shopper, [
    {
      id: `wamid.${uuidv7()}`,
      from: waId,
      timestamp: at(),
      type: "text",
      text: { body: `3 pcs ${product}\nsomething for the kids` },
    },
    {
      id: `wamid.${uuidv7()}`,
      from: waId,
      timestamp: at(),
      type: "location",
      location: {
        latitude: LAT_E6 / MICRO,
        longitude: LNG_E6 / MICRO,
        name: "Home",
        address: "Road 4, Bogura",
      },
    },
  ]);

  // The queue shows it, unread and not claimed.
  await page.goto("/online-orders");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "WhatsApp orders" }).click();
  await page.waitForURL((url) => url.pathname === "/online-orders/whatsapp");
  const row = page.getByRole("row").filter({ hasText: shopper });
  await expect(row).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(row.getByLabel("2 unread")).toBeVisible();
  await expect(row).toContainText("Nobody yet");
  await row.getByRole("link").first().click();

  // The agent claims it and reads the text and the location.
  await expect(page.getByRole("heading", { name: `${shopper} (${phone})` })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  const thread = page.getByRole("list", { name: "Messages", exact: true });
  await expect(thread).toContainText(`3 pcs ${product}`);
  await expect(thread.locator('a[href*="google.com/maps"]')).toHaveAttribute(
    "href",
    "https://www.google.com/maps/search/?api=1&query=24.848100,89.371200",
  );
  await page.getByRole("button", { name: "Claim" }).click();
  await expect(page.getByText("It is yours now")).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(page.getByRole("button", { name: "Claim" })).toHaveCount(0);

  // A reply inside the 24-hour window.
  await expect(page.getByText("left to reply", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Type a reply")).toBeVisible();
  await page.getByLabel("Reply").fill("We have it. Placing your order now.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(thread).toContainText("We have it. Placing your order now.", {
    timeout: ROUND_TRIP_MS,
  });

  // The lines read from the message: the oil, 3 of them; the rest is left out.
  const lines = page.getByRole("list", { name: "Order lines read from the messages" });
  const oil = lines.getByRole("listitem").filter({ hasText: `3 pcs ${product}` });
  await expect(oil.getByRole("combobox", { name: "Product" })).toContainText(product, {
    timeout: FIRST_LOAD_MS,
  });
  await expect(oil.getByLabel("Quantity")).toHaveValue("3");
  const other = lines.getByRole("listitem").filter({ hasText: "something for the kids" });
  await other.getByRole("combobox", { name: "Product" }).click();
  await page.getByRole("option", { name: "Leave this line out" }).click();
  await page.getByRole("button", { name: "Make the order (1 product)" }).click();

  // The order form is filled from the chat, at the conversation's branch.
  await expect(page.getByRole("heading", { name: "Order from WhatsApp" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("Taken by: WhatsApp")).toBeVisible();
  await expect(page.getByText(product)).toBeVisible();
  await page.getByRole("combobox", { name: "How", exact: true }).click();
  await page.getByRole("option", { name: "Pickup at the shop" }).click();
  await page.getByRole("button", { name: "Place the order" }).click();
  await expect(
    page.getByText("placed. Tell the customer in the chat.", { exact: false }),
  ).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await page.waitForURL((url) => url.pathname.startsWith("/online-orders/whatsapp/"));
  const orders = page.getByRole("list", { name: "Orders from this chat" });
  await expect(orders.getByRole("link")).toHaveCount(1, { timeout: FIRST_LOAD_MS });

  // The order is the customer's, from WhatsApp, linked to this conversation.
  const conversationId = new URL(page.url()).pathname.split("/").at(-1) ?? "";
  const conversation = await api.get<WhatsappConversationDetailDto>(
    `/whatsapp-inbox/${conversationId}`,
  );
  const [order] = conversation.orders;
  if (!order) throw new Error("The conversation has no order");
  const placed = await api.get<{ source: string; branch: { id: string } }>(`/orders/${order.id}`);
  expect(placed).toMatchObject({ source: "whatsapp", branch: { id: branchId } });
  await expect(
    page.getByRole("link", { name: conversation.customer?.name ?? shopper }),
  ).toBeVisible();

  // Done: closed, and out of the open queue.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Close" }).click();
  await expect(page.getByText("This conversation is closed")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  const open = await api.get<WhatsappConversationDto[]>("/whatsapp-inbox?status=open&pageSize=100");
  expect(open.some((entry) => entry.id === conversationId)).toBe(false);
});
