import type {
  AnalyticsQuery,
  AssistantSourceDto,
  AssistantStatusDto,
  SopDocumentDto,
} from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  answerParts,
  askBlock,
  canArchiveSop,
  canEditSop,
  canPublishSop,
  orderedSources,
  paramLines,
  questionProblem,
  questionsInThreadText,
  questionsLeftText,
  sopBody,
  sopBranchText,
  sopPatch,
  sopProblems,
  sopAudienceText,
  sopRolesText,
  sourceText,
  workspaceSearch,
  formOfSop,
  emptySop,
  QUESTION_MAX,
  SOP_BODY_LIMIT,
} from "./model";

const DAILY_LIMIT = 40;
const FULL_THREAD = 30;
const VERSION = 3;
const ASKED_TODAY = 3;
const ASKED_IN_THREAD = 2;
const ROW_LIMIT = 100;

const status = (change: Partial<AssistantStatusDto> = {}): AssistantStatusDto => ({
  available: true,
  reason: null,
  questionsToday: 0,
  dailyLimit: DAILY_LIMIT,
  tools: [],
  ...change,
});

const source = (key: string, change: Partial<AssistantSourceDto> = {}): AssistantSourceDto => ({
  key,
  type: "sop",
  id: `id-${key}`,
  label: `Doc ${key}`,
  version: null,
  cited: true,
  ...change,
});

const sop = (change: Partial<SopDocumentDto> = {}): SopDocumentDto => ({
  id: "sop-1",
  title: "Closing the till",
  category: "Cash",
  body: "Count the notes.",
  branch: { id: "b1", name: "Main" },
  roles: [
    { id: "r1", name: "Cashier" },
    { id: "r2", name: "Manager" },
  ],
  status: "draft",
  version: 1,
  publishedAt: null,
  createdBy: null,
  updatedBy: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
  ...change,
});

describe("answerParts", () => {
  it("splits text and citation markers", () => {
    expect(answerParts("Count the till [S1][S2]. Then lock it [S1]")).toEqual([
      { kind: "text", text: "Count the till " },
      { kind: "cite", key: "S1" },
      { kind: "cite", key: "S2" },
      { kind: "text", text: ". Then lock it " },
      { kind: "cite", key: "S1" },
    ]);
  });

  it("keeps brackets that are not citations as text", () => {
    expect(answerParts("Use [Shift] then [S] and [S1x] [S12]")).toEqual([
      { kind: "text", text: "Use [Shift] then [S] and [S1x] " },
      { kind: "cite", key: "S12" },
    ]);
  });

  it("gives plain text and empty text as they are", () => {
    expect(answerParts("No sources here.")).toEqual([{ kind: "text", text: "No sources here." }]);
    expect(answerParts("")).toEqual([]);
    expect(answerParts("[S")).toEqual([{ kind: "text", text: "[S" }]);
  });
});

describe("sources", () => {
  it("puts cited sources first, in citation order", () => {
    const listed = [source("S1"), source("S2"), source("S3", { cited: false })];
    expect(orderedSources(listed, "B [S2] then A [S1]").map((entry) => entry.key)).toEqual([
      "S2",
      "S1",
      "S3",
    ]);
  });

  it("names the SOP version read", () => {
    expect(sourceText(source("S1", { version: VERSION }))).toBe("Doc S1 (version 3)");
    expect(sourceText(source("S1"))).toBe("Doc S1");
  });
});

describe("report questions", () => {
  it("opens the workspace with the same question", () => {
    const query: AnalyticsQuery = {
      dataset: "sales",
      measures: ["net_sales"],
      dimensions: ["branch"],
      from: "2026-11-01",
      to: "2026-11-30",
      filters: { branchIds: ["b1"] },
      sort: null,
      limit: ROW_LIMIT,
    };
    const params = new URLSearchParams(workspaceSearch(query));
    expect(params.get("dataset")).toBe("sales");
    expect(params.get("from")).toBe("2026-11-01");
    expect(params.get("to")).toBe("2026-11-30");
    expect(params.get("measures")).toContain("net_sales");
  });

  it("lists the SQL parameters by number", () => {
    expect(paramLines(["Main", "2026-11-01"])).toEqual(["$1 = Main", "$2 = 2026-11-01"]);
  });
});

describe("askBlock", () => {
  it("is open when on, under the limits", () => {
    expect(askBlock(status(), null)).toEqual({ kind: "ok" });
    expect(askBlock(status(), { questions: FULL_THREAD - 1 })).toEqual({ kind: "ok" });
  });

  it("says why it is closed, the switch first", () => {
    expect(askBlock(status({ available: false, reason: "Turned off" }), null)).toEqual({
      kind: "unavailable",
      reason: "Turned off",
    });
    expect(askBlock(status({ available: false }), null)).toEqual({
      kind: "unavailable",
      reason: "The assistant is off.",
    });
    expect(askBlock(status({ questionsToday: DAILY_LIMIT }), null)).toEqual({
      kind: "daily_limit",
      limit: DAILY_LIMIT,
    });
    expect(askBlock(status(), { questions: FULL_THREAD })).toEqual({ kind: "full" });
  });

  it("counts questions", () => {
    expect(questionsLeftText(status({ questionsToday: ASKED_TODAY }))).toBe(
      "37 of 40 questions left today",
    );
    expect(questionsLeftText(status({ questionsToday: DAILY_LIMIT + 1 }))).toBe(
      "0 of 40 questions left today",
    );
    expect(questionsInThreadText(ASKED_IN_THREAD)).toBe("2 of 30 questions");
  });

  it("checks the question", () => {
    expect(questionProblem("  ")).toBe("Write a question");
    expect(questionProblem("x".repeat(QUESTION_MAX + 1))).toBe(
      "Keep the question under 2000 characters",
    );
    expect(questionProblem("When do we open?")).toBeNull();
  });
});

describe("SOP form", () => {
  it("checks title and body", () => {
    expect(sopProblems(emptySop())).toEqual({
      title: "Write at least 3 characters",
      body: "Write the procedure",
    });
    expect(
      sopProblems({ ...emptySop(), title: "Open", body: "x".repeat(SOP_BODY_LIMIT + 1) }).body,
    ).toBe("Keep it under 100,000 characters");
    expect(sopProblems(formOfSop(sop()))).toEqual({});
  });

  it("turns blanks into every branch and no category", () => {
    expect(sopBody({ ...emptySop(), title: " Open ", body: "Unlock" })).toEqual({
      title: "Open",
      category: null,
      body: "Unlock",
      branchId: null,
      roleIds: [],
    });
  });

  it("patches only what changed, with the version it started from", () => {
    const current = sop();
    expect(sopPatch(formOfSop(current), current)).toBeNull();
    expect(sopPatch({ ...formOfSop(current), roleIds: ["r2", "r1"] }, current)).toBeNull();
    expect(sopPatch({ ...formOfSop(current), branchId: "", category: "" }, current)).toEqual({
      branchId: null,
      category: null,
      ifUnmodifiedSince: current.updatedAt,
    });
    expect(sopPatch({ ...formOfSop(current), roleIds: [] }, current)).toEqual({
      roleIds: [],
      ifUnmodifiedSince: current.updatedAt,
    });
  });

  it("describes who it is for", () => {
    expect(sopBranchText(sop())).toBe("Main");
    expect(sopBranchText(sop({ branch: null }))).toBe("Every branch");
    expect(sopRolesText(sop())).toBe("Cashier, Manager");
    expect(sopRolesText(sop({ roles: [] }))).toBe("Every staff role");
    expect(sopAudienceText(sop())).toBe("Cashier, Manager staff at Main");
    expect(sopAudienceText(sop({ roles: [], branch: null }))).toBe(
      "Every staff member at every branch",
    );
  });

  it("allows the actions the status allows", () => {
    expect([canEditSop, canPublishSop, canArchiveSop].map((can) => can(sop()))).toEqual([
      true,
      true,
      true,
    ]);
    expect(
      [canEditSop, canPublishSop, canArchiveSop].map((can) => can(sop({ status: "published" }))),
    ).toEqual([true, false, true]);
    expect(
      [canEditSop, canPublishSop, canArchiveSop].map((can) => can(sop({ status: "archived" }))),
    ).toEqual([false, false, false]);
  });
});
