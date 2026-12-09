import { expect, test } from "@playwright/test";
import { ownerPhone, password, requirePassword, staffSignIn, username } from "./helpers";

/**
 * 8.4 security review, web side (06 §5, §13): the headers every page carries, and the
 * `next=` address after sign-in never leaves the site.
 */
test.describe.configure({ mode: "serial" });

test("every page carries the browser protections (06 §5)", async ({ page }) => {
  const nonces: string[] = [];
  for (const path of ["/login", "/", "/supplier/login"]) {
    const response = await page.goto(path);
    expect(response, path).not.toBeNull();
    const headers = response?.headers() ?? {};
    const policy = headers["content-security-policy"] ?? "";
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1] ?? "";
    expect(nonce, `${path} nonce`).not.toBe("");
    nonces.push(nonce);
    for (const directive of [
      "default-src 'self'",
      "'strict-dynamic'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "frame-src 'self'",
      "connect-src 'self'",
    ]) {
      expect(policy, `${path}: ${directive}`).toContain(directive);
    }
    expect(policy, `${path}: no unsafe-eval in a production build`).not.toContain("unsafe-eval");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(headers["x-powered-by"]).toBeUndefined();
    // Every script Next writes into the page carries this response's nonce.
    const scripts = await page
      .locator("script")
      .evaluateAll((elements) => elements.map((element) => (element as HTMLScriptElement).nonce));
    expect(scripts.length, path).toBeGreaterThan(0);
    for (const value of scripts) expect(value, `${path} script nonce`).toBe(nonce);
  }
  expect(new Set(nonces).size, "a fresh nonce per response").toBe(nonces.length);
});

test("a signed-out visit keeps the address, and sign-in never follows one off the site (06 §13)", async ({
  page,
  baseURL,
}) => {
  requirePassword();
  const response = await page.goto("/sales?from=2026-12-01");
  expect(response?.ok()).toBe(true);
  await expect(page).toHaveURL(/\/login\?next=%2Fsales%3Ffrom%3D2026-12-01$/);

  // A tab inside "//" is stripped by browsers, so this used to open evil.example.
  await page.goto("/login?next=%2F%09%2Fevil.example%2Fsteal");
  await staffSignIn(page, { username, password, phone: ownerPhone });
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? page.url()).origin);
});
