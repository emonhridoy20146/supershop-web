import { expect, test } from "@playwright/test";
import type { IssuedApiKeyDto, SettingDto, ShelfCaptureDto } from "@supershop/shared";
import { productWithStock, requirePassword, signIn, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.E17 part 4 (INT-17, D-218): with the owner's branch as the pilot store, a shelf camera
 * is registered on a fixture whose planogram holds one item with three facings. The camera
 * system posts a picture with a key scoped to "shelf camera report": one facing and a label
 * price below the till's. Both findings show against the planogram with their floor task; one
 * is fixed, the other dismissed with a reason; the picture and the pilot report count it.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; the pilot store is a business-wide setting");
test.beforeEach(requirePassword);

const API_URL = process.env.E2E_API_URL ?? "http://localhost:4100";
const PILOT = "inventory.shelfCameraPilotBranchId";
const BASE36 = 36;
const CODE_CHARS = 6;
const HTTP_FORBIDDEN = 403;
const PLANNED_FACINGS = 3;
const SEEN_FACINGS = 1;
const DEPTH = 2;
const SHELVES = 2;
const LABEL_PRICE_PAISA = 5500;
const CONFIDENCE_BP = 9500;
const KEY_DAYS = 1;
const NEW_FINDINGS = 2;
const DHAKA_OFFSET_MS = 21_600_000;
const DATE_LENGTH = 10;
const DISMISS_REASON = "The camera read the promotion sticker, not the label";

const stamp = () => Date.now().toString(BASE36).toUpperCase().slice(-CODE_CHARS);

test("a camera's picture opens findings against the planogram", async ({ page, request }) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const { api, name, variantId, barcode, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("The owner has no branch");
  const settings = await api.get<SettingDto[]>("/settings");
  const before = settings.find((setting) => setting.key === PILOT)?.value ?? null;
  await api.put(`/settings/${PILOT}`, { value: branchId });
  try {
    // A fixture whose planogram holds the item with three facings.
    const fixtureId = uuidv7();
    const fixtureCode = `CAM${stamp()}`;
    await api.post("/planogram/fixtures", {
      id: fixtureId,
      branchId,
      code: fixtureCode,
      name: "E2E camera shelf",
      kind: "gondola",
      bays: 1,
      shelvesPerBay: SHELVES,
    });
    await api.put(`/planogram/fixtures/${fixtureId}/positions`, {
      positions: [
        {
          bay: 1,
          shelf: 1,
          position: 1,
          variantId,
          facings: PLANNED_FACINGS,
          depth: DEPTH,
        },
      ],
      reason: "E2E camera pilot",
    });

    // Registered on the fixture from the list.
    const code = `C-${stamp()}`;
    await page.goto("/inventory/shelf-cameras");
    await page
      .getByRole("button", { name: "Add a camera" })
      .first()
      .click({ timeout: FIRST_LOAD_MS });
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Add the camera" }).click();
    await expect(dialog.getByText("Choose the fixture it watches")).toBeVisible();
    await dialog.getByRole("textbox", { name: "Code", exact: true }).fill(code);
    await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("E2E aisle camera");
    await dialog.getByRole("textbox", { name: "Camera system" }).fill("E2E vision");
    await dialog.getByRole("combobox", { name: "Fixture" }).click();
    await page.getByRole("option").filter({ hasText: fixtureCode }).click();
    await dialog.getByRole("button", { name: "Add the camera" }).click();
    const title = `${code} · E2E aisle camera`;
    await expect(page.getByRole("heading", { name: title })).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(page.getByText("No picture yet").first()).toBeVisible();
    const cameraId = new URL(page.url()).pathname.split("/").pop() ?? "";

    // The camera system posts a picture with a key that may only report.
    const issued = await api.post<IssuedApiKeyDto>("/api-keys", {
      id: uuidv7(),
      name: `E2E camera system ${stamp()}`,
      scopes: ["shelf_camera.report"],
      expiresInDays: KEY_DAYS,
    });
    const bearer = { Authorization: `Bearer ${issued.key}` };
    const refused = await request.get(`${API_URL}/api/v1/shelf-cameras`, { headers: bearer });
    expect(refused.status()).toBe(HTTP_FORBIDDEN);
    const sent = await request.post(`${API_URL}/api/v1/shelf-cameras/${cameraId}/captures`, {
      headers: bearer,
      data: {
        id: uuidv7(),
        capturedAt: new Date().toISOString(),
        imageRef: "https://vision.example/frames/1",
        slots: [
          {
            bay: 1,
            shelf: 1,
            position: 1,
            barcode,
            facings: SEEN_FACINGS,
            labelSeen: true,
            labelPricePaisa: LABEL_PRICE_PAISA,
            confidenceBp: CONFIDENCE_BP,
          },
        ],
      },
    });
    expect(sent.ok()).toBe(true);
    const capture = ((await sent.json()) as { data: ShelfCaptureDto }).data;
    expect(capture.newFindings).toBe(NEW_FINDINGS);
    expect(capture.taskId).not.toBeNull();

    // Both findings against the planogram, with the label and till prices.
    await page.reload();
    const findings = page.getByRole("table", { name: "Shelf findings" });
    const facings = findings.getByRole("row").filter({ hasText: "Fewer facings than planned" });
    const price = findings.getByRole("row").filter({ hasText: "Label price differs" });
    await expect(facings).toContainText(`${name}: 1 of 3 facings`, { timeout: ROUND_TRIP_MS });
    await expect(facings).toContainText("Bay 1, shelf 1, place 1");
    await expect(price).toContainText("Label ৳55.00, till ৳60.00");
    await expect(price.getByRole("link", { name: "Floor task" })).toHaveAttribute(
      "href",
      `/tasks/${capture.taskId ?? ""}`,
    );

    // One fixed, one dismissed with a reason.
    await price.getByRole("button", { name: "Resolve" }).click();
    const resolve = page.getByRole("dialog");
    await resolve.getByRole("button", { name: "Resolve", exact: true }).click();
    await expect(page.getByText("Marked fixed")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await facings.getByRole("button", { name: "Resolve" }).click();
    await resolve.getByRole("combobox", { name: "Outcome" }).click();
    await page.getByRole("option", { name: "Dismissed: the camera was wrong" }).click();
    await resolve.getByRole("button", { name: "Resolve", exact: true }).click();
    await expect(resolve.getByText("Say why the finding is wrong")).toBeVisible();
    await resolve.getByRole("textbox", { name: "Note" }).fill(DISMISS_REASON);
    await resolve.getByRole("button", { name: "Resolve", exact: true }).click();
    await expect(page.getByText("Finding dismissed")).toBeVisible({ timeout: ROUND_TRIP_MS });
    await expect(findings.getByRole("row").filter({ hasText: "Bay 1, shelf 1" })).toHaveCount(0, {
      timeout: ROUND_TRIP_MS,
    });
    await page.getByRole("combobox", { name: "Status" }).click();
    await page.getByRole("option", { name: "Dismissed", exact: true }).click();
    await expect(findings).toContainText(DISMISS_REASON, { timeout: ROUND_TRIP_MS });

    // The picture: what it found, and its floor task.
    await page.getByRole("tab", { name: "Pictures" }).click();
    await page
      .getByRole("table", { name: "Shelf pictures" })
      .getByRole("row")
      .filter({ hasText: code })
      .first()
      .click();
    await expect(page.getByText("2 new findings, 0 cleared by this picture.")).toBeVisible({
      timeout: ROUND_TRIP_MS,
    });
    await expect(
      page.getByRole("link", { name: "The floor task for the new findings" }),
    ).toHaveAttribute("href", `/tasks/${capture.taskId ?? ""}`);
    await page.getByRole("link", { name: "The floor task for the new findings" }).click();
    await expect(
      page.getByRole("heading", { name: `Shelf ${fixtureCode}: 2 things to fix` }),
    ).toBeVisible({ timeout: FIRST_LOAD_MS });

    // The pilot report counts the price risk.
    const today = new Date(Date.now() + DHAKA_OFFSET_MS).toISOString().slice(0, DATE_LENGTH);
    await page.goto(`/inventory/shelf-cameras/report?from=${today}&to=${today}`);
    await expect(page.getByText("Label prices off the till", { exact: true })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
  } finally {
    await api.put(`/settings/${PILOT}`, { value: before });
  }
});
