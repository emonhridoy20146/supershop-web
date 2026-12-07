import type { FiscalDeviceDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  canRetry,
  changeBody,
  changeFormOf,
  changeProblems,
  deviceBody,
  deviceProblems,
  deviceWhere,
  docHref,
  emptyDevice,
  emptyKey,
  isPem,
  keyBody,
  keyProblems,
  outstanding,
  shortHash,
  stampLines,
  stampView,
} from "./fiscal-model";

const KEY = "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----";
const CERT = "-----BEGIN CERTIFICATE-----\nxyz\n-----END CERTIFICATE-----";

const device: FiscalDeviceDto = {
  id: "d1",
  branch: { id: "b1", name: "Main" },
  terminal: null,
  mode: "pki",
  name: "Signer",
  serialNo: "S-1",
  nbrRegistrationNo: null,
  hasKey: true,
  certificatePem: null,
  keyRotatedAt: null,
  status: "active",
  lastSeenAt: null,
  lastError: null,
  counts: { queued: 2, signed: 5, failed: 1 },
  createdAt: "2026-12-01T00:00:00.000Z",
};

describe("fiscal stamp", () => {
  it("reads a signed stamp as its approval code", () => {
    const stamp = {
      status: "signed",
      approvalCode: "NBR-123",
      deviceRef: "DEV-9",
      signedAt: "2026-12-07T10:00:00.000Z",
    } as const;
    expect(stampView(stamp)).toMatchObject({ tone: "success", title: "Fiscal approval NBR-123" });
    expect(stampLines(stamp)).toEqual(["Fiscal code NBR-123", "Device DEV-9"]);
  });

  it("shows pending and failed stamps, and nothing without a device", () => {
    const queued = {
      status: "queued",
      approvalCode: null,
      deviceRef: null,
      signedAt: null,
    } as const;
    expect(stampView(queued)?.title).toBe("Fiscal receipt pending");
    expect(stampLines(queued)).toEqual(["Fiscal receipt pending"]);
    expect(stampView({ ...queued, status: "failed" })?.tone).toBe("destructive");
    expect(stampView(null)).toBeNull();
    expect(stampLines(undefined)).toEqual([]);
  });

  it("links a receipt to its sale or return", () => {
    expect(docHref({ docType: "sale", docId: "s1" })).toBe("/sales/s1");
    expect(docHref({ docType: "void", docId: "s1" })).toBe("/sales/s1");
    expect(docHref({ docType: "return", docId: "r1" })).toBe("/sales/returns/r1");
  });

  it("retries anything not signed", () => {
    expect(canRetry({ status: "failed" })).toBe(true);
    expect(canRetry({ status: "queued" })).toBe(true);
    expect(canRetry({ status: "signed" })).toBe(false);
  });

  it("shortens hashes and counts what a device owes", () => {
    expect(shortHash("a".repeat(64))).toBe(`${"a".repeat(12)}…`);
    expect(shortHash("abc")).toBe("abc");
    expect(outstanding(device.counts)).toBe(3);
    expect(deviceWhere(device)).toBe("Whole branch");
    expect(deviceWhere({ terminal: { id: "t", code: "T01" } })).toBe("Counter T01");
  });
});

describe("device form", () => {
  it("needs a kind, a name and a serial", () => {
    expect(Object.keys(deviceProblems(emptyDevice)).sort()).toEqual(["mode", "name", "serialNo"]);
  });

  it("needs a counter for an SDC and a key for PKI", () => {
    const base = { ...emptyDevice, name: "D", serialNo: "S" };
    expect(deviceProblems({ ...base, mode: "sdc" }).terminalId).toBeDefined();
    expect(deviceProblems({ ...base, mode: "sdc", terminalId: "t1" })).toEqual({});
    expect(deviceProblems({ ...base, mode: "pki" }).privateKeyPem).toBe("Paste the private key");
    expect(deviceProblems({ ...base, mode: "pki", privateKeyPem: "abc" }).privateKeyPem).toMatch(
      /PEM block/,
    );
    expect(deviceProblems({ ...base, mode: "pki", privateKeyPem: KEY })).toEqual({});
  });

  it("sends a key only for PKI and a counter only for an SDC", () => {
    const form = {
      ...emptyDevice,
      name: " Counter 1 ",
      serialNo: "S1",
      terminalId: "t1",
      privateKeyPem: KEY,
      certificatePem: CERT,
    };
    expect(deviceBody({ ...form, mode: "sdc" }, "id", "b1")).toEqual({
      id: "id",
      branchId: "b1",
      mode: "sdc",
      terminalId: "t1",
      name: "Counter 1",
      serialNo: "S1",
      nbrRegistrationNo: null,
      privateKeyPem: null,
      certificatePem: null,
    });
    expect(deviceBody({ ...form, mode: "pki" }, "id", "b1")).toMatchObject({
      terminalId: null,
      privateKeyPem: KEY,
      certificatePem: CERT,
    });
  });

  it("recognises PEM blocks", () => {
    expect(isPem(` ${KEY} `)).toBe(true);
    expect(isPem("abc")).toBe(false);
  });
});

describe("key rotation", () => {
  it("needs a PEM key and a reason", () => {
    expect(Object.keys(keyProblems(emptyKey)).sort()).toEqual(["privateKeyPem", "reason"]);
    expect(
      keyProblems({ ...emptyKey, privateKeyPem: KEY, certificatePem: "x", reason: "r" }),
    ).toEqual({ certificatePem: "Paste the whole PEM block, from -----BEGIN to -----END" });
    expect(keyBody({ privateKeyPem: KEY, certificatePem: "", reason: " renewed " })).toEqual({
      privateKeyPem: KEY,
      certificatePem: null,
      reason: "renewed",
    });
  });
});

describe("device change", () => {
  it("sends only what changed, with the reason", () => {
    const form = { ...changeFormOf(device), nbrRegistrationNo: "NBR-7", reason: "Issued" };
    expect(changeBody(device, form)).toEqual({ nbrRegistrationNo: "NBR-7", reason: "Issued" });
    expect(changeProblems(device, form)).toEqual({});
  });

  it("refuses an empty change", () => {
    const form = { ...changeFormOf(device), reason: "x" };
    expect(changeBody(device, form)).toBeNull();
    expect(changeProblems(device, form).name).toBe("Change at least one field");
    expect(changeProblems(device, { ...form, reason: "" }).reason).toBeDefined();
  });
});
