import { expect, test } from "@playwright/test";
import { apiOf, requirePassword, signIn, uuidv7 } from "./helpers";

/**
 * Task 6.E8 part 1 on the D-153 API (HRM-14, HRM-18, HRM-19): a woman cannot be rostered at night
 * until her written consent is recorded on her Consents tab; the complaints committee is built up
 * until it meets the High Court guideline (on a day of its own, so the real committee is not
 * touched); a complaint is recorded, investigated and resolved with its outcome.
 */
test.skip(({ isMobile }) => isMobile, "Runs once, at desktop size");

const iso = (ms: number) => new Date(ms + 6 * 3_600_000).toISOString().slice(0, 10);

test("night-work consent, complaints committee, complaint resolved", async ({ page }) => {
  requirePassword();
  test.setTimeout(300_000);
  await signIn(page);
  const me = await apiOf(page, () => null).get<{ branches: { id: string }[] }>("/auth/me");
  const branchId = me.branches[0]?.id ?? null;
  if (!branchId) throw new Error("No branch");
  const api = apiOf(page, () => branchId);
  const stamp = Date.now().toString(36).toUpperCase().slice(-6);
  const hire = (name: string, gender: "female" | "male") =>
    api.post<{ id: string; name: string; code: string }>("/employees", {
      id: uuidv7(),
      name,
      branchId,
      gender,
      joinedOn: iso(Date.now() - 200 * 86_400_000),
    });
  const nasima = await hire(`Nasima ${stamp}`, "female");
  const rafiq = await hire(`Rafiq ${stamp}`, "male");
  const ruma = await hire(`Ruma ${stamp}`, "female");

  // HRM-14: a night shift for her is refused until her consent is on record.
  const night = {
    branchId,
    entries: [
      {
        kind: "shift",
        employeeId: nasima.id,
        workDate: iso(Date.now() + 2 * 86_400_000),
        shiftStart: "22:00",
        shiftEnd: "06:00",
      },
    ],
  };
  await expect(api.put("/rosters", night)).rejects.toThrow(/422/);
  await page.goto(`/hr/employees/${nasima.id}`);
  await page.getByRole("tab", { name: "Consents" }).click();
  await expect(page.getByText("Not on record")).toBeVisible();
  await page.getByRole("button", { name: "Record a consent" }).click();
  const grant = page.getByRole("dialog");
  await grant.locator("#consent-kind").click();
  await page.getByRole("option", { name: "Night work between 10 pm and 6 am" }).click();
  await grant.getByRole("button", { name: "Record consent" }).click();
  await expect(page.getByText("Consent recorded")).toBeVisible();
  const consent = page
    .getByRole("list", { name: "Consents" })
    .getByRole("listitem")
    .filter({ hasText: "Night work" });
  await expect(consent).toContainText("In force");
  await api.put("/rosters", night);
  await api.put("/rosters", {
    branchId,
    entries: [{ kind: "clear", employeeId: nasima.id, workDate: night.entries[0]?.workDate }],
  });

  // HRM-19: the committee on a day of its own, built up until it meets the guideline.
  // Test members start in 2090 or later; end any a failed run left behind.
  const sweep = async () => {
    const later = await api.get<{
      members: { id: string; fromDate: string; toDate: string | null }[];
    }>("/hr-committee?date=2199-12-31");
    for (const member of later.members)
      if (member.fromDate >= "2090-01-01" && member.toDate === null)
        await api.post(`/hr-committee/members/${member.id}/end`, { toDate: member.fromDate });
  };
  await sweep();
  const day = iso(Date.UTC(2090, 0, 1) + Math.floor(Math.random() * 3000) * 86_400_000);
  try {
    await page.goto("/hr/committee");
    await page.locator("#committee-date").fill(day);
    await expect(page.getByText("The committee does not meet the guideline")).toBeVisible();
    const add = async (
      role: string,
      gender: string,
      who: { employee: string } | { name: string; organisation: string },
    ) => {
      await page
        .getByRole("button", { name: /Add a member|More actions/ })
        .first()
        .click();
      const item = page.getByRole("menuitem", { name: "Add a member" });
      if (await item.count()) await item.click();
      const form = page.getByRole("dialog");
      await form.locator("#member-role").click();
      await page.getByRole("option", { name: role, exact: true }).click();
      if ("employee" in who) {
        await form.locator("#member-employee").click();
        await page.getByPlaceholder("Search…").fill(who.employee);
        await page.getByRole("option", { name: new RegExp(who.employee) }).click();
      } else {
        await form.locator("#member-name").fill(who.name);
        await form.locator("#member-organisation").fill(who.organisation);
      }
      await form.locator("#member-gender").click();
      await page.getByRole("option", { name: gender, exact: true }).click();
      await form.locator("#member-from").fill(day);
      await form.getByRole("button", { name: "Add member" }).click();
      await expect(page.getByText("Member added").last()).toBeVisible();
      await expect(form).toHaveCount(0);
    };
    await add("Chair", "Female", { employee: nasima.name });
    await add("Member", "Male", { employee: rafiq.name });
    await add("Outside member", "Female", { name: `Ayesha ${stamp}`, organisation: "BNWLA" });
    await expect(page.getByText("The committee needs at least five members")).toBeVisible();
    await add("Outside member", "Female", {
      name: `Shirin ${stamp}`,
      organisation: "Ain o Salish",
    });
    await add("Member", "Female", { employee: ruma.name });
    await expect(page.getByText("The committee meets the guideline")).toBeVisible();
    const members = page.getByRole("list", { name: "Committee members" }).getByRole("listitem");
    for (const name of [
      nasima.name,
      rafiq.name,
      `Ayesha ${stamp}`,
      `Shirin ${stamp}`,
      `Ruma ${stamp}`,
    ]) {
      const member = members.filter({ hasText: name });
      await member.getByRole("button", { name: /End .* membership/ }).click();
      const end = page.getByRole("dialog");
      await end.locator("#member-to").fill(day);
      await end.getByRole("button", { name: "End membership" }).click();
      await expect(end).toHaveCount(0);
    }
  } finally {
    await sweep();
  }

  // HRM-19: a complaint recorded, investigated, and resolved with its outcome.
  await page.goto("/hr/cases/new");
  await page.locator("#case-complainant").click();
  await page.getByPlaceholder("Search…").fill(nasima.name);
  await page.getByRole("option", { name: new RegExp(nasima.name) }).click();
  await page.locator("#case-respondent").click();
  await page.getByPlaceholder("Search…").fill(rafiq.name);
  await page.getByRole("option", { name: new RegExp(rafiq.name) }).click();
  await page.locator("#case-summary").fill("Repeated remarks in the store room after closing.");
  await page.getByRole("button", { name: "Record complaint" }).click();
  await expect(page).toHaveURL(/\/hr\/cases\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByText("Received", { exact: true }).first()).toBeVisible();
  const step = async (note: string, status: string | null, outcome?: string) => {
    await page.getByRole("button", { name: "Record a step" }).click();
    const form = page.getByRole("dialog");
    await form.locator("#step-note").fill(note);
    if (status) {
      await form.locator("#step-status").click();
      await page.getByRole("option", { name: status, exact: true }).click();
    }
    if (outcome) {
      await form.getByRole("button", { name: "Record" }).click();
      await expect(form.getByText("Record the outcome")).toBeVisible();
      await form.locator("#step-outcome").fill(outcome);
    }
    await form.getByRole("button", { name: "Record" }).click();
    await expect(form).toHaveCount(0);
  };
  await step("Committee met; statements taken from both.", "Under inquiry");
  await expect(page.getByText("Under inquiry").first()).toBeVisible();
  await step(
    "Findings shared with both parties.",
    "Resolved",
    "Written warning to the respondent; moved to the morning shift.",
  );
  await expect(page.getByRole("region", { name: "Outcome" })).toContainText("Written warning");
  await expect(page.getByText("Written warning to the respondent")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record a step" })).toHaveCount(0);
});
