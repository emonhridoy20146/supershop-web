import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 9.10 (DSK-03, docs/08 §7, D-252): the suite's own desktop counter is listed on Desktop
 * counters as not registered; a registration code is issued from its row and shown with its
 * countdown; the API's notification link (`/pos/sync-flags?terminalId=…&status=open`) opens the
 * review queue filtered to that counter. The counter is kept for later runs (like the web one).
 */
test.beforeEach(requirePassword);
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const FIRST_LOAD_MS = 60_000;
const ROUND_TRIP_MS = 20_000;
const DESKTOP_CODE = "E2ED";
/** A registration code: matches "ABCD-EFGH", not "ABCD-EFG1" (1 is not in the alphabet). */
const REGISTRATION_CODE =
  /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/;
/** The countdown: matches "14:59" and "9:05", not "14:5". */
const COUNTDOWN = /^\d{1,2}:\d{2}$/;

test("desktop counters: registration code, and the review link from a notification", async ({
  page,
}) => {
  await signIn(page);
  let branchId: string | null = null;
  const api = apiOf(page, () => branchId);
  const me = await api.get<{ branches: { id: string; code: string }[] }>("/auth/me");
  const branch = me.branches[0];
  if (!branch) throw new Error("The signed-in user has no branch");
  branchId = branch.id;
  const existing = await api.get<{ id: string; code: string }[]>(
    `/terminals?branchId=${branch.id}&type=desktop&status=all&pageSize=100`,
  );
  let terminalId = existing.find((terminal) => terminal.code === DESKTOP_CODE)?.id;
  if (!terminalId) {
    terminalId = (
      await api.post<{ id: string }>("/terminals", {
        id: uuidv7(),
        branchId: branch.id,
        code: DESKTOP_CODE,
        name: "E2E desktop counter",
        type: "desktop",
      })
    ).id;
  }
  await api
    .post(`/terminals/${terminalId}/activate`, undefined)
    .catch(() => undefined /* already active */);

  await page.goto(`/settings/desktop-counters?branchId=${branch.id}`);
  await expect(page.getByRole("heading", { name: "Desktop counters" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  const row = page.getByRole("row", { name: new RegExp(`${branch.code}-${DESKTOP_CODE}`) });
  await expect(row).toBeVisible({ timeout: ROUND_TRIP_MS });

  await row.getByRole("button", { name: /^Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Registration code" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Registration code" })).toBeVisible();
  await dialog.getByRole("button", { name: "Issue code" }).click();
  const code = dialog.getByLabel("Registration code");
  await expect(code).toHaveText(REGISTRATION_CODE, { timeout: ROUND_TRIP_MS });
  await expect(dialog.getByRole("timer")).toHaveText(COUNTDOWN);
  await dialog.getByRole("button", { name: "Done" }).click();

  await page.goto(`/pos/sync-flags?terminalId=${terminalId}&status=open`);
  await expect(page).toHaveURL(new RegExp(`/sync-review\\?.*terminalId=${terminalId}`), {
    timeout: FIRST_LOAD_MS,
  });
  await expect(page.getByRole("heading", { name: "Sync review" })).toBeVisible();
});
