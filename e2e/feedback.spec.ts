import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 7.6 web part of 7.18 (MKT-03, MKT-10, D-168): a campaign carrying {feedback} goes out by
 * SMS; the customer answers through the feedback link and opts out through the link at the end;
 * staff see the answer with the NPS summary and record feedback heard at the counter.
 */
test.beforeEach(async ({ page }) => {
  requirePassword();
  await signIn(page);
});

const LINK_WAIT = 30_000;
const WINDOW_KEY = "sms.promoSendWindow";
/** The setting's default (DEFAULT_PROMO_SEND_WINDOW in shared), put back if none was set. */
const DEFAULT_WINDOW = { from: "09:00", to: "20:00" };
/** Open from midnight to midnight ("24:00" is allowed as the end). */
const ALL_DAY = { from: "00:00", to: "24:00" };

test("feedback link, opt-out link and the feedback screen", async ({ page }) => {
  const stamp = Date.now();
  const api = apiOf(page, () => null);
  const customer = await api.post<{ id: string; name: string }>("/customers", {
    id: uuidv7(),
    name: `E2E feedback ${stamp}`,
    phone: `018${String(stamp).slice(-8)}`,
  });
  await api.post("/consents", {
    id: uuidv7(),
    customerId: customer.id,
    purpose: "marketing",
    channel: "sms",
    action: "grant",
    source: "counter",
  });
  const segment = await api.post<{ id: string; name: string }>("/segments", {
    id: uuidv7(),
    name: `E2E feedback list ${stamp}`,
    isDynamic: false,
  });
  await api.post(`/segments/${segment.id}/members`, {
    action: "add",
    customerIds: [customer.id],
  });
  const campaign = await api.post<{ id: string }>("/campaigns", {
    id: uuidv7(),
    name: `E2E feedback ask ${stamp}`,
    segmentId: segment.id,
    channel: "sms",
    text: "Hi {name}, how did we do? {feedback}",
  });
  // Campaigns go out only inside the promotional send window (NTF-06, 09:00–20:00 by default):
  // open it all day while this one is sent, so the test does not depend on the Dhaka hour.
  const settings = await api.get<{ key: string; value: unknown }[]>("/settings");
  const before = settings.find((setting) => setting.key === WINDOW_KEY)?.value;
  let body = "";
  await api.put(`/settings/${WINDOW_KEY}`, { value: ALL_DAY });
  try {
    await api.post(`/campaigns/${campaign.id}/actions`, { action: "launch" });
    await api.post("/jobs/campaign-dispatch/run", {});

    // The SMS as it went out carries both links.
    await expect
      .poll(
        async () => {
          const sent = await api.get<{ body: string }[]>(
            `/messages?customerId=${customer.id}&pageSize=5`,
          );
          body = sent.find((message) => message.body.includes("/f/"))?.body ?? "";
          return body;
        },
        { timeout: LINK_WAIT },
      )
      .toContain("/f/");
  } finally {
    await api.put(`/settings/${WINDOW_KEY}`, { value: before ?? DEFAULT_WINDOW });
  }
  const feedbackPath = /\/f\/[A-Za-z0-9_-]+/.exec(body)?.[0] ?? "";
  const unsubscribePath = /\/u\/[0-9a-f]+/.exec(body)?.[0] ?? "";
  expect(unsubscribePath).not.toBe("");

  // The customer answers (no session needed); the page shows only their first name.
  const firstName = customer.name.split(" ")[0] ?? "";
  await page.context().clearCookies();
  await page.goto(feedbackPath);
  await expect(page.getByRole("heading", { name: `${firstName}, how did we do?` })).toBeVisible();
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.getByText("Give a score, a rating or a comment")).toBeVisible();
  await page.getByRole("radio", { name: "9 out of 10" }).check({ force: true });
  await page.getByRole("radio", { name: "5 stars — excellent" }).check({ force: true });
  await page.getByLabel("Anything to tell us?").fill(`Friendly staff ${stamp}`);
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.getByRole("heading", { name: `Thank you, ${firstName}!` })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: `Thank you, ${firstName}!` })).toBeVisible();
  await page.goto("/f/not-a-real-feedback-token");
  await expect(
    page.getByRole("heading", { name: "This feedback link does not open" }),
  ).toBeVisible();

  // …and stops offers by SMS only.
  await page.goto(unsubscribePath);
  await expect(page.getByRole("heading", { name: "Stop offers and campaigns?" })).toBeVisible();
  await page.getByRole("radio", { name: /Only by SMS/ }).check();
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { name: "You are unsubscribed" })).toBeVisible();
  await expect(page.getByText(/will not send you offers by SMS/)).toBeVisible();

  // Staff see it, with the summary, and record what another customer said at the counter.
  await signIn(page);
  await page.goto("/marketing/feedback");
  await expect(page.getByRole("heading", { name: "Feedback", exact: true })).toBeVisible();
  await expect(page.getByText("Net Promoter Score", { exact: true })).toBeVisible();
  await expect(page.getByText(`Friendly staff ${stamp}`).filter({ visible: true })).toBeVisible();

  await page.getByRole("button", { name: "Record feedback" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Record feedback" }).click();
  await expect(dialog.getByText("Give a score, a rating or a comment")).toBeVisible();
  await dialog.getByRole("radio", { name: "2 stars — poor" }).check({ force: true });
  await dialog.getByLabel("Anything to tell us?").fill(`Long queue ${stamp}`);
  await dialog.getByRole("button", { name: "Record feedback" }).click();
  await expect(page.getByText("Feedback recorded")).toBeVisible();
  await expect(page.getByText(`Long queue ${stamp}`).filter({ visible: true })).toBeVisible();

  // The consent history shows the opt-out from the link.
  await page.goto(`/customers/${customer.id}?tab=consent`);
  await expect(
    page
      .getByRole("region", { name: "History" })
      .getByText(/Withdrew consent to offers and campaigns on SMS/),
  ).toBeVisible();

  await api.patch(`/segments/${segment.id}`, {
    name: segment.name,
    isDynamic: false,
    isActive: false,
  });
});
