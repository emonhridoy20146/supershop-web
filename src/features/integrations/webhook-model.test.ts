import type { WebhookDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  deliveryResultText,
  EMPTY_WEBHOOK,
  eventGroups,
  eventsSummary,
  formFromWebhook,
  webhookBody,
  webhookPatch,
  webhookProblems,
  type WebhookEventInfo,
  type WebhookForm,
} from "./webhook-model";

const ID = "019a0000-0000-7000-8000-000000000001";
const BRANCH = { id: "019a0000-0000-7000-8000-000000000002", name: "Main branch" };
const FAST_MS = 85;
const SLOW_MS = 1250;
const SERVER_ERROR = 500;
const OK = 200;

const FORM: WebhookForm = {
  ...EMPTY_WEBHOOK,
  name: " ERP ",
  url: " https://erp.example.com/hooks ",
  events: ["order.placed", "sale.completed"],
};

const SAVED: WebhookDto = {
  id: ID,
  name: "ERP",
  url: "https://erp.example.com/hooks",
  events: ["sale.completed", "order.placed"],
  branches: [BRANCH],
  isActive: true,
  disabledReason: null,
  failureStreak: 0,
  secretRotatedAt: "2026-12-07T10:00:00.000Z",
  lastDeliveryAt: null,
  pending: 0,
  createdBy: { id: ID, name: "Owner" },
  createdAt: "2026-12-07T10:00:00.000Z",
  updatedAt: "2026-12-07T10:00:00.000Z",
};

describe("webhook form", () => {
  it("needs a name, a full web address and an event", () => {
    expect(webhookProblems(EMPTY_WEBHOOK)).toEqual({
      name: "Name the system that receives the events",
      url: "Enter the address that receives the events",
      events: "Choose at least one event",
    });
    expect(webhookProblems({ ...FORM, url: "erp.example.com/hooks" })).toEqual({
      url: "Enter the full https:// address",
    });
    expect(webhookProblems({ ...FORM, allBranches: false })).toEqual({
      branchIds: "Choose a branch",
    });
    expect(webhookProblems(FORM)).toEqual({});
  });

  it("sends events in catalogue order", () => {
    expect(webhookBody(ID, FORM)).toEqual({
      id: ID,
      name: "ERP",
      url: "https://erp.example.com/hooks",
      events: ["sale.completed", "order.placed"],
      branchIds: null,
      isActive: true,
    });
  });

  it("patches only what changed", () => {
    const form = formFromWebhook(SAVED);
    expect(form).toMatchObject({ allBranches: false, branchIds: [BRANCH.id] });
    expect(webhookPatch(SAVED, form)).toEqual({});
    expect(
      webhookPatch(SAVED, { ...form, events: ["order.placed", "sale.completed"], name: "ERP " }),
    ).toEqual({});
    expect(webhookPatch(SAVED, { ...form, allBranches: true, isActive: false })).toEqual({
      branchIds: null,
      isActive: false,
    });
    expect(webhookPatch(SAVED, { ...form, events: ["sale.voided"] })).toEqual({
      events: ["sale.voided"],
    });
  });
});

describe("events", () => {
  const EVENTS: WebhookEventInfo[] = [
    { key: "sale.completed", label: "Sale completed", permission: "sale.view" },
    { key: "order.placed", label: "Order placed", permission: "order.view" },
    { key: "variant.updated", label: "Variant updated", permission: "product.view" },
    { key: "product.created", label: "Product created", permission: "product.view" },
  ];

  it("groups them by subject and marks the ones the person may not see", () => {
    const groups = eventGroups(EVENTS, (permission) => permission !== "order.view");
    expect(groups.map((group) => group.label)).toEqual(["Sales", "Online orders", "Products"]);
    expect(groups[1]?.events[0]?.allowed).toBe(false);
    expect(groups[2]?.events.map((event) => event.key)).toEqual([
      "variant.updated",
      "product.created",
    ]);
  });

  it("summarises the subjects", () => {
    expect(eventsSummary(["sale.completed", "sale.voided"])).toBe("Sales");
    expect(eventsSummary(["sale.completed", "order.placed"])).toBe("Sales and Online orders");
    expect(
      eventsSummary(["sale.completed", "order.placed", "price.changed", "ticket.created"]),
    ).toBe("Sales, Online orders and 2 more");
  });
});

describe("deliveryResultText", () => {
  it("says how the last attempt went", () => {
    const base = { attempts: 1, lastError: null, lastStatusCode: null, lastDurationMs: null };
    expect(deliveryResultText({ ...base, attempts: 0 })).toBe("Not tried yet");
    expect(deliveryResultText({ ...base, lastStatusCode: OK, lastDurationMs: FAST_MS })).toBe(
      "HTTP 200 in 85 ms",
    );
    expect(
      deliveryResultText({ ...base, lastStatusCode: SERVER_ERROR, lastDurationMs: SLOW_MS }),
    ).toBe("HTTP 500 in 1.3 s");
    expect(deliveryResultText({ ...base, lastError: "Timed out" })).toBe("Timed out");
  });
});
