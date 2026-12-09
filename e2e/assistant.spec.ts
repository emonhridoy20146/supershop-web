import { expect, test, type Page, type Route } from "@playwright/test";
import type {
  AskAssistantResultDto,
  AssistantConversationDetailDto,
  AssistantStatusDto,
  SopDocumentDto,
} from "@supershop/shared";
import { apiOf, requirePassword, signIn, staffMember, uuidv7 } from "./helpers";
import { FIRST_LOAD_MS, LONG_TEST_MS, ROUND_TRIP_MS } from "./online-payment-flow";

/**
 * Task 7.E21 (AIA-01, AIA-02, D-226): the staff AI assistant and its SOP library.
 *
 * The e2e stack runs the API with `AI_PROVIDER=none` and never with a real key, so the first test
 * checks the real "off" state end to end. The SOP library is real end to end. The last test checks
 * how the screen shows an answer (citations, sources, the report question with its SQL) by
 * answering the assistant's own three endpoints in the browser with a reply in the D-226 shape;
 * the API's tests cover the model path itself with its in-process test model.
 */
test.skip(({ isMobile }) => isMobile, "Runs once; SOP documents are business-wide data");
test.beforeEach(requirePassword);

const BASE36 = 36;
const CODE_CHARS = 6;
const HTTP_CREATED = 201;
const DAILY_LIMIT = 40;
const ASKED_TODAY = 3;
const ROW_LIMIT = 100;
const MAIN_NET_PAISA = 12_450_000;
const OTHER_NET_PAISA = 9_820_000;
const TOTAL_NET_PAISA = 22_270_000;

const RESULT_ROWS = 2;
const SOURCES_SHOWN = 2;
const ANSWER_SEQ = 2;

/**
 * The rules page opened at the assistant group: matches "/settings/rules#rules-assistant", not
 * "/settings/rules". https://regex101.com/?regex=%5C%2Fsettings%5C%2Frules%23rules-assistant%24&testString=%2Fsettings%2Frules%23rules-assistant
 */
const RULES_ASSISTANT = /\/settings\/rules#rules-assistant$/u;
/**
 * The API's refusal as apiOf reports it: matches "POST /assistant/ask: 422 The AI assistant is not
 * set up on this server.", not "… 429 Too many requests".
 * https://regex101.com/?regex=422%20The%20AI%20assistant%20is%20not%20set%20up%20on%20this%20server&testString=POST%20%2Fassistant%2Fask%3A%20422%20The%20AI%20assistant%20is%20not%20set%20up%20on%20this%20server.
 */
const NOT_SET_UP = /422 The AI assistant is not set up on this server/u;
/**
 * A citation marker's jump: matches "/assistant/conversations/x#source-m2-S2", not
 * "/assistant/conversations/x". https://regex101.com/?regex=%23source-&testString=%2Fassistant%2Fconversations%2Fx%23source-m2-S2
 */
const AT_SOURCE = /#source-/u;
/**
 * The workspace link: matches "/analytics?dataset=sales&measures=net_sales", not
 * "/analytics?dataset=stock". https://regex101.com/?regex=%5E%5C%2Fanalytics%5C%3F.*dataset%3Dsales&testString=%2Fanalytics%3Fdataset%3Dsales%26measures%3Dnet_sales
 */
const WORKSPACE_SALES = /^\/analytics\?.*dataset=sales/u;

const stamp = () => Date.now().toString(BASE36).toLowerCase().slice(-CODE_CHARS);

async function headerAction(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  const more = page.getByRole("button", { name: "More actions" });
  await expect(button.or(more).first()).toBeVisible({ timeout: FIRST_LOAD_MS });
  if (await button.isVisible()) return button.click();
  await more.click();
  await page.getByRole("menuitem", { name }).click();
}

test("with no AI provider the assistant says it is off and offers no question box", async ({
  page,
}) => {
  await signIn(page);
  const api = apiOf(page, () => null);
  // Even switched on, a server without a provider cannot answer.
  await api.put("/settings/assistant.enabled", { value: true });
  try {
    const status = await api.get<AssistantStatusDto>("/assistant/status");
    expect(status.available).toBe(false);
    expect(status.reason).toBe("The AI assistant is not set up on this server.");

    await page.goto("/assistant");
    await expect(page.getByRole("heading", { name: "Ask the assistant" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(page.getByText("The assistant is off")).toBeVisible();
    await expect(page.getByText("The AI assistant is not set up on this server.")).toBeVisible();
    await expect(page.getByLabel("Your question")).toHaveCount(0);
    await page.getByRole("link", { name: "Operating rules · Staff AI assistant" }).click();
    await expect(page).toHaveURL(RULES_ASSISTANT);
    await expect(page.getByRole("heading", { name: "Staff AI assistant" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });

    await page.goto("/assistant/conversations");
    await expect(page.getByRole("heading", { name: "Conversations" })).toBeVisible({
      timeout: FIRST_LOAD_MS,
    });
    await expect(page.getByLabel("Staff member")).toBeVisible();

    // The API refuses a question just the same.
    await expect(api.post("/assistant/ask", { question: "When do we open?" })).rejects.toThrow(
      NOT_SET_UP,
    );
  } finally {
    await api.put("/settings/assistant.enabled", { value: false });
  }
});

test("an SOP document is drafted, published, changed to version 2, read by staff and archived", async ({
  page,
  browser,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const me = await api.get<{ branches: { id: string; name: string }[] }>("/auth/me");
  const main = me.branches[0];
  if (!main) throw new Error("The owner has no branch");
  const code = stamp();
  const title = `E2E closing the till ${code}`;
  const category = `E2E cash ${code}`;

  await page.goto("/assistant/sops");
  await page.getByRole("link", { name: "New document" }).click();
  await expect(page.getByRole("heading", { name: "New SOP document" })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByLabel("Title").fill("Op");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByText("Write at least 3 characters")).toBeVisible();
  await expect(page.getByText("Write the procedure")).toBeVisible();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Category").fill(category);
  await page
    .getByLabel("Text")
    .fill("1. Count the notes in the drawer.\n2. Write the total on the slip.");
  await page.getByRole("button", { name: "Save as draft" }).click();

  await expect(page.getByRole("heading", { name: title })).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByText("Draft", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Version 1").first()).toBeVisible();
  await expect(page.getByText("2. Write the total on the slip.")).toBeVisible();
  const sopId = page.url().split("/").at(-1) ?? "";

  // A reader (assistant.use only) sees neither the draft nor a way to write one.
  const reader = await staffMember(browser, page, main.id, {
    roleKey: "e2e-assistant-reader",
    permissions: ["assistant.use"],
    label: "SOP reader",
  });
  const readerApi = apiOf(reader.page, () => main.id);
  const hidden = await readerApi.get<SopDocumentDto[]>(`/sops?q=${encodeURIComponent(code)}`);
  expect(hidden).toHaveLength(0);

  await headerAction(page, "Publish");
  const publish = page.getByRole("dialog");
  await expect(publish.getByText("Every staff member at every branch can read it")).toBeVisible();
  await publish.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Published", { exact: true }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });

  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await expect(page.getByText("This document is published. Saving makes it version 2")).toBeVisible(
    { timeout: FIRST_LOAD_MS },
  );
  await page
    .getByLabel("Text")
    .fill(
      "1. Count the notes in the drawer.\n2. Write the total on the slip.\n3. Sign the slip and hand over the cash bag.",
    );
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Version 2").first()).toBeVisible({ timeout: ROUND_TRIP_MS });
  await expect(page.getByText("3. Sign the slip and hand over the cash bag.")).toBeVisible();

  // The library lists it under its category.
  await page.goto("/assistant/sops");
  await page.getByRole("combobox", { name: "Category" }).click();
  await page.getByRole("option", { name: category }).click();
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toContainText("Every branch");
  await expect(row).toContainText("Every staff role");
  await expect(row).toContainText("Published");

  // Now the reader sees it, reads it, and has no way to change it.
  await reader.page.goto("/assistant/sops");
  await reader.page.getByPlaceholder("Search titles and text").fill(code);
  // The search reaches the address after its debounce; a click before then would be undone by it.
  await expect(reader.page).toHaveURL((url) => url.searchParams.get("q") === code);
  await reader.page.getByRole("link", { name: title }).click();
  await expect(reader.page.getByRole("heading", { name: title })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(reader.page.getByText("3. Sign the slip and hand over the cash bag.")).toBeVisible();
  await expect(reader.page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  await expect(reader.page.getByRole("link", { name: "New document" })).toHaveCount(0);

  await page.goto(`/assistant/sops/${sopId}`);
  await headerAction(page, "Archive");
  const archive = page.getByRole("dialog");
  await archive.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("Archived", { exact: true }).first()).toBeVisible({
    timeout: ROUND_TRIP_MS,
  });
  await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  await page.goto(`/assistant/sops/${sopId}/edit`);
  await expect(page.getByText("This document is archived")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await expect(
    readerApi.get<SopDocumentDto[]>(`/sops?q=${encodeURIComponent(code)}`),
  ).resolves.toHaveLength(0);
  await reader.page.context().close();
});

// The reply below follows D-226; only the assistant's own endpoints are answered in the browser.

function reply(sop: { id: string; title: string }, conversationId: string) {
  const now = new Date().toISOString();
  const conversation = {
    id: conversationId,
    title: "Net sales by branch last week, and closing the till",
    user: { id: "", name: "" },
    branch: null,
    questions: 1,
    createdAt: now,
    updatedAt: now,
  };
  const question = {
    id: uuidv7(),
    conversationId,
    seq: 1,
    role: "user" as const,
    text: "What were net sales by branch last week, and how do I close the till?",
    status: null,
    sources: [],
    queries: [],
    createdAt: now,
  };
  const answer = {
    id: uuidv7(),
    conversationId,
    seq: ANSWER_SEQ,
    role: "assistant" as const,
    status: "answered" as const,
    text: "Net sales were highest at Main [S2].\n\nTo close the till, count the notes and write the total on the slip [S1].",
    sources: [
      { key: "S1", type: "sop" as const, id: sop.id, label: sop.title, version: 1, cited: true },
      {
        key: "S2",
        type: "report" as const,
        id: uuidv7(),
        label: "Net sales by branch",
        version: null,
        cited: true,
      },
    ],
    queries: [
      {
        key: "S2",
        description: "Net sales by branch, 1 Dec 2026 to 7 Dec 2026",
        sql: "select branch_id, sum(net_sales_paisa) from rpt_sales_daily where business_date between $1 and $2 group by branch_id",
        params: ["2026-12-01", "2026-12-07"],
        query: {
          dataset: "sales" as const,
          measures: ["net_sales"],
          dimensions: ["branch" as const],
          from: "2026-12-01",
          to: "2026-12-07",
          filters: {},
          sort: null,
          limit: ROW_LIMIT,
        },
        result: {
          dataset: "sales" as const,
          from: "2026-12-01",
          to: "2026-12-07",
          dimensions: [{ key: "branch" as const, label: "Branch" }],
          measures: [{ key: "net_sales", label: "Net sales", kind: "money" as const }],
          rows: [
            {
              keys: { branch: { id: uuidv7(), label: "Main" } },
              values: { net_sales: MAIN_NET_PAISA },
            },
            {
              keys: { branch: { id: uuidv7(), label: "Uttara" } },
              values: { net_sales: OTHER_NET_PAISA },
            },
          ],
          totals: { net_sales: TOTAL_NET_PAISA },
          totalRows: RESULT_ROWS,
          truncated: false,
          refreshedThrough: "2026-12-08",
        },
      },
    ],
    createdAt: now,
  };
  return { conversation, question, answer };
}

test("an answer shows its citations, sources and how a report figure was worked out", async ({
  page,
}) => {
  test.setTimeout(LONG_TEST_MS);
  await signIn(page);
  const api = apiOf(page, () => null);
  const me = await api.get<{ user: { id: string; name: string } }>("/auth/me");
  const sop = await api.post<SopDocumentDto>("/sops", {
    title: `E2E answer source ${stamp()}`,
    category: null,
    body: "1. Count the notes.\n2. Write the total on the slip.",
    branchId: null,
    roleIds: [],
  });
  await api.post(`/sops/${sop.id}/publish`, {});

  const conversationId = uuidv7();
  const parts = reply(sop, conversationId);
  const owned = { ...parts.conversation, user: me.user };
  const result: AskAssistantResultDto = { ...parts, conversation: owned };
  const detail: AssistantConversationDetailDto = {
    ...owned,
    messages: [parts.question, parts.answer],
  };
  const status: AssistantStatusDto = {
    available: true,
    reason: null,
    questionsToday: ASKED_TODAY,
    dailyLimit: DAILY_LIMIT,
    tools: [
      { name: "search_sops", label: "SOP documents" },
      { name: "run_report", label: "Report questions (reporting store)" },
    ],
  };
  const asked: unknown[] = [];
  await page.route("**/api/v1/assistant/status", (route: Route) =>
    route.fulfill({ json: { data: status } }),
  );
  await page.route("**/api/v1/assistant/ask", (route: Route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({ status: HTTP_CREATED, json: { data: result } });
  });
  await page.route(`**/api/v1/assistant/conversations/${conversationId}`, (route: Route) =>
    route.fulfill({ json: { data: detail } }),
  );

  await page.goto("/assistant");
  await expect(page.getByText("37 of 40 questions left today.")).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await page.getByRole("button", { name: "What were net sales by branch last week?" }).click();
  const box = page.getByLabel("Your question");
  await expect(box).toHaveValue("What were net sales by branch last week?");
  await box.fill(parts.question.text);
  await box.press("Control+Enter");

  await expect(page).toHaveURL(
    (url) => url.pathname === `/assistant/conversations/${conversationId}`,
    {
      timeout: ROUND_TRIP_MS,
    },
  );
  expect(asked).toEqual([{ question: parts.question.text }]);
  const answer = page.getByRole("article", { name: "Answer" });
  await expect(answer.getByText("Answered")).toBeVisible();
  await expect(answer).toContainText("Net sales were highest at Main");
  const sources = answer.getByRole("region", { name: "Sources" });
  await expect(sources.getByRole("listitem")).toHaveCount(SOURCES_SHOWN);
  await expect(sources.getByRole("listitem").first()).toContainText("Net sales by branch");

  await answer.getByRole("link", { name: "Source 2" }).click();
  await expect(page).toHaveURL(AT_SOURCE);
  await answer.getByText("How this was worked out · source 2").click();
  await expect(answer.getByText("rpt_sales_daily")).toBeVisible();
  await expect(answer.getByText("$1 = 2026-12-01")).toBeVisible();
  const total = answer.getByRole("row").filter({ hasText: "Total" });
  await expect(total).toContainText("2,22,700.00");
  await expect(
    answer.getByRole("link", { name: "Open in the analytics workspace" }),
  ).toHaveAttribute("href", WORKSPACE_SALES);

  await sources.getByRole("link", { name: `${sop.title} (version 1)` }).click();
  await expect(page.getByRole("heading", { name: sop.title })).toBeVisible({
    timeout: FIRST_LOAD_MS,
  });
  await api.post(`/sops/${sop.id}/archive`, {});
});
