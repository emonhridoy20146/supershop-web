import type { EdiConnectionDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  attemptText,
  backlogText,
  backlogTone,
  canResend,
  connectionBody,
  connectionPatch,
  connectionProblems,
  EMPTY_CONNECTION,
  entityHref,
  entityText,
  formFromConnection,
  ipsOf,
  modeText,
  newConnectionHref,
  payloadText,
  type ConnectionForm,
} from "./model";

const SUPPLIER = "0193a000-0000-7000-8000-000000000001";
const USER = "0193a000-0000-7000-8000-000000000002";
const OTHER_USER = "0193a000-0000-7000-8000-000000000003";
const TWO = 2;
const THREE = 3;
const SERVER_ERROR = 500;
const TOO_LONG_ID = 36;

const FILLED: ConnectionForm = {
  ...EMPTY_CONNECTION,
  supplierId: SUPPLIER,
  actingUserId: USER,
  partnerId: " 8841234500005 ",
};

const SAVED: EdiConnectionDto = {
  id: "c1",
  supplier: { id: SUPPLIER, code: "S-1", name: "Acme" },
  actingUser: { id: USER, name: "Acme EDI", isActive: true },
  format: "edifact",
  partnerId: "8841234500005",
  ourId: null,
  outboundUrl: null,
  mode: "pull",
  sendPrices: true,
  allowedIps: ["10.0.0.1"],
  keyPrefix: "sse_AbCd1234_…",
  keyRotatedAt: "2026-12-08T10:00:00.000Z",
  isActive: true,
  disabledReason: null,
  lastInboundAt: null,
  lastOutboundAt: null,
  backlog: { pending: 0, failed: 0, gaveUp: 0 },
  createdBy: { id: "u0", name: "Owner" },
  createdAt: "2026-12-08T10:00:00.000Z",
  updatedAt: "2026-12-08T10:00:00.000Z",
};

describe("EDI connection form (SRM-12)", () => {
  it("asks for the supplier, the acting portal user and the partner id", () => {
    expect(connectionProblems(EMPTY_CONNECTION)).toEqual({
      supplierId: "Choose the supplier",
      actingUserId: "Choose the portal user the supplier's system acts as",
      partnerId: "Enter the supplier's EDI identifier",
    });
    expect(connectionProblems(FILLED)).toEqual({});
  });

  it("checks identifiers, the push address and the IP list with the API's schema", () => {
    expect(connectionProblems({ ...FILLED, partnerId: "ACME LTD" }).partnerId).toBe(
      "Letters, digits and . - _ / only",
    );
    expect(connectionProblems({ ...FILLED, ourId: "x".repeat(TOO_LONG_ID) }).ourId).toBe(
      "At most 35 characters",
    );
    expect(connectionProblems({ ...FILLED, outboundUrl: "edi.acme.com" }).outboundUrl).toBe(
      "Enter the full https:// address",
    );
    expect(connectionProblems({ ...FILLED, allowedIps: "10.0.0.1, 10.0.0" }).allowedIps).toBe(
      "10.0.0 is not an IP address",
    );
  });

  it("reads addresses one a line or separated by commas", () => {
    expect(ipsOf("10.0.0.1, 10.0.0.2\n2001:db8::1\n\n")).toEqual([
      "10.0.0.1",
      "10.0.0.2",
      "2001:db8::1",
    ]);
    expect(ipsOf("  ")).toEqual([]);
  });

  it("sends trimmed values and empty optional fields as none", () => {
    expect(connectionBody("c1", FILLED)).toEqual({
      id: "c1",
      supplierId: SUPPLIER,
      actingUserId: USER,
      format: "edifact",
      partnerId: "8841234500005",
      ourId: null,
      outboundUrl: null,
      sendPrices: true,
      allowedIps: [],
    });
  });

  it("patches only what changed", () => {
    const form = formFromConnection(SAVED);
    expect(connectionPatch(SAVED, form)).toEqual({});
    expect(
      connectionPatch(SAVED, {
        ...form,
        actingUserId: OTHER_USER,
        outboundUrl: "https://edi.acme.com/in",
        allowedIps: "",
      }),
    ).toEqual({ actingUserId: OTHER_USER, outboundUrl: "https://edi.acme.com/in", allowedIps: [] });
  });

  it("links the new-connection page for a supplier", () => {
    expect(newConnectionHref()).toBe("/purchasing/edi/new");
    expect(newConnectionHref(SUPPLIER)).toBe(`/purchasing/edi/new?supplier=${SUPPLIER}`);
  });
});

describe("reading an EDI connection", () => {
  it("says how orders reach the supplier", () => {
    expect(modeText(SAVED)).toBe("The supplier collects them");
    expect(modeText({ mode: "push", outboundUrl: "https://edi.acme.com/in" })).toBe(
      "Pushed to edi.acme.com",
    );
  });

  it("sums up the backlog and colours it by the worst", () => {
    expect(backlogText(SAVED.backlog)).toBe("Nothing waiting");
    const backlog = { pending: TWO, failed: 1, gaveUp: 1 };
    expect(backlogText(backlog)).toBe("2 waiting · 1 failing · 1 gave up");
    expect(backlogTone(backlog)).toBe("destructive");
    expect(backlogTone({ pending: 0, failed: 1, gaveUp: 0 })).toBe("warning");
  });
});

describe("EDI messages", () => {
  it("resends only what we sent, once it is no longer waiting", () => {
    expect(canResend({ direction: "out", status: "gave_up" })).toBe(true);
    expect(canResend({ direction: "out", status: "pending" })).toBe(false);
    expect(canResend({ direction: "in", status: "rejected" })).toBe(false);
  });

  it("says how sending went", () => {
    expect(attemptText({ direction: "in", attempts: 0, lastStatusCode: null })).toBe("Received");
    expect(attemptText({ direction: "out", attempts: 0, lastStatusCode: null })).toBe(
      "Not tried yet",
    );
    expect(attemptText({ direction: "out", attempts: 1, lastStatusCode: null })).toBe("1 attempt");
    expect(attemptText({ direction: "out", attempts: THREE, lastStatusCode: SERVER_ERROR })).toBe(
      "HTTP 500 after 3 attempts",
    );
  });

  it("links the document a message carries", () => {
    const entity = { type: "purchase_order" as const, id: "po1", number: "PO-0012" };
    expect(entityHref(entity)).toBe("/purchasing/orders/po1");
    expect(entityText(entity)).toBe("Purchase order PO-0012");
    expect(entityText({ type: "asn", id: "a1", number: null })).toBe("Shipping notice");
  });

  it("lays out JSON indented and EDIFACT one segment a line", () => {
    expect(payloadText('{"a":1}', "json")).toBe('{\n  "a": 1\n}');
    expect(payloadText("not json", "json")).toBe("not json");
    expect(payloadText("UNH+1+ORDERS'FTX+AAI+++O?'BRIEN'UNT+3+1'", "edifact")).toBe(
      "UNH+1+ORDERS'\nFTX+AAI+++O?'BRIEN'\nUNT+3+1'",
    );
  });
});
