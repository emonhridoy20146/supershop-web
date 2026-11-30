import { expect, test, type Page } from "@playwright/test";

/**
 * 3.18 (docs/09 §1): login → create product → receive stock → sell at the POS → Z report, and
 * credit sale → collection. Products, stock and customers are set up through the API (fast and
 * repeatable); selling, closing the shift and taking the payment go through the screens.
 */
const username = process.env.E2E_USERNAME ?? "owner";
const password = process.env.E2E_PASSWORD ?? "";

test.beforeAll(() => {
  if (!password) throw new Error("Set E2E_PASSWORD to the seeded owner's password");
});
// The POS is built for counters and tablets in landscape (05 §9), not phones.
test.skip(({ isMobile }) => isMobile, "POS flows run at counter size");

function uuidv7(): string {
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
function apiOf(page: Page, branchId: () => string | null) {
  const origin = new URL(page.url()).origin;
  const call = async <T>(method: "GET" | "POST", path: string, data?: unknown): Promise<T> => {
    const headers: Record<string, string> = { Origin: origin, "X-Client": "web" };
    const branch = branchId();
    if (branch) headers["X-Branch-Id"] = branch;
    const response = await page.request.fetch(`${origin}/api/v1${path}`, {
      method,
      headers,
      ...(data === undefined ? {} : { data }),
    });
    const body = (await response.json()) as {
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
  };
}

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Phone number or username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** A sellable product with stock at the first branch; returns its barcode. */
async function productWithStock(page: Page) {
  let branch: string | null = null;
  const api = apiOf(page, () => branch);
  const me = await api.get<{ branches: { id: string }[] }>("/auth/me");
  branch = me.branches[0]?.id ?? null;
  const units = await api.get<{ id: string; code: string }[]>("/units?pageSize=100");
  const unit = units.find((entry) => entry.code === "pc") ?? units[0];
  const categories = await api.get<{ id: string }[]>("/categories?pageSize=1");
  let suppliers = await api.get<{ id: string }[]>("/suppliers?pageSize=1&status=active");
  if (suppliers.length === 0) {
    suppliers = [
      await api.post<{ id: string }>("/suppliers", {
        id: uuidv7(),
        name: `E2E supplier ${Date.now()}`,
      }),
    ];
  }
  const name = `E2E soap ${Date.now()}`;
  const variantId = uuidv7();
  const product = await api.post<{ variants: { id: string; barcodes: { code: string }[] }[] }>(
    "/products",
    {
      id: uuidv7(),
      name,
      categoryId: categories[0]?.id,
      baseUnitId: unit?.id,
      saleType: "piece",
      vatRateBp: 0,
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
    supplierId: suppliers[0]?.id,
    lines: [{ variantId, qtyMilli: 20_000, costPaisa: 4000 }],
  });
  await api.post(`/goods-receipts/${receipt.id}/post`, { acknowledgeWarnings: true });
  const barcode = product.variants[0]?.barcodes[0]?.code;
  if (!barcode) throw new Error("The product has no barcode");
  return { api, name, barcode };
}

/** Opens the POS; opens a shift on the first counter when none is open. */
async function openCounter(page: Page) {
  // Scans wait for the price list (the counter says so rather than guess), so wait for it too.
  const catalog = page.waitForResponse(
    (response) => response.url().includes("/api/v1/pos/catalog") && response.ok(),
    { timeout: 60_000 },
  );
  await page.goto("/pos");
  const scan = page.locator("#pos-scan");
  const openShift = page.getByRole("heading", { name: "Open your shift" });
  await expect(scan.or(openShift)).toBeVisible({ timeout: 30_000 });
  if (await openShift.isVisible()) {
    const counter = page.getByLabel("Counter");
    const first = await counter.locator("option").nth(1).getAttribute("value");
    if (first) await counter.selectOption(first);
    await page.getByLabel("Number of ৳500").fill("2");
    await page.getByRole("button", { name: /Open shift/ }).click();
  }
  await expect(scan).toBeVisible();
  await catalog;
  // The scan box is busy until the counter has indexed the price list.
  await expect(scan).not.toHaveAttribute("aria-busy", "true");
  return scan;
}

test("create product → receive stock → sell at the POS → Z report", async ({ page }) => {
  await signIn(page);
  const { barcode, name } = await productWithStock(page);
  const scan = await openCounter(page);
  // The price list is loaded when the POS opens; scanning twice adds to the same line.
  await scan.fill(barcode);
  await scan.press("Enter");
  await scan.fill(barcode);
  await scan.press("Enter");
  const lines = page.getByRole("listbox", { name: "Bill lines" });
  await expect(lines.getByRole("option")).toHaveCount(1);
  await expect(lines).toContainText(name);
  await expect(lines).toContainText("৳120.00");

  await page.keyboard.press("F12");
  await page.getByRole("button", { name: /^Exact/ }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(/Sale B\w+-\d+-\d{4}-\d{6} complete/)).toBeVisible();

  await page.getByRole("button", { name: "Close shift" }).click();
  await page.getByLabel("Number of ৳1,000").fill("1");
  await page.getByRole("button", { name: /Close with/ }).click();
  await expect(page.getByText(/Z report/)).toBeVisible();
  await expect(page.getByText("Over / short")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("heading", { name: "Open your shift" })).toBeVisible();
});

test("credit sale at the POS → collection in the back office", async ({ page }) => {
  await signIn(page);
  const { api, barcode } = await productWithStock(page);
  const phone = `017${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const customer = await api.post<{ id: string; code: string }>("/customers", {
    id: uuidv7(),
    name: `E2E credit ${Date.now()}`,
    phone,
  });
  await api.post("/credit-accounts", {
    customerId: customer.id,
    limitPaisa: 500_000,
    reason: "End-to-end test",
  });

  const scan = await openCounter(page);
  await scan.fill(barcode);
  await scan.press("Enter");
  await page.keyboard.press("F3");
  await page.getByLabel("Mobile number or customer code").fill(phone);
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByText(/is on the bill/)).toBeVisible();

  await page.keyboard.press("F12");
  await page.getByRole("radio", { name: /Credit/ }).click();
  await page.getByRole("button", { name: /^Fill/ }).click();
  await page.getByRole("button", { name: "Add payment" }).click();
  await expect(page.getByText("On credit")).toBeVisible();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(/Sale B\w+-\d+-\d{4}-\d{6} complete/)).toBeVisible();

  await page.goto(`/credit/collections/new?customer=${customer.id}`);
  await expect(page.getByText(/Owes ৳60\.00 in 1 bill/)).toBeVisible();
  await page.getByRole("button", { name: "All owed" }).click();
  await page.getByRole("button", { name: "Receive", exact: true }).click();
  await expect(page).toHaveURL(/\/credit\/collections\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("tab", { name: "Bills settled" })).toBeVisible();

  await page.goto(`/credit/${customer.id}`);
  await expect(page.getByText(/Owes: ৳0\.00/)).toBeVisible();
});

test("offline bill at the POS → kept in the browser → uploaded when the server is back", async ({
  page,
}) => {
  await signIn(page);
  const { api, barcode } = await productWithStock(page);
  const scan = await openCounter(page);

  // POS-28: the server goes out of reach; the counter keeps selling from its price list.
  await page.route("**/api/v1/**", (route) => route.abort("internetdisconnected"));
  await scan.fill(barcode);
  await scan.press("Enter");
  await page.keyboard.press("F12");
  await page.getByRole("button", { name: /^Exact/ }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await expect(page.getByText(/Offline bill OFF-[0-9A-F]{8} kept/)).toBeVisible();
  const pill = page.locator("header").getByRole("button", { name: /Offline · 1 bill waiting/ });
  await expect(pill).toBeVisible();

  // The shift cannot close while the bill waits.
  await page.getByRole("button", { name: "Close shift" }).click();
  await page.getByRole("button", { name: /Close with/ }).click();
  await expect(page.getByText(/1 offline bill is still waiting to be sent/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Back online: the bill is sent and gets its invoice number on the server.
  await page.unroute("**/api/v1/**");
  await pill.click();
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(
    page.getByText("No offline bills. Everything has reached the server."),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const [latest] = await api.get<{ origin: string; totals: { totalPaisa: number } }[]>(
    "/sales?pageSize=1&sort=-soldAt",
  );
  expect(latest).toMatchObject({ origin: "offline", totals: { totalPaisa: 6000 } });

  await page.getByRole("button", { name: "Close shift" }).click();
  await page.getByRole("button", { name: /Close with/ }).click();
  await expect(page.getByText(/Z report/)).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
});
