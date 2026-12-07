import { paisa, type ApprovalRuleDto, type TaskDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  assigneeText,
  checklistBody,
  conditionsText,
  delegationState,
  dhakaInstant,
  dhakaLocal,
  docLink,
  docRefTypeOf,
  emptyLevel,
  emptyRuleForm,
  emptyTaskForm,
  emptyTemplateForm,
  mentionsInText,
  moveLevel,
  newChecklistItem,
  progressText,
  requiredOpen,
  ruleBody,
  ruleFormOf,
  ruleProblems,
  scheduleText,
  rolesText,
  stillAwaiting,
  taskActions,
  taskBody,
  taskProblems,
  templateBody,
  templateProblems,
  workflowDocLink,
  type RuleForm,
} from "./model";

/** Fixture values: ৳50,000 in paisa, its basis points and hours as the API holds them. */
const FIFTY_THOUSAND_TAKA = 5_000_000;
const SMALL = 100;
const LARGER = 200;
const DEFAULT_PRIORITY = 100;
const HIGH_PRIORITY = 300;
const MARGIN_7_5_BP = 750;
const FIVE_PERCENT_BP = 500;
const TWO_AND_HALF_BP = 250;
const DAY_HOURS = 24;
const SHIFT_HOURS = 8;
const LEVEL_TWO = 2;
const SATURDAY = 6;
const DAY_FIVE = 5;

const user = { id: "u1", name: "Rahim" };
const role = { id: "r1", key: "manager", name: "Store manager" };

const filledRule = (): RuleForm => ({
  ...emptyRuleForm("purchase_order"),
  name: "Large orders",
  minAmount: paisa(FIFTY_THOUSAND_TAKA),
  levels: [{ ...emptyLevel(0), roleIds: ["r1"] }],
});

describe("approval rule form", () => {
  it("is complete with a name and one level naming an approver", () => {
    expect(ruleProblems(filledRule())).toEqual({});
    expect(ruleProblems(emptyRuleForm())).toMatchObject({
      name: "Name the rule",
      "levels.0.approverRoleIds": "Name at least one role or person who approves",
    });
  });

  it("checks priority, amounts, percentages and escalation", () => {
    const problems = ruleProblems({
      ...filledRule(),
      priority: "1001",
      minAmount: paisa(LARGER),
      maxAmount: paisa(SMALL),
      minVariance: "abc",
      levels: [{ ...emptyLevel(0), users: [user], escalateAfterHours: "0" }],
    });
    expect(Object.keys(problems).sort()).toEqual([
      "conditions.maxAmountPaisa",
      "conditions.minVarianceBp",
      "levels.0.escalateAfterHours",
      "levels.0.escalateToRoleIds",
      "priority",
    ]);
  });

  it("builds the API body: percent to basis points only where the document type uses it", () => {
    const body = ruleBody({
      ...filledRule(),
      minVariance: "5",
      maxMargin: "7.5",
      levels: [
        { ...emptyLevel(0), name: " Manager ", roleIds: ["r1"], users: [user] },
        { ...emptyLevel(1), roleIds: ["r2"], escalateAfterHours: "24", escalateToRoleIds: ["r3"] },
      ],
    });
    expect(body).toMatchObject({
      name: "Large orders",
      docType: "purchase_order",
      priority: DEFAULT_PRIORITY,
      conditions: {
        minAmountPaisa: paisa(FIFTY_THOUSAND_TAKA),
        maxAmountPaisa: null,
        minVarianceBp: null,
        maxMarginBp: MARGIN_7_5_BP,
      },
      levels: [
        {
          name: "Manager",
          approverRoleIds: ["r1"],
          approverUserIds: ["u1"],
          escalateAfterHours: null,
        },
        { name: "Level 2", escalateAfterHours: DAY_HOURS, escalateToRoleIds: ["r3"] },
      ],
    });
    expect(
      ruleBody({ ...filledRule(), docType: "stock_adjustment", minVariance: "5", maxMargin: "7" })
        .conditions,
    ).toMatchObject({ minVarianceBp: FIVE_PERCENT_BP, maxMarginBp: null });
  });

  it("reads a saved rule back into the form", () => {
    const rule = {
      id: "x",
      name: "Adjustments",
      docType: "stock_adjustment",
      priority: HIGH_PRIORITY,
      conditions: {
        minAmountPaisa: null,
        maxAmountPaisa: SMALL,
        branchIds: ["b1"],
        minVarianceBp: TWO_AND_HALF_BP,
        maxMarginBp: null,
      },
      levels: [
        {
          name: "Area",
          approverRoleIds: [],
          approverUserIds: ["u1"],
          escalateAfterHours: SHIFT_HOURS,
          escalateToRoleIds: ["r9"],
        },
      ],
      isActive: false,
    } as unknown as ApprovalRuleDto;
    const form = ruleFormOf(rule, new Map([["u1", "Rahim"]]));
    expect(form).toMatchObject({
      priority: "300",
      minVariance: "2.5",
      maxAmount: SMALL,
      isActive: false,
    });
    expect(form.levels[0]).toMatchObject({ users: [user], escalateAfterHours: "8" });
    expect(ruleBody(form).levels[0]).toMatchObject({
      approverUserIds: ["u1"],
      escalateAfterHours: SHIFT_HOURS,
    });
  });

  it("moves levels within bounds", () => {
    expect(moveLevel(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveLevel(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });

  it("describes when a rule applies", () => {
    const code = (id: string) => id.toUpperCase();
    const base = { docType: "purchase_order" as const };
    const none = {
      minAmountPaisa: null,
      maxAmountPaisa: null,
      branchIds: [],
      minVarianceBp: null,
      maxMarginBp: null,
    };
    expect(conditionsText({ ...base, conditions: none }, code)).toBe("Every document");
    expect(
      conditionsText(
        {
          ...base,
          conditions: {
            ...none,
            minAmountPaisa: paisa(FIFTY_THOUSAND_TAKA),
            branchIds: ["dhk"],
            maxMarginBp: FIVE_PERCENT_BP,
          },
        },
        code,
      ),
    ).toBe("৳50,000.00 or more · DHK · a line at 5% margin or less");
  });
});

describe("approval requests", () => {
  it("names the level a pending request waits at", () => {
    const levels = [
      { level: 1, name: "Manager", state: "approved" },
      { level: LEVEL_TWO, name: "Finance", state: "current" },
    ] as unknown as Parameters<typeof progressText>[0]["levels"];
    expect(progressText({ status: "pending", currentLevel: LEVEL_TWO, levels })).toBe(
      "Level 2 of 2 · Finance",
    );
    expect(progressText({ status: "approved", currentLevel: null, levels })).toBe("Approved");
  });

  it("links to the document", () => {
    expect(workflowDocLink("stock_adjustment", "a1")).toBe("/inventory/adjustments/a1");
    expect(docLink("online_order", "o1")).toBe("/online-orders/o1");
  });
});

describe("delegations", () => {
  const span = { fromDate: "2026-12-10", toDate: "2026-12-20", cancelledAt: null };
  it("is in force between its dates, inclusive", () => {
    expect(delegationState(span, "2026-12-09")).toBe("upcoming");
    expect(delegationState(span, "2026-12-10")).toBe("active");
    expect(delegationState(span, "2026-12-20")).toBe("active");
    expect(delegationState(span, "2026-12-21")).toBe("ended");
    expect(delegationState({ ...span, cancelledAt: "2026-12-11T00:00:00Z" }, "2026-12-12")).toBe(
      "cancelled",
    );
  });
});

describe("tasks", () => {
  it("reads due times as Dhaka time", () => {
    expect(dhakaInstant("2026-12-07T18:30")).toBe("2026-12-07T12:30:00.000Z");
    expect(dhakaInstant("")).toBeNull();
    expect(dhakaLocal("2026-12-07T12:30:00.000Z")).toBe("2026-12-07T18:30");
    expect(dhakaLocal(null)).toBe("");
  });

  it("needs a title and the chosen assignee", () => {
    expect(taskProblems(emptyTaskForm())).toEqual({
      title: "Say what needs doing",
      assignedToRoleId: "Choose the role",
    });
    expect(taskProblems({ ...emptyTaskForm(), title: "Count", assignee: "user" })).toEqual({
      assignedToUserId: "Choose the person",
    });
  });

  it("builds the task body without blank checklist rows", () => {
    const body = taskBody(
      "t1",
      "b1",
      {
        ...emptyTaskForm(),
        title: " Face the shelves ",
        dueAt: "2026-12-08T09:00",
        assignee: "user",
        user,
        roleId: "r1",
        checklist: [
          newChecklistItem("Aisle 1"),
          newChecklistItem("  "),
          { ...newChecklistItem("Aisle 2"), required: false },
        ],
      },
      { type: "purchase_order", id: "po1" },
    );
    expect(body).toMatchObject({
      title: "Face the shelves",
      description: null,
      dueAt: "2026-12-08T03:00:00.000Z",
      checklist: [
        { label: "Aisle 1", required: true },
        { label: "Aisle 2", required: false },
      ],
      refType: "purchase_order",
      refId: "po1",
      assignedToUserId: "u1",
      assignedToRoleId: null,
    });
  });

  it("offers the actions the status allows", () => {
    const task = (status: TaskDto["status"]) => ({ status, checklist: [] });
    expect(taskActions(task("open"), false)).toEqual(["start", "complete"]);
    expect(taskActions(task("in_progress"), true)).toEqual(["complete", "cancel"]);
    expect(taskActions(task("done"), true)).toEqual(["reopen"]);
    expect(taskActions(task("cancelled"), false)).toEqual([]);
  });

  it("counts required items still open and names the assignee", () => {
    const item = (required: boolean, done: boolean) =>
      ({ required, done }) as TaskDto["checklist"][number];
    expect(
      requiredOpen({ checklist: [item(true, false), item(false, false), item(true, true)] }),
    ).toBe(1);
    expect(assigneeText({ assignedTo: user, assignedRole: null })).toBe("Rahim");
    expect(assigneeText({ assignedTo: null, assignedRole: role })).toBe("Any Store manager");
    expect(assigneeText({ assignedTo: null, assignedRole: null })).toBe("Not assigned");
    expect(checklistBody([newChecklistItem(" x ")])).toEqual([{ label: "x", required: true }]);
  });
});

describe("recurring checklists", () => {
  it("describes the schedule", () => {
    expect(
      scheduleText({ recurrence: "daily", weekday: null, monthDay: null, dueTime: "09:00" }),
    ).toBe("Every day at 09:00");
    expect(
      scheduleText({ recurrence: "weekly", weekday: SATURDAY, monthDay: null, dueTime: "18:30" }),
    ).toBe("Every Saturday at 18:30");
    expect(
      scheduleText({ recurrence: "monthly", weekday: null, monthDay: DAY_FIVE, dueTime: "10:00" }),
    ).toBe("Day 5 of every month at 10:00");
  });

  it("checks the schedule fields of the recurrence chosen", () => {
    const form = {
      ...emptyTemplateForm(),
      name: "Opening",
      title: "Open the store",
      checklist: [newChecklistItem("Lights")],
    };
    expect(templateProblems(form)).toEqual({});
    expect(templateProblems({ ...form, recurrence: "weekly" })).toEqual({
      weekday: "Choose the weekday",
    });
    expect(
      templateProblems({ ...form, recurrence: "monthly", monthDay: "29", dueTime: "24:00" }),
    ).toEqual({
      monthDay: "Enter a day from 1 to 28",
      dueTime: "Enter a time such as 09:30",
    });
    expect(
      templateBody({ ...form, recurrence: "weekly", weekday: "1", monthDay: "3" }),
    ).toMatchObject({
      weekday: 1,
      monthDay: null,
      assignedToRoleId: null,
    });
  });
});

describe("documents", () => {
  it("maps audit entity types to commentable documents", () => {
    expect(docRefTypeOf("purchase_order")).toBe("purchase_order");
    expect(docRefTypeOf("order")).toBe("online_order");
    expect(docRefTypeOf("prescription")).toBeNull();
  });

  it("keeps the mentions still named in the text, once each", () => {
    const rahim = { id: "u1", name: "Rahim" };
    const karim = { id: "u2", name: "Karim" };
    expect(mentionsInText("@Rahim please check", [rahim, karim, rahim])).toEqual([rahim]);
  });
});

describe("document approve", () => {
  it("tells a recorded level from a full approval", () => {
    expect(stillAwaiting({ status: "draft" }, "draft")).toBe(true);
    expect(stillAwaiting({ status: "approved" }, "draft")).toBe(false);
    expect(stillAwaiting(null, "draft")).toBe(false);
  });
});

describe("approver roles", () => {
  it("names the roles it can and counts the rest", () => {
    const names = new Map([["r1", "Store manager"]]);
    expect(rolesText(["r1"], names)).toEqual(["Store manager"]);
    expect(rolesText(["r1", "r2", "r3"], names)).toEqual(["Store manager", "2 other roles"]);
    expect(rolesText(["r9"], names)).toEqual(["1 role"]);
  });
});
