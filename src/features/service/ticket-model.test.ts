import type { TicketDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  actionBody,
  actionProblems,
  actionRefHref,
  contactText,
  EMPTY_TICKET,
  isOverdue,
  needsLegalReply,
  slaClocks,
  spanText,
  statutoryClock,
  ticketBody,
  ticketMoves,
  ticketProblems,
} from "./ticket-model";

const MINUTE = 60_000;
const HOUR = 3_600_000;
const TWENTY_MINUTES = 1_200_000;
const FORTY_FIVE_MINUTES = 2_700_000;
const NINETY_MINUTES = 5_400_000;
const TWO_HOURS = 7_200_000;
const THREE_HOURS = 10_800_000;
const FIVE_HOURS = 18_000_000;
const FIVE_HOURS_TEN = 18_600_000;
const TWO_DAYS = 172_800_000;
const THREE_DAYS_FOUR_HOURS = 273_600_000;
const NOW = Date.parse("2026-12-07T10:00:00.000Z");
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const ID = "019a0000-0000-7000-8000-000000000001";
const BRANCH = "019a0000-0000-7000-8000-000000000002";
const CREDIT_PAISA = 25_000;

const TICKET: TicketDto = {
  id: ID,
  number: "TK-000001",
  branch: { id: BRANCH, name: "Main branch" },
  customer: null,
  contactName: "Rahim",
  contactPhone: "01711000000",
  channel: "counter",
  category: "product_quality",
  priority: "normal",
  status: "open",
  subject: "Milk was sour",
  description: "Bought yesterday, sour on opening.",
  sale: null,
  order: null,
  variant: null,
  batchNo: null,
  serial: null,
  assignedTo: null,
  sla: {
    firstResponseDueAt: at(THREE_HOURS),
    firstRespondedAt: null,
    resolutionDueAt: at(TWO_DAYS),
    pausedSince: null,
    firstResponseBreached: false,
    resolutionBreached: false,
  },
  statutory: null,
  resolutionCode: null,
  resolutionNote: null,
  resolvedAt: null,
  closedAt: null,
  reopenedCount: 0,
  fileIds: [],
  createdBy: null,
  createdAt: at(-HOUR),
  updatedAt: at(-HOUR),
};

const withSla = (sla: Partial<TicketDto["sla"]>, rest: Partial<TicketDto> = {}): TicketDto => ({
  ...TICKET,
  ...rest,
  sla: { ...TICKET.sla, ...sla },
});

describe("spanText", () => {
  it("reads minutes, hours and days", () => {
    expect(spanText(FORTY_FIVE_MINUTES)).toBe("45 min");
    expect(spanText(FIVE_HOURS_TEN)).toBe("5 h 10 min");
    expect(spanText(FIVE_HOURS)).toBe("5 h");
    expect(spanText(THREE_DAYS_FOUR_HOURS)).toBe("3 d 4 h");
    expect(spanText(TWO_DAYS)).toBe("2 d");
    expect(spanText(-NINETY_MINUTES)).toBe("1 h 30 min");
  });
});

describe("slaClocks", () => {
  it("counts down both clocks on a new ticket", () => {
    expect(slaClocks(TICKET, NOW)).toEqual([
      { key: "reply", label: "First reply due in 3 h", tone: "info" },
      { key: "resolve", label: "Resolution due in 2 d", tone: "info" },
    ]);
  });

  it("warns in the last hour and turns red once overdue", () => {
    const soon = withSla({ firstResponseDueAt: at(TWENTY_MINUTES) });
    expect(slaClocks(soon, NOW)[0]).toMatchObject({ tone: "warning" });
    const late = withSla({ firstResponseDueAt: at(-TWO_HOURS) });
    expect(slaClocks(late, NOW)[0]).toEqual({
      key: "reply",
      label: "First reply overdue by 2 h",
      tone: "destructive",
    });
    expect(isOverdue(late, NOW)).toBe(true);
    expect(isOverdue(TICKET, NOW)).toBe(false);
  });

  it("trusts the server's breach flag even before the due time", () => {
    const flagged = withSla({ resolutionBreached: true });
    expect(slaClocks(flagged, NOW)[1]).toMatchObject({ tone: "destructive" });
  });

  it("shows how the first reply went once given", () => {
    const replied = withSla({ firstRespondedAt: at(-MINUTE) });
    expect(slaClocks(replied, NOW)[0]).toEqual({
      key: "reply",
      label: "First reply in time",
      tone: "success",
    });
    const lateReply = withSla({ firstRespondedAt: at(-MINUTE), firstResponseBreached: true });
    expect(slaClocks(lateReply, NOW)[0]?.label).toBe("First reply was late");
  });

  it("pauses the resolution clock while waiting for the customer", () => {
    const waiting = withSla(
      { firstRespondedAt: at(-HOUR), pausedSince: at(-MINUTE) },
      { status: "waiting_customer" },
    );
    expect(slaClocks(waiting, NOW)[1]).toEqual({
      key: "resolve",
      label: "Paused while waiting for the customer",
      tone: "neutral",
    });
  });

  it("drops the reply clock on a ticket resolved without a reply", () => {
    const resolved = withSla({}, { status: "resolved", resolvedAt: at(-MINUTE) });
    expect(slaClocks(resolved, NOW)).toEqual([
      { key: "resolve", label: "Resolved in time", tone: "success" },
    ]);
  });
});

describe("ticketMoves", () => {
  it("follows the shared transitions with desk wording", () => {
    expect(ticketMoves("open").map((move) => move.label)).toEqual([
      "Start work",
      "Wait for the customer",
      "Resolve",
    ]);
    expect(ticketMoves("resolved").map((move) => move.label)).toEqual(["Reopen", "Close"]);
    expect(ticketMoves("closed")).toEqual([]);
    expect(ticketMoves("in_progress").find((move) => move.to === "resolved")).toMatchObject({
      needsResolution: true,
    });
  });
});

describe("contactText", () => {
  it("names the customer, else the walk-in's name and phone", () => {
    expect(contactText(TICKET)).toBe("Rahim · 01711000000");
    expect(contactText({ ...TICKET, customer: { id: ID, name: "Karim", phone: null } })).toBe(
      "Karim",
    );
    expect(contactText({ ...TICKET, contactName: null, contactPhone: null })).toBe("Not given");
  });
});

describe("ticket form", () => {
  it("asks for someone to reply to, a subject and a description", () => {
    expect(ticketProblems(EMPTY_TICKET)).toEqual({
      customer: "Choose the customer or give a name or phone number to reply to",
      subject: "Say in a line what it is about",
      description: "Describe the problem",
    });
  });

  it("checks the phone and that a serial has its product", () => {
    const form = {
      ...EMPTY_TICKET,
      contactPhone: "123",
      subject: "Fan stopped",
      description: "Stopped after a week",
      serialNo: "SN-1",
    };
    expect(ticketProblems(form)).toEqual({
      contactPhone: "Enter a phone number of 6 to 20 characters",
      variant: "Choose the product the serial number belongs to",
    });
  });

  it("sends the walk-in's contact only without a customer", () => {
    const form = {
      ...EMPTY_TICKET,
      contactName: " Rahim ",
      contactPhone: "01711000000",
      subject: " Milk was sour ",
      description: "Sour on opening",
      batchNo: " ",
    };
    expect(ticketBody(ID, BRANCH, form)).toMatchObject({
      id: ID,
      branchId: BRANCH,
      customerId: null,
      contactName: "Rahim",
      contactPhone: "01711000000",
      subject: "Milk was sour",
      batchNo: null,
      fileIds: [],
    });
    const forCustomer = { ...form, customer: { id: ID, label: "Karim" } };
    expect(ticketBody(ID, BRANCH, forCustomer)).toMatchObject({
      customerId: ID,
      contactName: null,
      contactPhone: null,
    });
  });
});

describe("linked actions", () => {
  it("needs an amount for a wallet credit and a document otherwise", () => {
    expect(
      actionProblems({
        type: "wallet_credit",
        refType: null,
        ref: null,
        amountPaisa: null,
        note: "",
      }),
    ).toEqual({ amount: "Enter the amount to credit", note: "Say why" });
    expect(
      actionProblems({
        type: "refund",
        refType: "sale_return",
        ref: null,
        amountPaisa: null,
        note: "x",
      }),
    ).toEqual({ ref: "Choose the document" });
  });

  it("sends only what the action type takes", () => {
    expect(
      actionBody(ID, {
        type: "wallet_credit",
        refType: "sale",
        ref: { id: BRANCH, label: "S-1" },
        amountPaisa: CREDIT_PAISA,
        note: " goodwill ",
      }),
    ).toEqual({
      id: ID,
      type: "wallet_credit",
      refType: null,
      refId: null,
      amountPaisa: CREDIT_PAISA,
      note: "goodwill",
    });
    expect(
      actionBody(ID, {
        type: "refund",
        refType: "sale_return",
        ref: { id: BRANCH, label: "SR-1" },
        amountPaisa: CREDIT_PAISA,
        note: "returned",
      }),
    ).toMatchObject({ refType: "sale_return", refId: BRANCH, amountPaisa: null });
  });

  it("links each document type to its screen", () => {
    expect(actionRefHref("sale_return", ID)).toBe(`/sales/returns/${ID}`);
    expect(actionRefHref("payment_refund", ID)).toBe(`/payments/online/refunds/${ID}`);
    expect(actionRefHref("supplier_claim", ID)).toBe(`/purchasing/claims/${ID}`);
  });
});

describe("statutoryClock", () => {
  const legal = (statutory: Partial<NonNullable<TicketDto["statutory"]>>): TicketDto => ({
    ...TICKET,
    channel: "storefront",
    statutory: {
      dueAt: at(FIVE_HOURS),
      respondedAt: null,
      breached: false,
      warnedAt: null,
      ...statutory,
    },
  });

  it("has no legal clock for a ticket that is not an online complaint", () => {
    expect(statutoryClock(TICKET, NOW)).toBeNull();
    expect(needsLegalReply(TICKET)).toBe(false);
  });

  it("counts down to the legal reply and warns once the desk was warned", () => {
    expect(statutoryClock(legal({}), NOW)).toEqual({
      key: "statutory",
      label: "Legal reply due in 5 h",
      tone: "info",
    });
    expect(statutoryClock(legal({ warnedAt: at(-MINUTE) }), NOW)?.tone).toBe("warning");
    expect(needsLegalReply(legal({}))).toBe(true);
  });

  it("is late once the deadline passes, and says how the reply went", () => {
    expect(statutoryClock(legal({ dueAt: at(-TWO_HOURS), breached: true }), NOW)).toEqual({
      key: "statutory",
      label: "Legal reply overdue by 2 h",
      tone: "destructive",
    });
    expect(statutoryClock(legal({ respondedAt: at(-MINUTE) }), NOW)?.label).toBe(
      "Legal reply in time",
    );
    expect(statutoryClock(legal({ respondedAt: at(-MINUTE), breached: true }), NOW)?.tone).toBe(
      "destructive",
    );
    expect(needsLegalReply(legal({ respondedAt: at(-MINUTE) }))).toBe(false);
  });

  it("puts the legal clock first among the ticket's clocks, and counts it as overdue", () => {
    const late = legal({ dueAt: at(-TWO_HOURS), breached: true });
    expect(slaClocks(late, NOW).map((clock) => clock.key)).toEqual([
      "statutory",
      "reply",
      "resolve",
    ]);
    expect(isOverdue(late, NOW)).toBe(true);
  });
});
