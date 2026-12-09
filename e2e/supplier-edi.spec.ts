import { expect, request, test, type APIRequestContext, type Page } from "@playwright/test";
import {
  apiOf,
  productWithStock,
  purchaser,
  requirePassword,
  signIn,
  staffMember,
  uuidv7,
} from "./helpers";

/**
 * 7.E15 on API b60ac6d (SRM-12, D-213): the owner connects a supplier by EDI from its page (the
 * form refuses a bad partner id and a bad IP), gets the key once; an approved order goes out as an
 * ORDERS message the supplier's system collects; the supplier sends an order response that is
 * accepted and one that is refused, read in the message log; the order is sent again; a new key
 * locks the old one out; the connection is switched off with a reason; a purchaser who may only
 * look sees it read-only.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 15_000;
const LONG_TEST_MS = 300_000;
const ORDER_QTY_MILLI = 10_000;
const ORDER_COST_PAISA = 4_000;
const PHONE_DIGITS = 6;
const BASE36 = 36;
const UNAUTHORISED = 401;
const PARTNER = "/api/v1/edi-partner";
/**
 * The despatch advice message's heading: "Despatch advice / ASN (DESADV) · A-…" matches,
 * "Order response (ORDRSP) · R-…" does not.
 * https://regex101.com/?regex=%5EDespatch%20advice&testString=Despatch%20advice%20%2F%20ASN%20(DESADV)
 */
const DESPATCH_HEADING = /^Despatch advice/u;

interface Outbox {
  data: { id: string; documentType: string; payload: string }[];
}
interface Inbound {
  data: { results: { status: string; error: string | null; entity: { id: string } | null }[] };
}

/** The supplier's own system: no shop cookies, only its EDI key. */
async function supplierSystem(page: Page, key: string): Promise<APIRequestContext> {
  return request.newContext({
    baseURL: new URL(page.url()).origin,
    extraHTTPHeaders: { Authorization: `Bearer ${key}` },
  });
}

/** Reads the secret shown once in the open dialog, then closes it. */
async function takeSecret(page: Page, title: string, what: string): Promise<string> {
  const dialog = page.getByRole("dialog", { name: title });
  await expect(dialog).toBeVisible({ timeout: ROUND_TRIP_MS });
  await dialog.getByRole("button", { name: `Show ${what}` }).click();
  const secret = (await dialog.getByLabel(what, { exact: true }).textContent())?.trim() ?? "";
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  return secret;
}

test("supplier EDI: connect, order out, documents in, resend, new key, switch off", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("No branch");
  const stamp = Date.now().toString(BASE36).toUpperCase();
  const supplier = await api.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E EDI supplier ${stamp}`,
  });
  const portalUser = `E2E EDI system ${stamp}`;
  await api.post(`/suppliers/${supplier.id}/users`, {
    id: uuidv7(),
    name: portalUser,
    phone: `01788${Date.now().toString().slice(-PHONE_DIGITS)}`,
  });

  // From the supplier's EDI tab, with the supplier already chosen.
  await page.goto(`/suppliers/${supplier.id}?tab=edi`);
  await expect(page.getByText("Not connected by EDI")).toBeVisible({ timeout: FIRST_LOAD_MS });
  await page.getByRole("link", { name: "Connect a supplier" }).click();
  await expect(page.getByRole("heading", { name: "Connect a supplier" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByLabel("Acts as portal user").click();
  await page.getByRole("option", { name: portalUser }).click();
  await page.getByLabel("Format").click();
  await page.getByRole("option", { name: "JSON (SuperShop canonical)" }).click();
  await page.getByLabel("Supplier's EDI id").fill("ACME LTD");
  await page.getByLabel("Allowed IP addresses").fill("10.0.0");
  await page.getByRole("button", { name: "Connect and issue the key" }).click();
  await expect(page.getByText("Letters, digits and . - _ / only")).toBeVisible();
  await expect(page.getByText("10.0.0 is not an IP address")).toBeVisible();
  await page.getByLabel("Supplier's EDI id").fill(`E2E-${stamp}`);
  await page.getByLabel("Allowed IP addresses").fill("");
  await page.getByRole("button", { name: "Connect and issue the key" }).click();
  const key = await takeSecret(page, "Step 1 of 2: the EDI key", "EDI key");
  expect(key.startsWith("sse_")).toBe(true);
  await takeSecret(page, "Step 2 of 2: the signing secret", "signing secret");
  await expect(page.getByRole("heading", { name: `EDI with ${supplier.name}` })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByText("The supplier collects them").first()).toBeVisible();
  const connectionUrl = page.url();

  // A purchaser drafts an order, the owner approves it: it goes out by EDI.
  const buyer = await purchaser(browser, page, branchId);
  const order = await apiOf(buyer, () => branchId).post<{ id: string }>("/purchase-orders", {
    id: uuidv7(),
    supplierId: supplier.id,
    lines: [{ variantId, qtyMilli: ORDER_QTY_MILLI, costPaisa: ORDER_COST_PAISA }],
  });
  await buyer.context().close();
  const approved = await api.post<{ number: string }>(`/purchase-orders/${order.id}/approve`, {
    acknowledgeWarnings: true,
  });
  await page.goto(`/purchasing/orders/${order.id}?tab=edi`);
  const orderMessages = page.getByRole("list", { name: "EDI messages" });
  await expect(orderMessages).toContainText("Purchase order (ORDERS)", { timeout: FIRST_LOAD_MS });
  await expect(orderMessages).toContainText("Waiting");

  // The supplier's system collects it, answers it, and sends one for an order not its own.
  const system = await supplierSystem(page, key);
  const outbox = (await (await system.get(`${PARTNER}/outbox`)).json()) as Outbox;
  expect(outbox.data.map((message) => message.documentType)).toContain("order");
  const answer = (await (
    await system.post(`${PARTNER}/inbox`, {
      data: {
        type: "order_response",
        ref: `R-${stamp}`,
        orderNumber: approved.number,
        response: "confirmed",
      },
    })
  ).json()) as Inbound;
  expect(answer.data.results[0]?.status).toBe("accepted");
  const despatch = (await (
    await system.post(`${PARTNER}/inbox`, {
      data: {
        type: "asn",
        ref: `A-${stamp}`,
        despatchNo: `D-${stamp}`,
        orderNumber: approved.number,
        lines: [{ lineNo: 1, qtyMilli: ORDER_QTY_MILLI }],
      },
    })
  ).json()) as Inbound;
  const asnId = despatch.data.results[0]?.entity?.id;
  expect(despatch.data.results[0]?.error ?? null).toBeNull();
  if (!asnId) throw new Error("The despatch advice made no shipping notice");
  const wrong = (await (
    await system.post(`${PARTNER}/inbox`, {
      data: {
        type: "order_response",
        ref: `X-${stamp}`,
        orderNumber: "PO-NOPE",
        response: "confirmed",
      },
    })
  ).json()) as Inbound;
  expect(wrong.data.results[0]?.status).toBe("rejected");

  // The shipping notice it made says it came by EDI and links the message.
  await page.goto(`/purchasing/asns/${asnId}`);
  await page.getByRole("link", { name: `By EDI · D-${stamp}` }).click({ timeout: FIRST_LOAD_MS });
  await expect(page.getByRole("heading", { name: DESPATCH_HEADING })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });

  // The log: the refused response says why; the order, now delivered, is sent again.
  await page.goto(connectionUrl);
  const table = page.getByRole("table", { name: "EDI messages" });
  await expect(table).toContainText("Rejected", { timeout: FIRST_LOAD_MS });
  await expect(table).toContainText("Delivered");
  await table.getByRole("row").filter({ hasText: "Rejected" }).click();
  await expect(page.getByText("Why", { exact: true })).toBeVisible({ timeout: FIRST_LOAD_MS });
  await expect(page.getByText("PO-NOPE").first()).toBeVisible();
  await expect(page.getByLabel("Message content")).toContainText("order_response");
  await expect(page.getByRole("button", { name: "Send again" })).toHaveCount(0);
  await page.goto(`/purchasing/orders/${order.id}?tab=edi`);
  await orderMessages.getByRole("link", { name: "Purchase order (ORDERS)" }).click();
  await expect(page.getByText("Delivered").first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  await page.getByRole("button", { name: "Send again" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send again" }).click();
  await expect(page.getByText("is queued to send again")).toBeVisible({ timeout: ROUND_TRIP_MS });

  // A new key: the old one stops at once.
  await page.goto(connectionUrl);
  await page.getByRole("button", { name: "Issue a new EDI key" }).click({ timeout: FIRST_LOAD_MS });
  await page.getByRole("dialog").getByRole("button", { name: "Issue a new key" }).click();
  const newKey = await takeSecret(page, "New EDI key", "EDI key");
  expect(newKey).not.toBe(key);
  expect((await system.get(`${PARTNER}/outbox`)).status()).toBe(UNAUTHORISED);
  await system.dispose();

  // Switched off, with a reason.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Switch off" }).click();
  const off = page.getByRole("dialog");
  await off.getByLabel("Reason").fill("The supplier is changing EDI provider");
  await off.getByRole("button", { name: "Switch off" }).click();
  // The dialog first: the typed reason is also the textarea's text while it is open.
  await expect(off).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(
    page.getByText("The supplier is changing EDI provider", { exact: true }),
  ).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  // Someone who may only look: no connecting, settings read only.
  const viewer = await staffMember(browser, page, branchId, {
    roleKey: "e2e-edi-viewer",
    permissions: ["supplier.view", "supplier.edi.view"],
    label: "EDI viewer",
  });
  await viewer.page.goto("/purchasing/edi");
  await expect(viewer.page.getByRole("heading", { name: "Supplier EDI" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(viewer.page.getByRole("link", { name: "Connect a supplier" })).toHaveCount(0);
  // Search finds the connection by supplier name, and the despatch advice by its number.
  await viewer.page.getByPlaceholder("Search supplier or partner id").fill(supplier.name);
  await expect(viewer.page.getByRole("row").filter({ hasText: supplier.name }).first()).toBeVisible(
    { timeout: FIRST_LOAD_MS },
  );
  await viewer.page.goto("/purchasing/edi/messages");
  await viewer.page.getByPlaceholder("Search reference or document number").fill(`D-${stamp}`);
  const found = viewer.page.getByRole("table", { name: "EDI messages" }).getByRole("row");
  await expect(found.filter({ hasText: supplier.name }).first()).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await viewer.page.goto(`${new URL(connectionUrl).pathname}?tab=settings`);
  await expect(viewer.page.getByText("Read only")).toBeVisible({ timeout: FIRST_LOAD_MS });
});
