import { expect, test } from "@playwright/test";
import type { OrderProblemDto } from "@supershop/shared";
import { deliveredOrder } from "./delivered-order";
import { PIXEL_PNG, requirePassword, shopperSignIn, signIn } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * 7.E12 ONL-24 (D-207), the customer's side: on a delivered order the customer sees until when a
 * problem can be reported, fills "Report a problem" (the line, how many, what was wrong, a note,
 * a photo, the remedy), and after staff approve sees the decision and the wallet credit.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; one delivered order is enough");
test.beforeEach(requirePassword);

const ORDERED_MILLI = 3_000;
const APPROVED_MILLI = 1_000;
const REPORTED_MILLI = 2_000;

test("the customer reports a problem and sees the shop's decision", async ({ page, browser }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, placed, phone, item } = await deliveredOrder(page, ORDERED_MILLI);

  const customer = await browser.newContext();
  const shopper = await customer.newPage();
  try {
    await shopperSignIn(shopper, phone);
    await shopper.goto(`/orders/${placed.id}`);
    await expect(shopper.getByText("Report it by", { exact: false })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await shopper.getByRole("link", { name: "Report a problem" }).click();
    await expect(shopper.getByRole("heading", { name: "Report a problem" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });

    // Nothing filled: each part says what it needs.
    await shopper.getByRole("button", { name: "Send the report" }).click();
    await expect(shopper.getByText("Tick the items that had a problem")).toBeVisible();
    await expect(shopper.getByText("Tell us what happened")).toBeVisible();
    await expect(shopper.getByText("Choose what you would like")).toBeVisible();

    // The line: more than delivered is refused, then two damaged.
    await shopper.getByRole("checkbox").click();
    await expect(shopper.getByLabel("How many")).toHaveValue("3");
    await shopper.getByLabel("How many").fill("4");
    await expect(shopper.getByText("At most 3, as delivered")).toBeVisible();
    await shopper.getByLabel("How many").fill("2");
    await shopper.getByRole("combobox", { name: "What was wrong" }).click();
    await shopper.getByRole("option", { name: "Damaged or leaking" }).click();
    await expect(shopper.getByText("These cost", { exact: false })).toBeVisible();
    await shopper.getByLabel("What happened").fill("Two bottles arrived cracked");

    // A photo, then the remedy.
    await shopper.locator('input[type="file"]').setInputFiles({
      name: "cracked.png",
      mimeType: "image/png",
      buffer: PIXEL_PNG,
    });
    await expect(shopper.getByRole("img", { name: "Photo 1" })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await shopper.getByLabel("Refund my money").check();
    await shopper.getByRole("button", { name: "Send the report" }).click();
    await expect(
      shopper.getByText("Report sent. The shop replies by SMS and here on your order."),
    ).toBeVisible({ timeout: ROUND_TRIP_MS });
    await shopper.waitForURL((url) => url.pathname === `/orders/${placed.id}`);
    const reports = shopper.getByRole("list", { name: "Problems you reported" });
    await expect(reports).toContainText("Being reviewed", { timeout: FIRST_LOAD_MS });
    await expect(reports).toContainText("You asked: refund my money");

    // Staff approve one unit as wallet credit; the customer sees it.
    const [report] = await api.get<OrderProblemDto[]>(
      `/order-problems?orderId=${placed.id}&pageSize=10`,
    );
    if (!report) throw new Error("The report did not reach the shop");
    expect(report.photos).toHaveLength(1);
    expect(report.lines).toMatchObject([
      { itemId: item.id, qtyMilli: REPORTED_MILLI, kind: "damaged" },
    ]);
    await api.post(`/order-problems/${report.id}/resolve`, {
      decision: "approve",
      remedy: "wallet",
      lines: [{ itemId: item.id, qtyMilli: APPROVED_MILLI }],
      note: "One was fine in the photo",
    });
    await shopper.reload();
    await expect(reports).toContainText("Approved", { timeout: FIRST_LOAD_MS });
    await expect(reports).toContainText("Added to your wallet");
    await expect(reports).toContainText("The shop chose: credit my wallet");
    await expect(reports).toContainText("“One was fine in the photo”");
  } finally {
    await customer.close();
  }
});
