import { createHmac } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import type { ApiKeyDto, WebhookDeliveryDto, WebhookDto } from "@supershop/shared";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.23 web (INT-05, D-183): integration settings.
 * 1. An API key is issued with read-only rights; it is shown once, reads data as a bearer token,
 *    is refused a write, and stops working when revoked.
 * 2. A webhook sends to a local receiver: the test ping and a real event (a customer created) arrive
 *    signed with the secret shown once; after rotating, both secrets sign; turning it off shows.
 * The API must run with WEBHOOK_ALLOW_PRIVATE_HOSTS=true (the receiver is on 127.0.0.1).
 */
test.skip(({ isMobile }) => isMobile, "Runs once; issues keys and webhooks");
test.beforeEach(requirePassword);

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4100";
const HTTP_OK = 200;
/** WEBHOOK_SIGNATURE_HEADER and WEBHOOK_TIMESTAMP_HEADER (shared is types-only in e2e). */
const WEBHOOK_SIGNATURE_HEADER = "x-supershop-signature";
const WEBHOOK_TIMESTAMP_HEADER = "x-supershop-timestamp";
const HTTP_FORBIDDEN = 403;
const HTTP_UNAUTHORISED = 401;
const PING_AND_EVENT = 2;
/** The `webhook-deliver` job runs every minute. */
const JOB_WAIT_MS = 90_000;
const WEBHOOK_TEST_MS = 180_000;

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(button.or(more).first()).toBeVisible();
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

/** Reveals the secret in the shown-once dialog, reads it and closes the dialog. */
async function readSecret(page: Page, what: string): Promise<string> {
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("This is the only time it is shown")).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await dialog.getByRole("button", { name: `Show ${what}` }).click();
  const secret = (await dialog.getByLabel(what, { exact: true }).textContent()) ?? "";
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  return secret.trim();
}

test("an API key reads with its rights, is refused a write, and stops when revoked", async ({
  page,
  request,
}) => {
  await signIn(page);
  const stamp = String(Date.now());
  const name = `E2E accounting ${stamp}`;

  await page.goto("/settings/api-keys");
  await expect(page.getByRole("heading", { name: "API keys", exact: true })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("link", { name: "Issue API key" }).first().click();
  await expect(page.getByRole("heading", { name: "Issue API key" })).toBeVisible();

  // A name alone: rights are asked for; a made-up address is refused.
  await page.locator("#key-name").fill(name);
  await page.locator("#key-ips").fill("shop-pc");
  await page.getByRole("button", { name: "Issue key" }).click();
  await expect(page.getByText("Choose at least one thing the key may do")).toBeVisible();
  await expect(page.getByText("Not an IP address: shop-pc")).toBeVisible();
  await page.locator("#key-ips").fill("");

  await page.getByRole("button", { name: "Read-only rights" }).click();
  await page.getByRole("combobox", { name: "Stops working after" }).click();
  await page.getByRole("option", { name: "30 days", exact: true }).click();
  await page.getByRole("button", { name: "Issue key" }).click();
  const key = await readSecret(page, "API key");
  expect(key.startsWith("ssk_")).toBe(true);

  // https://regex101.com/?regex=%2Fsettings%2Fapi-keys%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fsettings%2Fapi-keys%2F019a0000-0000-7000-8000-000000000001
  // "/settings/api-keys/019a…0001" matches; "/settings/api-keys/new" does not.
  await expect(page).toHaveURL(/\/settings\/api-keys\/[0-9a-f-]{36}$/, { timeout: ROUND_TRIP_MS });
  const id = new URL(page.url()).pathname.split("/").pop() ?? "";
  const api = apiOf(page, () => null);
  const issued = await api.get<ApiKeyDto>(`/api-keys/${id}`);
  expect(issued).toMatchObject({ name, status: "active", branches: null, allowedIps: [] });
  expect(issued.scopes).toContain("sale.view");
  expect(issued.scopes).not.toContain("customer.create");
  expect(key.startsWith(issued.displayPrefix.slice(0, -1))).toBe(true);
  await expect(page.getByText(issued.displayPrefix).first()).toBeVisible();

  // The key reads; a write it was not given is refused.
  const bearer = { Authorization: `Bearer ${key}` };
  const read = await request.get(`${API_URL}/api/v1/branches`, { headers: bearer });
  expect(read.status()).toBe(HTTP_OK);
  const write = await request.post(`${API_URL}/api/v1/customers`, {
    headers: bearer,
    data: { id: uuidv7(), name: `E2E via key ${stamp}` },
  });
  expect(write.status()).toBe(HTTP_FORBIDDEN);
  await page.reload();
  await expect(page.getByText("Not used yet")).toBeHidden({ timeout: ROUND_TRIP_MS });

  // Revoke with a reason: the key stops at once.
  await page.getByRole("button", { name: "Revoke", exact: true }).click();
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await dialog.getByRole("textbox").fill("Accounting system replaced");
  await dialog.getByRole("button", { name: "Revoke" }).click();
  // Wait for the revoked notice itself: React mirrors the typed reason into the textarea's text,
  // so a bare getByText would match the open dialog before the revoke has committed.
  await expect(dialog).toBeHidden({ timeout: ROUND_TRIP_MS });
  await expect(
    page.getByRole("alert").filter({ hasText: "Accounting system replaced" }),
  ).toBeVisible({ timeout: ROUND_TRIP_MS });
  const after = await request.get(`${API_URL}/api/v1/branches`, { headers: bearer });
  expect(after.status()).toBe(HTTP_UNAUTHORISED);
  expect((await api.get<ApiKeyDto>(`/api-keys/${id}`)).status).toBe("revoked");
});

interface Received {
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

function receiver(): Promise<{ server: Server; url: string; received: Received[] }> {
  const received: Received[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      received.push({ headers: req.headers, body: Buffer.concat(chunks).toString("utf8") });
      res.writeHead(HTTP_OK).end("ok");
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, url: `http://127.0.0.1:${port}/hooks`, received });
    });
  });
}

const signatureOf = (secret: string, message: Received) =>
  `v1=${createHmac("sha256", secret)
    .update(`${String(message.headers[WEBHOOK_TIMESTAMP_HEADER])}.${message.body}`)
    .digest("hex")}`;

const signaturesIn = (message: Received) =>
  String(message.headers[WEBHOOK_SIGNATURE_HEADER] ?? "").split(",");

test("a webhook sends signed events, rotates its secret and is turned off", async ({ page }) => {
  test.setTimeout(WEBHOOK_TEST_MS);
  const { server, url, received } = await receiver();
  try {
    await signIn(page);
    const api = apiOf(page, () => null);
    const stamp = String(Date.now());
    const name = `E2E ERP ${stamp}`;
    const events = await api.get<{ key: string; label: string }[]>("/webhook-endpoints/events");
    const customerCreated = events.find((event) => event.key === "customer.created");
    expect(customerCreated).toBeDefined();

    await page.goto("/settings/webhooks");
    await expect(page.getByRole("heading", { name: "Webhooks", exact: true })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await page.getByRole("link", { name: "Add webhook" }).first().click();
    await expect(page.getByRole("heading", { name: "Add webhook" })).toBeVisible();

    await page.locator("#hook-name").fill(name);
    await page.locator("#hook-url").fill("erp.example.com/hooks");
    await page.getByRole("button", { name: "Add webhook" }).click();
    await expect(page.getByText("Enter the full https:// address")).toBeVisible();
    await expect(page.getByText("Choose at least one event")).toBeVisible();

    await page.locator("#hook-url").fill(url);
    await page.getByRole("checkbox", { name: customerCreated?.label ?? "" }).click();
    await page.getByRole("button", { name: "Add webhook" }).click();
    const secret = await readSecret(page, "signing secret");
    // https://regex101.com/?regex=%2Fsettings%2Fwebhooks%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fsettings%2Fwebhooks%2F019a0000-0000-7000-8000-000000000001
    // "/settings/webhooks/019a…0001" matches; "/settings/webhooks/new" does not.
    await expect(page).toHaveURL(/\/settings\/webhooks\/[0-9a-f-]{36}$/, {
      timeout: ROUND_TRIP_MS,
    });
    const id = new URL(page.url()).pathname.split("/").pop() ?? "";
    expect(await api.get<WebhookDto>(`/webhook-endpoints/${id}`)).toMatchObject({
      name,
      url,
      events: ["customer.created"],
      isActive: true,
    });
    await expect(page.getByText("Nothing sent yet").first()).toBeVisible();

    // The test ping arrives, signed with the secret that was shown.
    await page.getByRole("button", { name: "Send a test" }).click();
    const tested = page.getByRole("dialog");
    await expect(tested.getByRole("heading", { name: "Test sent" })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(tested.getByText("Delivered", { exact: true }).first()).toBeVisible();
    await expect(tested.getByLabel("Body sent")).toContainText("Test delivery from SuperShop");
    await tested.press("Escape");
    expect(received).toHaveLength(1);
    const [ping] = received;
    expect(ping && signaturesIn(ping)).toEqual([ping && signatureOf(secret, ping)]);

    // A real event: a customer created through the API reaches the receiver.
    await api.post("/customers", { id: uuidv7(), name: `E2E hook customer ${stamp}` });
    await expect.poll(() => received.length, { timeout: JOB_WAIT_MS }).toBe(PING_AND_EVENT);
    const event = received[1];
    expect(JSON.parse(event?.body ?? "{}")).toMatchObject({ event: "customer.created" });
    expect(event && signaturesIn(event)).toContain(event && signatureOf(secret, event));
    await page.reload();
    await expect(
      page.getByRole("table", { name: "Deliveries" }).getByText("customer.created"),
    ).toBeVisible({ timeout: ROUND_TRIP_MS });
    const deliveries = await api.get<WebhookDeliveryDto[]>(`/webhook-endpoints/${id}/deliveries`);
    expect(deliveries.map((delivery) => delivery.status)).toEqual(["delivered", "delivered"]);

    // Rotate: for a day both the old and the new secret sign.
    await headerAction(page, "Rotate signing secret");
    await page
      .getByRole("alertdialog")
      .or(page.getByRole("dialog"))
      .getByRole("button", { name: "Rotate" })
      .click();
    const rotated = await readSecret(page, "signing secret");
    expect(rotated).not.toBe(secret);
    await page.getByRole("button", { name: "Send a test" }).click();
    await expect(
      page.getByRole("dialog").getByText("Delivered", { exact: true }).first(),
    ).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await page.getByRole("dialog").press("Escape");
    const third = received[2];
    expect(third && signaturesIn(third).toSorted()).toEqual(
      third && [signatureOf(secret, third), signatureOf(rotated, third)].toSorted(),
    );

    // The help tab explains the headers; turning it off shows on the page.
    await page.getByRole("tab", { name: "How to verify" }).click();
    await expect(page.getByLabel("Signature check example")).toContainText(
      WEBHOOK_SIGNATURE_HEADER,
    );
    await headerAction(page, "Turn off");
    await expect(page.getByText("Off", { exact: true }).first()).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    expect((await api.get<WebhookDto>(`/webhook-endpoints/${id}`)).isActive).toBe(false);
  } finally {
    server.close();
  }
});
