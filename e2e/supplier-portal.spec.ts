import { expect, test } from "@playwright/test";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 5.9: the supplier portal (AUTH-05, SUP-01…06). The shop makes a portal user for the
 * supplier of a fresh goods receipt; the supplier signs in, must choose a password, then reads
 * the overview, the bill, the statement (with a CSV download) and stays out of the back office.
 */
test("a supplier signs in, changes the password and reads bills and the statement", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(240_000);
  await signIn(page);
  const { api } = await productWithStock(page);
  // productWithStock receives the goods from the first active supplier.
  const [supplier] = await api.get<{ id: string; name: string }[]>(
    "/suppliers?pageSize=1&status=active",
  );
  if (!supplier) throw new Error("No supplier");
  const phone = `01755${String(Date.now()).slice(-6)}`;
  const created = await api.post<{ temporaryPassword?: string }>(
    `/suppliers/${supplier.id}/users`,
    { id: uuidv7(), name: "E2E Supplier Clerk", phone },
  );
  const temporary = created.temporaryPassword;
  if (!temporary) throw new Error("No temporary password was made");

  const context = await browser.newContext();
  const portal = await context.newPage();

  // Signed out, a portal page sends the supplier to the portal's own sign-in.
  await portal.goto("/supplier/bills");
  await expect(portal).toHaveURL(/\/supplier\/login\?next=%2Fsupplier%2Fbills/);
  await portal.getByLabel("Phone number or e-mail").fill(phone);
  await portal.getByLabel("Password", { exact: true }).fill(temporary);
  await portal.getByRole("button", { name: "Sign in" }).click();

  // The temporary password must be replaced first.
  await expect(portal).toHaveURL(/\/supplier\/change-password/);
  const chosen = `Portal-${Date.now()}!`;
  await portal.getByLabel("Temporary password").fill(temporary);
  await portal.getByLabel("New password", { exact: true }).fill(chosen);
  await portal.getByLabel("Repeat the new password").fill(chosen);
  await portal.getByRole("button", { name: "Change password" }).click();
  await expect(portal).toHaveURL(/\/supplier\/bills$/);
  await expect(portal.getByRole("heading", { name: "Bills" })).toBeVisible();

  // The newest bill is the receipt just posted; its page shows what is still due.
  await portal.getByRole("link", { name: /^GRN-/ }).filter({ visible: true }).first().click();
  await expect(portal.getByRole("heading", { name: /^Bill GRN-/ })).toBeVisible();
  await expect(portal.getByRole("main")).toContainText("still due");

  await portal.getByRole("link", { name: "Overview" }).click();
  await expect(portal.getByRole("heading", { name: `Hello, ${supplier.name}` })).toBeVisible();
  await expect(portal.getByText("The shop owes you")).toBeVisible();

  await portal.getByRole("link", { name: "Statement" }).click();
  await expect(portal.getByText("Closing balance")).toBeVisible();
  const download = portal.waitForEvent("download");
  await portal.getByRole("button", { name: "CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/^statement-.*\.csv$/);

  // The back office is not theirs.
  await portal.goto("/dashboard");
  await expect(portal).toHaveURL(/\/supplier$/, { timeout: 30_000 });

  await portal.getByRole("button", { name: "Sign out" }).click();
  await expect(portal).toHaveURL(/\/supplier\/login/);
  await context.close();
});
