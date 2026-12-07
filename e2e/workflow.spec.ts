import { expect, test, type Browser, type Page } from "@playwright/test";
import { productWithStock, requirePassword, signIn, staffMember, uuidv7 } from "./helpers";

/**
 * Task 7.17 web (WFL-01…06, D-164, D-165): the owner builds a two-level approval rule for large
 * purchase orders on the rule builder; a large order they draft cannot be approved by them; the
 * first approver approves level 1 from the inbox, cannot approve again, and the second approves
 * level 2 from the order's own page, which approves the order. The owner comments on the order
 * with a mention and an attachment, makes a task about it for the first approver's role, who
 * starts it, ticks its checklist and finishes it. A recurring checklist, a delegation, the duty
 * conflicts and the completion report are set up and read. The rule is switched off afterwards.
 */
test.skip(({ isMobile }) => isMobile, "Two approvers in their own browsers run at desktop size");

/** Whole-run budget: two staff sign-ins, the rule, two approvals, comment, task, checklist. */
const RUN_MS = 300_000;
/** ৳10,00,000 in paisa: the rule applies from here, above every other spec's orders. */
const RULE_FROM_TAKA = "1000000";
/** 300 units at ৳4,000: ৳12,00,000, over the rule's threshold. */
const ORDER_QTY_MILLI = 300_000;
const ORDER_COST_PAISA = 400_000;
const RULE_PRIORITY = "1000";
/** Base-36 run stamps keep names short. */
const STAMP_RADIX = 36;
/** A 1×1 transparent PNG: the comment's attachment. */
const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

const APPROVER_PERMISSIONS = [
  "dashboard.view",
  "notification.view",
  "branch.view",
  "approval.view",
  "po.view",
  "po.approve",
  "supplier.view",
  "product.view",
  "cost.view",
  "task.view",
];

interface RuleDto {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly [key: string]: unknown;
}

/** Switches this run's rule (and any left by an earlier run) off, pass or fail. */
let cleanup: (() => Promise<unknown>) | null = null;
test.afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

/** A staff member with a role of their own at the branch, signed in in their own browser. */
const approver = (browser: Browser, page: Page, branchId: string, label: string) =>
  staffMember(browser, page, branchId, {
    roleKey: `e2e-${label}-${uuidv7()}`,
    permissions: APPROVER_PERMISSIONS,
    label,
  });

test("two-level PO approval, comments with mentions, tasks, checklists, delegation", async ({
  page,
  browser,
}) => {
  requirePassword();
  test.setTimeout(Number(process.env.E2E_TIMEOUT ?? RUN_MS));
  await signIn(page);
  const { api, variantId, branchId } = await productWithStock(page);
  if (!branchId) throw new Error("No branch");
  const stamp = Date.now().toString(STAMP_RADIX).toUpperCase();

  // Rules left on by an earlier run would take this order first.
  const ruleName = `E2E large orders ${stamp}`;
  const switchOff = async () => {
    const rules = await api.get<RuleDto[]>("/approvals/rules?active=active&pageSize=100&q=E2E");
    await Promise.all(
      rules
        .filter((rule) => rule.name.startsWith("E2E large orders"))
        .map(async (rule) => {
          const saved = await api.get<RuleDto>(`/approvals/rules/${rule.id}`);
          const { name, docType, priority, conditions, levels } = saved;
          return api.patch(`/approvals/rules/${rule.id}`, {
            name,
            docType,
            priority,
            conditions,
            levels,
            isActive: false,
          });
        }),
    );
  };
  await switchOff();
  cleanup = switchOff;

  const first = await approver(browser, page, branchId, "Approver1");
  const second = await approver(browser, page, branchId, "Approver2");

  // WFL-01/02: the rule builder — two levels, each approved by one role.
  await page.goto("/approvals/rules/new");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(ruleName);
  await page.getByLabel("Priority").fill(RULE_PRIORITY);
  await page.getByLabel("Amount from").fill(RULE_FROM_TAKA);
  await page.getByLabel("Level name").fill("Branch check");
  await page.getByRole("checkbox", { name: first.role.name }).first().click();
  await page.getByRole("button", { name: "Add level" }).click();
  const levelTwo = page.getByRole("listitem").filter({ hasText: "Level 2" }).first();
  await levelTwo.getByLabel("Level name").fill("Finance");
  await levelTwo.getByRole("checkbox", { name: second.role.name }).first().click();
  await page.getByRole("button", { name: "Create rule" }).click();
  await expect(page.getByText(`Rule “${ruleName}” saved`)).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: ruleName })).toContainText(
    "Branch check → Finance",
  );

  // The owner drafts a large order: an approval request opens at level 1.
  const supplier = await api.post<{ id: string; name: string }>("/suppliers", {
    id: uuidv7(),
    name: `E2E bulk supplier ${stamp}`,
  });
  const order = await api.post<{ id: string }>("/purchase-orders", {
    id: uuidv7(),
    supplierId: supplier.id,
    lines: [{ variantId, qtyMilli: ORDER_QTY_MILLI, costPaisa: ORDER_COST_PAISA }],
  });
  const orderPage = `/purchasing/orders/${order.id}`;
  await page.goto(orderPage);
  const panel = page.getByRole("region").filter({ hasText: `Approval · ${ruleName}` });
  await expect(panel.getByText("Waiting for a decision")).toBeVisible();

  // The creator cannot approve it: no Approve on the page, and the API refuses them.
  await expect(
    page.getByText("You drafted this order, so someone else must approve it"),
  ).toBeVisible();
  await expect(panel.getByRole("button", { name: "Approve level 1" })).toHaveCount(0);
  await expect(
    api.post(`/purchase-orders/${order.id}/approve`, { acknowledgeWarnings: true }),
  ).rejects.toThrow("someone else must approve it");

  // Level 1 from the first approver's inbox.
  await first.page.goto("/approvals");
  await first.page.getByRole("link", { name: "Open the approval requests" }).click();
  await first.page.waitForURL((url) => url.pathname === "/approvals/requests");
  await first.page.getByRole("link", { name: supplier.name }).first().click();
  await first.page.getByRole("button", { name: "Approve", exact: true }).click();
  const decide = first.page.getByRole("dialog");
  await decide.getByLabel("Comment").fill("Stock is low before Eid.");
  await decide.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(
    first.page.getByText("Your approval is recorded; level 2 of 2 · finance"),
  ).toBeVisible();
  // They cannot approve the next level too.
  await expect(first.page.getByText("Not your decision now")).toBeVisible();
  await expect(first.page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);

  // Level 2 from the order's own page approves the order.
  await second.page.goto(orderPage);
  const secondPanel = second.page.getByRole("region").filter({ hasText: `Approval · ${ruleName}` });
  await secondPanel.getByRole("button", { name: "Approve level 2" }).click();
  const last = second.page.getByRole("dialog");
  await last.getByRole("button", { name: "Approve", exact: true }).click();
  const warned = last.getByLabel("I have checked them");
  if (await warned.isVisible()) {
    await warned.check();
    await last.getByRole("button", { name: "Approve", exact: true }).click();
  }
  await expect(secondPanel.getByText("Approved").first()).toBeVisible();
  const approved = await api.get<{ status: string }>(`/purchase-orders/${order.id}`);
  expect(approved.status).toBe("approved");

  // The owner sees both decisions on the request.
  await page.goto("/approvals/requests?status=approved");
  await page.getByRole("link", { name: supplier.name }).first().click();
  await page.getByRole("tab", { name: "Decisions" }).click();
  await expect(page.getByRole("list", { name: "Decisions" })).toContainText(first.name);
  await expect(page.getByRole("list", { name: "Decisions" })).toContainText(second.name);

  // WFL-06: a comment on the order with a mention and an attachment.
  await page.goto(orderPage);
  const activity = page.getByRole("tab", { name: "Activity" });
  if (await activity.isVisible()) await activity.click();
  const comment = `Please confirm the delivery slot ${stamp}`;
  const box = page.getByLabel("Add a comment").first();
  await box.fill(comment);
  await page.getByRole("combobox").filter({ hasText: "@ Mention someone" }).first().click();
  await page.getByPlaceholder("Search…").fill(first.name);
  await page.getByRole("option", { name: first.name }).first().click();
  expect(await box.inputValue()).toContain(`@${first.name}`);
  await page.locator('input[type="file"]').first().setInputFiles({
    name: "slot.png",
    mimeType: "image/png",
    buffer: PIXEL_PNG,
  });
  await expect(page.getByRole("list", { name: "Files to attach" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Post" }).first().click();
  await expect(page.getByText("Comment posted")).toBeVisible();
  await expect(page.getByText(`Told ${first.name}`).first()).toBeVisible();

  // The mentioned approver reads it on the document's activity page.
  await first.page.goto(`/activity/purchase_order/${order.id}`);
  await expect(first.page.getByText(comment)).toBeVisible();
  // They cannot list users, yet find a colleague through the directory (D-167) and reply.
  const reply = `Slot confirmed for Tuesday ${stamp}`;
  const replyBox = first.page.getByLabel("Add a comment").first();
  await replyBox.fill(reply);
  await first.page.getByRole("combobox").filter({ hasText: "@ Mention someone" }).first().click();
  await first.page.getByPlaceholder("Search…").fill(second.name);
  await first.page.getByRole("option", { name: second.name }).first().click();
  expect(await replyBox.inputValue()).toContain(`@${second.name}`);
  await first.page.getByRole("button", { name: "Post" }).first().click();
  await expect(first.page.getByText(`Told ${second.name}`).first()).toBeVisible();

  // WFL-05: a task about the order for the first approver's role.
  await page.getByRole("link", { name: "Make a task about this" }).first().click();
  await page.getByLabel("What needs doing").fill(`Book the unloading bay ${stamp}`);
  await page.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: first.role.name }).click();
  await page.getByLabel("Checklist item 1").fill("Call the supplier");
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText(`Task “Book the unloading bay ${stamp}” created`)).toBeVisible();
  await page.waitForURL(
    (url) => url.pathname.startsWith("/tasks/") && url.pathname !== "/tasks/new",
  );
  const taskUrl = new URL(page.url()).pathname;

  await first.page.goto("/tasks");
  await first.page
    .getByRole("link", { name: `Book the unloading bay ${stamp}` })
    .first()
    .click();
  await first.page.waitForURL((url) => url.pathname === taskUrl);
  await first.page.getByRole("button", { name: "Start" }).click();
  await expect(first.page.getByText("Task started")).toBeVisible();
  await expect(first.page.getByRole("button", { name: "Mark done" })).toBeDisabled();
  await first.page.getByRole("checkbox", { name: "Call the supplier" }).click();
  await expect(first.page.getByRole("button", { name: "Mark done" })).toBeEnabled();
  await first.page.getByRole("button", { name: "Mark done" }).click();
  await expect(first.page.getByText("Task done")).toBeVisible();

  // A weekly recurring checklist.
  await page.goto("/tasks/checklists/new");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(`E2E weekly clean ${stamp}`);
  await page.getByLabel("Task title").fill("Deep-clean the chillers");
  await page.getByRole("combobox", { name: "Repeats" }).click();
  await page.getByRole("option", { name: "Every week" }).click();
  await page.getByRole("combobox", { name: "On" }).click();
  await page.getByRole("option", { name: "Saturday" }).click();
  await page.getByLabel("Checklist item 1").fill("Empty and wipe");
  await page.getByRole("button", { name: "Create checklist" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: `E2E weekly clean ${stamp}` }),
  ).toContainText("Every Saturday at 10:00");

  // WFL-04: the owner hands the second approver's approvals to the first for a day, then ends it.
  await page.goto("/approvals/delegations");
  await page.getByRole("button", { name: "Delegate approvals" }).click();
  const delegation = page.getByRole("dialog");
  await delegation.getByRole("combobox", { name: "Whose approvals" }).click();
  await page.getByRole("option", { name: "Someone else's" }).click();
  await delegation.getByRole("combobox", { name: "Approvals of" }).click();
  await page.getByPlaceholder("Search…").fill(second.name);
  await page.getByRole("option", { name: second.name }).first().click();
  await delegation.getByRole("combobox", { name: "Decides instead" }).click();
  await page.getByPlaceholder("Search…").fill(first.name);
  await page.getByRole("option", { name: first.name }).first().click();
  await delegation.getByRole("button", { name: "Delegate" }).click();
  await expect(page.getByText(`${first.name} decides for ${second.name}`)).toBeVisible();
  await page.getByRole("combobox", { name: "Whose" }).click();
  await page.getByRole("option", { name: "Everyone's" }).click();
  const row = page.getByRole("row").filter({ hasText: second.name }).first();
  await expect(row).toContainText("In force");
  await row.getByRole("button", { name: "End" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End delegation" }).click();
  await expect(page.getByText("Delegation ended")).toBeVisible();

  // The duty-conflict report and task completion read without error.
  await page.goto("/approvals/duty-conflicts");
  await expect(page.getByRole("heading", { name: "Duty conflicts" })).toBeVisible();
  await expect(
    page.getByText("conflicting permissions").or(page.getByText("No conflicts")),
  ).toBeVisible();
  await page.goto("/tasks/completion");
  await expect(page.getByRole("table")).toContainText("Completion");

  await first.page.context().close();
  await second.page.context().close();
});
