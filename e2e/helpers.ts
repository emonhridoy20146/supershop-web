import { createHmac } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

/** Shared steps for the end-to-end tests: sign-in, API set-up through the browser's session. */
export const username = process.env.E2E_USERNAME ?? "owner";
export const password = process.env.E2E_PASSWORD ?? "";
/**
 * AUTH-03 (D-228): the owner's own mobile, where the sign-in code goes — the API's
 * SEED_OWNER_PHONE (the e2e command loads the API's .env), or E2E_OWNER_PHONE.
 */
export const ownerPhone = process.env.E2E_OWNER_PHONE ?? process.env.SEED_OWNER_PHONE ?? "";

export function uuidv7(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let time = BigInt(Date.now());
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = Number(time & 0xffn);
    time >>= 8n;
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Calls the API with the signed-in browser's session. */
export function apiOf(page: Page, branchId: () => string | null) {
  const origin = new URL(page.url()).origin;
  const call = async <T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    data?: unknown,
  ): Promise<T> => {
    const headers: Record<string, string> = { Origin: origin, "X-Client": "web" };
    const branch = branchId();
    if (branch) headers["X-Branch-Id"] = branch;
    const response = await page.request.fetch(`${origin}/api/v1${path}`, {
      method,
      headers,
      ...(data === undefined ? {} : { data }),
    });
    const text = await response.text();
    const body = (text ? JSON.parse(text) : { data: undefined }) as {
      data: T;
      error?: { message: string; details?: unknown };
    };
    if (!response.ok())
      throw new Error(
        `${method} ${path}: ${response.status()} ${body.error?.message ?? ""} ${JSON.stringify(body.error?.details ?? "")}`,
      );
    return body.data;
  };
  return {
    get: <T>(path: string) => call<T>("GET", path),
    post: <T>(path: string, data: unknown) => call<T>("POST", path, data),
    patch: <T>(path: string, data: unknown) => call<T>("PATCH", path, data),
    put: <T>(path: string, data: unknown) => call<T>("PUT", path, data),
    delete: <T>(path: string) => call<T>("DELETE", path),
  };
}

/** How long a sign-in may take on a cold dev server. */
const SIGN_IN_TIMEOUT_MS = 60_000;

type DeviceCookie = Parameters<BrowserContext["addCookies"]>[0][number];

/** AUTH-03: the remembered-device cookie the API sets after a code with "Remember this device". */
const DEVICE_COOKIE = "tdv";

/** Where a user's remembered-device cookie is kept between tests (and runs) on this machine. */
function deviceFile(user: string): string {
  const host = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3000").host;
  return join(tmpdir(), `supershop-e2e-device-${`${host}-${user}`.replace(/\W/g, "_")}.json`);
}

function rememberedDevice(user: string): DeviceCookie | null {
  const file = deviceFile(user);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as DeviceCookie) : null;
}

async function keepDevice(page: Page, user: string): Promise<void> {
  const cookie = (await page.context().cookies()).find((entry) => entry.name === DEVICE_COOKIE);
  if (cookie) writeFileSync(deviceFile(user), JSON.stringify(cookie));
}

function onLoginPage(page: Page): boolean {
  return new URL(page.url()).pathname === "/login";
}

/**
 * OPS-10 (D-231): the authenticator app the e2e suite holds for a user — the secret it was set up
 * with (read off the setup screen) and the last 30-second step it answered, kept in the OS temp
 * folder like the remembered device. A dev database only; never a real account's.
 */
interface Authenticator {
  readonly secret: string;
  readonly lastStep: number;
}

const TOTP_STEP_MS = 30_000;
const TOTP_DIGITS = 6;
const TOTP_MODULO = 10 ** TOTP_DIGITS;
const COUNTER_BYTES = 8;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BITS_PER_CHAR = 5;
const BITS_PER_BYTE = 8;
const LOW_NIBBLE = 0x0f;
const NO_SIGN = 0x7f_ff_ff_ff;
/** Waits a little past the step boundary, so the server agrees the step has moved on. */
const STEP_MARGIN_MS = 250;
/** D-231: ten recovery codes are shown once at setup. */
const RECOVERY_CODES = 10;

function authenticatorFile(user: string): string {
  const host = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3000").host;
  return join(tmpdir(), `supershop-e2e-totp-${`${host}-${user}`.replace(/\W/g, "_")}.json`);
}

function heldAuthenticator(user: string): Authenticator | null {
  const file = authenticatorFile(user);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Authenticator) : null;
}

function keepAuthenticator(user: string, authenticator: Authenticator): void {
  writeFileSync(authenticatorFile(user), JSON.stringify(authenticator));
}

function base32Bytes(secret: string): Buffer {
  const bits = [...secret.toUpperCase().replace(/[^A-Z2-7]/g, "")]
    .map((char) => BASE32.indexOf(char).toString(2).padStart(BITS_PER_CHAR, "0"))
    .join("");
  const bytes = bits.match(new RegExp(`.{${BITS_PER_BYTE}}`, "g")) ?? [];
  return Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2)));
}

/** RFC 6238 (SHA-1, 6 digits, 30 seconds), as the app on a phone computes it. */
export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(COUNTER_BYTES);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", base32Bytes(secret)).update(counter).digest();
  const offset = (digest.at(-1) ?? 0) & LOW_NIBBLE;
  const value = digest.readUInt32BE(offset) & NO_SIGN;
  return String(value % TOTP_MODULO).padStart(TOTP_DIGITS, "0");
}

/**
 * The next code for a user's authenticator: a code is accepted once (D-231's replay guard), so
 * when this step was already answered it waits for the next one.
 */
async function nextTotp(user: string): Promise<string> {
  const held = heldAuthenticator(user);
  if (!held) throw new Error(`No authenticator is held for ${user}`);
  let step = Math.floor(Date.now() / TOTP_STEP_MS);
  if (step <= held.lastStep) {
    await new Promise((resolve) =>
      setTimeout(resolve, (held.lastStep + 1) * TOTP_STEP_MS - Date.now() + STEP_MARGIN_MS),
    );
    step = held.lastStep + 1;
  }
  keepAuthenticator(user, { ...held, lastStep: step });
  return totpCode(held.secret, step);
}

const SETUP_PATH = "/set-up-authenticator";

/**
 * OPS-10: a session that may only set the authenticator up (a role requires it) does so the way a
 * person would — the password, the key off the screen, the first code, the recovery codes kept.
 * Nothing happens when the page is elsewhere.
 */
export async function setUpAuthenticatorIfAsked(
  page: Page,
  account: { username: string; password: string },
): Promise<void> {
  if (new URL(page.url()).pathname !== SETUP_PATH) return;
  await page.getByLabel("Your password").fill(account.password);
  await page.getByRole("button", { name: "Continue" }).click();
  const secret = (await page.getByTestId("totp-secret").innerText()).replace(/\s/g, "");
  keepAuthenticator(account.username, { secret, lastStep: 0 });
  await page.getByLabel("Code from the app").fill(await nextTotp(account.username));
  await page.getByRole("button", { name: "Turn on the authenticator" }).click();
  await expect(
    page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem"),
  ).toHaveCount(RECOVERY_CODES);
  await page.getByLabel("I have saved these recovery codes").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).not.toHaveURL(new RegExp(SETUP_PATH), { timeout: SIGN_IN_TIMEOUT_MS });
}

/**
 * A staff sign-in on the page as it stands (the sign-in form showing), with the second step as
 * shipped: the device remembered last time is offered first; an account with the authenticator
 * set up answers with the app's code (OPS-10); otherwise an SMS code (AUTH-03) is read from the
 * API's development SMS log. "Remember this device" is ticked so later sign-ins skip the step, and
 * a role that must use the authenticator sets it up when asked. Ends once the page has left
 * /login and the setup (the dashboard, `next`, or change-password).
 */
export async function staffSignIn(
  page: Page,
  account: { username: string; password: string; phone?: string },
): Promise<void> {
  const device = rememberedDevice(account.username);
  if (device) await page.context().addCookies([device]);
  const from = apiLogMark();
  await page.getByLabel("Phone number or username").fill(account.username);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  const smsStep = page.getByRole("heading", { name: "Enter the code", exact: true });
  const appStep = page.getByRole("heading", { name: "Enter the code from your app" });
  await expect
    .poll(
      async () => (await smsStep.isVisible()) || (await appStep.isVisible()) || !onLoginPage(page),
      { timeout: SIGN_IN_TIMEOUT_MS },
    )
    .toBe(true);
  if (onLoginPage(page)) {
    if (await appStep.isVisible()) {
      if (heldAuthenticator(account.username)) {
        await page
          .getByLabel("Code from the authenticator app")
          .fill(await nextTotp(account.username));
      } else {
        // Set up in an earlier run whose key is gone: the SMS fallback, as a person would.
        const smsFrom = apiLogMark();
        await page.getByRole("button", { name: "Send a code by SMS instead" }).click();
        await page
          .getByLabel("Code from the SMS")
          .fill(await smsCodeAfter(smsFrom, phoneOf(account)));
      }
    } else {
      await page.getByLabel("Code from the SMS").fill(await smsCodeAfter(from, phoneOf(account)));
    }
    await page.getByLabel("Remember this device").check();
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: SIGN_IN_TIMEOUT_MS });
    await keepDevice(page, account.username);
  }
  await setUpAuthenticatorIfAsked(page, account);
}

function phoneOf(account: { username: string; phone?: string }): string {
  if (account.phone) return account.phone;
  throw new Error(
    `${account.username} must confirm with an SMS code: give the account's mobile (for the owner, SEED_OWNER_PHONE of the API or E2E_OWNER_PHONE)`,
  );
}

/** The seeded owner, signed in on the dashboard. */
export async function signIn(page: Page) {
  await page.goto("/login");
  await staffSignIn(page, { username, password, phone: ownerPhone });
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** The category every `productWithStock` product goes in. */
const E2E_CATEGORY = "E2E grocery";

/**
 * A sellable product with stock at the first branch; returns its barcode. `locationId` receives
 * the goods into that location (default: the branch's receiving location).
 */
export async function productWithStock(
  page: Page,
  options: {
    online?: boolean;
    locationId?: string;
    qtyMilli?: number;
    supplierId?: string;
    /** A name of its own (e.g. one a customer types); default "E2E soap <time>". */
    name?: string;
  } = {},
) {
  let branch: string | null = null;
  const api = apiOf(page, () => branch);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const unit = units.find((entry) => entry.code === "pc") ?? units[0];
  // A category of the suite's own: the first one by name can be another spec's, e.g. one with a
  // small open-to-buy budget (otb-allocations) that would hold a large purchase order.
  let [category] = await api.get<{ id: string }[]>(
    `/categories?pageSize=1&status=active&q=${encodeURIComponent(E2E_CATEGORY)}`,
  );
  category ??= await api.post<{ id: string }>("/categories", {
    id: uuidv7(),
    name: E2E_CATEGORY,
  });
  let suppliers = await api.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
  if (suppliers.length === 0) {
    suppliers = [
      await api.post<{ id: string }>("/suppliers", {
        id: uuidv7(),
        name: `E2E supplier ${Date.now()}`,
      }),
    ];
  }
  const name = options.name ?? `E2E soap ${Date.now()}`;
  const variantId = uuidv7();
  const product = await api.post<{ variants: { id: string; barcodes: { code: string }[] }[] }>(
    "/products",
    {
      id: uuidv7(),
      name,
      categoryId: category.id,
      baseUnitId: unit?.id,
      saleType: "piece",
      vatRateBp: 0,
      isOnline: options.online ?? false,
      variants: [
        {
          id: variantId,
          name,
          pricePaisa: 6000,
          mrpPaisa: 6500,
          isDefault: true,
          barcodes: [{ generate: true, isPrimary: true }],
        },
      ],
    },
  );
  const receipt = await api.post<{ id: string }>("/goods-receipts", {
    id: uuidv7(),
    supplierId: options.supplierId ?? suppliers[0]?.id,
    ...(options.locationId ? { locationId: options.locationId } : {}),
    lines: [{ variantId, qtyMilli: options.qtyMilli ?? 20_000, costPaisa: 4000 }],
  });
  await api.post(`/goods-receipts/${receipt.id}/post`, { acknowledgeWarnings: true });
  const barcode = product.variants[0]?.barcodes[0]?.code;
  if (!barcode) throw new Error("The product has no barcode");
  return { api, name, barcode, variantId, branchId: branch, receiptId: receipt.id };
}

/** The e2e suite's own web counter's code: seeded counters may hold other people's open shifts. */
const E2E_COUNTER_CODE = "E2EW";
const CATALOG_MS = 60_000;
const COUNTER_MS = 30_000;

/** The e2e suite's own web counter at the first branch, made on first use. */
export async function e2eCounter(page: Page): Promise<string> {
  let branch: string | null = null;
  const api = apiOf(page, () => branch);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;
  if (!branch) throw new Error("The signed-in user has no branch");
  const terminals = await api.get<{ id: string; code: string }[]>(
    `/terminals?branchId=${branch}&type=web&status=active&pageSize=100`,
  );
  const own = terminals.find((terminal) => terminal.code === E2E_COUNTER_CODE);
  if (own) return own.id;
  const created = await api.post<{ id: string }>("/terminals", {
    id: uuidv7(),
    branchId: branch,
    code: E2E_COUNTER_CODE,
    name: "E2E web counter",
    type: "web",
  });
  return created.id;
}

/**
 * Opens the POS; when no shift is open, opens one on the suite's own counter (never a seeded one,
 * whose open shift would block it).
 */
export async function openCounter(page: Page) {
  const counterId = await e2eCounter(page);
  // Scans wait for the price list (the counter says so rather than guess), so wait for it too.
  const catalog = page.waitForResponse(
    (response) => response.url().includes("/api/v1/pos/catalog") && response.ok(),
    { timeout: CATALOG_MS },
  );
  await page.goto("/pos");
  const scan = page.locator("#pos-scan");
  const openShift = page.getByRole("heading", { name: "Open your shift" });
  await expect(scan.or(openShift)).toBeVisible({ timeout: COUNTER_MS });
  if (await openShift.isVisible()) {
    await page.getByLabel("Counter").selectOption(counterId);
    await page.getByLabel("Number of ৳500").fill("2");
    await page.getByRole("button", { name: /Open shift/ }).click();
  }
  await expect(scan).toBeVisible();
  await catalog;
  // The scan box is busy until the counter has indexed the price list.
  await expect(scan).not.toHaveAttribute("aria-busy", "true");
  return scan;
}

/** Fails fast without the seeded owner's password. */
export function requirePassword() {
  if (!password) throw new Error("Set E2E_PASSWORD to the seeded owner's password");
}

/** The purchaser's procurement permissions (Playwright cannot load the shared package). */
const PURCHASER_PERMISSIONS = [
  "notification.view",
  "dashboard.view",
  "branch.view",
  "product.view",
  "cost.view",
  "stock.view",
  "supplier.view",
  "supplier.manage",
  "po.view",
  "po.create",
  "po.cancel",
  "po.share",
  "grn.view",
  "purchase_return.view",
  "requisition.create",
  "requisition.approve",
  "rfq.manage",
  "rfq.award",
  "price_list.manage",
  "report.purchase",
];

/**
 * A staff member at a branch, signed in in a browser of their own: with the system role `roleKey`
 * when the database has it, else a custom role with `permissions`.
 */
export async function staffUser(
  browser: Browser,
  page: Page,
  branchId: string,
  options: { roleKey: string; permissions: readonly string[]; label: string; phone?: string },
) {
  return (await staffMember(browser, page, branchId, options)).page;
}

/** `staffUser`, with the role and name it was given (to pick them on screens). */
export async function staffMember(
  browser: Browser,
  page: Page,
  branchId: string,
  options: {
    roleKey: string;
    permissions: readonly string[];
    label: string;
    /** Their own mobile number (riders calling customers through the shop need one). */
    phone?: string;
  },
) {
  const owner = apiOf(page, () => null);
  const roles = await owner.get<{ id: string; key: string; name: string }[]>("/roles?pageSize=100");
  const role =
    roles.find((entry) => entry.key === options.roleKey) ??
    (await owner.post<{ id: string; name: string }>("/roles", {
      id: uuidv7(),
      name: `E2E ${options.label} ${Date.now().toString(36)}`,
      permissions: options.permissions,
    }));
  const username = `e2e${options.label.replace(/\W/g, "").toLowerCase()}${Date.now().toString(36)}`;
  const password = `Staff-${Date.now()}!x`;
  const name = `E2E ${options.label} ${Date.now().toString(36)}`;
  await owner.post("/users", {
    id: uuidv7(),
    name,
    username,
    roleIds: [role.id],
    branchIds: [branchId],
    password,
    ...(options.phone ? { phone: options.phone } : {}),
  });
  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto("/login");
  await staffSignIn(other, { username, password, phone: options.phone });
  await expect(other).toHaveURL(/\/dashboard$|\/change-password/, { timeout: 60_000 });
  if (other.url().includes("change-password")) {
    const next = `${password}2`;
    await other.getByLabel(/Temporary password|Current password/).fill(password);
    await other.getByLabel("New password", { exact: true }).fill(next);
    await other.getByLabel(/Repeat/).fill(next);
    await other.getByRole("button", { name: /Change password/ }).click();
    await expect(other).toHaveURL(/\/dashboard$|\/set-up-authenticator/, { timeout: 60_000 });
    await setUpAuthenticatorIfAsked(other, { username, password: next });
    await expect(other).toHaveURL(/\/dashboard$/, { timeout: 60_000 });
  }
  const id = (await owner.get<{ id: string }[]>(`/users?q=${encodeURIComponent(username)}`))[0]?.id;
  return { page: other, role, name, id: id ?? null };
}

/** A purchaser at the first branch, signed in in a browser of their own. */
export async function purchaser(browser: Browser, page: Page, branchId: string) {
  // A database seeded before the purchaser role existed gets a custom role with its permissions.
  return staffUser(browser, page, branchId, {
    roleKey: "purchaser",
    permissions: PURCHASER_PERMISSIONS,
    label: "Purchaser",
  });
}

/** The one kind of leave the HR specs share (10 days a year), made on first use. */
export async function e2eLeaveType(page: Page): Promise<{ id: string; name: string }> {
  const owner = apiOf(page, () => null);
  const name = "E2E leave";
  const types =
    await owner.get<{ id: string; name: string; isActive: boolean }[]>("/leave-types?status=all");
  const found = types.find((type) => type.name === name);
  if (found) {
    if (!found.isActive) await owner.patch(`/leave-types/${found.id}`, { isActive: true });
    return found;
  }
  return owner.post<{ id: string; name: string }>("/leave-types", {
    id: uuidv7(),
    code: "EZE",
    name,
    daysPerYear: 10,
  });
}

/** The API's log, where the development SMS provider prints each text (AUTH-13 codes). */
const apiLog = () => process.env.E2E_API_LOG ?? "/tmp/api.log";

/** The last 10 digits of a Bangladeshi mobile, the same however it is spelt (+880…, 01…). */
const PHONE_TAIL = 10;

/** Where the API log ends now, to read only what is written after. */
export function apiLogMark(): number {
  return existsSync(apiLog()) ? statSync(apiLog()).size : 0;
}

/** The newest 6-digit code the development SMS provider sent to a mobile after `from`. */
export async function smsCodeAfter(from: number, phone: string): Promise<string> {
  const last10 = phone.replace(/\D/g, "").slice(-10);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const text = readFileSync(apiLog()).subarray(from).toString("utf8");
    const codes = [...text.matchAll(/\[dev SMS to \+?(\d+)\][^\n]*?(\d{6})/g)]
      .filter((match) => (match[1] ?? "").endsWith(last10))
      .map((match) => match[2] ?? "");
    const code = codes.at(-1);
    if (code) return code;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No sign-in code for ${phone} in ${apiLog()}`);
}

/** Whether the development SMS provider logged any text to this mobile after `from`. */
export function smsSentAfter(from: number, phone: string): boolean {
  const last10 = phone.replace(/\D/g, "").slice(-PHONE_TAIL);
  return readFileSync(apiLog())
    .subarray(from)
    .toString("utf8")
    .split("\n")
    .some((line) => line.startsWith("[dev SMS to ") && line.includes(last10));
}

/**
 * AUTH-13: a supplier-portal sign-in — password, then the code sent by SMS, read from the API's
 * development log. Leaves the page wherever the sign-in goes (change-password or `next`).
 */
export async function portalSignIn(page: Page, phone: string, password: string) {
  const from = apiLogMark();
  await page.getByLabel("Phone number or e-mail").fill(phone);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Enter the code" })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByLabel("Code from the SMS").fill(await smsCodeAfter(from, phone));
  await page.getByRole("button", { name: "Sign in" }).click();
}

/**
 * ONL-15 (D-172): the door code in the "out for delivery" SMS:
 * "… Give the rider code 4821 at the door …" gives 4821; "Pay ৳90.00" gives nothing.
 * https://regex101.com/?regex=code%20(%5Cd%7B4%2C6%7D)%20at%20the%20door
 */
const DOOR_CODE_SMS = /code (\d{4,6}) at the door/;

/** The newest door code the development SMS provider sent to a mobile after `from`. */
export async function doorCodeAfter(from: number, phone: string): Promise<string> {
  const last10 = phone.replace(/\D/g, "").slice(-10);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const lines = readFileSync(apiLog()).subarray(from).toString("utf8").split("\n");
    const code = lines
      .filter((line) => line.includes("[dev SMS to") && line.includes(last10))
      .map((line) => DOOR_CODE_SMS.exec(line)?.[1])
      .filter((found): found is string => found !== undefined)
      .at(-1);
    if (code) return code;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No door code for ${phone} in ${apiLog()}`);
}

/** A one-pixel PNG, for photo uploads (proof of delivery, attachments). */
export const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

const SHOPPER_SIGN_IN_MS = 30_000;

/**
 * Presses "Send me a code" on the sign-in page and waits for the code step. A refused request
 * (a sign-in code limit) fails here with the API's reason instead of a bare timeout.
 */
export async function askForCode(shopper: Page) {
  await shopper.getByRole("button", { name: "Send me a code" }).click();
  const step = shopper.getByRole("heading", { name: "Enter the code" });
  const refused = shopper.getByRole("alert").filter({ hasText: "Too many" });
  await expect(step.or(refused)).toBeVisible();
  if (await refused.isVisible()) throw new Error(`No sign-in code: ${await refused.innerText()}`);
}

/** Signs a shopper in (a new one, or the customer with that mobile) with the code from the development SMS log; lands on /my-account. */
export async function shopperSignIn(shopper: Page, phone: string) {
  await shopper.goto("/sign-in?next=%2Fmy-account");
  await shopper.getByLabel("Mobile number").fill(phone);
  const from = apiLogMark();
  await askForCode(shopper);
  await shopper.getByLabel("Code").fill(await smsCodeAfter(from, phone));
  await shopper.getByRole("button", { name: "Sign in" }).click();
  await shopper.waitForURL((url) => url.pathname === "/my-account", {
    timeout: SHOPPER_SIGN_IN_MS,
  });
}

const SMS_POLLS = 40;
const SMS_POLL_MS = 250;

/**
 * The path of the newest link to `prefix` (e.g. "/st/") that the development SMS provider sent to
 * a mobile after `from`. In "[dev SMS to +8801712345678] … http://localhost:3100/st/Ab_9-x …" the
 * link is "/st/Ab_9-x".
 */
export async function smsLinkAfter(from: number, phone: string, prefix: string): Promise<string> {
  const last10 = phone.replace(/\D/g, "").slice(-10);
  const reads = Array.from({ length: SMS_POLLS }, (_, index) => index);
  const found = await reads.reduce<Promise<string | null>>(async (earlier, index) => {
    const known = await earlier;
    if (known) return known;
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, SMS_POLL_MS));
    const text = readFileSync(apiLog()).subarray(from).toString("utf8");
    const links = text
      .split("\n")
      .filter((line) => line.startsWith("[dev SMS to ") && line.includes(last10))
      .flatMap((line) =>
        line
          .split(/\s+/)
          .filter((word) => word.includes(prefix))
          .map((word) => new URL(word).pathname),
      );
    return links.at(-1) ?? null;
  }, Promise.resolve(null));
  if (!found) throw new Error(`No ${prefix} link for ${phone} in ${apiLog()}`);
  return found;
}

/**
 * POS-36 (D-200): attaching a customer who is not in the loyalty programme keeps the customer
 * dialog open to offer them a place. Specs that only want the customer on the bill decline it.
 */
export async function declineLoyaltyOffer(page: Page): Promise<void> {
  const notNow = page.getByRole("button", { name: "Not now" });
  if (await notNow.isVisible()) await notNow.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** The development couriers' list (API `fake.ts`): city 1 Dhaka, zone 11 Gulshan, area 111. */
export const FAKE_COURIER_PLACE = { cityId: "1", zoneId: "11", areaId: "111" } as const;

/**
 * INT-14 (D-215): couriers that address parcels by their own ids refuse a booking to a place not
 * mapped. Pulls the development courier's list and maps the whole district to it.
 */
export async function mapCourierDistrict(
  api: ReturnType<typeof apiOf>,
  courier: string,
  district: string,
): Promise<void> {
  await api.post("/couriers/locations/sync", { courier });
  await api.put("/couriers/location-maps", { courier, district, ...FAKE_COURIER_PLACE });
}
