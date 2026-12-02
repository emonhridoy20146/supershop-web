import { expect, test, type Page } from "@playwright/test";
import { requirePassword, signIn } from "./helpers";

/**
 * Every back-office screen the owner can reach from the navigation opens: a title, no error
 * boundary and no uncaught error. Catches a screen broken by a new setting, permission or DTO
 * field (the operating-rules page once crashed on a table-valued setting).
 */
test.skip(({ isMobile }) => isMobile, "The sidebar lists every screen at desktop size");
test.beforeAll(requirePassword);

async function linksIn(page: Page, selector: string): Promise<string[]> {
  const hrefs = await page
    .locator(selector)
    .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href") ?? ""));
  return hrefs.filter((href) => href.startsWith("/") && !href.startsWith("//"));
}

test("every screen in the navigation opens without an error", async ({ page }) => {
  test.setTimeout(15 * 60_000);
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(`${page.url()}: ${error.message}`));
  await signIn(page);

  const nav = await linksIn(page, "nav a[href]");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 60_000 });
  const settings = await linksIn(page, "main a[href^='/settings/']");
  const paths = [...new Set([...nav, ...settings])]
    .map((href) => href.split("#")[0] ?? href)
    .filter((href) => href !== "/" && !href.startsWith("/pos"))
    .sort();
  expect(paths.length).toBeGreaterThan(20);

  for (const path of paths) {
    await page.goto(path);
    const title = page.getByRole("heading", { level: 1 }).first();
    const broken = page.getByText(/This page ran into a problem|This page couldn’t load/);
    await expect(title.or(broken), path).toBeVisible({ timeout: 60_000 });
    if (await broken.isVisible()) failures.push(`${path}: error boundary`);
  }
  expect(failures).toEqual([]);
});
