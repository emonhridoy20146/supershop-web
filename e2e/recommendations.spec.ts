import { expect, test, type Page } from "@playwright/test";
import type { OrderDto, StoreBranchDto, StoreProductCardDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS } from "./online-payment-flow";

/**
 * Task 7.19 on 7.10, recommendations (ONL-16, D-172): two products bought together in two
 * orders are learned by the nightly product-affinity job (run here by hand); a guest's home page
 * shows "Popular at this shop", and the first product's page offers the second under
 * "Frequently bought together".
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the job learns from every branch");
test.beforeEach(requirePassword);

const FEE_PAISA = 3_000;
const QTY_MILLI = 1_000;
const BASKETS = 2;
const STAMP_DIGITS = 6;
const JOB_WAIT_MS = 60_000;

/** The guest's shop: the one the orders were placed at. */
async function chooseShop(page: Page, branchName: string) {
  const choose = page.getByRole("heading", { name: "Choose your shop" });
  const ready = page.getByRole("heading", { name: "All products" });
  await expect(choose.or(ready).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  if (await choose.isVisible())
    await page.getByRole("button").filter({ hasText: branchName }).first().click();
}

test("products bought together are suggested together", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const first = await productWithStock(page, { online: true });
  const second = await productWithStock(page, { online: true });
  const { api, branchId } = first;
  if (!branchId) throw new Error("The owner has no branch");
  const stamp = String(Date.now()).slice(-STAMP_DIGITS);
  const area = `E2E together ${stamp}`;
  await api.put("/settings/online.enabled", { value: true, branchId });
  await api.post("/delivery-zones", {
    id: uuidv7(),
    branchId,
    name: area,
    areas: [area],
    postcodes: [],
    feePaisa: FEE_PAISA,
    minOrderPaisa: 0,
  });

  // Two baskets with both products; packing makes each sale.
  const placeBasket = async (basket: number) => {
    const order = await api.post<OrderDto>("/orders", {
      id: uuidv7(),
      branchId,
      source: "phone",
      customer: { phone: `0174${basket}${stamp}`, name: "E2E Basket" },
      fulfilment: "delivery",
      speed: "next_day",
      address: { line: "House 5", area },
      paymentMethod: "cod",
      lines: [
        { variantId: first.variantId, qtyMilli: QTY_MILLI },
        { variantId: second.variantId, qtyMilli: QTY_MILLI },
      ],
    });
    await api.post(`/orders/${order.id}/confirm`, {});
    await api.post(`/orders/${order.id}/start-picking`, {});
    await api.post(`/orders/${order.id}/pick`, {
      lines: order.items.map((item) => ({ itemId: item.id, pickedMilli: item.qtyMilli })),
    });
    await api.post(`/orders/${order.id}/pack`, {});
  };
  await Promise.all(Array.from({ length: BASKETS }, (_, basket) => placeBasket(basket)));

  // The nightly job, run now; the worker picks it up.
  const [match] = await api.get<StoreProductCardDto[]>(
    `/store/catalog/products?branchId=${branchId}&q=${encodeURIComponent(first.name)}`,
  );
  if (!match) throw new Error("The first product is not in the online catalogue");
  await api.post("/jobs/product-affinity/run", {});
  await expect
    .poll(
      async () =>
        (
          await api.get<StoreProductCardDto[]>(
            `/store/recommendations?branchId=${branchId}&productId=${match.productId}`,
          )
        ).map((card) => card.name),
      { timeout: JOB_WAIT_MS },
    )
    .toContain(second.name);
  const branches = await api.get<StoreBranchDto[]>("/store/branches");
  const branchName = branches.find((branch) => branch.id === branchId)?.name ?? "";

  // A guest sees the shop's popular row, and the pair on the product's page.
  const guest = await browser.newContext();
  const shopper = await guest.newPage();
  try {
    await shopper.goto("/");
    await chooseShop(shopper, branchName);
    await expect(shopper.getByRole("heading", { name: "Popular at this shop" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    // The shop chosen on the home page is kept.
    await shopper.goto(`/p/${match.slug}`);
    const together = shopper.getByRole("region", { name: "Frequently bought together" });
    await expect(together).toBeVisible({ timeout: FIRST_LOAD_MS });
    await expect(together).toContainText(second.name);
    await together.getByRole("button", { name: `Add ${second.name} to the cart` }).click();
    await expect(shopper.getByRole("link", { name: "Cart, 1 item" })).toBeVisible();
  } finally {
    await guest.close();
  }
});
