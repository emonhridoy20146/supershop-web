import { expect, test } from "@playwright/test";

/**
 * The storefront as a guest (task 5.7): browse, search, add to the cart, see the cart, and be
 * asked to sign in at checkout. Needs a branch with `online.enabled` and products shown online;
 * skipped otherwise. Customer sign-in is checked by hand: its code goes out by SMS.
 */
test("a guest browses, fills the cart and is asked to sign in at checkout", async ({ page }) => {
  await page.goto("/");
  const closed = page.getByRole("heading", { name: "Online orders are not open yet" });
  const choose = page.getByRole("heading", { name: "Choose your shop" });
  const all = page.getByRole("heading", { name: "All products" });
  await expect(closed.or(choose).or(all)).toBeVisible({ timeout: 60_000 });
  test.skip(await closed.isVisible(), "No branch takes online orders in this database");
  if (await choose.isVisible())
    await page.getByRole("button").filter({ hasText: /\S/ }).first().click();
  await expect(all).toBeVisible();

  const add = page.getByRole("button", { name: /^Add .* to the cart$/ }).first();
  test.skip((await add.count()) === 0, "Nothing is in stock online");
  const name = ((await add.getAttribute("aria-label")) ?? "").replace(/^Add | to the cart$/g, "");
  await add.click();
  // A product in a home row (popular, featured) shows twice; both cards share the cart.
  await page
    .getByRole("button", { name: `One more ${name}` })
    .first()
    .click();
  await expect(page.getByRole("group", { name: `Quantity of ${name}` }).first()).toContainText("2");
  await expect(page.getByRole("link", { name: /^Cart, 1 item$/ })).toBeVisible();

  // Search keeps the cart and lists what matches.
  const search = page.getByRole("searchbox", { name: "Search products" });
  // The whole name: the first card may come from a home row, not the first page of the list.
  await search.fill(name);
  await search.press("Enter");
  await expect(page.getByRole("heading", { name: /^Results for/ })).toBeVisible();
  await expect(page.getByRole("group", { name: `Quantity of ${name}` }).first()).toContainText("2");

  await page.getByRole("link", { name: /^1 item · / }).click();
  await expect(page.getByRole("heading", { name: "Your cart" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText(name);
  await page.getByRole("link", { name: "Sign in and checkout" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fcheckout/);
  await expect(page.getByRole("heading", { name: "Sign in to shop" })).toBeVisible();

  // The cart stays in the browser for after sign-in.
  await page.goto("/cart");
  await page.getByRole("button", { name: `Remove ${name}` }).click();
  await expect(page.getByText("Your cart is empty")).toBeVisible();
});
